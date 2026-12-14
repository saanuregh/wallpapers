"use strict";
// Records the wallpaper as numbered PNG frames that loop seamlessly, rendered with a fixed time
// step in headless Chromium, so every frame is exact however slow the machine is.
//
//   node tools/record-preview.js FRAMES_DIR SECONDS FPS
//
// The clip ends as it began: the clouds and stars repeat over the clip, and before the end the
// kitty is sent back to its seat and the ball rolls back to its place. The run prints what the
// kitty did, and fails when the frame after the last does not match the first.
//
// Each run plays out differently, so record a few takes and keep the best. Turn the frames into
// the Lively preview with:
//
//   ffmpeg -framerate FPS -i FRAMES_DIR/f%04d.png \
//     -vf "split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none" preview.gif
const fs = require("fs");
const path = require("path");
const { openWallpaper } = require("./browser.js");

const CLIP_SIZE = { width: 800, height: 450 };
// Larger dots and a larger kitty than the real wallpaper, so the clip reads at tile size.
const SETTINGS = { dotGrid: 19, kittySize: 150, floorHeight: 10 };
// Where the kitty sits and the ball lies at the start and end, as shares of the screen width, and
// how long before the end they head back.
const SEAT = 0.3;
const BALL_PLACE = 0.6;
const RETURN_SECONDS = 4.5;

const [framesDir, seconds, fps] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
if (!framesDir || !(seconds > 0) || !(fps > 0)) {
  console.error("usage: node tools/record-preview.js FRAMES_DIR SECONDS FPS");
  process.exit(2);
}
fs.mkdirSync(framesDir, { recursive: true });

async function record({ run, capture }) {
  const frames = Math.round(seconds * fps);
  const clipSeconds = frames / fps;
  const apply = Object.entries(SETTINGS).map(([name, value]) => `livelyPropertyListener("${name}", ${value});`).join("");
  const goHome = `wallpaper.world.homing = { x: wallpaper.world.width * ${SEAT}, facing: 1, ballX: wallpaper.world.width * ${BALL_PLACE} }`;
  await run(`(() => {
    ${apply}
    const world = wallpaper.world;
    world.options.butterflies = false;
    ${goHome};
    // One whole clip's worth of time before recording, for the ball to drop in and both to settle.
    for (let i = 0; i < ${frames}; i++) wallpaper.step(${1 / fps});
    wallpaper.loopBackground(${clipSeconds});
    world.homing = null;
    wallpaper.brain.playWithBall(world);
  })()`);
  const returnFrame = frames - Math.round(RETURN_SECONDS * fps);
  const seen = new Set();
  let start;
  let end;
  for (let frame = 0; frame <= frames; frame++) {
    if (frame === returnFrame) await run(goHome);
    const now = JSON.parse(await run(`(() => {
      wallpaper.step(${1 / fps});
      const { cat, ball } = wallpaper.world;
      return JSON.stringify({ state: cat.state, catX: cat.x, catY: cat.y, facing: cat.facing, ballX: ball.x, ballY: ball.y });
    })()`));
    seen.add(now.state);
    if (frame === 0) start = now;
    if (frame === frames) end = now;
    const image = await capture({ format: "png" });
    // The frame after the last is only compared with the first; it is not part of the clip.
    if (frame < frames) fs.writeFileSync(path.join(framesDir, `f${String(frame).padStart(4, "0")}.png`), image);
    else fs.writeFileSync(path.join(framesDir, "after-last.png"), image);
  }
  console.log(`wrote ${frames} frames to ${framesDir}; kitty did: ${[...seen].join(", ")}`);
  const ballGap = Math.hypot(end.ballX - start.ballX, end.ballY - start.ballY);
  const kittyGap = Math.hypot(end.catX - start.catX, end.catY - start.catY);
  console.log(`seam, in kitty units: ball off by ${ballGap.toFixed(3)}, kitty off by ${kittyGap.toFixed(3)}, kitty facing ${end.facing === start.facing ? "matches" : "DIFFERS"}`);
  if (ballGap > 0.1 || kittyGap > 0.3 || end.facing !== start.facing) throw new Error("the clip does not loop: its end does not match its start");
}

async function main() {
  const browser = await openWallpaper(CLIP_SIZE);
  try {
    await record(browser);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
