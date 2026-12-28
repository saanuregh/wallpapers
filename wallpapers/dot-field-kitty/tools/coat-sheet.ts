// Renders every coat, sitting and walking, into OUT_DIR, with a sheet.html that shows them all
// side by side under their names. For looking over the coats after changing one.
//
//   bun wallpapers/dot-field-kitty/tools/coat-sheet.ts OUT_DIR [dark|light]
import fs from "node:fs";
import path from "node:path";
import { closeAllViews, openView } from "../../../tools/lib/webview.ts";
import { startWallpaperServer } from "../../../tools/record-web.ts";
import { names as coatNames } from "../src/coats.ts";

const ROOT = path.resolve(import.meta.dir, "..");
const SCREEN = { width: 3840, height: 2160 };
const PIXELS_PER_UNIT = 20;
const FLOOR_Y = SCREEN.height * 0.93;
const TILE = { width: 840, height: 660 };
const POSES = ["sit", "walk"] as const;
const THEMES = ["dark", "light"] as const;

const [outDir, themeName = "dark"] = process.argv.slice(2);
if (!outDir || !THEMES.includes(themeName as (typeof THEMES)[number])) {
  console.error("usage: bun wallpapers/dot-field-kitty/tools/coat-sheet.ts OUT_DIR [dark|light]");
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });
const fileName = (coat: string, pose: string): string =>
  `${coat.toLowerCase().replace(/[^a-z]+/g, "-")}-${pose}.jpg`;

async function render(view: Awaited<ReturnType<typeof openView>>): Promise<void> {
  const themeIndex = THEMES.indexOf(themeName as (typeof THEMES)[number]);
  await view.evaluate(
    `window.wallpaperPropertyListener.applyUserProperties({ cloudSpeed: { value: 0 }, theme: { value: ${themeIndex} } })`,
  );
  for (const [index, coat] of coatNames.entries()) {
    for (const pose of POSES) {
      const kittyX = (await view.evaluate(`(() => {
        const world = wallpaper.world;
        const kitty = world.cat;
        window.wallpaperPropertyListener.applyUserProperties({ kitty: { value: ${index} } });
        world.options.butterflies = false;
        world.fly.active = false;
        Object.assign(world.ball, { x: world.width * 0.5 + 30, y: 26 });
        world.symbols.length = 0;
        Object.assign(kitty, { held: false, x: world.width * 0.5, y: 0, vx: 0, facing: 1, turn: 1, phase: 1.2, blinkIn: 99 });
        wallpaper.brain.hold(world, "${pose}");
        for (let i = 0; i < ${pose === "walk" ? 40 : 75}; i++) wallpaper.step(1 / 60);
        return kitty.x;
      })()`)) as number;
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
  const tiles = coatNames.map(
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
  console.log(`wrote ${coatNames.length} coats to ${path.join(outDir, "sheet.html")}`);
}

const server = await startWallpaperServer({
  wallpaperDir: ROOT,
  entryTsPath: path.join(ROOT, "src/main.ts"),
});
try {
  const url = `http://127.0.0.1:${server.port}/index.html?manual`;
  const view = await openView({ ...SCREEN, url, requireChrome: true });
  await render(view);
} finally {
  closeAllViews();
  server.stop(true);
}
