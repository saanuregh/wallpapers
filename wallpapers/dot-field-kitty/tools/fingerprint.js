"use strict";
// Prints a fingerprint of the kitty's behaviour: a hash of every position and pose over a
// twenty-minute run with repeatable random numbers and scripted pointer input.
//
//   node tools/fingerprint.js
//
// Run it before and after a change that must not alter behaviour, such as moving code between
// files; the two fingerprints must be identical. A change that is meant to alter behaviour
// changes the fingerprint, so there is no stored value to compare with.
const crypto = require("crypto");
const { loadWallpaper, seedRandom, scriptedPointer } = require("./load.js");

const MINUTES = 20;
const FRAMES_PER_SECOND = 60;

seedRandom(12345);
const { Brain } = loadWallpaper();
const world = Brain.createWorld(192, 100);
const hash = crypto.createHash("sha256");
const dt = 1 / FRAMES_PER_SECOND;
const steps = MINUTES * 60 * FRAMES_PER_SECOND;
for (let step = 0; step < steps; step++) {
  scriptedPointer(Brain, world, step, dt);
  // Three quarters of the way through, the kitty is sent home for ten seconds.
  if (step === Math.round(steps * 0.75)) world.homing = { x: 50, facing: 1 };
  if (step === Math.round(steps * 0.75) + 10 * FRAMES_PER_SECOND) world.homing = null;
  Brain.update(world, dt);
  const { cat, ball } = world;
  hash.update(
    [
      cat.state,
      cat.x,
      cat.y,
      cat.vx,
      cat.vy,
      cat.facing,
      cat.turn,
      cat.energy,
      cat.look.x,
      cat.look.y,
      ball.x,
      ball.y,
      ball.vx,
      ball.vy,
      ball.held,
      world.symbols.length,
      JSON.stringify(cat.pose),
    ].join("|"),
  );
}
console.log(hash.digest("hex"));
