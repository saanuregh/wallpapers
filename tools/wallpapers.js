#!/usr/bin/env bun
// Unified Bun CLI for building Lively Wallpaper zips, PNG stills, and MP4 loops across every
// wallpaper in wallpapers/*/wallpaper.json.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildLivelyZip } from "./lib/lively.js";
import { createZip } from "./lib/zip.js";
import { recordWebWallpaper } from "./record-web.js";

export const REPO_ROOT = path.resolve(import.meta.dir, "..");
const SHARED_WEB_DIR = path.join(REPO_ROOT, "shared", "web");

export function listWallpapers(repoRoot = REPO_ROOT) {
  const dir = path.join(repoRoot, "wallpapers");
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(dir, entry.name, "wallpaper.json");
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    results.push({ ...manifest, dir: path.join(dir, entry.name) });
  }
  results.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return results;
}

function selectWallpapers(all, target) {
  if (!target || target === "all") return all;
  const found = all.find((w) => w.name === target);
  if (!found) {
    throw new Error(
      `Unknown wallpaper "${target}". Available: ${all.map((w) => w.name).join(", ")}`,
    );
  }
  return [found];
}

function selectModes(manifest, modeArg) {
  if (!modeArg || modeArg === "all") return manifest.modes;
  if (!manifest.modes.includes(modeArg)) {
    throw new Error(
      `Unknown mode "${modeArg}" for ${manifest.name}. Available: ${manifest.modes.join(", ")}`,
    );
  }
  return [modeArg];
}

// For "all", leaves out wallpapers that lack the requested mode, unless none has it.
export function selectForMode(all, target, modeArg) {
  const selected = selectWallpapers(all, target);
  const matching = selected.filter(
    (w) => !modeArg || modeArg === "all" || w.modes.includes(modeArg),
  );
  if (matching.length === 0) selectModes(selected[0], modeArg);
  return matching;
}

function parseSize(manifest, sizeArg) {
  if (!sizeArg || sizeArg === "all") return manifest.stills;
  const named = manifest.stills.find((s) => s.name === sizeArg);
  if (named) return [named];
  const match = /^(\d+)x(\d+)$/i.exec(sizeArg);
  if (!match) {
    throw new Error(
      `Unknown size "${sizeArg}". Use ${manifest.stills.map((s) => s.name).join(", ")}, all, or WxH.`,
    );
  }
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (width <= 0 || height <= 0) {
    throw new Error(`Size dimensions must be positive (got "${sizeArg}")`);
  }
  return [{ name: `${width}x${height}`, width, height }];
}

function selectVideoPresets(manifest, opts) {
  if (opts.width !== null || opts.height !== null || opts.fps !== null) {
    const width = opts.width ?? 1920;
    const height = opts.height ?? 1080;
    const fps = opts.fps ?? 30;
    const duration = opts.duration ?? manifest.video.duration;
    return [{ name: `${width}x${height}-${fps}fps`, width, height, fps, duration }];
  }
  if (!opts.preset || opts.preset === "all") {
    return manifest.video.presets.map((p) => ({
      ...p,
      duration: opts.duration ?? manifest.video.duration,
    }));
  }
  const found = manifest.video.presets.find((p) => p.name === opts.preset);
  if (!found) {
    throw new Error(
      `Unknown preset "${opts.preset}" for ${manifest.name}. Available: ${manifest.video.presets.map((p) => p.name).join(", ")}`,
    );
  }
  return [{ ...found, duration: opts.duration ?? manifest.video.duration }];
}

async function renderTarget({
  manifest,
  mode,
  width,
  height,
  fps,
  duration,
  encoder,
  stillOnly,
  workDir,
}) {
  if (manifest.engine === "script") {
    const mod = await import(path.join(manifest.dir, manifest.script));
    return mod.render({
      outDir: workDir,
      mode,
      width,
      height,
      fps,
      duration,
      encoder,
      stillOnly,
    });
  }
  if (manifest.engine === "web") {
    return recordWebWallpaper({
      wallpaperDir: manifest.dir,
      repoRoot: REPO_ROOT,
      outDir: workDir,
      mode,
      width,
      height,
      fps,
      duration,
      encoder,
      stillOnly,
    });
  }
  throw new Error(`Unsupported wallpaper engine "${manifest.engine}" in ${manifest.name}`);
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

function parseFlags(argv) {
  const positionals = [];
  const opts = {
    outDir: "dist",
    mode: null,
    size: null,
    preset: null,
    width: null,
    height: null,
    fps: null,
    duration: null,
    encoder: "libx264",
    zip: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") opts.help = true;
    else if (arg === "-o" || arg === "--out") opts.outDir = takeValue(argv, i++, arg);
    else if (arg === "--mode") opts.mode = takeValue(argv, i++, arg);
    else if (arg === "--size") opts.size = takeValue(argv, i++, arg);
    else if (arg === "--preset") opts.preset = takeValue(argv, i++, arg);
    else if (arg === "--width") opts.width = parsePositiveInt(takeValue(argv, i++, arg), arg);
    else if (arg === "--height") opts.height = parsePositiveInt(takeValue(argv, i++, arg), arg);
    else if (arg === "--fps") opts.fps = parsePositiveNumber(takeValue(argv, i++, arg), arg);
    else if (arg === "--duration")
      opts.duration = parsePositiveNumber(takeValue(argv, i++, arg), arg);
    else if (arg === "--encoder") opts.encoder = takeValue(argv, i++, arg);
    else if (arg === "--zip") opts.zip = true;
    else if (arg.startsWith("-")) throw new Error(`Unknown option: ${arg}`);
    else positionals.push(arg);
  }
  return { positionals, opts };
}

function formatPresetZipLabel(preset) {
  const match = /^([a-z0-9]+?)(30|60)$/i.exec(preset.name);
  if (match) return `${match[1]}-${match[2]}fps`;
  return preset.name;
}

async function withTempDir(prefix, fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    return await fn(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function printUsage() {
  console.log(`Usage: bun tools/wallpapers.js <command> [target] [options]

Commands:
  list                                   List discovered wallpapers and presets
  lively <name|all> [-o dist]            Build Lively Wallpaper .zip bundle(s)
  still  <name|all> [--mode dark|light|all] [--size 1080p|1440p|4k|WxH|all] [--zip] [-o dist]
  video  <name|all> [--mode dark|light|all] [--preset 1080p30|...|all]
                    [--width W --height H --fps F --duration S] [--encoder libx264] [--zip] [-o dist]
  all    <name|all> [-o dist]            Build Lively zip, stills, and videos
  test   [name]                          Run bun test across tools/ and wallpapers/`);
}

export async function runCli(argv) {
  const { positionals, opts } = parseFlags(argv);
  const [command, target] = positionals;
  if (opts.help || !command || command === "help") {
    printUsage();
    return;
  }

  const all = listWallpapers(REPO_ROOT);

  if (command === "list") {
    for (const w of all) {
      const presets = w.video.presets.map((p) => p.name).join(", ");
      console.log(`${w.name} (${w.engine}) — modes: ${w.modes.join(", ")} — video: ${presets}`);
    }
    return;
  }

  if (command === "test") {
    const targets = target
      ? [path.join(REPO_ROOT, "wallpapers", target, "tests")]
      : [
          path.join(REPO_ROOT, "tools", "tests"),
          ...all.map((w) => path.join(w.dir, "tests")).filter((dir) => fs.existsSync(dir)),
        ];
    const res = Bun.spawnSync(["bun", "test", ...targets], {
      cwd: REPO_ROOT,
      stdout: "inherit",
      stderr: "inherit",
    });
    if (res.exitCode !== 0) {
      throw new Error(`Tests failed with exit code ${res.exitCode}`);
    }
    return;
  }

  if (!["lively", "still", "video", "all"].includes(command)) {
    throw new Error(`Unknown command: ${command}`);
  }

  const selected = selectWallpapers(all, target);
  fs.mkdirSync(opts.outDir, { recursive: true });

  if (command === "lively" || command === "all") {
    for (const w of selected) {
      const outPath = path.join(opts.outDir, `${w.name}-lively.zip`);
      buildLivelyZip({ wallpaperDir: w.dir, sharedDir: SHARED_WEB_DIR, outPath });
      console.log(`wrote ${outPath}`);
    }
  }

  if (command === "still" || command === "all") {
    for (const w of selectForMode(all, target, opts.mode)) {
      const modes = selectModes(w, opts.mode);
      const sizes = parseSize(w, opts.size);
      const zipEntries = [];
      for (const size of sizes) {
        for (const mode of modes) {
          await withTempDir(`wp-still-${w.name}-`, async (tmp) => {
            const res = await renderTarget({
              manifest: w,
              mode,
              width: size.width,
              height: size.height,
              fps: 15,
              duration: 2,
              encoder: opts.encoder,
              stillOnly: true,
              workDir: tmp,
            });
            const fileName = `${w.name}-${mode}-${size.name}.png`;
            if (opts.zip) {
              zipEntries.push({ name: fileName, data: fs.readFileSync(res.stillPath) });
            } else {
              const dest = path.join(opts.outDir, fileName);
              fs.copyFileSync(res.stillPath, dest);
              console.log(`wrote ${dest}`);
            }
          });
        }
      }
      if (opts.zip) {
        const zipPath = path.join(opts.outDir, `${w.name}-stills.zip`);
        fs.writeFileSync(zipPath, createZip(zipEntries));
        console.log(`wrote ${zipPath}`);
      }
    }
  }

  if (command === "video" || command === "all") {
    for (const w of selectForMode(all, target, opts.mode)) {
      const modes = selectModes(w, opts.mode);
      const presets = selectVideoPresets(w, opts);
      for (const preset of presets) {
        const zipEntries = [];
        for (const mode of modes) {
          await withTempDir(`wp-video-${w.name}-`, async (tmp) => {
            const res = await renderTarget({
              manifest: w,
              mode,
              width: preset.width,
              height: preset.height,
              fps: preset.fps,
              duration: preset.duration,
              encoder: opts.encoder,
              stillOnly: false,
              workDir: tmp,
            });
            const base = `${w.name}-${mode}-${preset.width}x${preset.height}`;
            const mp4Name = `${base}-${preset.fps}fps.mp4`;
            const pngName = `${base}.png`;
            if (opts.zip) {
              zipEntries.push({ name: mp4Name, data: fs.readFileSync(res.videoPath) });
              zipEntries.push({ name: pngName, data: fs.readFileSync(res.stillPath) });
            } else {
              const mp4Dest = path.join(opts.outDir, mp4Name);
              const pngDest = path.join(opts.outDir, pngName);
              fs.copyFileSync(res.videoPath, mp4Dest);
              fs.copyFileSync(res.stillPath, pngDest);
              console.log(`wrote ${mp4Dest}`);
            }
          });
        }
        if (opts.zip) {
          const label = formatPresetZipLabel(preset);
          const zipPath = path.join(opts.outDir, `${w.name}-video-${label}.zip`);
          fs.writeFileSync(zipPath, createZip(zipEntries));
          console.log(`wrote ${zipPath}`);
        }
      }
    }
  }
}

if (import.meta.main) {
  try {
    await runCli(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
