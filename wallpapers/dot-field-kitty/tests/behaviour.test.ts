// Plays the kitty for half an hour of simulated time per case and checks what must always hold,
// at the fastest and slowest frame rates, with and without pointer input.
import { expect, test } from "bun:test";
import * as Brain from "../src/brain.ts";
import type { CatStateName } from "../src/types.ts";
import { scriptedPointer, seedRandom } from "../tools/harness.ts";

const WIDTH = 192;
const HEIGHT = 100;
const MINUTES = 30;

function play(
  framesPerSecond: number,
  withPointer: boolean,
): { seen: Set<CatStateName>; catches: number } {
  seedRandom(framesPerSecond + (withPointer ? 1 : 0));
  const world = Brain.createWorld(WIDTH, HEIGHT);
  const dt = 1 / framesPerSecond;
  const seen = new Set<CatStateName>();
  let catches = 0;
  let wasHeld = false;
  let heldFor = 0;
  for (let step = 0; step < MINUTES * 60 * framesPerSecond; step++) {
    if (withPointer) scriptedPointer(world, step, dt);
    Brain.update(world, dt);
    const { cat, ball } = world;
    seen.add(cat.state);
    for (const value of Object.values(cat.pose)) {
      expect(Number.isFinite(value)).toBe(true);
    }
    for (const value of [cat.x, cat.y, cat.vx, cat.vy, cat.energy, cat.turn]) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(cat.x >= 0 && cat.x <= WIDTH && cat.y >= 0 && cat.y <= HEIGHT).toBe(true);
    expect(ball.x >= 0 && ball.x <= WIDTH && ball.y >= 0 && ball.y <= HEIGHT).toBe(true);
    if (ball.held && !wasHeld) catches += 1;
    heldFor = ball.held ? heldFor + dt : 0;
    expect(heldFor).toBeLessThan(10);
    wasHeld = ball.held;
  }
  return { seen, catches };
}

for (const framesPerSecond of [240, 30]) {
  for (const withPointer of [false, true]) {
    test(`plays for ${MINUTES} minutes at ${framesPerSecond} frames a second${withPointer ? " with pointer input" : ""}`, () => {
      const { seen, catches } = play(framesPerSecond, withPointer);
      const expected: CatStateName[] = [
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
      for (const state of expected) expect(seen.has(state)).toBe(true);
      expect(catches).toBeGreaterThan(0);
    });
  }
}

test("with catching turned off the kitty never holds the ball", () => {
  seedRandom(7);
  const world = Brain.createWorld(WIDTH, HEIGHT);
  world.options.catchChance = 0;
  for (let step = 0; step < 10 * 60 * 60; step++) {
    Brain.update(world, 1 / 60);
    expect(world.ball.held).toBe(false);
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
      scriptedPointer(world, step, 1 / 60);
      Brain.update(world, 1 / 60);
      const { cat, ball } = world;
      for (const value of Object.values(cat.pose)) {
        expect(Number.isFinite(value)).toBe(true);
      }
      expect(Number.isFinite(cat.x + cat.y) && cat.x >= 0 && cat.x <= width && cat.y >= 0).toBe(
        true,
      );
      expect(ball.x >= 0 && ball.x <= width && ball.y >= 0 && ball.y <= height).toBe(true);
      expect(world.symbols.length).toBeLessThan(200);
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
    expect(world.cat.blink).toBe(0);
  }
});
