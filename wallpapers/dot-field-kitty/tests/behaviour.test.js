"use strict";
// Plays the kitty for half an hour of simulated time per case and checks what must always hold,
// at the fastest and slowest frame rates the wallpaper offers, with and without pointer input.
const assert = require("node:assert");
const { test } = require("node:test");
const { loadWallpaper, seedRandom, scriptedPointer } = require("../tools/load.js");

const WIDTH = 192;
const HEIGHT = 100;
const MINUTES = 30;
const { Brain } = loadWallpaper();

function play(framesPerSecond, withPointer) {
  seedRandom(framesPerSecond + (withPointer ? 1 : 0));
  const world = Brain.createWorld(WIDTH, HEIGHT);
  const dt = 1 / framesPerSecond;
  const seen = new Set();
  let catches = 0;
  let wasHeld = false;
  let heldFor = 0;
  for (let step = 0; step < MINUTES * 60 * framesPerSecond; step++) {
    if (withPointer) scriptedPointer(Brain, world, step, dt);
    Brain.update(world, dt);
    const { cat, ball } = world;
    seen.add(cat.state);
    for (const [name, value] of Object.entries(cat.pose))
      assert.ok(Number.isFinite(value), `pose.${name} in ${cat.state}`);
    for (const name of ["x", "y", "vx", "vy", "energy", "turn"])
      assert.ok(Number.isFinite(cat[name]), `${name} in ${cat.state}`);
    assert.ok(
      cat.x >= 0 && cat.x <= WIDTH && cat.y >= 0 && cat.y <= HEIGHT,
      `kitty on screen in ${cat.state}`,
    );
    assert.ok(ball.x >= 0 && ball.x <= WIDTH && ball.y >= 0 && ball.y <= HEIGHT, "ball on screen");
    if (ball.held && !wasHeld) catches += 1;
    heldFor = ball.held ? heldFor + dt : 0;
    assert.ok(heldFor < 10, "a caught ball is let go");
    wasHeld = ball.held;
  }
  return { seen, catches };
}

for (const framesPerSecond of [240, 30]) {
  for (const withPointer of [false, true]) {
    test(`plays for ${MINUTES} minutes at ${framesPerSecond} frames a second${withPointer ? " with pointer input" : ""}`, () => {
      const { seen, catches } = play(framesPerSecond, withPointer);
      const expected = [
        "sit",
        "walk",
        "nap",
        "notice",
        "chase",
        "crouch",
        "pounce",
        "land",
        "approach",
        "bat",
        "hug",
      ];
      if (withPointer) expected.push("pet", "hop");
      for (const state of expected) assert.ok(seen.has(state), `the kitty never did "${state}"`);
      assert.ok(catches > 0, "the kitty never caught the ball");
    });
  }
}

test("with catching turned off the kitty never holds the ball", () => {
  seedRandom(7);
  const world = Brain.createWorld(WIDTH, HEIGHT);
  world.options.catchChance = 0;
  for (let step = 0; step < 10 * 60 * 60; step++) {
    Brain.update(world, 1 / 60);
    assert.ok(!world.ball.held);
  }
});

for (const [width, height] of [
  [60, 28],
  [420, 70],
  [96, 170],
]) {
  test(`plays on an awkward ${width} by ${height} screen`, () => {
    seedRandom(width);
    const world = Brain.createWorld(width, height);
    world.options.sparkles = true;
    for (let step = 0; step < 15 * 60 * 60; step++) {
      scriptedPointer(Brain, world, step, 1 / 60);
      Brain.update(world, 1 / 60);
      const { cat, ball } = world;
      for (const [name, value] of Object.entries(cat.pose))
        assert.ok(Number.isFinite(value), `pose.${name} in ${cat.state}`);
      assert.ok(
        Number.isFinite(cat.x + cat.y) && cat.x >= 0 && cat.x <= width && cat.y >= 0,
        `kitty on screen in ${cat.state}`,
      );
      assert.ok(
        ball.x >= 0 && ball.x <= width && ball.y >= 0 && ball.y <= height,
        "ball on screen",
      );
      assert.ok(world.symbols.length < 200, "symbols do not pile up");
    }
  });
}

test("homing suppresses new blinks so loop seams keep eyes open", () => {
  seedRandom(13);
  const world = Brain.createWorld(WIDTH, HEIGHT);
  world.homing = { x: WIDTH * 0.3, facing: 1, ballX: WIDTH * 0.6 };
  world.cat.blink = 0;
  world.cat.blinkIn = 0.01;
  for (let step = 0; step < 300; step++) {
    Brain.update(world, 1 / 60);
    assert.strictEqual(world.cat.blink, 0, "new blink started while homing");
  }
});
