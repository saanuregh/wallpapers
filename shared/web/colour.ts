// Helpers for "#rrggbb" colours and Wallpaper Engine's normalized "r g b" colour strings.
import type { RgbChannels } from "./types.ts";

// The red, green and blue of a "#rrggbb" colour, each from 0 to 1.
export function channels(hex: string): RgbChannels {
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

// The colour `amount` of the way from hexA to hexB.
export function mix(hexA: string, hexB: string, amount: number): string {
  const a = channels(hexA);
  const b = channels(hexB);
  const blended = a.map((value, i) => Math.round((value + (b[i] - value) * amount) * 255));
  return "#" + blended.map((value) => value.toString(16).padStart(2, "0")).join("");
}

export function isDark(hex: string): boolean {
  const [red, green, blue] = channels(hex);
  return 0.2126 * red + 0.7152 * green + 0.722 * blue < 0.5;
}

// Converts Wallpaper Engine / frame-rust's space-separated "r g b" (0..1) string to "#rrggbb".
// Returns null if `raw` is not a valid 3-channel colour string.
export function fromRgbString(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const parts = raw.trim().split(/\s+/);
  if (parts.length !== 3) return null;
  let hex = "#";
  for (const part of parts) {
    const value = Number(part);
    if (!Number.isFinite(value)) return null;
    const clamped = Math.max(0, Math.min(1, value));
    hex += Math.round(clamped * 255)
      .toString(16)
      .padStart(2, "0");
  }
  return hex;
}
