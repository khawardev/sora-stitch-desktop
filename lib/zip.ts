// Minimal ZIP writer using the "stored" method: PDFs, PNGs and videos are already compressed, so storing them
// keeps the archive small without a compression dependency.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export type ZipEntry = { name: string; data: Uint8Array };
// Names may include folders ("listing/video/a.mp4"); each folder also gets its own entry so every unzip tool shows it.
function withFolders<T extends { name: string }>(files: T[], empty: (name: string) => T) {
  const folders = new Set<string>();
  for (const file of files) {
    const parts = file.name.split("/").slice(0, -1);
    parts.forEach((_, i) => folders.add(parts.slice(0, i + 1).join("/") + "/"));
  }
  return [...Array.from(folders, empty), ...files];
}
// Stamp every entry with the download time (MS-DOS format, local time), so unzipped files don't show 1980.
function dosNow() {
  const now = new Date();
  return { time: (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date: ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate() };
}
const encoder = new TextEncoder();
function headers(entryName: string, data: Uint8Array, offset: number, { time, date }: { time: number; date: number }) {
  const name = encoder.encode(entryName), crc = crc32(data), size = data.length;
  const local = new Uint8Array(30 + name.length), view = new DataView(local.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0x0800, true); // UTF-8 file names
  view.setUint16(10, time, true);
  view.setUint16(12, date, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, name.length, true);
  local.set(name, 30);
  const central = new Uint8Array(46 + name.length), h = new DataView(central.buffer);
  h.setUint32(0, 0x02014b50, true);
  h.setUint16(4, 20, true);
  h.setUint16(6, 20, true);
  h.setUint16(8, 0x0800, true);
  h.setUint16(12, time, true);
  h.setUint16(14, date, true);
  h.setUint32(16, crc, true);
  h.setUint32(20, size, true);
  h.setUint32(24, size, true);
  h.setUint16(28, name.length, true);
  if (entryName.endsWith("/")) h.setUint32(38, 0x10, true); // MS-DOS directory attribute
  h.setUint32(42, offset, true);
  central.set(name, 46);
  return { local, central };
}
function endRecord(count: number, centralSize: number, offset: number) {
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, count, true);
  e.setUint16(10, count, true);
  e.setUint32(12, centralSize, true);
  e.setUint32(16, offset, true);
  return end;
}

export function zipFiles(files: ZipEntry[]): Blob {
  const entries = withFolders(files, name => ({ name, data: new Uint8Array(0) })), stamp = dosNow();
  const parts: Uint8Array<ArrayBuffer>[] = [], central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const entry of entries) {
    const h = headers(entry.name, entry.data, offset, stamp);
    parts.push(h.local, new Uint8Array(entry.data));
    central.push(h.central);
    offset += h.local.length + entry.data.length;
  }
  return new Blob([...parts, ...central, endRecord(entries.length, central.reduce((sum, part) => sum + part.length, 0), offset)], { type: "application/zip" });
}

// Same archive as zipFiles, produced chunk by chunk with only one file in memory at a time (large server-side bundles).
export async function* zipChunks(files: { name: string; read: () => Promise<Uint8Array> | Uint8Array }[]) {
  const entries = withFolders(files, name => ({ name, read: () => new Uint8Array(0) })), stamp = dosNow(), central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const data = await entry.read(), h = headers(entry.name, data, offset, stamp);
    yield h.local; yield data;
    central.push(h.central);
    offset += h.local.length + data.length;
  }
  yield* central;
  yield endRecord(entries.length, central.reduce((sum, part) => sum + part.length, 0), offset);
}

// Reads a zip (stored or deflated entries) through its central directory, whose sizes are reliable even when local
// headers defer them; folders and macOS "__MACOSX" junk are skipped. For zips a user generated elsewhere and hands back.
export async function unzipFiles(zip: Uint8Array): Promise<ZipEntry[]> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength), decoder = new TextDecoder(), files: ZipEntry[] = [];
  let end = zip.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("Not a zip file.");
  for (let i = 0, at = v.getUint32(end + 16, true); i < v.getUint16(end + 10, true); i++) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error("This zip file is damaged.");
    const method = v.getUint16(at + 10, true), compressed = v.getUint32(at + 20, true), nameLength = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = decoder.decode(zip.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (name.endsWith("/") || name.startsWith("__MACOSX/")) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), data = zip.subarray(start, start + compressed);
    if (method !== 0 && method !== 8) throw new Error(`Unsupported zip compression in ${name}.`);
    files.push({ name, data: method === 0 ? data : new Uint8Array(await new Response(new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer()) });
  }
  return files;
}
