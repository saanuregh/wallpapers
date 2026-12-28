// Headless web-wallpaper still capture powered by Bun.WebView + Bun.serve + Bun.build.
// Uses a fast cell-grid export path when the wallpaper exposes window.wallpaper.readGrid(), and
// falls back to PNG screenshots for arbitrary HTML/Canvas pages.
import fs from "node:fs";
import path from "node:path";
import { bundleWebEntry } from "./lib/frame.ts";
import { loadWallpaperManifest } from "./lib/manifest.ts";
import { encodePng } from "./lib/png.ts";
import { openView } from "./lib/webview.ts";

function mulberrySeedScript(seed: number): string {
  return `<script>(function(){var s=${seed | 0};Math.random=function(){s=(s+0x6d2b79f5)|0;var m=Math.imul(s^(s>>>15),1|s);m=(m+Math.imul(m^(m>>>7),61|m))^m;return((m^(m>>>14))>>>0)/4294967296;};})();</script>`;
}

export interface GridFrame {
  width: number;
  height: number;
  cols: number;
  rows: number;
  cell: number;
  dotSize: number;
  kittyDotSize: number;
  ground: [number, number, number];
  cells: Uint8Array;
}

export function expandGridToRgb24(
  { width, height, cols, rows, cell, dotSize, kittyDotSize, ground, cells }: GridFrame,
  out: Uint8Array = new Uint8Array(width * height * 3),
): Uint8Array {
  const [gr, gg, gb] = ground;
  const rowBytes = width * 3;
  const groundRow = new Uint8Array(rowBytes);
  for (let i = 0; i < rowBytes; i += 3) {
    groundRow[i] = gr;
    groundRow[i + 1] = gg;
    groundRow[i + 2] = gb;
  }
  for (let y = 0; y < height; y++) {
    out.set(groundRow, y * rowBytes);
  }

  const sizeDelta = kittyDotSize - dotSize;
  for (let cy = 0; cy < rows; cy++) {
    const y0 = cy * cell;
    if (y0 >= height) break;
    for (let cx = 0; cx < cols; cx++) {
      const x0 = cx * cell;
      if (x0 >= width) break;
      const gi = (cy * cols + cx) * 4;
      const r = cells[gi];
      const g = cells[gi + 1];
      const b = cells[gi + 2];
      if (r === gr && g === gg && b === gb) continue;
      const catA = cells[gi + 3];
      // Exact integer pixel threshold for GLSL `inside < mix(dotSize, kittyDotSize, cat.a)`.
      const size = catA === 0 ? dotSize : Math.ceil(dotSize + (sizeDelta * catA) / 255);
      const yMax = Math.min(height, y0 + size);
      const xMax = Math.min(width, x0 + size);
      for (let y = y0; y < yMax; y++) {
        let dst = (y * width + x0) * 3;
        for (let x = x0; x < xMax; x++) {
          out[dst++] = r;
          out[dst++] = g;
          out[dst++] = b;
        }
      }
    }
  }
  return out;
}

export interface StartServerOptions {
  wallpaperDir: string;
  entryTsPath: string;
  seed?: number | null;
  onFrame?: (bytes: Uint8Array) => void | Promise<void>;
}

// Serves a web wallpaper directory to a headless browser, bundling its TypeScript entry as /app.js.
export async function startWallpaperServer({
  wallpaperDir,
  entryTsPath,
  seed,
  onFrame,
}: StartServerOptions): Promise<Bun.Server> {
  const resolvedRoot = path.resolve(wallpaperDir);
  const bundledAppJs = await bundleWebEntry(entryTsPath);

  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (req.method === "POST" && url.pathname === "/__frame") {
        const bytes = new Uint8Array(await req.arrayBuffer());
        if (onFrame) await onFrame(bytes);
        return new Response(null, { status: 204 });
      }
      if (url.pathname === "/app.js") {
        return new Response(bundledAppJs, {
          headers: { "content-type": "application/javascript; charset=utf-8" },
        });
      }

      const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
      const full = path.resolve(resolvedRoot, rel);
      if (!full.startsWith(resolvedRoot + path.sep) && full !== resolvedRoot) {
        return new Response("Forbidden", { status: 403 });
      }
      const stat = fs.statSync(full, { throwIfNoEntry: false });
      if (!stat || stat.isDirectory()) {
        return new Response("Not Found", { status: 404 });
      }

      const file = Bun.file(full);
      if (rel === "index.html" && seed !== null && seed !== undefined) {
        const html = await file.text();
        const script = mulberrySeedScript(seed);
        const injected = html.includes("<head>")
          ? html.replace("<head>", `<head>\n${script}`)
          : `${script}\n${html}`;
        return new Response(injected, { headers: { "content-type": file.type } });
      }
      return new Response(file);
    },
  });
}

function buildSettingsScript(modeSettings: Record<string, unknown>): string {
  const payload = Object.fromEntries(
    Object.entries(modeSettings).map(([key, value]) => [key, { value }]),
  );
  return `if (window.wallpaperPropertyListener && window.wallpaperPropertyListener.applyUserProperties) {
    window.wallpaperPropertyListener.applyUserProperties(${JSON.stringify(payload)});
  }`;
}

const POST_FRAME_FN = `async function postFrame(bytes) {
  const res = await fetch("/__frame", { method: "POST", body: bytes });
  if (!res.ok) throw new Error("Frame upload failed: HTTP " + res.status);
}`;

interface GridMeta {
  cols: number;
  rows: number;
  cell: number;
  dotSize: number;
  kittyDotSize: number;
  ground: [number, number, number];
}

export interface CaptureWebStillOptions {
  wallpaperDir: string;
  outDir: string;
  mode?: string;
  width?: number;
  height?: number;
}

export interface CaptureWebStillResult {
  stillPath: string;
}

export async function captureWebStill({
  wallpaperDir,
  outDir,
  mode = "dark",
  width = 1920,
  height = 1080,
}: CaptureWebStillOptions): Promise<CaptureWebStillResult> {
  const manifest = loadWallpaperManifest(wallpaperDir);
  if (manifest.frame.type !== "web" || manifest.still.engine !== "web") {
    throw new Error(`${manifest.name} is not a web still wallpaper`);
  }
  const web = manifest.still;
  const fps = 30;
  const warmupSeconds = web.warmupSeconds ?? 20.1;
  const seat = web.seat ?? 0.3;
  const ballPlace = web.ballPlace ?? 0.6;
  const modeSettings = (web.modeSettings && web.modeSettings[mode]) || {};

  fs.mkdirSync(outDir, { recursive: true });
  const stillPath = path.join(outDir, "still.png");

  let latestFrame: Uint8Array | null = null;
  const server = await startWallpaperServer({
    wallpaperDir,
    entryTsPath: path.join(wallpaperDir, manifest.frame.entry),
    seed: web.seed ?? 42,
    onFrame(bytes) {
      latestFrame = bytes;
    },
  });

  const url = `http://127.0.0.1:${server.port}/index.html?manual`;
  let view = null;

  try {
    view = await openView({ width, height, url });
    const applySettings = buildSettingsScript({ ...modeSettings, butterflies: false });
    const warmupFrames = Math.max(1, Math.round(warmupSeconds * fps));
    const useGridFastPath = Boolean(
      web.gridExport &&
      (await view.evaluate<boolean>(
        `Boolean(window.wallpaper && typeof window.wallpaper.readGrid === "function")`,
      )),
    );

    await view.evaluate(`(() => {
      ${applySettings}
      if (window.wallpaper && window.wallpaper.world) {
        const w = wallpaper.world;
        w.homing = { x: w.width * ${seat}, facing: 1, ballX: w.width * ${ballPlace} };
        for (let i = 0; i < ${warmupFrames}; i++) {
          wallpaper.step(${1 / fps}, { simulateOnly: true });
        }
        w.homing = null;
        if (w.cat) w.cat.blinkIn = Math.max(w.cat.blinkIn, 0.5);
        if (wallpaper.brain && typeof wallpaper.brain.playWithBall === "function") {
          wallpaper.brain.playWithBall(w);
        }
      }
      if (window.wallpaper && typeof wallpaper.loopBackground === "function") {
        wallpaper.loopBackground(${warmupSeconds});
      }
    })()`);

    if (useGridFastPath) {
      const meta = await view.evaluate<GridMeta>(`(async () => {
        ${POST_FRAME_FN}
        wallpaper.step(${1 / fps}, { gridOnly: true });
        const g = wallpaper.readGrid();
        await postFrame(g.cells);
        return { cols: g.cols, rows: g.rows, cell: g.cell, dotSize: g.dotSize, kittyDotSize: g.kittyDotSize, ground: g.ground };
      })()`);
      if (!latestFrame) throw new Error("Failed to receive grid frame for still capture");
      const rgb = expandGridToRgb24({ ...meta, width, height, cells: latestFrame });
      fs.writeFileSync(stillPath, encodePng({ width, height, channels: 3, data: rgb }));
    } else {
      await view.evaluate(`if (window.wallpaper) wallpaper.step(${1 / fps});`);
      fs.writeFileSync(stillPath, await view.screenshot({ format: "png" }));
    }
    return { stillPath };
  } finally {
    view?.close();
    server.stop(true);
  }
}

export interface VerifyGridParityOptions {
  wallpaperDir: string;
  width?: number;
  height?: number;
  mode?: string;
}

export interface GridParityResult {
  meanAbsDiff: number;
  maxAbsDiff: number;
}

// Verifies that expandGridToRgb24(readGrid()) matches full WebGL Pass 2 rendering pixel-for-pixel.
export async function verifyGridParity({
  wallpaperDir,
  width = 640,
  height = 360,
  mode = "dark",
}: VerifyGridParityOptions): Promise<GridParityResult> {
  const manifest = loadWallpaperManifest(wallpaperDir);
  if (manifest.frame.type !== "web" || manifest.still.engine !== "web") {
    throw new Error(`${manifest.name} is not a web still wallpaper`);
  }
  const web = manifest.still;
  const modeSettings = (web.modeSettings && web.modeSettings[mode]) || {};

  const frames: Uint8Array[] = [];
  const server = await startWallpaperServer({
    wallpaperDir,
    entryTsPath: path.join(wallpaperDir, manifest.frame.entry),
    seed: web.seed ?? 42,
    onFrame(bytes) {
      frames.push(bytes);
    },
  });

  const url = `http://127.0.0.1:${server.port}/index.html?manual`;
  let view = null;

  try {
    view = await openView({ width, height, url });
    const applySettings = buildSettingsScript(modeSettings);
    const meta = await view.evaluate<GridMeta>(`(async () => {
      ${POST_FRAME_FN}
      ${applySettings}
      for (let i = 0; i < 15; i++) wallpaper.step(1 / 30);
      const gl = document.getElementById("screen").getContext("webgl");
      const full = new Uint8Array(${width * height * 4});
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, ${width}, ${height}, gl.RGBA, gl.UNSIGNED_BYTE, full);
      const g = wallpaper.readGrid();
      const cellsCopy = new Uint8Array(g.cells);
      await postFrame(full);
      await postFrame(cellsCopy);
      return { cols: g.cols, rows: g.rows, cell: g.cell, dotSize: g.dotSize, kittyDotSize: g.kittyDotSize, ground: g.ground };
    })()`);

    const glRgba = frames[0];
    const gridCells = frames[1];
    if (!glRgba || !gridCells) throw new Error("Missing parity frame payload");
    const expanded = expandGridToRgb24({ ...meta, width, height, cells: gridCells });

    let maxAbsDiff = 0;
    let sumAbsDiff = 0;
    const pixels = width * height;
    for (let y = 0; y < height; y++) {
      const glRow = (height - 1 - y) * width * 4;
      const expRow = y * width * 3;
      for (let x = 0; x < width; x++) {
        for (let c = 0; c < 3; c++) {
          const diff = Math.abs(glRgba[glRow + x * 4 + c] - expanded[expRow + x * 3 + c]);
          if (diff > maxAbsDiff) maxAbsDiff = diff;
          sumAbsDiff += diff;
        }
      }
    }
    return { meanAbsDiff: sumAbsDiff / (pixels * 3), maxAbsDiff };
  } finally {
    view?.close();
    server.stop(true);
  }
}
