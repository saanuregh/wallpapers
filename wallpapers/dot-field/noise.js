// Pure 3D periodic gradient Perlin noise, Bayer 8x8 dithering, and grain matching
// shared/web/field.js's GLSL shader math.

export const STRETCH = 2.2;
export const CLOUD_OCTAVES = [
  { scale: 2.2, ox: 0, oy: 0, oz: 0, weight: 4.6 },
  { scale: 4.4, ox: 7, oy: 7, oz: 31, weight: 4.6 * 0.66 },
  { scale: 8.8, ox: 13, oy: 13, oz: 57, weight: 4.6 * 0.44 },
  { scale: 18.0, ox: 3, oy: 3, oz: 90, weight: 0.45 * 3.0 },
  { scale: 36.0, ox: 5, oy: 5, oz: 120, weight: 0.45 * 3.0 * 0.66 },
];
export const TINT_OCTAVE = { scale: 1.5, ox: 40, oy: 40, oz: 200, weight: 1.0 };

export function fract(x) {
  return x - Math.floor(x);
}

export function mod(x, m) {
  return ((x % m) + m) % m;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function fade5(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function bayer2(x, y) {
  x = Math.floor(x);
  y = Math.floor(y);
  return fract(x / 2 + y * y * 0.75);
}

function bayer4(x, y) {
  return bayer2(0.5 * x, 0.5 * y) * 0.25 + bayer2(x, y);
}

export function bayer8(x, y) {
  return bayer4(0.5 * x, 0.5 * y) * 0.25 + bayer2(x, y);
}

export function grain(cx, cy) {
  let px = fract(cx * 0.1031);
  let py = fract(cy * 0.1031);
  let pz = fract(cx * 0.1031);
  const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px += d;
  py += d;
  pz += d;
  return fract((px + py) * pz) - 0.5;
}

export function grad3(ix, iy, iz, period) {
  const z = mod(iz, period);
  let px = fract(ix * 0.1031);
  let py = fract(iy * 0.103);
  let pz = fract(z * 0.0973);
  const d = px * (py + 33.33) + py * (px + 33.33) + pz * (pz + 33.33);
  px += d;
  py += d;
  pz += d;
  return [
    fract((px + py) * pz) * 2 - 1,
    fract((px + px) * py) * 2 - 1,
    fract((py + px) * px) * 2 - 1,
  ];
}

function directNoise(x, y, z, period) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fade5(fx);
  const uy = fade5(fy);
  const uz = fade5(fz);
  const dot = (dx, dy, dz) => {
    const [gx, gy, gz] = grad3(ix + dx, iy + dy, iz + dz, period);
    return gx * (fx - dx) + gy * (fy - dy) + gz * (fz - dz);
  };
  const x00 = lerp(dot(0, 0, 0), dot(1, 0, 0), ux);
  const x10 = lerp(dot(0, 1, 0), dot(1, 1, 0), ux);
  const x01 = lerp(dot(0, 0, 1), dot(1, 0, 1), ux);
  const x11 = lerp(dot(0, 1, 1), dot(1, 1, 1), ux);
  return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz);
}

export function directCloudAndTint(cx, cy, rows, time, period) {
  const px = cx / rows / STRETCH;
  const py = cy / rows;
  let cRaw = 0;
  for (const o of CLOUD_OCTAVES) {
    cRaw += o.weight * directNoise(px * o.scale + o.ox, py * o.scale + o.oy, time + o.oz, period);
  }
  const clouds = Math.pow(clamp(0.5 + 0.36 * cRaw, 0, 1), 1.5);
  const tRaw = directNoise(
    px * TINT_OCTAVE.scale + TINT_OCTAVE.ox,
    py * TINT_OCTAVE.scale + TINT_OCTAVE.oy,
    time + TINT_OCTAVE.oz,
    period,
  );
  const tint = clamp(0.5 + 2.4 * tRaw, 0, 1);
  return { clouds, tint };
}
