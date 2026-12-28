import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { buildFrameZip } from "../../../tools/lib/frame.ts";
import { loadProjectJson, loadWallpaperManifest } from "../../../tools/lib/manifest.ts";
import { LOOP, orcas, pose, splashes } from "../src/dance.ts";
import { DEFAULT_SETTINGS } from "../src/main.ts";
import { model as orcaModel } from "../src/orca.ts";
import { SCENES } from "../src/scenes.ts";
import type { OrcaPose, OrcaSpec, Vec3 } from "../src/types.ts";

const ROOT = path.resolve(import.meta.dir, "..");
const REPO_ROOT = path.resolve(ROOT, "../..");
const read = (name: string): string => fs.readFileSync(path.join(ROOT, name), "utf8");

const FPS = 30;
const FRAMES = LOOP * FPS;

const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const furthest = (a: Vec3[], b: Vec3[]): number =>
  Math.max(...a.map((value, i) => apart(value, b[i])));
const ups = (p: OrcaPose): Vec3[] => p.frames.map((frame) => frame.up);
const poses: OrcaPose[][] = orcas.map((orca) =>
  Array.from({ length: FRAMES + 1 }, (_, frame) => pose(orca, frame / FPS)),
);

describe("wallpapers/dot-field-orca", () => {
  test("both orcas swim smoothly, stay on screen and keep their length through the whole loop", () => {
    for (const [which, orca] of orcas.entries()) {
      for (let frame = 0; frame < FRAMES; frame++) {
        const [current, next] = [poses[which][frame], poses[which][frame + 1]];
        // The fastest part is the tail coming down for a slap.
        expect(furthest(current.points, next.points)).toBeLessThan(0.045);
        expect(furthest(ups(current), ups(next))).toBeLessThan(0.35);
        let long = 0;
        current.points.forEach((point, i) => {
          expect(Math.abs(point[0])).toBeLessThan(0.86);
          expect(Math.abs(point[1])).toBeLessThan(0.5);
          if (i > 0) long += apart(point, current.points[i - 1]);
        });
        expect(long).toBeCloseTo(orca.size, 6);
      }
    }
  });

  test("the two never swim through each other, fins included", () => {
    // How thick a body is around each joint, from its head to its tail.
    const thick = ({ calf: young, size }: OrcaSpec, i: number, joints: number): number => {
      const s = i / (joints - 1);
      const share = s < 0.44 ? Math.sqrt(Math.min(1, s / 0.25)) : 1 - 1.4 * (s - 0.44);
      return 0.109 * (young ? 1.1 : 1) * size * share;
    };
    for (let frame = 0; frame < FRAMES; frame += 3) {
      const pair = poses.map((all) => all[frame]);
      if (apart(pair[0].points[13], pair[1].points[13]) > 0.45) continue;
      for (const [one, other] of [pair, pair.toReversed()]) {
        const joints: [number, number, number, number][] = other.points.map((joint, j) => [
          joint[0],
          joint[1],
          joint[2],
          thick(other.orca, j, other.points.length),
        ]);
        let deepest = 0;
        for (const [{ place }] of orcaModel(one).parts) {
          for (let i = 0; i < place.length; i += 3) {
            for (const [x, y, z, radius] of joints) {
              const away = Math.hypot(x - place[i], y - place[i + 1], z - place[i + 2]);
              deepest = Math.max(deepest, radius - away);
            }
          }
        }
        expect({ time: frame / FPS, calf: one.orca.calf, deepest }).toEqual({
          time: frame / FPS,
          calf: one.orca.calf,
          deepest: 0,
        });
      }
    }
  });

  test("the dance shows the belly, leaps, dives and marks each splash", () => {
    for (const all of poses) {
      expect(all.some((p) => ups(p)[8][2] < -0.8)).toBe(true);
      const heights = all.map((p) => p.points[8][2]);
      expect(Math.max(...heights)).toBeGreaterThan(0.04);
      expect(Math.min(...heights)).toBeLessThan(-0.18);
    }
    // Each leap leaves the water once and falls back into it once.
    const slaps = orcas.flatMap((orca) => orca.slaps).length;
    const leaps = (splashes.length - slaps) / 2;
    expect(leaps).toBe(4);
  });

  test("the loop ends exactly where it starts", () => {
    for (const orca of orcas) {
      const start = pose(orca, 0);
      const end = pose(orca, LOOP - 1e-7);
      expect(furthest(start.points, end.points)).toBeLessThan(1e-6);
      expect(furthest(ups(start), ups(end))).toBeLessThan(1e-5);
      const strokes = (end.scull - start.scull) / (2 * Math.PI);
      expect(Math.abs(strokes - Math.round(strokes))).toBeLessThan(1e-6);
    }
  });

  test("project.json settings, recorded modes and scenes agree", () => {
    const project = loadProjectJson(ROOT);
    const manifest = loadWallpaperManifest(ROOT);
    const properties = project.general?.properties ?? {};
    const sceneProp = properties.scene;
    expect(sceneProp?.type).toBe("combo");
    if (sceneProp?.type === "combo") {
      expect(sceneProp.options.map((o) => o.label)).toEqual(SCENES.map((s) => s.name));
      expect(sceneProp.options.map((o) => o.value)).toEqual(SCENES.map((_, i) => i));
    }
    expect(manifest.still.engine).toBe("web");
    if (manifest.still.engine === "web") {
      const modeSettings = manifest.still.modeSettings ?? {};
      expect(manifest.modes.map((mode) => modeSettings[mode]?.scene)).toEqual(
        SCENES.map((_, i) => i),
      );
    }
    expect(DEFAULT_SETTINGS).toEqual(
      Object.fromEntries(
        Object.entries(properties)
          .filter(([, p]) => p.type !== "text")
          .map(([name, p]) => [name, p.type !== "text" ? p.value : undefined]),
      ),
    );
  });

  test("buildFrameZip bundles app.js and packages project.json + assets", async () => {
    const result = await buildFrameZip({
      wallpaperDir: ROOT,
      sharedSceneDir: path.join(REPO_ROOT, "shared/scene"),
    });
    const names = result.entries.map((e) => e.name).toSorted();
    expect(names).toEqual(["app.js", "index.html", "preview.gif", "project.json", "thumbnail.jpg"]);
    const html = read("index.html");
    expect(html).toContain('<script src="app.js"></script>');
  });
});
