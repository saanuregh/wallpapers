import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveChromePath } from "../lib/webview.js";
import { expandGridToRgb24, recordWebWallpaper, verifyGridParity } from "../record-web.js";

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
          encoder: "ffv1",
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
