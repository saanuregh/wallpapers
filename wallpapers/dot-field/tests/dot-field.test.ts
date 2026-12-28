import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildFrameZip } from "../../../tools/lib/frame.ts";
import { loadProjectJson, loadWallpaperManifest } from "../../../tools/lib/manifest.ts";
import {
  DotFieldRenderer,
  PRESETS,
  computeLayout,
  directCloudAndTint,
  renderDotField,
} from "../render.ts";

const ROOT = path.resolve(import.meta.dir, "..");
const SHARED_SCENE = path.resolve(ROOT, "../../shared/scene");

describe("wallpapers/dot-field", () => {
  test("z-slice-factored 3D Perlin matches direct shader math and wraps with zero seam error", () => {
    const renderer = new DotFieldRenderer(PRESETS.dark, { width: 640, height: 360 });
    const f0 = renderer.renderGridFrame(0);
    const fEnd = renderer.renderGridFrame(renderer.totalFrames);
    let diffSum = 0;
    for (let i = 0; i < f0.length; i++) diffSum += Math.abs(f0[i] - fEnd[i]);
    expect(diffSum / f0.length).toBeLessThanOrEqual(0.01);

    const midFrame = Math.floor(renderer.totalFrames / 3);
    const t = (midFrame / renderer.totalFrames) * renderer.timePeriod;
    const sampleCells: Array<[number, number]> = [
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
      { ground: "#0e0e0e", border: "#3f3f3f", hues: ["#82b4fe", "#c09efc"] as [string, string] },
      { ground: "#e2e2e2", border: "#cbcbcb", hues: ["#2b61b0", "#764cb2"] as [string, string] },
    ];
    for (const palette of palettes) {
      const r = new DotFieldRenderer(palette, { width: 640, height: 360 });
      const { expanded } = r.pickCalmestStill();
      expect(() => r.assertBorderContrast(expanded)).not.toThrow();
    }

    const strict = new DotFieldRenderer(
      { ground: "#18181f", border: "#18181f", hues: ["#6898d4", "#9478d0"] },
      { width: 640, height: 360 },
    );
    const { expanded } = strict.pickCalmestStill();
    expect(() => strict.assertBorderContrast(expanded)).toThrow(/border/i);
  });

  test("handles non-divisible 2560x1440 dimensions cleanly", async () => {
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

  test("native wgpu scene manifest, properties, material bindings, and shader agree", async () => {
    const manifest = loadWallpaperManifest(ROOT);
    const project = loadProjectJson(ROOT);
    const mat = JSON.parse(fs.readFileSync(path.join(ROOT, "materials/dotfield.json"), "utf8")) as {
      passes: Array<{
        shader: string;
        usershadervalues: Record<string, string>;
        combos?: Record<string, { user?: string } | number>;
      }>;
    };
    const frag = fs.readFileSync(path.join(SHARED_SCENE, "dotfield.frag"), "utf8");

    expect(manifest.name).toBe("dot-field");
    expect(manifest.frame.type).toBe("scene");
    expect(project.type).toBe("scene");
    expect(project.general?.supportsaudioprocessing).toBe(true);

    const editableProps = Object.entries(project.general?.properties ?? {})
      .filter(([, p]) => p.type !== "text")
      .map(([k]) => k);
    const comboUsers = Object.values(mat.passes[0].combos ?? {})
      .filter(
        (entry): entry is { user: string } =>
          typeof entry === "object" && entry !== null && typeof entry.user === "string",
      )
      .map((entry) => entry.user);
    const boundProps = [...Object.keys(mat.passes[0].usershadervalues), ...comboUsers];
    expect(boundProps.toSorted()).toEqual(editableProps.toSorted());

    for (const materialKey of Object.values(mat.passes[0].usershadervalues)) {
      expect(frag).toContain(`"material":"${materialKey}"`);
    }
    expect(frag).toContain("#if AUDIOREACTIVE");
    expect(frag).toContain("g_AudioSpectrum16Left");
    expect(frag).toContain("g_AudioSpectrum16Right");

    const zip = await buildFrameZip({ wallpaperDir: ROOT, sharedSceneDir: SHARED_SCENE });
    expect(zip.entries.map((e) => e.name)).toContain("shaders/dotfield.frag");
    expect(zip.entries.map((e) => e.name)).toContain("shaders/dotfield.vert");
  });
});
