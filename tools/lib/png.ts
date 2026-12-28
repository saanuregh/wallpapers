import { deflateSync } from "node:zlib";

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  const crc = Bun.hash.crc32(chunk.subarray(4, 8 + data.length)) >>> 0;
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

export interface EncodePngOptions {
  width: number;
  height: number;
  channels?: 3 | 4;
  data: Uint8Array;
}

export function encodePng({ width, height, channels = 3, data }: EncodePngOptions): Uint8Array {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new Error(`Invalid PNG dimensions: ${width}x${height}`);
  }
  if (channels !== 3 && channels !== 4) {
    throw new Error(`Unsupported PNG channel count: ${String(channels)} (expected 3 or 4)`);
  }
  const expected = width * height * channels;
  if (!(data instanceof Uint8Array) || data.byteLength !== expected) {
    throw new Error(
      `PNG pixel buffer size mismatch: got ${data?.byteLength}, expected ${expected}`,
    );
  }

  const rowBytes = width * channels;
  const raw = new Uint8Array(height * (rowBytes + 1));
  for (let y = 0; y < height; y++) {
    const dst = y * (rowBytes + 1);
    raw[dst] = 0; // Filter type 0 (None)
    raw.set(data.subarray(y * rowBytes, (y + 1) * rowBytes), dst + 1);
  }

  // PNG IDAT requires a zlib-wrapped deflate stream (RFC 1950), not raw deflate.
  const compressed = deflateSync(raw);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = channels === 4 ? 6 : 2; // RGBA or RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // non-interlaced

  const chunks = [
    PNG_SIGNATURE,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", new Uint8Array(0)),
  ];

  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}
