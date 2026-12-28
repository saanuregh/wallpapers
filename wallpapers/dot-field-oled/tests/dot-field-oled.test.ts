import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { buildFrameZip } from "../../../tools/lib/frame.ts";
import { loadProjectJson } from "../../../tools/lib/manifest.ts";
import { render } from "../render.ts";

const ROOT = path.resolve(import.meta.dir, "..");
const SHARED_SCENE = path.resolve(ROOT, "../../shared/scene");

// Decodes an uncompressed-filter RGB24 PNG written by tools/lib/png.ts in pure TypeScript.
function decodeRgbPng(bytes: Uint8Array): { width: number; height: number; rgb: Uint8Array } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  const idatParts: Uint8Array[] = [];
  while (offset < bytes.length) {
    const len = view.getUint32(offset, false);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7],
    );
    const chunkData = bytes.subarray(offset + 8, offset + 8 + len);
    if (type === "IHDR") {
      width = view.getUint32(offset + 8, false);
      height = view.getUint32(offset + 12, false);
    } else if (type === "IDAT") {
      idatParts.push(chunkData);
    }
    offset += 12 + len;
  }
  const total = idatParts.reduce((s, p) => s + p.length, 0);
  const packed = new Uint8Array(total);
  let pos = 0;
  for (const part of idatParts) {
    packed.set(part, pos);
    pos += part.length;
  }
  const raw = inflateSync(packed);
  const rowBytes = width * 3;
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    rgb.set(raw.subarray(y * (rowBytes + 1) + 1, (y + 1) * (rowBytes + 1)), y * rowBytes);
  }
  return { width, height, rgb };
}

describe("wallpapers/dot-field-oled", () => {
  test("native wgpu scene pins true-black ground, cloud thinning, and OLED pixel shift", async () => {
    const project = loadProjectJson(ROOT);
    const editableKeys = Object.entries(project.general?.properties ?? {})
      .filter(([, p]) => p.type !== "text")
      .map(([k]) => k);
    expect(editableKeys).toEqual([
      "schemecolor",
      "dotColorB",
      "dotGrid",
      "cloudSpeed",
      "audioReactive",
    ]);
    expect(project.general?.supportsaudioprocessing).toBe(true);

    const mat = JSON.parse(fs.readFileSync(path.join(ROOT, "materials/dotfield.json"), "utf8")) as {
      passes: Array<{
        usershadervalues: Record<string, string>;
        constantshadervalues: Record<string, unknown>;
        combos?: Record<string, { user?: string } | number>;
      }>;
    };
    const pass = mat.passes[0];
    expect(pass.constantshadervalues).toEqual({
      theme: 2,
      groundcolor: "0 0 0",
      thin: 0.3,
      pixelshift: 1,
    });
    expect(pass.combos).toEqual({ AUDIOREACTIVE: { user: "audioReactive" } });
    const boundKeys = [...Object.keys(pass.usershadervalues), "audioReactive"];
    expect(boundKeys.toSorted()).toEqual(editableKeys.toSorted());
    expect(pass.usershadervalues.groundColor).toBeUndefined();

    const zip = await buildFrameZip({ wallpaperDir: ROOT, sharedSceneDir: SHARED_SCENE });
    expect(zip.entries.map((e) => e.name)).toContain("shaders/dotfield.frag");
  });

  test("dotfield.frag OLED pixel shift moves one pixel at a time and visits every position equally often", () => {
    const frag = fs.readFileSync(path.join(SHARED_SCENE, "dotfield.frag"), "utf8");
    expect(frag).toContain("float sweep(float n, float span)");
    expect(frag).toContain("if (u_PixelShift > 0.5)");
    expect(frag).toContain(
      "shift = vec2(sweep(minute, shiftSpan), sweep(floor(minute / shiftSpan), shiftSpan));",
    );

    const sweep = (n: number, span: number): number => {
      const place = n % (2 * span);
      return place < span ? place : 2 * span - 1 - place;
    };
    const shaderShift = (minute: number, size: number): [number, number] => [
      sweep(minute, size),
      sweep(Math.floor(minute / size), size),
    ];

    const size = 24;
    const cycle = 2 * size * size;
    const visits = new Map<string, number>();
    let [lastX, lastY] = shaderShift(cycle - 1, size);
    for (let minute = cycle; minute < 3 * cycle; minute++) {
      const [x, y] = shaderShift(minute, size);
      expect(Math.abs(x - lastX) + Math.abs(y - lastY)).toBeLessThanOrEqual(1);
      visits.set(`${x},${y}`, (visits.get(`${x},${y}`) ?? 0) + 1);
      [lastX, lastY] = [x, y];
    }
    expect(visits.size).toBe(size * size);
    expect(new Set(visits.values())).toEqual(new Set([4]));
  });

  test("renders a true-black OLED still with broad unlit regions", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "df-oled-"));
    try {
      const res = await render({ outDir: tmp, width: 640, height: 360 });
      const { width, height, rgb } = decodeRgbPng(fs.readFileSync(res.stillPath));
      expect(width).toBe(640);
      expect(height).toBe(360);
      const size = 24;
      let areas = 0;
      let black = 0;
      for (let top = 0; top + size <= height; top += size) {
        for (let left = 0; left + size <= width; left += size) {
          areas++;
          let lit = false;
          for (let y = top; y < top + size; y++) {
            const row = rgb.subarray((y * width + left) * 3, (y * width + left + size) * 3);
            if (row.some((value) => value > 0)) lit = true;
          }
          if (!lit) black++;
        }
      }
      expect(black / areas).toBeGreaterThan(0.3);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
