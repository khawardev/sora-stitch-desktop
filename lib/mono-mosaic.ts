import { removeEdgeBackground } from "./pattern";
import type { PixelBuffer } from "./types";

// Monochrome mosaic ("one colour colour-by-number"): each square holds a code, the reader draws that code's pen mark.
// Marks hold more ink from 0 to 5, so the finished grid shows the picture in grey. -1 = blank square (paper white).
export const MARKS = [
  { code: 0, name: "Dot", hint: "Centre dot only", ink: .06 },
  { code: 1, name: "Slash", hint: "Single slash (/)", ink: .16 },
  { code: 2, name: "Backslash", hint: "Single backslash (\\)", ink: .16 },
  { code: 3, name: "Cross", hint: "Cross mark (X)", ink: .3 },
  { code: 4, name: "Asterisk", hint: "Asterisk (*)", ink: .5 },
  { code: 5, name: "Filled square", hint: "Solid black square", ink: 1 },
] as const;
export type MonoGrid = { cols: number; rows: number; cells: number[] };
export const GRID_SIZES = [
  { label: "Standard · 44 × 58", cols: 44, rows: 58 },
  { label: "Detailed · 46 × 60", cols: 46, rows: 60 },
  { label: "Large print · 30 × 40", cols: 30, rows: 40 },
] as const;
// contrast: 1 = as is; darken: −0.3…0.3 shifts every tone; removeBackground: the flat edge colour becomes blank squares.
export type MonoSettings = { cols: number; rows: number; contrast: number; darken: number; removeBackground: boolean };
export const MONO_DEFAULTS: MonoSettings = { cols: 44, rows: 58, contrast: 1.1, darken: 0, removeBackground: true };

// Darkness (0 white … 1 black) → code. Below the first step stays blank; 1 and 2 hold the same ink, so they split one band.
const STEPS = [.1, .26, .36, .48, .64, .82];
export function levelFor(d: number) {
  let k = -1;
  while (k < 5 && d >= STEPS[k + 1]) k++;
  return k;
}

export function imageToMono(input: PixelBuffer, s: MonoSettings = MONO_DEFAULTS): MonoGrid {
  const px = s.removeBackground ? removeEdgeBackground(input) : input, { width: W, height: H, data } = px, { cols, rows } = s;
  // Fit the picture inside the grid (keep its shape, centre it); squares outside it stay blank.
  const k = Math.min(cols / W, rows / H), ox = (cols - W * k) / 2, oy = (rows - H * k) / 2;
  const dark = new Float32Array(cols * rows).fill(-1);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = Math.max(0, Math.floor((c - ox) / k)), x1 = Math.min(W, Math.ceil((c + 1 - ox) / k));
    const y0 = Math.max(0, Math.floor((r - oy) / k)), y1 = Math.min(H, Math.ceil((r + 1 - oy) / k));
    let lum = 0, alpha = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * W + x) * 4, a = data[i + 3] / 255;
      // Composited on white paper.
      lum += (1 - a) + a * (.2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2]) / 255; alpha += a; n++;
    }
    // A square that is mostly background stays blank.
    if (n && alpha / n >= .5) dark[r * cols + c] = 1 - lum / n;
  }
  // Auto levels: the 2nd–98th percentile of the picture's darkness spans the full range.
  const seen = [...dark].filter(d => d >= 0).sort((a, b) => a - b);
  const lo = seen[Math.floor(seen.length * .02)] ?? 0, hi = seen[Math.floor(seen.length * .98)] ?? 1, span = Math.max(.05, hi - lo);
  const cells = [...dark].map(d => d < 0 ? -1 : levelFor(Math.min(1, Math.max(0, ((d - lo) / span - .5) * s.contrast + .5 + s.darken))));
  return { cols, rows, cells: tidy(cells, cols, rows) };
}

// A square unlike all 8 neighbours takes the most common neighbour code: lone specks are tedious to draw and read as noise.
export function tidy(cells: number[], cols: number, rows: number) {
  const out = [...cells];
  for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
    const i = r * cols + c, count = new Map<number, number>();
    let alone = true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const v = cells[i + dy * cols + dx];
      if (v === cells[i]) alone = false;
      count.set(v, (count.get(v) ?? 0) + 1);
    }
    if (alone) out[i] = [...count].sort((a, b) => b[1] - a[1])[0][0];
  }
  return out;
}

// Share of each mark among the marked squares (the legend page's "density %"), the blank share, and warnings.
export function monoStats(g: MonoGrid) {
  const counts = [0, 0, 0, 0, 0, 0];
  for (const v of g.cells) if (v >= 0) counts[v]++;
  const marked = counts.reduce((a, b) => a + b, 0), blank = 1 - marked / g.cells.length;
  const share = counts.map(n => marked ? n / marked : 0), filled = counts[5] / g.cells.length;
  const warnings = [blank > .75 && "Mostly blank: the subject is small. Crop closer or use a fuller picture.", marked && blank < .03 && "No white left: the background was not removed.", filled > .5 && "Over half the squares are solid black: slow to colour and may show through. Try lighter.", share.filter(x => x > .01).length < 4 && "Few tones used: raise contrast."].filter(Boolean) as string[];
  return { counts, marked, blank, share, warnings };
}

// The finished picture: each square in its mark's grey (for previews, solutions and the cover). RGBA, `px` pixels per square.
export function monoPreview(g: MonoGrid, px = 8): PixelBuffer {
  const W = g.cols * px, H = g.rows * px, data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = g.cells[Math.floor(y / px) * g.cols + Math.floor(x / px)], grey = Math.round(255 * (1 - (v < 0 ? 0 : MARKS[v].ink))), i = (y * W + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = grey; data[i + 3] = 255;
  }
  return { width: W, height: H, data };
}
