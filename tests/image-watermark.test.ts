import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync, inflateSync } from "node:zlib";
import sharp from "sharp";
import { detectImageFormat, inspectImage, stripImageContainer } from "../lib/image-watermark";
import { crc32 } from "../lib/zip";

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crcInput = out.subarray(4, 8 + data.length);
  view.setUint32(8 + data.length, crc32(crcInput), false);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function makeJpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + payload.length);
  out[0] = 0xff;
  out[1] = marker;
  out[2] = ((payload.length + 2) >>> 8) & 0xff;
  out[3] = (payload.length + 2) & 0xff;
  out.set(payload, 4);
  return out;
}

function makeRiffChunk(fourcc: string, payload: Uint8Array): Uint8Array {
  const pad = payload.length % 2;
  const out = new Uint8Array(8 + payload.length + pad);
  for (let i = 0; i < 4; i++) out[i] = fourcc.charCodeAt(i);
  new DataView(out.buffer).setUint32(4, payload.length, true);
  out.set(payload, 8);
  return out;
}

test("PNG inspects and losslessly strips C2PA, tEXt, zTXt, eXIf, and trailing bytes", async () => {
  const basePng = new Uint8Array(
    await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 40, g: 120, b: 200 } },
    })
      .png()
      .toBuffer(),
  );

  const iendOffset = basePng.length - 12;
  const prefix = basePng.subarray(0, iendOffset);
  const iend = basePng.subarray(iendOffset);

  const enc = new TextEncoder();
  const textChunk = makePngChunk("tEXt", enc.encode("parameters\0a cat in sun, Steps: 20, Model: Flux"));
  const compressed = new Uint8Array(deflateSync(Buffer.from("Generated with OpenAI DALL-E")));
  const ztxtHeader = enc.encode("Comment\0");
  const ztxtPayload = new Uint8Array(ztxtHeader.length + 2 + compressed.length);
  ztxtPayload.set(ztxtHeader, 0);
  ztxtPayload[ztxtHeader.length] = 0;
  ztxtPayload.set(compressed, ztxtHeader.length + 1);
  const ztxtChunk = makePngChunk("zTXt", ztxtPayload);
  const c2paChunk = makePngChunk("caBX", enc.encode("jumb c2pa.claim trainedAlgorithmicMedia"));
  const trailing = enc.encode("TAIL_C2PA_SECRET");

  const dirty = concatBytes([prefix, textChunk, ztxtChunk, c2paChunk, iend, trailing]);
  const inflate = (b: Uint8Array) => new Uint8Array(inflateSync(b));
  const before = inspectImage(dirty, "test.png", { inflate });

  assert.equal(before.format, "png");
  assert.equal(before.width, 16);
  assert.equal(before.height, 16);
  assert.equal(before.hasC2pa, true);
  assert.equal(before.hasAiSignals, true);
  assert.equal(before.suspicious, true);
  assert.ok(before.findings.length >= 4);

  const stripped = stripImageContainer(dirty, "test.png", { inflate });
  assert.equal(stripped.changed, true);
  const after = inspectImage(stripped.bytes, "test.cleaned.png", { inflate });
  assert.equal(after.hasMetadata, false);
  assert.equal(after.hasC2pa, false);
  assert.equal(after.findings.length, 0);

  const meta = await sharp(Buffer.from(stripped.bytes)).metadata();
  assert.equal(meta.width, 16);
  assert.equal(meta.height, 16);
});

test("JPEG inspects and strips APP1 XMP, APP11 C2PA, COM, and trailing bytes while keeping pixels intact", async () => {
  const baseJpg = new Uint8Array(
    await sharp({
      create: { width: 24, height: 24, channels: 3, background: { r: 210, g: 90, b: 40 } },
    })
      .jpeg({ quality: 90 })
      .toBuffer(),
  );

  const enc = new TextEncoder();
  const xmpSeg = makeJpegSegment(0xe1, enc.encode("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>Adobe Firefly</x:xmpmeta>"));
  const app11Seg = makeJpegSegment(0xeb, enc.encode("JP\0c2pa.claim Content Credentials"));
  const comSeg = makeJpegSegment(0xfe, enc.encode("Created by Midjourney"));
  const trailing = enc.encode("EXTRA_BYTES");

  const dirty = concatBytes([baseJpg.subarray(0, 2), xmpSeg, app11Seg, comSeg, baseJpg.subarray(2), trailing]);
  const before = inspectImage(dirty, "photo.jpg");

  assert.equal(before.format, "jpeg");
  assert.equal(before.hasC2pa, true);
  assert.equal(before.hasAiSignals, true);
  assert.ok(before.findings.length >= 4);

  const stripped = stripImageContainer(dirty, "photo.jpg");
  assert.equal(stripped.changed, true);

  const after = inspectImage(stripped.bytes, "photo.cleaned.jpg");
  assert.equal(after.hasMetadata, false);
  assert.equal(after.findings.length, 0);

  const meta = await sharp(Buffer.from(stripped.bytes)).metadata();
  assert.equal(meta.width, 24);
  assert.equal(meta.height, 24);
});

test("WebP inspects and strips C2PA, EXIF, and XMP RIFF chunks", async () => {
  const baseWebp = new Uint8Array(
    await sharp({
      create: { width: 16, height: 16, channels: 4, background: { r: 20, g: 180, b: 90, alpha: 1 } },
    })
      .webp()
      .toBuffer(),
  );

  const enc = new TextEncoder();
  const c2pa = makeRiffChunk("C2PA", enc.encode("c2pa.signature Content Credentials"));
  const xmp = makeRiffChunk("XMP ", enc.encode("<x:xmpmeta>Gemini Imagen</x:xmpmeta>"));
  const dirty = concatBytes([baseWebp, c2pa, xmp]);
  new DataView(dirty.buffer).setUint32(4, dirty.length - 8, true);

  const before = inspectImage(dirty, "img.webp");
  assert.equal(before.format, "webp");
  assert.equal(before.hasC2pa, true);
  assert.equal(before.hasAiSignals, true);

  const stripped = stripImageContainer(dirty, "img.webp");
  assert.equal(stripped.changed, true);
  const after = inspectImage(stripped.bytes, "img.cleaned.webp");
  assert.equal(after.hasMetadata, false);

  const meta = await sharp(Buffer.from(stripped.bytes)).metadata();
  assert.equal(meta.width, 16);
  assert.equal(meta.height, 16);
});

test("GIF strips Comment and XMP Application Extensions while preserving NETSCAPE2.0 loop", () => {
  const enc = new TextEncoder();
  const header = enc.encode("GIF89a");
  const lsd = new Uint8Array([1, 0, 1, 0, 0x00, 0, 0]);
  const netscape = new Uint8Array([0x21, 0xff, 0x0b, ...enc.encode("NETSCAPE2.0"), 3, 1, 0, 0, 0]);
  const commentBytes = enc.encode("Generated by Claude");
  const commentExt = new Uint8Array([0x21, 0xfe, commentBytes.length, ...commentBytes, 0]);
  const xmpPayload = enc.encode("c2pa");
  const xmpExt = new Uint8Array([0x21, 0xff, 0x0b, ...enc.encode("XMP DataXMP"), xmpPayload.length, ...xmpPayload, 0]);
  const imgDesc = new Uint8Array([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x4c, 0x01, 0]);
  const trailer = new Uint8Array([0x3b]);

  const dirty = concatBytes([header, lsd, netscape, commentExt, xmpExt, imgDesc, trailer]);
  const before = inspectImage(dirty, "anim.gif");
  assert.equal(before.format, "gif");
  assert.equal(before.hasC2pa, true);
  assert.equal(before.hasAiSignals, true);

  const stripped = stripImageContainer(dirty, "anim.gif");
  assert.equal(stripped.changed, true);
  const after = inspectImage(stripped.bytes, "anim.cleaned.gif");
  assert.equal(after.hasMetadata, false);
  const decoded = new TextDecoder("latin1").decode(stripped.bytes);
  assert.ok(decoded.includes("NETSCAPE2.0"));
  assert.ok(!decoded.includes("Generated by Claude"));
});

test("BMP truncates trailing metadata and updates bfSize", () => {
  const header = new Uint8Array(54);
  header[0] = 0x42;
  header[1] = 0x4d;
  const view = new DataView(header.buffer);
  const pixelBytes = 8;
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, 1, true);
  view.setInt32(22, 2, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  const pixels = new Uint8Array(pixelBytes);
  const trailing = new TextEncoder().encode("c2pa trailing bytes");
  view.setUint32(2, 54 + pixelBytes + trailing.length, true);

  const dirty = concatBytes([header, pixels, trailing]);
  const before = inspectImage(dirty, "bmp.bmp");
  assert.equal(before.format, "bmp");
  assert.equal(before.hasC2pa, true);

  const stripped = stripImageContainer(dirty, "bmp.bmp");
  assert.equal(stripped.bytes.length, 54 + pixelBytes);
  assert.equal(new DataView(stripped.bytes.buffer).getUint32(2, true), 54 + pixelBytes);
  assert.equal(inspectImage(stripped.bytes).hasMetadata, false);
});

test("TIFF strips IFD metadata tags and zeroes payloads", () => {
  const softwareStr = new TextEncoder().encode("Adobe Firefly\0");
  const totalLen = 8 + 2 + 3 * 12 + 4 + softwareStr.length;
  const buf = new Uint8Array(totalLen);
  const view = new DataView(buf.buffer);
  buf[0] = 0x49;
  buf[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);
  view.setUint16(8, 3, true);

  const writeEntry = (idx: number, tag: number, type: number, cnt: number, val: number) => {
    const off = 10 + idx * 12;
    view.setUint16(off, tag, true);
    view.setUint16(off + 2, type, true);
    view.setUint32(off + 4, cnt, true);
    view.setUint32(off + 8, val, true);
  };
  writeEntry(0, 256, 3, 1, 1);
  writeEntry(1, 257, 3, 1, 1);
  const strOffset = 8 + 2 + 3 * 12 + 4;
  writeEntry(2, 305, 2, softwareStr.length, strOffset);
  buf.set(softwareStr, strOffset);

  const before = inspectImage(buf, "scan.tiff");
  assert.equal(before.format, "tiff");
  assert.equal(before.hasAiSignals, true);

  const stripped = stripImageContainer(buf, "scan.tiff");
  assert.equal(stripped.changed, true);
  const after = inspectImage(stripped.bytes, "scan.cleaned.tiff");
  assert.equal(after.hasMetadata, false);
  assert.equal(stripped.bytes[strOffset], 0);
});

test("SVG strips metadata blocks, DOCTYPE, AI comments, data-ai* attrs, and embedded raster metadata", async () => {
  const basePng = new Uint8Array(
    await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .png()
      .toBuffer(),
  );
  const iendOffset = basePng.length - 12;
  const dirtyPng = concatBytes([
    basePng.subarray(0, iendOffset),
    makePngChunk("tEXt", new TextEncoder().encode("prompt\0made with Midjourney")),
    basePng.subarray(iendOffset),
  ]);
  const dirtyPngB64 = Buffer.from(dirtyPng).toString("base64");

  const svgText = `<?xml version="1.0"?>
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<!-- Generated by Midjourney -->
<svg xmlns="http://www.w3.org/2000/svg" data-ai-generator="claude" width="100" height="100">
  <metadata><rdf:RDF>c2pa trainedAlgorithmicMedia</rdf:RDF></metadata>
  <image href="data:image/png;base64,${dirtyPngB64}" width="8" height="8" />
  <rect width="10" height="10" />
</svg>`;
  const svgBytes = new TextEncoder().encode(svgText);

  assert.equal(detectImageFormat(svgBytes, "art.svg"), "svg");
  const before = inspectImage(svgBytes, "art.svg");
  assert.equal(before.hasC2pa, true);
  assert.equal(before.hasAiSignals, true);
  assert.ok(before.findings.some((f) => f.source.includes("SVG embedded image/png")));

  const stripped = stripImageContainer(svgBytes, "art.svg");
  assert.equal(stripped.changed, true);
  const after = inspectImage(stripped.bytes, "art.cleaned.svg");
  assert.equal(after.hasMetadata, false);
  assert.equal(after.findings.length, 0);
  const outStr = new TextDecoder().decode(stripped.bytes);
  assert.ok(outStr.includes("<rect width=\"10\" height=\"10\" />"));
  assert.ok(!outStr.includes("Midjourney"));
  assert.ok(!outStr.includes("data-ai-generator"));
});
