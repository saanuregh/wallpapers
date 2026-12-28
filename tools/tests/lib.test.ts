import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { channels, fromRgbString, isDark, mix } from "../../shared/web/colour.ts";
import { play } from "../../shared/web/runner.ts";
import { buildFrameZip } from "../lib/frame.ts";
import { validateProjectJson } from "../lib/manifest.ts";
import { encodePng } from "../lib/png.ts";
import { createZip } from "../lib/zip.ts";

describe("shared/web/colour.ts", () => {
  test("converts Wallpaper Engine normalized RGB strings to hex and validates input", () => {
    expect(fromRgbString("0 0 0")).toBe("#000000");
    expect(fromRgbString("1 1 1")).toBe("#ffffff");
    expect(fromRgbString("0.5098 0.7059 0.9961")).toBe("#82b4fe");
    expect(fromRgbString("  -0.5   1.5   0.5 ")).toBe("#00ff80");
    expect(fromRgbString("1 0")).toBeNull();
    expect(fromRgbString("1 nope 0")).toBeNull();
    expect(fromRgbString(42)).toBeNull();
  });

  test("preserves channels, mix, and isDark helpers", () => {
    expect(channels("#ff8000")).toEqual([1, 128 / 255, 0]);
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(isDark("#0e0e0e")).toBe(true);
    expect(isDark("#e2e2e2")).toBe(false);
  });
});

describe("shared/web/runner.ts", () => {
  test("wires wallpaperPropertyListener with batched coercion, pause, and visibility sync", () => {
    const rafQueue: Array<(now: number) => void> = [];
    const docListeners = new Map<string, Array<() => void>>();
    const winListeners = new Map<string, Array<() => void>>();
    let docHidden = false;

    const fakeWindow = {
      addEventListener(type: string, fn: () => void) {
        const list = winListeners.get(type) ?? [];
        list.push(fn);
        winListeners.set(type, list);
      },
      wallpaperPropertyListener: undefined as Window["wallpaperPropertyListener"],
    };
    const fakeDocument = {
      get hidden() {
        return docHidden;
      },
      addEventListener(type: string, fn: () => void) {
        const list = docListeners.get(type) ?? [];
        list.push(fn);
        docListeners.set(type, list);
      },
    };
    const fakeScreen = { addEventListener() {} } as unknown as HTMLCanvasElement;

    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    const prevLocation = globalThis.location;
    const prevRaf = globalThis.requestAnimationFrame;

    Object.assign(globalThis, {
      window: fakeWindow,
      document: fakeDocument,
      location: { search: "", reload() {} },
      requestAnimationFrame(cb: (now: number) => void) {
        rafQueue.push(cb);
        return rafQueue.length;
      },
    });

    try {
      const settings = {
        theme: 0,
        dotGrid: 10,
        yarnBall: true,
        groundColor: "#0e0e0e",
      };
      let colourCalls = 0;
      let layoutCalls = 0;
      const generalEvents: Array<{ fps?: number; language?: string }> = [];
      const steps: number[] = [];

      play({
        screen: fakeScreen,
        settings,
        applyColours: () => {
          colourCalls++;
        },
        applyLayout: () => {
          layoutCalls++;
        },
        step: (dt) => steps.push(dt),
        onGeneralProperties: (props) => generalEvents.push(props),
      });

      expect(colourCalls).toBe(1);
      expect(layoutCalls).toBe(1);
      const listener = fakeWindow.wallpaperPropertyListener;
      expect(listener).toBeDefined();

      // Batch update: converts "r g b" colour, coerces number & bool, ignores unknown/malformed.
      listener?.applyUserProperties?.({
        theme: { value: "2" },
        dotGrid: { value: 16 },
        yarnBall: { value: false },
        groundColor: { value: "1 0 0.5" },
        unknownKey: { value: 99 },
      });
      expect(settings).toEqual({
        theme: 2,
        dotGrid: 16,
        yarnBall: false,
        groundColor: "#ff0080",
      });
      expect(colourCalls).toBe(2);
      expect(layoutCalls).toBe(2);

      // Rejects empty/null numbers and stringified booleans that could break layouts or toggles.
      listener?.applyUserProperties?.({
        dotGrid: { value: "" },
        theme: { value: null },
        yarnBall: { value: "false" },
      });
      expect(settings.dotGrid).toBe(16);
      expect(settings.theme).toBe(2);
      expect(settings.yarnBall).toBe(false);

      listener?.applyUserProperties?.({ yarnBall: { value: "true" } });
      expect(settings.yarnBall).toBe(true);

      // Direct hex still accepted; malformed colour ignored without triggering redraw.
      const callsBeforeMalformed = colourCalls;
      listener?.applyUserProperties?.({ groundColor: { value: "not-a-color" } });
      expect(settings.groundColor).toBe("#ff0080");
      expect(colourCalls).toBe(callsBeforeMalformed);

      listener?.applyUserProperties?.({ groundColor: { value: "#123456" } });
      expect(settings.groundColor).toBe("#123456");
      expect(colourCalls).toBe(callsBeforeMalformed + 1);

      listener?.applyGeneralProperties?.({ fps: 60, language: "en-us" });
      expect(generalEvents).toEqual([{ fps: 60, language: "en-us" }]);

      // Pump rAF: first bootstrap frame sets lastFrame, second steps.
      rafQueue.shift()?.(1000);
      rafQueue.shift()?.(1020);
      expect(steps).toEqual([0.02]);

      // Host pause stays paused even if a visibilitychange fires with document.hidden === false.
      listener?.setPaused?.(true);
      docHidden = false;
      for (const fn of docListeners.get("visibilitychange") ?? []) fn();
      rafQueue.shift()?.(1040);
      expect(steps).toEqual([0.02]);

      // Resuming re-syncs lastFrame on the first rAF tick so dt is never negative.
      listener?.setPaused?.(false);
      rafQueue.shift()?.(1000);
      expect(steps).toEqual([0.02]);
      rafQueue.shift()?.(1016);
      expect(steps).toEqual([0.02, 0.016]);

      // Pause via Page Visibility API stays paused even if host says setPaused(false).
      docHidden = true;
      for (const fn of docListeners.get("visibilitychange") ?? []) fn();
      listener?.setPaused?.(false);
      rafQueue.shift()?.(1032);
      expect(steps).toEqual([0.02, 0.016]);
    } finally {
      Object.assign(globalThis, {
        window: prevWindow,
        document: prevDocument,
        location: prevLocation,
        requestAnimationFrame: prevRaf,
      });
    }
  });

  test("registers wallpaperRegisterAudioListener lazily only when audioReactive is enabled", () => {
    const rafQueue: Array<(now: number) => void> = [];
    let audioCb: ((bins: number[]) => void) | null = null;
    let registerCalls = 0;

    const fakeWindow = {
      addEventListener() {},
      wallpaperPropertyListener: undefined as Window["wallpaperPropertyListener"],
      wallpaperRegisterAudioListener(cb: (bins: number[]) => void) {
        registerCalls++;
        audioCb = cb;
      },
    };
    const fakeDocument = { hidden: false, addEventListener() {} };
    const fakeScreen = { addEventListener() {} } as unknown as HTMLCanvasElement;

    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    const prevLocation = globalThis.location;
    const prevRaf = globalThis.requestAnimationFrame;

    Object.assign(globalThis, {
      window: fakeWindow,
      document: fakeDocument,
      location: { search: "", reload() {} },
      requestAnimationFrame(cb: (now: number) => void) {
        rafQueue.push(cb);
        return rafQueue.length;
      },
    });

    try {
      const settings = { audioReactive: false };
      const levels: number[] = [];

      play({
        screen: fakeScreen,
        settings,
        applyColours() {},
        applyLayout() {},
        step() {},
        audio: {
          setting: "audioReactive",
          onLevel: (level) => levels.push(level),
        },
      });

      // Off by default: never asks the host to open system audio capture.
      expect(registerCalls).toBe(0);
      expect(audioCb).toBeNull();

      // Enabling lazily registers exactly once and smooths low-frequency bins.
      const listener = fakeWindow.wallpaperPropertyListener;
      listener?.applyUserProperties?.({ audioReactive: { value: true } });
      expect(registerCalls).toBe(1);
      expect(audioCb).not.toBeNull();

      const bins = new Array<number>(128).fill(0);
      for (let i = 0; i < 8; i++) {
        bins[i] = 0.8;
        bins[64 + i] = 0.4;
      }
      audioCb!(bins);

      rafQueue.shift()?.(1000);
      rafQueue.shift()?.(1050);
      expect(levels.length).toBeGreaterThan(0);
      const peak = levels[levels.length - 1];
      expect(peak).toBeGreaterThan(0.2);
      expect(peak).toBeLessThanOrEqual(0.6);

      // Disabling zeroes the level immediately; re-enabling does not register a duplicate listener.
      listener?.applyUserProperties?.({ audioReactive: { value: false } });
      expect(levels[levels.length - 1]).toBe(0);
      listener?.applyUserProperties?.({ audioReactive: { value: true } });
      expect(registerCalls).toBe(1);

      // Pausing also resets the audio level to zero.
      audioCb!(bins);
      rafQueue.shift()?.(1100);
      expect(levels[levels.length - 1]).toBeGreaterThan(0);
      listener?.setPaused?.(true);
      expect(levels[levels.length - 1]).toBe(0);
    } finally {
      Object.assign(globalThis, {
        window: prevWindow,
        document: prevDocument,
        location: prevLocation,
        requestAnimationFrame: prevRaf,
      });
    }
  });
});

describe("tools/lib/zip.ts", () => {
  test("creates a deterministic, valid ZIP with UTF-8 flag, UNIX perms, and store fallback", () => {
    const random = new Uint8Array(256);
    for (let i = 0; i < random.length; i++) random[i] = (i * 73 + 19) & 0xff;
    const text = new TextEncoder().encode("hello dot-field ".repeat(40));

    const zipA = createZip([
      { name: "z/text.txt", data: text },
      { name: "a/raw.bin", data: random },
    ]);
    const zipB = createZip([
      { name: "a/raw.bin", data: random },
      { name: "z/text.txt", data: text },
    ]);

    expect(zipA).toEqual(zipB);
    expect(Array.from(zipA.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-zip-"));
    try {
      const zipPath = path.join(tmp, "test.zip");
      fs.writeFileSync(zipPath, zipA);
      const unzip = Bun.which("unzip");
      if (unzip) {
        const res = Bun.spawnSync([unzip, "-t", zipPath]);
        expect(res.exitCode).toBe(0);
        const list = Bun.spawnSync([unzip, "-Z", "-v", zipPath]).stdout.toString();
        expect(list).toContain("a/raw.bin");
        expect(list).toContain("z/text.txt");
        expect(list).toContain("-rw-r--r--");
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("rejects unsafe archive paths", () => {
    expect(() => createZip([{ name: "/abs.txt", data: new Uint8Array() }])).toThrow();
    expect(() => createZip([{ name: "../escape.txt", data: new Uint8Array() }])).toThrow();
    expect(() => createZip([{ name: "", data: new Uint8Array() }])).toThrow();
  });
});

describe("tools/lib/png.ts", () => {
  test("encodes valid RGB24 and RGBA32 PNGs with exact header dimensions", () => {
    const rgb = new Uint8Array(4 * 3 * 3);
    for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 17) & 0xff;
    const rgbPng = encodePng({ width: 4, height: 3, channels: 3, data: rgb });
    expect(Array.from(rgbPng.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const rgbView = new DataView(rgbPng.buffer, rgbPng.byteOffset, rgbPng.byteLength);
    expect(rgbView.getUint32(16, false)).toBe(4);
    expect(rgbView.getUint32(20, false)).toBe(3);

    const rgba = new Uint8Array(4 * 3 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = 10;
      rgba[i + 1] = 20;
      rgba[i + 2] = 30;
      rgba[i + 3] = i % 8 === 0 ? 0 : 255;
    }
    const rgbaPng = encodePng({ width: 4, height: 3, channels: 4, data: rgba });
    expect(Array.from(rgbaPng.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });
});

describe("tools/lib/manifest.ts & tools/lib/frame.ts", () => {
  test("validates project.json property types and rejects invalid definitions", () => {
    const files = new Set(["project.json", "index.html", "preview.gif"]);
    const ok = validateProjectJson(
      {
        title: "Demo",
        type: "web",
        file: "index.html",
        preview: "preview.gif",
        general: {
          properties: {
            heading: { order: 0, text: "Colours", type: "text" },
            accent: { order: 1, text: "Accent", type: "color", value: "0.2 0.4 0.8" },
            speed: { order: 2, text: "Speed", type: "slider", value: 100, min: 0, max: 200 },
            mode: {
              order: 3,
              text: "Mode",
              type: "combo",
              value: 0,
              options: [
                { label: "Dark", value: 0 },
                { label: "Light", value: 1 },
              ],
            },
            flag: { order: 4, text: "Flag", type: "bool", value: true },
          },
        },
      },
      "web",
      files,
    );
    expect(ok.title).toBe("Demo");

    expect(() =>
      validateProjectJson(
        {
          title: "Bad Color",
          type: "web",
          file: "index.html",
          general: {
            properties: {
              c: { order: 0, text: "C", type: "color", value: "#ff0000" },
            },
          },
        },
        "web",
        files,
      ),
    ).toThrow(/color property/i);

    expect(() =>
      validateProjectJson(
        {
          title: "Bad Combo",
          type: "web",
          file: "index.html",
          general: {
            properties: {
              mode: {
                order: 0,
                text: "Mode",
                type: "combo",
                value: 0,
                options: [{ label: "Dark", value: 0 }, { bad: true }],
              },
            },
          },
        },
        "web",
        files,
      ),
    ).toThrow(/malformed option/i);

    expect(() =>
      validateProjectJson(
        {
          title: "Bad Slider",
          type: "web",
          file: "index.html",
          general: {
            properties: {
              speed: {
                order: 0,
                text: "Speed",
                type: "slider",
                value: Number.NaN,
                min: 0,
                max: 10,
              },
            },
          },
        },
        "web",
        files,
      ),
    ).toThrow(/slider property/i);
  });

  test("builds deterministic scene and bundled web frame-rust zips", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-frame-"));
    try {
      const sharedSceneDir = path.join(tmp, "shared", "scene");
      fs.mkdirSync(sharedSceneDir, { recursive: true });
      fs.writeFileSync(path.join(sharedSceneDir, "demo.vert"), "void main() {}\n");
      fs.writeFileSync(path.join(sharedSceneDir, "demo.frag"), "void main() {}\n");

      // 1. Native scene wallpaper
      const sceneDir = path.join(tmp, "wallpapers", "demo-scene");
      fs.mkdirSync(path.join(sceneDir, "models"), { recursive: true });
      fs.mkdirSync(path.join(sceneDir, "materials"), { recursive: true });
      fs.writeFileSync(
        path.join(sceneDir, "wallpaper.json"),
        JSON.stringify({
          name: "demo-scene",
          title: "Demo Scene",
          modes: ["dark"],
          stills: [{ name: "1080p", width: 1920, height: 1080 }],
          frame: {
            type: "scene",
            shared: ["demo.vert", "demo.frag"],
            files: ["project.json", "scene.json", "models/m.json", "materials/m.json"],
          },
          still: { engine: "script", script: "render.ts" },
        }),
      );
      fs.writeFileSync(
        path.join(sceneDir, "project.json"),
        JSON.stringify({ title: "Demo Scene", type: "scene", file: "scene.json" }),
      );
      fs.writeFileSync(
        path.join(sceneDir, "scene.json"),
        JSON.stringify({ objects: [{ name: "bg", image: "models/m.json" }] }),
      );
      fs.writeFileSync(
        path.join(sceneDir, "models", "m.json"),
        JSON.stringify({ material: "materials/m.json" }),
      );
      fs.writeFileSync(
        path.join(sceneDir, "materials", "m.json"),
        JSON.stringify({ passes: [{ shader: "demo" }] }),
      );

      const s1 = await buildFrameZip({ wallpaperDir: sceneDir, sharedSceneDir });
      const s2 = await buildFrameZip({ wallpaperDir: sceneDir, sharedSceneDir });
      expect(s1.bytes).toEqual(s2.bytes);
      expect(s1.entries.map((e) => e.name)).toEqual([
        "materials/m.json",
        "models/m.json",
        "project.json",
        "scene.json",
        "shaders/demo.frag",
        "shaders/demo.vert",
      ]);

      // 2. Bundled TypeScript web wallpaper
      const webDir = path.join(tmp, "wallpapers", "demo-web");
      fs.mkdirSync(path.join(webDir, "src"), { recursive: true });
      fs.writeFileSync(
        path.join(webDir, "wallpaper.json"),
        JSON.stringify({
          name: "demo-web",
          title: "Demo Web",
          modes: ["dark"],
          stills: [{ name: "1080p", width: 1920, height: 1080 }],
          frame: {
            type: "web",
            entry: "src/main.ts",
            files: ["project.json", "index.html"],
          },
          still: { engine: "web" },
        }),
      );
      fs.writeFileSync(
        path.join(webDir, "project.json"),
        JSON.stringify({ title: "Demo Web", type: "web", file: "index.html" }),
      );
      fs.writeFileSync(
        path.join(webDir, "index.html"),
        '<!doctype html><script src="app.js"></script>\n',
      );
      fs.writeFileSync(
        path.join(webDir, "src", "helper.ts"),
        "export const answer: number = 42;\n",
      );
      fs.writeFileSync(
        path.join(webDir, "src", "main.ts"),
        'import { answer } from "./helper.ts";\nconsole.log(answer);\n',
      );

      const w1 = await buildFrameZip({ wallpaperDir: webDir, sharedSceneDir });
      expect(w1.entries.map((e) => e.name)).toEqual(["app.js", "index.html", "project.json"]);
      const appJs = new TextDecoder().decode(w1.entries.find((e) => e.name === "app.js")!.data);
      expect(appJs).toContain("42");

      // 3. Rejects path traversal in frame.entry
      const badWebDir = path.join(tmp, "wallpapers", "escape-web");
      fs.mkdirSync(badWebDir, { recursive: true });
      fs.writeFileSync(
        path.join(badWebDir, "wallpaper.json"),
        JSON.stringify({
          name: "escape-web",
          title: "Escape Web",
          modes: ["dark"],
          stills: [{ name: "1080p", width: 1920, height: 1080 }],
          frame: {
            type: "web",
            entry: "../demo-web/src/main.ts",
            files: ["project.json", "index.html"],
          },
          still: { engine: "web" },
        }),
      );
      fs.writeFileSync(
        path.join(badWebDir, "project.json"),
        JSON.stringify({ title: "Escape Web", type: "web", file: "index.html" }),
      );
      fs.writeFileSync(
        path.join(badWebDir, "index.html"),
        '<!doctype html><script src="app.js"></script>\n',
      );
      await expect(buildFrameZip({ wallpaperDir: badWebDir, sharedSceneDir })).rejects.toThrow(
        /outside root/i,
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
