// The whimsical things in the sky behind the kitty: a crescent moon (a sun on a light
// background), fireflies and shooting stars. (The twinkling stars and glowing ribbons are part of
// the dot field, in shared/web/field.ts.)
//
// Everything here is worked out afresh each frame from `shimmer`, a clock that runs from 0 to 1
// and repeats, so nothing is remembered between frames and a recording loops without a seam.
// Sizes and positions are in dots.

export interface MagicLayout {
  cols: number;
  rows: number;
  floorRow: number;
}

export interface MagicColours {
  moon?: string | null;
  sun?: string | null;
  firefly: string;
  star: string;
}

const FIREFLIES = 14;
const SUN_RAYS = 12;
const SHOOTING_STAR_SECONDS = 1.1;
// The share of shimmer cycles in which a shooting star crosses the sky.
const SHOOTING_STAR_CHANCE = 0.7;
const TURN = 2 * Math.PI;

// A repeatable number from 0 to 1 for each pair of whole numbers.
function chance(a: number, b: number): number {
  const mixed = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return mixed - Math.floor(mixed);
}

// How many whole times something repeats per shimmer cycle to come round every `seconds`.
const repeats = (cycleSeconds: number, seconds: number): number =>
  Math.max(1, Math.round(cycleSeconds / seconds));

// The sun of a light background: a disc with a halo and a ring of rays that turns once a cycle.
function drawSun(
  ctx: CanvasRenderingContext2D,
  layout: MagicLayout,
  sunColour: string,
  shimmer: number,
): void {
  const radius = layout.rows * 0.055;
  const x = layout.cols * 0.86;
  const y = layout.rows * 0.2;
  const glow = ctx.createRadialGradient(x, y, radius, x, y, radius * 3);
  glow.addColorStop(0, sunColour + "55");
  glow.addColorStop(1, sunColour + "00");
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius * 3, y - radius * 3, radius * 6, radius * 6);
  ctx.strokeStyle = sunColour;
  ctx.lineWidth = Math.max(1, radius * 0.16);
  ctx.lineCap = "round";
  for (let ray = 0; ray < SUN_RAYS; ray++) {
    // Advance by two ray slots per cycle so alternating long and short rays align at shimmer=1->0.
    const angle = TURN * (ray / SUN_RAYS + (2 * shimmer) / SUN_RAYS);
    const reach = radius * (ray % 2 ? 1.75 : 2.05);
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle) * radius * 1.35, y + Math.sin(angle) * radius * 1.35);
    ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
    ctx.stroke();
  }
  ctx.fillStyle = sunColour;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TURN);
  ctx.fill();
}

function drawMoon(ctx: CanvasRenderingContext2D, layout: MagicLayout, moonColour: string): void {
  const radius = layout.rows * 0.07;
  const x = layout.cols * 0.86;
  const y = layout.rows * 0.2;
  const glow = ctx.createRadialGradient(
    x + radius * 0.4,
    y,
    radius * 0.3,
    x + radius * 0.4,
    y,
    radius * 2.2,
  );
  glow.addColorStop(0, moonColour + "40");
  glow.addColorStop(1, moonColour + "00");
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius * 3, y - radius * 3, radius * 6, radius * 6);
  // The crescent is the moon's disc with a second, offset disc left out of it, so the clouds
  // show through the dark part.
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TURN);
  ctx.clip();
  ctx.fillStyle = moonColour;
  ctx.beginPath();
  ctx.rect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.arc(x - radius * 0.5, y - radius * 0.16, radius * 0.92, 0, TURN);
  ctx.fill("evenodd");
  ctx.restore();
}

function drawFireflies(
  ctx: CanvasRenderingContext2D,
  layout: MagicLayout,
  colours: MagicColours,
  shimmer: number,
  cycleSeconds: number,
): void {
  ctx.fillStyle = colours.firefly;
  for (let i = 0; i < FIREFLIES; i++) {
    const sway = repeats(cycleSeconds, 14 + 12 * chance(i, 1));
    const bob = repeats(cycleSeconds, 9 + 8 * chance(i, 2));
    const pulse = repeats(cycleSeconds, 2.5 + 2 * chance(i, 3));
    const x =
      layout.cols * (0.04 + 0.92 * chance(i, 4)) +
      layout.rows * 0.07 * Math.sin(TURN * (sway * shimmer + chance(i, 5)));
    const y =
      layout.floorRow -
      layout.rows * (0.05 + 0.42 * chance(i, 6)) +
      layout.rows * 0.04 * Math.sin(TURN * (bob * shimmer + chance(i, 7)));
    const glow = Math.pow(Math.max(0, Math.sin(TURN * (pulse * shimmer + chance(i, 8)))), 2);
    ctx.globalAlpha = glow;
    ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
    ctx.globalAlpha = glow * 0.35;
    ctx.fillRect(x - 1.5, y - 0.5, 3, 1);
    ctx.fillRect(x - 0.5, y - 1.5, 1, 3);
  }
  ctx.globalAlpha = 1;
}

function drawShootingStar(
  ctx: CanvasRenderingContext2D,
  layout: MagicLayout,
  colours: MagicColours,
  shimmer: number,
  cycle: number,
  cycleSeconds: number,
): void {
  if (chance(cycle, 11) > SHOOTING_STAR_CHANCE) return;
  // It crosses in the middle of the cycle, so it is never cut off where a recording loops.
  const progress = ((shimmer - 0.5) * cycleSeconds) / SHOOTING_STAR_SECONDS + 0.5;
  if (progress <= 0 || progress >= 1) return;
  const direction = chance(cycle, 12) < 0.5 ? -1 : 1;
  const startX =
    layout.cols * (direction > 0 ? 0.1 + 0.4 * chance(cycle, 13) : 0.5 + 0.4 * chance(cycle, 13));
  const startY = layout.rows * (0.05 + 0.2 * chance(cycle, 14));
  const reachX = direction * layout.cols * 0.3;
  const reachY = layout.rows * 0.22;
  const headX = startX + reachX * progress;
  const headY = startY + reachY * progress;
  const tail = ctx.createLinearGradient(headX, headY, headX - reachX * 0.2, headY - reachY * 0.2);
  tail.addColorStop(0, colours.star);
  tail.addColorStop(1, colours.star + "00");
  ctx.globalAlpha = Math.sin(Math.PI * progress);
  ctx.strokeStyle = tail;
  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(headX, headY);
  ctx.lineTo(headX - reachX * 0.2, headY - reachY * 0.2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

// Draws onto a canvas with one pixel per dot. `cycle` counts completed shimmer cycles and
// `cycleSeconds` is how long one takes.
export function draw(
  ctx: CanvasRenderingContext2D,
  layout: MagicLayout,
  colours: MagicColours,
  shimmer: number,
  cycle: number,
  cycleSeconds: number,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (colours.moon) drawMoon(ctx, layout, colours.moon);
  if (colours.sun) drawSun(ctx, layout, colours.sun, shimmer);
  drawShootingStar(ctx, layout, colours, shimmer, cycle, cycleSeconds);
  drawFireflies(ctx, layout, colours, shimmer, cycleSeconds);
}
