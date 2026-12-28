// Shared deterministic PRNG and scripted pointer input used by behaviour tests and fingerprinting.
import * as Brain from "../src/brain.ts";
import type { World } from "../src/types.ts";

export function seedRandom(seed: number): void {
  let state = seed;
  Math.random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function scriptedPointer(world: World, step: number, dt: number): void {
  const time = step * dt;
  const act = Math.floor(time / 20) % 4;
  const kitty = world.cat;
  if (act === 0 && time % 20 < 6) Brain.pointerMoved(world, kitty.x + 2, 30, dt);
  if (act === 1) {
    Brain.pointerMoved(world, 96 + 80 * Math.sin(time * 2.2), 8 + 6 * Math.sin(time * 5), dt);
  }
  if (act === 2 && step % 3 === 0) {
    Brain.pointerMoved(world, kitty.x + 3 * Math.sin(time * 6), kitty.y + 12, dt * 3);
  }
  if (act === 3 && step % Math.round(7 / dt) === 0) {
    Brain.clicked(world, 20 + ((step * 7) % 150), 30 + ((step * 3) % 40));
  }
}
