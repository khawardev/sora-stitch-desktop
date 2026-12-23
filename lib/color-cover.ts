import { cellPath, COLOR_DEFAULTS, COLORS, eachCell, gridSpan, imageToColor, neighbours, ROW, SHAPES, type ColorGrid, type Shape } from "./color-mosaic";
import { FONT_5X7 } from "./pixel-font";
import type { PixelBuffer } from "./types";

// Front covers for the colour mystery book, painted from the book's own pictures. Everything is measured in inches × `u`
// (pixels per inch). The canvas runs from the spine fold to the outside bleed; text stays inside `live`.
export const COVER_DESIGNS = {
  bright: "Bright", question: "Question mark", pencil: "Pencil reveal", shapes: "Four shapes", burst: "Burst", letters: "Letter tiles",
} as const;
export type CoverDesign = keyof typeof COVER_DESIGNS;
// 3D objects for a numbered title (public/cover-props). Without them a cover paints the same, only plainer.
export const PROPS = ["glass", "pencils", "mascot"] as const;
export type Props = Partial<Record<(typeof PROPS)[number], CanvasImageSource & { width: number; height: number }>>;
// `soft`: big rounded background squares in dim colours, and a strip of the palette along the top.
export type CoverInput = { soft?: boolean; props?: Props; title: string; author: string; count: number; pictures: PixelBuffer[]; shapes: Shape[] };
export type Ctx = CanvasRenderingContext2D;
export type Face = { ctx: Ctx; u: number; W: number; H: number; x0: number; x1: number; y0: number; y1: number; cx: number };
const INK = "#07070a", FONT = "Manrope, sans-serif";
export const css = (v: number) => v < 0 ? "#ffffff" : `rgb(${COLORS[v].rgb.join()})`;
export const colour = (name: string) => css(COLORS.findIndex(c => c.name === name));
export const isDark = (v: number) => v >= 0 && COLORS[v].rgb[0] * .3 + COLORS[v].rgb[1] * .59 + COLORS[v].rgb[2] * .11 < 130;
// The same "random" 0–1 for the same cell every time, so a cover never changes between preview and download.
export const noise = (i: number, seed = 1) => { const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); };
const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- Lettering ----------
type Style = { font?: string; fill?: string | CanvasGradient; chunky?: number; spacing?: number; align?: CanvasTextAlign };
function setFont(ctx: Ctx, size: number, { font = FONT, spacing = 0, align = "center" }: Style) {
  ctx.font = `${font === FONT ? 700 : 400} ${size}px ${font}`; ctx.letterSpacing = `${size * spacing}px`; ctx.textAlign = align; ctx.textBaseline = "alphabetic";
}
// Draws one line no wider than `width`; `chunky` thickens and rounds the letters. Returns the size used.
export function line(ctx: Ctx, s: string, x: number, y: number, size: number, width: number, style: Style = {}) {
  setFont(ctx, size, style);
  const w = ctx.measureText(s).width + size * (style.chunky ?? 0);
  if (w > width) { size *= width / w; setFont(ctx, size, style); }
  ctx.fillStyle = ctx.strokeStyle = style.fill ?? "#fff";
  if (style.chunky) { ctx.lineJoin = "round"; ctx.lineWidth = size * style.chunky; ctx.strokeText(s, x, y); }
  ctx.fillText(s, x, y);
  ctx.letterSpacing = "0px";
  return size;
}
const lines = (title: string) => title.split("|").map(s => s.trim().toUpperCase()).filter(Boolean);
// ---------- A title that starts with a number: "101 Color by Number | Mysteries" ----------
export const BIG: Style = { chunky: .1, spacing: .02 }, CAP = .72;
const halves = (s: string) => { const w = s.split(" "); if (w.length < 2) return [s]; const cut = w.slice(1).map((_, k) => k + 1).sort((a, b) => Math.abs(w.slice(0, a).join(" ").length - s.length / 2) - Math.abs(w.slice(0, b).join(" ").length - s.length / 2))[0]; return [w.slice(0, cut).join(" "), w.slice(cut).join(" ")]; };
function numbered(title: string) {
  const [first = "", ...rest] = lines(title), m = /^(\d{2,3})\s+(.+)$/.exec(first);
  return m && { number: m[1], words: m[2], last: rest.join(" ") };
}
type Numbered = NonNullable<ReturnType<typeof numbered>>;
// The number beside two rows of words, all one block, with the last part across the full width below. `tiles` fills the number with colour cells.
function sideBySide(f: Face, t: Numbered, y: number, accent: string, tiles: boolean) {
  const { ctx, u } = f, w = f.x1 - f.x0, gap = .24 * u, two = halves(t.words), lead = .17 * u;
  const tall = (right: number) => two.reduce((a, s) => a + fitSize(ctx, s, right, BIG) * CAP, lead * (two.length - 1)), numberWidth = (h: number) => h / CAP * 100 / fitSize(ctx, t.number, 100, BIG);
  let right = w * .6; for (let k = 0; k < 40; k++) right += (w - gap - numberWidth(tall(right)) - right) * .4; // settles where both blocks are equally tall and fill the width
  const h = tall(right), size = h / CAP, nw = numberWidth(h);
  if (tiles) {
    const c = document.createElement("canvas"), pad = size * .1; c.width = Math.ceil(nw + pad * 2); c.height = Math.ceil(h + pad * 2);
    const x = c.getContext("2d")!; line(x, t.number, c.width / 2, pad + h, size, c.width, BIG);
    x.globalCompositeOperation = "source-in"; const p = .165 * u, paper = document.createElement("canvas"); paper.width = c.width; paper.height = c.height;
    const q = paper.getContext("2d")!; q.fillStyle = "#000"; q.fillRect(0, 0, c.width, c.height);
    for (let r = 0; r * p < c.height + p; r++) for (let k = 0; k * p < c.width + p; k++) cell(q, "square", (k + .5) * p, (r + .5) * p, p * 1.04, colour(RAINBOW[Math.min(11, Math.max(0, Math.floor((k * p / c.width * .8 + r * p / c.height * .2) * 12 + noise(r * 40 + k) * 1.2 - .6)))]));
    x.drawImage(paper, 0, 0); ctx.drawImage(c, f.x0 - pad, y - pad);
  } else line(ctx, t.number, f.x0 + nw / 2, y + h, size, nw * 1.01, { ...BIG, fill: accent });
  let at = y; for (const s of two) { const z = fitSize(ctx, s, right, BIG); at += z * CAP; line(ctx, s, f.x1 - right / 2, at, z, right * 1.01, BIG); at += lead; }
  y += h + .33 * u;
  if (t.last) { const st = { chunky: .1, spacing: .05 }, z = Math.min(1.5 * u, fitSize(ctx, t.last, w, st)); y += z * CAP; line(ctx, t.last, f.cx, y, z, w * 1.01, { ...st, fill: accent }); y += .3 * u; }
  return y;
}
// The number in coded cells, the words in white, the last part one letter to a tile.
function tileTitle(f: Face, t: Numbered, y: number, props?: Props) {
  const { ctx, u } = f, w = f.x1 - f.x0, p = .158 * u, down = 11, c = document.createElement("canvas"); c.width = 400; c.height = 60;
  const x = c.getContext("2d", { willReadFrequently: true })!, k = 30 / down, unit = 30 / CAP; line(x, t.number, 200, 45, unit, 400, { chunky: .1, spacing: .1 });
  const d = x.getImageData(0, 0, 400, 60).data, on: [number, number][] = [];
  for (let r = -1; r <= down; r++) for (let q = -70; q < 70; q++) { const X = Math.round(200 + (q + .5) * k), Y = Math.round(15 + (r + .5) * k); if (X >= 0 && X < 400 && d[(Y * 400 + X) * 4 + 3] > 127) on.push([q, r]); }
  const l = Math.min(...on.map(o => o[0])), cols = Math.max(...on.map(o => o[0])) - l + 1, t0 = Math.min(...on.map(o => o[1])), rowsN = Math.max(...on.map(o => o[1])) - t0 + 1, x0 = f.cx - cols * p / 2;
  on.forEach(([q, r], i) => { const v = COLORS.findIndex(a => a.name === RAINBOW[Math.min(11, Math.floor((q - l) / cols * 12))]), X = x0 + (q - l + .5) * p, Y = y + (r - t0 + .5) * p, open = noise(i, 9) > .87; cell(ctx, "square", X, Y, p, open ? "#fff" : css(v)); if (open) coded(ctx, v, X, Y, p * 1.25, "#55555d"); });
  y += rowsN * p + .2 * u;
  const z = Math.min(.95 * u, fitSize(ctx, t.words, w, BIG)); y += z * CAP; line(ctx, t.words, f.cx, y, z, w * 1.01, BIG); y += .2 * u;
  const side = (f.x1 - f.x0 - cols * p) / 4, mid = y - z * CAP - .4 * u - rowsN * p / 2;
  prop(f, props?.mascot, f.x0 + side * .92, mid, 1.85); prop(f, props?.pencils, f.x1 - side * .86, mid, 1.6);
  if (!t.last) return y;
  const letters = [...t.last], step = Math.min(w / letters.length, 1.05 * u), kinds: Shape[] = ["square", "dot", "hexagon"];
  letters.forEach((a, i) => { if (a === " ") return; const X = f.cx + (i - (letters.length - 1) / 2) * step, Y = y + step / 2, v = COLORS.findIndex(q => q.name === RAINBOW[Math.round(i / Math.max(1, letters.length - 1) * 11)]), shape = kinds[i % 3]; cell(ctx, shape, X, Y, step * (shape === "hexagon" ? .92 : 1), css(v)); line(ctx, a, X, Y + step * .23, step * .62, step, { chunky: .1, fill: isDark(v) ? "#fff" : "#000" }); });
  return y + step + .16 * u;
}
// Centred rows; the number's zero is a keyhole, and the last part sits on a tilted ribbon.
function keyholeTitle(f: Face, t: Numbered, y: number, hole: string, accent: string, band?: string) {
  const { ctx, u } = f, w = f.x1 - f.x0, h = 1.28 * u, size = h / CAP, st: Style = { chunky: .12 }, stroke = size * .06;
  const wide = [...t.number].map(c => { if (c === "0") return h * .92; setFont(ctx, size, st); return ctx.measureText(c).width * .92; }), gap = .13 * u; let x = f.cx - (wide.reduce((a, b) => a + b, 0) + gap * (wide.length - 1)) / 2;
  [...t.number].forEach((c, i) => {
    const X = x + wide[i] / 2;
    if (c === "0") { const Y = y + h / 2; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(X, Y, wide[i] / 2, h / 2 + stroke, 0, 0, 7); ctx.fill(); ctx.fillStyle = hole; ctx.beginPath(); ctx.arc(X, Y - h * .1, h * .17, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(X - h * .07, Y - h * .02); ctx.lineTo(X + h * .07, Y - h * .02); ctx.lineTo(X + h * .15, Y + h * .31); ctx.lineTo(X - h * .15, Y + h * .31); ctx.closePath(); ctx.fill(); }
    else line(ctx, c, X, y + h, size, W_ANY, st);
    x += wide[i] + gap;
  });
  y += h + .28 * u;
  for (const s of halves(t.words)) { const z = Math.min(1.02 * u, fitSize(ctx, s, w * .78, BIG)); y += z * CAP; line(ctx, s, f.cx, y, z, w, BIG); y += .2 * u; }
  return t.last ? ribbon(f, t.last, y + .06 * u, .8, accent, band) + .15 * u : y;
}
// Words on a tilted ribbon with its top at y. Returns the y below it.
export function ribbon(f: Face, s: string, y: number, max: number, words: string, band = "#000") {
  const { ctx, u } = f, w = f.x1 - f.x0, st = { spacing: .06, chunky: .1 }, z = Math.min(max * u, fitSize(ctx, s, w * .78, st)), h = z * 1.32;
  ctx.save(); ctx.translate(f.cx, y + h / 2); ctx.rotate(-.035); ctx.fillStyle = band; ctx.beginPath(); ctx.roundRect(-w * .42, -h / 2, w * .84, h, .14 * u); ctx.fill(); line(ctx, s, 0, z * .36, z, w * .8, { ...st, fill: words }); ctx.restore();
  return y + h;
}
const W_ANY = 1e9;
// An object `h` inches tall centred on (x, y), with a soft shadow.
export function prop(f: Face, img: Props[keyof Props], x: number, y: number, h: number, turn = 0, flip = false) {
  if (!img) return;
  const { ctx, u } = f, k = h * u / img.height;
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); if (flip) ctx.scale(-1, 1); ctx.imageSmoothingQuality = "high";
  ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = .16 * u; ctx.shadowOffsetY = .08 * u; ctx.drawImage(img, -img.width * k / 2, -h * u / 2, img.width * k, h * u); ctx.restore();
}
// The small line above the title. Returns the y below it.
function kicker(f: Face, input: CoverInput, y: number, ink: string, words = "BLACK BACKGROUNDS  •  " + shapeLine(input)) { const z = line(f.ctx, words, f.cx, y + .16 * f.u, .22 * f.u, f.x1 - f.x0, { fill: ink, spacing: .09 }); return y + z * CAP + .36 * f.u; }
export const LENS = { x: 145, y: 149, r: 102 }; // of glass.png, in its pixels
// A magnifying glass centred on (x, y) over grid `g` (top-left x0, y0, pitch p): its lens shows the page before it is coloured, enlarged.
function lens(f: Face, glass: NonNullable<Props["glass"]>, g: ColorGrid, x0: number, y0: number, p: number, x: number, y: number, tall: number, flip = false) {
  const { ctx, u } = f, k = tall * u / glass.height, lx = x + (LENS.x - glass.width / 2) * k * (flip ? -1 : 1), ly = y + (LENS.y - glass.height / 2) * k, rad = LENS.r * k, big = tall * .117 * u, reachOut = Math.ceil(rad / big) + 1;
  ctx.save(); ctx.beginPath(); ctx.arc(lx, ly, rad * 1.04, 0, 7); ctx.clip(); ctx.fillStyle = "#000"; ctx.fillRect(lx - rad * 2, ly - rad * 2, rad * 4, rad * 4);
  for (let q = -reachOut; q <= reachOut; q++) for (let c = -reachOut; c <= reachOut; c++) {
    const gx = Math.floor((lx - x0) / p) + c, gy = Math.floor((ly - y0) / p) + q, v = g.cells[Math.max(0, Math.min(g.rows - 1, gy)) * g.cols + Math.max(0, Math.min(g.cols - 1, gx))], X = lx + c * big, Y = ly + q * big, done = c + q < 0;
    cell(ctx, "square", X, Y, big, done ? css(v) : "#fff"); coded(ctx, v, X, Y, big * 1.2, !done ? "#55555d" : isDark(v) ? "rgba(255,255,255,.85)" : "rgba(0,0,0,.65)");
  }
  ctx.restore(); prop(f, glass, x, y, tall, 0, flip);
}
// The author on a black band along the bottom, in the title's lettering.
function authorBand(f: Face, author: string) {
  const { ctx, u } = f, name = author.toUpperCase(), h = .72 * u, z = Math.min(.33 * u, fitSize(ctx, name, (f.x1 - f.x0) * .85, BIG));
  ctx.fillStyle = "#000"; ctx.fillRect(0, f.H - h, f.W, h);
  line(ctx, name, f.cx, f.H - h + (h - .125 * u) / 2 + z * CAP / 2, z, W_ANY, BIG);
}

// Title rows: a long first part ("HIDDEN PICTURE") stacks its words, so they stay readable on a thumbnail.
const rows = (title: string) => lines(title).flatMap((s, i) => {
  const w = s.split(" ");
  if (i || s.length < 9 || w.length < 2) return [{ s, i }];
  const cut = w.map((_, k) => k + 1).slice(0, -1).sort((a, b) => Math.abs(w.slice(0, a).join(" ").length - s.length / 2) - Math.abs(w.slice(0, b).join(" ").length - s.length / 2))[0];
  return [{ s: w.slice(0, cut).join(" "), i }, { s: w.slice(cut).join(" "), i }];
});
// The title from `y` down: each row fills the width, up to `max` inches. Returns the y below it.
function heading(f: Face, input: CoverInput, y: number, max: number, fills: string[], width = f.x1 - f.x0) {
  const n = numbered(input.title); if (n) return sideBySide(f, n, y, fills[1] ?? "#fff", false);
  const w = width, caps = .72, style: Style = { chunky: .1, spacing: .035 };
  rows(input.title).forEach(({ s, i }) => {
    const size = Math.min(max * f.u, fitSize(f.ctx, s, w, style)), up = size * caps;
    line(f.ctx, s, f.cx, y + up, size, w, { ...style, fill: fills[i % fills.length] });
    y += up + size * .24;
  });
  return y;
}
export function fitSize(ctx: Ctx, s: string, width: number, style: Style) { setFont(ctx, 100, style); const w = ctx.measureText(s).width + 100 * (style.chunky ?? 0); ctx.letterSpacing = "0px"; return 100 * width / w; }
const strap = (i: CoverInput) => `${i.count} HIDDEN PICTURES`;
export const PLURAL: Record<Shape, string> = { square: "SQUARES", dot: "DOTS", diamond: "DIAMONDS", hexagon: "HEXAGONS" };
const shapeLine = (i: CoverInput) => i.shapes.map(s => PLURAL[s]).join("  •  ");
// A filled pill with a line of text in it, centred on cx.
function pill(f: Face, s: string, cx: number, cy: number, size: number, fill: string, ink: string) {
  const { ctx, u } = f; setFont(ctx, size * u, {}); const w = Math.min(ctx.measureText(s).width + size * u * 1.5, f.x1 - f.x0), h = size * u * 2;
  ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2); ctx.fill();
  line(ctx, s, cx, cy + size * u * .36, size * u, w - size * u, { fill: ink });
}
function foot(f: Face, input: CoverInput, ink = "#fff") { if (input.author) line(f.ctx, input.author, f.cx, f.y1, .2 * f.u, f.x1 - f.x0, { fill: ink }); }

// ---------- Pictures ----------
const dims = (shape: Shape, cols: number, ratio: number): [number, number] => { const r = Math.max(3, Math.round(cols * ratio / ROW[shape])); return [cols, shape === "square" ? r : r | 1]; };
const mosaic = (px: PixelBuffer, shape: Shape, cols: number, ratio: number, crop = true) => imageToColor(px, shape, { ...COLOR_DEFAULTS, crop }, dims(shape, cols, ratio));
// The plain background: the commonest border colour and everything it reaches from the border.
export function background(g: ColorGrid) {
  const edge: number[] = [], votes = new Map<number, number>(), out = new Set<number>();
  eachCell(g, i => { const c = i % g.cols, r = Math.floor(i / g.cols); if (!c || !r || r === g.rows - 1 || c >= g.cols - 2) { edge.push(i); votes.set(g.cells[i], (votes.get(g.cells[i]) ?? 0) + 1); } });
  const bg = [...votes].sort((a, b) => b[1] - a[1])[0][0], around = neighbours(g), todo = edge.filter(i => g.cells[i] === bg);
  while (todo.length) { const i = todo.pop()!; if (out.has(i)) continue; out.add(i); for (const j of around[i]) if (g.cells[j] === bg && !out.has(j)) todo.push(j); }
  return { colour: bg, cells: out };
}
// The part of a picture its subject fills, `ratio` = height ÷ width. `zoom` under 1 closes in on the top of the subject (its head).
function focus(px: PixelBuffer, ratio: number, zoom = 1, pad = .06): PixelBuffer {
  const g = mosaic(px, "square", 40, px.height / px.width), bg = background(g).cells, k = px.width / 40, xs: number[] = [], ys: number[] = [];
  eachCell(g, i => { if (!bg.has(i)) { xs.push(i % 40); ys.push(Math.floor(i / 40)); } });
  if (!xs.length) return px;
  const x0 = Math.min(...xs) * k, x1 = (Math.max(...xs) + 1) * k, y0 = Math.min(...ys) * k, y1 = (Math.max(...ys) + 1) * k;
  let w = (x1 - x0) * zoom, cx = (x0 + x1) / 2;
  if (zoom < 1) { const top = xs.filter((_, i) => ys[i] * k < y0 + w * ratio * .5); cx = (Math.min(...top) + Math.max(...top) + 1) / 2 * k; } else w = Math.max(w, (y1 - y0) / ratio);
  w *= 1 + pad * 2; const h = w * ratio, left = Math.round(cx - w / 2), up = Math.round(zoom < 1 ? y0 - h * pad : (y0 + y1) / 2 - h / 2), W = Math.round(w), H = Math.round(h), data = new Uint8ClampedArray(W * H * 4);
  // Outside the picture its edge repeats, so a plain background carries on.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const j = (Math.min(px.height - 1, Math.max(0, y + up)) * px.width + Math.min(px.width - 1, Math.max(0, x + left))) * 4; data.set(px.data.subarray(j, j + 4), (y * W + x) * 4); }
  return { width: W, height: H, data };
}
export function cell(ctx: Ctx, shape: Shape, x: number, y: number, p: number, fill: string) { ctx.fillStyle = fill; cellPath(ctx, shape, x, y, p); ctx.fill(); }
export function coded(ctx: Ctx, v: number, x: number, y: number, p: number, fill: string) { if (v < 0) return; ctx.fillStyle = fill; ctx.font = `700 ${p * .5}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(COLORS[v].code, x, y + p * .03); }
// Every cell of a grid whose top-left is at (x, y).
export const place = (g: ColorGrid, x: number, y: number, p: number, draw: (i: number, x: number, y: number, v: number) => void) => eachCell(g, (i, cx, cy) => draw(i, x + cx * p, y + cy * p, g.cells[i]));
function field(f: Face, shape: Shape, p: number, fill: (i: number, x: number, y: number) => string | null) {
  const cols = Math.ceil(f.W / p) + 2, g = { shape, cols, rows: Math.ceil(f.H / p / ROW[shape]) + 2 };
  eachCell(g, (i, x, y) => { const X = (x - 1) * p, Y = (y - 1) * p, c = fill(i, X, Y); if (c) cell(f.ctx, shape, X, Y, p, c); });
}
// Soft light behind a subject.
function glow(f: Face, x: number, y: number, r: number, rgb: string, strength: number) {
  const g = f.ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${rgb},${strength})`); g.addColorStop(1, `rgba(${rgb},0)`); f.ctx.fillStyle = g; f.ctx.fillRect(0, 0, f.W, f.H);
}
const RAINBOW = ["Magenta", "Red", "Red Orange", "Orange", "Golden Yellow", "Yellow", "Lime", "Green", "Mint", "Sky Blue", "Blue", "Lavender"];

// The bright design's wall: cells in the first picture's own background colour, a little darker towards the top.
export const brightColour = (i: Pick<CoverInput, "pictures">) => background(mosaic(i.pictures[0], "square", 40, 4 / 3)).colour;
export const shade = (v: number, k: number) => COLORS[Math.max(0, v)].rgb.map(c => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k));
function brightField(f: Face, v: number, p: number) {
  f.ctx.fillStyle = `rgb(${shade(v, -.45).join()})`; f.ctx.fillRect(0, 0, f.W, f.H);
  field(f, "square", p, (i, _, Y) => `rgb(${shade(v, (noise(i) - .5) * .16 - ease(f.H * .55, 0, Y) * .12).join()})`);
}

// The soft wall: squares .39" apart with a wide gap and round corners. `fill` gives a square's colour from its column and row.
export function softWall(f: Face, gap: string, fill: (c: number, r: number, i: number) => string) {
  const { ctx } = f, p = f.W / 22, d = p * .84;
  ctx.fillStyle = gap; ctx.fillRect(0, 0, f.W, f.H);
  for (let r = 0; r * p < f.H; r++) for (let c = 0; c < 22; c++) { ctx.fillStyle = fill(c, r, r * 22 + c); ctx.beginPath(); ctx.roundRect(c * p + (p - d) / 2, r * p + (p - d) / 2, d, d, d * .25); ctx.fill(); }
}
// Dark covers: every square is a very dark shade of a palette colour, neighbours alike, like a finished picture with the light off.
const WALL = ["Red", "Brown", "Dark Gray", "Magenta", "Purple", "Dark Blue", "Dark Gray", "Brown", "Orange", "Red", "Magenta", "Dark Gray"].map(n => COLORS.find(c => c.name === n)!.rgb);
function darkWall(f: Face) {
  const at = (c: number, r: number, size: number, seed: number) => { // smooth noise: patches about `size` squares wide
    const x = c / size, y = r / size, X = Math.floor(x), Y = Math.floor(y), u = ease(0, 1, x - X), v = ease(0, 1, y - Y), n = (a: number, b: number) => noise(a + b * 57, seed);
    return (n(X, Y) * (1 - u) + n(X + 1, Y) * u) * (1 - v) + (n(X, Y + 1) * (1 - u) + n(X + 1, Y + 1) * u) * v;
  };
  softWall(f, "#040405", (c, r, i) => {
    const rgb = WALL[Math.floor((at(c, r, 5, 3) * .9 + noise(i, 4) * .1) * WALL.length) % WALL.length], k = .13 + at(c, r, 4, 7) * .1 + noise(i, 5) * .03;
    return `rgb(${rgb.map(v => Math.round(6 + v * k * (v > 150 ? .85 : 1.1))).join()})`;
  });
}
const STRIP = ["Dark Red", "Red", "Red Orange", "Orange", "Golden Yellow", "Yellow", "Lime", "Green", "Dark Green", "Mint", "Sky Blue", "Blue", "Dark Blue", "Purple", "Lavender", "Magenta", "Pink", "Peach", "Cream", "Brown", "Dark Brown", "Black", "Dark Gray", "Light Gray"], STRIP_H = .28;
// All 24 colours along the top edge. `from`: where the trimmed cover starts; the outer colour runs on into the bleed.
function strip(f: Face, from: number, width: number) {
  const h = (.125 + STRIP_H) * f.u, w = width / STRIP.length;
  STRIP.forEach((n, i) => { const x = i ? from + i * w : 0; f.ctx.fillStyle = colour(n); f.ctx.fillRect(x, 0, (i === STRIP.length - 1 ? f.W : from + (i + 1) * w) - x + .5, h); });
}

// ---------- Designs ----------
const DRAW: Record<CoverDesign, (f: Face, i: CoverInput) => void> = {
  // The picture shows only through a giant question mark; around it the page is still dark, codes waiting.
  question(f, input) {
    const { ctx, u, W, H } = f, cols = 50, p = W / cols, mask = document.createElement("canvas"), m = 8;
    const end = heading(f, input, f.y0, 1.5, ["#fff", colour("Golden Yellow")]);
    mask.width = Math.ceil(W / m); mask.height = Math.ceil(H / m);
    const mx = mask.getContext("2d", { willReadFrequently: true })!, top = end + .1 * u, bottom = f.y1 - (input.author ? .4 : 0) * u;
    // Drawn, not typed: a font's own dot sits too close to the stem to stay apart in cells.
    const q = (bottom - top) / m, at = (x: number, y: number) => [f.cx / m + (x - .33) * q, top / m + y * q] as const;
    mx.lineWidth = .215 * q; mx.lineCap = "round"; mx.beginPath(); mx.moveTo(...at(.115, .33)); mx.arc(...at(.33, .325), .215 * q, Math.PI, Math.PI * 2.22); mx.quadraticCurveTo(...at(.33, .52), ...at(.33, .635)); mx.stroke();
    mx.beginPath(); mx.arc(...at(.33, .885), .115 * q, 0, 7); mx.fill();
    const alpha = mx.getImageData(0, 0, mask.width, mask.height).data;
    const inside = (x: number, y: number) => alpha[(Math.min(mask.height - 1, Math.max(0, Math.round(y / m))) * mask.width + Math.min(mask.width - 1, Math.max(0, Math.round(x / m)))) * 4 + 3] > 127;
    const tall = bottom - top, wide = tall * .68, g = mosaic(focus(input.pictures[0], tall / wide, 1, -.04), "square", Math.round(wide / p), tall / wide), x0 = f.cx - g.cols * p / 2, codes = mosaic(input.pictures[0], "square", cols, H / W);
    glow(f, f.cx, top + tall * .45, 4.6 * u, COLORS[Math.max(0, background(g).colour)].rgb.join(), .28);
    place(codes, 0, end - end % p, p, (i, x, y, v) => { if (y < H + p) { cell(ctx, "square", x, y, p, `rgba(38,38,50,${(ease(end, end + 1.2 * u, y) * .85).toFixed(2)})`); if (y > end + .8 * u) coded(ctx, v, x, y, p, "#4c4c5c"); } });
    place(g, x0, end - end % p + Math.round((top - end) / p) * p, p, (_, x, y, v) => { if (inside(x, y)) { ctx.fillStyle = "#000"; ctx.fillRect(x - p / 2, y - p / 2, p, p); cell(ctx, "square", x, y, p, css(v)); } });
    line(ctx, String(input.count), f.x0 + .95 * u, bottom - .62 * u, 1.1 * u, 1.9 * u, { chunky: .1, spacing: .03, fill: colour("Golden Yellow") });
    line(ctx, "HIDDEN", f.x0 + .95 * u, bottom - .28 * u, .27 * u, 1.9 * u, { spacing: .08 }); line(ctx, "PICTURES", f.x0 + .95 * u, bottom + .04 * u, .27 * u, 1.9 * u, { spacing: .08 });
    foot(f, input);
  },
  // A pencil colours the page in: finished on one side, codes on the other.
  pencil(f, input) {
    const { ctx, u, W, H } = f, end = heading(f, input, f.y0, 1.5, ["#fff", colour("Golden Yellow")]), cols = 40, p = W / cols, top = end + .12 * u;
    const g = mosaic(focus(input.pictures[0], (H - top) / W, .8), "square", cols, (H - top) / W), y0 = H - gridSpan(g).h * p, tip = { x: W * .64, y: top + (H - top) * .66 };
    const edge = (X: number, Y: number) => (X - tip.x) * .8 + (Y - tip.y) * .6 + Math.sin(Y / u * 2.4) * .16 * u;
    place(g, 0, y0, p, (i, X, Y, v) => {
      if (Y < top) return;
      const e = edge(X, Y) + (noise(i) - .5) * .5 * u;
      if (e < 0) cell(ctx, "square", X, Y, p, css(v)); else { cell(ctx, "square", X, Y, p, "#fff"); coded(ctx, v, X, Y, p, "#8b8b94"); }
    });
    // The pencil has the colour of the cell under its tip.
    const at = g.cells[Math.min(g.rows - 1, Math.floor((tip.y - y0) / p)) * cols + Math.floor(tip.x / p) - 1];
    ctx.save(); ctx.beginPath(); ctx.rect(0, top, W, H); ctx.clip(); pencilAt(ctx, tip.x, tip.y, -Math.PI / 4.2, 1.05 * u, 8 * u, css(at < 1 ? 7 : at)); ctx.restore();
    pill(f, strap(input), f.cx, f.y1 - (input.author ? .72 : .15) * u, .27, "#000", "#fff"); if (input.author) pill(f, input.author, f.cx, f.y1 - .12 * u, .17, "#000", "#fff");
  },
  // One picture in all four cell shapes.
  shapes(f, input) {
    const { ctx, u, W } = f;
    if (input.soft) darkWall(f); else field(f, "square", .3 * u, i => noise(i) > .82 ? "#1b1b24" : "#101016");
    const n = numbered(input.title); let y: number;
    if (n) y = sideBySide(f, n, kicker(f, input, f.y0, colour("Golden Yellow")), colour("Golden Yellow"), true) + .02 * u;
    else { y = heading(f, input, f.y0, 1.35, ["#fff", colour("Mint")]); line(ctx, shapeLine(input), f.cx, y + .24 * u, .25 * u, W * .86, { fill: colour("Golden Yellow"), spacing: .07 }); y += .48 * u; }
    const w = f.x1 - f.x0, h = f.y1 - y - (input.author ? .4 : 0) * u, gap = .08 * u, px = focus(input.pictures[0], h / w, .8);
    SHAPES.forEach((shape, k) => {
      const c = k % 2, r = k >> 1, cols = shape === "diamond" ? 34 : 44, g = mosaic(px, shape, cols, h / w), s = gridSpan(g), p = Math.max(w / s.w, h / s.h);
      ctx.save(); ctx.beginPath(); ctx.roundRect(f.x0 + c * (w + gap) / 2, y + r * (h + gap) / 2, (w - gap) / 2, (h - gap) / 2, .2 * u); ctx.clip();
      ctx.fillStyle = "#000"; ctx.fillRect(f.x0, y, w, h);
      place(g, f.x0 + (w - s.w * p) / 2, y + (h - s.h * p) / 2, p, (_, X, Y, v) => cell(ctx, shape, X, Y, p, css(v)));
      ctx.restore();
    });
    const glass = n && input.props?.glass, near = mosaic(px, "square", 44, h / w);
    if (glass) lens(f, glass, near, f.x0, y, w / 44, f.x0 + w * .27, y + h * .73, 2.9, true);
    if (!n) badge(f, input, f.cx, y + h / 2, .95);
    foot(f, input);
  },
  // The subject breaks up into flying cells.
  burst(f, input) {
    const { ctx, u, W, H } = f, end = heading(f, input, f.y0, 1.5, ["#fff", colour("Golden Yellow")]);
    line(ctx, strap(input), f.cx, end + .26 * u, .32 * u, W * .8, { spacing: .1 });
    const top = end + .75 * u, room = f.y1 - top - (input.author ? .3 : 0) * u, wide = W * .8, cols = 42, p = wide / cols, g = mosaic(focus(input.pictures[0], room / wide, 1, .02), "square", cols, room / wide), bg = background(g), x0 = f.cx - wide / 2;
    const body: { i: number; x: number; y: number; v: number }[] = []; place(g, x0, top, p, (i, x, y, v) => { if (!bg.cells.has(i)) body.push({ i, x, y, v }); });
    const ox = body.reduce((a, b) => a + b.x, 0) / body.length, oy = body.reduce((a, b) => a + b.y, 0) / body.length, base = COLORS[Math.max(0, bg.colour)].rgb.join();
    glow(f, ox, oy, 5.4 * u, base, .75);
    // Copies of the cells on the outline, thrown outwards: further, smaller and more turned.
    const around = neighbours(g), rim = body.filter(b => around[b.i].some(j => bg.cells.has(j)));
    rim.forEach(b => { for (let k = 0; k < 6; k++) {
      const n = noise(b.i, k + 2), a = Math.atan2(b.y - oy, b.x - ox) + (noise(b.i, k + 20) - .5) * .9, d = (.1 + n * n * 3.4) * u, s = p * (1 - n * .7) * (.7 + noise(b.i, k + 40) * .5), y = b.y + Math.sin(a) * d - n * .4 * u;
      if (y < end + .5 * u) continue; // never over the lettering
      ctx.save(); ctx.translate(b.x + Math.cos(a) * d, y); ctx.rotate((noise(b.i, k + 60) - .5) * n * 3); ctx.globalAlpha = 1 - n * .5; cell(ctx, "square", 0, 0, s, css(b.v)); ctx.restore();
    } });
    ctx.fillStyle = "#000"; for (const b of body) ctx.fillRect(b.x - p / 2, b.y - p / 2, p + 1, p + 1);
    for (const b of body) cell(ctx, "square", b.x, b.y, p, b.v === 0 ? "#2b2b33" : css(b.v));
    foot(f, input); void H;
  },
  // The first title line is itself a puzzle, over a wall of pictures still to be coloured.
  letters(f, input) {
    const { ctx, u } = f, all = rows(input.title), w = f.x1 - f.x0;
    if (input.soft) darkWall(f); else field(f, "square", .3 * u, i => noise(i) > .85 ? "#191921" : "#0f0f14");
    const n = numbered(input.title); let y = n ? tileTitle(f, n, kicker(f, input, f.y0, colour("Golden Yellow")), input.props) : f.y0;
    if (!n) all.filter(r => !r.i).forEach(({ s }, k) => {
      const letters = [...s].map(c => FONT_5X7[c] ?? FONT_5X7["?"]), wide = letters.reduce((a, l) => a + l[0].length + 1, -1), p = Math.min(w / wide, 1.32 * u / 7);
      let x = f.cx - wide * p / 2;
      letters.forEach((glyph, n) => {
        const v = COLORS.findIndex(c => c.name === RAINBOW[Math.round((n + k * .5) / Math.max(1, letters.length - .5) * 11) % 12]);
        glyph.forEach((row, r) => [...row].forEach((bit, q) => {
          if (bit !== "1") return;
          const X = x + (q + .5) * p, Y = y + (r + .5) * p, open = noise(n * 50 + r * 7 + q, k + 5) > .86;
          cell(ctx, "square", X, Y, p, open ? "#fff" : css(v)); coded(ctx, v, X, Y, p, open ? "#77777f" : isDark(v) ? "rgba(255,255,255,.6)" : "rgba(0,0,0,.45)");
        }));
        x += (glyph[0].length + 1) * p;
      });
      y += 7 * p + .2 * u;
    });
    y += .05 * u;
    if (!n) for (const { s } of all.filter(r => r.i)) { const st = { chunky: .1, spacing: .035 }, size = Math.min(1.1 * u, fitSize(ctx, s, w, st)); line(ctx, s, f.cx, y + size * .74, size, w, st); y += size * .74 + .22 * u; }
    if (!n) { line(ctx, strap(input), f.cx, y + .24 * u, .3 * u, w, { fill: colour("Golden Yellow"), spacing: .08 }); y += .46 * u; }
    // Six pictures, each coloured in a little further than the last.
    const bottom = f.y1 - (input.author ? .4 : 0) * u, cols = 3, gap = .16 * u, cw = (w - gap * 2) / cols, ch = (bottom - y - gap) / 2;
    for (let k = 0; k < 6; k++) {
      const shape = SHAPES[k % 4], g = mosaic(focus(input.pictures[k % input.pictures.length], ch / cw, 1, .08), shape, shape === "diamond" ? 17 : 24, ch / cw), s = gridSpan(g), p = Math.max(cw / s.w, ch / s.h), x = f.x0 + (k % cols) * (cw + gap), top = y + Math.floor(k / cols) * (ch + gap);
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, top, cw, ch, .12 * u); ctx.clip(); ctx.fillStyle = "#000"; ctx.fillRect(x, top, cw, ch);
      place(g, x + (cw - s.w * p) / 2, top + (ch - s.h * p) / 2, p, (i, X, Y, v) => { const open = (X - x) / cw + (Y - top) / ch + (noise(i) - .5) * .25 > [1.15, 1.3, 1.45, 1.6, 1.8, 3][k]; cell(ctx, shape, X, Y, p, open ? "#fff" : css(v)); if (open) coded(ctx, v, X, Y, p, "#8b8b94"); });
      ctx.restore();
    }
    foot(f, input);
  },
  // No black: the picture's own background colour fills the page.
  bright(f, input) {
    const { ctx, u, W, H } = f, cols = 44, p = W / cols, back = brightColour(input), gap = `rgb(${shade(back, -.23).join()})`;
    if (input.soft) softWall(f, gap, (_, r, i) => `rgb(${shade(back, (noise(i) - .5) * .13 - ease(14, 0, r) * .1).join()})`); else brightField(f, back, p);
    const dark = isDark(back), n = numbered(input.title), y = n ? keyholeTitle(f, n, kicker(f, input, f.y0, dark ? "#fff" : "#000", "BLACK PAGES  •  " + shapeLine(input)), "#000", colour("Yellow")) - .3 * u : heading(f, input, f.y0, 1.5, ["#fff", dark ? colour("Yellow") : "#000"]), top = y + .35 * u, h = H - top - (n ? 0 : input.author ? .5 : .25) * u, g = mosaic(focus(input.pictures[0], h / W, n ? .92 : 1, .03), "square", cols, h / W), bg = background(g);
    // An older title's badge takes whichever bottom corner the subject leaves emptier.
    const by = f.y1 - (input.author ? 1.3 : 1) * u; let lean = 0;
    place(g, 0, H - (n ? 0 : input.author ? .5 : .25) * u - gridSpan(g).h * p, p, (i, x, Y, v) => { if (bg.cells.has(i)) return; if (input.soft) { ctx.fillStyle = gap; ctx.fillRect(x - p / 2, Y - p / 2, p + 1, p + 1); const d = p * .92; ctx.fillStyle = css(v); ctx.beginPath(); ctx.roundRect(x - d / 2, Y - d / 2, d, d, d * .16); ctx.fill(); } else cell(ctx, "square", x, Y, p, css(v)); if (Y > by - u) lean += Math.abs(x - f.x1 + .95 * u) < u ? 1 : Math.abs(x - f.x0 - .95 * u) < u ? -1 : 0; });
    if (n && input.props?.glass) lens(f, input.props.glass, g, 0, H - gridSpan(g).h * p, p, f.x1 - 1.1 * u, top + h * (input.author ? .5 : .66), 2);
    if (!n) badge(f, input, lean > 0 ? f.x0 + .95 * u : f.x1 - .95 * u, by, .95); if (n) { if (input.author) authorBand(f, input.author); } else foot(f, input, dark ? "#fff" : "#000");
  },
};
// A round badge with the number of pictures.
function badge(f: Face, input: CoverInput, x: number, y: number, r: number) {
  const { ctx, u } = f; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(x, y, (r + .07) * u, 0, 7); ctx.fill();
  ctx.fillStyle = colour("Yellow"); ctx.beginPath(); ctx.arc(x, y, r * u, 0, 7); ctx.fill();
  line(ctx, String(input.count), x, y + .1 * r * u, .86 * r * u, 1.5 * r * u, { fill: "#000", chunky: .08 });
  line(ctx, "HIDDEN", x, y + .4 * r * u, .25 * r * u, 1.5 * r * u, { fill: "#000", spacing: .06 }); line(ctx, "PICTURES", x, y + .67 * r * u, .25 * r * u, 1.4 * r * u, { fill: "#000", spacing: .06 });
}

// A colouring pencil whose tip is at (x, y), pointing down-left; `angle` turns its body.
function pencilAt(ctx: Ctx, x: number, y: number, angle: number, w: number, length: number, fill: string) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle); // the body runs along +x from the tip
  const cone = w * 1.75, h = w / 2, poly = (pts: number[][], c: string) => { ctx.fillStyle = c; ctx.beginPath(); pts.forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)); ctx.closePath(); ctx.fill(); };
  ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = w * .5; ctx.shadowOffsetY = w * .25; poly([[0, 0], [cone, -h], [length, -h], [length, h], [cone, h]], fill); ctx.shadowColor = "transparent";
  // Wood, then the lead
  ctx.fillStyle = "#e9c08e"; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(cone, -h); ctx.quadraticCurveTo(cone * .86, -h * .66, cone, -h * .33); ctx.quadraticCurveTo(cone * .84, 0, cone, h * .33); ctx.quadraticCurveTo(cone * .86, h * .66, cone, h); ctx.closePath(); ctx.fill();
  poly([[0, 0], [cone * .34, -h * .34], [cone * .38, 0], [cone * .34, h * .34]], fill);
  // Three faces of a hexagonal barrel
  ctx.globalAlpha = .3; poly([[cone, -h], [length, -h], [length, -h * .33], [cone, -h * .33]], "#fff"); ctx.globalAlpha = .28; poly([[cone, h * .33], [length, h * .33], [length, h], [cone, h]], "#000");
  ctx.restore();
}

// Paints the front cover of a trim (inches) at `u` pixels per inch, with bleed at the top, bottom and right.
export function paintColorCover(ctx: Ctx, design: CoverDesign, input: CoverInput, [tw, th]: readonly [number, number], u: number) {
  const bleed = .125, inset = .45, W = (tw + bleed) * u, H = (th + bleed * 2) * u;
  ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
  const f: Face = { ctx, u, W, H, x0: inset * u, x1: (tw - inset) * u, y0: (bleed + inset + (input.soft ? .12 : 0)) * u, y1: (bleed + th - inset) * u, cx: tw / 2 * u };
  DRAW[design](f, input); if (input.soft) strip(f, 0, tw * u);
}
function wrapped(ctx: Ctx, s: string, x: number, y: number, size: number, width: number, style: Style) {
  let row = ""; setFont(ctx, size, style); ctx.letterSpacing = "0px"; const out: string[] = [];
  for (const w of s.split(" ")) { const next = row ? `${row} ${w}` : w; if (row && ctx.measureText(next).width > width) { out.push(row); row = w; } else row = next; }
  for (const l of [...out, row]) { line(ctx, l, x, y, size, width, style); y += size * 1.45; }
  return y;
}
// The back cover, plain black (with the colour strip) or a dark wall, the same behind every front; bleed on the left. The bottom right corner stays clear: KDP prints
// the barcode there (2 × 1.2", .25" from the edges).
export function paintColorBack(ctx: Ctx, input: CoverInput, [tw, th]: readonly [number, number], u: number) {
  const bleed = .125, inset = .45, W = (tw + bleed) * u, H = (th + bleed * 2) * u;
  const f: Face = { ctx, u, W, H, x0: (bleed + inset) * u, x1: (bleed + tw - inset) * u, y0: (bleed + inset) * u, y1: (bleed + th - inset) * u, cx: (bleed + tw / 2) * u }, w = f.x1 - f.x0;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  if (input.soft) { strip(f, bleed * u, tw * u); f.y0 += .2 * u; }
  else field(f, "square", W / 44, i => { const n = noise(i), l = Math.round(17 + n * 12 + (n > .9 ? 16 : 0)); return `rgb(${l},${l},${l + 5})`; }); // mostly dim, one in ten brighter

  // Headline and pitch
  let y = f.y0; const z = Math.min(.92 * u, fitSize(ctx, "EVERY PAGE HIDES", w * .92, BIG));
  y += z * CAP; line(ctx, "EVERY PAGE HIDES", f.cx, y, z, w, BIG);
  y = ribbon(f, "A PICTURE", y + .25 * u, .72, "#000", colour("Yellow")) + .4 * u;
  y = wrapped(ctx, "Match each code to its color, fill the cells and watch the picture appear. No drawing skills needed, just your pencils and a little curiosity.", f.cx, y, .2 * u, w * .9, {});

  // Three pictures, half coloured
  const palette = f.y1 - 3.75 * u, gap = .2 * u, wide = (w - gap * 2) / 3, room = palette - y, tall = Math.min(wide * 4 / 3, room - .3 * u), top = y + (room - tall) / 2 - .06 * u, rest = input.pictures.length > 1 ? input.pictures.slice(1) : input.pictures;
  for (let k = 0; k < 3; k++) {
    const shape = input.shapes[k % input.shapes.length] ?? "square", g = mosaic(rest[k % rest.length], shape, shape === "diamond" ? 21 : 29, tall / wide), s = gridSpan(g), p = Math.min(wide / s.w, tall / s.h), x0 = f.x0 + k * (wide + gap) + (wide - s.w * p) / 2, y0 = top + (tall - s.h * p) / 2;
    ctx.fillStyle = "#000"; ctx.fillRect(x0, y0, s.w * p, s.h * p);
    place(g, x0, y0, p, (_, x, q, v) => { const open = (x - x0) / (s.w * p) + 1 - (q - y0) / (s.h * p) < 1; cell(ctx, shape, x, q, p, open ? "#fff" : css(v)); if (open) coded(ctx, v, x, q, p * 1.1, "#77777f"); });
    if (!k && input.props?.glass) lens(f, input.props.glass, g, x0, y0, p, x0 + s.w * p * .4, y0 + s.h * p * .72, 1.35, true);
  }

  // The palette, names beside the colours (two words on two lines). It ends well above the barcode.
  const cw = w / 6, ch = .6 * u, d = .47 * u;
  COLORS.forEach((c, i) => {
    const x = f.x0 + (i % 6) * cw + d / 2, Y = palette + (Math.floor(i / 6) + .5) * ch;
    cell(ctx, "square", x, Y, d, css(i)); if (!i) { ctx.strokeStyle = "#ccc"; ctx.lineWidth = .012 * u; ctx.stroke(); }
    line(ctx, c.code, x, Y + .085 * u, .24 * u, d, { fill: isDark(i) ? "#fff" : "#000" }); c.name.split(" ").forEach((s, k, all) => line(ctx, s, x + d * .5 + .08 * u, Y + (.05 + (k - (all.length - 1) / 2) * .165) * u, .14 * u, cw - d - .12 * u, { align: "left" }));
  });
}
// The first page inside: the cover's lettering on plain black, no picture, the author at the bottom. Same shape as the front; `gutter` keeps it out of the binding.
export function paintColorTitle(ctx: Ctx, { title, subtitle, author }: { title: string; subtitle: string; author: string }, [tw, th]: readonly [number, number], u: number, gutter: number, band: string) {
  const bleed = .125, inset = .45, W = (tw + bleed) * u, H = (th + bleed * 2) * u, f: Face = { ctx, u, W, H, x0: gutter * u, x1: (tw - inset) * u, y0: (bleed + inset) * u, y1: (bleed + th - inset) * u, cx: (gutter + tw - inset) / 2 * u }, w = f.x1 - f.x0;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  const n = numbered(title), y = n ? keyholeTitle(f, n, H * .2, "#000", "#000", band) : heading(f, { title } as CoverInput, H * .25, 1.5, ["#fff", band]);
  if (subtitle) wrapped(ctx, subtitle, f.cx, y + .55 * u, .26 * u, w * .85, {});
  if (author) { const s = author.toUpperCase(), z = Math.min(.36 * u, fitSize(ctx, s, w * .85, BIG)); line(ctx, s, f.cx, f.y1 - .3 * u, z, W_ANY, BIG); }
}
export function colorTitleJpeg(info: { title: string; subtitle: string; author: string }, trim: readonly [number, number], gutter: number, ink: boolean) {
  const c = document.createElement("canvas"); c.width = Math.round((trim[0] + .125) * 300); c.height = Math.round((trim[1] + .25) * 300);
  paintColorTitle(c.getContext("2d")!, info, trim, 300, gutter, ink ? colour("Yellow") : "#fff");
  const url = c.toDataURL("image/jpeg", .95); c.width = c.height = 1;
  return url;
}
// The spine: title and author in capitals, in the title's lettering, reading top to bottom. Inches; KDP keeps text .0625" off the folds.
export function paintColorSpine(ctx: Ctx, title: string, author: string, [w, h]: readonly [number, number], u: number) {
  const style = { ...BIG, spacing: .07 }, s = [lines(title).join(" "), author.trim().toUpperCase()].filter(Boolean).join("   •   "), z = Math.min(.24, (w - .125) * .5) / CAP * u;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w * u, h * u);
  ctx.save(); ctx.translate(w * u / 2, h * u / 2); ctx.rotate(Math.PI / 2); const size = Math.min(z, fitSize(ctx, s, (h - 1) * u, style)); line(ctx, s, 0, size * CAP / 2, size, W_ANY, style); ctx.restore();
}
export function colorSpineJpeg(title: string, author: string, size: readonly [number, number], dpi = 600) {
  const c = document.createElement("canvas"); c.width = Math.round(size[0] * dpi); c.height = Math.round(size[1] * dpi);
  paintColorSpine(c.getContext("2d")!, title, author, size, dpi);
  const url = c.toDataURL("image/jpeg", .95); c.width = c.height = 1;
  return url;
}
// The same as a 300 DPI JPEG data URL. Browser only; load the fonts first (loadCoverFonts).
export function colorCoverJpeg(design: CoverDesign, input: CoverInput, trim: readonly [number, number], { dpi = 300, back = false } = {}) {
  const c = document.createElement("canvas"); c.width = Math.round((trim[0] + .125) * dpi); c.height = Math.round((trim[1] + .25) * dpi);
  const ctx = c.getContext("2d")!; if (back) paintColorBack(ctx, input, trim, dpi); else paintColorCover(ctx, design, input, trim, dpi);
  const url = c.toDataURL("image/jpeg", .92); c.width = c.height = 1;
  return url;
}
