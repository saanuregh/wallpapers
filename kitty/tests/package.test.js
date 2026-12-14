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
      for (const key of ["body", "far", "belly", "marking", "line", "eye", "ear", "tail", "tailTip", "sock", "sockFar", "muzzle", "whisker"]) {
        assert.match(colours[key], /^#[0-9a-fA-F]{6}$/, `${name}: ${key}`);
      }
    }
    for (const [key, value] of Object.entries(Coats.shape(index))) assert.notStrictEqual(value, undefined, `${name}: ${key}`);
  });
});

test("every setting Lively offers is one the page reads", () => {
  const page = read("js/main.js");
  for (const name of Object.keys(properties)) assert.match(page, new RegExp(`\\b${name}\\b`), name);
});

test("every file the package names exists", () => {
  for (const name of [info.FileName, info.Thumbnail, info.Preview, ...scripts()]) {
    assert.ok(fs.existsSync(path.join(ROOT, name)), name);
  }
});
