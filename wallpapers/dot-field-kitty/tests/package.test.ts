// Checks that the frame-rust package files agree with the code: the settings project.json lists
// exist, the kitty list matches the coats, the zip bundles cleanly, and sun rays wrap cleanly.
import { expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { buildFrameZip } from "../../../tools/lib/frame.ts";
import { loadProjectJson, loadWallpaperManifest } from "../../../tools/lib/manifest.ts";
import * as Coats from "../src/coats.ts";
import { draw as drawMagic } from "../src/magic.ts";

const ROOT = path.resolve(import.meta.dir, "..");
const SHARED_SCENE = path.resolve(ROOT, "../../shared/scene");
const read = (name: string): string => fs.readFileSync(path.join(ROOT, name), "utf8");

test("the Kitty setting lists every coat in order, then the surprise choice", () => {
  const project = loadProjectJson(ROOT);
  const props = project.general?.properties;
  expect(props).toBeDefined();
  const kittyProp = props!.kitty;
  expect(kittyProp.type).toBe("combo");
  if (kittyProp.type === "combo") {
    expect(kittyProp.options.map((o) => o.label)).toEqual([...Coats.names, "Surprise me"]);
    expect(kittyProp.options.map((o) => o.value)).toEqual(
      Array.from({ length: Coats.names.length + 1 }, (_, i) => i),
    );
  }
});

test("every coat resolves to complete colours and a complete shape", () => {
  Coats.names.forEach((_name, index) => {
    for (const paleWhiskers of [true, false]) {
      const colours = Coats.colours(index, "#0E0E0E", "#26242B", paleWhiskers);
      const keys = [
        "body",
        "far",
        "belly",
        "marking",
        "line",
        "eye",
        "ear",
        "tail",
        "tailTip",
        "sock",
        "sockFar",
        "muzzle",
        "whisker",
      ] as const;
      for (const key of keys) {
        expect(colours[key]).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
    }
    for (const value of Object.values(Coats.shape(index))) {
      expect(value).not.toBeUndefined();
    }
  });
});

test("every interactive setting project.json offers is one the page reads", () => {
  const project = loadProjectJson(ROOT);
  const props = project.general?.properties ?? {};
  const page = read("src/main.ts");
  for (const [name, prop] of Object.entries(props)) {
    if (prop.type === "text") continue;
    expect(page).toMatch(new RegExp(`\\b${name}\\b`));
  }
});

test("frame-rust web zip bundles cleanly with all required files", async () => {
  const manifest = loadWallpaperManifest(ROOT);
  expect(manifest.name).toBe("dot-field-kitty");
  expect(manifest.frame.type).toBe("web");
  const result = await buildFrameZip({ wallpaperDir: ROOT, sharedSceneDir: SHARED_SCENE });
  const entryNames = result.entries.map((e) => e.name);
  expect(entryNames).toContain("project.json");
  expect(entryNames).toContain("index.html");
  expect(entryNames).toContain("app.js");
  expect(entryNames).toContain("preview.gif");
  expect(entryNames).toContain("thumbnail.jpg");
});

test("sun rays wrap cleanly between shimmer=0 and shimmer=1", () => {
  const recordRays = (shimmer: number): [number, number, number, number][] => {
    const segs: [number, number, number, number][] = [];
    let current: [number, number] = [0, 0];
    const ctx = {
      setTransform() {},
      createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
      fillRect() {},
      beginPath() {
        current = [0, 0];
      },
      moveTo(x: number, y: number) {
        current = [x, y];
      },
      lineTo(x: number, y: number) {
        segs.push([current[0], current[1], x, y]);
      },
      arc() {},
      stroke() {},
      fill() {},
    } as unknown as CanvasRenderingContext2D;
    drawMagic(
      ctx,
      { cols: 384, rows: 216, floorRow: 200 },
      { sun: "#F2A93B", firefly: "#C7860A", star: "#A66A00" },
      shimmer,
      0,
      20.1,
    );
    return segs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  const a = recordRays(0);
  const b = recordRays(1);
  expect(a.length).toBe(b.length);
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < 4; j++) {
      expect(Math.abs(a[i][j] - b[i][j])).toBeLessThan(1e-6);
    }
  }
});
