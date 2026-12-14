"use strict";
// The kitty's moves for going after something: running it down, crouching and pouncing, and for
// the yarn ball also kicking it along, sitting to bat it, and catching and hugging it. Each state
// is a function run every frame; see brain.js for how states work.
const Play = (() => {
  const { random, GRAVITY } = Toys;
  const { clamp, go, ready, rest, settle, run, targetOf, finishPlay, GAIT_RATE, WALK_STRIDE } =
    Mind;
  const RUN_SPEED = 62;
  const TROT_SPEED = 26;
  const BAT_PERIOD = 0.6;
  const POUNCE_LIMIT = 8;
  const HOLD_RATE = 25;
  // Where a hugged ball sits, forward and up from the kitty's middle.
  const HUG_POINT = [6.5, 3.4];

  function sparkle(world) {
    const ball = world.ball;
    for (let i = 0; i < 3; i++)
      Toys.addSymbol(world.symbols, "spark", ball.x + random(-4, 4), ball.y + random(-2, 5));
  }

  function speedOf(world, kind) {
    if (kind === "ball") return Math.hypot(world.ball.vx, world.ball.vy);
    return kind === "cursor" ? world.cursor.speed : 8;
  }

  // Sends the ball off ahead of the kitty.
  function kick(world) {
    const { cat, ball } = world;
    ball.vx = cat.facing * random(35, 70);
    ball.vy = random(25, 55);
    cat.plan.hits += 1;
  }

  // Keeps a caught ball between the kitty's paws; out of a hug it goes free.
  function carryBall(world, dt) {
    const { cat, ball } = world;
    if (cat.state !== "hug" || !ball.active) {
      releaseBall(world);
      return;
    }
    const amount = 1 - Math.exp(-HOLD_RATE * dt);
    const holdX = clamp(cat.x + cat.turn * HUG_POINT[0], ball.radius, world.width - ball.radius);
    ball.x += (holdX - ball.x) * amount;
    ball.y += (cat.y + HUG_POINT[1] - ball.y) * amount;
  }

  // The ball wriggles free and hops away ahead of the kitty.
  function releaseBall(world) {
    const { cat, ball } = world;
    if (!ball.held) return;
    ball.held = false;
    ball.vx = cat.facing * random(18, 32);
    ball.vy = random(40, 58);
    sparkle(world);
  }

  const STATES = {
    chase(world, cat, dt) {
      const plan = cat.plan;
      const target = targetOf(world, plan.kind);
      const running = {
        pose: Cat.gait(cat.phase, true),
        rate: GAIT_RATE,
        look: target,
        forward: true,
      };
      if (!target || cat.stateTime > 7) {
        finishPlay(world);
        return running;
      }
      const distance = Math.abs(target.x - cat.x);
      if (distance > 2) cat.facing = Math.sign(target.x - cat.x);
      run(cat, RUN_SPEED, dt);
      cat.energy -= 0.035 * dt;
      const speed = speedOf(world, plan.kind);
      if (plan.kind === "ball" && distance < 7 && target.y < 9) {
        if (speed < 8 && plan.hits > 0 && Math.random() < 0.5) {
          go(world, "bat", plan);
        } else if (ready(world, "kick")) {
          rest(world, "kick", 0.5);
          kick(world);
          if (plan.hits >= plan.limit || cat.energy < 0.1) finishPlay(world);
        }
      } else if (distance < 24 && (speed < 45 || plan.kind !== "ball")) {
        plan.crouchFor = random(0.5, 0.9);
        go(world, "crouch", plan);
      }
      return running;
    },

    crouch(world, cat, dt) {
      const plan = cat.plan;
      const target = targetOf(world, plan.kind);
      settle(cat, dt);
      const wiggle = Math.sin(cat.stateTime * 24);
      const crouching = {
        pose: Cat.pose("crouch", {
          hipX: -5.5 + 0.5 * wiggle,
          hipY: 7.8 + 0.35 * Math.abs(wiggle),
        }),
        rate: 18,
        look: target,
      };
      if (!target) {
        finishPlay(world);
        return crouching;
      }
      if (Math.abs(target.x - cat.x) > 2) cat.facing = Math.sign(target.x - cat.x);
      if (cat.stateTime > plan.crouchFor) {
        const rise = Math.sqrt(2 * GRAVITY * clamp(target.y - 6, 5, 26));
        const airTime = (2 * rise) / GRAVITY;
        // A rolling ball is led by half of what it will travel while the kitty is in the air.
        const lead = plan.kind === "ball" ? target.vx * airTime * 0.5 : 0;
        const reach = clamp(target.x + lead - cat.x, -45, 45);
        // A raised target is met at the top of the jump, a low one at the landing.
        cat.vx = clamp(reach / (target.y > 12 ? airTime / 2 : airTime), -70, 70);
        cat.vy = rise;
        if (Math.abs(reach) > 1) cat.facing = Math.sign(reach);
        cat.energy -= 0.05;
        plan.tries += 1;
        go(world, "pounce", plan);
      }
      return crouching;
    },

    // In the air until landing. Landing on the ball, the kitty catches it, settles to bat it, or
    // sends it flying.
    pounce(world, cat, dt) {
      const plan = cat.plan;
      cat.vy -= GRAVITY * dt;
      cat.x += cat.vx * dt;
      cat.y += cat.vy * dt;
      const fly = world.fly;
      if (plan.kind === "fly" && fly.active && Math.hypot(fly.x - cat.x, fly.y - cat.y - 12) < 11)
        Toys.dodge(fly);
      const pitch = clamp(Math.atan2(cat.vy, Math.abs(cat.vx) + 20), -0.6, 0.9) * 0.7;
      if (cat.y <= 0 && cat.vy < 0) {
        cat.y = 0;
        cat.vy = 0;
        cat.vx *= 0.4;
        const ball = world.ball;
        const onBall =
          plan.kind === "ball" && ball.active && Math.abs(ball.x - cat.x) < 9 && ball.y < 10;
        if (onBall && Math.random() < world.options.catchChance) {
          ball.held = true;
          sparkle(world);
          go(world, "hug", plan);
        } else if (onBall && Math.random() < 0.4) {
          ball.vx *= 0.2;
          go(world, "bat", plan);
        } else {
          if (onBall) kick(world);
          go(world, "land", plan);
        }
      }
      return {
        pose: Cat.pose("air", { pitch }),
        rate: 22,
        look: targetOf(world, plan.kind),
        forward: true,
      };
    },

    land(world, cat, dt) {
      const plan = cat.plan;
      settle(cat, dt);
      if (cat.stateTime > 0.22) {
        const done = plan.hits >= plan.limit || plan.tries >= POUNCE_LIMIT || cat.energy < 0.1;
        const boredOfFly = plan.kind === "fly" && Math.random() < 0.5;
        if (done || boredOfFly || !targetOf(world, plan.kind)) finishPlay(world);
        else go(world, "chase", plan);
      }
      return {
        pose: Cat.pose("crouch", { ear: 0, tailWag: 8 }),
        rate: 26,
        look: targetOf(world, plan.kind),
      };
    },

    // Trotting over to a ball that is lying still.
    approach(world, cat, dt) {
      const ball = world.ball;
      const trotting = {
        pose: Cat.gait(cat.phase, false),
        rate: GAIT_RATE,
        look: ball,
        forward: true,
      };
      if (!ball.active || cat.stateTime > 8) {
        go(world, "sit");
        return trotting;
      }
      const distance = Math.abs(ball.x - cat.x);
      if (distance > 1) cat.facing = Math.sign(ball.x - cat.x);
      if (Math.hypot(ball.vx, ball.vy) > 25) {
        go(world, "chase", cat.plan);
      } else if (distance < 6.5) {
        go(world, "bat", cat.plan);
      } else {
        cat.x += cat.facing * TROT_SPEED * dt;
        cat.phase += (TROT_SPEED / WALK_STRIDE) * dt;
      }
      return trotting;
    },

    // Sitting by the ball and patting it with one paw, then kicking it away to chase.
    bat(world, cat, dt) {
      const plan = cat.plan;
      const ball = world.ball;
      settle(cat, dt);
      const distance = Math.abs(ball.x - cat.x);
      if (distance > 1) cat.facing = Math.sign(ball.x - cat.x);
      const cycle = (cat.stateTime % BAT_PERIOD) / BAT_PERIOD;
      const swing = Math.sin(cycle * Math.PI);
      const pawX = 4 + (clamp(distance, 3, 9) - 5.5) * swing;
      const pawY = (clamp(ball.y, 2, 8) + 1) * swing;
      const batting = {
        pose: Cat.pose("sit", { frontNearX: pawX, frontNearY: pawY, headY: 16.4, tailWag: 26 }),
        rate: 30,
        look: ball,
      };
      if (!ball.active) {
        finishPlay(world);
      } else if (distance > 11 || ball.y > 12) {
        go(world, Math.hypot(ball.vx, ball.vy) > 20 ? "chase" : "approach", plan);
      } else if (cycle >= 0.5 && !plan.struck) {
        plan.struck = true;
        plan.bats += 1;
        if (plan.bats < plan.batLimit) {
          ball.vx += cat.facing * random(6, 14);
          ball.vy = random(16, 28);
        } else {
          plan.bats = 0;
          kick(world);
          if (plan.hits >= plan.limit) finishPlay(world);
          else go(world, "chase", plan);
        }
      } else if (cycle < 0.5) {
        plan.struck = false;
      }
      return batting;
    },

    // Sitting with a caught ball held between its paws, until the ball wriggles free.
    hug(world, cat, dt) {
      const plan = cat.plan;
      settle(cat, dt);
      if (plan.hugFor === undefined) plan.hugFor = random(1.6, 2.8);
      if (cat.stateTime > (plan.nextSymbol || 0.3)) {
        plan.nextSymbol = cat.stateTime + 0.6;
        Toys.addSymbol(
          world.symbols,
          "heart",
          cat.x + cat.facing * cat.pose.headX + random(-4, 4),
          cat.y + cat.pose.headY + 12,
        );
      }
      if (cat.stateTime > plan.hugFor) {
        releaseBall(world);
        finishPlay(world);
      }
      const squeeze = Math.sin(cat.stateTime * 7);
      return {
        pose: Cat.pose("sit", {
          frontNearX: 7.5,
          frontNearY: 2.2 + 0.5 * squeeze,
          frontFarX: 5.5,
          frontFarY: 3.2 - 0.5 * squeeze,
          headY: 15.6,
          tilt: 0.12 * squeeze,
          eye: 0,
          happy: 1,
          tailWag: 26,
        }),
        rate: 16,
        look: null,
      };
    },
  };

  return { STATES, carryBall };
})();
