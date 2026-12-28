// The things the kitty plays with: a yarn ball, a butterfly, and the little symbols that
// float up (hearts, sleepy z, a surprised !, sparkles). Positions are in kitty units, x from the
// left edge and y up from the floor.
import type { Ball, Butterfly, FloatingSymbol, KittyColours, SymbolKind } from "./types.ts";

export const GRAVITY = 230;
const BALL_RADIUS = 2.6;
const BOUNCE = 0.58;
const WALL_BOUNCE = 0.7;
// The ball turns back this far from the screen edge, where the kitty can still reach it.
const WALL_INSET = 8;
const ROLLING_DRAG = 1.1;
// The loose end of yarn that trails behind a moving ball: how long a point of it lasts, and how
// fast the ball must go to leave one.
const TRAIL_SECONDS = 0.3;
const TRAIL_SPEED = 12;
const GLITTER_SPACING = 2.2;
// How far a magical ball's glow reaches, in ball radii.
const GLOW_REACH = 2.6;
const SHAPES: Record<SymbolKind, string[]> = {
  heart: ["01010", "11111", "11111", "01110", "00100"],
  sleep: ["111", "010", "111"],
  alert: ["1", "1", "1", "0", "1"],
  spark: ["010", "111", "010"],
};
const LIFETIME: Record<SymbolKind, number> = {
  heart: 1.3,
  sleep: 2.2,
  alert: 0.7,
  spark: 0.6,
};

export const random = (low: number, high: number): number => low + Math.random() * (high - low);

export function createBall(): Ball {
  // `trail` holds where the ball has just been, newest last, as [x, y, age in seconds].
  return {
    active: false,
    thrown: false,
    held: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: BALL_RADIUS,
    trail: [],
  };
}

export function throwBall(ball: Ball, x: number, y: number, vx: number, vy: number): void {
  Object.assign(ball, {
    active: true,
    thrown: true,
    held: false,
    x,
    y: Math.max(y, BALL_RADIUS),
    vx,
    vy,
  });
}

// The ball falls, bounces and rolls to a stop, turning back before the screen edges and at the
// top of the screen.
export function updateBall(ball: Ball, width: number, height: number, dt: number): void {
  if (!ball.active) return;
  for (const point of ball.trail) point[2] += dt;
  while (ball.trail.length && ball.trail[0][2] > TRAIL_SECONDS) ball.trail.shift();
  // A ball the kitty is holding is moved by the kitty instead.
  if (ball.held) return;
  ball.vy -= GRAVITY * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.y < BALL_RADIUS) {
    ball.y = BALL_RADIUS;
    ball.vy = ball.vy < -12 ? -ball.vy * BOUNCE : 0;
    ball.vx *= Math.exp(-ROLLING_DRAG * dt);
    if (Math.abs(ball.vx) < 0.4) ball.vx = 0;
  }
  const top = Math.max(BALL_RADIUS, height - BALL_RADIUS);
  if (ball.y > top) {
    ball.y = top;
    ball.vy = -Math.abs(ball.vy) * BOUNCE;
  }
  const right = Math.max(WALL_INSET, width - WALL_INSET);
  if (ball.x < WALL_INSET || ball.x > right) {
    ball.x = Math.min(Math.max(ball.x, WALL_INSET), right);
    ball.vx = -ball.vx * WALL_BOUNCE;
  }
  if (Math.hypot(ball.vx, ball.vy) > TRAIL_SPEED) ball.trail.push([ball.x, ball.y, 0]);
}

export function createButterfly(): Butterfly {
  return { active: false, x: 0, y: 0, direction: 1, age: 0, lift: 0, seed: 0, wait: 12 };
}

export function updateButterfly(fly: Butterfly, width: number, enabled: boolean, dt: number): void {
  if (!fly.active) {
    fly.wait -= dt;
    if (enabled && fly.wait <= 0) {
      const fromLeft = Math.random() < 0.5;
      Object.assign(fly, {
        active: true,
        x: fromLeft ? -4 : width + 4,
        direction: fromLeft ? 1 : -1,
        age: 0,
        lift: 0,
        seed: random(0, 100),
      });
    }
    return;
  }
  fly.age += dt;
  const t = fly.age + fly.seed;
  fly.lift *= Math.exp(-0.9 * dt);
  fly.x += fly.direction * (7 + 4 * Math.sin(t * 0.7)) * dt;
  fly.y = 17 + 9 * Math.sin(t * 0.23) + 4 * Math.sin(t * 1.3) + 1.5 * Math.sin(t * 3.1) + fly.lift;
  if (!enabled || fly.x < -6 || fly.x > width + 6) {
    fly.active = false;
    fly.wait = random(35, 80);
  }
}

export function dodge(fly: Butterfly): void {
  fly.lift = Math.max(fly.lift, 16);
}

export function addSymbol(symbols: FloatingSymbol[], kind: SymbolKind, x: number, y: number): void {
  symbols.push({ kind, x, y, drift: random(-1.5, 1.5), age: 0 });
}

export function updateSymbols(symbols: FloatingSymbol[], dt: number): void {
  for (const symbol of symbols) {
    symbol.age += dt;
    symbol.y += (symbol.kind === "alert" || symbol.kind === "spark" ? 3 : 7) * dt;
    symbol.x += symbol.drift * dt;
  }
  for (let i = symbols.length - 1; i >= 0; i--) {
    if (symbols[i].age > LIFETIME[symbols[i].kind]) symbols.splice(i, 1);
  }
}

// Fairy dust along a stretch of thread. Each speck's brightness depends only on where it is, so
// the thread glitters as it passes and nothing needs remembering between frames.
function glitter(
  ctx: CanvasRenderingContext2D,
  ball: Ball,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  colour: string,
): void {
  const length = Math.hypot(toX - fromX, toY - fromY);
  ctx.fillStyle = colour;
  for (let along = GLITTER_SPACING / 2; along < length; along += GLITTER_SPACING) {
    const x = fromX + ((toX - fromX) * along) / length;
    const y = fromY + ((toY - fromY) * along) / length;
    ctx.globalAlpha = Math.pow(0.5 + 0.5 * Math.sin(x * 1.7 + y * 2.3), 2);
    ctx.fillRect(x - ball.x - 0.35, y - 0.35, 0.7, 0.7);
  }
}

// Draws the thread through where the ball has just been, fading towards the loose end. The
// caller's transform has its origin on the floor under the ball.
function drawTrail(
  ctx: CanvasRenderingContext2D,
  ball: Ball,
  colour: string,
  colours: KittyColours,
): void {
  ctx.strokeStyle = colour;
  ctx.lineCap = "round";
  ctx.lineWidth = 0.5;
  let toX = ball.x;
  let toY = ball.y;
  for (let i = ball.trail.length - 1; i >= 0; i--) {
    const [fromX, fromY, age] = ball.trail[i];
    ctx.globalAlpha = 0.75 * (1 - age / TRAIL_SECONDS);
    ctx.beginPath();
    ctx.moveTo(toX - ball.x, toY);
    ctx.lineTo(fromX - ball.x, fromY);
    ctx.stroke();
    if (colours.magic) glitter(ctx, ball, fromX, fromY, toX, toY, colours.star);
    toX = fromX;
    toY = fromY;
  }
  ctx.globalAlpha = 1;
}

export function drawBall(
  ctx: CanvasRenderingContext2D,
  ball: Ball,
  unit: number,
  floorRow: number,
  colours: KittyColours,
): void {
  if (!ball.active) return;
  ctx.setTransform(unit, 0, 0, -unit, ball.x * unit, floorRow);
  ctx.globalAlpha = 0.5 * Math.max(0, 1 - ball.y / 30);
  ctx.fillStyle = colours.shadow;
  ctx.beginPath();
  ctx.ellipse(0, -0.2, 3, 0.9, 0, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1;
  const yarn = colours.yarn;
  drawTrail(ctx, ball, yarn.fill, colours);
  ctx.translate(0, ball.y);
  if (colours.magic) {
    const glow = ctx.createRadialGradient(0, 0, ball.radius, 0, 0, ball.radius * GLOW_REACH);
    glow.addColorStop(0, yarn.fill + "66");
    glow.addColorStop(1, yarn.fill + "00");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, ball.radius * GLOW_REACH, 0, 2 * Math.PI);
    ctx.fill();
  }
  // The ball turns as it travels, as if it were rolling the whole way.
  const spin = -ball.x / ball.radius;
  ctx.rotate(spin);
  ctx.fillStyle = colours.outline;
  ctx.beginPath();
  ctx.arc(0, 0, ball.radius + 0.75, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = yarn.fill;
  ctx.beginPath();
  ctx.arc(0, 0, ball.radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = yarn.strand;
  ctx.lineWidth = 0.42;
  for (const turn of [0.2, 1.25, 2.3]) {
    ctx.beginPath();
    ctx.ellipse(0, 0, ball.radius * 0.94, ball.radius * 0.34, turn, 0, 2 * Math.PI);
    ctx.stroke();
  }
  // The highlight stays put while the ball spins under it.
  ctx.rotate(-spin);
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(-0.9, 1, 0.75, 0.5, 0.6, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

export function drawButterfly(
  ctx: CanvasRenderingContext2D,
  fly: Butterfly,
  unit: number,
  floorRow: number,
  colours: KittyColours,
  time: number,
): void {
  if (!fly.active) return;
  const flap = 0.25 + 0.75 * Math.abs(Math.sin(time * 14));
  const scale = unit * 1.3;
  ctx.setTransform(scale, 0, 0, -scale, fly.x * unit, floorRow - fly.y * unit);
  for (const side of [-1, 1]) {
    ctx.fillStyle = colours.butterfly;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(side * 2.8 * flap, 2.6);
    ctx.lineTo(side * 2.4 * flap, -0.2);
    ctx.lineTo(side * 1.7 * flap, -2);
    ctx.lineTo(0, -1.2);
    ctx.fill();
  }
  ctx.fillStyle = colours.spark;
  ctx.fillRect(-0.35, -1.4, 0.7, 2.6);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

export function drawSymbols(
  ctx: CanvasRenderingContext2D,
  symbols: FloatingSymbol[],
  unit: number,
  floorRow: number,
  colours: KittyColours,
): void {
  const size = Math.max(1, Math.round(unit));
  for (const symbol of symbols) {
    const shape = SHAPES[symbol.kind];
    const left = Math.round(symbol.x * unit - (shape[0].length * size) / 2);
    const top = Math.round(floorRow - symbol.y * unit);
    ctx.globalAlpha = Math.min(1, 2.5 * (1 - symbol.age / LIFETIME[symbol.kind]));
    ctx.fillStyle =
      symbol.kind === "heart"
        ? colours.accent
        : symbol.kind === "sleep"
          ? colours.butterfly
          : colours.spark;
    shape.forEach((row, rowIndex) => {
      for (let column = 0; column < row.length; column++) {
        if (row[column] === "1") {
          ctx.fillRect(left + column * size, top + rowIndex * size, size, size);
        }
      }
    });
  }
  ctx.globalAlpha = 1;
}
