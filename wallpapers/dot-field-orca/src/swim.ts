// Closed swimming paths through the water and the bodies that follow them. A place is [x, y, z], with z
// up out of the water and 0 at its surface.
import type {
  HeightStep,
  PathPoint,
  SpineFrame,
  SpineResult,
  SwimPace,
  SwimPath,
  Vec3,
} from "./types.ts";

const SAMPLES = 3600;
const SPINE = 26;
// The furthest the path turns any part of the body away from the way the whole of it points, in
// radians.
const SUPPLE = 0.95;
// How many joints each side share a bend, which keeps it wider than the body is thick.
const SHARE = 5;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

// a * p + b * q
export const blend = (a: number, p: Vec3, b: number, q: Vec3): Vec3 => [
  a * p[0] + b * q[0],
  a * p[1] + b * q[1],
  a * p[2] + b * q[2],
];

export const scale = (a: number, p: Vec3): Vec3 => [a * p[0], a * p[1], a * p[2]];
export const unit = (a: Vec3): Vec3 => scale(1 / (Math.hypot(...a) || 1), a);
export const wrap = (value: number, size: number): number => ((value % size) + size) % size;
export const ease = (u: number): number => u * u * (3 - 2 * u);

// The value at `time` of [time, value] steps on a clock that wraps every `loop` seconds, resting for a
// moment at each step.
function eased(steps: readonly HeightStep[], loop: number, time: number): number {
  const now = wrap(time, loop);
  let i = steps.findIndex(([when]) => when > now);
  if (i < 0) i = 0;
  const [from, start] = steps[wrap(i - 1, steps.length)];
  const [to, end] = steps[i];
  return start + (end - start) * ease(wrap(now - from, loop) / wrap(to - from, loop));
}

// Joins timed points into a path that comes back to its start every `loop` seconds, at the `heights`
// given as [time, z]. It is kept as a table of places with the distance swum up to each.
export function path(
  points: readonly PathPoint[],
  heights: readonly HeightStep[],
  loop: number,
): SwimPath {
  const count = points.length;
  const knots = points.map((point, i) => {
    const before = points[(i + count - 1) % count];
    const after = points[(i + 1) % count];
    const span = wrap(after.time - before.time, loop);
    return { ...point, vx: (after.x - before.x) / span, vy: (after.y - before.y) / span };
  });
  const places: Vec3[] = [];
  const swum: number[] = [0];
  for (let i = 0; i <= SAMPLES; i++) {
    const time = (i / SAMPLES) * loop;
    let next = knots.findIndex((knot) => knot.time > time);
    if (next < 0) next = 0;
    const a = knots[(next + count - 1) % count];
    const b = knots[next];
    const span = wrap(b.time - a.time, loop);
    const u = wrap(time - a.time, loop) / span;
    const curve = (from: number, vFrom: number, to: number, vTo: number): number =>
      (1 + 2 * u) * (1 - u) ** 2 * from +
      u * (1 - u) ** 2 * span * vFrom +
      u * u * (3 - 2 * u) * to +
      u * u * (u - 1) * span * vTo;
    places.push([
      curve(a.x, a.vx, b.x, b.vx),
      curve(a.y, a.vy, b.y, b.vy),
      eased(heights, loop, time),
    ]);
    if (i > 0) swum.push(swum[i - 1] + Math.hypot(...blend(1, places[i], -1, places[i - 1])));
  }
  const length = swum[SAMPLES];
  const spotOf = (time: number): number => (wrap(time, loop) / loop) * SAMPLES;
  const placeAt = (spot: number): Vec3 => {
    const i = Math.min(SAMPLES - 1, Math.floor(spot));
    return blend(1 - (spot - i), places[i], spot - i, places[i + 1]);
  };

  const at = (time: number): Vec3 => placeAt(spotOf(time));
  function distance(time: number): number {
    const spot = spotOf(time);
    const i = Math.min(SAMPLES - 1, Math.floor(spot));
    return swum[i] + (swum[i + 1] - swum[i]) * (spot - i);
  }
  // Where the path is after `wanted`, found by halving since the distances only grow.
  function along(wanted: number): Vec3 {
    const far = wrap(wanted, length);
    let low = 0;
    let high = SAMPLES;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (swum[middle] <= far) low = middle;
      else high = middle;
    }
    return placeAt(low + (far - swum[low]) / (swum[high] - swum[low] || 1));
  }
  // How fast it is swum and how fast it turns to the left, in radians a second, over a short while.
  function pace(time: number): SwimPace {
    const [before, now, after] = [at(time - 0.45), at(time), at(time + 0.45)];
    const into = Math.atan2(now[1] - before[1], now[0] - before[0]);
    const out = Math.atan2(after[1] - now[1], after[0] - now[0]);
    return {
      speed: wrap(distance(time + 0.45) - distance(time - 0.45), length) / 0.9,
      turning: Math.atan2(Math.sin(out - into), Math.cos(out - into)) / 0.45,
    };
  }
  return { length, at, distance, along, pace };
}

// The spine of a body of this `size` whose nose is on the path at `time`, from nose to tail: a place at
// each joint, and which way is forwards, right and up for the body there. `roll` and `arch` give how far
// it is rolled to its right and how far its tail end is bent up, in radians, at each share of its length.
export function spine(
  route: SwimPath,
  size: number,
  time: number,
  roll: (s: number) => number,
  arch: (s: number) => number,
): SpineResult {
  const nose = route.distance(time);
  const trail: Vec3[] = [];
  for (let i = 0; i <= SPINE; i++) trail.push(route.along(nose - (i / SPINE) * size));

  // Follow the path's bends as far as the body is supple, then lay the joints out again from
  // those directions, so that a tight turn neither folds the body nor changes its length.
  const whole = unit(blend(1, trail[SPINE], -1, trail[0]));
  const bends: Vec3[] = [];
  for (let i = 0; i < SPINE; i++) {
    const way = unit(blend(1, trail[i + 1], -1, trail[i]));
    const angle = Math.acos(Math.min(1, Math.max(-1, dot(way, whole))));
    const aside = unit(blend(1, way, -dot(way, whole), whole));
    const kept = SUPPLE * Math.tanh(angle / SUPPLE);
    bends.push(blend(Math.cos(kept), whole, Math.sin(kept), aside));
  }
  const joint = size / SPINE;
  const followed: Vec3[] = [[0, 0, 0]];
  const posed: Vec3[] = [[0, 0, 0]];
  const frames: SpineFrame[] = [];
  for (let i = 0; i < SPINE; i++) {
    const shared = bends.slice(Math.max(0, i - SHARE), i + SHARE + 1);
    const back = unit(shared.reduce((sum, way) => blend(1, sum, 1, way)));
    followed.push(blend(1, followed[i], joint, back));

    const s = (i + 0.5) / SPINE;
    const level = unit(cross(back, [0, 0, -1]));
    const upright = cross(back, level);
    const rolled = roll(s);
    const [c, r] = [Math.cos(rolled), Math.sin(rolled)];
    const right = blend(c, level, -r, upright);
    const up = blend(c, upright, r, level);
    const bend = arch(s);
    const way = blend(Math.cos(bend), back, Math.sin(bend), up);
    posed.push(blend(1, posed[i], joint, way));
    frames.push({ forward: scale(-1, way), right, up: cross(way, right) });
  }
  const middle = (places: Vec3[]): Vec3 =>
    scale(
      1 / places.length,
      places.reduce((sum, place) => blend(1, sum, 1, place)),
    );
  const shift = blend(1, middle(trail), -1, middle(followed));
  return { points: posed.map((place) => blend(1, place, 1, shift)), frames };
}
