// The dance seen from above. The two circle the moon's reflection, then head out into open water, where
// the calf swims over its mother's upturned belly, rolls, and slips under her. They rest side by side
// and breathe; she slaps the water with her tail, dives, and breaches across the moon while the calf
// leaps and hops after her.
//
// Places are in world units: 1 is the height of the screen, x runs right and y up from its middle, and z
// out of the water from its surface.
import { ease, path as swimPath, spine, wrap as swimWrap } from "./swim.ts";
import type { OrcaPose, OrcaSpec, PathPoint, Splash, SwimPath, Vec3 } from "./types.ts";

export const LOOP = 60;
// The moment the live page and recordings open on, which is also the still image.
export const OPENING = 11.2;
const TURN = 2 * Math.PI;
export const MOON = { x: 0.36, y: 0, radius: 0.165 } as const;

const wrap = (time: number): number => swimWrap(time, LOOP);
// How long ago `start` was, on a clock that wraps at the end of the loop.
export const since = (time: number, start: number): number => wrap(time - start);
const at = (time: number, x: number, y: number): PathPoint => ({ time: wrap(time), x, y });
const inOrder = (points: PathPoint[]): PathPoint[] => points.sort((a, b) => a.time - b.time);
const clamp = (value: number): number => Math.min(1, Math.max(0, value));

// Clockwise round the moon between two times, at `angle` when the loop starts.
function circle(radius: number, angle: number, from: number, to: number): PathPoint[] {
  const count = 7;
  const points: PathPoint[] = [];
  for (let i = 0; i <= count; i++) {
    const time = from + ((to - from) * i) / count;
    const now = angle - (Math.PI / 9) * time;
    points.push(at(time, MOON.x + radius * Math.cos(now), MOON.y + radius * Math.sin(now)));
  }
  return points;
}

// The orcas swim their `path`. On top of that each has `rolls`, which start at a time, take some
// seconds and turn it this many times to its right, adding up to whole turns by the end of the loop,
// `slaps`, the moments its tail hits the water, and `breaths`.
const mother: OrcaSpec = {
  size: 0.43,
  calf: false,
  path: swimPath(
    inOrder([
      ...circle(0.32, 0.12, -11.6, 3.4),
      at(5.6, 0.25, -0.31),
      at(8.6, -0.03, -0.24),
      at(12, -0.34, -0.23),
      at(15.4, -0.61, -0.17),
      at(18.4, -0.7, 0.04),
      at(21.4, -0.54, 0.21),
      at(24.6, -0.29, 0.25),
      at(32.4, -0.08, 0.23),
      at(35, 0.02, 0.19),
      at(37.4, 0.2, 0.09),
      at(39.6, 0.5, -0.09),
      at(41.2, 0.64, -0.2),
      at(43.2, 0.66, -0.33),
      at(45.6, 0.52, -0.39),
    ]),
    [
      [0, -0.05],
      [4, -0.06],
      [8, -0.13],
      [13, -0.14],
      [18, -0.1],
      [22.5, -0.035],
      [32.6, -0.035],
      [36.2, -0.26],
      [39.4, 0.15],
      [41.8, -0.2],
      [44, -0.22],
      [49, -0.05],
      [52, -0.035],
    ],
    LOOP,
  ),
  rolls: [
    { time: 6.6, seconds: 2.8, turns: 0.5 },
    { time: 13.2, seconds: 2.8, turns: 0.5 },
    { time: 39.7, seconds: 1.9, turns: 0.5 },
    { time: 42.6, seconds: 2.6, turns: 0.5 },
  ],
  slaps: [29.4, 31],
  breaths: [25.6, 52],
};

// The place this far along a path, and which way the path runs there, as a step of length 1.
function placeOn(route: SwimPath, far: number): { x: number; y: number; dx: number; dy: number } {
  const [x, y] = route.along(far);
  const [nextX, nextY] = route.along(far + 0.01);
  const long = Math.hypot(nextX - x, nextY - y);
  return { x, y, dx: (nextX - x) / long, dy: (nextY - y) / long };
}

// A point given from the middle of the mother's body: `ahead` of it and out to her `left`.
function beside(time: number, ahead: number, left: number): PathPoint {
  const middle = mother.path.distance(time) - mother.size * 0.45;
  const { x, y, dx, dy } = placeOn(mother.path, middle);
  return at(time, x + dx * ahead - dy * left, y + dy * ahead + dx * left);
}

const calf: OrcaSpec = {
  size: 0.22,
  calf: true,
  path: swimPath(
    inOrder([
      ...circle(0.25, Math.PI + 0.3, -12.5, 0.5),
      at(2.6, 0.27, 0.24),
      at(4.6, 0.52, 0.17),
      at(6.6, 0.56, -0.04),
      at(8.4, 0.38, -0.13),
      beside(10.2, 0, -0.13),
      beside(12.2, 0.12, -0.01),
      beside(14.6, 0.27, -0.1),
      beside(17, 0.24, 0.1),
      beside(19, 0.06, 0.02),
      beside(21, 0.08, -0.18),
      beside(24, 0.12, -0.13),
      beside(26.8, 0.14, -0.125),
      at(28.8, -0.05, 0.04),
      at(30.3, -0.2, -0.1),
      at(32, -0.43, -0.12),
      at(33.7, -0.58, 0.04),
      at(35.4, -0.42, 0.22),
      at(37.4, -0.14, 0.22),
      at(39.6, 0.06, 0.17),
      at(41.8, 0.2, 0.26),
      at(44.4, 0.44, 0.28),
    ]),
    [
      [0, -0.04],
      [6, -0.07],
      [9, -0.035],
      [12.5, -0.025],
      [15.5, -0.06],
      [19.3, -0.25],
      [21.9, -0.06],
      [23, -0.025],
      [27, -0.025],
      [31, -0.15],
      [32.6, 0.12],
      [34.2, -0.11],
      [36.2, -0.08],
      [37.4, 0.05],
      [38.6, -0.07],
      [40, 0.05],
      [41.4, -0.08],
      [45, -0.05],
      [52, -0.035],
    ],
    LOOP,
  ),
  rolls: [
    { time: 14.2, seconds: 2.2, turns: 1 },
    { time: 32, seconds: 1.6, turns: -1 },
    { time: 48.5, seconds: 2.6, turns: 1 },
    { time: 55, seconds: 1.8, turns: 0.25 },
    { time: 57.4, seconds: 1.8, turns: -0.25 },
  ],
  slaps: [],
  breaths: [4, 25.9, 53.4],
};

export const orcas: readonly OrcaSpec[] = [mother, calf];

// How far an orca is rolled to its right, in radians: into its turns, as well as for play.
function roll(orca: OrcaSpec, time: number): number {
  const now = wrap(time);
  const played = orca.rolls.reduce(
    (sum, { time: start, seconds, turns }) => sum + turns * ease(clamp((now - start) / seconds)),
    0,
  );
  return TURN * played - 0.62 * Math.tanh(1.3 * orca.path.pace(now).turning);
}

// How far the tail is raised to slap: up slowly, down at once, and back to rest.
function raised(orca: OrcaSpec, time: number): number {
  return orca.slaps.reduce((sum, slap) => {
    const until = wrap(slap - time + LOOP / 2) - LOOP / 2;
    if (until > 1.15 || until < -0.6) return sum;
    if (until > 0.24) return sum + ease((1.15 - until) / 0.91);
    if (until > 0) return sum + 1.25 * ease(until / 0.24) - 0.25;
    return sum - 0.25 * ease(1 + until / 0.6);
  }, 0);
}

export function pose(orca: OrcaSpec, time: number): OrcaPose {
  const { path, size } = orca;
  const pace = path.pace(time);
  // Body lengths a second, and from 0 for a gentle drift to 1 for a sprint.
  const quick = ease(clamp((pace.speed / size - 0.08) / 0.75));
  // The tail beats faster the faster the orca swims, a whole number of times per loop. Between
  // sprints it beats for a few seconds, then lets the body glide.
  const beat =
    TURN *
    ((Math.round(path.length / (size * 1.1)) * path.distance(time)) / path.length +
      Math.round(LOOP / 5) * (time / LOOP));
  const glides = 0.5 + 0.5 * Math.sin(TURN * ((time / LOOP) * (orca.calf ? 13 : 9) + 0.15));
  const stroke = 0.12 + 0.36 * Math.max(quick, (0.25 + 0.75 * ease(glides)) * 0.7);
  const lift = 1.3 * raised(orca, time);
  const drift = clamp((pace.speed / size - 0.08) / 0.12);
  const arch = (s: number): number =>
    stroke *
      (0.25 + 0.75 * drift) *
      (s ** 1.7 * Math.sin(beat - 3.4 * s) - 0.1 * (1 - s) ** 2 * Math.sin(beat)) +
    lift * clamp((s - 0.42) / 0.5) ** 1.3;
  return {
    ...spine(path, size, time, (s) => roll(orca, time - 0.5 * s), arch),
    orca,
    // The flippers scull slowly, also a whole number of times per loop.
    scull: TURN * Math.round(LOOP / 4) * (time / LOOP),
    quick,
    turning: pace.turning,
  };
}

// The place on its path that is this share of an orca's length behind its nose.
export const behindNose = (orca: OrcaSpec, time: number, share: number): Vec3 =>
  orca.path.along(orca.path.distance(time) - orca.size * share);

// Where an orca breaks the surface: as it leaves the water, falls back into it or slaps it. `dx` and
// `dy` are the way it was going, `long` and `wide` how far the foam spreads along and across that way, and
// `strength` is 1 for the hardest splash.
function splashesOf(orca: OrcaSpec): Splash[] {
  const splash = (
    time: number,
    share: number,
    strength: number,
    long: number,
    wide: number,
  ): Splash => {
    const { path, size } = orca;
    const place = placeOn(path, path.distance(time) - size * share);
    return { time: wrap(time), ...place, strength, long: long * size, wide: wide * size };
  };
  const heavy = orca.calf ? 0.62 : 1;
  const found: Splash[] = orca.slaps.map((time) => splash(time, 0.97, 0.75, 0.2, 0.32));
  const step = 1 / 60;
  const above = (time: number): boolean => behindNose(orca, time, 0.3)[2] > 0;
  for (let time = 0; time < LOOP; time += step) {
    if (above(time) === above(time + step)) continue;
    found.push(
      above(time)
        ? splash(time, 0.4, heavy, 0.62, 0.42)
        : splash(time, 0.24, 0.6 * heavy, 0.36, 0.26),
    );
  }
  return found;
}

export const splashes: readonly Splash[] = orcas.flatMap(splashesOf);
