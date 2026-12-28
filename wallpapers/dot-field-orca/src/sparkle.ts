// The small lights over the water: sparks in the wake of each orca, the spray of a splash, part of which
// settles as stars, and the mist of a breath. Everything is worked out from the time alone.
import { behindNose, LOOP, orcas, since, splashes } from "./dance.ts";
import { wrap } from "./swim.ts";
import type { SceneConfig, Vec2, ViewTransform } from "./types.ts";

const SPARKS_PER_SECOND = 5;
const SPARK_SECONDS = 6;
const SPRAY_SECONDS = 4.5;
const SPRAY_DROPS = 210;
const BREATH_SECONDS = 3.4;
const PUFFS = 9;
const PUFF_EVERY = 0.07;
// The wind that carries a breath away.
const WIND: Vec2 = [-0.03, 0.05];
const TURN = 2 * Math.PI;

// A repeatable number from 0 to 1 for each pair of whole numbers.
function chance(a: number, b: number): number {
  const mixed = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return mixed - Math.floor(mixed);
}

function spot(
  ctx: CanvasRenderingContext2D,
  view: ViewTransform,
  x: number,
  y: number,
  alpha: number,
  glint = false,
): void {
  const [rawX, rawY] = view.place(x, y);
  const px = Math.floor(rawX);
  const py = Math.floor(rawY);
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillRect(px, py, 1, 1);
  if (!glint) return;
  ctx.globalAlpha = Math.min(1, alpha) * 0.4;
  ctx.fillRect(px - 1, py, 3, 1);
  ctx.fillRect(px, py - 1, 1, 3);
}

export function drawSparks(
  ctx: CanvasRenderingContext2D,
  view: ViewTransform,
  time: number,
  scene: SceneConfig,
): void {
  const total = LOOP * SPARKS_PER_SECOND;
  const newest = Math.floor(time * SPARKS_PER_SECOND);
  orcas.forEach((orca, which) => {
    for (let back = 0; back < SPARK_SECONDS * SPARKS_PER_SECOND; back++) {
      const id = wrap(newest - back, total);
      const left = id / SPARKS_PER_SECOND;
      const age = since(time, left);
      if (age > SPARK_SECONDS) continue;
      const seed = id + which * 10000;
      const [x, y] = behindNose(orca, left, 1);
      const angle = TURN * chance(seed, 1);
      const far = orca.size * (0.02 + 0.035 * age) * Math.sqrt(chance(seed, 2));
      const twinkle = 0.55 + 0.45 * Math.sin(TURN * (age * 0.8 + chance(seed, 4)));
      ctx.fillStyle = chance(seed, 5) < 0.6 ? scene.wakeA : scene.star;
      spot(
        ctx,
        view,
        x + Math.cos(angle) * far,
        y + Math.sin(angle) * far,
        Math.min(1, 3 * age) * (1 - age / SPARK_SECONDS) * twinkle,
        chance(seed, 6) < 0.3,
      );
    }
  });
  ctx.globalAlpha = 1;
}

// Spray is thrown from all round the body and slows down in the air. A few drops hang on as stars.
export function drawSpray(
  ctx: CanvasRenderingContext2D,
  view: ViewTransform,
  time: number,
  scene: SceneConfig,
): void {
  splashes.forEach((splash, which) => {
    const elapsed = since(time, splash.time);
    if (elapsed > SPRAY_SECONDS) return;
    const { dx, dy } = splash;
    for (let i = 0; i < SPRAY_DROPS * splash.strength; i++) {
      const seed = which * 1000 + i;
      // The drops leave one after another, from anywhere under the body.
      const age = elapsed - 0.22 * chance(seed, 7);
      if (age < 0) continue;
      const angle = TURN * chance(seed, 1);
      const from = 0.35 + 0.55 * chance(seed, 6);
      const throwing = (0.25 + 0.75 * chance(seed, 2) ** 1.6) * splash.strength;
      const flown = (at: number): number => from + 1.7 * throwing * (1 - Math.exp(-3.2 * at));
      const place = (at: number): Vec2 => {
        const ahead = Math.cos(angle) * splash.long * 0.55 * flown(at);
        const aside = Math.sin(angle) * splash.wide * 0.8 * flown(at);
        return [splash.x + dx * ahead - dy * aside, splash.y + dy * ahead + dx * aside];
      };
      const star = chance(seed, 4) < 0.14;
      const twinkle = 0.6 + 0.4 * Math.sin(TURN * (age * 1.2 + chance(seed, 3)));
      const lasts = 0.5 + 1.1 * chance(seed, 5);
      const alpha = star ? (1 - age / SPRAY_SECONDS) * twinkle : 1 - age / lasts;
      if (alpha <= 0) continue;
      ctx.fillStyle = star ? scene.star : scene.spray;
      const [sx, sy] = place(age);
      spot(ctx, view, sx, sy, alpha, star && twinkle > 0.8);
      // While it is fast, a drop draws a short streak.
      if (!star && age < 0.35) {
        const [px, py] = place(Math.max(0, age - 0.05));
        spot(ctx, view, px, py, 0.5 * alpha);
      }
    }
  });
  ctx.globalAlpha = 1;
}

// How thick a mist must be for each dot to show, in the same 8 x 8 pattern as the sea.
const PATTERN: number[][] = [0, 1, 2, 3, 4, 5, 6, 7].map((y) =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((x) => {
    let level = 0;
    for (const bit of [1, 2, 4]) {
      level = 4 * level + (((x ^ y) & bit) > 0 ? 2 : 0) + ((y & bit) > 0 ? 1 : 0);
    }
    return (level + 0.5) / 64;
  }),
);

interface BreathPuff {
  px: number;
  py: number;
  radius: number;
  thick: number;
}

// A breath is a few puffs of mist from the blowhole. Each shoots out, then grows and thins as the wind
// carries it off.
export function drawBreaths(
  ctx: CanvasRenderingContext2D,
  view: ViewTransform,
  time: number,
  scene: SceneConfig,
): void {
  ctx.fillStyle = scene.froth;
  for (const [which, orca] of orcas.entries()) {
    for (const breath of orca.breaths) {
      if (since(time, breath) > BREATH_SECONDS) continue;
      const puffs: BreathPuff[] = [];
      for (let i = 0; i < PUFFS; i++) {
        const start = breath + i * PUFF_EVERY;
        const age = since(time, start);
        const lasts = (BREATH_SECONDS - PUFFS * PUFF_EVERY) * (0.6 + 0.4 * chance(i, 7));
        if (age > lasts) continue;
        const seed = i + 100 * which;
        const [x, y] = behindNose(orca, start, 0.13);
        const angle = TURN * chance(seed, 1);
        const push = orca.size * 0.13 * chance(seed, 2) * (1 - Math.exp(-3 * age));
        const blown = age + 0.25 * age * age;
        const [px, py] = view.place(
          x + Math.cos(angle) * push + WIND[0] * blown,
          y + Math.sin(angle) * push + WIND[1] * blown,
        );
        const size = 0.025 + 0.075 * (1 - Math.exp(-1.3 * age));
        puffs.push({
          px,
          py,
          radius: view.unit * orca.size * size * (0.7 + 0.6 * chance(seed, 3)),
          thick: 0.62 * Math.min(1, age / 0.1) * (1 - age / lasts) ** 1.4,
        });
      }
      if (puffs.length === 0) continue;
      const edge = (side: (...values: number[]) => number, axis: "px" | "py"): number =>
        side(...puffs.map((puff) => puff[axis] + (side === Math.max ? 2 : -2) * puff.radius));
      const [left, right] = [Math.floor(edge(Math.min, "px")), Math.ceil(edge(Math.max, "px"))];
      const [top, bottom] = [Math.floor(edge(Math.min, "py")), Math.ceil(edge(Math.max, "py"))];
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          let clear = 1;
          for (const { px, py, radius, thick } of puffs) {
            clear *= 1 - thick * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / radius ** 2);
          }
          const mist = 1 - clear;
          if (mist < PATTERN[y & 7][x & 7]) continue;
          ctx.globalAlpha = 0.35 + 0.55 * mist;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
  ctx.globalAlpha = 1;
}
