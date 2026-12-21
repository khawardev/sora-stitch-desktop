// Stitchfully-style conversion, one pure function per step (see engine.ts for caching and order):
//  1 initializeImage  trim, cap at 1200px, 1500 colours without dithering (strips JPEG noise)  [ImageMagick WASM]
//  2 findUsedThreads  full-DMC Floyd-Steinberg map → which threads the image uses, with pixel counts  [image-q]
//  3 resizeToGrid     Lanczos (configurable) resize to the stitch grid  [ImageMagick WASM]
//  4 reducePalette    weighted LAB k-means (CIEDE2000) → target thread count  [culori]
//  5 mapToPalette     final dithered mapping; transparent pixels stay unstitched  [image-q]
// ImageMagick must be initialised (initializeImageMagick) before steps 1 and 3 run.
import { DitherMethod, FilterType, ImageMagick, MagickColors, MagickFormat, MagickGeometry, MagickReadSettings, QuantizeSettings, type IMagickImage } from "@imagemagick/magick-wasm";
import { applyPaletteSync, utils, type ColorDistanceFormula, type ImageQuantization } from "image-q";
import { converter, differenceCiede2000, type Lab as CuloriLab } from "culori";
import standard from "./dmc-standard.json";
import type { PixelBuffer, Thread } from "../types";

export type DmcThread = Thread & { lab: [number, number, number] };
export type FlossCount = { floss: DmcThread; count: number };
export type ResizeFilter = keyof typeof FilterType;
// The commonly published DMC RGB table (the same one Stitchfully and most tools chart with), LAB precomputed with
// culori's converter("lab") (D50, what differenceCiede2000 compares in).
export const DMC_STANDARD = standard as DmcThread[];

const ciede2000 = differenceCiede2000();
const asLab = (lab: readonly number[]): CuloriLab => ({ mode: "lab", l: lab[0], a: lab[1], b: lab[2] });
const deltaE = (a: CuloriLab, b: CuloriLab) => ciede2000(a, b);
const toLab = converter("lab");
const labOfRgb = (rgb: readonly number[]): CuloriLab => toLab({ mode: "rgb", r: rgb[0] / 255, g: rgb[1] / 255, b: rgb[2] / 255 });

function readRgba<T>(px: PixelBuffer, fn: (image: IMagickImage) => T): T {
  return ImageMagick.read(new Uint8Array(px.data.buffer, px.data.byteOffset, px.data.byteLength), new MagickReadSettings({ format: MagickFormat.Rgba, width: px.width, height: px.height }), fn);
}
function writeRgba(image: IMagickImage): PixelBuffer {
  return image.write(MagickFormat.Rgba, data => ({ width: image.width, height: image.height, data: new Uint8ClampedArray(data) }));
}

// Step 1: `convert in -trim -resize 1200x1200> +dither -colors 1500 -rotate <angle>`. The `>` only shrinks: smaller
// uploads are not blown up before step 3 resamples them anyway.
export function initializeImage(px: PixelBuffer, rotate = 0): PixelBuffer {
  return readRgba(px, image => {
    image.trim();
    image.resize(Object.assign(new MagickGeometry(1200, 1200), { greater: true }));
    const q = new QuantizeSettings();
    q.colors = 1500; q.ditherMethod = DitherMethod.No;
    image.quantize(q);
    if (rotate % 360) { image.backgroundColor = MagickColors.Transparent; image.rotate(rotate); }
    return writeRgba(image);
  });
}

const paletteOf = (threads: readonly Thread[]) => {
  const palette = new utils.Palette(), index = new Map<number, number>();
  threads.forEach((t, i) => { const p = utils.Point.createByRGBA(t.rgb[0], t.rgb[1], t.rgb[2], 255); palette.add(p); index.set(p.uint32, i); });
  return { palette, index };
};

// image-q maps every pixel; transparent ones (alpha < 128) go in as white so they push no error into the design and are
// left out of the result (-1). The rest go in opaque, so partial alpha adds no error either.
export function applyThreads(px: PixelBuffer, threads: readonly Thread[], colorDistanceFormula: ColorDistanceFormula, imageQuantization: ImageQuantization): Int32Array {
  const data = new Uint8Array(px.data), clear = new Uint8Array(px.width * px.height);
  for (let i = 0; i < clear.length; i++) {
    if (data[i * 4 + 3] < 128) { clear[i] = 1; data.set([255, 255, 255, 255], i * 4); } else data[i * 4 + 3] = 255;
  }
  const { palette, index } = paletteOf(threads);
  const out = applyPaletteSync(utils.PointContainer.fromUint8Array(data, px.width, px.height), palette, { colorDistanceFormula, imageQuantization }).toUint32Array();
  const cells = new Int32Array(clear.length);
  for (let i = 0; i < cells.length; i++) cells[i] = clear[i] ? -1 : index.get(out[i])!;
  return cells;
}

// Step 2: threads the image actually uses (Floyd-Steinberg over the whole catalogue, BT.709), with pixel counts.
export function findUsedThreads(initialized: PixelBuffer, catalog: readonly DmcThread[]): FlossCount[] {
  const counts = new Array<number>(catalog.length).fill(0);
  for (const c of applyThreads(initialized, catalog, "euclidean-bt709", "floyd-steinberg")) if (c >= 0) counts[c]++;
  return catalog.map((floss, i) => ({ floss, count: counts[i] })).filter(f => f.count > 0).sort((a, b) => b.count - a.count);
}

// Step 3: resample to exactly width × height with an ImageMagick filter (Lanczos by default), never the canvas.
export function resizeToGrid(px: PixelBuffer, width: number, height: number, filter: ResizeFilter = "Lanczos"): PixelBuffer {
  return readRgba(px, image => {
    image.filterType = FilterType[filter];
    image.resize(Object.assign(new MagickGeometry(width, height), { ignoreAspectRatio: true }));
    return writeRgba(image);
  });
}

// mulberry32: k-means++ seeding stays reproducible, so the same settings always give the same chart.
function random(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Weighted k-means in LAB: k-means++ seeding (P ∝ ΔE00² × count), ≤ `iterations` rounds, stops once no point moves,
// CIEDE2000 assignment, count-weighted mean centroids. Returns centroids heaviest cluster first.
export function weightedKMeans(points: readonly CuloriLab[], weights: readonly number[], k: number, iterations = 20, seed = 0x5eed): CuloriLab[] {
  const n = points.length, rand = random(seed);
  if (n <= k) return points.map((p, i) => ({ p, w: weights[i] })).sort((a, b) => b.w - a.w).map(x => ({ ...x.p }));
  const centres: CuloriLab[] = [], dist = new Float64Array(n).fill(Infinity);
  while (centres.length < k) {
    let total = 0;
    const score = (i: number) => (centres.length ? dist[i] : 1) * weights[i];
    for (let i = 0; i < n; i++) total += score(i);
    if (total <= 0) break; // every remaining point already sits on a centre
    let r = rand() * total, pick = n - 1;
    for (let i = 0; i < n; i++) { r -= score(i); if (r <= 0) { pick = i; break; } }
    centres.push({ ...points[pick] });
    for (let i = 0; i < n; i++) { const d = deltaE(points[i], points[pick]); dist[i] = Math.min(dist[i], d * d); }
  }
  const assign = new Int32Array(n).fill(-1), mass = new Float64Array(centres.length);
  for (let it = 0; it < iterations; it++) {
    let moved = 0;
    for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < centres.length; c++) { const d = deltaE(points[i], centres[c]); if (d < bd) { bd = d; best = c; } }
      if (assign[i] !== best) { assign[i] = best; moved++; }
    }
    if (!moved) break;
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { const s = sums[assign[i]], w = weights[i]; s[0] += points[i].l * w; s[1] += points[i].a * w; s[2] += points[i].b * w; s[3] += w; }
    sums.forEach((s, c) => { if (s[3] > 0) centres[c] = { mode: "lab", l: s[0] / s[3], a: s[1] / s[3], b: s[2] / s[3] }; });
  }
  mass.fill(0);
  for (let i = 0; i < n; i++) mass[assign[i]] += weights[i];
  return centres.map((c, i) => ({ c, m: mass[i] })).sort((a, b) => b.m - a.m).map(x => x.c);
}

const byDistance = (target: CuloriLab, threads: readonly DmcThread[]) => threads.map(t => ({ t, d: deltaE(target, asLab(t.lab)) })).sort((a, b) => a.d - b.d).map(x => x.t);

// Step 4: pick `target` threads.
//  < 30: k-means over the cleaned image's unique colours; each centroid snaps to its nearest thread not yet taken.
//  ≥ 30: k-means over the used threads (weighted by pixel count); snaps within them, gaps filled by the most used.
export function reducePalette(initialized: PixelBuffer, used: readonly FlossCount[], catalog: readonly DmcThread[], target: number): DmcThread[] {
  const k = Math.max(1, Math.round(target));
  if (k >= 30) {
    if (used.length <= k) return used.map(u => u.floss);
    const centres = weightedKMeans(used.map(u => asLab(u.floss.lab)), used.map(u => u.count), k);
    const picked = new Set(centres.map(c => byDistance(c, used.map(u => u.floss))[0]));
    for (const u of used) { if (picked.size >= k) break; picked.add(u.floss); }
    return [...picked];
  }
  const histogram = new Map<number, number>(), { data } = initialized;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 128) { const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]; histogram.set(key, (histogram.get(key) ?? 0) + 1); }
  if (!histogram.size) return [];
  const keys = [...histogram.keys()].sort((a, b) => a - b);
  const centres = weightedKMeans(keys.map(key => labOfRgb([key >> 16, (key >> 8) & 255, key & 255])), keys.map(key => histogram.get(key)!), k);
  const ranked = centres.map(c => byDistance(c, catalog)), picked = new Set<DmcThread>();
  for (const list of ranked) { const t = list.find(t => !picked.has(t)); if (t) picked.add(t); }
  // Fewer centroids than k (a flat image): keep taking each centroid's next-closest thread in turn.
  for (let depth = 1; picked.size < k && depth < catalog.length; depth++) for (const list of ranked) { if (picked.size >= k) break; if (list[depth]) picked.add(list[depth]); }
  return [...picked];
}

// Step 5: final mapping of the grid onto the chosen threads, with the chosen metric and dithering.
export const mapToPalette = applyThreads;
