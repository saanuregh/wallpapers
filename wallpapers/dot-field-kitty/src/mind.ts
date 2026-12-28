// The basics every kitty state builds on: switching state, cooldowns, moving along the floor, and
// starting and ending a play session. Distances are in kitty units and times in seconds, so
// behaviour is the same at any frame rate and screen size.
import { random } from "./toys.ts";
import type {
  Ball,
  Butterfly,
  CatEntity,
  CatStateName,
  Cursor,
  StatePlan,
  TargetKind,
  World,
} from "./types.ts";

const RUN_ACCELERATION = 320;
export const WALK_STRIDE = 2.6;
export const RUN_STRIDE = 5.5;
// The rate at which a pose is eased towards while walking or running.
export const GAIT_RATE = 40;

export const clamp = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), high);

export function go(world: World, state: CatStateName, plan?: StatePlan): boolean {
  const cat = world.cat;
  if (cat.held) return true;
  cat.state = state;
  cat.stateTime = 0;
  cat.plan = plan || {};
  if (state === "sit" && cat.plan.dwell === undefined) cat.plan.dwell = random(1.5, 4.5);
  return true;
}

export const ready = (world: World, name: string): boolean =>
  world.time >= (world.cat.readyAt[name] || 0);

export const rest = (world: World, name: string, seconds: number): void => {
  world.cat.readyAt[name] = world.time + seconds;
};

export function settle(cat: CatEntity, dt: number): void {
  cat.vx *= Math.exp(-12 * dt);
  cat.x += cat.vx * dt;
}

export function targetOf(
  world: World,
  kind: TargetKind | undefined,
): Ball | Cursor | Butterfly | null {
  const { ball, cursor, fly } = world;
  if (kind === "ball") return ball.active ? ball : null;
  if (kind === "cursor") return cursor.idle < 1.5 && cursor.y < 40 ? cursor : null;
  if (kind === "fly") return fly.active && fly.y < 34 ? fly : null;
  return null;
}

// A play session: the kitty kicks its target up to `limit` times, patting it a few times
// before each kick when it has it at its paws.
export function playPlan(kind: TargetKind, limit: number): StatePlan {
  return {
    kind,
    hits: 0,
    limit: Math.round(limit),
    tries: 0,
    bats: 0,
    batLimit: Math.round(random(2, 4)),
  };
}

export function finishPlay(world: World): boolean {
  const kind = world.cat.plan.kind;
  if (kind === "cursor") rest(world, "cursor", random(4, 9));
  if (kind === "fly") rest(world, "fly", random(8, 15));
  return go(world, "sit", { dwell: random(1.5, 3.5) });
}

export function run(cat: CatEntity, speed: number, dt: number): void {
  cat.vx += clamp(cat.facing * speed - cat.vx, -RUN_ACCELERATION * dt, RUN_ACCELERATION * dt);
  cat.x += cat.vx * dt;
  cat.phase += (Math.abs(cat.vx) / RUN_STRIDE) * dt;
}
