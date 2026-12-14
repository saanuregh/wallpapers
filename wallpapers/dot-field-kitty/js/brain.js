"use strict";
// What the kitty does. Each state is a function run every frame that moves the kitty, may switch
// state with go(), and returns the pose to ease towards and what to look at. The calm states are
// here; the moves for going after the ball, the cursor or a butterfly are in play.js.
const Brain = (() => {
  const { random, GRAVITY } = Toys;
  const { clamp, go, ready, rest, targetOf, playPlan, GAIT_RATE, WALK_STRIDE, RUN_STRIDE } = Mind;
  const WALK_SPEED = 15;
  const HOME_SPEED = 45;
  const EDGE_MARGIN = 8;
  const POSE_RATE = 14;
  const TURN_RATE = 20;
  const BALL_HOME_SPEED = 45;
  // With sparkles on, a kitty moving faster than this, or in the air, leaves a trail of them.
  const SPARKLE_SPEED = 40;
  const SPARKLE_EVERY = 0.09;
  const TWIRL_SECONDS = 1.7;
  const TWIRL_HALF_TURN = 0.21;

  function createWorld(width, height) {
    const cat = {
      x: width * 0.35,
      y: 0,
      vx: 0,
      vy: 0,
      facing: 1,
      turn: 1,
      state: "sit",
      stateTime: 0,
      plan: { dwell: 3 },
      energy: 0.8,
      pose: Cat.pose("sit"),
      look: { x: 0.35, y: 0 },
      phase: 0,
      blinkIn: 2,
      blink: 0,
      joy: 0,
      sparkleIn: 0,
      readyAt: {},
      held: false,
    };
    return {
      width,
      height,
      time: 0,
      cat,
      cursor: { x: 0, y: 1000, idle: 1000, speed: 0 },
      ball: Toys.createBall(),
      ballDropIn: 2.5,
      fly: Toys.createButterfly(),
      symbols: [],
      // catchChance is how often a touch becomes a catch, which the kitty hugs for a moment.
      options: { yarnBall: true, butterflies: true, catchChance: 0.35, sparkles: false },
      // Set to { x, facing, ballX } to send the kitty to sit at x and roll the ball to ballX; cleared
      // to let them play again.
      homing: null,
    };
  }

  function cursorOnCat(world) {
    const dx = world.cursor.x - world.cat.x;
    const dy = world.cursor.y - world.cat.y;
    return Math.abs(dx) < 13 && dy > -1 && dy < 25;
  }

  const playWithBall = (world) => go(world, "notice", playPlan("ball", random(2, 5)));

  // The most interesting thing in view, for the kitty to watch.
  function interest(world) {
    const { ball, cursor, fly } = world;
    if (fly.active && Math.abs(fly.x - world.cat.x) < 40) return fly;
    if (ball.active) return ball;
    if (fly.active) return fly;
    return cursor.idle < 6 ? cursor : null;
  }

  function noticeBall(world) {
    if (!world.ball.active || !world.ball.thrown) return false;
    world.ball.thrown = false;
    return playWithBall(world);
  }

  // Switches state when something catches the kitty's attention. Asleep, only a thrown ball
  // or petting does.
  function react(world, awake) {
    const { cat, cursor, fly } = world;
    if (world.homing) return false;
    if (noticeBall(world)) return true;
    if (cursorOnCat(world) && cursor.idle < 0.5)
      return go(world, "pet", { resting: cat.state === "nap" });
    if (!awake) return false;
    const cursorDistance = Math.abs(cursor.x - cat.x);
    if (
      cat.energy > 0.25 &&
      cursor.idle < 0.25 &&
      cursor.y < 24 &&
      cursor.speed > 35 &&
      cursorDistance > 10 &&
      ready(world, "cursor")
    ) {
      return go(world, "notice", playPlan("cursor", random(2, 4)));
    }
    const flyInReach =
      fly.active &&
      fly.y < 15 &&
      Math.abs(fly.x - cat.x) < 70 &&
      fly.x > EDGE_MARGIN &&
      fly.x < world.width - EDGE_MARGIN;
    if (cat.energy > 0.3 && flyInReach && ready(world, "fly")) {
      return go(world, "notice", playPlan("fly", random(1, 3)));
    }
    const hovering =
      cursor.idle > 0.6 && cursor.idle < 5 && cursorDistance < 9 && cursor.y > 22 && cursor.y < 42;
    if (hovering && ready(world, "hop")) return go(world, "hop", { height: cursor.y });
    return false;
  }

  function chooseNext(world) {
    const cat = world.cat;
    const roll = Math.random();
    const wander = () =>
      go(world, "walk", { goal: random(EDGE_MARGIN + 6, world.width - EDGE_MARGIN - 6) });
    if (cat.energy < 0.3) {
      if (roll < 0.5) return go(world, "nap", { duration: random(15, 30) });
      return roll < 0.7 ? go(world, "groom", { duration: random(3, 5) }) : wander();
    }
    if (roll < 0.2) return wander();
    if (roll < 0.7 && world.ball.active)
      return go(world, "approach", playPlan("ball", random(1, 3)));
    if (roll < 0.8) return go(world, "groom", { duration: random(3, 5) });
    if (roll < 0.87) return go(world, "stretch");
    if (roll < 0.9) return go(world, "nap", { duration: random(15, 30) });
    if (roll < 0.96) return go(world, "twirl");
    return go(world, "sit");
  }

  const STATES = {
    sit(world, cat) {
      if (!react(world, true) && cat.stateTime > cat.plan.dwell) chooseNext(world);
      return { pose: Cat.pose("sit"), look: interest(world) };
    },

    // Runs to a set spot and waits there, for a recording that must end where it began.
    home(world, cat, dt) {
      const home = world.homing;
      if (!home) {
        go(world, "sit");
        return { pose: Cat.pose("sit"), look: interest(world) };
      }
      cat.vy = 0;
      const dx = home.x - cat.x;
      if (Math.abs(dx) > 0.001) {
        cat.facing = Math.sign(dx);
        cat.vx = 0;
        cat.x += cat.facing * Math.min(Math.abs(dx), HOME_SPEED * dt);
        cat.phase += (HOME_SPEED / RUN_STRIDE) * dt;
        return {
          pose: Cat.gait(cat.phase, true),
          rate: GAIT_RATE,
          look: interest(world),
          forward: true,
        };
      }
      cat.facing = home.facing;
      return { pose: Cat.pose("sit"), look: interest(world) };
    },

    notice(world, cat) {
      const target = targetOf(world, cat.plan.kind);
      if (!cat.plan.announced) {
        cat.plan.announced = true;
        Toys.addSymbol(world.symbols, "alert", cat.x + cat.facing * 3, cat.y + 34);
      }
      if (target && Math.abs(target.x - cat.x) > 2) cat.facing = Math.sign(target.x - cat.x);
      if (cat.stateTime > 0.4) go(world, "chase", cat.plan);
      return {
        pose: Cat.pose("sit", { ear: -0.5, headY: 17.6, pupil: 1 }),
        rate: 24,
        look: target,
      };
    },

    walk(world, cat, dt) {
      const walking = {
        pose: Cat.gait(cat.phase, false),
        rate: GAIT_RATE,
        look: interest(world),
        forward: true,
      };
      if (react(world, true)) return walking;
      const goal = cat.plan.goal === undefined ? cat.x + cat.facing * 100 : cat.plan.goal;
      if (Math.abs(goal - cat.x) < 1) go(world, "sit");
      else {
        cat.facing = Math.sign(goal - cat.x);
        cat.x += cat.facing * WALK_SPEED * dt;
        cat.phase += (WALK_SPEED / WALK_STRIDE) * dt;
      }
      return walking;
    },

    // Chasing its own tail: a few quick spins on the spot.
    twirl(world, cat) {
      if (cat.stateTime > TWIRL_SECONDS) go(world, "sit", { dwell: random(1, 2.5) });
      const spins = Math.floor(cat.stateTime / TWIRL_HALF_TURN);
      if (spins !== cat.plan.spins) {
        cat.plan.spins = spins;
        cat.facing = -cat.facing;
        if (world.options.sparkles)
          Toys.addSymbol(world.symbols, "spark", cat.x + random(-8, 8), cat.y + random(6, 16));
      }
      return {
        pose: Cat.pose("stand", {
          tailAngle: 120,
          tailBend: -110,
          tailWag: 30,
          happy: 1,
          eye: 0,
          hipY: 7.2,
          shoulderY: 7.6,
          headY: 12.4,
        }),
        rate: 20,
        look: null,
      };
    },

    groom(world, cat) {
      if (!react(world, true) && cat.stateTime > cat.plan.duration) go(world, "sit");
      const lick = Math.sin(cat.stateTime * 9);
      return {
        pose: Cat.pose("sit", {
          frontNearX: 5.4,
          frontNearY: 10.2 + 0.8 * lick,
          headY: 15.8 + 0.3 * lick,
          tilt: -0.2,
          eye: 0,
          tailWag: 4,
        }),
        look: null,
      };
    },

    stretch(world, cat) {
      if (cat.stateTime > 1.7)
        go(world, "walk", { goal: random(EDGE_MARGIN + 6, world.width - EDGE_MARGIN - 6) });
      return {
        pose: cat.stateTime < 1.25 ? Cat.pose("bow") : Cat.pose("stand"),
        rate: 9,
        look: null,
      };
    },

    nap(world, cat, dt) {
      const plan = cat.plan;
      cat.energy = Math.min(1, cat.energy + 0.04 * dt);
      if (!react(world, false) && cat.stateTime > plan.duration) go(world, "stretch");
      if (cat.stateTime > (plan.nextSymbol || 2.5)) {
        plan.nextSymbol = cat.stateTime + 1.9;
        Toys.addSymbol(world.symbols, "sleep", cat.x + cat.facing * 12, 14);
      }
      const breath = 0.25 * Math.sin(cat.stateTime * 1.7);
      return {
        pose: Cat.pose("lie", { bodyRadius: 4 + breath, eye: cat.stateTime > 1.2 ? 0 : 0.4 }),
        rate: 8,
        look: null,
      };
    },

    pet(world, cat, dt) {
      const plan = cat.plan;
      const touching = cursorOnCat(world) && world.cursor.idle < 1.5;
      plan.away = touching ? 0 : (plan.away || 0) + dt;
      if (!noticeBall(world) && plan.away > 0.7) go(world, "sit", { dwell: random(2, 4) });
      if (touching && cat.stateTime > (plan.nextSymbol || 0.2)) {
        plan.nextSymbol = cat.stateTime + 0.5;
        Toys.addSymbol(
          world.symbols,
          "heart",
          cat.x + cat.facing * cat.pose.headX + random(-4, 4),
          cat.y + cat.pose.headY + 12,
        );
      }
      const sway = 0.1 * Math.sin(cat.stateTime * 4);
      const melted = plan.resting || cat.stateTime > 6;
      return {
        pose: Cat.pose(melted ? "lie" : "sit", {
          eye: 0,
          happy: 1,
          tilt: sway,
          tailWag: melted ? 8 : 24,
        }),
        rate: 10,
        look: null,
      };
    },

    hop(world, cat, dt) {
      const plan = cat.plan;
      if (cat.stateTime < 0.22)
        return {
          pose: Cat.pose("crouch", { happy: plan.joy ? 1 : 0 }),
          rate: 26,
          look: world.cursor,
        };
      if (!plan.launched) {
        plan.launched = true;
        cat.vy = plan.joy ? 46 : Math.sqrt(2 * GRAVITY * clamp(plan.height - 17, 4, 24));
      }
      cat.vy -= GRAVITY * dt;
      cat.y += cat.vy * dt;
      if (cat.y <= 0 && cat.vy < 0) {
        cat.y = 0;
        cat.vy = 0;
        rest(world, "hop", 3);
        go(world, "sit", { dwell: random(1.5, 3) });
      }
      const pawsUp = plan.joy ? { happy: 1, eye: 0, pitch: 0.25 } : { pitch: 0.8 };
      return { pose: Cat.pose("air", pawsUp), rate: 22, look: world.cursor };
    },
    ...Play.STATES,
  };

  function updateLook(world, result, dt) {
    const cat = world.cat;
    let x = 0.35;
    let y = 0;
    if (result.look) {
      const dx = result.look.x - (cat.x + cat.facing * cat.pose.headX);
      const dy = result.look.y - (cat.y + cat.pose.headY);
      const distance = Math.hypot(dx, dy) || 1;
      const strength = Math.min(1, distance / 8);
      x = (dx / distance) * strength * cat.facing;
      y = (dy / distance) * strength;
    }
    if (result.forward) x = clamp(x + 0.35, -1, 1);
    const amount = 1 - Math.exp(-10 * dt);
    cat.look.x += (x - cat.look.x) * amount;
    cat.look.y += (y - cat.look.y) * amount;
  }

  function update(world, dt) {
    const { cat, ball, cursor, options } = world;
    world.time += dt;
    cursor.idle += dt;
    cursor.speed *= Math.exp(-4 * dt);

    if (!options.yarnBall) {
      ball.active = false;
      ball.held = false;
    } else if (!ball.active) {
      world.ballDropIn -= dt;
      if (world.ballDropIn <= 0) {
        world.ballDropIn = 1;
        Toys.throwBall(
          ball,
          world.width * random(0.3, 0.7),
          Math.min(45, world.height - ball.radius),
          random(-10, 10),
          0,
        );
      }
    }
    Toys.updateBall(ball, world.width, world.height, dt);
    const home = world.homing;
    if (home && ball.active && !ball.held && ball.y <= ball.radius) {
      // The ball rolls along the floor to its place and stops there exactly.
      const away = home.ballX - ball.x;
      ball.vy = 0;
      ball.vx = Math.abs(away) > BALL_HOME_SPEED * dt ? Math.sign(away) * BALL_HOME_SPEED : 0;
      if (ball.vx === 0) ball.x = home.ballX;
    }
    Toys.updateButterfly(world.fly, world.width, options.butterflies, dt);
    Toys.updateSymbols(world.symbols, dt);

    cat.energy = Math.max(0, cat.energy - 0.002 * dt);
    if (world.homing && cat.y === 0 && cat.state !== "home") go(world, "home");
    const result = STATES[cat.state](world, cat, dt);
    if (ball.held) Play.carryBall(world, dt);
    if (options.sparkles && (cat.y > 0 || Math.abs(cat.vx) > SPARKLE_SPEED)) {
      cat.sparkleIn -= dt;
      if (cat.sparkleIn <= 0) {
        cat.sparkleIn = SPARKLE_EVERY;
        Toys.addSymbol(
          world.symbols,
          "spark",
          cat.x - cat.facing * random(6, 11),
          cat.y + random(4, 12),
        );
      }
    }
    cat.stateTime += dt;
    cat.x = clamp(cat.x, EDGE_MARGIN, Math.max(EDGE_MARGIN, world.width - EDGE_MARGIN));

    const rate =
      result.rate === GAIT_RATE
        ? Math.min(GAIT_RATE, 12 + cat.stateTime * 90)
        : result.rate || POSE_RATE;
    Cat.approach(cat.pose, result.pose, 1 - Math.exp(-rate * dt));
    cat.turn += (cat.facing - cat.turn) * (1 - Math.exp(-TURN_RATE * dt));
    cat.blinkIn -= dt;
    if (cat.blinkIn <= 0) {
      cat.blinkIn = random(2, 6);
      if (!world.homing) cat.blink = 0.14;
    }
    if (cat.blink > 0) {
      cat.blink -= dt;
      cat.pose.eye = Math.min(cat.pose.eye, 0.1);
    }
    if (cat.joy > 0) {
      cat.joy -= dt;
      cat.pose.happy = 1;
    }
    updateLook(world, result, dt);
  }

  function pointerMoved(world, x, y, seconds) {
    const cursor = world.cursor;
    if (cursor.idle < 1 && seconds > 0) {
      const speed = Math.hypot(x - cursor.x, y - cursor.y) / seconds;
      cursor.speed += (Math.min(speed, 400) - cursor.speed) * 0.3;
    }
    cursor.x = x;
    cursor.y = y;
    cursor.idle = 0;
  }

  // A click on the kitty makes it jump for joy; a click anywhere else throws the ball from there.
  function clicked(world, x, y) {
    const cat = world.cat;
    pointerMoved(world, x, y, 0);
    const calm = cat.y === 0 && !["hop", "pounce", "home", "hug"].includes(cat.state);
    if (cursorOnCat(world) && calm) {
      for (let i = 0; i < 4; i++)
        Toys.addSymbol(world.symbols, "heart", cat.x + random(-9, 9), cat.y + random(22, 32));
      go(world, "hop", { joy: true });
    } else if (world.options.yarnBall) {
      Toys.throwBall(
        world.ball,
        clamp(x, 10, Math.max(10, world.width - 10)),
        y,
        random(-18, 18),
        0,
      );
    }
  }

  // Keeps the kitty in one state, for looking at a pose.
  function hold(world, state) {
    go(world, state);
    world.cat.held = true;
  }

  return { createWorld, update, pointerMoved, clicked, hold, playWithBall, STATES };
})();
