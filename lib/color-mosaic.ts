import { deltaE00, rgbToLab } from "./pattern";
import type { PixelBuffer } from "./types";

// Colour mystery ("colour by number"): each cell holds the code of a pencil colour. -1 = blank cell (paper white).
type RGB = [number, number, number];
// One fixed palette for every book, so readers set their pencils up once. No "I" or "O": they read as 1 and 0.
export const COLORS: { code: string; name: string; rgb: RGB }[] = [
  { code: "0", name: "Black", rgb: [0, 0, 0] }, { code: "1", name: "Light Gray", rgb: [178, 180, 184] }, { code: "2", name: "Dark Gray", rgb: [84, 87, 93] },
  { code: "3", name: "Dark Brown", rgb: [88, 50, 24] }, { code: "4", name: "Brown", rgb: [158, 92, 42] }, { code: "5", name: "Cream", rgb: [246, 228, 196] },
  { code: "6", name: "Peach", rgb: [250, 182, 140] }, { code: "7", name: "Red", rgb: [220, 30, 38] }, { code: "8", name: "Red Orange", rgb: [242, 92, 34] },
  { code: "9", name: "Orange", rgb: [250, 146, 30] }, { code: "A", name: "Golden Yellow", rgb: [252, 190, 50] }, { code: "B", name: "Yellow", rgb: [254, 230, 60] },
  { code: "C", name: "Lime", rgb: [170, 208, 52] }, { code: "D", name: "Green", rgb: [62, 164, 66] }, { code: "E", name: "Dark Green", rgb: [20, 76, 44] },
  { code: "F", name: "Mint", rgb: [120, 220, 188] }, { code: "G", name: "Sky Blue", rgb: [168, 220, 244] }, { code: "H", name: "Blue", rgb: [30, 150, 216] },
  { code: "J", name: "Dark Blue", rgb: [22, 66, 150] }, { code: "K", name: "Pink", rgb: [250, 164, 192] }, { code: "L", name: "Lavender", rgb: [186, 150, 214] },
  { code: "M", name: "Purple", rgb: [96, 42, 128] }, { code: "N", name: "Magenta", rgb: [212, 42, 122] },
  { code: "P", name: "Dark Red", rgb: [126, 14, 34] }, // saved books hold positions in this list: only ever add at the end
];
export type Shape = "square" | "dot" | "diamond" | "hexagon";
export const SHAPES: Shape[] = ["square", "dot", "diamond", "hexagon"];
export type ColorGrid = { shape: Shape; cols: number; rows: number; cells: number[] };
// Columns × rows that give every shape the same block (within 1.5%) on an 8.5 × 11 page inside KDP's bleed margins.
// Odd row counts, so the first and last rows of the nested shapes are both full.
export const COLOR_SIZES = {
  standard: { label: "Standard · about 2,000 cells", square: [38, 51], dot: [37, 57], diamond: [27, 71], hexagon: [36, 55] },
  large: { label: "Large print · about 1,200 cells", square: [30, 40], dot: [29, 45], diamond: [21, 55], hexagon: [28, 43] },
} as const;
export type ColorSettings = { size: keyof typeof COLOR_SIZES; shape: Shape | "mixed"; maxColors: number; contrast: number; saturation: number; crop: boolean; blackDone?: boolean }; // blackDone: black cells print black, nothing to colour
// Contrast and saturation 1: the artwork's own colours. Any boost turns peach skin yellow and orange.
export const COLOR_DEFAULTS: ColorSettings = { size: "large", shape: "mixed", maxColors: 12, contrast: 1, saturation: 1, crop: true };
export const shapeFor = (s: ColorSettings, index: number): Shape => s.shape === "mixed" ? SHAPES[index % SHAPES.length] : s.shape;

export const HALF = .46; // half a cell's width: the rest is the black line between cells
// Geometry in units of one cell pitch. Every shape but squares nests: each second row is half a
// cell in and one cell shorter, so both side edges match. Its spare last cell stays in `cells` but is never used.
export const ROW: Record<Shape, number> = { square: 1, dot: Math.sqrt(3) / 2, diamond: .5, hexagon: Math.sqrt(3) / 2 };
export const TIP = 2 / Math.sqrt(3); // a hexagon stands on its point: this much taller than wide
const top = (shape: Shape) => shape === "hexagon" ? TIP / 2 : .5;
export const gridSpan = (g: Pick<ColorGrid, "shape" | "cols" | "rows">) => ({ w: g.cols, h: top(g.shape) * 2 + (g.rows - 1) * ROW[g.shape] });
export const cellCentre = (g: Pick<ColorGrid, "shape" | "cols">, i: number) => {
  const r = Math.floor(i / g.cols);
  return { x: i % g.cols + .5 + (g.shape !== "square" && r % 2 ? .5 : 0), y: top(g.shape) + r * ROW[g.shape] };
};
export const isSpare = (g: Pick<ColorGrid, "shape" | "cols">, i: number) => g.shape !== "square" && Math.floor(i / g.cols) % 2 === 1 && i % g.cols === g.cols - 1;
export function eachCell(g: Pick<ColorGrid, "shape" | "cols" | "rows">, visit: (i: number, x: number, y: number) => void) {
  for (let i = 0; i < g.cols * g.rows; i++) if (!isSpare(g, i)) { const c = cellCentre(g, i); visit(i, c.x, c.y); }
}
// The outline of a cell one pitch wide around (0, 0), corners rounded alike: a start point, then for each side a line to
// the next corner and a Bezier curve (two control points, end) around it. Dots are plain circles.
// `corner` is set per shape so the rounding has the same radius on paper: diamonds print at a wider pitch, and a hexagon's wide angle needs less.
type Pt = [number, number];
function outline(points: Pt[], corner = .11): { start: Pt; sides: { line: Pt; curve: [Pt, Pt, Pt] }[] } {
  const toward = (a: Pt, b: Pt, d: number): Pt => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l]; };
  const n = points.length, at = (i: number) => points[(i + n) % n];
  const sides = points.map((_, i) => { const p = at(i + 1); return { line: toward(p, at(i), corner), curve: [toward(p, at(i), corner * .45), toward(p, at(i + 2), corner * .45), toward(p, at(i + 2), corner)] as [Pt, Pt, Pt] }; });
  return { start: sides[n - 1].curve[2], sides };
}
const T = HALF * TIP;
export const OUTLINES = {
  square: outline([[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]], .2),
  diamond: outline([[0, -HALF], [HALF, 0], [0, HALF], [-HALF, 0]], .14),
  hexagon: outline([[0, -T], [HALF, -T / 2], [HALF, T / 2], [0, T], [-HALF, T / 2], [-HALF, -T / 2]]),
};
// How far (dx, dy) is from a cell's centre, measured so that the cell's outline is all at the same distance.
export function reach(shape: Shape, dx: number, dy: number) {
  const x = Math.abs(dx), y = Math.abs(dy);
  return shape === "square" ? Math.max(x, y) : shape === "dot" ? Math.hypot(x, y) : shape === "diamond" ? x + y : Math.max(x, x / 2 + y * Math.sqrt(3) / 2);
}

// The cell under a point given in pitch units, or -1 on the lines between cells and outside the grid.
export function cellAt(g: Pick<ColorGrid, "shape" | "cols" | "rows">, x: number, y: number) {
  for (let i = 0; i < g.cols * g.rows; i++) {
    const c = cellCentre(g, i);
    if (!isSpare(g, i) && reach(g.shape, c.x - x, c.y - y) <= HALF) return i;
  }
  return -1;
}

const LABS = COLORS.map(c => rgbToLab(c.rgb)), WHITE = rgbToLab([255, 255, 255]);
const nearest = (rgb: number[], allowed: number[]) => {
  const lab = rgbToLab(rgb);
  let best = -1, d = deltaE00(lab, WHITE);
  for (const k of allowed) { const e = deltaE00(lab, LABS[k]); if (e < d) { d = e; best = k; } }
  return best;
};
const labOf = (v: number) => v < 0 ? WHITE : LABS[v], apart = (a: number, b: number) => deltaE00(labOf(a), labOf(b));
const most = (votes: Map<number, number>) => { let best = -1, n = 0; votes.forEach((c, v) => { if (c > n) { n = c; best = v; } }); return best; };

// The cells that touch each cell: 8 around a square or a diamond, 6 around a dot or a hexagon.
export function neighbours(g: Pick<ColorGrid, "shape" | "cols" | "rows">): number[][] {
  const near = g.shape === "square" ? 1.45 : 1.05, out: number[][] = Array.from({ length: g.cols * g.rows }, () => []);
  eachCell(g, (i, x, y) => {
    const r = Math.floor(i / g.cols), c = i % g.cols;
    for (let q = Math.max(0, r - 2); q <= Math.min(g.rows - 1, r + 2); q++) for (let d = Math.max(0, c - 1); d <= Math.min(g.cols - 1, c + 1); d++) {
      const j = q * g.cols + d, p = cellCentre(g, j);
      if (j !== i && !isSpare(g, j) && Math.hypot(p.x - x, p.y - y) < near) out[i].push(j);
    }
  });
  return out;
}

// Gives a lone cell on an edge the colour around it. A lone cell inside one plain area is a detail (an eye, a glint): it stays.
export function removeStrays(g: ColorGrid): ColorGrid {
  const around = neighbours(g), cells = [...g.cells];
  eachCell(g, i => {
    const near = around[i].map(j => cells[j]), v = cells[i];
    if (near.includes(v)) return;
    const votes = new Map<number, number>();
    near.forEach(n => votes.set(n, (votes.get(n) ?? 0) + 1));
    const top = most(votes);
    if (votes.get(top)! < near.length * .8 || apart(v, top) < 25) cells[i] = top;
  });
  return { ...g, cells };
}

// The same picture in another cell shape: each new cell takes the colour of the old cell nearest to its place. For hand-painted
// grids; an unpainted picture is converted again from its image instead, which is sharper.
export function reshape(g: ColorGrid, shape: Shape, [cols, rows]: readonly [number, number]): ColorGrid {
  const from = gridSpan(g), to = gridSpan({ shape, cols, rows }), cells = Array<number>(cols * rows).fill(-1);
  eachCell({ shape, cols, rows }, (i, x, y) => {
    const px = x / to.w * from.w, py = y / to.h * from.h;
    let near = Infinity;
    eachCell(g, (j, a, b) => { const d = Math.hypot(a - px, b - py); if (d < near) { near = d; cells[i] = g.cells[j]; } });
  });
  return { shape, cols, rows, cells };
}

const SAMPLES = 9; // pixels looked at across one cell
export function imageToColor(px: PixelBuffer, shape: Shape, s: ColorSettings = COLOR_DEFAULTS, [cols, rows]: readonly [number, number] = COLOR_SIZES[s.size][shape]): ColorGrid {
  const { width: W, height: H, data } = px, span = gridSpan({ shape, cols, rows });
  // Image pixels per cell: crop fills the page, otherwise the whole picture shows and the rest is black.
  const k = s.crop ? Math.min(W / span.w, H / span.h) : Math.max(W / span.w, H / span.h);
  const ox = (W - span.w * k) / 2, oy = (H - span.h * k) / 2;
  const pixels = Array.from({ length: cols * rows }, (_, i) => {
    const { x, y } = cellCentre({ shape, cols }, i), found: number[][] = [];
    if (isSpare({ shape, cols }, i)) return found;
    for (let a = 0; a < SAMPLES; a++) for (let b = 0; b < SAMPLES; b++) {
      const dx = ((a + .5) / SAMPLES - .5) * HALF * 2, dy = ((b + .5) / SAMPLES - .5) * HALF * 2;
      if (reach(shape, dx, dy) > HALF) continue;
      const qx = Math.floor(ox + (x + dx) * k), py = Math.floor(oy + (y + dy) * k);
      if (qx < 0 || py < 0 || qx >= W || py >= H) { found.push([0, 0, 0]); continue; } // outside the picture: black
      const j = (py * W + qx) * 4, t = data[j + 3] / 255; // transparent = black, like the page
      found.push([data[j] * t, data[j + 1] * t, data[j + 2] * t]);
    }
    return found;
  });
  // Auto levels from the darkest to the brightest channel (2nd–98th percentile): stretches a dull photo and leaves vivid art
  // alone. Then contrast and saturation.
  const luma = (c: number[]) => .2126 * c[0] + .7152 * c[1] + .0722 * c[2], flat = pixels.flat();
  const lows = flat.map(c => Math.min(...c)).sort((a, b) => a - b), highs = flat.map(c => Math.max(...c)).sort((a, b) => a - b);
  const lo = lows[Math.floor(lows.length * .02)], range = Math.max(40, highs[Math.floor(highs.length * .98)] - lo);
  const adjust = (c: number[]) => {
    const v = c.map(x => ((x - lo) / range - .5) * s.contrast * 255 + 127.5), l = luma(v);
    return v.map(x => Math.min(255, Math.max(0, l + (x - l) * s.saturation)));
  };
  // A cell takes the colour most of it shows. An average would invent a third colour wherever two meet.
  const convert = (allowed: number[]) => {
    const cache = new Map<number, number>();
    return pixels.map(found => {
      const votes = new Map<number, number>();
      for (const c of found) {
        const key = (c[0] >> 2) << 12 | (c[1] >> 2) << 6 | c[2] >> 2;
        let v = cache.get(key);
        if (v === undefined) cache.set(key, v = nearest(adjust(c), allowed));
        votes.set(v, (votes.get(v) ?? 0) + 1);
      }
      return most(votes);
    });
  };
  const grid = (allowed: number[]) => removeStrays({ shape, cols, rows, cells: convert(allowed) });
  // Drop the colours the picture doesn't need, least used first: over the limit, too rare to sharpen a pencil for,
  // or a small patch that a colour already in the picture replaces almost unnoticed.
  const all = COLORS.map((_, i) => i), first = colorStats(grid(all)), total = pixels.length;
  let kept = first.used;
  for (const c of [...first.used].sort((a, b) => first.counts[a] - first.counts[b])) {
    const share = first.counts[c] / total, gap = Math.min(...kept.filter(o => o !== c).map(o => apart(c, o)));
    if (kept.length > s.maxColors || share < .002 || (share < .05 && gap < 12) || (share < .015 && gap < 25)) kept = kept.filter(o => o !== c);
  }
  return grid(kept);
}

export function colorStats(g: ColorGrid) {
  const counts = COLORS.map(() => 0);
  let blank = 0, total = 0;
  eachCell(g, i => { const v = g.cells[i]; total++; if (v < 0) blank++; else counts[v]++; });
  const used = counts.flatMap((n, i) => n ? [i] : []);
  const warnings = [
    blank / total > .6 && "Mostly blank: darken the picture or use a fuller one.",
    counts[0] / total > .6 && "Over 60% black: too little else to colour. Use a brighter picture.",
    used.length < 4 && "Fewer than 4 colours: raise contrast or saturation.",
  ].filter(Boolean) as string[];
  return { counts, blank: blank / total, used, warnings };
}

// Whether the reader still has to colour a cell showing `v`: not when the book prints its black cells black.
export const toColour = (v: number, blackDone = false) => !(blackDone && v === 0);

export function cellPath(ctx: CanvasRenderingContext2D, shape: Shape, x: number, y: number, pitch: number) {
  ctx.beginPath();
  if (shape === "dot") { ctx.arc(x, y, pitch * HALF, 0, Math.PI * 2); return; }
  const { start, sides } = OUTLINES[shape], at = (p: Pt) => [x + p[0] * pitch, y + p[1] * pitch] as const;
  ctx.moveTo(...at(start));
  for (const { line, curve: [p, q, r] } of sides) { ctx.lineTo(...at(line)); ctx.bezierCurveTo(...at(p), ...at(q), ...at(r)); }
  ctx.closePath();
}
// Paints the grid on black. `reveal` (0–1) leaves the lower-left share uncoloured, with its codes showing.
export function paintGrid(ctx: CanvasRenderingContext2D, g: ColorGrid, pitch: number, { grey = false, reveal = 0, blackDone = false } = {}) {
  const span = gridSpan(g);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, span.w * pitch, span.h * pitch);
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `${pitch * .55}px Inter, sans-serif`;
  eachCell(g, (i, cx, cy) => {
    const v = g.cells[i], x = cx * pitch, y = cy * pitch, open = reveal > 0 && toColour(v, blackDone) && cx / span.w + (1 - cy / span.h) < reveal;
    const rgb = v < 0 || open ? [255, 255, 255] : COLORS[v].rgb, l = Math.round(.2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]);
    ctx.fillStyle = grey ? `rgb(${l},${l},${l})` : `rgb(${rgb.join()})`;
    cellPath(ctx, g.shape, x, y, pitch); ctx.fill();
    if (open && v >= 0) { ctx.fillStyle = "#666"; ctx.fillText(COLORS[v].code, x, y); }
  });
}
// The finished picture as a JPEG data URL (no alpha: KDP wants flattened files). Browser only.
export function gridJpeg(g: ColorGrid, width: number, opts?: { grey?: boolean; reveal?: number }) {
  const span = gridSpan(g), pitch = width / span.w, c = document.createElement("canvas");
  c.width = Math.round(width); c.height = Math.round(span.h * pitch);
  paintGrid(c.getContext("2d")!, g, pitch, opts);
  const url = c.toDataURL("image/jpeg", .9); c.width = c.height = 1;
  return url;
}
