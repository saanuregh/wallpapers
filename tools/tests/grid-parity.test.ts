import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadWallpaperManifest } from "../lib/manifest.ts";
import { openView, resolveChromePath } from "../lib/webview.ts";
import {
  captureWebStill,
  expandGridToRgb24,
  startWallpaperServer,
  verifyGridParity,
} from "../record-web.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "../..");
const KITTY_DIR = path.join(REPO_ROOT, "wallpapers", "dot-field-kitty");
const ORCA_DIR = path.join(REPO_ROOT, "wallpapers", "dot-field-orca");
const HAS_WEBVIEW = process.platform === "darwin" || Boolean(resolveChromePath());

describe("tools/record-web.ts", () => {
  test("expandGridToRgb24 matches field.ts dot sizing and clipping math", () => {
    // 2x1 grid, cell=10, dot=6, kittyDot=8, ground=[10,20,30]
    // Cell 0: cloud only (catA=0) -> size 6x6; Cell 1: kitty solid (catA=255) -> size 8x8.
    const cells = new Uint8Array([100, 110, 120, 0, 200, 210, 220, 255]);
    const rgb = expandGridToRgb24({
      width: 18,
      height: 10,
      cols: 2,
      rows: 1,
      cell: 10,
      dotSize: 6,
      kittyDotSize: 8,
      ground: [10, 20, 30],
      cells,
    });
    const px = (x: number, y: number): [number, number, number] => {
      const i = (y * 18 + x) * 3;
      return [rgb[i], rgb[i + 1], rgb[i + 2]];
    };
    expect(px(5, 5)).toEqual([100, 110, 120]);
    expect(px(6, 5)).toEqual([10, 20, 30]);
    expect(px(17, 7)).toEqual([200, 210, 220]);
    expect(px(17, 8)).toEqual([10, 20, 30]);
  });

  test.skipIf(!HAS_WEBVIEW)(
    "grid-export expansion matches full WebGL Pass 2 render pixel-for-pixel and captures a valid still",
    async () => {
      const parity = await verifyGridParity({
        wallpaperDir: KITTY_DIR,
        width: 640,
        height: 360,
        mode: "dark",
      });
      expect(parity.meanAbsDiff).toBeLessThanOrEqual(1.0);
      expect(parity.maxAbsDiff).toBeLessThanOrEqual(2);

      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-kitty-still-"));
      try {
        const res = await captureWebStill({
          wallpaperDir: KITTY_DIR,
          outDir: tmp,
          mode: "dark",
          width: 640,
          height: 360,
        });
        expect(fs.existsSync(res.stillPath)).toBe(true);
        const png = fs.readFileSync(res.stillPath);
        const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
        expect(view.getUint32(16, false)).toBe(640);
        expect(view.getUint32(20, false)).toBe(360);
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    },
    30_000,
  );

  test.skipIf(!HAS_WEBVIEW)(
    "grid export matches the full render in every scene of dot-field-orca",
    async () => {
      const { modes } = loadWallpaperManifest(ORCA_DIR);
      for (const mode of modes) {
        const parity = await verifyGridParity({
          wallpaperDir: ORCA_DIR,
          mode,
        });
        expect(parity.maxAbsDiff).toBeLessThanOrEqual(2);
      }
    },
    30_000,
  );
});

describe("shared/web/field.ts", () => {
  // SwiftShader never had this fault, so the test needs lavapipe (as on CI) or a real GPU to catch it.
  test.skipIf(!HAS_WEBVIEW)(
    "noise has no seam where a position a hair below zero is moved by a whole number",
    async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-noise-seam-"));
      let server: Bun.Server | null = null;
      let view = null;
      try {
        const probeEntry = path.join(tmp, "probe.ts");
        fs.writeFileSync(
          path.join(tmp, "index.html"),
          '<!doctype html><script src="app.js"></script>\n',
        );
        fs.writeFileSync(
          probeEntry,
          `import { createField } from ${JSON.stringify(path.join(REPO_ROOT, "shared/web/field.ts"))};
          (window as unknown as { runProbe(): number }).runProbe = () => {
            const canvas = document.createElement("canvas");
            const shader = \`
              void main() {
                vec2 cell = floor(gl_FragCoord.xy);
                float along = mod(cell.x, 3.0);
                vec3 axis = along < 1.0 ? vec3(1, 0, 0) : along < 2.0 ? vec3(0, 1, 0) : vec3(0, 0, 1);
                vec3 on = (1.0 - axis) * (vec3(0.37, 0.41, 0.43) * cell.x + 0.2);
                float tiny = exp(-time * (16.0 + 2.0 * cell.y));
                float seam = abs(noise(on - axis * tiny + 11.0) - noise(on + 11.0));
                gl_FragColor = vec4(vec3(seam), 1.0);
              }\`;
            const field = createField(canvas, { background: { shader, uniforms: [] } });
            const [cols, rows] = [24, 48];
            field.resize({ cols, rows, cell: 1, dot: 1 });
            const black: [number, number, number] = [0, 0, 0];
            const clock = { time: 1, period: 5, shimmer: 0, shimmerSeconds: 1 };
            field.render(clock, 0, { ground: black, hueA: black, hueB: black }, null, { gridOnly: true });
            const gl = canvas.getContext("webgl")!;
            const pixels = new Uint8Array(cols * rows * 4);
            gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            return Math.max(...Array.from(pixels).filter((_, i) => i % 4 === 0));
          };`,
        );
        server = await startWallpaperServer({
          wallpaperDir: tmp,
          entryTsPath: probeEntry,
          seed: null,
        });
        view = await openView({
          width: 64,
          height: 64,
          url: `http://127.0.0.1:${server.port}/index.html`,
        });
        const largestStep = await view.evaluate<number>("window.runProbe()");
        expect(largestStep).toBe(0);
      } finally {
        view?.close();
        server?.stop(true);
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    },
    30_000,
  );
});
