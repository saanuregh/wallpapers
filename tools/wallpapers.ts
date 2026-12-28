#!/usr/bin/env bun
// Unified Bun CLI for building frame-rust wallpaper archives (native wgpu scenes and bundled
// TypeScript web packages) and static PNG stills across wallpapers/*/wallpaper.json.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { takeValue } from "./lib/args.ts";
import { buildFrameZip } from "./lib/frame.ts";
import { type StillSize, type WallpaperManifest, loadWallpaperManifest } from "./lib/manifest.ts";
import { type ZipEntry, createZip } from "./lib/zip.ts";
import { captureWebStill } from "./record-web.ts";

export const REPO_ROOT = path.resolve(import.meta.dir, "..");
const SHARED_SCENE_DIR = path.join(REPO_ROOT, "shared", "scene");

export interface DiscoveredWallpaper extends WallpaperManifest {
  dir: string;
}

export function listWallpapers(repoRoot = REPO_ROOT): DiscoveredWallpaper[] {
  const dir = path.join(repoRoot, "wallpapers");
  if (!fs.existsSync(dir)) return [];
  const results: DiscoveredWallpaper[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const wallpaperDir = path.join(dir, entry.name);
    if (!fs.existsSync(path.join(wallpaperDir, "wallpaper.json"))) continue;
    results.push({ ...loadWallpaperManifest(wallpaperDir), dir: wallpaperDir });
  }
  results.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return results;
}

function selectWallpapers(
  all: readonly DiscoveredWallpaper[],
  target?: string,
): DiscoveredWallpaper[] {
  if (!target || target === "all") return [...all];
  const found = all.find((w) => w.name === target);
  if (!found) {
    throw new Error(
      `Unknown wallpaper "${target}". Available: ${all.map((w) => w.name).join(", ")}`,
    );
  }
  return [found];
}

function selectModes(manifest: WallpaperManifest, modeArg: string | null): string[] {
  if (!modeArg || modeArg === "all") return manifest.modes;
  if (!manifest.modes.includes(modeArg)) {
    throw new Error(
      `Unknown mode "${modeArg}" for ${manifest.name}. Available: ${manifest.modes.join(", ")}`,
    );
  }
  return [modeArg];
}

// For "all", leaves out wallpapers that lack the requested mode, unless none has it.
export function selectForMode(
  all: readonly DiscoveredWallpaper[],
  target: string | undefined,
  modeArg: string | null,
): DiscoveredWallpaper[] {
  const selected = selectWallpapers(all, target);
  if (selected.length === 0) {
    throw new Error("No wallpapers found");
  }
  const matching = selected.filter(
    (w) => !modeArg || modeArg === "all" || w.modes.includes(modeArg),
  );
  if (matching.length === 0) {
    if (selected.length === 1) selectModes(selected[0], modeArg);
    const available = [...new Set(selected.flatMap((w) => w.modes))].sort().join(", ");
    throw new Error(`Unknown mode "${modeArg}". Available: ${available}`);
  }
  return matching;
}

function parseSize(manifest: WallpaperManifest, sizeArg: string | null): StillSize[] {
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

interface StillRenderResult {
  stillPath: string;
}

async function renderStill({
  manifest,
  mode,
  width,
  height,
  workDir,
}: {
  manifest: DiscoveredWallpaper;
  mode: string;
  width: number;
  height: number;
  workDir: string;
}): Promise<StillRenderResult> {
  if (manifest.still.engine === "script") {
    const mod = (await import(path.join(manifest.dir, manifest.still.script))) as {
      render(opts: {
        outDir: string;
        mode: string;
        width: number;
        height: number;
      }): Promise<StillRenderResult>;
    };
    return mod.render({ outDir: workDir, mode, width, height });
  }
  return captureWebStill({
    wallpaperDir: manifest.dir,
    outDir: workDir,
    mode,
    width,
    height,
  });
}

interface CliOptions {
  outDir: string;
  mode: string | null;
  size: string | null;
  zip: boolean;
  help: boolean;
}

function parseFlags(argv: readonly string[]): { positionals: string[]; opts: CliOptions } {
  const positionals: string[] = [];
  const opts: CliOptions = {
    outDir: "dist",
    mode: null,
    size: null,
    zip: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") opts.help = true;
    else if (arg === "-o" || arg === "--out") opts.outDir = takeValue(argv, i++, arg);
    else if (arg === "--mode") opts.mode = takeValue(argv, i++, arg);
    else if (arg === "--size") opts.size = takeValue(argv, i++, arg);
    else if (arg === "--zip") opts.zip = true;
    else if (arg.startsWith("-")) throw new Error(`Unknown option: ${arg}`);
    else positionals.push(arg);
  }
  return { positionals, opts };
}

async function withTempDir<T>(prefix: string, fn: (dir: string) => Promise<T>): Promise<T> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    return await fn(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function printUsage(): void {
  console.log(`Usage: bun tools/wallpapers.ts <command> [target] [options]

Commands:
  list                                   List wallpapers, frame-rust types, and modes
  frame  <name|all> [-o dist]            Build frame-rust .zip bundle(s)
  still  <name|all> [--mode <mode|all>] [--size 1080p|1440p|4k|WxH|all] [--zip] [-o dist]
  all    <name|all> [-o dist]            Build frame-rust zips and PNG stills
  test   [name]                          Run bun test across tools/ and wallpapers/`);
}

export async function runCli(argv: readonly string[]): Promise<void> {
  const { positionals, opts } = parseFlags(argv);
  const [command, target] = positionals;
  if (opts.help || !command || command === "help") {
    printUsage();
    return;
  }

  const all = listWallpapers(REPO_ROOT);

  if (command === "list") {
    for (const w of all) {
      const sizes = w.stills.map((s) => s.name).join(", ");
      console.log(
        `${w.name} (frame: ${w.frame.type}, still: ${w.still.engine}) — modes: ${w.modes.join(", ")} — stills: ${sizes}`,
      );
    }
    return;
  }

  if (command === "test") {
    const targets =
      target && target !== "all"
        ? selectWallpapers(all, target).map((w) => path.join(w.dir, "tests"))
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

  if (!["frame", "still", "all"].includes(command)) {
    throw new Error(`Unknown command: ${command}`);
  }

  const selected = selectWallpapers(all, target);
  fs.mkdirSync(opts.outDir, { recursive: true });

  if (command === "frame" || command === "all") {
    for (const w of selected) {
      const outPath = path.join(opts.outDir, `${w.name}-frame.zip`);
      await buildFrameZip({
        wallpaperDir: w.dir,
        sharedSceneDir: SHARED_SCENE_DIR,
        outPath,
      });
      console.log(`wrote ${outPath}`);
    }
  }

  if (command === "still" || command === "all") {
    for (const w of selectForMode(all, target, opts.mode)) {
      const modes = selectModes(w, opts.mode);
      const sizes = parseSize(w, opts.size);
      const zipEntries: ZipEntry[] = [];
      for (const size of sizes) {
        for (const mode of modes) {
          await withTempDir(`wp-still-${w.name}-`, async (tmp) => {
            const res = await renderStill({
              manifest: w,
              mode,
              width: size.width,
              height: size.height,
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
}

if (import.meta.main) {
  try {
    await runCli(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
