import { opaqueBounds, removeEdgeBackground, usesPhotoSampling } from "./pattern";
import { MAX_HEIGHT, MAX_WIDTH, type ConversionSettings, type Pattern, type PixelBuffer } from "./types";

// Automatic refinement for uploaded artwork, tuned for lettering. Text breaks up when its strokes are thinner than a
// stitch, so the chart is sized from the artwork's stroke width (the thinner strokes get about STROKE_CELLS stitches across)
// then shrunk until the whole design stays under MAX_STITCHES.
export const MAX_STITCHES = 10_000;
const STROKE_CELLS = 2.2;

export type ArtworkAnalysis = { text: boolean; strokeWidth: number; boundsWidth: number; boundsHeight: number; fill: number; colours: number };

// Ink is every opaque pixel left after removing a plain background.
export function analyzeArtwork(input: PixelBuffer): ArtworkAnalysis {
  const pixels = removeEdgeBackground(input), b = opaqueBounds(pixels), { width, data } = pixels;
  const ink = (x: number, y: number) => x >= b.left && y >= b.top && x < b.left + b.width && y < b.top + b.height && data[(y * width + x) * 4 + 3] > 128;
  let area = 0, edge = 0;
  const bins = new Map<number, number>();
  for (let y = b.top; y < b.top + b.height; y++) for (let x = b.left; x < b.left + b.width; x++) {
    if (!ink(x, y)) continue;
    area++;
    // Edge pixels are anti-aliased blends with the background, so only interior pixels say which colours are used.
    if (!ink(x - 1, y) || !ink(x + 1, y) || !ink(x, y - 1) || !ink(x, y + 1)) { edge++; continue; }
    const i = (y * width + x) * 4, key = ((data[i] >> 5) << 6) | ((data[i + 1] >> 5) << 3) | (data[i + 2] >> 5);
    bins.set(key, (bins.get(key) ?? 0) + 1);
  }
  // Colours that together cover 92% of the interior ink: lettering uses very few.
  let covered = 0, colours = 0;
  const interior = area - edge;
  for (const count of [...bins.values()].sort((p, q) => q - p)) { if (covered >= interior * 0.92) break; covered += count; colours++; }
  const strokeWidth = thinStroke(ink, b) || (edge ? (2 * area) / edge : b.width), fill = area / (b.width * b.height);
  // Lettering: thin strokes relative to the design, a sparse fill and a small palette.
  const text = area > 0 && strokeWidth / Math.max(b.width, b.height) < 0.06 && fill < 0.55 && colours <= 6;
  return { text, strokeWidth, boundsWidth: b.width, boundsHeight: b.height, fill, colours };
}

// Width of the thinner strokes (25th percentile), so hairlines in script lettering get sized for too, not just the
// bold strokes. A chamfer distance transform gives each ink pixel its distance to the background; along a stroke's
// centre line (a local maximum) twice that distance is the stroke's width.
function thinStroke(ink: (x: number, y: number) => boolean, b: { left: number; top: number; width: number; height: number }) {
  const w = b.width, h = b.height, d = new Float32Array(w * h), BIG = 1e6, D = Math.SQRT2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = ink(b.left + x, b.top + y) ? BIG : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (d[i]) d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (d[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
  }
  const ridge: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = d[y * w + x];
    if (v < 1) continue;
    let peak = true;
    for (let dy = -1; dy <= 1 && peak; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && at(x + dx, y + dy) > v) { peak = false; break; }
    if (peak) ridge.push(v * 2);
  }
  if (ridge.length < 20) return 0;
  ridge.sort((p, q) => p - q);
  return ridge[Math.floor(ridge.length * 0.25)];
}

// New photographic imports need enough stitches for facial and fabric detail. Keep
// their full frame and shading instead of inheriting lettering cleanup/background removal. Camera photos are usually
// processed vivid: matched as-is, skin turns orange and reads artificial in thread, so they match at 95% chroma (at
// 100% a vivid sky still jumps to electric-cyan 996). No midtone lift: the thread table already holds how floss looks.
export function photoImportSettings(input: PixelBuffer, base: ConversionSettings): ConversionSettings {
  if(!usesPhotoSampling(input,base.sampling))return {...base,autoColors:true};
  const maxWidth=Math.min(MAX_WIDTH,Math.floor(MAX_HEIGHT*input.width/input.height));
  const width=Math.max(12,Math.min(maxWidth,Math.max(base.width,Math.min(200,input.width))));
  return {...base,width,autoColors:true,removeBackground:false,crop:false,outlineBoost:0,photoChroma:base.photoChroma??((base.colorDistance??"oklab")==="oklab"?1.1:1)};
}

// Settings that keep every stroke legible; artwork that isn't lettering keeps its own width.
export function refinedSettings(analysis: ArtworkAnalysis, base: ConversionSettings): ConversionSettings {
  if (!analysis.text) return { ...base, autoColors: true };
  const width = Math.round(Math.max(24, Math.min(400, (analysis.boundsWidth / Math.max(1, analysis.strokeWidth)) * STROKE_CELLS)));
  // With background removal, use only the lettering colours. Otherwise include
  // the retained background in automatic colour matching.
  return { ...base, width, colors: Math.max(1, analysis.colours), autoColors: !base.removeBackground, outlineBoost: 0 };
}

export const stitchCount = (p: Pattern) => p.cells.reduce((n, c) => n + (c >= 0 ? 1 : 0), 0);

// Converts, then narrows the chart until it holds at most `max` stitches. Stitch count grows with the square of the
// width, so each retry scales the width by the square root of the overshoot.
export async function convertWithinBudget(pixels: PixelBuffer, settings: ConversionSettings, title: string, convert: (pixels: PixelBuffer, settings: ConversionSettings, title: string) => Promise<Pattern>, max = MAX_STITCHES) {
  let current = settings, pattern = await convert(pixels, current, title);
  // A fixed canvas (explicit height) is the user's requested size: never shrink it silently.
  if (settings.height !== undefined) return { pattern, settings: current };
  for (let attempt = 0; attempt < 6 && stitchCount(pattern) > max && current.width > 12; attempt++) {
    const width = Math.max(12, Math.floor(current.width * Math.sqrt(max / stitchCount(pattern)) * 0.98));
    if (width >= current.width) break;
    current = { ...current, width };
    pattern = await convert(pixels, current, title);
  }
  return { pattern, settings: current };
}
