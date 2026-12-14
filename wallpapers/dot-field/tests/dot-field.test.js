import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DotFieldRenderer,
  PRESETS,
  computeLayout,
  directCloudAndTint,
  renderDotField,
} from "../render.js";

const ROOT = path.resolve(import.meta.dir, "..");

describe("wallpapers/dot-field/render.js", () => {
  test("z-slice-factored 3D Perlin matches direct shader math and wraps with zero seam error", () => {
    const renderer = new DotFieldRenderer(PRESETS.dark, {
      width: 640,
      height: 360,
      fps: 15,
      duration: 2,
    });
    const f0 = renderer.renderGridFrame(0);
    const fEnd = renderer.renderGridFrame(renderer.totalFrames);
    let diffSum = 0;
    for (let i = 0; i < f0.length; i++) diffSum += Math.abs(f0[i] - fEnd[i]);
    expect(diffSum / f0.length).toBeLessThanOrEqual(0.01);

    // Check mid-cycle z-slice equivalence against direct unfactored 3D gradient Perlin
    const midFrame = Math.floor(renderer.totalFrames / 3);
    const t = (midFrame / renderer.totalFrames) * renderer.timePeriod;
    const sampleCells = [
      [0, 0],
      [13, 7],
      [renderer.cols - 1, renderer.rows - 1],
    ];
    for (const [cx, cy] of sampleCells) {
      const idx = cy * renderer.cols + cx;
      const direct = directCloudAndTint(cx, cy, renderer.rows, t, renderer.timePeriod);
      const factored = renderer.sampleCloudAndTintAt(idx, t);
      expect(Math.abs(direct.clouds - factored.clouds)).toBeLessThan(1e-4);
      expect(Math.abs(direct.tint - factored.tint)).toBeLessThan(1e-4);
    }
  });

  test("passes expanded border-contrast check on built-in and dotfiles palettes, rejects overly loud fields", () => {
    const palettes = [
      PRESETS.dark,
      PRESETS.light,
      { ground: "#0e0e0e", border: "#3f3f3f", hues: ["#82b4fe", "#c09efc"] },
      { ground: "#e2e2e2", border: "#cbcbcb", hues: ["#2b61b0", "#764cb2"] },
    ];
    for (const palette of palettes) {
      const r = new DotFieldRenderer(palette, { width: 640, height: 360, fps: 15, duration: 2 });
      const { expanded } = r.pickCalmestStill();
      expect(() => r.assertBorderContrast(expanded)).not.toThrow();
    }

    const strict = new DotFieldRenderer(
      { ground: "#18181f", border: "#18181f", hues: ["#6898d4", "#9478d0"] },
      { width: 640, height: 360, fps: 15, duration: 2 },
    );
    const { expanded } = strict.pickCalmestStill();
    expect(() => strict.assertBorderContrast(expanded)).toThrow(/border/i);
  });

  test("handles non-divisible 2560x1440 dimensions cleanly (still-only)", async () => {
    const layout = computeLayout(2560, 1440);
    expect(layout.cell).toBe(7);
    expect(layout.dot).toBe(4);
    expect(layout.cols * layout.cell).toBeGreaterThanOrEqual(2560);
    expect(layout.rows * layout.cell).toBeGreaterThanOrEqual(1440);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "df-1440-"));
    try {
      const res = await renderDotField({
        outDir: tmp,
        palette: PRESETS.dark,
        width: 2560,
        height: 1440,
        fps: 15,
        duration: 2,
        stillOnly: true,
      });
      expect(fs.existsSync(res.stillPath)).toBe(true);
      const png = fs.readFileSync(res.stillPath);
      const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
      expect(view.getUint32(16, false)).toBe(2560);
      expect(view.getUint32(20, false)).toBe(1440);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("renders still.png and exact-frame-count loop.mp4 end-to-end", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "df-e2e-"));
    try {
      const res = await renderDotField({
        outDir: tmp,
        palette: PRESETS.light,
        width: 640,
        height: 360,
        fps: 15,
        duration: 2,
      });
      expect(fs.existsSync(res.stillPath)).toBe(true);
      expect(fs.existsSync(res.videoPath)).toBe(true);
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
        expect(probe.exitCode).toBe(0);
        const stream = JSON.parse(probe.stdout.toString()).streams[0];
        expect(stream.width).toBe(640);
        expect(stream.height).toBe(360);
        expect(Number(stream.nb_read_frames)).toBe(30);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("Lively manifest, properties, and assets are consistent", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "wallpaper.json"), "utf8"));
    const info = JSON.parse(fs.readFileSync(path.join(ROOT, "LivelyInfo.json"), "utf8"));
    const props = JSON.parse(fs.readFileSync(path.join(ROOT, "LivelyProperties.json"), "utf8"));
    const mainJs = fs.readFileSync(path.join(ROOT, "js/main.js"), "utf8");

    expect(manifest.name).toBe("dot-field");
    expect(manifest.engine).toBe("script");
    for (const rel of [info.FileName, info.Thumbnail, info.Preview, ...manifest.lively.files]) {
      expect(fs.existsSync(path.join(ROOT, rel))).toBe(true);
    }
    for (const shared of manifest.lively.shared) {
      expect(fs.existsSync(path.resolve(ROOT, "../../shared/web", shared))).toBe(true);
    }
    for (const key of Object.keys(props)) {
      expect(mainJs).toMatch(new RegExp(`\\b${key}\\b`));
    }
  });
});
