// Renders every coat, sitting and walking, into OUT_DIR, with a sheet.html that shows them all
// side by side under their names. For looking over the coats after changing one.
//
//   bun wallpapers/dot-field-kitty/tools/coat-sheet.js OUT_DIR [dark|light]
import fs from "node:fs";
import path from "node:path";
import { closeAllViews, openView } from "../../../tools/lib/webview.js";
import loadModule from "./load.js";

const { ROOT, loadWallpaper } = loadModule;
const SCREEN = { width: 3840, height: 2160 };
const PIXELS_PER_UNIT = 20;
const FLOOR_Y = SCREEN.height * 0.93;
const TILE = { width: 840, height: 660 };
const POSES = ["sit", "walk"];
const THEMES = ["dark", "light"];

const [outDir, themeName = "dark"] = process.argv.slice(2);
if (!outDir || !THEMES.includes(themeName)) {
  console.error("usage: bun wallpapers/dot-field-kitty/tools/coat-sheet.js OUT_DIR [dark|light]");
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });
const { Coats } = loadWallpaper();
const fileName = (coat, pose) => `${coat.toLowerCase().replace(/[^a-z]+/g, "-")}-${pose}.jpg`;

async function render(view) {
  await view.evaluate(
    `livelyPropertyListener("cloudSpeed", 0); livelyPropertyListener("theme", ${THEMES.indexOf(themeName)})`,
  );
  for (const [index, coat] of Coats.names.entries()) {
    for (const pose of POSES) {
      const kittyX = await view.evaluate(`(() => {
        const world = wallpaper.world;
        const kitty = world.cat;
        livelyPropertyListener("kitty", ${index});
        world.options.butterflies = false;
        world.fly.active = false;
        world.options.ballSpeed = 1e-6;
        Object.assign(world.ball, { x: world.width * 0.5 + 30, y: 26 });
        world.symbols.length = 0;
        Object.assign(kitty, { held: false, x: world.width * 0.5, y: 0, vx: 0, facing: 1, turn: 1, phase: 1.2, blinkIn: 99 });
        wallpaper.brain.hold(world, "${pose}");
        for (let i = 0; i < ${pose === "walk" ? 40 : 75}; i++) wallpaper.step(1 / 60);
        return kitty.x;
      })()`);
      const clip = {
        x: kittyX * PIXELS_PER_UNIT - TILE.width / 2,
        y: FLOOR_Y - TILE.height + 70,
        ...TILE,
        scale: 0.5,
      };
      fs.writeFileSync(
        path.join(outDir, fileName(coat, pose)),
        await view.screenshot({ format: "jpeg", quality: 88, clip }),
      );
    }
  }
  const tiles = Coats.names.map(
    (coat) =>
      `<figure>${POSES.map((pose) => `<img src="${fileName(coat, pose)}" alt="${coat}, ${pose}">`).join("")}<figcaption>${coat}</figcaption></figure>`,
  );
  fs.writeFileSync(
    path.join(outDir, "sheet.html"),
    `<!doctype html>
<meta charset="utf-8">
<title>Kitty coats, ${themeName} theme</title>
<style>
  body { margin: 16px; background: #181818; color: #eee; font: 14px system-ui, sans-serif; }
  main { display: grid; grid-template-columns: repeat(auto-fill, minmax(420px, 1fr)); gap: 16px; }
  figure { margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
  img { width: 100%; display: block; }
  figcaption { grid-column: 1 / -1; padding-top: 4px; }
</style>
<main>${tiles.join("")}</main>
`,
  );
  console.log(`wrote ${Coats.names.length} coats to ${path.join(outDir, "sheet.html")}`);
}

const url = `${Bun.pathToFileURL(path.join(ROOT, "index.html")).href}?manual`;
const view = await openView({ ...SCREEN, url, requireChrome: true });
try {
  await render(view);
} finally {
  view.close();
  closeAllViews();
}
