// Connects a web wallpaper to frame-rust (Wallpaper Engine Web API) and browsers:
// live properties, pause/visibility handling, layout scaling, and frame timing.
import { fromRgbString } from "./colour.ts";
import { computeLayout } from "./field.ts";
import type { FieldLayout, WallpaperGeneralProperties, WallpaperPropertyMap } from "./types.ts";

const LONGEST_STEP = 0.05;
const HEX_COLOUR_RE = /^#[0-9a-f]{6}$/i;

export type WallpaperSettings = Record<string, string | number | boolean>;

// True when a still/preview recorder drives the page (?manual) through `window.wallpaper`.
export function isManual(): boolean {
  return new URLSearchParams(location.search).has("manual");
}

// Sizes the canvas to the window's real pixels and returns the dot layout for it. A recording keeps
// to the size it asked for, whatever the display's scaling.
export function fitScreen(screen: HTMLCanvasElement, dotGrid: number): FieldLayout {
  const scale = isManual() ? 1 : window.devicePixelRatio || 1;
  screen.width = Math.max(1, Math.round(window.innerWidth * scale));
  screen.height = Math.max(1, Math.round(window.innerHeight * scale));
  return computeLayout(screen.width, screen.height, dotGrid);
}

function coerceSetting(
  current: string | number | boolean,
  raw: unknown,
): string | number | boolean | undefined {
  if (typeof current === "string" && current.startsWith("#")) {
    if (typeof raw === "string" && HEX_COLOUR_RE.test(raw.trim())) {
      return raw.trim();
    }
    return fromRgbString(raw) ?? undefined;
  }
  if (typeof current === "boolean") {
    if (typeof raw === "boolean") return raw;
    if (raw === 1 || raw === 0) return raw === 1;
    if (typeof raw === "string") {
      const lower = raw.trim().toLowerCase();
      if (lower === "true" || lower === "1") return true;
      if (lower === "false" || lower === "0") return false;
    }
    return undefined;
  }
  if (typeof current === "number") {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : undefined;
    if (typeof raw === "string" && raw.trim() !== "") {
      const n = Number(raw);
      return Number.isFinite(n) ? n : undefined;
    }
    return undefined;
  }
  return typeof raw === "string" ? raw : undefined;
}

export interface AudioBinding<S extends WallpaperSettings> {
  setting: keyof S & string;
  onLevel(level: number): void;
}

export interface PlayOptions<S extends WallpaperSettings> {
  screen: HTMLCanvasElement;
  settings: S;
  applyColours(): void;
  applyLayout(): void;
  step(dt: number): void;
  onGeneralProperties?(props: WallpaperGeneralProperties): void;
  audio?: AudioBinding<S>;
}

// Averages low-frequency bins from Wallpaper Engine's 128-bin stereo spectrum (0..63 L, 64..127 R).
function lowBandEnergy(bins: number[]): number {
  if (!Array.isArray(bins) || bins.length === 0) return 0;
  let sum = 0;
  let count = 0;
  const sample = (index: number): void => {
    if (index >= bins.length) return;
    const value = bins[index];
    if (typeof value === "number" && Number.isFinite(value)) {
      sum += Math.max(0, Math.min(1, value));
      count++;
    }
  };
  for (let i = 0; i < 8; i++) {
    sample(i);
    sample(64 + i);
  }
  return count > 0 ? sum / count : 0;
}

// Connects a page to frame-rust's Wallpaper Engine Web API (`window.wallpaperPropertyListener`)
// and runs the animation loop unless a recorder drives it (`?manual`).
export function play<S extends WallpaperSettings>({
  screen,
  settings,
  applyColours,
  applyLayout,
  step,
  onGeneralProperties,
  audio,
}: PlayOptions<S>): void {
  let hostPaused = false;
  let hiddenPaused = typeof document !== "undefined" && Boolean(document.hidden);
  let resuming = false;
  let lastFrame = 0;
  let audioRegistered = false;
  let rawAudio = 0;
  let smoothedAudio = 0;

  function resetAudio(): void {
    rawAudio = 0;
    if (smoothedAudio !== 0) {
      smoothedAudio = 0;
      audio?.onLevel(0);
    }
  }

  function syncAudioListener(): void {
    if (!audio) return;
    const enabled = Boolean(settings[audio.setting]);
    if (!enabled) {
      resetAudio();
      return;
    }
    if (audioRegistered || isManual()) return;
    const register = window.wallpaperRegisterAudioListener;
    if (typeof register !== "function") return;
    audioRegistered = true;
    register((bins) => {
      if (!settings[audio.setting] || hostPaused || hiddenPaused) {
        rawAudio = 0;
        return;
      }
      rawAudio = lowBandEnergy(bins);
    });
  }

  function updatePause(nextHostPaused: boolean, nextHiddenPaused: boolean): void {
    const wasPaused = hostPaused || hiddenPaused;
    hostPaused = nextHostPaused;
    hiddenPaused = nextHiddenPaused;
    const isPaused = hostPaused || hiddenPaused;
    if (isPaused) {
      resetAudio();
    } else if (wasPaused) {
      resuming = true;
    }
  }

  function frame(now: number): void {
    requestAnimationFrame(frame);
    if (hostPaused || hiddenPaused) return;
    if (resuming) {
      lastFrame = now;
      resuming = false;
      return;
    }
    const dt = Math.max(0, Math.min((now - lastFrame) / 1000, LONGEST_STEP));
    lastFrame = now;
    if (audio) {
      if (settings[audio.setting]) {
        const rate = rawAudio > smoothedAudio ? 14 : 5;
        smoothedAudio += (rawAudio - smoothedAudio) * (1 - Math.exp(-rate * dt));
        if (rawAudio === 0 && smoothedAudio < 1e-4) smoothedAudio = 0;
        audio.onLevel(smoothedAudio);
      } else {
        resetAudio();
      }
    }
    step(dt);
  }

  window.wallpaperPropertyListener = {
    applyUserProperties(props: WallpaperPropertyMap) {
      if (!props || typeof props !== "object") return;
      let changed = false;
      for (const [name, entry] of Object.entries(props)) {
        if (!(name in settings) || !entry || typeof entry !== "object" || !("value" in entry)) {
          continue;
        }
        const next = coerceSetting(settings[name], entry.value);
        if (next === undefined) continue;
        (settings as WallpaperSettings)[name] = next;
        changed = true;
      }
      if (changed) {
        applyColours();
        applyLayout();
        syncAudioListener();
      }
    },
    applyGeneralProperties(props: WallpaperGeneralProperties) {
      if (onGeneralProperties && props && typeof props === "object") {
        onGeneralProperties(props);
      }
    },
    setPaused(isPaused: boolean) {
      updatePause(Boolean(isPaused), hiddenPaused);
    },
  };

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", () =>
      updatePause(hostPaused, Boolean(document.hidden)),
    );
  }

  // A graphics driver reset loses everything drawn so far; starting the page again recovers.
  screen.addEventListener("webglcontextlost", (event) => event.preventDefault());
  screen.addEventListener("webglcontextrestored", () => location.reload());
  window.addEventListener("resize", applyLayout);

  applyColours();
  applyLayout();
  syncAudioListener();
  if (isManual()) return;
  requestAnimationFrame((now) => {
    lastFrame = now;
    requestAnimationFrame(frame);
  });
}
