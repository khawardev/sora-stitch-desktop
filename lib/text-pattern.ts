import { DMC } from "./pattern";
import type { Pattern, Thread } from "./types";

// Cross-stitch lettering: a 0/1 text mask (from rasterizeText or the pixel font) → a chart with an optional outline or
// shadow and a border shape around it. Pure, so it runs in tests and on the server.
export type TextBorder = "none" | "square" | "double" | "rounded" | "oval" | "circle" | "heart";
export type TextEffect = "none" | "outline" | "shadow";
export type TextMask = { mask: Uint8Array; width: number; height: number };
export type TextLayout = { border: TextBorder; padding: number; effect: TextEffect; text: Thread; borderThread: Thread; effectThread: Thread; title: string; fabricCount: number };

const dmc = (code: string) => DMC.find(t => t.code === code)!;
// [lettering, border, effect] DMC codes.
export const TEXT_SCHEMES: { name: string; codes: [string, string, string] }[] = [
  { name: "Sampler", codes: ["3803", "3346", "3371"] },
  { name: "Varsity", codes: ["321", "336", "310"] },
  { name: "Navy & red", codes: ["336", "321", "415"] },
  { name: "Old gold", codes: ["680", "3371", "3045"] },
  { name: "Christmas", codes: ["321", "699", "783"] },
  { name: "Retro diner", codes: ["321", "3844", "310"] },
  { name: "Woodland", codes: ["3362", "434", "3371"] },
  { name: "Nursery", codes: ["3326", "3755", "3747"] },
  { name: "Ivory & gold", codes: ["801", "729", "3865"] },
  { name: "Bright", codes: ["333", "996", "973"] },
  { name: "Black & grey", codes: ["310", "414", "762"] },
];
export const schemeThreads = (codes: readonly string[]) => codes.map(dmc);

// Glyph mask of `text` from a fixed pixel font (rows of "0"/"1"), `scale` squares per font pixel. Lines centred.
export function pixelTextMask(text: string, glyphs: Record<string, string[]>, rows: number, scale = 1, letterSpacing = 1, lineSpacing = 2): TextMask {
  const lines = text.split("\n").map(line => [...line].map(ch => glyphs[ch] ?? glyphs[ch.toUpperCase()] ?? glyphs[" "] ?? Array(rows).fill("000")));
  const widths = lines.map(l => l.reduce((n, g, i) => n + g[0].length + (i ? letterSpacing : 0), 0) * scale);
  const width = Math.max(1, ...widths), lineH = rows * scale, height = lines.length * lineH + (lines.length - 1) * lineSpacing;
  const mask = new Uint8Array(width * height);
  lines.forEach((line, li) => {
    let x = Math.floor((width - widths[li]) / 2);
    const top = li * (lineH + lineSpacing);
    for (const g of line) {
      g.forEach((row, gy) => [...row].forEach((b, gx) => { if (b === "1") for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) mask[(top + gy * scale + sy) * width + x + gx * scale + sx] = 1; }));
      x += (g[0].length + letterSpacing) * scale;
    }
  });
  return trimMask({ mask, width, height });
}

export function trimMask(m: TextMask): TextMask {
  let left = m.width, top = m.height, right = -1, bottom = -1;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.mask[y * m.width + x]) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
  if (right < 0) return { mask: new Uint8Array(0), width: 0, height: 0 };
  const width = right - left + 1, height = bottom - top + 1, mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) mask.set(m.mask.subarray((y + top) * m.width + left, (y + top) * m.width + left + width), y * width);
  return { mask, width, height };
}

// Inside tests for each border shape, on u, v in −1…1 (the shape's own box; v grows downwards).
const SHAPES: Record<Exclude<TextBorder, "none" | "double">, (u: number, v: number, a: number, b: number) => boolean> = {
  square: (u, v) => Math.abs(u) <= 1 && Math.abs(v) <= 1,
  rounded: (u, v, a, b) => { const r = Math.min(4, a / 2, b / 2), x = Math.max(0, Math.abs(u) * a - (a - r)), y = Math.max(0, Math.abs(v) * b - (b - r)); return Math.abs(u) <= 1 && Math.abs(v) <= 1 && x * x + y * y <= r * r; },
  oval: (u, v) => u * u + v * v <= 1,
  circle: (u, v) => u * u + v * v <= 1,
  // (x² + y² − 1)³ − x²y³ ≤ 0 spans x ±1.14, y −1…1.25 (y up).
  heart: (u, v) => { const x = u * 1.14, y = .125 - v * 1.125, q = x * x + y * y - 1; return q * q * q - x * x * y * y * y <= 0; },
};

// Lettering mask → chart: effect, then border (1 square of space per `padding`), 2 blank squares of fabric around.
export function composeText(m: TextMask, o: TextLayout): Pattern {
  if (!m.width) throw new Error("Type some text first.");
  // Layers on a working grid with room for the effect: 0 empty, 1 text, 2 effect, 3 border.
  const e = o.effect === "none" ? 0 : 1, W = m.width + 2 * e, H = m.height + 2 * e, layer = new Uint8Array(W * H);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.mask[y * m.width + x]) layer[(y + e) * W + x + e] = 1;
  if (o.effect !== "none") {
    const text = layer.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (text[y * W + x]) continue;
      const hit = o.effect === "shadow" ? x > 0 && y > 0 && text[(y - 1) * W + x - 1] === 1 : [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => text[(y + dy) * W + x + dx] === 1 && x + dx >= 0 && x + dx < W));
      if (hit) layer[y * W + x] = 2;
    }
  }
  let grid: { layer: Uint8Array; width: number; height: number } = { layer, width: W, height: H };
  if (o.border !== "none") grid = addBorder(grid, o.border, Math.max(0, Math.round(o.padding)));
  const margin = 2, width = grid.width + margin * 2, height = grid.height + margin * 2;
  const used = [1, 2, 3].filter(l => grid.layer.includes(l)), index = new Map(used.map((l, i) => [l, i]));
  const thread = { 1: o.text, 2: o.effectThread, 3: o.borderThread } as Record<number, Thread>;
  const cells = new Array<number>(width * height).fill(-1);
  for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) { const l = grid.layer[y * grid.width + x]; if (l) cells[(y + margin) * width + x + margin] = index.get(l)!; }
  // Two layers in the same thread share one key entry.
  const palette: Thread[] = [], remap = used.map(l => { const t = thread[l], k = palette.findIndex(p => p.code === t.code); if (k >= 0) return k; palette.push(t); return palette.length - 1; });
  return { version: 1, title: o.title.replace(/\s+/g, " ").trim().slice(0, 120) || "Lettering", width, height, cells: cells.map(c => c < 0 ? -1 : remap[c]), palette, fabricCount: o.fabricCount, strands: 2, notes: "", testStitched: false, canvas: { left: 0, top: 0, width, height } };
}

function addBorder(g: { layer: Uint8Array; width: number; height: number }, border: Exclude<TextBorder, "none">, padding: number) {
  if (border === "double") { const inner = addBorder(g, "square", padding); return addBorder(inner, "square", 1); }
  const inside = SHAPES[border];
  // Half-size of the box the border must clear (content + padding + the border square itself).
  const hw = g.width / 2 + padding + .5, hh = g.height / 2 + padding + .5;
  let a0 = hw, b0 = hh;
  if (border === "circle") a0 = b0 = Math.max(hw, hh);
  // Smallest scale whose shape contains every point along the box's edge.
  const pts: [number, number][] = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push([-hw + 2 * hw * t, -hh], [-hw + 2 * hw * t, hh], [-hw, -hh + 2 * hh * t], [hw, -hh + 2 * hh * t]); }
  const fits = (k: number) => pts.every(([x, y]) => inside(x / (a0 * k), y / (b0 * k), a0 * k, b0 * k));
  let lo = 1, hi = 1; while (!fits(hi)) hi *= 1.5;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
  // Same margin both sides, so the shape is centred exactly on the text (odd and even sizes alike).
  const a = a0 * hi, b = b0 * hi, mx = Math.ceil(a - g.width / 2) + 1, my = Math.ceil(b - g.height / 2) + 1;
  const width = g.width + 2 * mx, height = g.height + 2 * my, cx = width / 2, cy = height / 2;
  const isIn = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && inside((x + .5 - cx) / a, (y + .5 - cy) / b, a, b);
  const layer = new Uint8Array(width * height), ox = mx, oy = my;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (isIn(x, y) && (!isIn(x - 1, y) || !isIn(x + 1, y) || !isIn(x, y - 1) || !isIn(x, y + 1))) layer[y * width + x] = 3;
  for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) { const l = g.layer[y * g.width + x]; if (l) layer[(y + oy) * width + x + ox] = l; }
  return trimGrid({ layer, width, height });
}
function trimGrid(g: { layer: Uint8Array; width: number; height: number }) {
  const t = trimMask({ mask: g.layer, width: g.width, height: g.height });
  return { layer: t.mask, width: t.width, height: t.height };
}
