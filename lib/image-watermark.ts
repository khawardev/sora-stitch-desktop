export type ImageFormat = "png" | "jpeg" | "webp" | "avif" | "heic" | "gif" | "bmp" | "tiff" | "svg" | "unknown";

export type FindingSeverity = "confirmed" | "probable" | "informational";

export type FindingCategory = "c2pa" | "ai_provenance" | "exif" | "xmp" | "iptc" | "text_chunk" | "comment" | "trailing_bytes" | "svg_metadata";

export type WatermarkFinding = {
  id: string;
  severity: FindingSeverity;
  category: FindingCategory;
  source: string;
  summary: string;
  detail?: string;
};

export type ImageInspectReport = {
  format: ImageFormat;
  mimeType: string;
  byteLength: number;
  width?: number;
  height?: number;
  orientation?: number;
  hasC2pa: boolean;
  hasAiSignals: boolean;
  hasMetadata: boolean;
  suspicious: boolean;
  iccProfilePresent: boolean;
  findings: WatermarkFinding[];
};

export type StripOptions = {
  stripIccProfile?: boolean;
  inflate?: (compressed: Uint8Array) => Uint8Array | null;
  stripRasterDataUri?: (bytes: Uint8Array, mime: string) => Uint8Array | null;
};

export type StripResult = {
  bytes: Uint8Array;
  format: ImageFormat;
  actions: string[];
  changed: boolean;
  requiresRebuildForRemainingMeta: boolean;
};

const MAX_INFLATE_BYTES = 1024 * 1024;
const MAX_FINDING_DETAIL = 220;

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });
const latin1Decoder = new TextDecoder("latin1");
const textEncoder = new TextEncoder();

const C2PA_PATTERNS = [
  /c2pa/i,
  /\bjumb\b/i,
  /jumbf/i,
  /\bcabx\b/i,
  /content\s*credentials/i,
  /c2pa\.claim/i,
  /c2pa\.assertions/i,
  /c2pa\.signature/i,
  /trainedalgorithmicmedia/i,
  /digitalsourcetype/i,
];

const AI_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /\bclaude\b/i, label: "Claude" },
  { pattern: /\banthropic\b/i, label: "Anthropic" },
  { pattern: /\bopenai\b/i, label: "OpenAI" },
  { pattern: /\bchatgpt\b/i, label: "ChatGPT" },
  { pattern: /dall[\s·-]?e/i, label: "DALL-E" },
  { pattern: /\bsora\b/i, label: "Sora" },
  { pattern: /\bmidjourney\b/i, label: "Midjourney" },
  { pattern: /stable\s*diffusion/i, label: "Stable Diffusion" },
  { pattern: /stability\.ai/i, label: "Stability AI" },
  { pattern: /automatic1111/i, label: "AUTOMATIC1111" },
  { pattern: /\bcomfyui\b/i, label: "ComfyUI" },
  { pattern: /\binvokeai\b/i, label: "InvokeAI" },
  { pattern: /\bnovelai\b/i, label: "NovelAI" },
  { pattern: /\bgemini\b/i, label: "Gemini" },
  { pattern: /\bimagen\b/i, label: "Imagen" },
  { pattern: /\bsynthid\b/i, label: "SynthID" },
  { pattern: /adobe\s*firefly|\bfirefly\b/i, label: "Adobe Firefly" },
  { pattern: /black\s*forest\s*labs|\bflux\b/i, label: "Flux" },
  { pattern: /\bideogram\b/i, label: "Ideogram" },
  { pattern: /\bleonardo\.ai\b/i, label: "Leonardo AI" },
  { pattern: /\brecraft\b/i, label: "Recraft" },
  { pattern: /ai[\s_-]?generated|generated\s+(?:by|with)\s+ai|made\s+with\s+ai/i, label: "AI-generated declaration" },
];

const AI_GENERATION_KEYS = new Set(["parameters", "prompt", "negative_prompt", "workflow", "generation_data", "dream", "sd-metadata"]);

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const C2PA_UUID_HEX = "d8fec3d61b0e483c92975828877ec481";
const XMP_UUID_HEX = "be7acfcb97a942e89c71999491e3afac";

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  if (start < 0 || start + len > bytes.length) return "";
  let out = "";
  for (let i = 0; i < len; i++) out += String.fromCharCode(bytes[start + i]);
  return out;
}

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 8) | bytes[offset + 1]) >>> 0;
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0);
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8)) >>> 0;
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0);
}

function readI32LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) | 0;
}

function writeU32LE(bytes: Uint8Array, offset: number, value: number) {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function cleanSnippet(value: string): string {
  const collapsed = value.replace(/[\x00-\x1f\x7f]+/g, " ").replace(/\s+/g, " ").trim();
  if (collapsed.length <= MAX_FINDING_DETAIL) return collapsed;
  return `${collapsed.slice(0, MAX_FINDING_DETAIL - 1)}…`;
}

function decodeReadableText(bytes: Uint8Array): string {
  const utf = utf8Decoder.decode(bytes);
  if (!utf.includes("\ufffd")) return utf;
  return latin1Decoder.decode(bytes);
}

function classifyTextSignals(text: string): { hasC2pa: boolean; aiLabels: string[] } {
  const hasC2pa = C2PA_PATTERNS.some((re) => re.test(text));
  const aiLabels: string[] = [];
  for (const item of AI_PATTERNS) {
    if (item.pattern.test(text) && !aiLabels.includes(item.label)) {
      aiLabels.push(item.label);
    }
  }
  return { hasC2pa, aiLabels };
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export function formatMimeType(format: ImageFormat): string {
  switch (format) {
    case "png": return "image/png";
    case "jpeg": return "image/jpeg";
    case "webp": return "image/webp";
    case "avif": return "image/avif";
    case "heic": return "image/heic";
    case "gif": return "image/gif";
    case "bmp": return "image/bmp";
    case "tiff": return "image/tiff";
    case "svg": return "image/svg+xml";
    default: return "application/octet-stream";
  }
}

export function formatExtension(format: ImageFormat): string {
  switch (format) {
    case "jpeg": return "jpg";
    case "unknown": return "bin";
    default: return format;
  }
}

export function detectImageFormat(bytes: Uint8Array, fileName?: string): ImageFormat {
  if (bytes.length >= 8 && PNG_SIG.every((b, i) => bytes[i] === b)) return "png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 12 && readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 4) === "WEBP") return "webp";
  if (bytes.length >= 6) {
    const g = readAscii(bytes, 0, 6);
    if (g === "GIF87a" || g === "GIF89a") return "gif";
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return "bmp";
  if (bytes.length >= 4) {
    const b0 = bytes[0], b1 = bytes[1], b2 = bytes[2], b3 = bytes[3];
    if (
      (b0 === 0x49 && b1 === 0x49 && b2 === 0x2a && b3 === 0x00) ||
      (b0 === 0x4d && b1 === 0x4d && b2 === 0x00 && b3 === 0x2a) ||
      (b0 === 0x49 && b1 === 0x49 && b2 === 0x2b && b3 === 0x00) ||
      (b0 === 0x4d && b1 === 0x4d && b2 === 0x00 && b3 === 0x2b)
    ) {
      return "tiff";
    }
  }
  if (bytes.length >= 12 && readAscii(bytes, 4, 4) === "ftyp") {
    const brand = readAscii(bytes, 8, 4).toLowerCase();
    const rest = readAscii(bytes, 12, Math.min(32, bytes.length - 12)).toLowerCase();
    if (brand === "avif" || brand === "avis" || rest.includes("avif")) return "avif";
    if (brand === "heic" || brand === "heix" || brand === "hevc" || brand === "hevx" || brand === "mif1" || brand === "msf1") return "heic";
  }
  const head = utf8Decoder.decode(bytes.subarray(0, Math.min(4096, bytes.length)));
  if (/^\s*(?:\uFEFF)?(?:<\?xml[\s\S]*?\?>\s*)?(?:<!DOCTYPE[\s\S]*?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) {
    return "svg";
  }
  if (fileName && /\.svg$/i.test(fileName) && /<svg[\s>]/i.test(head)) return "svg";
  return "unknown";
}

function parseExifOrientation(tiffBytes: Uint8Array): number | undefined {
  if (tiffBytes.length < 8) return undefined;
  const endian = readAscii(tiffBytes, 0, 2);
  if (endian !== "II" && endian !== "MM") return undefined;
  const le = endian === "II";
  const u16 = (off: number) => (le ? readU16LE(tiffBytes, off) : readU16BE(tiffBytes, off));
  const u32 = (off: number) => (le ? readU32LE(tiffBytes, off) : readU32BE(tiffBytes, off));
  if (u16(2) !== 42) return undefined;
  const ifd0 = u32(4);
  if (ifd0 + 2 > tiffBytes.length) return undefined;
  const count = u16(ifd0);
  for (let i = 0; i < count; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > tiffBytes.length) break;
    const tag = u16(entry);
    if (tag === 0x0112) {
      const val = u16(entry + 8);
      if (val >= 1 && val <= 8) return val;
    }
  }
  return undefined;
}

function pushTextSignalFindings(
  findings: WatermarkFinding[],
  source: string,
  text: string,
  fallbackCategory: FindingCategory,
  fallbackSummary: string,
) {
  const { hasC2pa, aiLabels } = classifyTextSignals(text);
  const snippet = cleanSnippet(text);
  if (hasC2pa) {
    findings.push({
      id: `${source}-c2pa-${findings.length}`,
      severity: "confirmed",
      category: "c2pa",
      source,
      summary: "C2PA / Content Credentials marker detected",
      detail: snippet,
    });
    return;
  }
  if (aiLabels.length > 0) {
    findings.push({
      id: `${source}-ai-${findings.length}`,
      severity: "confirmed",
      category: "ai_provenance",
      source,
      summary: `AI generator provenance detected (${aiLabels.join(", ")})`,
      detail: snippet,
    });
    return;
  }
  findings.push({
    id: `${source}-meta-${findings.length}`,
    severity: "informational",
    category: fallbackCategory,
    source,
    summary: fallbackSummary,
    detail: snippet || undefined,
  });
}

function inspectPng(bytes: Uint8Array, options?: StripOptions): Partial<ImageInspectReport> {
  const findings: WatermarkFinding[] = [];
  let width: number | undefined;
  let height: number | undefined;
  let iccProfilePresent = false;
  let offset = 8;
  let sawIend = false;

  while (offset + 12 <= bytes.length) {
    const length = readU32BE(bytes, offset);
    const type = readAscii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;
    const data = bytes.subarray(dataStart, dataEnd);

    if (type === "IHDR" && length >= 8) {
      width = readU32BE(data, 0);
      height = readU32BE(data, 4);
    } else if (type === "iCCP") {
      iccProfilePresent = true;
    } else if (type === "caBX" || type === "jumb" || type === "c2pa") {
      findings.push({
        id: `png-${type}-${findings.length}`,
        severity: "confirmed",
        category: "c2pa",
        source: `PNG chunk ${type}`,
        summary: `C2PA / JUMBF container chunk (${type}, ${length} bytes)`,
        detail: cleanSnippet(decodeReadableText(data.subarray(0, 512))),
      });
    } else if (type === "eXIf") {
      const txt = decodeReadableText(data);
      pushTextSignalFindings(findings, "PNG chunk eXIf", txt, "exif", `Embedded EXIF profile (${length} bytes)`);
    } else if (type === "tEXt") {
      const nul = data.indexOf(0);
      const keyword = nul >= 0 ? latin1Decoder.decode(data.subarray(0, nul)) : "";
      const val = nul >= 0 ? latin1Decoder.decode(data.subarray(nul + 1)) : latin1Decoder.decode(data);
      if (AI_GENERATION_KEYS.has(keyword.toLowerCase())) {
        const { aiLabels } = classifyTextSignals(val);
        findings.push({
          id: `png-text-${findings.length}`,
          severity: "confirmed",
          category: "ai_provenance",
          source: `PNG tEXt (${keyword})`,
          summary: aiLabels.length ? `AI prompt / parameters (${aiLabels.join(", ")})` : `AI generation metadata (${keyword})`,
          detail: cleanSnippet(val),
        });
      } else {
        pushTextSignalFindings(findings, `PNG tEXt (${keyword || "unnamed"})`, `${keyword}: ${val}`, "text_chunk", `PNG text metadata (${keyword || "text"})`);
      }
    } else if (type === "zTXt") {
      const nul = data.indexOf(0);
      const keyword = nul >= 0 ? latin1Decoder.decode(data.subarray(0, nul)) : "";
      let decoded = "";
      if (nul >= 0 && nul + 2 <= data.length && data[nul + 1] === 0 && options?.inflate) {
        const inflated = options.inflate(data.subarray(nul + 2));
        if (inflated) decoded = latin1Decoder.decode(inflated.subarray(0, MAX_INFLATE_BYTES));
      }
      if (AI_GENERATION_KEYS.has(keyword.toLowerCase())) {
        findings.push({
          id: `png-ztxt-${findings.length}`,
          severity: "confirmed",
          category: "ai_provenance",
          source: `PNG zTXt (${keyword})`,
          summary: `Compressed AI generation metadata (${keyword})`,
          detail: cleanSnippet(decoded) || `${length} compressed bytes`,
        });
      } else {
        pushTextSignalFindings(findings, `PNG zTXt (${keyword || "unnamed"})`, `${keyword}: ${decoded}`, "text_chunk", `Compressed PNG text chunk (${keyword || "zTXt"})`);
      }
    } else if (type === "iTXt") {
      const nul1 = data.indexOf(0);
      const keyword = nul1 >= 0 ? utf8Decoder.decode(data.subarray(0, nul1)) : "";
      let decoded = "";
      if (nul1 >= 0 && nul1 + 3 <= data.length) {
        const compFlag = data[nul1 + 1];
        let pos = nul1 + 3;
        const nulLang = data.indexOf(0, pos);
        if (nulLang >= 0) {
          pos = nulLang + 1;
          const nulTrans = data.indexOf(0, pos);
          if (nulTrans >= 0) {
            const payload = data.subarray(nulTrans + 1);
            if (compFlag === 1 && options?.inflate) {
              const inflated = options.inflate(payload);
              if (inflated) decoded = utf8Decoder.decode(inflated.subarray(0, MAX_INFLATE_BYTES));
            } else {
              decoded = utf8Decoder.decode(payload);
            }
          }
        }
      }
      if (!decoded) decoded = decodeReadableText(data);
      if (AI_GENERATION_KEYS.has(keyword.toLowerCase()) || keyword.toLowerCase().includes("xmp")) {
        pushTextSignalFindings(
          findings,
          `PNG iTXt (${keyword})`,
          decoded,
          keyword.toLowerCase().includes("xmp") ? "xmp" : "ai_provenance",
          `PNG international text metadata (${keyword})`,
        );
      } else {
        pushTextSignalFindings(findings, `PNG iTXt (${keyword || "unnamed"})`, `${keyword}: ${decoded}`, "text_chunk", `PNG iTXt metadata (${keyword || "iTXt"})`);
      }
    } else if (type === "tIME") {
      findings.push({
        id: `png-time-${findings.length}`,
        severity: "informational",
        category: "text_chunk",
        source: "PNG chunk tIME",
        summary: "Image last-modification timestamp chunk (tIME)",
      });
    } else if (type === "IEND") {
      offset = dataEnd + 4;
      sawIend = true;
      break;
    }
    offset = dataEnd + 4;
  }

  if (sawIend && offset < bytes.length) {
    const tail = bytes.subarray(offset);
    pushTextSignalFindings(findings, "PNG trailing bytes", decodeReadableText(tail.subarray(0, 1024)), "trailing_bytes", `Trailing non-image data after IEND (${tail.length} bytes)`);
  }

  return { width, height, iccProfilePresent, findings };
}

function stripPng(bytes: Uint8Array, options?: StripOptions): StripResult {
  const dropTypes = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "caBX", "jumb", "c2pa", "tIME"]);
  if (options?.stripIccProfile) dropTypes.add("iCCP");

  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  const actions: string[] = [];
  let offset = 8;
  let sawIend = false;

  while (offset + 12 <= bytes.length) {
    const length = readU32BE(bytes, offset);
    const type = readAscii(bytes, offset + 4, 4);
    const total = 12 + length;
    if (offset + total > bytes.length) break;
    if (dropTypes.has(type)) {
      actions.push(`Dropped PNG ${type} chunk (${length} bytes)`);
    } else {
      kept.push(bytes.subarray(offset, offset + total));
    }
    offset += total;
    if (type === "IEND") {
      sawIend = true;
      break;
    }
  }

  if (sawIend && offset < bytes.length) {
    actions.push(`Truncated ${bytes.length - offset} trailing bytes after PNG IEND`);
  }

  const out = concatChunks(kept);
  return {
    bytes: out,
    format: "png",
    actions,
    changed: actions.length > 0,
    requiresRebuildForRemainingMeta: false,
  };
}

function inspectJpeg(bytes: Uint8Array): Partial<ImageInspectReport> {
  const findings: WatermarkFinding[] = [];
  let width: number | undefined;
  let height: number | undefined;
  let orientation: number | undefined;
  let iccProfilePresent = false;
  let pos = 2;

  while (pos < bytes.length) {
    while (pos < bytes.length && bytes[pos] !== 0xff) pos++;
    while (pos < bytes.length && bytes[pos] === 0xff) pos++;
    if (pos >= bytes.length) break;
    const marker = bytes[pos++];
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (marker === 0xd9) {
      if (pos < bytes.length) {
        const tail = bytes.subarray(pos);
        pushTextSignalFindings(findings, "JPEG trailing bytes", decodeReadableText(tail.subarray(0, 1024)), "trailing_bytes", `Trailing non-image data after EOI (${tail.length} bytes)`);
      }
      break;
    }
    if (pos + 2 > bytes.length) break;
    const segLen = readU16BE(bytes, pos);
    if (segLen < 2 || pos + segLen > bytes.length) break;
    const payload = bytes.subarray(pos + 2, pos + segLen);

    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc && payload.length >= 5) {
      height = readU16BE(payload, 1);
      width = readU16BE(payload, 3);
    } else if (marker === 0xe1) {
      if (payload.length >= 6 && readAscii(payload, 0, 6) === "Exif\0\0") {
        const tiffSlice = payload.subarray(6);
        orientation = parseExifOrientation(tiffSlice) ?? orientation;
        pushTextSignalFindings(findings, "JPEG APP1 (EXIF)", decodeReadableText(tiffSlice), "exif", `EXIF metadata segment (${payload.length} bytes)`);
      } else {
        const head = readAscii(payload, 0, Math.min(36, payload.length));
        if (head.startsWith("http://ns.adobe.com/xap/1.0/") || head.startsWith("http://ns.adobe.com/xmp/")) {
          pushTextSignalFindings(findings, "JPEG APP1 (XMP)", decodeReadableText(payload), "xmp", `XMP metadata packet (${payload.length} bytes)`);
        } else {
          pushTextSignalFindings(findings, "JPEG APP1", decodeReadableText(payload), "exif", `APP1 metadata segment (${payload.length} bytes)`);
        }
      }
    } else if (marker === 0xe2) {
      if (readAscii(payload, 0, 12) === "ICC_PROFILE\0") {
        iccProfilePresent = true;
      } else {
        pushTextSignalFindings(findings, "JPEG APP2", decodeReadableText(payload), "exif", `APP2 metadata segment (${payload.length} bytes)`);
      }
    } else if (marker === 0xeb) {
      findings.push({
        id: `jpeg-app11-${findings.length}`,
        severity: "confirmed",
        category: "c2pa",
        source: "JPEG APP11 (JUMBF/C2PA)",
        summary: `C2PA / JUMBF APP11 box (${payload.length} bytes)`,
        detail: cleanSnippet(decodeReadableText(payload.subarray(0, 512))),
      });
    } else if (marker === 0xec) {
      pushTextSignalFindings(findings, "JPEG APP12 (Ducky)", decodeReadableText(payload), "exif", `APP12 picture info (${payload.length} bytes)`);
    } else if (marker === 0xed) {
      pushTextSignalFindings(findings, "JPEG APP13 (IPTC/Photoshop)", decodeReadableText(payload), "iptc", `Photoshop / IPTC resource block (${payload.length} bytes)`);
    } else if (marker === 0xfe) {
      pushTextSignalFindings(findings, "JPEG COM", decodeReadableText(payload), "comment", "JPEG comment segment");
    }

    if (marker === 0xda) {
      let scan = pos + segLen;
      let foundEoi = false;
      while (scan + 1 < bytes.length) {
        if (bytes[scan] === 0xff) {
          const next = bytes[scan + 1];
          if (next === 0xd9) {
            scan += 2;
            foundEoi = true;
            break;
          }
          if (next !== 0x00 && !(next >= 0xd0 && next <= 0xd7)) {
            if (next === 0xff) {
              scan++;
              continue;
            }
          }
        }
        scan++;
      }
      if (foundEoi && scan < bytes.length) {
        const tail = bytes.subarray(scan);
        pushTextSignalFindings(findings, "JPEG trailing bytes", decodeReadableText(tail.subarray(0, 1024)), "trailing_bytes", `Trailing non-image data after EOI (${tail.length} bytes)`);
      }
      break;
    }
    pos += segLen;
  }

  return { width, height, orientation, iccProfilePresent, findings };
}

function stripJpeg(bytes: Uint8Array, options?: StripOptions): StripResult {
  const dropMarkers = new Set([0xe1, 0xeb, 0xec, 0xed, 0xfe]);
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  const actions: string[] = [];
  let pos = 2;

  while (pos < bytes.length) {
    while (pos < bytes.length && bytes[pos] !== 0xff) pos++;
    while (pos < bytes.length && bytes[pos] === 0xff) pos++;
    if (pos >= bytes.length) break;
    const marker = bytes[pos++];
    if (marker === 0xd9) {
      kept.push(new Uint8Array([0xff, 0xd9]));
      if (pos < bytes.length) actions.push(`Truncated ${bytes.length - pos} trailing bytes after JPEG EOI`);
      break;
    }
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      kept.push(new Uint8Array([0xff, marker]));
      continue;
    }
    if (pos + 2 > bytes.length) break;
    const segLen = readU16BE(bytes, pos);
    if (segLen < 2 || pos + segLen > bytes.length) {
      kept.push(bytes.subarray(pos - 2));
      break;
    }
    const segStart = pos - 2;
    const segEnd = pos + segLen;
    const isNonIccApp2 = marker === 0xe2 && readAscii(bytes, pos + 2, 12) !== "ICC_PROFILE\0";
    const isDroppedIcc = marker === 0xe2 && Boolean(options?.stripIccProfile);

    if (dropMarkers.has(marker) || isNonIccApp2 || isDroppedIcc) {
      const label =
        marker === 0xe1 ? "APP1 (EXIF/XMP)" :
        marker === 0xeb ? "APP11 (JUMBF/C2PA)" :
        marker === 0xec ? "APP12" :
        marker === 0xed ? "APP13 (IPTC)" :
        marker === 0xfe ? "COM" : "APP2";
      actions.push(`Dropped JPEG ${label} segment (${segLen} bytes)`);
    } else if (marker === 0xda) {
      let scan = segEnd;
      let eoiEnd = bytes.length;
      while (scan + 1 < bytes.length) {
        if (bytes[scan] === 0xff && bytes[scan + 1] === 0xd9) {
          eoiEnd = scan + 2;
          break;
        }
        scan++;
      }
      kept.push(bytes.subarray(segStart, eoiEnd));
      if (eoiEnd < bytes.length) {
        actions.push(`Truncated ${bytes.length - eoiEnd} trailing bytes after JPEG EOI`);
      }
      break;
    } else {
      kept.push(bytes.subarray(segStart, segEnd));
    }
    pos = segEnd;
  }

  return {
    bytes: concatChunks(kept),
    format: "jpeg",
    actions,
    changed: actions.length > 0,
    requiresRebuildForRemainingMeta: false,
  };
}

function inspectWebp(bytes: Uint8Array): Partial<ImageInspectReport> {
  const findings: WatermarkFinding[] = [];
  let width: number | undefined;
  let height: number | undefined;
  let iccProfilePresent = false;
  let pos = 12;

  while (pos + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, pos, 4);
    const size = readU32LE(bytes, pos + 4);
    const dataStart = pos + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > bytes.length) break;
    const data = bytes.subarray(dataStart, dataEnd);

    if (fourcc === "VP8X" && size >= 10) {
      width = 1 + (data[4] | (data[5] << 8) | (data[6] << 16));
      height = 1 + (data[7] | (data[8] << 8) | (data[9] << 16));
    } else if (fourcc === "ICCP") {
      iccProfilePresent = true;
    } else if (fourcc === "C2PA" || fourcc === "JUMB") {
      findings.push({
        id: `webp-${fourcc}-${findings.length}`,
        severity: "confirmed",
        category: "c2pa",
        source: `WebP RIFF ${fourcc}`,
        summary: `C2PA / JUMBF RIFF chunk (${fourcc}, ${size} bytes)`,
        detail: cleanSnippet(decodeReadableText(data.subarray(0, 512))),
      });
    } else if (fourcc === "EXIF") {
      pushTextSignalFindings(findings, "WebP EXIF", decodeReadableText(data), "exif", `WebP EXIF chunk (${size} bytes)`);
    } else if (fourcc === "XMP ") {
      pushTextSignalFindings(findings, "WebP XMP", decodeReadableText(data), "xmp", `WebP XMP chunk (${size} bytes)`);
    }
    pos = dataEnd + (size % 2);
  }

  return { width, height, iccProfilePresent, findings };
}

function stripWebp(bytes: Uint8Array, options?: StripOptions): StripResult {
  const dropChunks = new Set(["C2PA", "JUMB", "EXIF", "XMP "]);
  if (options?.stripIccProfile) dropChunks.add("ICCP");
  const chunks: Uint8Array[] = [new Uint8Array(bytes.subarray(0, 12))];
  const actions: string[] = [];
  let pos = 12;

  while (pos + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, pos, 4);
    const size = readU32LE(bytes, pos + 4);
    const padded = 8 + size + (size % 2);
    if (pos + 8 + size > bytes.length) break;
    const slice = bytes.subarray(pos, Math.min(bytes.length, pos + padded));

    if (dropChunks.has(fourcc)) {
      actions.push(`Dropped WebP RIFF ${fourcc.trim()} chunk (${size} bytes)`);
    } else if (fourcc === "VP8X" && size >= 10) {
      const copy = new Uint8Array(slice);
      const mask = options?.stripIccProfile ? 0x2c : 0x0c;
      const beforeFlags = copy[8];
      copy[8] = beforeFlags & ~mask;
      if (copy[8] !== beforeFlags) actions.push("Cleared WebP VP8X EXIF/XMP flags");
      chunks.push(copy);
    } else {
      chunks.push(slice);
    }
    pos += padded;
  }

  const out = concatChunks(chunks);
  if (out.length >= 12) writeU32LE(out, 4, out.length - 8);
  return {
    bytes: out,
    format: "webp",
    actions,
    changed: actions.length > 0,
    requiresRebuildForRemainingMeta: false,
  };
}

function inspectGif(bytes: Uint8Array): Partial<ImageInspectReport> {
  const findings: WatermarkFinding[] = [];
  if (bytes.length < 13) return { findings };
  const width = readU16LE(bytes, 6);
  const height = readU16LE(bytes, 8);
  const packed = bytes[10];
  let pos = 13;
  if (packed & 0x80) pos += 3 * (1 << ((packed & 0x07) + 1));

  while (pos < bytes.length) {
    const intro = bytes[pos++];
    if (intro === 0x3b) {
      if (pos < bytes.length) {
        const tail = bytes.subarray(pos);
        pushTextSignalFindings(findings, "GIF trailing bytes", decodeReadableText(tail.subarray(0, 1024)), "trailing_bytes", `Trailing data after GIF trailer (${tail.length} bytes)`);
      }
      break;
    }
    if (intro === 0x2c) {
      if (pos + 9 > bytes.length) break;
      const imgPacked = bytes[pos + 8];
      pos += 9;
      if (imgPacked & 0x80) pos += 3 * (1 << ((imgPacked & 0x07) + 1));
      if (pos >= bytes.length) break;
      pos++;
      while (pos < bytes.length) {
        const subLen = bytes[pos++];
        if (subLen === 0) break;
        pos += subLen;
      }
    } else if (intro === 0x21) {
      if (pos >= bytes.length) break;
      const label = bytes[pos++];
      const subBlocks: Uint8Array[] = [];
      if (label === 0xff) {
        if (pos >= bytes.length) break;
        const appHeaderLen = bytes[pos++];
        const appHeader = bytes.subarray(pos, pos + appHeaderLen);
        pos += appHeaderLen;
        while (pos < bytes.length) {
          const subLen = bytes[pos++];
          if (subLen === 0) break;
          subBlocks.push(bytes.subarray(pos, pos + subLen));
          pos += subLen;
        }
        const appId = readAscii(appHeader, 0, appHeader.length);
        if (appId !== "NETSCAPE2.0" && appId !== "ANIMEXTS1.0") {
          const body = concatChunks(subBlocks);
          pushTextSignalFindings(
            findings,
            `GIF Application Extension (${appId.trim() || "app"})`,
            `${appId} ${decodeReadableText(body)}`,
            appId.includes("XMP") ? "xmp" : "comment",
            `GIF application extension (${appId.trim()})`,
          );
        }
      } else {
        while (pos < bytes.length) {
          const subLen = bytes[pos++];
          if (subLen === 0) break;
          subBlocks.push(bytes.subarray(pos, pos + subLen));
          pos += subLen;
        }
        if (label === 0xfe) {
          const comment = decodeReadableText(concatChunks(subBlocks));
          pushTextSignalFindings(findings, "GIF Comment Extension", comment, "comment", "GIF comment extension");
        }
      }
    } else {
      break;
    }
  }

  return { width, height, iccProfilePresent: false, findings };
}

function stripGif(bytes: Uint8Array): StripResult {
  if (bytes.length < 13) {
    return { bytes, format: "gif", actions: [], changed: false, requiresRebuildForRemainingMeta: false };
  }
  const packed = bytes[10];
  let pos = 13;
  if (packed & 0x80) pos += 3 * (1 << ((packed & 0x07) + 1));
  const kept: Uint8Array[] = [bytes.subarray(0, pos)];
  const actions: string[] = [];

  while (pos < bytes.length) {
    const start = pos;
    const intro = bytes[pos++];
    if (intro === 0x3b) {
      kept.push(new Uint8Array([0x3b]));
      if (pos < bytes.length) actions.push(`Truncated ${bytes.length - pos} trailing bytes after GIF trailer`);
      break;
    }
    if (intro === 0x2c) {
      if (pos + 9 > bytes.length) break;
      const imgPacked = bytes[pos + 8];
      pos += 9;
      if (imgPacked & 0x80) pos += 3 * (1 << ((imgPacked & 0x07) + 1));
      if (pos >= bytes.length) break;
      pos++;
      while (pos < bytes.length) {
        const subLen = bytes[pos++];
        if (subLen === 0) break;
        pos += subLen;
      }
      kept.push(bytes.subarray(start, Math.min(bytes.length, pos)));
    } else if (intro === 0x21) {
      if (pos >= bytes.length) break;
      const label = bytes[pos++];
      let drop = label === 0xfe;
      let appId = "";
      if (label === 0xff) {
        if (pos >= bytes.length) break;
        const appHeaderLen = bytes[pos++];
        appId = readAscii(bytes, pos, appHeaderLen);
        pos += appHeaderLen;
        if (appId !== "NETSCAPE2.0" && appId !== "ANIMEXTS1.0") {
          drop = true;
        }
      }
      while (pos < bytes.length) {
        const subLen = bytes[pos++];
        if (subLen === 0) break;
        pos += subLen;
      }
      if (drop) {
        actions.push(label === 0xfe ? "Dropped GIF comment extension" : `Dropped GIF extension (${appId.trim()})`);
      } else {
        kept.push(bytes.subarray(start, Math.min(bytes.length, pos)));
      }
    } else {
      kept.push(bytes.subarray(start));
      break;
    }
  }

  return {
    bytes: concatChunks(kept),
    format: "gif",
    actions,
    changed: actions.length > 0,
    requiresRebuildForRemainingMeta: false,
  };
}

function bmpExpectedEnd(bytes: Uint8Array): { width?: number; height?: number; expectedEnd?: number } {
  if (bytes.length < 38) return {};
  const bfOffBits = readU32LE(bytes, 10);
  const biSize = readU32LE(bytes, 14);
  if (biSize < 12) return {};
  const width = Math.abs(readI32LE(bytes, 18));
  const height = Math.abs(readI32LE(bytes, 22));
  const bpp = readU16LE(bytes, 28);
  const compression = readU32LE(bytes, 30);
  const biSizeImage = readU32LE(bytes, 34);
  if (compression === 0 && width > 0 && height > 0 && bpp > 0) {
    const rowSize = Math.floor((bpp * width + 31) / 32) * 4;
    return { width, height, expectedEnd: bfOffBits + rowSize * height };
  }
  if (biSizeImage > 0) return { width, height, expectedEnd: bfOffBits + biSizeImage };
  return { width, height };
}

function inspectBmp(bytes: Uint8Array): Partial<ImageInspectReport> {
  const findings: WatermarkFinding[] = [];
  const { width, height, expectedEnd } = bmpExpectedEnd(bytes);
  if (expectedEnd && expectedEnd > 0 && bytes.length > expectedEnd) {
    const tail = bytes.subarray(expectedEnd);
    pushTextSignalFindings(findings, "BMP trailing bytes", decodeReadableText(tail.subarray(0, 1024)), "trailing_bytes", `Trailing non-image bytes in BMP (${tail.length} bytes)`);
  }
  return { width, height, iccProfilePresent: false, findings };
}

function stripBmp(bytes: Uint8Array): StripResult {
  const { expectedEnd } = bmpExpectedEnd(bytes);
  if (!expectedEnd || expectedEnd <= 0 || bytes.length <= expectedEnd) {
    return { bytes, format: "bmp", actions: [], changed: false, requiresRebuildForRemainingMeta: false };
  }
  const out = new Uint8Array(bytes.subarray(0, expectedEnd));
  writeU32LE(out, 2, out.length);
  return {
    bytes: out,
    format: "bmp",
    actions: [`Truncated ${bytes.length - expectedEnd} trailing bytes from BMP and updated file size`],
    changed: true,
    requiresRebuildForRemainingMeta: false,
  };
}

function inspectIsobmff(bytes: Uint8Array): Partial<ImageInspectReport> {
  const findings: WatermarkFinding[] = [];
  let iccProfilePresent = false;
  let pos = 0;

  while (pos + 8 <= bytes.length) {
    let size = readU32BE(bytes, pos);
    const type = readAscii(bytes, pos + 4, 4);
    let headerSize = 8;
    if (size === 1) {
      if (pos + 16 > bytes.length) break;
      const hi = readU32BE(bytes, pos + 8);
      const lo = readU32BE(bytes, pos + 12);
      size = hi * 0x100000000 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = bytes.length - pos;
    }
    if (size < headerSize || pos + size > bytes.length) break;
    const payload = bytes.subarray(pos + headerSize, pos + size);

    if (type === "jumb") {
      findings.push({
        id: `isobmff-jumb-${findings.length}`,
        severity: "confirmed",
        category: "c2pa",
        source: "ISOBMFF jumb box",
        summary: `C2PA / JUMBF provenance box (${size} bytes)`,
        detail: cleanSnippet(decodeReadableText(payload.subarray(0, 512))),
      });
    } else if (type === "uuid" && payload.length >= 16) {
      const uuidHex = toHex(payload.subarray(0, 16));
      if (uuidHex === C2PA_UUID_HEX) {
        findings.push({
          id: `isobmff-c2pa-uuid-${findings.length}`,
          severity: "confirmed",
          category: "c2pa",
          source: "ISOBMFF C2PA uuid box",
          summary: `C2PA content-provenance UUID box (${size} bytes)`,
          detail: cleanSnippet(decodeReadableText(payload.subarray(16, 528))),
        });
      } else if (uuidHex === XMP_UUID_HEX) {
        pushTextSignalFindings(findings, "ISOBMFF XMP uuid box", decodeReadableText(payload.subarray(16)), "xmp", `XMP metadata box (${size} bytes)`);
      } else {
        const txt = decodeReadableText(payload.subarray(16));
        if (C2PA_PATTERNS.some((r) => r.test(txt)) || AI_PATTERNS.some((p) => p.pattern.test(txt))) {
          pushTextSignalFindings(findings, "ISOBMFF uuid box", txt, "xmp", `UUID metadata box (${size} bytes)`);
        }
      }
    } else if (type === "meta") {
      const metaText = decodeReadableText(payload.subarray(0, Math.min(payload.length, 65536)));
      if (metaText.includes("Exif")) {
        pushTextSignalFindings(findings, "ISOBMFF meta/Exif item", metaText, "exif", "Embedded EXIF item inside ISOBMFF meta");
      }
      if (metaText.includes("application/rdf+xml") || metaText.includes("xmpmeta")) {
        pushTextSignalFindings(findings, "ISOBMFF meta/XMP item", metaText, "xmp", "Embedded XMP item inside ISOBMFF meta");
      }
      if (metaText.includes("prof") || metaText.includes("rICC")) {
        iccProfilePresent = true;
      }
      if (C2PA_PATTERNS.some((r) => r.test(metaText))) {
        findings.push({
          id: `isobmff-meta-c2pa-${findings.length}`,
          severity: "confirmed",
          category: "c2pa",
          source: "ISOBMFF meta box",
          summary: "C2PA provenance reference inside ISOBMFF meta",
          detail: cleanSnippet(metaText),
        });
      }
    }
    pos += size;
  }

  return { iccProfilePresent, findings };
}

function stripIsobmff(bytes: Uint8Array, format: ImageFormat): StripResult {
  const out = new Uint8Array(bytes);
  const actions: string[] = [];
  let requiresRebuildForRemainingMeta = false;
  let pos = 0;

  while (pos + 8 <= out.length) {
    let size = readU32BE(out, pos);
    const type = readAscii(out, pos + 4, 4);
    let headerSize = 8;
    if (size === 1) {
      if (pos + 16 > out.length) break;
      const hi = readU32BE(out, pos + 8);
      const lo = readU32BE(out, pos + 12);
      size = hi * 0x100000000 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = out.length - pos;
    }
    if (size < headerSize || pos + size > out.length) break;

    if (type === "jumb") {
      out.set(textEncoder.encode("free"), pos + 4);
      out.fill(0, pos + headerSize, pos + size);
      actions.push(`Zeroed ISOBMFF jumb box (${size} bytes)`);
    } else if (type === "uuid" && size >= headerSize + 16) {
      const uuidHex = toHex(out.subarray(pos + headerSize, pos + headerSize + 16));
      if (uuidHex === C2PA_UUID_HEX || uuidHex === XMP_UUID_HEX) {
        out.set(textEncoder.encode("free"), pos + 4);
        out.fill(0, pos + headerSize, pos + size);
        actions.push(`Zeroed ISOBMFF ${uuidHex === C2PA_UUID_HEX ? "C2PA" : "XMP"} uuid box (${size} bytes)`);
      }
    } else if (type === "meta") {
      const metaText = decodeReadableText(out.subarray(pos + headerSize, pos + size));
      if (metaText.includes("Exif") || metaText.includes("application/rdf+xml") || metaText.includes("xmpmeta") || C2PA_PATTERNS.some((r) => r.test(metaText))) {
        requiresRebuildForRemainingMeta = true;
      }
    }
    pos += size;
  }

  return {
    bytes: out,
    format,
    actions,
    changed: actions.length > 0,
    requiresRebuildForRemainingMeta,
  };
}

const TIFF_META_TAGS = new Map<number, { name: string; category: FindingCategory }>([
  [270, { name: "ImageDescription", category: "exif" }],
  [305, { name: "Software", category: "exif" }],
  [315, { name: "Artist", category: "exif" }],
  [700, { name: "XMP (XMLPacket)", category: "xmp" }],
  [33432, { name: "Copyright", category: "exif" }],
  [33723, { name: "IPTC (RichTIFFIPTC)", category: "iptc" }],
  [34377, { name: "Photoshop IRB", category: "iptc" }],
  [34665, { name: "ExifIFD", category: "exif" }],
  [34853, { name: "GPSInfoIFD", category: "exif" }],
  [37500, { name: "MakerNote", category: "exif" }],
  [37724, { name: "ImageSourceData", category: "iptc" }],
]);

const TIFF_TYPE_SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

function inspectTiff(bytes: Uint8Array): Partial<ImageInspectReport> {
  const findings: WatermarkFinding[] = [];
  if (bytes.length < 8) return { findings };
  const le = readAscii(bytes, 0, 2) === "II";
  const u16 = (off: number) => (le ? readU16LE(bytes, off) : readU16BE(bytes, off));
  const u32 = (off: number) => (le ? readU32LE(bytes, off) : readU32BE(bytes, off));
  const magic = u16(2);
  let width: number | undefined;
  let height: number | undefined;
  let orientation: number | undefined;
  let iccProfilePresent = false;

  if (magic !== 42) {
    const txt = decodeReadableText(bytes.subarray(0, Math.min(bytes.length, 65536)));
    if (C2PA_PATTERNS.some((r) => r.test(txt)) || AI_PATTERNS.some((p) => p.pattern.test(txt))) {
      pushTextSignalFindings(findings, "BigTIFF metadata", txt, "exif", "BigTIFF embedded metadata");
    }
    return { findings };
  }

  const ifd0 = u32(4);
  if (ifd0 > 0 && ifd0 + 2 <= bytes.length) {
    const count = u16(ifd0);
    for (let i = 0; i < count; i++) {
      const entry = ifd0 + 2 + i * 12;
      if (entry + 12 > bytes.length) break;
      const tag = u16(entry);
      const type = u16(entry + 2);
      const cnt = u32(entry + 4);
      const valOrOffset = u32(entry + 8);
      if (tag === 256) width = type === 3 ? u16(entry + 8) : valOrOffset;
      if (tag === 257) height = type === 3 ? u16(entry + 8) : valOrOffset;
      if (tag === 274) orientation = u16(entry + 8);
      if (tag === 34675) iccProfilePresent = true;

      const meta = TIFF_META_TAGS.get(tag);
      if (meta) {
        const totalBytes = (TIFF_TYPE_SIZES[type] ?? 1) * cnt;
        let payloadText = "";
        if (tag !== 34665 && tag !== 34853) {
          if (totalBytes <= 4) {
            payloadText = decodeReadableText(bytes.subarray(entry + 8, entry + 8 + totalBytes));
          } else if (valOrOffset + totalBytes <= bytes.length) {
            payloadText = decodeReadableText(bytes.subarray(valOrOffset, valOrOffset + Math.min(totalBytes, 8192)));
          }
        }
        if (payloadText) {
          pushTextSignalFindings(findings, `TIFF IFD0:${meta.name}`, payloadText, meta.category, `TIFF ${meta.name} tag`);
        } else {
          findings.push({
            id: `tiff-${tag}-${findings.length}`,
            severity: "informational",
            category: meta.category,
            source: `TIFF IFD0:${meta.name}`,
            summary: `TIFF ${meta.name} metadata pointer`,
          });
        }
      }
    }
  }

  return { width, height, orientation, iccProfilePresent, findings };
}

function stripTiff(bytes: Uint8Array, options?: StripOptions): StripResult {
  if (bytes.length < 8) return { bytes, format: "tiff", actions: [], changed: false, requiresRebuildForRemainingMeta: false };
  const le = readAscii(bytes, 0, 2) === "II";
  const u16 = (b: Uint8Array, off: number) => (le ? readU16LE(b, off) : readU16BE(b, off));
  const u32 = (b: Uint8Array, off: number) => (le ? readU32LE(b, off) : readU32BE(b, off));
  const setU16 = (b: Uint8Array, off: number, val: number) => {
    if (le) { b[off] = val & 0xff; b[off + 1] = (val >>> 8) & 0xff; }
    else { b[off] = (val >>> 8) & 0xff; b[off + 1] = val & 0xff; }
  };
  if (u16(bytes, 2) !== 42) {
    return { bytes, format: "tiff", actions: [], changed: false, requiresRebuildForRemainingMeta: true };
  }

  const out = new Uint8Array(bytes);
  const actions: string[] = [];
  const ifd0 = u32(out, 4);
  if (ifd0 <= 0 || ifd0 + 2 > out.length) {
    return { bytes: out, format: "tiff", actions, changed: false, requiresRebuildForRemainingMeta: false };
  }

  const count = u16(out, ifd0);
  const keptEntries: Uint8Array[] = [];
  for (let i = 0; i < count; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > out.length) break;
    const tag = u16(out, entry);
    const type = u16(out, entry + 2);
    const cnt = u32(out, entry + 4);
    const valOrOffset = u32(out, entry + 8);
    const dropIcc = tag === 34675 && Boolean(options?.stripIccProfile);
    const meta = TIFF_META_TAGS.get(tag);

    if (meta || dropIcc) {
      const totalBytes = (TIFF_TYPE_SIZES[type] ?? 1) * cnt;
      if (tag !== 34665 && tag !== 34853 && totalBytes > 4 && valOrOffset > 0 && valOrOffset + totalBytes <= out.length) {
        out.fill(0, valOrOffset, valOrOffset + totalBytes);
      }
      actions.push(`Removed TIFF ${meta?.name ?? "ICC"} tag (${tag})`);
    } else {
      keptEntries.push(out.slice(entry, entry + 12));
    }
  }

  if (actions.length > 0) {
    const nextIfdOffset = out.subarray(ifd0 + 2 + count * 12, ifd0 + 2 + count * 12 + 4);
    setU16(out, ifd0, keptEntries.length);
    for (let i = 0; i < keptEntries.length; i++) {
      out.set(keptEntries[i], ifd0 + 2 + i * 12);
    }
    const newNextPos = ifd0 + 2 + keptEntries.length * 12;
    if (nextIfdOffset.length === 4) out.set(nextIfdOffset, newNextPos);
    const clearedStart = newNextPos + 4;
    const oldEnd = ifd0 + 2 + count * 12 + 4;
    if (clearedStart < oldEnd && oldEnd <= out.length) out.fill(0, clearedStart, oldEnd);
  }

  return {
    bytes: out,
    format: "tiff",
    actions,
    changed: actions.length > 0,
    requiresRebuildForRemainingMeta: false,
  };
}

function findTagBlocks(text: string, openTag: string, closeTag: string): { start: number; end: number; content: string }[] {
  const lower = text.toLowerCase();
  const openNeedle = `<${openTag.toLowerCase()}`;
  const closeNeedle = `</${closeTag.toLowerCase()}>`;
  const results: { start: number; end: number; content: string }[] = [];
  let cursor = 0;

  while (cursor < lower.length) {
    const start = lower.indexOf(openNeedle, cursor);
    if (start < 0) break;
    const nextChar = lower[start + openNeedle.length];
    if (nextChar !== ">" && nextChar !== " " && nextChar !== "\t" && nextChar !== "\n" && nextChar !== "\r" && nextChar !== "/") {
      cursor = start + openNeedle.length;
      continue;
    }
    const tagClose = lower.indexOf(">", start);
    if (tagClose < 0) break;
    if (lower[tagClose - 1] === "/") {
      results.push({ start, end: tagClose + 1, content: text.slice(start, tagClose + 1) });
      cursor = tagClose + 1;
      continue;
    }
    const endTag = lower.indexOf(closeNeedle, tagClose + 1);
    if (endTag < 0) break;
    const end = endTag + closeNeedle.length;
    results.push({ start, end, content: text.slice(start, end) });
    cursor = end;
  }
  return results;
}

function findComments(text: string): { start: number; end: number; content: string }[] {
  const results: { start: number; end: number; content: string }[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const start = text.indexOf("<!--", cursor);
    if (start < 0) break;
    const endIdx = text.indexOf("-->", start + 4);
    if (endIdx < 0) break;
    const end = endIdx + 3;
    results.push({ start, end, content: text.slice(start, end) });
    cursor = end;
  }
  return results;
}

function extractSvgDataUris(svg: string): { start: number; end: number; mime: string; b64: string }[] {
  const results: { start: number; end: number; mime: string; b64: string }[] = [];
  const prefix = "data:image/";
  let cursor = 0;
  while (cursor < svg.length) {
    const start = svg.indexOf(prefix, cursor);
    if (start < 0) break;
    const b64Marker = svg.indexOf(";base64,", start + prefix.length);
    if (b64Marker < 0 || b64Marker - start > 32) {
      cursor = start + prefix.length;
      continue;
    }
    const mime = `image/${svg.slice(start + prefix.length, b64Marker).toLowerCase()}`;
    let end = b64Marker + 8;
    while (end < svg.length) {
      const ch = svg.charCodeAt(end);
      if (ch === 34 || ch === 39 || ch === 41 || ch === 60 || ch === 62 || ch <= 32) break;
      end++;
    }
    results.push({ start, end, mime, b64: svg.slice(b64Marker + 8, end) });
    cursor = end;
  }
  return results;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function inspectSvg(bytes: Uint8Array, options?: StripOptions): Partial<ImageInspectReport> {
  const text = utf8Decoder.decode(bytes);
  const findings: WatermarkFinding[] = [];

  for (const tag of ["metadata", "x:xmpmeta", "rdf:RDF"]) {
    for (const block of findTagBlocks(text, tag, tag)) {
      pushTextSignalFindings(findings, `SVG <${tag}>`, block.content, "svg_metadata", `SVG <${tag}> metadata block`);
    }
  }
  for (const comment of findComments(text)) {
    const { hasC2pa, aiLabels } = classifyTextSignals(comment.content);
    if (hasC2pa || aiLabels.length > 0) {
      pushTextSignalFindings(findings, "SVG comment", comment.content, "comment", "AI/C2PA XML comment in SVG");
    }
  }
  if (/<!DOCTYPE\b|<!ENTITY\b/i.test(text)) {
    findings.push({
      id: `svg-doctype-${findings.length}`,
      severity: "informational",
      category: "svg_metadata",
      source: "SVG DTD/ENTITY",
      summary: "XML DOCTYPE/ENTITY declaration present",
    });
  }
  const dataAiMatches = text.match(/\bdata-ai[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*')/gi);
  if (dataAiMatches) {
    for (const attr of dataAiMatches) {
      pushTextSignalFindings(findings, "SVG data-ai* attribute", attr, "ai_provenance", "AI provenance data attribute in SVG");
    }
  }
  for (const uri of extractSvgDataUris(text)) {
    try {
      const innerBytes = base64ToBytes(uri.b64);
      const innerReport = inspectImage(innerBytes, undefined, options);
      for (const f of innerReport.findings) {
        findings.push({ ...f, id: `svg-embedded-${findings.length}`, source: `SVG embedded ${uri.mime} → ${f.source}` });
      }
    } catch {
      continue;
    }
  }

  return { iccProfilePresent: false, findings };
}

function stripSvg(bytes: Uint8Array, options?: StripOptions): StripResult {
  let text = utf8Decoder.decode(bytes);
  const actions: string[] = [];

  for (const tag of ["metadata", "x:xmpmeta", "rdf:RDF"]) {
    const blocks = findTagBlocks(text, tag, tag);
    if (blocks.length > 0) {
      for (let i = blocks.length - 1; i >= 0; i--) {
        text = text.slice(0, blocks[i].start) + text.slice(blocks[i].end);
      }
      actions.push(`Removed ${blocks.length} SVG <${tag}> block(s)`);
    }
  }

  const comments = findComments(text);
  let removedComments = 0;
  for (let i = comments.length - 1; i >= 0; i--) {
    const { hasC2pa, aiLabels } = classifyTextSignals(comments[i].content);
    if (hasC2pa || aiLabels.length > 0) {
      text = text.slice(0, comments[i].start) + text.slice(comments[i].end);
      removedComments++;
    }
  }
  if (removedComments > 0) actions.push(`Removed ${removedComments} AI/C2PA XML comment(s)`);

  const beforeDoctype = text;
  text = text.replace(/<!DOCTYPE\b[^>]*>|<!ENTITY\b[^>]*>/gi, "");
  if (text !== beforeDoctype) actions.push("Stripped SVG DOCTYPE/ENTITY declarations");

  const beforeAttr = text;
  text = text.replace(/\s+data-ai[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
  if (text !== beforeAttr) actions.push("Removed data-ai* provenance attributes");

  const uris = extractSvgDataUris(text);
  let cleanedUris = 0;
  for (let i = uris.length - 1; i >= 0; i--) {
    try {
      const innerBytes = base64ToBytes(uris[i].b64);
      const stripped = options?.stripRasterDataUri
        ? options.stripRasterDataUri(innerBytes, uris[i].mime)
        : stripImageContainer(innerBytes, undefined, options).bytes;
      if (stripped && stripped.length !== innerBytes.length) {
        const replacement = `data:${uris[i].mime};base64,${bytesToBase64(stripped)}`;
        text = text.slice(0, uris[i].start) + replacement + text.slice(uris[i].end);
        cleanedUris++;
      }
    } catch {
      continue;
    }
  }
  if (cleanedUris > 0) actions.push(`Cleaned metadata in ${cleanedUris} embedded raster data URI(s)`);

  return {
    bytes: textEncoder.encode(text),
    format: "svg",
    actions,
    changed: actions.length > 0,
    requiresRebuildForRemainingMeta: false,
  };
}

export function inspectImage(bytes: Uint8Array, fileName?: string, options?: StripOptions): ImageInspectReport {
  const format = detectImageFormat(bytes, fileName);
  let partial: Partial<ImageInspectReport> = {};

  switch (format) {
    case "png": partial = inspectPng(bytes, options); break;
    case "jpeg": partial = inspectJpeg(bytes); break;
    case "webp": partial = inspectWebp(bytes); break;
    case "gif": partial = inspectGif(bytes); break;
    case "bmp": partial = inspectBmp(bytes); break;
    case "avif":
    case "heic": partial = inspectIsobmff(bytes); break;
    case "tiff": partial = inspectTiff(bytes); break;
    case "svg": partial = inspectSvg(bytes, options); break;
    default: partial = { findings: [] }; break;
  }

  const findings = partial.findings ?? [];
  const hasC2pa = findings.some((f) => f.category === "c2pa");
  const hasAiSignals = findings.some((f) => f.category === "ai_provenance" || f.severity === "confirmed" || f.severity === "probable");
  const hasMetadata = findings.length > 0;

  return {
    format,
    mimeType: formatMimeType(format),
    byteLength: bytes.length,
    width: partial.width,
    height: partial.height,
    orientation: partial.orientation,
    hasC2pa,
    hasAiSignals,
    hasMetadata,
    suspicious: hasC2pa || hasAiSignals,
    iccProfilePresent: partial.iccProfilePresent ?? false,
    findings,
  };
}

export function stripImageContainer(bytes: Uint8Array, fileName?: string, options?: StripOptions): StripResult {
  const format = detectImageFormat(bytes, fileName);
  switch (format) {
    case "png": return stripPng(bytes, options);
    case "jpeg": return stripJpeg(bytes, options);
    case "webp": return stripWebp(bytes, options);
    case "gif": return stripGif(bytes);
    case "bmp": return stripBmp(bytes);
    case "avif":
    case "heic": return stripIsobmff(bytes, format);
    case "tiff": return stripTiff(bytes, options);
    case "svg": return stripSvg(bytes, options);
    default:
      return { bytes, format: "unknown", actions: [], changed: false, requiresRebuildForRemainingMeta: false };
  }
}
