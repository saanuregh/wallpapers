const encoder = new TextEncoder();

const UTF8_FLAG = 0x0800;
const DOS_TIME = 0x0000;
const DOS_DATE = 0x0021; // 1980-01-01 00:00:00
const VERSION_NEEDED = 20;
const VERSION_MADE_BY = (3 << 8) | 20; // UNIX + ZIP 2.0
const UNIX_FILE_ATTR = (0o100644 << 16) >>> 0;
const MAX_UINT32 = 0xffffffff;
const MAX_UINT16 = 0xffff;

export type ZipInputData = Uint8Array | ArrayBuffer | ArrayBufferView | string;

export interface ZipEntry {
  name: string;
  data: ZipInputData;
}

function normalizeEntryName(name: string): string {
  if (typeof name !== "string" || name.length === 0) {
    throw new Error("ZIP entry name must be a non-empty string");
  }
  const normalized = name.replace(/\\/g, "/");
  if (normalized.startsWith("/") || normalized.endsWith("/")) {
    throw new Error(`Unsafe ZIP entry path: ${name}`);
  }
  const parts = normalized.split("/");
  for (const part of parts) {
    if (part === "" || part === "." || part === "..") {
      throw new Error(`Unsafe ZIP entry path: ${name}`);
    }
  }
  return normalized;
}

function toBytes(data: ZipInputData): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (typeof data === "string") return encoder.encode(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  throw new TypeError("ZIP entry data must be a Uint8Array, ArrayBuffer, or string");
}

interface PreparedEntry {
  nameBytes: Uint8Array;
  rawSize: number;
  payload: Uint8Array;
  method: number;
  crc: number;
  offset: number;
}

export function createZip(entries: readonly ZipEntry[] | Record<string, ZipInputData>): Uint8Array {
  const list = Array.isArray(entries)
    ? entries.map((e) => ({ name: normalizeEntryName(e.name), raw: toBytes(e.data) }))
    : Object.entries(entries).map(([name, data]) => ({
        name: normalizeEntryName(name),
        raw: toBytes(data),
      }));

  if (list.length > MAX_UINT16) {
    throw new Error(`ZIP32 entry count limit exceeded (${list.length} > ${MAX_UINT16})`);
  }

  list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const seen = new Set<string>();
  const prepared: PreparedEntry[] = [];
  let localTotal = 0;
  let centralTotal = 0;

  for (const item of list) {
    if (seen.has(item.name)) {
      throw new Error(`Duplicate ZIP entry: ${item.name}`);
    }
    seen.add(item.name);

    const nameBytes = encoder.encode(item.name);
    if (nameBytes.length > MAX_UINT16) {
      throw new Error(`ZIP entry name too long: ${item.name}`);
    }
    if (item.raw.length > MAX_UINT32) {
      throw new Error(`ZIP32 entry size limit exceeded: ${item.name}`);
    }

    const crc = Bun.hash.crc32(item.raw) >>> 0;
    const deflated = item.raw.length > 0 ? Bun.deflateSync(item.raw) : item.raw;
    const useDeflate = deflated.length < item.raw.length;
    const payload = useDeflate ? deflated : item.raw;
    const method = useDeflate ? 8 : 0;

    const offset = localTotal;
    if (offset > MAX_UINT32) {
      throw new Error("ZIP32 offset limit exceeded");
    }

    prepared.push({
      nameBytes,
      rawSize: item.raw.length,
      payload,
      method,
      crc,
      offset,
    });

    localTotal += 30 + nameBytes.length + payload.length;
    centralTotal += 46 + nameBytes.length;
  }

  if (localTotal > MAX_UINT32 || centralTotal > MAX_UINT32) {
    throw new Error("ZIP32 archive size limit exceeded");
  }

  const totalSize = localTotal + centralTotal + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  let pos = 0;

  for (const entry of prepared) {
    view.setUint32(pos, 0x04034b50, true); // Local file header signature
    view.setUint16(pos + 4, VERSION_NEEDED, true);
    view.setUint16(pos + 6, UTF8_FLAG, true);
    view.setUint16(pos + 8, entry.method, true);
    view.setUint16(pos + 10, DOS_TIME, true);
    view.setUint16(pos + 12, DOS_DATE, true);
    view.setUint32(pos + 14, entry.crc, true);
    view.setUint32(pos + 18, entry.payload.length, true);
    view.setUint32(pos + 22, entry.rawSize, true);
    view.setUint16(pos + 26, entry.nameBytes.length, true);
    view.setUint16(pos + 28, 0, true);
    pos += 30;
    out.set(entry.nameBytes, pos);
    pos += entry.nameBytes.length;
    out.set(entry.payload, pos);
    pos += entry.payload.length;
  }

  const centralOffset = pos;
  for (const entry of prepared) {
    view.setUint32(pos, 0x02014b50, true); // Central directory signature
    view.setUint16(pos + 4, VERSION_MADE_BY, true);
    view.setUint16(pos + 6, VERSION_NEEDED, true);
    view.setUint16(pos + 8, UTF8_FLAG, true);
    view.setUint16(pos + 10, entry.method, true);
    view.setUint16(pos + 12, DOS_TIME, true);
    view.setUint16(pos + 14, DOS_DATE, true);
    view.setUint32(pos + 16, entry.crc, true);
    view.setUint32(pos + 20, entry.payload.length, true);
    view.setUint32(pos + 24, entry.rawSize, true);
    view.setUint16(pos + 28, entry.nameBytes.length, true);
    view.setUint16(pos + 30, 0, true);
    view.setUint16(pos + 32, 0, true);
    view.setUint16(pos + 34, 0, true);
    view.setUint16(pos + 36, 0, true);
    view.setUint32(pos + 38, UNIX_FILE_ATTR, true);
    view.setUint32(pos + 42, entry.offset, true);
    pos += 46;
    out.set(entry.nameBytes, pos);
    pos += entry.nameBytes.length;
  }

  // End of central directory record
  view.setUint32(pos, 0x06054b50, true);
  view.setUint16(pos + 4, 0, true);
  view.setUint16(pos + 6, 0, true);
  view.setUint16(pos + 8, prepared.length, true);
  view.setUint16(pos + 10, prepared.length, true);
  view.setUint32(pos + 12, centralTotal, true);
  view.setUint32(pos + 16, centralOffset, true);
  view.setUint16(pos + 20, 0, true);

  return out;
}
