import "server-only";
import { inflateSync } from "node:zlib";
import sharp, { type Sharp } from "sharp";
import {
  formatExtension,
  formatMimeType,
  inspectImage,
  stripImageContainer,
  type ImageFormat,
  type ImageInspectReport,
} from "./image-watermark";

export type CleanMode = "metadata" | "rebuild" | "pixel";

export type CleanImageOptions = {
  mode?: CleanMode;
  stripIccProfile?: boolean;
  autoOrient?: boolean;
  pixelIntensity?: number;
};

export type CleanImageResult = {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  modeApplied: CleanMode;
  actions: string[];
  reportBefore: ImageInspectReport;
  reportAfter: ImageInspectReport;
  pixelPerturbed: boolean;
  residualRiskNote: string;
};

const MAX_ZLIB_BYTES = 1024 * 1024;

const DCT_COS = (() => {
  const table = new Float64Array(64);
  for (let u = 0; u < 8; u++) {
    for (let x = 0; x < 8; x++) {
      table[u * 8 + x] = Math.cos(((2 * x + 1) * u * Math.PI) / 16);
    }
  }
  return table;
})();

const DCT_ALPHA = Float64Array.from({ length: 8 }, (_, i) => (i === 0 ? Math.SQRT1_2 : 1));

function safeInflate(compressed: Uint8Array): Uint8Array | null {
  try {
    return new Uint8Array(inflateSync(compressed, { maxOutputLength: MAX_ZLIB_BYTES }));
  } catch {
    return null;
  }
}

export async function inspectImageServer(bytes: Uint8Array, fileName?: string): Promise<ImageInspectReport> {
  const report = inspectImage(bytes, fileName, { inflate: safeInflate });
  if (report.format === "unknown") return report;
  try {
    const meta = await sharp(Buffer.from(bytes), { limitInputPixels: 100_000_000 }).metadata();
    return {
      ...report,
      width: report.width ?? meta.width,
      height: report.height ?? meta.height,
      orientation: report.orientation ?? meta.orientation,
      iccProfilePresent: report.iccProfilePresent || Boolean(meta.icc),
    };
  } catch {
    return report;
  }
}

function buildOutputFileName(originalName: string, format: ImageFormat): string {
  const base = originalName.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "") || "image";
  const dot = base.lastIndexOf(".");
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = formatExtension(format);
  return `${stem}.cleaned.${ext}`;
}

async function encodeWithSharp(
  pipeline: Sharp,
  format: ImageFormat,
  keepIcc: boolean,
  jpegQuality = 95,
): Promise<{ bytes: Uint8Array; actualFormat: ImageFormat }> {
  const base = keepIcc ? pipeline.keepIccProfile() : pipeline;
  switch (format) {
    case "png": {
      const buf = await base.png({ compressionLevel: 9 }).toBuffer();
      return { bytes: new Uint8Array(buf), actualFormat: "png" };
    }
    case "jpeg": {
      const buf = await base.jpeg({ quality: jpegQuality, mozjpeg: true, chromaSubsampling: "4:2:0" }).toBuffer();
      return { bytes: new Uint8Array(buf), actualFormat: "jpeg" };
    }
    case "webp": {
      const buf = await base.webp({ quality: Math.min(95, jpegQuality), effort: 4 }).toBuffer();
      return { bytes: new Uint8Array(buf), actualFormat: "webp" };
    }
    case "avif":
    case "heic": {
      const buf = await base.avif({ quality: 88, effort: 4 }).toBuffer();
      return { bytes: new Uint8Array(buf), actualFormat: "avif" };
    }
    case "tiff": {
      const buf = await base.tiff({ compression: "lzw" }).toBuffer();
      return { bytes: new Uint8Array(buf), actualFormat: "tiff" };
    }
    case "gif": {
      const buf = await base.gif().toBuffer();
      return { bytes: new Uint8Array(buf), actualFormat: "gif" };
    }
    default: {
      const buf = await base.png({ compressionLevel: 9 }).toBuffer();
      return { bytes: new Uint8Array(buf), actualFormat: "png" };
    }
  }
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function nextRand(state: { s: number }): number {
  let x = state.s;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.s = x;
  return (x >>> 0) / 4294967296;
}

function applyGeometricWarp(
  src: Uint8Array,
  width: number,
  height: number,
  channels: number,
  intensity: number,
): Uint8Array {
  const dst = new Uint8Array(src.length);
  const cx = (width - 1) * 0.5;
  const cy = (height - 1) * 0.5;
  const maxR = Math.hypot(cx, cy) || 1;
  const waveAmp = 0.7 + intensity * 2.6;
  const barrel = 0.004 + intensity * 0.012;
  const angle = (0.25 + intensity * 0.85) * (Math.PI / 180);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const zoomOut = 1 - (0.008 + intensity * 0.022);

  for (let y = 0; y < height; y++) {
    const dy0 = y - cy;
    const waveX = waveAmp * Math.sin((2 * Math.PI * y) / Math.max(64, height * 0.42));
    for (let x = 0; x < width; x++) {
      const dx0 = x - cx;
      const rx = (dx0 * cosA + dy0 * sinA) * zoomOut;
      const ry = (-dx0 * sinA + dy0 * cosA) * zoomOut;
      const rNorm = Math.hypot(rx, ry) / maxR;
      const radialFactor = 1 + barrel * (rNorm * rNorm - 0.5);
      const waveY = waveAmp * Math.cos((2 * Math.PI * x) / Math.max(64, width * 0.45));

      let sx = cx + rx * radialFactor + waveX;
      let sy = cy + ry * radialFactor + waveY;
      if (sx < 0) sx = 0;
      else if (sx > width - 1) sx = width - 1;
      if (sy < 0) sy = 0;
      else if (sy > height - 1) sy = height - 1;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = x0 + 1 < width ? x0 + 1 : x0;
      const y1 = y0 + 1 < height ? y0 + 1 : y0;
      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * width + x0) * channels;
      const i10 = (y0 * width + x1) * channels;
      const i01 = (y1 * width + x0) * channels;
      const i11 = (y1 * width + x1) * channels;
      const outIdx = (y * width + x) * channels;

      for (let c = 0; c < channels; c++) {
        dst[outIdx + c] = clampByte(
          src[i00 + c] * w00 + src[i10 + c] * w10 + src[i01 + c] * w01 + src[i11 + c] * w11,
        );
      }
    }
  }
  return dst;
}

function applyEdgePreservingBilateral(
  src: Uint8Array,
  width: number,
  height: number,
  channels: number,
  intensity: number,
): Uint8Array {
  const dst = new Uint8Array(src);
  const sigmaRange = 14 + intensity * 28;
  const invTwoSigma2 = 1 / (2 * sigmaRange * sigmaRange);
  const colorCh = Math.min(3, channels);

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const centerIdx = (y * width + x) * channels;
      const cr = src[centerIdx];
      const cg = colorCh > 1 ? src[centerIdx + 1] : cr;
      const cb = colorCh > 2 ? src[centerIdx + 2] : cr;
      const centerLuma = 0.299 * cr + 0.587 * cg + 0.114 * cb;

      let sumW = 0;
      let acc0 = 0;
      let acc1 = 0;
      let acc2 = 0;

      for (let ky = -1; ky <= 1; ky++) {
        const rowOff = ((y + ky) * width + x) * channels;
        for (let kx = -1; kx <= 1; kx++) {
          const nIdx = rowOff + kx * channels;
          const nr = src[nIdx];
          const ng = colorCh > 1 ? src[nIdx + 1] : nr;
          const nb = colorCh > 2 ? src[nIdx + 2] : nr;
          const nLuma = 0.299 * nr + 0.587 * ng + 0.114 * nb;
          const diff = nLuma - centerLuma;
          const spatialW = kx === 0 && ky === 0 ? 1 : kx === 0 || ky === 0 ? 0.72 : 0.52;
          const w = spatialW * Math.exp(-(diff * diff) * invTwoSigma2);
          sumW += w;
          acc0 += nr * w;
          acc1 += ng * w;
          acc2 += nb * w;
        }
      }

      if (sumW > 0) {
        dst[centerIdx] = clampByte(acc0 / sumW);
        if (colorCh > 1) dst[centerIdx + 1] = clampByte(acc1 / sumW);
        if (colorCh > 2) dst[centerIdx + 2] = clampByte(acc2 / sumW);
      }
    }
  }
  return dst;
}

function applyDctSpectralScrub(
  buf: Uint8Array,
  width: number,
  height: number,
  channels: number,
  intensity: number,
) {
  const colorCh = Math.min(3, channels);
  const totalPixels = width * height;
  const yPlane = new Float64Array(totalPixels);
  const cbPlane = new Float64Array(totalPixels);
  const crPlane = new Float64Array(totalPixels);

  for (let i = 0; i < totalPixels; i++) {
    const p = i * channels;
    const r = buf[p];
    const g = colorCh > 1 ? buf[p + 1] : r;
    const b = colorCh > 2 ? buf[p + 2] : r;
    yPlane[i] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
    cbPlane[i] = -0.168736 * r - 0.331264 * g + 0.5 * b;
    crPlane[i] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }

  const block = new Float64Array(64);
  const temp = new Float64Array(64);
  const coeffs = new Float64Array(64);
  const randState = { s: 0x6d2b79f5 };
  const hfAtten = Math.max(0.55, 1 - intensity * 0.42);
  const jitterScale = 1.5 + intensity * 6.5;

  const scrubPlane = (plane: Float64Array, isChroma: boolean) => {
    const chromaFactor = isChroma ? 0.85 : 1;
    for (let by = 0; by + 8 <= height; by += 8) {
      for (let bx = 0; bx + 8 <= width; bx += 8) {
        for (let y = 0; y < 8; y++) {
          const rowBase = (by + y) * width + bx;
          for (let x = 0; x < 8; x++) {
            block[y * 8 + x] = plane[rowBase + x];
          }
        }

        for (let y = 0; y < 8; y++) {
          for (let u = 0; u < 8; u++) {
            let sum = 0;
            for (let x = 0; x < 8; x++) sum += block[y * 8 + x] * DCT_COS[u * 8 + x];
            temp[y * 8 + u] = sum * 0.5 * DCT_ALPHA[u];
          }
        }
        for (let v = 0; v < 8; v++) {
          for (let u = 0; u < 8; u++) {
            let sum = 0;
            for (let y = 0; y < 8; y++) sum += temp[y * 8 + u] * DCT_COS[v * 8 + y];
            coeffs[v * 8 + u] = sum * 0.5 * DCT_ALPHA[v];
          }
        }

        for (let v = 0; v < 8; v++) {
          for (let u = 0; u < 8; u++) {
            const freq = u + v;
            if (freq >= 3) {
              const idx = v * 8 + u;
              const bandWeight = Math.min(1, (freq - 2) / 6);
              const atten = (1 - (1 - hfAtten) * bandWeight) * chromaFactor;
              const noise = (nextRand(randState) - 0.5) * jitterScale * bandWeight;
              coeffs[idx] = coeffs[idx] * atten + noise;
            }
          }
        }

        for (let v = 0; v < 8; v++) {
          for (let x = 0; x < 8; x++) {
            let sum = 0;
            for (let u = 0; u < 8; u++) sum += DCT_ALPHA[u] * coeffs[v * 8 + u] * DCT_COS[u * 8 + x];
            temp[v * 8 + x] = sum * 0.5;
          }
        }
        for (let y = 0; y < 8; y++) {
          const rowBase = (by + y) * width + bx;
          for (let x = 0; x < 8; x++) {
            let sum = 0;
            for (let v = 0; v < 8; v++) sum += DCT_ALPHA[v] * temp[v * 8 + x] * DCT_COS[v * 8 + y];
            plane[rowBase + x] = sum * 0.5;
          }
        }
      }
    }
  };

  scrubPlane(yPlane, false);
  if (colorCh >= 3) {
    scrubPlane(cbPlane, true);
    scrubPlane(crPlane, true);
  }

  for (let i = 0; i < totalPixels; i++) {
    const p = i * channels;
    const yVal = yPlane[i] + 128;
    if (colorCh >= 3) {
      const cb = cbPlane[i];
      const cr = crPlane[i];
      buf[p] = clampByte(yVal + 1.402 * cr);
      buf[p + 1] = clampByte(yVal - 0.344136 * cb - 0.714136 * cr);
      buf[p + 2] = clampByte(yVal + 1.772 * cb);
    } else {
      buf[p] = clampByte(yVal);
    }
  }
}

async function applyPixelHygiene(
  bytes: Uint8Array,
  format: ImageFormat,
  intensity: number,
  keepIcc: boolean,
): Promise<{ bytes: Uint8Array; actualFormat: ImageFormat; actions: string[] }> {
  const clamped = Math.max(0.1, Math.min(0.7, intensity));
  const actions: string[] = [];

  const meta = await sharp(Buffer.from(bytes), { limitInputPixels: 100_000_000 }).metadata();
  if ((meta.pages ?? 1) > 1 && (format === "gif" || format === "webp")) {
    const animatedPipe = sharp(Buffer.from(bytes), { limitInputPixels: 100_000_000, animated: true }).rotate();
    const encoded = await encodeWithSharp(animatedPipe, format, keepIcc);
    const finalStrip = stripImageContainer(encoded.bytes, undefined, {
      stripIccProfile: !keepIcc,
      inflate: safeInflate,
    });
    actions.push(`Re-encoded animated ${encoded.actualFormat.toUpperCase()} frames without container metadata`);
    return { bytes: finalStrip.bytes, actualFormat: encoded.actualFormat, actions };
  }

  const oriented = sharp(Buffer.from(bytes), { limitInputPixels: 100_000_000 }).rotate();
  const { data, info } = await oriented.raw().toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const channels = info.channels;

  let working = applyGeometricWarp(new Uint8Array(data), w, h, channels, clamped);
  actions.push("Applied sub-pixel sinusoidal + radial geometric desynchronization");

  working = applyEdgePreservingBilateral(working, w, h, channels, clamped);
  actions.push("Applied edge-preserving bilateral carrier filter");

  applyDctSpectralScrub(working, w, h, channels, clamped);
  actions.push("Perturbed 8×8 YCbCr DCT mid/high-frequency spectral coefficients");

  const downScale = Math.max(0.68, 0.94 - clamped * 0.34);
  const midW = Math.max(16, Math.round(w * downScale));
  const midH = Math.max(16, Math.round(h * downScale));
  const cycleQ = Math.round(86 - clamped * 22);

  let alphaBuf: Buffer | null = null;
  let rgbInput: Uint8Array = working;
  let rgbChannels = channels;
  if (channels === 4) {
    const rgbOnly = new Uint8Array(w * h * 3);
    const alphaOnly = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      rgbOnly[i * 3] = working[i * 4];
      rgbOnly[i * 3 + 1] = working[i * 4 + 1];
      rgbOnly[i * 3 + 2] = working[i * 4 + 2];
      alphaOnly[i] = working[i * 4 + 3];
    }
    rgbInput = rgbOnly;
    rgbChannels = 3;
    alphaBuf = Buffer.from(alphaOnly);
  }

  const cycledBuf = await sharp(Buffer.from(rgbInput), { raw: { width: w, height: h, channels: rgbChannels } })
    .resize(midW, midH, { kernel: sharp.kernel.lanczos3 })
    .jpeg({ quality: cycleQ, chromaSubsampling: "4:2:0" })
    .toBuffer();

  let restoredPipe = sharp(cycledBuf)
    .resize(w, h, { kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.65 + clamped * 0.4 });
  if (alphaBuf) {
    restoredPipe = restoredPipe.joinChannel(alphaBuf, { raw: { width: w, height: h, channels: 1 } });
  }
  actions.push(`Ran multi-scale resample (${w}×${h} → ${midW}×${midH} → ${w}×${h}) & JPEG Q${cycleQ} quantization cycle`);

  const encoded = await encodeWithSharp(restoredPipe, format === "bmp" ? "png" : format, keepIcc, 94);
  const finalStrip = stripImageContainer(encoded.bytes, undefined, {
    stripIccProfile: !keepIcc,
    inflate: safeInflate,
  });
  actions.push(`Re-encoded clean ${encoded.actualFormat.toUpperCase()} without container metadata`);

  return {
    bytes: finalStrip.bytes,
    actualFormat: encoded.actualFormat,
    actions,
  };
}

export async function cleanImageServer(
  bytes: Uint8Array,
  originalName: string,
  options: CleanImageOptions = {},
): Promise<CleanImageResult> {
  const mode: CleanMode = options.mode ?? "metadata";
  const stripIccProfile = Boolean(options.stripIccProfile);
  const autoOrient = options.autoOrient ?? true;
  const pixelIntensity = options.pixelIntensity ?? 0.35;

  const reportBefore = await inspectImageServer(bytes, originalName);
  if (reportBefore.format === "unknown") {
    throw new Error("Unsupported image format. Upload a PNG, JPEG, WebP, AVIF, HEIC, GIF, BMP, TIFF, or SVG image.");
  }

  const format = reportBefore.format;
  const actions: string[] = [];
  let cleanedBytes: Uint8Array;
  let actualFormat: ImageFormat = format;
  let pixelPerturbed = false;

  if (format === "svg") {
    const strippedSvg = stripImageContainer(bytes, originalName, {
      stripIccProfile,
      inflate: safeInflate,
      stripRasterDataUri: (inner) => stripImageContainer(inner, undefined, { stripIccProfile, inflate: safeInflate }).bytes,
    });
    cleanedBytes = strippedSvg.bytes;
    actions.push(...strippedSvg.actions);
    if (actions.length === 0) actions.push("Verified SVG contains no metadata blocks or AI markers");
  } else if (mode === "metadata") {
    const needsOrientationBake = autoOrient && Boolean(reportBefore.orientation && reportBefore.orientation > 1);
    const containerPass = stripImageContainer(bytes, originalName, { stripIccProfile, inflate: safeInflate });

    if (needsOrientationBake || containerPass.requiresRebuildForRemainingMeta) {
      const pipe = sharp(Buffer.from(bytes), { limitInputPixels: 100_000_000, animated: format === "gif" || format === "webp" }).rotate();
      const rebuilt = await encodeWithSharp(pipe, format === "bmp" ? "png" : format, !stripIccProfile);
      const afterStrip = stripImageContainer(rebuilt.bytes, undefined, { stripIccProfile, inflate: safeInflate });
      cleanedBytes = afterStrip.bytes;
      actualFormat = rebuilt.actualFormat;
      if (needsOrientationBake) actions.push(`Baked EXIF orientation (${reportBefore.orientation}) into pixel data`);
      if (containerPass.requiresRebuildForRemainingMeta) actions.push(`Rebuilt ${format.toUpperCase()} container to purge embedded meta items`);
      actions.push(...containerPass.actions, ...afterStrip.actions);
    } else {
      cleanedBytes = containerPass.bytes;
      actions.push(...containerPass.actions);
      if (actions.length === 0) actions.push(`Verified ${format.toUpperCase()} container has no removable metadata chunks`);
    }
  } else if (mode === "rebuild") {
    const pipe = sharp(Buffer.from(bytes), { limitInputPixels: 100_000_000, animated: format === "gif" || format === "webp" }).rotate();
    const rebuilt = await encodeWithSharp(pipe, format === "bmp" ? "png" : format, !stripIccProfile);
    const afterStrip = stripImageContainer(rebuilt.bytes, undefined, { stripIccProfile, inflate: safeInflate });
    cleanedBytes = afterStrip.bytes;
    actualFormat = rebuilt.actualFormat;
    actions.push(`Decoded and rebuilt fresh ${actualFormat.toUpperCase()} pixels without metadata`);
    actions.push(...afterStrip.actions);
  } else {
    const hygiene = await applyPixelHygiene(bytes, format, pixelIntensity, !stripIccProfile);
    cleanedBytes = hygiene.bytes;
    actualFormat = hygiene.actualFormat;
    actions.push(...hygiene.actions);
    pixelPerturbed = true;
  }

  const outName = buildOutputFileName(originalName, actualFormat);
  const reportAfter = await inspectImageServer(cleanedBytes, outName);

  const residualRiskNote =
    format === "svg"
      ? "Hard-bound SVG metadata and embedded raster tags are verifiably removed. Vector geometry itself carries no pixel watermark."
      : pixelPerturbed
        ? "All metadata/C2PA is verifiably stripped and geometric + spectral DCT + multi-scale pixel scrubbing ran. Proprietary neural watermarks (e.g. SynthID) can still survive non-generative filtering at lower intensities; re-verify on the vendor checker or increase intensity."
        : "Only container metadata (C2PA, EXIF, XMP, IPTC, comments, PNG text) was stripped; pixel values are unchanged. Imperceptible pixel-domain watermarks like SynthID require SynthID / Pixel scrub mode.";

  return {
    bytes: cleanedBytes,
    fileName: outName,
    mimeType: formatMimeType(actualFormat),
    modeApplied: mode,
    actions,
    reportBefore,
    reportAfter,
    pixelPerturbed,
    residualRiskNote,
  };
}
