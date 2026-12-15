import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { render } from "../render.js";

const ROOT = path.resolve(import.meta.dir, "..");
const SHARED = path.resolve(ROOT, "../../shared/web");

// Plays one live frame of the wallpaper without a browser and returns what it asked to draw.
function liveFrame(changes) {
  const draws = [];
  const page = {
    location: { search: "?manual" },
    innerWidth: 640,
    innerHeight: 360,
    addEventListener() {},
  };
  const document = {
    body: { style: {} },
    getElementById: () => ({ addEventListener() {} }),
  };
  const source = ["colour.js", "field.js", "runner.js"]
    .map((file) => fs.readFileSync(path.join(SHARED, file), "utf8"))
    .join("\n");
  const main = fs.readFileSync(path.join(ROOT, "js/main.js"), "utf8");
  new Function(
    "window",
    "document",
    "location",
    "draws",
    `${source}
    Field.create = () => ({ resize() {}, render: (...args) => draws.push(args) });
    ${main}`,
  )(page, document, page.location, draws);
  for (const [name, value] of Object.entries(changes)) page.livelyPropertyListener(name, value);
  page.wallpaper.step(0, 5);
  const [, , colours, , options] = draws.at(-1);
  return { colours, options, background: document.body.style.background };
}

describe("wallpapers/dot-field-oled", () => {
  test("keeps a black background and shifts pixels whatever the user customises", () => {
    const props = JSON.parse(fs.readFileSync(path.join(ROOT, "LivelyProperties.json"), "utf8"));
    expect(Object.keys(props)).toEqual([
      "dotColorA",
      "dotColorB",
      "dotGrid",
      "cloudSpeed",
      "frameRate",
    ]);

    const frame = liveFrame({ dotColorA: "#FF0000", dotGrid: 20, groundColor: "#FFFFFF" });
    expect([...frame.colours.ground]).toEqual([0, 0, 0]);
    expect([...frame.colours.hueA]).toEqual([1, 0, 0]);
    expect(frame.background).toBe("#000000");
    expect(frame.options.shift).toEqual([5, 0]);
    expect(frame.options.thin).toBeGreaterThan(0);
  });

  test("pixel shift moves one pixel at a time and visits every position equally often", () => {
    const source = fs.readFileSync(path.join(SHARED, "field.js"), "utf8");
    const { pixelShift } = new Function(`${source}\nreturn Field;`)();
    const size = 24;
    const cycle = 2 * size * size;
    const visits = new Map();
    let [lastX, lastY] = pixelShift(cycle - 1, size);
    for (let minute = cycle; minute < 3 * cycle; minute++) {
      const [x, y] = pixelShift(minute, size);
      expect(Math.abs(x - lastX) + Math.abs(y - lastY)).toBeLessThanOrEqual(1);
      visits.set(`${x},${y}`, (visits.get(`${x},${y}`) ?? 0) + 1);
      [lastX, lastY] = [x, y];
    }
    expect(visits.size).toBe(size * size);
    expect(new Set(visits.values())).toEqual(new Set([4]));
  });

  test("renders a still and a loop", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "df-oled-"));
    try {
      const res = await render({ outDir: tmp, width: 640, height: 360, fps: 15, duration: 2 });
      const decoded = Bun.spawnSync(
        ["ffmpeg", "-v", "error", "-i", res.stillPath, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        { maxBuffer: 640 * 360 * 4 },
      ).stdout;
      // One area is a whole 8x8 block of dots, so a dot that never turns off would fail every area.
      const size = 24;
      let areas = 0;
      let black = 0;
      for (let top = 0; top + size <= 360; top += size) {
        for (let left = 0; left + size <= 640; left += size) {
          areas++;
          let lit = false;
          for (let y = top; y < top + size; y++) {
            const row = decoded.subarray((y * 640 + left) * 3, (y * 640 + left + size) * 3);
            if (row.some((value) => value > 0)) lit = true;
          }
          if (!lit) black++;
        }
      }
      expect(black / areas).toBeGreaterThan(0.3);
      expect(fs.existsSync(res.videoPath)).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
