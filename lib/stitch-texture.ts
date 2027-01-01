import { STITCH_TILE_RGBA, STITCH_TILE_WIDTH, STITCH_TILE_HEIGHT } from "./stitch-tile-data";
import { STITCH_PHOTO_RGBA, STITCH_PHOTO_WIDTH, STITCH_PHOTO_HEIGHT } from "./stitch-photo-data";
import { CLASSIC_RGBA, CLASSIC_WIDTH, CLASSIC_HEIGHT } from "./stitch-classic-data";
import type { Pattern } from "./types";

type Stroke = (x1: number, y1: number, x2: number, y2: number, width: number, rgb: [number, number, number]) => void;

// The real stitch as a light map: each thread pixel's brightness relative to the stitch's average (so re-colouring
// keeps the twist and shading and the stitch averages to its thread colour), and coverage (the photo's pale fabric
// gaps are see-through).
type StitchMap = { shade: Float32Array; alpha: Float32Array; width: number; height: number };
const stitchMaps = new Map<string, StitchMap>();
function loadStitchMap(rgba: string, width: number, height: number): StitchMap {
  let map = stitchMaps.get(rgba.slice(0, 64));
  if (map) return map;
  const bin = typeof atob !== "undefined" ? atob(rgba) : Buffer.from(rgba, "base64").toString("binary");
  const n = width * height, shade = new Float32Array(n), alpha = new Float32Array(n);
  let sum = 0, count = 0;
  for (let i = 0; i < n; i++) {
    const r = bin.charCodeAt(i * 4), g = bin.charCodeAt(i * 4 + 1), b = bin.charCodeAt(i * 4 + 2), max = Math.max(r, g, b);
    alpha[i] = Math.min(1, Math.max(0, ((max ? (max - Math.min(r, g, b)) / max : 0) - 0.08) / 0.17));
    shade[i] = 0.3 * r + 0.59 * g + 0.11 * b;
    if (alpha[i] > 0.9) { sum += shade[i]; count++; }
  }
  for (let i = 0; i < n; i++) shade[i] /= sum / Math.max(1, count);
  map = { shade, alpha, width, height };
  stitchMaps.set(rgba.slice(0, 64), map);
  return map;
}
// Small stitches (mockups, zoomed-out charts) use the listing-photo stitch, which carries the look of a real stitched
// piece at that scale; larger ones the close-up photographed stitch, which stays sharp when magnified.
export const PHOTO_STITCH_MAX = 28;
const getStitchMap = (size: number) => size <= PHOTO_STITCH_MAX ? loadStitchMap(STITCH_PHOTO_RGBA, STITCH_PHOTO_WIDTH, STITCH_PHOTO_HEIGHT) : loadStitchMap(STITCH_TILE_RGBA, STITCH_TILE_WIDTH, STITCH_TILE_HEIGHT);

// Flat views (blocks, chart squares) show a half stitch lighter, as only half the square is covered by thread.
export function chartRgb(t: { rgb: number[]; half?: boolean }): [number, number, number] {
  return (t.half ? t.rgb.map(v => Math.round(v * 0.55 + 255 * 0.45)) : t.rgb) as [number, number, number];
}
export const chartHex = (t: { rgb: number[]; half?: boolean; hex: string }) => t.half ? "#" + chartRgb(t).map(v => v.toString(16).padStart(2, "0")).join("") : t.hex;

// One stitch in thread colour `rgb`, `size` px square. `dense` (the default): stitches pulled tight and packed, as in
// a finished piece stitched with 3 strands; the photo's fabric gaps are filled with the thread in soft shadow, where
// neighbouring stitches meet, leaving only thin slits of fabric between them. `half`: keep only the bottom-left to top-right leg (a half stitch).
// Stitch style, remembered per browser: "solid" (the default: packed close-up stitches, no fabric showing), "gaps"
// (thin fabric slits between stitches) or "classic" (the original rendered stitch, with fabric holes at every corner).
// Every stitched preview reads it: editor, PDF, video, KDP and mockups.
export type StitchStyle = "gaps" | "solid" | "classic";
export const STITCH_STYLES: { id: StitchStyle; label: string }[] = [{ id: "gaps", label: "Gaps" }, { id: "solid", label: "Solid" }, { id: "classic", label: "Classic" }];
// v2: earlier saved choices (from when gaps was the default) reset to solid once.
const STYLE_KEY = "little-stitch-style-v2", styleListeners = new Set<() => void>();
let chosenStyle: StitchStyle | null = null;
// Servers (the MCP) set the style per request through a source of their own instead of browser storage.
let styleSource: (() => StitchStyle | undefined) | null = null;
export const setStitchStyleSource = (source: () => StitchStyle | undefined) => { styleSource = source; };
export function getStitchStyle(): StitchStyle {
  const sourced = styleSource?.();
  if (sourced) return sourced;
  if (chosenStyle) return chosenStyle;
  try { const v = typeof localStorage !== "undefined" ? localStorage.getItem(STYLE_KEY) : null; return v === "gaps" || v === "classic" ? v : "solid"; } catch { return "solid"; }
}
export function setStitchStyle(next: StitchStyle) {
  chosenStyle = next;
  try { localStorage.setItem(STYLE_KEY, next); } catch { /* the style is a convenience */ }
  styleListeners.forEach(listener => listener());
}
export function subscribeStitchStyle(listener: () => void) { styleListeners.add(listener); return () => { styleListeners.delete(listener); }; }

export function createTintedStitchCanvas(rgb: number[], size = STITCH_TILE_WIDTH, half = false, dense = true, style = getStitchStyle()): HTMLCanvasElement {
  if (style === "classic") return classicStitchCanvas(rgb, size, half);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!, image = ctx.createImageData(size, size), d = image.data, { shade, alpha, width: W, height: H } = getStitchMap(size);
  // Black floss is lifted a little so its twist still shows, as in photos.
  const base = rgb.map(v => Math.max(v, 34));
  // Pale threads get no added sheen: added white would wash their colour out.
  const dark = Math.max(0, 1 - (0.3 * base[0] + 0.59 * base[1] + 0.11 * base[2]) / 160);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (half && Math.abs((x + 0.5) / size + (y + 0.5) / size - 1) > 0.24) continue;
    // Bilinear sample, so large zooms stay smooth.
    const fx = Math.min(W - 1.001, Math.max(0, (x + 0.5) / size * W - 0.5)), fy = Math.min(H - 1.001, Math.max(0, (y + 0.5) / size * H - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, k = y0 * W + x0;
    const mix = (m: Float32Array) => (m[k] * (1 - tx) + m[k + 1] * tx) * (1 - ty) + (m[k + W] * (1 - tx) + m[k + W + 1] * tx) * ty;
    // Dense stitches still part where neighbours meet: a lens-shaped slit of fabric at the top and bottom middle, a slim
    // notch at the sides and a rounded cut at each corner hole, each with a shadowed rim. Half lenses here join the neighbour's into whole ones.
    const u = (x + 0.5) / size, v = (y + 0.5) / size, edge = 1.5 / size;
    const cu = Math.min(u, 1 - u), cv = Math.min(v, 1 - v);
    const lens = Math.min(Math.hypot((u - 0.5) / 0.15, cv / 0.045), Math.hypot(cu / 0.025, (v - 0.5) / 0.1), Math.hypot(cu, cv) / 0.04);
    const slits = dense && style === "gaps", gap = slits ? Math.min(1, Math.max(0, (lens - 1) / (edge * 8))) : 1, rim = slits ? 0.7 + 0.3 * Math.min(1, Math.max(0, (lens - 1) / 0.6)) : 1;
    const s = mix(shade), a0 = mix(alpha), a = dense ? (0.92 + 0.08 * a0) * gap : a0;
    const t = (dense ? a0 * Math.min(s, 1.05 + 0.15 * a0) + (1 - a0) * 0.82 : s) * rim, o = (y * size + x) * 4;
    // Shade in proportion, plus a little added light on the brightest twists so dark threads still show sheen.
    // Highlights scale all channels together rather than clip one, so a pale thread keeps its hue.
    const add = Math.max(0, t - 1.1) * 90 * dark, lit = base.map(b => b * t + add), fit = Math.min(1, 255 / Math.max(...lit));
    for (let c = 0; c < 3; c++) d[o + c] = lit[c] * fit;
    d[o + 3] = Math.round(a * 255);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// The original stitch (style "classic"): a 64px rendered template holding shading (R), sheen (G) and coverage (A).
let classicTemplate: Uint8Array | null = null, classicStats: { diffuse: number; shine: number; coverage: number } | null = null;
const SHINE = 0.18;
function classicStitchCanvas(rgb: number[], size: number, half: boolean): HTMLCanvasElement {
  const W = CLASSIC_WIDTH, H = CLASSIC_HEIGHT;
  if (!classicTemplate) {
    const bin = typeof atob !== "undefined" ? atob(CLASSIC_RGBA) : Buffer.from(CLASSIC_RGBA, "base64").toString("binary");
    classicTemplate = Uint8Array.from(bin, ch => ch.charCodeAt(0));
    let cov = 0, d = 0, sp = 0;
    for (let i = 0; i < W * H; i++) { const a = classicTemplate[i * 4 + 3] / 255; if (!a) continue; const sh = classicTemplate[i * 4 + 1] / 255; cov += a; d += (classicTemplate[i * 4] / 128) * (1 - sh * 0.35) * a; sp += 255 * sh * SHINE * a; }
    classicStats = { diffuse: d / cov, shine: sp / cov, coverage: cov / (W * H) };
  }
  const t = classicTemplate, { diffuse: D, shine: SP, coverage: COV } = classicStats!;
  // Calibrated so the stitch as a whole (shine, shading, fabric showing) averages to its thread colour, with colour
  // pushed richer (more saturated, darks kept deep) so the sheen and fabric holes don't wash it out.
  const grey = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  const eff = rgb.map(v => { let c = grey + (v - grey) * 1.02; c = Math.min(255, Math.max(0, 128 + (c - 128) * 1.12)); return Math.max(0, (c - (1 - COV) * 255 - COV * SP) / (COV * D)); });
  const off = document.createElement("canvas");
  off.width = W; off.height = H;
  const octx = off.getContext("2d")!, img = octx.createImageData(W, H), data = img.data;
  for (let i = 0; i < W * H; i++) {
    const p = i * 4, alpha = t[p + 3];
    if (!alpha) continue;
    if (half && Math.abs((i % W) + Math.floor(i / W) - (W - 1)) > W * 0.24) continue;
    const diffuse = t[p] / 128, specular = t[p + 1] / 255;
    for (let c = 0; c < 3; c++) data[p + c] = Math.min(255, Math.max(0, Math.round(eff[c] * diffuse * (1 - specular * 0.35) + 255 * specular * SHINE)));
    data[p + 3] = alpha;
  }
  octx.putImageData(img, 0, 0);
  if (size === W) return off;
  const canvas = document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  canvas.getContext("2d")!.drawImage(off, 0, 0, size, size);
  return canvas;
}

export const MAX_PDF_PREVIEW_EDGE = 2400;
export function previewRasterSize(width:number,height:number,tileSize:number) {
  const cell=Math.min(tileSize,MAX_PDF_PREVIEW_EDGE/Math.max(width,height));
  return {width:Math.max(1,Math.floor(width*cell)),height:Math.max(1,Math.floor(height*cell)),cell};
}

export function renderPatternStitchCanvas(
  p: Pattern,
  paletteRgb: [number, number, number][],
  tileSize: number,
  transparent = false,
  style = getStitchStyle(),
  // The close-up photographed stitch at any size, scaled down when the stitches are small.
  closeUp = style === "solid"
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const raster=previewRasterSize(p.width,p.height,tileSize);
  tileSize=raster.cell;
  canvas.width = raster.width;
  canvas.height = raster.height;
  const ctx = canvas.getContext("2d")!;
  if (!transparent) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const tiles = paletteRgb.map((rgb, i) => createTintedStitchCanvas(rgb, Math.max(closeUp ? PHOTO_STITCH_MAX + 1 : 1,Math.ceil(tileSize)), p.palette[i]?.half, true, style));
  for (let i = 0; i < p.cells.length; i++) {
    const c = p.cells[i];
    if (c < 0 || c >= tiles.length) continue;
    const x = (i % p.width) * tileSize;
    const y = Math.floor(i / p.width) * tileSize;
    ctx.drawImage(tiles[c], x, y, tileSize, tileSize);
  }
  // Transparent previews skip the Aida holes too, so only the stitched design remains.
  if (transparent) return canvas;

  // Holes show only where the fabric does: a corner touching any stitch is covered by thread.
  // Classic and gap stitches leave the corner holes open: holes drawn over every corner, stitched or not.
  const classic = style !== "solid", stitched = (x: number, y: number) => x >= 0 && y >= 0 && x < p.width && y < p.height && p.cells[y * p.width + x] >= 0;
  const pr = Math.max(1, tileSize * 0.065);
  const pDot = Math.max(0.6, tileSize * 0.038);
  for (let y = 0; y <= p.height; y++) {
    for (let x = 0; x <= p.width; x++) {
      if (!classic && stitched(x - 1, y - 1) || stitched(x, y - 1) || stitched(x - 1, y) || stitched(x, y)) continue;
      const cx = x * tileSize;
      const cy = y * tileSize;
      ctx.fillStyle = "rgba(30,20,15,0.20)";
      ctx.beginPath();
      ctx.arc(cx, cy, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(cx, cy, pDot, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return canvas;
}

export function stitchTexture(rgb: number[], stroke: Stroke, half = false) {
  const shade = (scale: number, light = 0) =>
    rgb.map(v => Math.max(0, Math.min(255, Math.round(v * scale + light)))) as [number, number, number];

  const arm1 = { x1: 0.08, y1: 0.92, x2: 0.92, y2: 0.08 };
  const arm2 = { x1: 0.08, y1: 0.08, x2: 0.92, y2: 0.92 };

  function drawArm(arm: { x1: number; y1: number; x2: number; y2: number }) {
    const dx = arm.x2 - arm.x1;
    const dy = arm.y2 - arm.y1;
    const len = Math.hypot(dx, dy);
    const nx = -dy / len;
    const ny = dx / len;

    stroke(arm.x1, arm.y1, arm.x2, arm.y2, 0.54, shade(0.82));

    const offsets = [-0.10, 0.10];
    for (const off of offsets) {
      const sx1 = arm.x1 + nx * off;
      const sy1 = arm.y1 + ny * off;
      const sx2 = arm.x2 + nx * off;
      const sy2 = arm.y2 + ny * off;

      stroke(sx1, sy1, sx2, sy2, 0.28, shade(1.0));
      const hOff = off - 0.02;
      const hx1 = arm.x1 + nx * hOff;
      const hy1 = arm.y1 + ny * hOff;
      const hx2 = arm.x2 + nx * hOff;
      const hy2 = arm.y2 + ny * hOff;
      stroke(hx1, hy1, hx2, hy2, 0.12, shade(1.16, 26));
      stroke(hx1, hy1, hx2, hy2, 0.05, shade(1.28, 48));
    }

    stroke(arm.x1, arm.y1, arm.x2, arm.y2, 0.05, shade(0.70));
  }

  drawArm(arm1);
  if (half) return;
  stroke(0.35, 0.65, 0.65, 0.35, 0.32, shade(0.55));
  drawArm(arm2);
}
