// Builds deterministic frame-rust wallpaper archives (.zip) for both native wgpu scenes
// (`type: "scene"`) and Bun-bundled TypeScript web wallpapers (`type: "web"`).
import fs from "node:fs";
import path from "node:path";
import { loadWallpaperManifest, validateProjectJson } from "./manifest.ts";
import { createZip } from "./zip.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface BuildFrameZipOptions {
  wallpaperDir: string;
  sharedSceneDir: string;
  outPath?: string;
}

export interface BuildFrameZipResult {
  outPath?: string;
  bytes: Uint8Array;
  entries: Array<{ name: string; data: Uint8Array }>;
}

export async function bundleWebEntry(entryPath: string): Promise<string> {
  if (!fs.existsSync(entryPath)) {
    throw new Error(`Missing web entry script: ${entryPath}`);
  }
  const result = await Bun.build({
    entrypoints: [entryPath],
    target: "browser",
    format: "iife",
    minify: false,
    sourcemap: "none",
  });
  if (!result.success || result.outputs.length === 0) {
    const details = result.logs.map((l) => l.message).join("; ");
    throw new Error(`Failed to bundle ${entryPath}: ${details || "no output produced"}`);
  }
  return result.outputs[0].text();
}

function validateSceneGraph(entryMap: ReadonlyMap<string, Uint8Array>, sceneFile: string): void {
  const rawScene = entryMap.get(sceneFile);
  if (!rawScene) throw new Error(`Missing scene file "${sceneFile}" in scene bundle`);
  const scene = JSON.parse(decoder.decode(rawScene)) as {
    objects?: Array<{ name?: string; image?: string }>;
  };
  if (!Array.isArray(scene.objects) || scene.objects.length === 0) {
    throw new Error(`Scene "${sceneFile}" must declare at least one object`);
  }
  for (const obj of scene.objects) {
    if (!obj.image) continue;
    const rawModel = entryMap.get(obj.image);
    if (!rawModel) {
      throw new Error(`Scene object "${obj.name ?? ""}" references missing model "${obj.image}"`);
    }
    const model = JSON.parse(decoder.decode(rawModel)) as { material?: string };
    if (!model.material) continue;
    const rawMat = entryMap.get(model.material);
    if (!rawMat) {
      throw new Error(`Model "${obj.image}" references missing material "${model.material}"`);
    }
    const mat = JSON.parse(decoder.decode(rawMat)) as {
      passes?: Array<{ shader?: string }>;
    };
    for (const pass of mat.passes ?? []) {
      if (!pass.shader) continue;
      for (const ext of ["vert", "frag"]) {
        const shaderPath = `shaders/${pass.shader}.${ext}`;
        if (!entryMap.has(shaderPath)) {
          throw new Error(`Material "${model.material}" references missing shader "${shaderPath}"`);
        }
      }
    }
  }
}

function resolveWithin(root: string, rel: string, label: string): string {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, rel);
  if (!resolved.startsWith(resolvedRoot + path.sep)) {
    throw new Error(`Unsafe ${label} path outside root: "${rel}"`);
  }
  return resolved;
}

export async function buildFrameZip({
  wallpaperDir,
  sharedSceneDir,
  outPath,
}: BuildFrameZipOptions): Promise<BuildFrameZipResult> {
  const manifest = loadWallpaperManifest(wallpaperDir);
  const { frame } = manifest;
  const entries: Array<{ name: string; data: Uint8Array }> = [];
  const entryMap = new Map<string, Uint8Array>();

  const addEntry = (name: string, data: Uint8Array): void => {
    entries.push({ name, data });
    entryMap.set(name, data);
  };

  for (const rel of frame.files) {
    const full = resolveWithin(wallpaperDir, rel, "frame.files");
    if (!fs.existsSync(full)) {
      throw new Error(`Missing frame asset: ${full}`);
    }
    addEntry(rel, fs.readFileSync(full));
  }

  if (frame.type === "scene") {
    for (const shared of frame.shared ?? []) {
      const dest = `shaders/${shared}`;
      if (entryMap.has(dest)) {
        throw new Error(`Frame zip collision: ${dest} is in both frame.files and frame.shared`);
      }
      const full = resolveWithin(sharedSceneDir, shared, "frame.shared");
      if (!fs.existsSync(full)) {
        throw new Error(`Missing shared scene asset: ${full}`);
      }
      addEntry(dest, fs.readFileSync(full));
    }
  } else {
    if (entryMap.has("app.js")) {
      throw new Error("Frame zip collision: app.js is generated from frame.entry");
    }
    const entryFull = resolveWithin(wallpaperDir, frame.entry, "frame.entry");
    const bundled = await bundleWebEntry(entryFull);
    addEntry("app.js", encoder.encode(bundled));
  }

  const rawProject = entryMap.get("project.json");
  if (!rawProject) {
    throw new Error(`Missing project.json in ${wallpaperDir} frame.files`);
  }
  const project = validateProjectJson(JSON.parse(decoder.decode(rawProject)), frame.type, entryMap);
  if (frame.type === "scene") {
    validateSceneGraph(entryMap, project.file);
  } else {
    const htmlBytes = entryMap.get(project.file);
    const html = htmlBytes ? decoder.decode(htmlBytes) : "";
    if (!html.includes('src="app.js"')) {
      throw new Error(`Web entry "${project.file}" must load <script src="app.js"></script>`);
    }
  }

  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const bytes = createZip(entries);
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, bytes);
  }
  return { outPath, bytes, entries };
}
