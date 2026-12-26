// Records the wallpaper as numbered PNG frames that loop seamlessly, rendered with a fixed time
// step in headless Chromium via Bun.WebView.
//
//   bun wallpapers/dot-field-kitty/tools/record-preview.js FRAMES_DIR SECONDS FPS
import fs from "node:fs";
import path from "node:path";
import { startWallpaperServer } from "../../../tools/record-web.js";
import { closeAllViews, openView } from "../../../tools/lib/webview.js";
import manifest from "../wallpaper.json";
import loadModule from "./load.js";

const { ROOT } = loadModule;
const CLIP_SIZE = { width: 800, height: 450 };
const SETTINGS = { dotGrid: 19, kittySize: 150, floorHeight: 10, butterflies: false };
const SEAT = 0.3;
const BALL_PLACE = 0.6;
const RETURN_SECONDS = 4.5;

const [framesDir, seconds, fps] = [
  process.argv[2],
  Number(process.argv[3]),
  Number(process.argv[4]),
];
if (!framesDir || !(seconds > 0) || !(fps > 0)) {
  console.error(
    "usage: bun wallpapers/dot-field-kitty/tools/record-preview.js FRAMES_DIR SECONDS FPS",
  );
  process.exit(2);
}
fs.mkdirSync(framesDir, { recursive: true });

async function record(view) {
  const frames = Math.round(seconds * fps);
  const clipSeconds = frames / fps;
  const apply = Object.entries(SETTINGS)
    .map(([name, value]) => `livelyPropertyListener("${name}", ${value});`)
    .join("");
  const goHome = `wallpaper.world.homing = { x: wallpaper.world.width * ${SEAT}, facing: 1, ballX: wallpaper.world.width * ${BALL_PLACE} }`;
  await view.evaluate(`(() => {
    ${apply}
    const world = wallpaper.world;
    ${goHome};
    for (let i = 0; i < ${frames}; i++) wallpaper.step(${1 / fps}, { simulateOnly: true });
    wallpaper.loopBackground(${clipSeconds});
    world.homing = null;
    world.cat.blinkIn = Math.max(world.cat.blinkIn, 0.5);
    wallpaper.brain.playWithBall(world);
  })()`);
  const returnFrame = Math.max(
    0,
    frames - Math.round(Math.min(RETURN_SECONDS, clipSeconds * 0.5) * fps),
  );
  const seen = new Set();
  let start;
  let end;
  for (let frame = 0; frame <= frames; frame++) {
    if (frame === returnFrame) await view.evaluate(goHome);
    const now = await view.evaluate(`(() => {
      wallpaper.step(${1 / fps});
      return wallpaper.snapshot();
    })()`);
    seen.add(now.state);
    if (frame === 0) start = now;
    if (frame === frames) end = now;
    const image = await view.screenshot({ format: "png" });
    if (frame < frames) {
      fs.writeFileSync(path.join(framesDir, `f${String(frame).padStart(4, "0")}.png`), image);
    } else {
      fs.writeFileSync(path.join(framesDir, "after-last.png"), image);
    }
  }
  console.log(`wrote ${frames} frames to ${framesDir}; kitty did: ${[...seen].join(", ")}`);
  const check = await view.evaluate(
    `wallpaper.checkLoop(${JSON.stringify(start)}, ${JSON.stringify(end)})`,
  );
  console.log(
    `seam, in kitty units: ball off by ${check.ballGap.toFixed(3)}, kitty off by ${check.kittyGap.toFixed(3)}, kitty facing ${check.facingMatch ? "matches" : "DIFFERS"}`,
  );
  if (!check.ok) throw new Error("the clip does not loop: its end does not match its start");
}

const repoRoot = path.resolve(ROOT, "../..");
const entryRelPath = path.relative(repoRoot, path.join(ROOT, "index.html"));
const server = startWallpaperServer({ repoRoot, entryRelPath, seed: manifest.web.seed });
try {
  const url = `http://127.0.0.1:${server.port}/${entryRelPath}?manual`;
  const view = await openView({ ...CLIP_SIZE, url });
  await record(view);
} finally {
  closeAllViews();
  server.stop(true);
}
