// Pure-Bun renderer for Dot Field: writes still.png and a seamless loop.mp4 matching
// shared/web/field.js's 3D periodic gradient Perlin cloud shader.
//
// Usage:
//   bun wallpapers/dot-field/render.js OUTDIR [--preset dark|light]
//   bun wallpapers/dot-field/render.js OUTDIR --ground '#rrggbb' --border '#rrggbb' --hues '#a' '#b'
//   bun wallpapers/dot-field/render.js OUTDIR MODE-JSON
//   Options: [--width W] [--height H] [--fps F] [--duration S] [--cell C] [--dot D]
//            [--encoder libx264] [--still-only]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encodeArgsForEncoder, runFfmpeg, verifyFrameCount } from "../../tools/lib/ffmpeg.js";
import { encodePng } from "../../tools/lib/png.js";
import {
  CLOUD_OCTAVES,
  STRETCH,
  TINT_OCTAVE,
  bayer8,
  clamp,
  directCloudAndTint,
  fade5,
  grad3,
  grain,
  mod,
  smoothstep,
} from "./noise.js";

export { directCloudAndTint };

export const PRESETS = {
  dark: {
    ground: "#18181f",
    border: "#353545",
    hues: ["#6898d4", "#9478d0"],
  },
  light: {
    ground: "#f0eff4",
    border: "#c5c3d2",
    hues: ["#3a6aa8", "#6a4ea8"],
  },
};

const CLOUD_RATE = 0.08;
const SEAM_TOLERANCE = 0.01;

export function computeLayout(width, height, cellOverride = null, dotOverride = null) {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new Error(`Dimensions must be positive integers (got ${width}x${height})`);
  }
  const cell = cellOverride ?? Math.max(3, Math.round((10 * height) / 2160));
  const dot = dotOverride ?? Math.max(1, Math.round(cell * 0.6));
  if (!Number.isInteger(cell) || cell <= 0) {
    throw new Error(`Cell size must be a positive integer (got ${cell})`);
  }
  if (!Number.isInteger(dot) || dot <= 0 || dot > cell) {
    throw new Error(`Dot size must be an integer between 1 and cell (${cell}), got ${dot}`);
  }
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  return { cols, rows, cell, dot };
}

function parseRgb(hex) {
  const parsed = Bun.color(hex, "{rgb}");
  if (!parsed) throw new Error(`Invalid colour: ${hex}`);
  return [parsed.r, parsed.g, parsed.b];
}

function rgbLuminance(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function meanBufferLuminance(rgb) {
  const pixels = rgb.length / 3;
  let sum = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    sum += 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2];
  }
  return sum / pixels;
}

export class DotFieldRenderer {
  constructor(palette, options = {}) {
    this.width = options.width ?? 3840;
    this.height = options.height ?? 2160;
    this.fps = options.fps ?? 15;
    this.duration = options.duration ?? 30;
    if (!Number.isFinite(this.fps) || this.fps <= 0) {
      throw new Error(`FPS must be a positive number (got ${this.fps})`);
    }
    if (!Number.isFinite(this.duration) || this.duration <= 0) {
      throw new Error(`Duration must be a positive number (got ${this.duration})`);
    }
    this.totalFrames = Math.max(1, Math.round(this.duration * this.fps));
    this.timePeriod = Math.max(2, Math.round(CLOUD_RATE * this.duration));

    const layout = computeLayout(this.width, this.height, options.cell, options.dot);
    this.cols = layout.cols;
    this.rows = layout.rows;
    this.cell = layout.cell;
    this.dot = layout.dot;
    this.count = this.cols * this.rows;

    this.ground = parseRgb(palette.ground);
    this.border = parseRgb(palette.border);
    this.hueA = parseRgb(palette.hues[0]);
    this.hueB = parseRgb(palette.hues[1]);
    // How much to thin the clouds (0 to 1), as in shared/web/field.js.
    this.thin = options.thin ?? 0;

    // Precompute static per-cell dither thresholds, grain, and vertical fade.
    this.bayer = new Float32Array(this.count);
    this.grain = new Float32Array(this.count);
    this.fade = new Float32Array(this.count);
    for (let cy = 0; cy < this.rows; cy++) {
      const fade = 1.0 - 0.15 * (cy / this.rows);
      for (let cx = 0; cx < this.cols; cx++) {
        const i = cy * this.cols + cx;
        this.bayer[i] = bayer8(cx, cy) + 1 / 128;
        this.grain[i] = 0.2 * grain(cx, cy);
        this.fade[i] = fade;
      }
    }

    // Factor 3D Perlin z-slices once: dot(g, (fx, fy, fz)) = (gx*fx + gy*fy) + gz * fz.
    // All 5 cloud octaves share integer z-offsets, so they collapse into one A/B pair per slice.
    this.cloudA = Array.from({ length: this.timePeriod }, () => new Float32Array(this.count));
    this.cloudB = Array.from({ length: this.timePeriod }, () => new Float32Array(this.count));
    this.tintA = Array.from({ length: this.timePeriod }, () => new Float32Array(this.count));
    this.tintB = Array.from({ length: this.timePeriod }, () => new Float32Array(this.count));

    this.#accumulateOctaves(CLOUD_OCTAVES, this.cloudA, this.cloudB);
    this.#accumulateOctaves([TINT_OCTAVE], this.tintA, this.tintB);
  }

  #accumulateOctaves(octaves, outA, outB) {
    const { cols, rows, timePeriod } = this;
    for (const o of octaves) {
      for (let cy = 0; cy < rows; cy++) {
        const y = (cy / rows) * o.scale + o.oy;
        const iy = Math.floor(y);
        const fy = y - iy;
        const uy = fade5(fy);
        for (let cx = 0; cx < cols; cx++) {
          const x = (cx / rows / STRETCH) * o.scale + o.ox;
          const ix = Math.floor(x);
          const fx = x - ix;
          const ux = fade5(fx);
          const idx = cy * cols + cx;
          for (let s = 0; s < timePeriod; s++) {
            const iz = mod(s + o.oz, timePeriod);
            const [g00x, g00y, g00z] = grad3(ix, iy, iz, timePeriod);
            const [g10x, g10y, g10z] = grad3(ix + 1, iy, iz, timePeriod);
            const [g01x, g01y, g01z] = grad3(ix, iy + 1, iz, timePeriod);
            const [g11x, g11y, g11z] = grad3(ix + 1, iy + 1, iz, timePeriod);
            const a00 = g00x * fx + g00y * fy;
            const a10 = g10x * (fx - 1) + g10y * fy;
            const a01 = g01x * fx + g01y * (fy - 1);
            const a11 = g11x * (fx - 1) + g11y * (fy - 1);
            const ax0 = a00 + (a10 - a00) * ux;
            const ax1 = a01 + (a11 - a01) * ux;
            const zx0 = g00z + (g10z - g00z) * ux;
            const zx1 = g01z + (g11z - g01z) * ux;
            outA[s][idx] += o.weight * (ax0 + (ax1 - ax0) * uy);
            outB[s][idx] += o.weight * (zx0 + (zx1 - zx0) * uy);
          }
        }
      }
    }
  }

  sampleCloudAndTintAt(idx, time) {
    const iz0 = mod(Math.floor(time), this.timePeriod);
    const iz1 = (iz0 + 1) % this.timePeriod;
    const fz = time - Math.floor(time);
    const fz1 = fz - 1;
    const uz = fade5(fz);
    const c0 = this.cloudA[iz0][idx] + this.cloudB[iz0][idx] * fz;
    const c1 = this.cloudA[iz1][idx] + this.cloudB[iz1][idx] * fz1;
    const cRaw = c0 + (c1 - c0) * uz;
    const t0 = this.tintA[iz0][idx] + this.tintB[iz0][idx] * fz;
    const t1 = this.tintA[iz1][idx] + this.tintB[iz1][idx] * fz1;
    const tRaw = t0 + (t1 - t0) * uz;
    return {
      clouds: Math.pow(clamp(0.5 + 0.36 * cRaw, 0, 1), 1.5),
      tint: clamp(0.5 + 2.4 * tRaw, 0, 1),
    };
  }

  renderGridFrame(frame, out = new Uint8Array(this.count * 3)) {
    const time = (frame / this.totalFrames) * this.timePeriod;
    const iz0 = mod(Math.floor(time), this.timePeriod);
    const iz1 = (iz0 + 1) % this.timePeriod;
    const fz = time - Math.floor(time);
    const fz1 = fz - 1;
    const uz = fade5(fz);

    const cA0 = this.cloudA[iz0];
    const cB0 = this.cloudB[iz0];
    const cA1 = this.cloudA[iz1];
    const cB1 = this.cloudB[iz1];
    const tA0 = this.tintA[iz0];
    const tB0 = this.tintB[iz0];
    const tA1 = this.tintA[iz1];
    const tB1 = this.tintB[iz1];
    const { bayer, grain: grainArr, fade: fadeArr, count, thin } = this;
    const [gr, gg, gb] = this.ground;
    const [aR, aG, aB] = this.hueA;
    const [bR, bG, bB] = this.hueB;
    const dR = bR - aR;
    const dG = bG - aG;
    const dB = bB - aB;

    let k = 0;
    for (let i = 0; i < count; i++) {
      const c0 = cA0[i] + cB0[i] * fz;
      const c1 = cA1[i] + cB1[i] * fz1;
      const clouds = Math.pow(clamp(0.5 + 0.36 * (c0 + (c1 - c0) * uz), 0, 1), 1.5);
      const density = clamp(clouds * fadeArr[i] - thin + grainArr[i], 0, 1);

      const th = bayer[i];
      const fadeStart = thin > 0 ? Math.max(th - 0.012, 0) : th - 0.012;
      const lit = smoothstep(fadeStart, th + 0.012, density);
      if (lit === 0) {
        out[k++] = gr;
        out[k++] = gg;
        out[k++] = gb;
        continue;
      }

      const t0 = tA0[i] + tB0[i] * fz;
      const t1 = tA1[i] + tB1[i] * fz1;
      const tint = clamp(0.5 + 2.4 * (t0 + (t1 - t0) * uz), 0, 1);
      const hueR = aR + dR * tint;
      const hueG = aG + dG * tint;
      const hueB = aB + dB * tint;
      const weight = (0.7 + 0.3 * density) * lit;
      out[k++] = Math.round(gr + (hueR - gr) * weight);
      out[k++] = Math.round(gg + (hueG - gg) * weight);
      out[k++] = Math.round(gb + (hueB - gb) * weight);
    }
    return out;
  }

  expandGridToRgb24(grid) {
    const { width, height, cols, cell, dot, ground } = this;
    const out = new Uint8Array(width * height * 3);
    const [gr, gg, gb] = ground;
    // Fill ground once; only dot squares write cell colours.
    for (let i = 0; i < out.length; i += 3) {
      out[i] = gr;
      out[i + 1] = gg;
      out[i + 2] = gb;
    }
    for (let cy = 0; cy < this.rows; cy++) {
      const y0 = cy * cell;
      const yMax = Math.min(height, y0 + dot);
      for (let cx = 0; cx < cols; cx++) {
        const x0 = cx * cell;
        const xMax = Math.min(width, x0 + dot);
        const gi = (cy * cols + cx) * 3;
        const r = grid[gi];
        const g = grid[gi + 1];
        const b = grid[gi + 2];
        if (r === gr && g === gg && b === gb) continue;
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

  buildGridMaskRgba() {
    const { width, height, cell, dot, ground } = this;
    const rgba = new Uint8Array(width * height * 4);
    const [gr, gg, gb] = ground;
    let k = 0;
    for (let y = 0; y < height; y++) {
      const inY = y % cell < dot;
      for (let x = 0; x < width; x++) {
        if (inY && x % cell < dot) {
          rgba[k++] = 0;
          rgba[k++] = 0;
          rgba[k++] = 0;
          rgba[k++] = 0;
        } else {
          rgba[k++] = gr;
          rgba[k++] = gg;
          rgba[k++] = gb;
          rgba[k++] = 255;
        }
      }
    }
    return rgba;
  }

  pickCalmestStill() {
    const sampleCount = Math.min(this.totalFrames, 30);
    const buf = new Uint8Array(this.count * 3);
    const [gr, gg, gb] = this.ground;
    let bestFrame = 0;
    let bestScore = Infinity;
    for (let s = 0; s < sampleCount; s++) {
      const frame = Math.floor((s * this.totalFrames) / sampleCount);
      this.renderGridFrame(frame, buf);
      let score = 0;
      for (let i = 0; i < buf.length; i += 3) {
        score += Math.abs(buf[i] - gr) + Math.abs(buf[i + 1] - gg) + Math.abs(buf[i + 2] - gb);
      }
      if (score < bestScore) {
        bestScore = score;
        bestFrame = frame;
      }
    }
    const grid = this.renderGridFrame(bestFrame);
    const expanded = this.expandGridToRgb24(grid);
    return { frame: bestFrame, grid, expanded };
  }

  assertBorderContrast(expandedRgb) {
    const groundLum = rgbLuminance(...this.ground);
    const borderLum = rgbLuminance(...this.border);
    const stillLum = meanBufferLuminance(expandedRgb);
    const stillContrast = Math.abs(stillLum - groundLum);
    const borderContrast = Math.abs(borderLum - groundLum);
    if (stillContrast > borderContrast) {
      throw new Error(
        `dot-field stands out more than window borders (${stillContrast.toFixed(2)} > ${borderContrast.toFixed(2)})`,
      );
    }
  }
}

export async function renderDotField({
  outDir,
  palette,
  width = 3840,
  height = 2160,
  fps = 15,
  duration = 30,
  cell = null,
  dot = null,
  encoder = "libx264",
  crf,
  thin = 0,
  stillOnly = false,
}) {
  fs.mkdirSync(outDir, { recursive: true });
  const renderer = new DotFieldRenderer(palette, {
    width,
    height,
    fps,
    duration,
    cell,
    dot,
    thin,
  });

  // Verify exact loop seam before rendering.
  const first = renderer.renderGridFrame(0);
  const afterLast = renderer.renderGridFrame(renderer.totalFrames);
  let seamDiff = 0;
  for (let i = 0; i < first.length; i++) seamDiff += Math.abs(first[i] - afterLast[i]);
  seamDiff /= first.length;
  if (seamDiff > SEAM_TOLERANCE) {
    throw new Error(`Loop seam too visible: mean diff ${seamDiff.toFixed(4)} > ${SEAM_TOLERANCE}`);
  }

  const { expanded } = renderer.pickCalmestStill();
  renderer.assertBorderContrast(expanded);
  const stillPath = path.join(outDir, "still.png");
  fs.writeFileSync(stillPath, encodePng({ width, height, channels: 3, data: expanded }));

  if (stillOnly) {
    return { stillPath, videoPath: null, frames: renderer.totalFrames };
  }

  const videoPath = path.join(outDir, "loop.mp4");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dot-field-mask-"));
  try {
    const maskPath = path.join(tmpDir, "mask.png");
    fs.writeFileSync(
      maskPath,
      encodePng({ width, height, channels: 4, data: renderer.buildGridMaskRgba() }),
    );

    const scaledW = renderer.cols * renderer.cell;
    const scaledH = renderer.rows * renderer.cell;
    // Composite the dot-gap mask in full RGB before converting to yuv420p to prevent chroma bleed.
    const filter = `[0:v]scale=${scaledW}:${scaledH}:flags=neighbor,crop=${width}:${height}:0:0[bg];[bg][1:v]overlay=0:0:format=rgb:repeatlast=1,format=yuv420p`;

    await runFfmpeg({
      args: [
        "-y",
        "-v",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        `${renderer.cols}x${renderer.rows}`,
        "-r",
        String(fps),
        "-i",
        "pipe:0",
        "-i",
        maskPath,
        "-filter_complex",
        filter,
        ...encodeArgsForEncoder(encoder, crf),
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        videoPath,
      ],
      async writeFrames(stdin) {
        const frameBuf = new Uint8Array(renderer.count * 3);
        for (let f = 0; f < renderer.totalFrames; f++) {
          renderer.renderGridFrame(f, frameBuf);
          stdin.write(frameBuf);
          if ((f & 15) === 15) await stdin.flush();
        }
      },
    });

    verifyFrameCount(videoPath, renderer.totalFrames);
    return { stillPath, videoPath, frames: renderer.totalFrames };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// Generic engine entrypoint invoked by tools/wallpapers.js (`engine: "script"`).
export async function render({
  outDir,
  mode = "dark",
  palette,
  width,
  height,
  fps,
  duration,
  encoder,
  stillOnly,
}) {
  const chosen = palette ?? PRESETS[mode];
  if (!chosen) throw new Error(`Unknown dot-field mode: ${mode}`);
  return renderDotField({
    outDir,
    palette: chosen,
    width,
    height,
    fps,
    duration,
    encoder,
    stillOnly,
  });
}

function takeValue(argv, index, flag) {
  if (index + 1 >= argv.length) {
    throw new Error(`Missing value for ${flag}`);
  }
  return argv[index + 1];
}

function parsePositiveInt(raw, flag) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${flag} must be a positive integer (got "${raw}")`);
  }
  return value;
}

function parsePositiveNumber(raw, flag) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${flag} must be a positive number (got "${raw}")`);
  }
  return value;
}

const USAGE =
  "Usage: bun wallpapers/dot-field/render.js OUTDIR [--preset dark|light | MODE-JSON | --ground '#rrggbb' --border '#rrggbb' --hues '#a' '#b'] [--width W --height H --fps F --duration S --cell C --dot D --encoder libx264 --still-only]";

function parseCli(argv) {
  const opts = {
    outDir: null,
    modeJson: null,
    preset: null,
    ground: null,
    border: null,
    hues: null,
    width: 3840,
    height: 2160,
    fps: 15,
    duration: 30,
    cell: null,
    dot: null,
    encoder: "libx264",
    stillOnly: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
      return opts;
    }
    if (arg === "--preset") opts.preset = takeValue(argv, i++, arg);
    else if (arg === "--ground") opts.ground = takeValue(argv, i++, arg);
    else if (arg === "--border") opts.border = takeValue(argv, i++, arg);
    else if (arg === "--hues") {
      if (i + 2 >= argv.length || argv[i + 1].startsWith("-") || argv[i + 2].startsWith("-")) {
        throw new Error("--hues requires two hex colour values");
      }
      opts.hues = [argv[++i], argv[++i]];
    } else if (arg === "--width") opts.width = parsePositiveInt(takeValue(argv, i++, arg), arg);
    else if (arg === "--height") opts.height = parsePositiveInt(takeValue(argv, i++, arg), arg);
    else if (arg === "--fps") opts.fps = parsePositiveNumber(takeValue(argv, i++, arg), arg);
    else if (arg === "--duration")
      opts.duration = parsePositiveNumber(takeValue(argv, i++, arg), arg);
    else if (arg === "--cell") opts.cell = parsePositiveInt(takeValue(argv, i++, arg), arg);
    else if (arg === "--dot") opts.dot = parsePositiveInt(takeValue(argv, i++, arg), arg);
    else if (arg === "--encoder") opts.encoder = takeValue(argv, i++, arg);
    else if (arg === "--still-only") opts.stillOnly = true;
    else if (arg.startsWith("-")) throw new Error(`Unknown option: ${arg}`);
    else if (!opts.outDir) opts.outDir = arg;
    else if (!opts.modeJson) opts.modeJson = arg;
    else throw new Error(`Unexpected argument: ${arg}`);
  }
  if (!opts.outDir) {
    throw new Error(USAGE);
  }
  let palette;
  if (opts.modeJson) {
    palette = JSON.parse(opts.modeJson);
  } else if (opts.ground || opts.border || opts.hues) {
    if (!opts.ground || !opts.border || !opts.hues || !opts.hues[0] || !opts.hues[1]) {
      throw new Error("--ground, --border, and two --hues colours are all required together");
    }
    palette = { ground: opts.ground, border: opts.border, hues: opts.hues };
  } else {
    const presetName = opts.preset ?? "dark";
    palette = PRESETS[presetName];
    if (!palette) throw new Error(`Unknown preset: ${presetName}`);
  }
  return { ...opts, palette };
}

if (import.meta.main) {
  try {
    const parsed = parseCli(process.argv.slice(2));
    if (parsed.help) {
      console.log(USAGE);
    } else {
      await renderDotField(parsed);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
