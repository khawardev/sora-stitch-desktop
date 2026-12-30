import type { PixelBuffer } from "./types";
// Border presets are shared with tapestry (used inside functions only: tapestry imports otsu from here).
import { sampleSquares, sharpen } from "./filet-sample";
import { framePanel, FRAME_STYLES, type FrameStyle, type TapestryPattern } from "./tapestry";

// Filet crochet: a grid of squares, each either an open mesh ("space": dc, ch 2) or a filled "block" (3 dc).
// One thread colour, so a chart is just which squares are filled. Rows are worked back and forth from the bottom:
// row 1 (odd rows) right to left, even rows left to right, as a right-handed crocheter reads a printed chart.
export type Terms = "US" | "UK";
export type FiletGauge = { thread: string; hook: string; squaresPerInch: number; rowsPerInch: number };
// cells: row-major from the TOP of the chart: 0 = space, 1 = block, 2 = lacet, 3 = bar. A lacet or bar spans 2 squares:
// a run of 2s (or 3s) in a row is read in pairs from its left end, so runs always have even length (normalizeCells).
// frame: the border preset (style, rows/columns it added per side, design squares it painted) so it can be swapped or removed.
export type FiletFrame = { style: FrameStyle; grow: number; painted: number[] };
export type FiletPattern = { format: "sorastitch-filet"; version: 1; title: string; width: number; height: number; cells: number[]; gauge: FiletGauge; terms: Terms; colour: string; notes: string; frame?: FiletFrame; preset?: FiletPresetId };
export const MAX_SQUARES = 400;

// Gauge presets (squares per inch), from published patterns: size 10 ≈ 4.5, size 20 ≈ 4.5, size 30 ≈ 5 squares/inch.
// Yarn squares come out a little taller than wide. Always approximate: the pattern tells the maker to swatch.
export const THREADS = [
  // ballYards: a typical ball/skein (size 10 ≈ 350 yd, size 20 ≈ 435, size 30 ≈ 560, size 3 ≈ 150, DK ≈ 245, worsted ≈ 120).
  { id: "30", thread: "Size 30 cotton thread", hook: "1.10 mm (US 11 steel)", squaresPerInch: 5, rowsPerInch: 5, ballYards: 560 },
  { id: "20", thread: "Size 20 cotton thread", hook: "1.40 mm (US 9 steel)", squaresPerInch: 4.5, rowsPerInch: 4.5, ballYards: 435 },
  // Size 10 matches the shop reference set: 1.75 mm hook, 18 meshes x 16 rows = 4" (filet rows are taller than wide).
  { id: "10", thread: "Size 10 crochet thread", hook: "1.75 mm steel hook", squaresPerInch: 4.5, rowsPerInch: 4, ballYards: 350 },
  { id: "3", thread: "Size 3 cotton thread", hook: "2.25 mm (US B-1)", squaresPerInch: 3, rowsPerInch: 3, ballYards: 150 },
  { id: "dk", thread: "DK cotton yarn", hook: "3.50 mm (US E-4)", squaresPerInch: 1.5, rowsPerInch: 1.4, ballYards: 245 },
  { id: "worsted", thread: "Worsted cotton yarn", hook: "5.00 mm (US H-8)", squaresPerInch: 1.2, rowsPerInch: 1.1, ballYards: 120 },
] as const;
export const DEFAULT_GAUGE: FiletGauge = (({ thread, hook, squaresPerInch, rowsPerInch }) => ({ thread, hook, squaresPerInch, rowsPerInch }))(THREADS[2]);
export const threadPreset = (id: string): FiletGauge => { const t = THREADS.find(t => t.id === id) ?? THREADS[2]; return { thread: t.thread, hook: t.hook, squaresPerInch: t.squaresPerInch, rowsPerInch: t.rowsPerInch }; };

export const DEFAULT_THREAD_COLOUR = "#f4efe4";
export function blankFilet(width: number, height: number, title = "Filet crochet pattern", gauge = DEFAULT_GAUGE): FiletPattern {
  const w = clampSize(width), h = clampSize(height);
  return { format: "sorastitch-filet", version: 1, title, width: w, height: h, cells: new Array(w * h).fill(0), gauge: { ...gauge }, terms: "US", colour: DEFAULT_THREAD_COLOUR, notes: "" };
}
const clampSize = (n: number) => Math.max(1, Math.min(MAX_SQUARES, Math.round(n) || 1));

// ---------- image → chart ----------
// pad: fit the whole picture inside the width × height chart (at the gauge's square shape) with open mesh around it;
// margin (with pad): open space on every side, as a fraction of the finished width.
export type FiletConvert = { width: number; height?: number; threshold?: number; invert?: boolean; cleanup?: boolean; crop?: boolean; pad?: boolean; margin?: number };

// ---------- project formats ----------
// Like the tapestry formats: shape, width and margin together. Rows come from the gauge so the FINISHED piece has the
// ratio. Wall Hanging matches the shop reference set (86 meshes; 3:5 gives 127 rows at size 10, reference 126).
export type FiletPresetId = "wall-hanging" | "table-runner" | "curtain" | "square";
export type FiletPreset = { id: FiletPresetId; label: string; blurb: string; ratio: { width: number; height: number }; width: number; margin: number };
export const FILET_PRESETS: FiletPreset[] = [
  { id: "wall-hanging", label: "Wall Hanging", blurb: "Portrait panel, like the shop's 86 x 126 charts.", ratio: { width: 3, height: 5 }, width: 86, margin: 0.06 },
  { id: "table-runner", label: "Table Runner", blurb: "Long, narrow strip worked end to end.", ratio: { width: 1, height: 3 }, width: 40, margin: 0.08 },
  { id: "curtain", label: "Curtain / Valance", blurb: "Wide, short panel for a window.", ratio: { width: 3, height: 1 }, width: 150, margin: 0.04 },
  { id: "square", label: "Square", blurb: "Pillow panel, square doily or framed piece.", ratio: { width: 1, height: 1 }, width: 80, margin: 0.06 },
];
export const getFiletPreset = (id: unknown) => FILET_PRESETS.find(p => p.id === id);
export const presetHeight = (width: number, ratio: FiletPreset["ratio"], g: Pick<FiletGauge, "squaresPerInch" | "rowsPerInch">) => clampSize(width * ratio.height / ratio.width * g.rowsPerInch / g.squaresPerInch);
export const filetPresetConvert = (pr: FiletPreset, g: FiletGauge, margins = true): Pick<FiletConvert, "width" | "height" | "pad" | "margin" | "crop"> =>
  ({ width: pr.width, height: presetHeight(pr.width, pr.ratio, g), pad: true, margin: margins ? pr.margin : 0, crop: margins });
// Luminance on white (transparent = white = open mesh).
function luminance(px: PixelBuffer) {
  const out = new Float32Array(px.width * px.height);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    const a = px.data[i + 3] / 255, l = 0.2126 * px.data[i] + 0.7152 * px.data[i + 1] + 0.0722 * px.data[i + 2];
    out[j] = l * a + 255 * (1 - a);
  }
  return out;
}
// Otsu's threshold over 0–255 values: the split that best separates dark and light.
export function otsu(values: ArrayLike<number>): number {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < values.length; i++) hist[Math.max(0, Math.min(255, Math.round(values[i])))]++;
  const total = values.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, from = 128, to = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break;
    sumB += i * hist[i]; const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) ** 2;
    // Every value in an empty stretch between dark and light splits equally well: take its middle.
    if (between > best) { best = between; from = to = i + 0.5; } else if (between === best) to = i + 0.5;
  }
  return (from + to) / 2;
}
// Height in rows that keeps the picture's proportions on this gauge (rows can be taller or shorter than squares are wide).
export const autoHeight = (width: number, aspect: number, gauge: FiletGauge) => clampSize(width / aspect * gauge.rowsPerInch / gauge.squaresPerInch);

export function convertToFilet(px: PixelBuffer, o: FiletConvert, base: Omit<FiletPattern, "width" | "height" | "cells">): FiletPattern & { threshold: number } {
  let lum = luminance(px), lw = px.width;
  let x0 = 0, y0 = 0, x1 = px.width, y1 = px.height;
  if (o.crop !== false) {
    let minX = px.width, minY = px.height, maxX = -1, maxY = -1;
    for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) if (lum[y * px.width + x] < 235) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    if (maxX >= 0) { x0 = minX; y0 = minY; x1 = maxX + 1; y1 = maxY + 1; }
  }
  let sw = x1 - x0, sh = y1 - y0;
  const width = clampSize(o.width), height = o.height ? clampSize(o.height) : autoHeight(width, sw / sh, base.gauge);
  if (o.pad) {
    // Centre the picture on white with the finished piece's proportions, margin d = m·W on every side (as tapestry).
    const aspect = (width / base.gauge.squaresPerInch) / (height / base.gauge.rowsPerInch), m = Math.max(0, Math.min(0.4, o.margin ?? 0));
    const pw = Math.round(1 / aspect - 2 * m > 0 ? Math.max(sw / (1 - 2 * m), sh / (1 / aspect - 2 * m)) : sw / (1 - 2 * m)), ph = Math.max(sh, Math.round(pw / aspect));
    const ox = Math.floor((pw - sw) / 2), oy = Math.floor((ph - sh) / 2), out = new Float32Array(pw * ph).fill(255);
    for (let y = 0; y < sh; y++) out.set(lum.subarray((y0 + y) * lw + x0, (y0 + y) * lw + x1), (oy + y) * pw + ox);
    lum = out; lw = pw; x0 = 0; y0 = 0; x1 = pw; y1 = ph; sw = pw; sh = ph;
  }
  // The part of the picture that becomes the chart, sampled into squares (lib/filet-sample.ts).
  const part = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) part.set(lum.subarray((y0 + y) * lw + x0, (y0 + y) * lw + x1), y * sw);
  const avg = sampleSquares({ data: part, width: sw, height: sh }, width, height);
  const threshold = o.threshold ?? otsu(avg);
  let cells: number[] = Array.from(sharpen(avg, width, height), v => (v < threshold) !== Boolean(o.invert) ? 1 : 0);
  if (o.cleanup !== false) cells = cleanupCells(cells, width, height);
  // A new chart starts without the old chart's border preset.
  const { frame: _old, ...rest } = base as FiletPattern; void _old;
  return { ...rest, width, height, cells, threshold: Math.round(threshold) };
}

// Squares that differ from all their neighbours (a lone block in mesh or a lone hole in solid) are flipped: they read as
// mistakes once crocheted.
// Lacets and bars are kept and count as open.
export function cleanupCells(cells: number[], width: number, height: number): number[] {
  const solid = (c: number) => c === 1 ? 1 : 0;
  return cells.map((v, i) => {
    if (v > 1) return v;
    const x = i % width, y = (i - x) / width, n = [x > 0 ? cells[i - 1] : null, x < width - 1 ? cells[i + 1] : null, y > 0 ? cells[i - width] : null, y < height - 1 ? cells[i + width] : null].filter(c => c !== null).map(solid);
    return n.length >= 2 && n.every(c => c !== v) ? 1 - v : v;
  });
}

// ---------- lacets and bars ----------
export const SPACE = 0, BLOCK = 1, LACET = 2, BAR = 3;
export type Stitch = "space" | "block" | "lacet" | "bar";
export const STITCHES: Stitch[] = ["space", "block", "lacet", "bar"];
// Per cell: 0 = a single square, 1 = left half of a lacet/bar, 2 = right half.
export function pairRoles(cells: ArrayLike<number>, width: number): Uint8Array {
  const roles = new Uint8Array(cells.length);
  for (let y = 0; y * width < cells.length; y++) {
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const v = x < width ? cells[y * width + x] : -1, prev = start >= 0 ? cells[y * width + start] : -1;
      if (start >= 0 && v === prev) continue;
      if (start >= 0 && prev > 1) for (let k = start; k + 1 < x; k += 2) { roles[y * width + k] = 1; roles[y * width + k + 1] = 2; }
      start = x;
    }
  }
  return roles;
}
// An odd leftover square of a lacet/bar run (after an edit split a pair) becomes a space.
export function normalizeCells(cells: number[], width: number): number[] {
  const roles = pairRoles(cells, width);
  return cells.map((v, i) => v > 1 && !roles[i] ? SPACE : v);
}
// Index of the left half of the pair holding square i (or i itself for a single square).
export const pairStart = (cells: ArrayLike<number>, width: number, i: number) => pairRoles(cells, width)[i] === 2 ? i - 1 : i;
// Places a lacet or bar on squares i and i+1 (same row), first clearing any pair they cut into.
export function placePair(cells: number[], width: number, i: number, value: 2 | 3): number[] {
  if (i % width === width - 1) throw new Error("A lacet or bar needs 2 squares: pick a square that is not in the last column.");
  const out = [...cells], roles = pairRoles(cells, width);
  for (const k of [i, i + 1]) if (roles[k]) { const a = roles[k] === 2 ? k - 1 : k; out[a] = out[a + 1] = SPACE; }
  out[i] = out[i + 1] = value;
  return out;
}
// After a free-hand edit (brush, paste): a newly painted lacet/bar square without a partner takes the square to its
// right (left in the last column) so a single click makes a whole pair; erased squares (-1) become spaces.
export function completePairs(before: ArrayLike<number>, after: number[], width: number): number[] {
  let out = after.map(c => c < 0 ? SPACE : c);
  for (let i = 0; i < out.length; i++) {
    if (out[i] < 2 || out[i] === before[i] || pairRoles(out, width)[i]) continue;
    out = placePair(out, width, i % width === width - 1 ? i - 1 : i, out[i] as 2 | 3);
  }
  return normalizeCells(out, width);
}

// ---------- edits ----------
// Ops use chart coordinates as printed: column 1 = left, row 1 = BOTTOM (the first row crocheted).
export type Rect = { x: number; row: number; w: number; h: number };
export type MirrorDirection = "left-to-right" | "right-to-left" | "bottom-to-top" | "top-to-bottom";
export type FiletOp =
  | { op: "set"; value: 0 | 1 | "toggle"; points?: [number, number][]; rect?: Rect }
  | { op: "pair"; kind: "lacet" | "bar"; points?: [number, number][]; rect?: Rect }
  | { op: "invert"; rect?: Rect }
  | { op: "mirror"; direction: MirrorDirection }
  | { op: "flip"; axis: "horizontal" | "vertical" }
  | { op: "border"; frame: number; margin: number }
  | { op: "frame"; style: FrameStyle; width: number }
  | { op: "unframe" }
  | { op: "cleanup" }
  | { op: "trim" };

export const indexOf = (p: Pick<FiletPattern, "width" | "height">, x: number, row: number) => (p.height - row) * p.width + (x - 1);
function rectCells(p: FiletPattern, r: Rect) {
  const out: number[] = [];
  for (let row = Math.max(1, r.row); row < Math.min(p.height + 1, r.row + r.h); row++) for (let x = Math.max(1, r.x); x < Math.min(p.width + 1, r.x + r.w); x++) out.push(indexOf(p, x, row));
  return out;
}
// Rings of `value` squares around the chart (margin = open mesh, frame = solid blocks).
export function padFilet(p: FiletPattern, n: number, value: 0 | 1): FiletPattern {
  if (n <= 0) return p;
  const width = p.width + 2 * n, height = p.height + 2 * n;
  if (width > MAX_SQUARES || height > MAX_SQUARES) throw new Error(`A filet chart can be at most ${MAX_SQUARES} squares on a side.`);
  const cells: number[] = new Array(width * height).fill(value);
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) cells[(y + n) * width + x + n] = p.cells[y * p.width + x];
  return { ...p, width, height, cells };
}
// Border preset (tapestry's styles): blocks are the band, open mesh the background; corner trims only fill open mesh.
function frameFilet(p: FiletPattern, style: FrameStyle, width: number): FiletPattern {
  if (!FRAME_STYLES.some(s => s.id === style)) throw new Error(`Unknown border style "${style}".`);
  const panel = { cells: p.cells, width: p.width, height: p.height, palette: [{ hex: "#ffffff" }, { hex: "#000000" }, { hex: "#000000" }, { hex: "#000000" }] } as unknown as TapestryPattern;
  try {
    const r = framePanel(panel, style, BLOCK, width);
    return { ...p, width: r.width, height: r.height, cells: r.cells, frame: r.frame as FiletFrame };
  } catch (e) { throw new Error(`A filet chart can be at most ${MAX_SQUARES} squares on a side: use a narrower border.`, { cause: e }); }
}
// Takes the border preset off: crops what it added and opens the corner squares it painted.
function unframeFilet(p: FiletPattern): FiletPattern {
  const { frame: fr, ...rest } = p;
  if (!fr) throw new Error("There is no border preset to remove.");
  const g = fr.grow, W = p.width - 2 * g, H = p.height - 2 * g, cells: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) cells.push(p.cells[(y + g) * p.width + x + g]);
  for (const i of fr.painted) cells[i] = SPACE;
  return { ...rest, width: W, height: H, cells };
}
// Removes outer rows and columns of open mesh around the design.
export function trimFilet(p: FiletPattern): FiletPattern {
  let minX = p.width, minY = p.height, maxX = -1, maxY = -1;
  p.cells.forEach((v, i) => { if (!v) return; const x = i % p.width, y = (i - x) / p.width; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); });
  if (maxX < 0) return p;
  const width = maxX - minX + 1, height = maxY - minY + 1, cells: number[] = [];
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) cells.push(p.cells[y * p.width + x]);
  return { ...p, width, height, cells };
}

export function applyFiletOps(input: FiletPattern, ops: FiletOp[]): FiletPattern {
  let p: FiletPattern = { ...input, cells: [...input.cells] };
  const at = ([x, row]: [number, number]) => {
    if (x < 1 || x > p.width || row < 1 || row > p.height) throw new Error(`Square (${x}, ${row}) is outside the ${p.width} × ${p.height} chart.`);
    return indexOf(p, x, row);
  };
  for (const o of ops) {
    const { width: W, height: H } = p;
    if (o.op === "set") for (const i of [...(o.points ?? []).map(at), ...(o.rect ? rectCells(p, o.rect) : [])]) p.cells[i] = o.value === "toggle" ? (p.cells[i] === BLOCK ? SPACE : BLOCK) : o.value;
    else if (o.op === "pair") {
      const value = o.kind === "lacet" ? LACET : BAR, starts = (o.points ?? []).map(at);
      if (o.rect) for (let row = Math.max(1, o.rect.row); row < Math.min(H + 1, o.rect.row + o.rect.h); row++) for (let x = Math.max(1, o.rect.x); x + 1 < Math.min(W + 1, o.rect.x + o.rect.w); x += 2) starts.push(indexOf(p, x, row));
      for (const i of starts) p.cells = placePair(p.cells, W, i, value);
    } else if (o.op === "invert") for (const i of o.rect ? rectCells(p, o.rect) : p.cells.keys()) { if (p.cells[i] < 2) p.cells[i] = 1 - p.cells[i]; }
    else if (o.op === "flip") p.cells = p.cells.map((_, i) => { const x = i % W, y = (i - x) / W; return o.axis === "horizontal" ? p.cells[y * W + (W - 1 - x)] : p.cells[(H - 1 - y) * W + x]; });
    else if (o.op === "mirror") {
      const src = [...p.cells];
      p.cells = src.map((v, i) => {
        const x = i % W, y = (i - x) / W, mx = W - 1 - x, my = H - 1 - y;
        // Copy the source half over the other half (the middle column/row stays).
        if (o.direction === "left-to-right") return x > mx ? src[y * W + mx] : v;
        if (o.direction === "right-to-left") return x < mx ? src[y * W + mx] : v;
        if (o.direction === "top-to-bottom") return y > my ? src[my * W + x] : v;
        return y < my ? src[my * W + x] : v;
      });
    } else if (o.op === "border") { p = padFilet(padFilet(p, Math.max(0, Math.round(o.margin)), 0), Math.max(0, Math.round(o.frame)), 1); delete p.frame; }
    // A second preset swaps the first instead of stacking on it.
    else if (o.op === "frame") p = frameFilet(p.frame ? unframeFilet(p) : p, o.style, Math.max(1, Math.min(20, Math.round(o.width))));
    else if (o.op === "unframe") p = unframeFilet(p);
    else if (o.op === "cleanup") p.cells = cleanupCells(p.cells, W, H);
    else if (o.op === "trim") { p = trimFilet(p); delete p.frame; }
    p.cells = normalizeCells(p.cells, p.width);
  }
  return p;
}

// ---------- counting and written instructions ----------
// count: squares for spaces and blocks, pairs (2 squares each) for lacets and bars.
export type Run = { stitch: Stitch; count: number };
// Row r (1 = bottom) in working order: odd rows right to left, even rows left to right.
export function rowRuns(p: Pick<FiletPattern, "width" | "height" | "cells">, row: number): { direction: "rtl" | "ltr"; runs: Run[] } {
  const y = p.height - row, direction = row % 2 ? "rtl" : "ltr", runs: Run[] = [];
  for (let k = 0; k < p.width; k++) {
    const v = p.cells[y * p.width + (direction === "rtl" ? p.width - 1 - k : k)], stitch = STITCHES[v] ?? "space", last = runs[runs.length - 1];
    if (last && last.stitch === stitch) last.count++; else runs.push({ stitch, count: 1 });
  }
  for (const r of runs) if (r.stitch === "lacet" || r.stitch === "bar") r.count = Math.ceil(r.count / 2);
  return { direction, runs };
}
// How each row's first square is made: Row 1 from the foundation (3 ch per square + extra: block 3, space 5, lacet 6,
// bar 8), later rows from the turning chain. Both complete the whole first square.
const START: Record<Stitch, { extra: number; next: (dc: string) => string; first: (dc: string) => string }> = {
  block: { extra: 3, next: dc => `ch 3 (counts as first ${dc}), ${dc} in next 3 sts`, first: dc => `${dc} in 4th ch from hook and next 2 ch` },
  space: { extra: 5, next: dc => `ch 5 (counts as ${dc} + ch 2), sk 2 sts, ${dc} in next ${dc}`, first: dc => `${dc} in 8th ch from hook` },
  lacet: { extra: 6, next: dc => `ch 6 (counts as ${dc} + ch 3), sk 2 sts, sc in next st, ch 3, sk 2 sts, ${dc} in next ${dc}`, first: dc => `sc in 9th ch from hook, ch 3, sk 2 ch, ${dc} in next ch` },
  bar: { extra: 8, next: dc => `ch 8 (counts as ${dc} + ch 5), sk 5 sts, ${dc} in next ${dc}`, first: dc => `${dc} in 14th ch from hook` },
};
export const foundationChain = (p: Pick<FiletPattern, "width" | "height" | "cells">) => 3 * p.width + START[rowRuns(p, 1).runs[0].stitch].extra;

// Thread estimate: inches of size-10 thread per square (block 3 dc, space dc + 2 ch, lacet dc + 6 ch + sc per pair,
// bar dc + 5 ch per pair), scaled by stitch size, plus 15% for the foundation, ends and a gauge swatch.
const INCHES = { block: 4.5, space: 2.2, lacet: 4.2, bar: 3.25 };
export function threadEstimate(p: FiletPattern, s = countStitches(p)) {
  const scale = 4.2 / p.gauge.squaresPerInch, inches = (s.blocks * INCHES.block + s.spaces * INCHES.space + s.lacets * INCHES.lacet + s.bars * INCHES.bar) * scale * 1.15;
  const yards = Math.ceil(inches / 36), preset = THREADS.find(t => t.thread === p.gauge.thread);
  return { yards, meters: Math.ceil(yards * 0.9144), ballYards: preset?.ballYards ?? null, balls: preset ? Math.max(1, Math.ceil(yards / preset.ballYards)) : null };
}
function countStitches(p: Pick<FiletPattern, "cells">) {
  const n = [0, 0, 0, 0]; for (const v of p.cells) n[v]++;
  return { spaces: n[0], blocks: n[1], lacets: n[2] / 2, bars: n[3] / 2 };
}
export function filetStats(p: FiletPattern) {
  const c = countStitches(p), inches = { width: p.width / p.gauge.squaresPerInch, height: p.height / p.gauge.rowsPerInch };
  return { squares: p.width * p.height, ...c, inches, cm: { width: inches.width * 2.54, height: inches.height * 2.54 }, foundationChain: foundationChain(p), thread: threadEstimate(p, c) };
}
// Skill level from how often a row switches between blocks and meshes, how many single-square details it has, and
// whether lacets/bars appear. shortcut: thresholds are a planning judgement, not a tested rating; tune with buyer feedback.
export function filetComplexity(p: FiletPattern) {
  let changes = 0, singles = 0;
  for (let row = 1; row <= p.height; row++) { const { runs } = rowRuns(p, row); changes += runs.length - 1; singles += runs.filter(r => r.count === 1 && (r.stitch === "block" || r.stitch === "space")).length; }
  const perRow = changes / p.height, singlesPerRow = singles / p.height, pairs = p.cells.some(c => c > 1);
  const level = perRow <= 6 && singlesPerRow <= 1 && !pairs ? "Beginner" : perRow <= 16 && singlesPerRow <= 4 ? "Intermediate" : "Advanced";
  return { level, changes, perRow, singles, text: `${level}: ${changes.toLocaleString("en-US")} block/mesh changes (about ${perRow.toFixed(1)} per row) and ${singles.toLocaleString("en-US")} single-square details${pairs ? ", plus lacets/bars" : ""}` };
}
export const termWords = (t: Terms) => t === "UK" ? { dc: "tr", dcName: "treble crochet", note: "UK terms (tr = US double crochet)." } : { dc: "dc", dcName: "double crochet", note: "US terms (dc = UK treble)." };
// Names as printed in the instructions (singular, plural); lacets and bars are counted per 2-square pair.
export const STITCH_NAMES: Record<Stitch, [string, string]> = { space: ["open mesh", "open meshes"], block: ["solid block", "solid blocks"], lacet: ["lacet", "lacets"], bar: ["bar", "bars"] };
export const runText = (runs: Run[]) => runs.map(r => `${r.count} ${STITCH_NAMES[r.stitch][r.count === 1 ? 0 : 1]}`).join(", ");
// Rebuilds a row (cells left to right) from its runs: the check that every printed instruction matches the chart.
export function cellsFromRuns(direction: "rtl" | "ltr", runs: Run[]): number[] {
  const out: number[] = [];
  for (const r of runs) for (let k = 0; k < (r.stitch === "lacet" || r.stitch === "bar" ? r.count * 2 : r.count); k++) out.push(STITCHES.indexOf(r.stitch));
  return direction === "rtl" ? out.reverse() : out;
}
export function verifyFilet(p: Pick<FiletPattern, "width" | "height" | "cells">) {
  for (let row = 1; row <= p.height; row++) {
    const { direction, runs } = rowRuns(p, row), got = cellsFromRuns(direction, runs), y = p.height - row;
    if (got.length !== p.width || got.some((v, x) => v !== p.cells[y * p.width + x])) throw new Error(`Row ${row}: the written instructions do not match the chart.`);
  }
}

// A row as written (PDF and .txt): `start` makes the whole first square, `rest` lists only the squares after it,
// so no count can be read as including the start twice.
export function writtenRow(p: FiletPattern, row: number) {
  const { direction, runs } = rowRuns(p, row), first = runs[0].stitch, { dc } = termWords(p.terms);
  const rest = [{ ...runs[0], count: runs[0].count - 1 }, ...runs.slice(1)].filter(r => r.count > 0);
  return { direction, first, start: (row === 1 ? START[first].first : START[first].next)(dc), rest };
}
// "<start> (first open mesh made). Then: 3 solid blocks, ..."
export const writtenRowText = (p: FiletPattern, row: number) => {
  const { first, start, rest } = writtenRow(p, row);
  return `${start} (first ${STITCH_NAMES[first][0]} made).${rest.length ? ` Then: ${runText(rest)}.` : ""}`;
};
export function writtenRows(p: FiletPattern): string[] {
  const lines = [`Foundation: Ch ${foundationChain(p)}.`];
  for (let row = 1; row <= p.height; row++)
    lines.push(`Row ${row} (${rowRuns(p, row).direction === "rtl" ? "right to left" : "left to right"}): ${writtenRowText(p, row)} ${row === p.height ? "Fasten off." : "Turn."}`);
  return lines;
}
// Gauge over the shortest span (4–10 in) where both counts are whole, as printed patterns state it.
export function gaugeText(g: Pick<FiletGauge, "squaresPerInch" | "rowsPerInch">) {
  const whole = (v: number) => Math.abs(v - Math.round(v)) < 0.05;
  const n = [4, 5, 6, 8, 10].find(n => whole(g.squaresPerInch * n) && whole(g.rowsPerInch * n)) ?? 4;
  return `${+(g.squaresPerInch * n).toFixed(1)} meshes and ${+(g.rowsPerInch * n).toFixed(1)} rows = ${n}" (${+(n * 2.54).toFixed(1)} cm)`;
}
// Every stitch the chart can use, with how to work it (PDF key, the page's Written tab, the .txt).
export function stitchKey(t: Terms): Record<Stitch, { code: string; name: string; how: string }> {
  const { dc } = termWords(t);
  return {
    space: { code: "OM", name: "Open mesh", how: `Ch 2, sk 2 sts (or the ch-2 sp), ${dc} in next ${dc}.` },
    block: { code: "SB", name: "Solid block", how: `Over a block: ${dc} in next 3 ${dc}. Over a space: 2 ${dc} in the ch-2 sp, ${dc} in next ${dc}.` },
    lacet: { code: "LC", name: "Lacet (2 squares)", how: `Ch 3, sk 2 sts, sc in next st, ch 3, sk 2 sts, ${dc} in next ${dc}. Over a bar: ch 3, sc in the ch-5 sp, ch 3, ${dc} in next ${dc}. Over a lacet, each half is one square: block = 2 ${dc} in the ch-3 sp, ${dc} in the sc (or next ${dc}); open mesh = ch 2, ${dc} in the sc (or next ${dc}).` },
    bar: { code: "BR", name: "Bar (2 squares)", how: `Ch 5, sk the lacet (or next 5 sts), ${dc} in next ${dc}. To work blocks over a bar: 5 ${dc} in the ch-5 sp, ${dc} in next ${dc}.` },
  };
}
export function stitchGuide(t: Terms, used: Stitch[] = STITCHES): { title: string; text: string }[] {
  const { dc, dcName, note } = termWords(t), key = stitchKey(t);
  return [
    { title: "Abbreviations", text: `ch = chain, ${dc} = ${dcName}, sc = single crochet, sk = skip, sp = space, st(s) = stitch(es). ${note}` },
    ...used.map(s => ({ title: key[s].name, text: key[s].how })),
    { title: "Starting rows", text: `Foundation chain = 3 ch per square, plus 3 if row 1 starts with a block, 5 with a space${used.includes("lacet") ? ", 6 with a lacet" : ""}${used.includes("bar") ? ", 8 with a bar" : ""}. Each later row: turn and ch 3 (counts as first ${dc}) for a block, ch 5 for a space${used.includes("lacet") ? ", ch 6 for a lacet" : ""}${used.includes("bar") ? ", ch 8 for a bar" : ""}. Every row's start is written beside it.` },
    { title: "Reading the chart", text: `Row 1 is the bottom row. Odd rows are read right to left, even rows left to right; each row's number sits on the side where it starts. Filled squares are blocks, white squares are spaces${used.includes("lacet") ? ", a V over 2 squares is a lacet" : ""}${used.includes("bar") ? ", a line over 2 squares is a bar" : ""}. Every row has 3 sts per square + 1.` },
    { title: "Finishing", text: "Weave in the ends. Wet-block the piece pinned square and straight; starch thread work for a crisp finish." },
  ];
}
export const usedStitches = (p: Pick<FiletPattern, "cells">): Stitch[] => STITCHES.filter((_, v) => v < 2 || p.cells.includes(v));

// ---------- files ----------
export const filetFilename = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "filet-crochet-pattern";
export function parseFilet(value: unknown): FiletPattern {
  const v = value as Partial<FiletPattern> | null;
  if (!v || v.format !== "sorastitch-filet") throw new Error("This is not a SoraStitch filet crochet file (.filet.json).");
  const width = Number(v.width), height = Number(v.height);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > MAX_SQUARES || height > MAX_SQUARES) throw new Error(`The chart size must be 1–${MAX_SQUARES} squares on a side.`);
  if (!Array.isArray(v.cells) || v.cells.length !== width * height || v.cells.some(c => c !== 0 && c !== 1 && c !== 2 && c !== 3)) throw new Error("The chart squares are damaged.");
  const g = v.gauge, base = blankFilet(width, height);
  const gauge = g && Number(g.squaresPerInch) > 0 && Number(g.rowsPerInch) > 0 ? { thread: String(g.thread ?? ""), hook: String(g.hook ?? ""), squaresPerInch: Number(g.squaresPerInch), rowsPerInch: Number(g.rowsPerInch) } : base.gauge;
  const f = v.frame, fg = Number(f?.grow);
  // A border style since removed still comes off or swaps: only its size matters, so it reads as a plain band.
  const frame = f && Number.isInteger(fg) && fg >= 1 && 2 * fg < width && 2 * fg < height && Array.isArray(f.painted)
    && f.painted.every(i => Number.isInteger(i) && i >= 0 && i < (width - 2 * fg) * (height - 2 * fg)) ? { frame: { style: FRAME_STYLES.some(s => s.id === f.style) ? f.style : "solid" as const, grow: fg, painted: [...f.painted] } } : {};
  const preset = getFiletPreset(v.preset) ? { preset: v.preset } : {};
  return { ...base, ...frame, ...preset, title: String(v.title || base.title).slice(0, 120), cells: normalizeCells([...v.cells], width), gauge, terms: v.terms === "UK" ? "UK" : "US", colour: /^#[0-9a-f]{6}$/i.test(String(v.colour)) ? String(v.colour) : base.colour, notes: String(v.notes ?? "").slice(0, 4000) };
}
// Text grid for agents: '#' block, '.' space, 'v' lacet, '=' bar (2 squares each); rows numbered from the bottom.
export function textGrid(p: FiletPattern, r: Rect = { x: 1, row: 1, w: p.width, h: p.height }): string {
  const lines: string[] = [];
  for (let row = Math.min(p.height, r.row + r.h - 1); row >= Math.max(1, r.row); row--) {
    let s = ""; for (let x = Math.max(1, r.x); x <= Math.min(p.width, r.x + r.w - 1); x++) s += ".#v="[p.cells[indexOf(p, x, row)]];
    lines.push(`${String(row).padStart(3)} ${s}`);
  }
  return lines.join("\n");
}

// ---------- drawing geometry (canvas and PDF share it) ----------
type Seg = [number, number, number, number];
// Chart symbols in cell units from the grid's top-left: a V over a lacet's 2 squares, a line across a bar.
export function chartSymbols(p: Pick<FiletPattern, "width" | "cells">): { lacets: Seg[]; bars: Seg[] } {
  const roles = pairRoles(p.cells, p.width), lacets: Seg[] = [], bars: Seg[] = [];
  p.cells.forEach((v, i) => {
    if (roles[i] !== 1) return;
    const x = i % p.width, y = (i - x) / p.width;
    if (v === LACET) lacets.push([x + 0.12, y + 0.18, x + 1, y + 0.85], [x + 1, y + 0.85, x + 1.88, y + 0.18]);
    else bars.push([x + 0.1, y + 0.5, x + 1.9, y + 0.5]);
  });
  return { lacets, bars };
}
// The crocheted look in cell units: filled rects (blocks, dc posts, chain tops) and chain lines (lacet V's).
// No post between a pair's 2 squares; a lacet has no straight top (its chains dip to the sc), a bar's ch 5 is its top.
export function laceGeometry(p: Pick<FiletPattern, "width" | "height" | "cells">, post = 0.24, chain = 0.18): { rects: Seg[]; lines: Seg[] } {
  const roles = pairRoles(p.cells, p.width), rects: Seg[] = [], lines: Seg[] = [], W = p.width;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x, v = p.cells[i];
      if (v === BLOCK) rects.push([x, y, 1, 1]);
      if (v !== LACET) rects.push([x - post / 2, y - chain / 2, 1 + post, chain]);
      if (v === LACET && roles[i] === 1) lines.push([x, y, x + 1, y + 1 - chain], [x + 1, y + 1 - chain, x + 2, y]);
    }
    for (let x = 0; x <= W; x++) if (!(x > 0 && x < W && roles[y * W + x - 1] === 1)) rects.push([x - post / 2, y, post, 1]);
  }
  rects.push([-post / 2, p.height - chain / 2, W + post, chain]);
  return { rects, lines };
}

// ---------- drawing (browser canvas or @napi-rs/canvas) ----------
type Ctx = CanvasRenderingContext2D;
// Chart with row numbers on the side each row starts (odd right, even left) and column numbers below.
export function chartGeometry(p: Pick<FiletPattern, "width" | "height">, cell: number, numbers = true) {
  const pad = numbers ? Math.max(18, Math.round(cell * 2.2)) : 0;
  return { pad, width: p.width * cell + pad * 2, height: p.height * cell + pad * (numbers ? 1.4 : 0) };
}
export function drawChart(ctx: Ctx, p: FiletPattern, cell: number, { numbers = true, ink = "#262626", paper = "#ffffff", line = "#b9b9b9" } = {}) {
  const { pad, width, height } = chartGeometry(p, cell, numbers), x0 = pad, y0 = numbers ? Math.round(pad * 0.4) : 0;
  ctx.fillStyle = paper; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = ink;
  p.cells.forEach((v, i) => { if (v === BLOCK) ctx.fillRect(x0 + (i % p.width) * cell, y0 + Math.floor(i / p.width) * cell, cell, cell); });
  const gridLine = (strong: boolean, x1: number, y1: number, x2: number, y2: number) => {
    ctx.strokeStyle = strong ? "#555" : line; ctx.lineWidth = strong ? Math.max(1.5, cell / 8) : 1;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  };
  for (let x = 0; x <= p.width; x++) gridLine(x % 10 === 0 || x === p.width, x0 + x * cell, y0, x0 + x * cell, y0 + p.height * cell);
  // Bold every 10 rows counted from row 1 at the bottom.
  for (let y = 0; y <= p.height; y++) gridLine((p.height - y) % 10 === 0 || y === 0, x0, y0 + y * cell, x0 + p.width * cell, y0 + y * cell);
  const { lacets, bars } = chartSymbols(p);
  ctx.strokeStyle = ink; ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const [segs, w] of [[lacets, 0.12], [bars, 0.16]] as const) {
    ctx.lineWidth = Math.max(1.5, cell * w); ctx.beginPath();
    for (const [a, b, c, d] of segs) { ctx.moveTo(x0 + a * cell, y0 + b * cell); ctx.lineTo(x0 + c * cell, y0 + d * cell); }
    ctx.stroke();
  }
  ctx.lineCap = "butt";
  if (!numbers) return;
  ctx.fillStyle = "#333"; ctx.font = `${Math.max(9, Math.min(14, cell * 0.75))}px sans-serif`; ctx.textBaseline = "middle";
  const every = cell >= 14 ? 1 : cell >= 8 ? 5 : 10;
  for (let row = 1; row <= p.height; row++) {
    if (row !== 1 && row % every) continue;
    const y = y0 + (p.height - row + 0.5) * cell;
    if (row % 2) { ctx.textAlign = "left"; ctx.fillText(String(row), x0 + p.width * cell + 4, y); } else { ctx.textAlign = "right"; ctx.fillText(String(row), x0 - 4, y); }
  }
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  for (let x = 1; x <= p.width; x++) if (x === 1 || x % (every === 1 ? 5 : 10) === 0) ctx.fillText(String(x), x0 + (x - 0.5) * cell, y0 + p.height * cell + 4);
}
// The crocheted look: thread around every square, filled blocks, lacet V's, background through the spaces.
// The ground behind the lace: teal under light thread, linen under dark thread so a black or navy lace stays readable.
export const laceBackground = (thread: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(thread.slice(i, i + 2), 16) || 0); return 0.3 * r + 0.59 * g + 0.11 * b < 120 ? "#ece6d8" : "#5b7f7a"; };
// Square size for a full crocheted-look image (about 2400 px on the long side).
export const laceCell = (p: Pick<FiletPattern, "width" | "height">) => Math.max(6, Math.min(24, Math.floor(2400 / Math.max(p.width, p.height))));
export function drawLace(ctx: Ctx, p: FiletPattern, cell: number, { thread = p.colour, background = laceBackground(thread), margin = cell } = {}) {
  const W = p.width * cell + margin * 2, H = p.height * cell + margin * 2, shadow = Math.max(1, cell * 0.07), { rects, lines } = laceGeometry(p);
  ctx.fillStyle = background; ctx.fillRect(0, 0, W, H);
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = Math.max(1, cell * 0.16);
  for (const [fill, dx] of [["rgba(0,0,0,0.28)", shadow], [thread, 0]] as const) {
    ctx.fillStyle = fill; ctx.strokeStyle = fill;
    for (const [x, y, w, h] of rects) ctx.fillRect(margin + x * cell + dx, margin + y * cell + dx, w * cell, h * cell);
    ctx.beginPath();
    for (const [a, b, c, d] of lines) { ctx.moveTo(margin + a * cell + dx, margin + b * cell + dx); ctx.lineTo(margin + c * cell + dx, margin + d * cell + dx); }
    ctx.stroke();
  }
  // Double-crochet posts inside each block.
  if (cell >= 6) {
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    p.cells.forEach((v, i) => { if (v !== BLOCK) return; const x = margin + (i % p.width) * cell, y = margin + Math.floor(i / p.width) * cell; for (const k of [1 / 3, 2 / 3]) ctx.fillRect(x + k * cell - 0.5, y + cell * 0.18, Math.max(1, cell * 0.05), cell * 0.64); });
  }
  ctx.lineCap = "butt";
  return { width: W, height: H };
}
