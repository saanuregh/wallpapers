"use strict";
// Checks that the files Lively reads agree with the code: the settings it lists exist, the kitty
// list matches the coats, and every file the package names is there.
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");
const { ROOT, scripts, loadWallpaper } = require("../tools/load.js");

const read = (name) => fs.readFileSync(path.join(ROOT, name), "utf8");
const properties = JSON.parse(read("LivelyProperties.json"));
const info = JSON.parse(read("LivelyInfo.json"));
const { Coats } = loadWallpaper();

test("the Kitty setting lists every coat in order, then the surprise choice", () => {
  assert.deepStrictEqual(properties.kitty.items, [...Coats.names, "Surprise me"]);
});

test("every coat resolves to complete colours and a complete shape", () => {
  Coats.names.forEach((name, index) => {
    for (const paleWhiskers of [true, false]) {
      const colours = Coats.colours(index, "#0E0E0E", "#26242B", paleWhiskers);
      for (const key of [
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
      ]) {
        assert.match(colours[key], /^#[0-9a-fA-F]{6}$/, `${name}: ${key}`);
      }
    }
    for (const [key, value] of Object.entries(Coats.shape(index)))
      assert.notStrictEqual(value, undefined, `${name}: ${key}`);
  });
});

test("every setting Lively offers is one the page reads", () => {
  const page = read("js/main.js");
  for (const name of Object.keys(properties)) assert.match(page, new RegExp(`\\b${name}\\b`), name);
});

test("every file the package names exists", () => {
  for (const name of [info.FileName, info.Thumbnail, info.Preview, ...scripts()]) {
    assert.ok(fs.existsSync(path.resolve(ROOT, name)), name);
  }
  const manifest = JSON.parse(read("wallpaper.json"));
  assert.strictEqual(manifest.name, "dot-field-kitty");
  assert.strictEqual(manifest.engine, "web");
  for (const rel of manifest.lively.files) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
  }
  for (const shared of manifest.lively.shared) {
    assert.ok(fs.existsSync(path.resolve(ROOT, "../../shared/web", shared)), shared);
  }
});

test("sun rays wrap cleanly between shimmer=0 and shimmer=1", () => {
  const magicSource = read("js/magic.js");
  const Magic = new Function(`${magicSource}\nreturn Magic;`)();
  const recordRays = (shimmer) => {
    const segs = [];
    let current = null;
    const ctx = {
      setTransform() {},
      createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
      fillRect() {},
      beginPath() {
        current = [];
      },
      moveTo(x, y) {
        current = [x, y];
      },
      lineTo(x, y) {
        segs.push([...current, x, y]);
      },
      arc() {},
      stroke() {},
      fill() {},
    };
    Magic.draw(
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
  assert.strictEqual(a.length, b.length);
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < 4; j++) {
      assert.ok(
        Math.abs(a[i][j] - b[i][j]) < 1e-6,
        `ray ${i} coord ${j}: ${a[i][j]} vs ${b[i][j]}`,
      );
    }
  }
});
