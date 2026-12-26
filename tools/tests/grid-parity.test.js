import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openView, resolveChromePath } from "../lib/webview.js";
import {
  expandGridToRgb24,
  recordWebWallpaper,
  startWallpaperServer,
  verifyGridParity,
} from "../record-web.js";

const REPO_ROOT = path.resolve(import.meta.dir, "../..");
const KITTY_DIR = path.join(REPO_ROOT, "wallpapers", "dot-field-kitty");
const ORCA_DIR = path.join(REPO_ROOT, "wallpapers", "dot-field-orca");
const HAS_WEBVIEW = process.platform === "darwin" || Boolean(resolveChromePath());

describe("tools/record-web.js", () => {
  test("expandGridToRgb24 matches field.js dot sizing and clipping math", () => {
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
    const px = (x, y) => {
      const i = (y * 18 + x) * 3;
      return [rgb[i], rgb[i + 1], rgb[i + 2]];
    };
    expect(px(5, 5)).toEqual([100, 110, 120]);
    expect(px(6, 5)).toEqual([10, 20, 30]);
    expect(px(17, 7)).toEqual([200, 210, 220]);
    expect(px(17, 8)).toEqual([10, 20, 30]);
  });

  test.skipIf(!HAS_WEBVIEW)(
    "grid-export expansion matches full WebGL Pass 2 render pixel-for-pixel and records a valid loop",
    async () => {
      const parity = await verifyGridParity({
        wallpaperDir: KITTY_DIR,
        repoRoot: REPO_ROOT,
        width: 640,
        height: 360,
        mode: "dark",
      });
      expect(parity.meanAbsDiff).toBeLessThanOrEqual(1.0);
      expect(parity.maxAbsDiff).toBeLessThanOrEqual(2);

      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-kitty-rec-"));
      try {
        const res = await recordWebWallpaper({
          wallpaperDir: KITTY_DIR,
          repoRoot: REPO_ROOT,
          outDir: tmp,
          mode: "dark",
          width: 640,
          height: 360,
          fps: 15,
          duration: 6,
        });
        expect(fs.existsSync(res.stillPath)).toBe(true);
        expect(fs.existsSync(res.videoPath)).toBe(true);
        expect(res.loopCheck.ok).toBe(true);
        const ffprobe = Bun.which("ffprobe");
        if (ffprobe) {
          const probe = Bun.spawnSync([
            ffprobe,
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-count_frames",
            "-show_entries",
            "stream=width,height,nb_read_frames",
            "-of",
            "json",
            res.videoPath,
          ]);
          const stream = JSON.parse(probe.stdout.toString()).streams[0];
          expect(stream.width).toBe(640);
          expect(stream.height).toBe(360);
          expect(Number(stream.nb_read_frames)).toBe(90);
        }
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    },
    30_000,
  );

  test.skipIf(!HAS_WEBVIEW)(
    "records the same video when the browser's resize event arrives late",
    async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-kitty-resize-"));
      const wallpaperDir = path.join(tmp, "wallpapers", "dot-field-kitty");
      const record = async (name) => {
        const { videoPath } = await recordWebWallpaper({
          wallpaperDir,
          repoRoot: tmp,
          outDir: path.join(tmp, name),
          mode: "light",
          width: 640,
          height: 360,
          fps: 15,
          duration: 6,
        });
        return Bun.hash(fs.readFileSync(videoPath));
      };
      try {
        fs.cpSync(path.join(REPO_ROOT, "shared"), path.join(tmp, "shared"), { recursive: true });
        fs.cpSync(KITTY_DIR, wallpaperDir, { recursive: true });
        const onTime = await record("on-time");
        // loopBackground is the recorder's last call before the first frame.
        fs.appendFileSync(
          path.join(wallpaperDir, "js", "main.js"),
          `
          const { loopBackground } = window.wallpaper;
          window.wallpaper.loopBackground = (seconds) => {
            loopBackground(seconds);
            window.dispatchEvent(new Event("resize"));
          };`,
        );
        expect(await record("late")).toBe(onTime);
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    },
    30_000,
  );

  test.skipIf(!HAS_WEBVIEW)(
    "grid export matches the full render in every scene of a wallpaper with its own background",
    async () => {
      const modes = JSON.parse(
        fs.readFileSync(path.join(ORCA_DIR, "wallpaper.json"), "utf8"),
      ).modes;
      for (const mode of modes) {
        const parity = await verifyGridParity({
          wallpaperDir: ORCA_DIR,
          repoRoot: REPO_ROOT,
          mode,
        });
        expect(parity.maxAbsDiff).toBeLessThanOrEqual(2);
      }
    },
    30_000,
  );
});

describe("shared/web/field.js", () => {
  // SwiftShader never had this fault, so the test needs lavapipe (as on CI) or a real GPU to catch it.
  test.skipIf(!HAS_WEBVIEW)(
    "noise has no seam where a position a hair below zero is moved by a whole number",
    async () => {
      const entryRelPath = "wallpapers/dot-field-orca/index.html";
      const server = startWallpaperServer({ repoRoot: REPO_ROOT, entryRelPath, seed: null });
      let view = null;
      try {
        const url = `http://127.0.0.1:${server.port}/${entryRelPath}?manual`;
        view = await openView({ width: 64, height: 64, url });
        // Each column steps to just below zero along x, y or z, from another place. Each row makes the
        // step smaller, like the push of a splash's fading ring.
        const largestStep = await view.evaluate(`(() => {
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
          const field = Field.create(canvas, { background: { shader, uniforms: [] } });
          const [cols, rows] = [24, 48];
          field.resize({ cols, rows, cell: 1, dot: 1 });
          const black = [0, 0, 0];
          const clock = { time: 1, period: 5, shimmer: 0, shimmerSeconds: 1 };
          field.render(clock, 0, { ground: black, hueA: black, hueB: black }, null, { gridOnly: true });
          const gl = canvas.getContext("webgl");
          const pixels = new Uint8Array(cols * rows * 4);
          gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          return Math.max(...pixels.filter((_, i) => i % 4 === 0));
        })()`);
        expect(largestStep).toBe(0);
      } finally {
        view?.close();
        server.stop(true);
      }
    },
    30_000,
  );
});
