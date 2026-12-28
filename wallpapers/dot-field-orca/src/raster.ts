// Draws curved surfaces into a small picture with one pixel per dot. It works at a few fine points per
// dot, so that edges stay smooth, and keeps a depth for each, so that whatever is higher hides what is
// lower.
import type { RgbChannels } from "../../../shared/web/types.ts";
import type { PaintFn, Rasterizer, Rgba4, SurfaceMesh } from "./types.ts";

// How many fine points the height of the world should get, within 2 to 4 for each dot.
const FINE = 320;

// A grid of rows x cols corners. Each has its `place` in the world, its x and y on the picture in fine
// points and its height z, the way it faces in the world, and u and v for `paint` to read.
export function surface(rows: number, cols: number): SurfaceMesh {
  const size = rows * cols;
  const corners: number[] = [];
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++) {
      const a = row * cols + col;
      corners.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
    }
  }
  const list = (): Float32Array => new Float32Array(size);
  return {
    rows,
    cols,
    corners: Uint16Array.from(corners),
    place: new Float64Array(3 * size),
    x: list(),
    y: list(),
    z: list(),
    nx: list(),
    ny: list(),
    nz: list(),
    u: list(),
    v: list(),
  };
}

export function create(): Rasterizer {
  let cols = 0;
  let rows = 0;
  let fine = 1;
  let depth = new Float32Array(0);
  let red = new Float32Array(0);
  let green = new Float32Array(0);
  let blue = new Float32Array(0);
  let alpha = new Float32Array(0);
  let owner = new Uint8Array(0);
  // The part drawn on since the last clear, in dots.
  let left = 0;
  let top = 0;
  let right = -1;
  let bottom = -1;

  function untouched(): void {
    left = cols;
    top = rows;
    right = -1;
    bottom = -1;
  }

  function resize(newCols: number, newRows: number, unit: number): void {
    cols = newCols;
    rows = newRows;
    fine = Math.min(4, Math.max(2, Math.ceil(FINE / unit)));
    const size = cols * rows * fine * fine;
    depth = new Float32Array(size).fill(-Infinity);
    red = new Float32Array(size);
    green = new Float32Array(size);
    blue = new Float32Array(size);
    alpha = new Float32Array(size);
    owner = new Uint8Array(size);
    untouched();
  }

  function clear(): void {
    for (let y = top * fine; y < (bottom + 1) * fine; y++) {
      const start = y * cols * fine;
      depth.fill(-Infinity, start + left * fine, start + (right + 1) * fine);
    }
    untouched();
  }

  // Fills a surface. `paint` gets the depth, normal, u and v at a point and an array to put its red,
  // green, blue and alpha in; `who` tells the drawn things apart, from 1.
  const ink: Rgba4 = [0, 0, 0, 0];
  function fill(mesh: SurfaceMesh, who: number, paint: PaintFn): void {
    const { x, y, z, nx, ny, nz, u, v, corners } = mesh;
    const wide = cols * fine;
    const tall = rows * fine;
    for (let i = 0; i < corners.length; i += 3) {
      const a = corners[i];
      const b = corners[i + 1];
      const c = corners[i + 2];
      // Surfaces are closed, so whatever faces down is hidden by the side facing up.
      if (nz[a] < 0 && nz[b] < 0 && nz[c] < 0) continue;
      const area = (x[b] - x[a]) * (y[c] - y[a]) - (x[c] - x[a]) * (y[b] - y[a]);
      if (Math.abs(area) < 1e-9) continue;
      const fromX = Math.max(0, Math.ceil(Math.min(x[a], x[b], x[c]) - 0.5));
      const toX = Math.min(wide - 1, Math.floor(Math.max(x[a], x[b], x[c]) - 0.5));
      const fromY = Math.max(0, Math.ceil(Math.min(y[a], y[b], y[c]) - 0.5));
      const toY = Math.min(tall - 1, Math.floor(Math.max(y[a], y[b], y[c]) - 0.5));
      if (fromX > toX || fromY > toY) continue;
      left = Math.min(left, Math.floor(fromX / fine));
      right = Math.max(right, Math.floor(toX / fine));
      top = Math.min(top, Math.floor(fromY / fine));
      bottom = Math.max(bottom, Math.floor(toY / fine));
      const stepQ = (y[c] - y[a]) / area;
      const stepR = (y[a] - y[b]) / area;
      for (let py = fromY; py <= toY; py++) {
        const dx = fromX + 0.5 - x[a];
        const dy = py + 0.5 - y[a];
        let q = (dx * (y[c] - y[a]) - (x[c] - x[a]) * dy) / area;
        let r = ((x[b] - x[a]) * dy - dx * (y[b] - y[a])) / area;
        let at = py * wide + fromX;
        for (let px = fromX; px <= toX; px++, at++, q += stepQ, r += stepR) {
          const p = 1 - q - r;
          if (p < -1e-9 || q < -1e-9 || r < -1e-9) continue;
          const deep = p * z[a] + q * z[b] + r * z[c];
          if (deep <= depth[at]) continue;
          depth[at] = deep;
          owner[at] = who;
          paint(
            ink,
            deep,
            p * nx[a] + q * nx[b] + r * nx[c],
            p * ny[a] + q * ny[b] + r * ny[c],
            p * nz[a] + q * nz[b] + r * nz[c],
            p * u[a] + q * u[b] + r * u[c],
            p * v[a] + q * v[b] + r * v[c],
          );
          red[at] = ink[0];
          green[at] = ink[1];
          blue[at] = ink[2];
          alpha[at] = ink[3];
        }
      }
    }
  }

  // Puts the picture on a canvas with one pixel per dot. With an `outline` colour, a dot beside
  // something higher takes that colour, which keeps the shapes clear of the water and of each other.
  function show(ctx: CanvasRenderingContext2D, outline: RgbChannels | null): void {
    if (right < 0) return;
    const x0 = Math.max(0, left - 1);
    const y0 = Math.max(0, top - 1);
    const wide = Math.min(cols, right + 2) - x0;
    const tall = Math.min(rows, bottom + 2) - y0;
    const picture = ctx.createImageData(wide, tall);
    const { data } = picture;
    const tops = new Float32Array(wide * tall).fill(-Infinity);
    const whose = new Uint8Array(wide * tall);
    const parts = fine ** 2;
    for (let y = 0; y < tall; y++) {
      for (let x = 0; x < wide; x++) {
        const spot = y * wide + x;
        let covered = 0;
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        for (let j = 0; j < fine; j++) {
          const start = ((y0 + y) * fine + j) * cols * fine + (x0 + x) * fine;
          for (let at = start; at < start + fine; at++) {
            if (depth[at] === -Infinity) continue;
            covered++;
            r += red[at] * alpha[at];
            g += green[at] * alpha[at];
            b += blue[at] * alpha[at];
            a += alpha[at];
            if (depth[at] > tops[spot]) {
              tops[spot] = depth[at];
              whose[spot] = owner[at];
            }
          }
        }
        if (covered === 0) continue;
        data[4 * spot] = (255 * r) / a;
        data[4 * spot + 1] = (255 * g) / a;
        data[4 * spot + 2] = (255 * b) / a;
        data[4 * spot + 3] = (255 * a) / parts;
        // A dot only just touched counts as beside the shape, not as part of it.
        if (covered < 0.3 * parts) whose[spot] = 0;
      }
    }
    if (outline) {
      // Whether the dot at `other` is part of something higher than what is at `spot`.
      const over = (other: number, spot: number): boolean =>
        whose[other] > 0 &&
        whose[other] !== whose[spot] &&
        (whose[spot] === 0 || tops[other] > tops[spot]);
      for (let y = 0; y < tall; y++) {
        for (let x = 0; x < wide; x++) {
          const spot = y * wide + x;
          if (
            (x > 0 && over(spot - 1, spot)) ||
            (x < wide - 1 && over(spot + 1, spot)) ||
            (y > 0 && over(spot - wide, spot)) ||
            (y < tall - 1 && over(spot + wide, spot))
          ) {
            for (let k = 0; k < 3; k++) data[4 * spot + k] = 255 * outline[k];
            data[4 * spot + 3] = 235;
          }
        }
      }
    }
    ctx.putImageData(picture, x0, y0);
  }

  return { resize, clear, fill, show, scale: () => fine };
}
