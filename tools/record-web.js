// Generic headless web-wallpaper video & still recorder powered by Bun.WebView + Bun.serve.
// Uses a fast cell-grid export path when the wallpaper exposes window.wallpaper.readGrid(), and
// falls back to PNG screenshots for arbitrary HTML/Canvas/SVG pages.
import fs from "node:fs";
import path from "node:path";
import { encodeArgsForEncoder, runFfmpeg, verifyFrameCount } from "./lib/ffmpeg.js";
import { encodePng } from "./lib/png.js";
import { openView } from "./lib/webview.js";

function mulberrySeedScript(seed) {
  return `<script>(function(){var s=${seed | 0};Math.random=function(){s=(s+0x6d2b79f5)|0;var m=Math.imul(s^(s>>>15),1|s);m=(m+Math.imul(m^(m>>>7),61|m))^m;return((m^(m>>>14))>>>0)/4294967296;};})();</script>`;
}

export function expandGridToRgb24(
  { width, height, cols, rows, cell, dotSize, kittyDotSize, ground, cells },
  out = new Uint8Array(width * height * 3),
) {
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

// Serves the repository to a recorder's browser. `seed` makes the entry page's Math.random repeatable.
export function startWallpaperServer({ repoRoot, entryRelPath, seed, onFrame }) {
  const resolvedRoot = path.resolve(repoRoot);
  const entryUrlPath = `/${entryRelPath.replace(/\\/g, "/")}`;

  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (req.method === "POST" && url.pathname === "/__frame") {
        const bytes = new Uint8Array(await req.arrayBuffer());
        await onFrame(bytes);
        return new Response(null, { status: 204 });
      }

      const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
      const full = path.resolve(resolvedRoot, rel);
      if (!full.startsWith(resolvedRoot + path.sep) && full !== resolvedRoot) {
        return new Response("Forbidden", { status: 403 });
      }
      const stat = fs.statSync(full, { throwIfNoEntry: false });
      if (!stat || stat.isDirectory()) {
        return new Response("Not Found", { status: 404 });
      }

      const file = Bun.file(full);
      if (`/${rel}` === entryUrlPath && seed !== null && seed !== undefined) {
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

function buildSettingsScript(modeSettings) {
  return Object.entries(modeSettings)
    .map(
      ([k, v]) =>
        `if (window.livelyPropertyListener) window.livelyPropertyListener(${JSON.stringify(k)}, ${JSON.stringify(v)});`,
    )
    .join("\n");
}

const POST_FRAME_FN = `async function postFrame(bytes) {
  const res = await fetch("/__frame", { method: "POST", body: bytes });
  if (!res.ok) throw new Error("Frame upload failed: HTTP " + res.status);
}`;

export async function recordWebWallpaper({
  wallpaperDir,
  repoRoot,
  outDir,
  mode = "dark",
  width = 1920,
  height = 1080,
  fps = 30,
  duration = null,
  encoder = "libx264",
  stillOnly = false,
}) {
  const manifest = JSON.parse(fs.readFileSync(path.join(wallpaperDir, "wallpaper.json"), "utf8"));
  const web = manifest.web || {};
  const clipDuration = duration ?? manifest.video?.duration ?? 20.1;
  const totalFrames = Math.max(1, Math.round(clipDuration * fps));
  const exactDuration = totalFrames / fps;
  const warmupSeconds = web.warmupSeconds ?? exactDuration;
  const returnSeconds = Math.min(web.returnSeconds ?? 4.5, exactDuration * 0.5);
  const seat = web.seat ?? 0.3;
  const ballPlace = web.ballPlace ?? 0.6;
  const modeSettings = (web.modeSettings && web.modeSettings[mode]) || {};

  fs.mkdirSync(outDir, { recursive: true });
  const stillPath = path.join(outDir, "still.png");
  const videoPath = stillOnly ? null : path.join(outDir, "loop.mp4");

  let latestFrame = null;
  const entryRelPath = path.relative(repoRoot, path.join(wallpaperDir, web.entry || "index.html"));
  const server = startWallpaperServer({
    repoRoot,
    entryRelPath,
    seed: web.seed ?? 42,
    onFrame(bytes) {
      latestFrame = bytes;
    },
  });

  const url = `http://127.0.0.1:${server.port}/${entryRelPath.replace(/\\/g, "/")}?manual`;
  let view = null;

  try {
    view = await openView({ width, height, url });
    // The kitty's butterflies would not be back where they started when the clip loops. They go through
    // the page's settings, because a late resize event puts those back over anything set on the world.
    const applySettings = buildSettingsScript({ ...modeSettings, butterflies: false });
    const warmupFrames = Math.max(1, Math.round(warmupSeconds * fps));
    const useGridFastPath = Boolean(
      web.gridExport &&
      (await view.evaluate(
        `Boolean(window.wallpaper && typeof window.wallpaper.readGrid === "function")`,
      )),
    );

    const goHomeExpr = `if (window.wallpaper && window.wallpaper.world) {
      wallpaper.world.homing = { x: wallpaper.world.width * ${seat}, facing: 1, ballX: wallpaper.world.width * ${ballPlace} };
    }`;

    await view.evaluate(`(() => {
      ${applySettings}
      if (window.wallpaper && window.wallpaper.world) {
        const w = wallpaper.world;
        ${goHomeExpr}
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
        wallpaper.loopBackground(${exactDuration});
      }
    })()`);

    if (stillOnly) {
      if (useGridFastPath) {
        latestFrame = null;
        const meta = await view.evaluate(`(async () => {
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
      return { stillPath, videoPath: null, frames: 1, loopCheck: null };
    }

    const returnFrame = Math.max(1, totalFrames - Math.round(returnSeconds * fps));
    let startSnap = null;
    let endSnap = null;

    let meta = null;
    let rgbBuf = null;
    if (useGridFastPath) {
      meta = await view.evaluate(`(() => {
        wallpaper.step(0, { gridOnly: true });
        const g = wallpaper.readGrid();
        return { cols: g.cols, rows: g.rows, cell: g.cell, dotSize: g.dotSize, kittyDotSize: g.kittyDotSize, ground: g.ground };
      })()`);
      rgbBuf = new Uint8Array(width * height * 3);
    }

    const inputArgs = useGridFastPath
      ? ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`]
      : ["-f", "image2pipe", "-vcodec", "png"];

    await runFfmpeg({
      args: [
        "-y",
        "-v",
        "error",
        ...inputArgs,
        "-r",
        String(fps),
        "-i",
        "pipe:0",
        ...encodeArgsForEncoder(encoder),
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        videoPath,
      ],
      async writeFrames(stdin) {
        for (let frame = 0; frame <= totalFrames; frame++) {
          if (frame === returnFrame) {
            await view.evaluate(`(() => { ${goHomeExpr} })()`);
          }
          latestFrame = null;
          const snap = await view.evaluate(
            useGridFastPath
              ? `(async () => {
                  ${POST_FRAME_FN}
                  wallpaper.step(${1 / fps}, { gridOnly: true });
                  if (${frame < totalFrames}) {
                    const g = wallpaper.readGrid();
                    await postFrame(g.cells);
                  }
                  return typeof wallpaper.snapshot === "function" ? wallpaper.snapshot() : null;
                })()`
              : `(() => {
                  if (window.wallpaper) wallpaper.step(${1 / fps});
                  return window.wallpaper && typeof wallpaper.snapshot === "function" ? wallpaper.snapshot() : null;
                })()`,
          );

          if (frame === 0) startSnap = snap;
          if (frame === totalFrames) {
            endSnap = snap;
            break;
          }

          if (useGridFastPath) {
            if (!latestFrame) throw new Error(`Missing grid payload for frame ${frame}`);
            expandGridToRgb24({ ...meta, width, height, cells: latestFrame }, rgbBuf);
            if (frame === 0) {
              fs.writeFileSync(stillPath, encodePng({ width, height, channels: 3, data: rgbBuf }));
            }
            stdin.write(rgbBuf);
          } else {
            const png = await view.screenshot({ format: "png" });
            if (frame === 0) fs.writeFileSync(stillPath, png);
            stdin.write(png);
          }
          if ((frame & 7) === 7) await stdin.flush();
        }
      },
    });

    let loopCheck = null;
    if (web.seamMode === "domain" && startSnap && endSnap) {
      loopCheck = await view.evaluate(
        `wallpaper.checkLoop(${JSON.stringify(startSnap)}, ${JSON.stringify(endSnap)})`,
      );
      if (!loopCheck.ok) {
        throw new Error(
          `Loop seam check failed (ballGap=${loopCheck.ballGap.toFixed(3)}, kittyGap=${loopCheck.kittyGap.toFixed(3)}, facingMatch=${loopCheck.facingMatch}, startBlinking=${loopCheck.startBlinking}, endBlinking=${loopCheck.endBlinking})`,
        );
      }
    }

    verifyFrameCount(videoPath, totalFrames);
    return { stillPath, videoPath, frames: totalFrames, loopCheck };
  } finally {
    view?.close();
    server.stop(true);
  }
}

export async function verifyGridParity({
  wallpaperDir,
  repoRoot,
  width = 640,
  height = 360,
  mode = "dark",
}) {
  const manifest = JSON.parse(fs.readFileSync(path.join(wallpaperDir, "wallpaper.json"), "utf8"));
  const web = manifest.web || {};
  const modeSettings = (web.modeSettings && web.modeSettings[mode]) || {};
  const entryRelPath = path.relative(repoRoot, path.join(wallpaperDir, web.entry || "index.html"));

  const frames = [];
  const server = startWallpaperServer({
    repoRoot,
    entryRelPath,
    seed: web.seed ?? 42,
    onFrame(bytes) {
      frames.push(bytes);
    },
  });

  const url = `http://127.0.0.1:${server.port}/${entryRelPath.replace(/\\/g, "/")}?manual`;
  let view = null;
  try {
    view = await openView({ width, height, url });
    const applySettings = buildSettingsScript(modeSettings);
    const meta = await view.evaluate(`(async () => {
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

    const fullRgba = frames[0];
    const gridCells = frames[1];
    if (!fullRgba || !gridCells) throw new Error("Missing parity frame payload");
    const expanded = expandGridToRgb24({ ...meta, width, height, cells: gridCells });

    let diffSum = 0;
    let maxAbsDiff = 0;
    for (let y = 0; y < height; y++) {
      const glRow = height - 1 - y;
      for (let x = 0; x < width; x++) {
        const gi = (glRow * width + x) * 4;
        const ei = (y * width + x) * 3;
        for (let c = 0; c < 3; c++) {
          const d = Math.abs(fullRgba[gi + c] - expanded[ei + c]);
          diffSum += d;
          if (d > maxAbsDiff) maxAbsDiff = d;
        }
      }
    }
    return {
      meanAbsDiff: diffSum / (width * height * 3),
      maxAbsDiff,
    };
  } finally {
    view?.close();
    server.stop(true);
  }
}
