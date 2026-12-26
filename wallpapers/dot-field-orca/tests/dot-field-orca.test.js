import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dir, "..");
const read = (name) => fs.readFileSync(path.join(ROOT, name), "utf8");
const scripts = ["scenes", "swim", "dance", "raster", "orca"].map((name) => read(`js/${name}.js`));
const { Scenes, Dance, Orca } = new Function(
  `${scripts.join("\n")}
  return { Scenes, Dance, Orca };`,
)();

const FPS = 30;
const FRAMES = Dance.LOOP * FPS;

const apart = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
const furthest = (a, b) => Math.max(...a.map((value, i) => apart(value, b[i])));
const ups = (pose) => pose.frames.map((frame) => frame.up);
const poses = Dance.orcas.map((orca) =>
  Array.from({ length: FRAMES + 1 }, (_, frame) => Dance.pose(orca, frame / FPS)),
);

describe("wallpapers/dot-field-orca", () => {
  test("both orcas swim smoothly, stay on screen and keep their length through the whole loop", () => {
    for (const [which, orca] of Dance.orcas.entries()) {
      for (let frame = 0; frame < FRAMES; frame++) {
        const [pose, next] = [poses[which][frame], poses[which][frame + 1]];
        // The fastest part is the tail coming down for a slap.
        expect(furthest(pose.points, next.points)).toBeLessThan(0.045);
        expect(furthest(ups(pose), ups(next))).toBeLessThan(0.35);
        let long = 0;
        pose.points.forEach((point, i) => {
          expect(Math.abs(point[0])).toBeLessThan(0.86);
          expect(Math.abs(point[1])).toBeLessThan(0.5);
          if (i > 0) long += apart(point, pose.points[i - 1]);
        });
        expect(long).toBeCloseTo(orca.size, 6);
      }
    }
  });

  test("the two never swim through each other, fins included", () => {
    // How thick a body is around each joint, from its head to its tail.
    const thick = ({ calf: young, size }, i, joints) => {
      const s = i / (joints - 1);
      const share = s < 0.44 ? Math.sqrt(Math.min(1, s / 0.25)) : 1 - 1.4 * (s - 0.44);
      return 0.109 * (young ? 1.1 : 1) * size * share;
    };
    for (let frame = 0; frame < FRAMES; frame += 3) {
      const pair = poses.map((all) => all[frame]);
      if (apart(pair[0].points[13], pair[1].points[13]) > 0.45) continue;
      for (const [one, other] of [pair, pair.toReversed()]) {
        const joints = other.points.map((joint, j) => [
          ...joint,
          thick(other.orca, j, other.points.length),
        ]);
        let deepest = 0;
        for (const [{ place }] of Orca.model(one).parts) {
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
      expect(all.some((pose) => ups(pose)[8][2] < -0.8)).toBe(true);
      const heights = all.map((pose) => pose.points[8][2]);
      expect(Math.max(...heights)).toBeGreaterThan(0.04);
      expect(Math.min(...heights)).toBeLessThan(-0.18);
    }
    // Each leap leaves the water once and falls back into it once.
    const slaps = Dance.orcas.flatMap((orca) => orca.slaps).length;
    const leaps = (Dance.splashes.length - slaps) / 2;
    expect(leaps).toBe(4);
  });

  test("the loop ends exactly where it starts", () => {
    for (const orca of Dance.orcas) {
      const start = Dance.pose(orca, 0);
      const end = Dance.pose(orca, Dance.LOOP - 1e-7);
      expect(furthest(start.points, end.points)).toBeLessThan(1e-6);
      expect(furthest(ups(start), ups(end))).toBeLessThan(1e-5);
      const strokes = (end.scull - start.scull) / (2 * Math.PI);
      expect(Math.abs(strokes - Math.round(strokes))).toBeLessThan(1e-6);
    }
  });

  test("Lively's settings, the recorded modes and the scenes agree", () => {
    const properties = JSON.parse(read("LivelyProperties.json"));
    const manifest = JSON.parse(read("wallpaper.json"));
    expect(properties.scene.items).toEqual(Scenes.map((scene) => scene.name));
    expect(manifest.modes.map((mode) => manifest.web.modeSettings[mode].scene)).toEqual(
      Scenes.map((_, i) => i),
    );
    const settings = /const settings = (\{.*?\});/s.exec(read("js/main.js"))[1];
    expect(new Function(`return ${settings}`)()).toEqual(
      Object.fromEntries(Object.entries(properties).map(([name, { value }]) => [name, value])),
    );
  });

  test("the Lively package lists every script the page loads", () => {
    const { lively } = JSON.parse(read("wallpaper.json"));
    const loaded = [...read("index.html").matchAll(/<script src="([^"]+)">/g)].map((m) => m[1]);
    const packaged = [
      ...lively.files.filter((name) => name.endsWith(".js")),
      ...lively.shared.map((name) => `../../shared/web/${name}`),
    ];
    expect(loaded.toSorted()).toEqual(packaged.toSorted());
  });
});
