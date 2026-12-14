import fs from "node:fs";
import path from "node:path";
import { createZip } from "./zip.js";

export function rewriteSharedScripts(html, sharedFiles) {
  let out = html;
  for (const file of sharedFiles) {
    const escaped = RegExp.escape(file);
    const pattern = new RegExp(
      `(<script\\b[^>]*\\bsrc=)(["'])\\.\\.\\/\\.\\.\\/shared\\/web\\/${escaped}\\2`,
      "g",
    );
    out = out.replace(pattern, `$1$2js/${file}$2`);
  }
  return out;
}

export function buildLivelyZip({ wallpaperDir, sharedDir, outPath }) {
  const manifestPath = path.join(wallpaperDir, "wallpaper.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const lively = manifest.lively;
  if (!lively || !Array.isArray(lively.files)) {
    throw new Error(`Missing lively.files in ${manifestPath}`);
  }

  const sharedFiles = Array.isArray(lively.shared) ? lively.shared : [];
  const entries = [];
  const seen = new Set();

  for (const rel of lively.files) {
    const full = path.join(wallpaperDir, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing lively asset: ${full}`);
    }
    let data;
    if (rel === "index.html" && sharedFiles.length > 0) {
      const html = fs.readFileSync(full, "utf8");
      data = new TextEncoder().encode(rewriteSharedScripts(html, sharedFiles));
    } else {
      data = fs.readFileSync(full);
    }
    entries.push({ name: rel, data });
    seen.add(rel);
  }

  for (const shared of sharedFiles) {
    const dest = `js/${shared}`;
    if (seen.has(dest)) {
      throw new Error(`Lively zip collision: ${dest} is in both lively.files and lively.shared`);
    }
    const full = path.join(sharedDir, shared);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing shared web asset: ${full}`);
    }
    entries.push({ name: dest, data: fs.readFileSync(full) });
    seen.add(dest);
  }

  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const bytes = createZip(entries);
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, bytes);
  }
  return { outPath, bytes, entries };
}
