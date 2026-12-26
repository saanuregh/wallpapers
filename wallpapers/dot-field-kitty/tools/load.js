"use strict";
// Loads the wallpaper's logic into Bun/Node, without a browser: every script index.html names
// except those that only draw on a page (the WebGL renderer, the sky effects and the page wiring).
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const NEEDS_A_PAGE = new Set(["field.js", "runner.js", "magic.js", "main.js"]);

function scripts() {
  const page = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  return [...page.matchAll(/<script src="([^"]+)">/g)].map((match) => match[1]);
}

function loadWallpaper() {
  const source = scripts()
    .filter((script) => !NEEDS_A_PAGE.has(path.basename(script)))
    .map((script) => fs.readFileSync(path.resolve(ROOT, script), "utf8"))
    .join("\n");
  // Wrap in a function scope so repeated loads across test files do not collide in global scope.
  return new Function(`${source}\nreturn { Colour, Coats, Cat, Toys, Mind, Play, Brain };`)();
}

// Replaces Math.random with a repeatable sequence, so a run can be compared with another.
function seedRandom(seed) {
  let state = seed;
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// Scripted pointer input for a run: wiggling near the floor, petting the kitty, clicking to send
// the ball somewhere, and hovering above the kitty, each for twenty seconds in turn.
function scriptedPointer(Brain, world, step, dt) {
  const time = step * dt;
  const act = Math.floor(time / 20) % 4;
  const kitty = world.cat;
  if (act === 0 && time % 20 < 6) Brain.pointerMoved(world, kitty.x + 2, 30, dt);
  if (act === 1)
    Brain.pointerMoved(world, 96 + 80 * Math.sin(time * 2.2), 8 + 6 * Math.sin(time * 5), dt);
  if (act === 2 && step % 3 === 0)
    Brain.pointerMoved(world, kitty.x + 3 * Math.sin(time * 6), kitty.y + 12, dt * 3);
  if (act === 3 && step % Math.round(7 / dt) === 0)
    Brain.clicked(world, 20 + ((step * 7) % 150), 30 + ((step * 3) % 40));
}

module.exports = { ROOT, scripts, loadWallpaper, seedRandom, scriptedPointer };
