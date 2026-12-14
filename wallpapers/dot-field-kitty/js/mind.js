"use strict";
// The basics every kitty state builds on: switching state, cooldowns, moving along the floor, and
// starting and ending a play session. Distances are in kitty units and times in seconds, so
// behaviour is the same at any frame rate and screen size.
const Mind = (() => {
  const { random } = Toys;
  const RUN_ACCELERATION = 320;
  const WALK_STRIDE = 2.6;
  const RUN_STRIDE = 5.5;
  // The rate at which a pose is eased towards while walking or running.
  const GAIT_RATE = 40;

  const clamp = (value, low, high) => Math.min(Math.max(value, low), high);

  function go(world, state, plan) {
    const cat = world.cat;
    if (cat.held) return true;
    cat.state = state;
    cat.stateTime = 0;
    cat.plan = plan || {};
    if (state === "sit" && cat.plan.dwell === undefined) cat.plan.dwell = random(1.5, 4.5);
    return true;
  }

  const ready = (world, name) => world.time >= (world.cat.readyAt[name] || 0);
  const rest = (world, name, seconds) => {
    world.cat.readyAt[name] = world.time + seconds;
  };

  function settle(cat, dt) {
    cat.vx *= Math.exp(-12 * dt);
    cat.x += cat.vx * dt;
  }

  function targetOf(world, kind) {
    const { ball, cursor, fly } = world;
    if (kind === "ball") return ball.active ? ball : null;
    if (kind === "cursor") return cursor.idle < 1.5 && cursor.y < 40 ? cursor : null;
    if (kind === "fly") return fly.active && fly.y < 34 ? fly : null;
    return null;
  }

  // A play session: the kitty kicks its target up to `limit` times, patting it a few times
  // before each kick when it has it at its paws.
  function playPlan(kind, limit) {
    return {
      kind,
      hits: 0,
      limit: Math.round(limit),
      tries: 0,
      bats: 0,
      batLimit: Math.round(random(2, 4)),
    };
  }

  function finishPlay(world) {
    const kind = world.cat.plan.kind;
    if (kind === "cursor") rest(world, "cursor", random(4, 9));
    if (kind === "fly") rest(world, "fly", random(8, 15));
    return go(world, "sit", { dwell: random(1.5, 3.5) });
  }

  function run(cat, speed, dt) {
    cat.vx += clamp(cat.facing * speed - cat.vx, -RUN_ACCELERATION * dt, RUN_ACCELERATION * dt);
    cat.x += cat.vx * dt;
    cat.phase += (Math.abs(cat.vx) / RUN_STRIDE) * dt;
  }

  return {
    clamp,
    go,
    ready,
    rest,
    settle,
    run,
    targetOf,
    playPlan,
    finishPlay,
    GAIT_RATE,
    WALK_STRIDE,
    RUN_STRIDE,
  };
})();
