// Listing images drawn from the patterns themselves: the 3:4 cover (for listings without a cover photo) and the 1:1 images
// after it. The designs are as large as they fit,
// whatever their shape (one motif, a bundle of them, bookmarks, banners), in the shop's infographic look. Always solid
// stitches, in their close-up form at every size. Shared by the browser and MCP exports.
import { shiftBackstitch, strokeBackstitch } from "./backstitch";
import { brandLabel, type Theme } from "./brand";
import { backdrop, card, setTheme, tracked } from "./listing-graphics";
import type { Box } from "./listing-grid";
import { trimPattern } from "./pattern";
import { renderPatternStitchCanvas } from "./stitch-texture";
import { videoThreads } from "./stitch-video";
import type { Pattern } from "./types";

type Ctx = CanvasRenderingContext2D;
// The design cut to its own stitches: blank fabric round it would only make it smaller.
const cropped = (p: Pattern) => trimPattern({ ...p, canvas: undefined });
function part(p: Pattern, r: Box): Pattern {
  const cells = Array.from({ length: r.w * r.h }, (_, i) => p.cells[(r.y + Math.floor(i / r.w)) * p.width + r.x + i % r.w]);
  return { ...p, width: r.w, height: r.h, cells, canvas: undefined, backstitch: shiftBackstitch(p.backstitch, -r.x, -r.y) };
}
// The stitched design centred in `box`, as large as it fits.
function draw(ctx: Ctx, p: Pattern, box: Box, scale: number) {
  const k = Math.min(box.w / p.width, box.h / p.height), w = p.width * k, h = p.height * k, x = box.x + (box.w - w) / 2, y = box.y + (box.h - h) / 2;
  const s = renderPatternStitchCanvas(p, p.palette.map(t => t.rgb as [number, number, number]), Math.max(1, Math.ceil(k * scale)), true, "solid", true);
  ctx.drawImage(s, x, y, w, h);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); strokeBackstitch(ctx, p.backstitch, k, x, y); ctx.restore();
}

// Designs of any shape in `box`, in rows that fill its width: shared out so every row is about as wide, with as many rows
// as make the designs largest. Boxes come back in the order of `shapes`.
export function coverLayout(shapes: { width: number; height: number }[], box: Box, gap: number): Box[] {
  const ratio = shapes.map(s => s.width / s.height), sum = (row: number[]) => row.reduce((a, i) => a + ratio[i], 0), total = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const widest = shapes.map((_, i) => i).sort((a, b) => ratio[b] - ratio[a]);
  let best = { area: 0, rows: [] as number[][], heights: [] as number[] };
  for (let count = 1; count <= shapes.length; count++) {
    const rows = Array.from({ length: count }, () => [] as number[]);
    for (const i of widest) rows.reduce((a, b) => sum(b) < sum(a) ? b : a).push(i);
    const full = rows.map(r => Math.min(box.h, (box.w - gap * (r.length - 1)) / sum(r))), k = Math.max(0, Math.min(1, (box.h - gap * (count - 1)) / total(full)));
    const heights = full.map(h => h * k), area = total(rows.map((r, i) => sum(r) * heights[i] ** 2));
    if (area > best.area) best = { area, rows, heights };
  }
  const { rows, heights } = best, out: Box[] = [];
  const vGap = rows.length > 1 ? Math.min(gap * 2, (box.h - total(heights)) / (rows.length - 1)) : 0;
  let y = box.y + (box.h - total(heights) - vGap * (rows.length - 1)) / 2;
  rows.forEach((row, r) => {
    const h = heights[r], w = sum(row) * h, space = row.length > 1 ? Math.min(gap * 2.2, (box.w - w) / (row.length - 1)) : 0;
    let x = box.x + (box.w - w - space * (row.length - 1)) / 2;
    // Every other row starts with its narrowest design, so the wide ones do not stack up on one side.
    for (const i of r % 2 ? row : [...row].reverse()) { out[i] = { x, y, w: ratio[i] * h, h }; x += out[i].w + space; }
    y += h + vGap;
  });
  return out;
}

// The fullest window of the design for a close-up, the one with more colours when two are as full.
function fullest(p: Pattern, w: number, h: number): Box {
  let best = { x: 0, y: 0, w, h }, top = -1;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 8));
  for (let y = 0; y + h <= p.height; y += step) for (let x = 0; x + w <= p.width; x += step) {
    const cells = part(p, { x, y, w, h }).cells.filter(c => c >= 0), score = cells.length / (w * h) + new Set(cells).size / p.palette.length / 2;
    if (score > top) { top = score; best = { x, y, w, h }; }
  }
  return best;
}

// The designs in `box`. One long thin design (a bookmark, a banner) leaves half the cover empty, so a close-up of its
// stitches stands beside it.
function art(ctx: Ctx, list: Pattern[], box: Box, scale: number, T: Theme) {
  const [p] = list, shape = p.width / p.height, long = list.length === 1 && (shape < 0.5 || shape > 2);
  if (!long) return coverLayout(list, box, box.w * 0.025).forEach((slot, i) => draw(ctx, list[i], slot, scale));
  const tall = shape < 1, gap = box.w * 0.06;
  const whole = tall ? { ...box, w: Math.min(box.w * 0.42, box.h * shape) } : { ...box, h: Math.min(box.h * 0.42, box.w / shape) };
  const close = tall ? { x: box.x + whole.w + gap, y: box.y, w: box.w - whole.w - gap, h: box.h } : { x: box.x, y: box.y + whole.h + gap, w: box.w, h: box.h - whole.h - gap };
  draw(ctx, p, whole, scale);
  // Half the design's short side, within 26 to 60 stitches, in the window's own shape.
  const short = Math.min(p.width, p.height), across = Math.min(short, Math.max(26, Math.min(60, Math.round(short / 2)))), r = tall ? { w: across, h: Math.round(across * close.h / close.w) } : { w: Math.round(across * close.w / close.h), h: across };
  const region = fullest(p, Math.min(p.width, r.w), Math.min(p.height, r.h)), k = Math.min(close.w / region.w, close.h / region.h), w = region.w * k, h = region.h * k;
  const at = { x: close.x + (close.w - w) / 2, y: close.y + (close.h - h) / 2, w, h };
  ctx.fillStyle = "#ffffff"; ctx.fillRect(at.x, at.y, w, h);
  draw(ctx, part(p, region), at, scale);
  ctx.strokeStyle = T.ink; ctx.lineWidth = 5; ctx.strokeRect(at.x, at.y, w, h);
  ctx.font = `700 46px ${T.sans}`; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const tag = ctx.measureText("Close-up").width + 56;
  ctx.fillStyle = T.ink; ctx.fillRect(at.x, at.y + h - 84, tag, 84); ctx.fillStyle = "#ffffff"; ctx.fillText("Close-up", at.x + 28, at.y + h - 40);
}

// One line of text; `spacing` tracks capitals. Returns its width.
function line(ctx: Ctx, t: string, x: number, y: number, font: string, ink: string, { align = "left", spacing = 0 }: { align?: "left" | "center" | "right"; spacing?: number } = {}) {
  ctx.font = font; ctx.fillStyle = ink; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  const w = ctx.measureText(t).width + spacing * (t.length - 1), from = align === "left" ? x : align === "right" ? x - w : x - w / 2;
  if (spacing) tracked(ctx, t, from + w / 2, y, spacing); else ctx.fillText(t, from, y);
  return w;
}
// The small INSTANT PDF tag, right-aligned at `right`: a black pill, or the second look's mustard box.
function tag(ctx: Ctx, T: Theme, right: number, cy: number) {
  const fable = T.id === "fable", text = fable ? "Instant PDF" : "INSTANT PDF", font = fable ? `500 48px ${T.serif}` : `700 36px ${T.sans}`, spacing = fable ? 0 : 3;
  ctx.font = font;
  const w = ctx.measureText(text).width + spacing * (text.length - 1) + 64, h = fable ? 92 : 76;
  ctx.fillStyle = fable ? T.gold : T.bar; ctx.beginPath(); ctx.roundRect(right - w, cy - h / 2, w, h, fable ? 0 : h / 2); ctx.fill();
  line(ctx, text, right - w / 2, cy + (fable ? 17 : 13), font, fable ? T.ink : T.barInk, { align: "center", spacing });
}
// The name in `room`, in two lines when one would be small; `size` is the largest one line gets. `bottom`: its baseline.
function heading(ctx: Ctx, name: string, x: number, bottom: number, room: number, size: number, font: string, ink: string) {
  const fit = (lines: string[], max: number) => { ctx.font = `500 ${max}px ${font}`; return Math.min(max, max * room / Math.max(...lines.map(t => ctx.measureText(t).width))); };
  const words = name.split(/\s+/);
  let lines = [name];
  if (words.length > 1 && fit(lines, size) < size * 0.56) {
    // The break that leaves the two lines most alike in width.
    const breaks = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
    lines = breaks.reduce((a, b) => fit(b, 1000) > fit(a, 1000) ? b : a);
  }
  const px = fit(lines, lines.length > 1 ? size * 0.56 : size);
  if (lines.length > 1) bottom += 20;
  lines.forEach((t, i) => line(ctx, t, x, bottom - (lines.length - 1 - i) * px * 0.95, `500 ${px}px ${font}`, ink));
}
function sheet(size: number, H: number) {
  const canvas = document.createElement("canvas"), S = size / 2000;
  canvas.width = size; canvas.height = Math.round(H * S);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high"; ctx.setTransform(S, 0, 0, S, 0, 0);
  return { canvas, ctx, S };
}

// The designs' size and thread colours.
function facts(designs: Pattern[], fable: boolean) {
  // The largest design's own size, never one design's width with another's height.
  const sizes = designs.map(d => d.canvas ? d : trimPattern(d)), largest = sizes.reduce((a, b) => b.width * b.height > a.width * a.height ? b : a);
  const upTo = sizes.every(d => d.width === largest.width && d.height === largest.height) ? "" : "Up to ", colours = new Set(designs.map(cropped).flatMap(videoThreads).map(t => `${t.code}:${t.rgb}`)).size;
  return `${upTo}${largest.width} × ${largest.height} stitches  ·  ${colours} DMC ${fable ? "color" : "colour"}${colours === 1 ? "" : "s"}`;
}

// The top of every image: how many designs, the name, their size and colours and what they are, `w` wide from x, y and at
// `k` of the cover's size. Returns where it ends.
function header(ctx: Ctx, T: Theme, designs: Pattern[], title: string, x: number, y: number, w: number, k = 1) {
  const count = designs.length, bundle = count > 1, what = bundle ? "Cross stitch patterns" : "Cross stitch pattern", name = title.trim() || what, right = w / k;
  const fable = T.id === "fable", detail = facts(designs, fable);
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  if (fable) {
    // The number on the right: never the SoraStitch template in other colours. The cover has its tag in the footer.
    const n = bundle ? line(ctx, String(count), right, 275, `500 370px ${T.serif}`, T.ink, { align: "right" }) + 60 : 0;
    heading(ctx, name, -4, 105, right - n, 170, T.serif, T.ink);
    line(ctx, detail, 0, 211, `500 56px ${T.sans}`, T.ink); line(ctx, what, 0, 279, `500 56px ${T.sans}`, T.soft);
    if (k < 1) tag(ctx, T, right - n, 253);
    ctx.fillStyle = T.ink; ctx.fillRect(0, 330, right, 4);
  } else {
    let left = 0;
    if (bundle) {
      left += line(ctx, String(count), -6, 271, `700 370px ${T.sans}`, T.ink) + 28;
      ctx.fillStyle = T.ink; ctx.fillRect(left, 0, 3, 271); left += 42;
    }
    heading(ctx, name, left, 105, right - left, 150, T.serif, T.ink);
    const text = detail.toUpperCase(), font = `700 44px ${T.sans}`, room = right - left - 4;
    ctx.font = font;
    const px = Math.min(44, 44 * (room - 5 * text.length) / ctx.measureText(text).width);
    line(ctx, text, left + 4, 199, `700 ${px}px ${T.sans}`, T.ink, { spacing: 5 });
    line(ctx, what.toUpperCase(), left + 4, 269, font, T.ink, { spacing: 5 }); tag(ctx, T, right, 253);
  }
  ctx.restore();
  return y + (fable ? 334 : 271) * k;
}

// Every design in its own equal place, all about as big to the eye, with space round them; a shorter row is centred.
// Long shapes (bookmarks, banners) fill their place instead.
const isLong = (s: { width: number; height: number }) => s.width > s.height * 2 || s.height > s.width * 2;
export function evenLayout(shapes: { width: number; height: number }[], box: Box, fill = 0.84): { place: Box; design: Box }[] {
  const n = shapes.length, long = shapes.some(isLong);
  let best = { size: 0, out: [] as { place: Box; design: Box }[] };
  for (let rows = 1; rows <= n; rows++) {
    const few = Math.floor(n / rows), extra = n % rows, w = box.w / (few + (extra ? 1 : 0)), h = box.h / rows, fit = (s: { width: number; height: number }) => Math.min(w * fill / s.width, h * fill / s.height);
    // The same area for every design: the largest that nearly all of them can have in their place.
    const areas = shapes.map(s => fit(s) ** 2 * s.width * s.height).sort((a, b) => a - b), area = long ? Infinity : areas[Math.floor(n / 4)], size = (long ? areas.reduce((a, b) => a + b, 0) : area) * (extra ? 1 : 1.4);
    // Full rows look tidier, so they win over slightly larger designs.
    if (size <= best.size) continue;
    let i = 0;
    const out = Array.from({ length: rows }, (_, r) => { const across = few + (r < extra ? 1 : 0); return Array.from({ length: across }, (_, c) => {
      const s = shapes[i++], k = Math.min(fit(s), Math.sqrt(area / (s.width * s.height))), place = { x: box.x + (box.w - across * w) / 2 + c * w, y: box.y + r * h, w, h };
      return { place, design: { x: place.x + (w - s.width * k) / 2, y: place.y + (h - s.height * k) / 2, w: s.width * k, h: s.height * k } };
    }); }).flat();
    best = { size, out };
  }
  return best.out;
}
// The same places for designs without cards: larger, with the rows or columns pulled together where they stand further
// apart than the other way.
export function closeLayout(shapes: { width: number; height: number }[], box: Box): Box[] {
  const slots = evenLayout(shapes, box, 0.93), { w, h } = slots[0].place, wide = Math.max(...slots.map(s => s.design.w)), high = Math.max(...slots.map(s => s.design.h));
  const gap = Math.min(w - wide, h - high) * 1.5, kx = Math.min(1, (wide + gap) / w), ky = Math.min(1, (high + gap) / h), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  return slots.map(({ place: p, design: d }) => ({ ...d, x: d.x + (cx - p.x - w / 2) * (1 - kx), y: d.y + (cy - p.y - h / 2) * (1 - ky) }));
}
// Every design on its own card in `box`.
function cards(ctx: Ctx, T: Theme, list: Pattern[], box: Box, scale: number) {
  const g = 15;
  evenLayout(list, { x: box.x - g, y: box.y - g, w: box.w + 2 * g, h: box.h + 2 * g }).forEach(({ place: p, design }, i) => {
    const b = { x: p.x + g, y: p.y + g, w: p.w - 2 * g, h: p.h - 2 * g };
    if (T.id === "fable") { ctx.fillStyle = "#edf1f6"; ctx.fillRect(b.x, b.y, b.w, b.h); } else card(ctx, b);
    draw(ctx, list[i], design, scale);
  });
}
// The designs straight on the page; long shapes side by side or stacked, as large as they fit.
function spread(ctx: Ctx, T: Theme, list: Pattern[], box: Box, scale: number) {
  if (list.some(isLong)) art(ctx, list, { x: box.x + 40, y: box.y + 40, w: box.w - 80, h: box.h - 80 }, scale, T);
  else closeLayout(list, box).forEach((design, i) => draw(ctx, list[i], design, scale));
}
// The 3:4 cover (image 01) in the infographics' frame: the header, the designs together (on one white card in the SoraStitch look), the shop's name.
export function renderAutoCover(designs: Pattern[], { title, shop }: { title: string; shop: string }, size = 2000): HTMLCanvasElement {
  const T = setTheme(shop), fable = T.id === "fable", H = 2667, { canvas, ctx, S } = sheet(size, H);
  backdrop(ctx, 2000, H);
  const x = fable ? 74 : 110, w = 2000 - 2 * x, y = header(ctx, T, designs, title, x, fable ? 85 : 120, w) + 50, box = { x, y, w, h: H - (fable ? 190 : 200) - y };
  if (!fable) card(ctx, box);
  spread(ctx, T, designs.map(cropped), fable ? box : { x: box.x + 35, y: box.y + 35, w: box.w - 70, h: box.h - 70 }, S);
  if (fable) { line(ctx, T.wordmark ?? shop, x, 2608, `500 64px ${T.serif}`, T.ink); tag(ctx, T, x + w, 2588); }
  else line(ctx, brandLabel(shop), 1000, 2565, `500 62px ${T.serif}`, T.ink, { align: "center", spacing: 18 });
  return canvas;
}

// The 1:1 images that follow the cover, in the same frame with only its header: every design on its own card (bundles
// only), then the designs together, on one white card in the SoraStitch look.
const SQUARE_HEADER = 0.8;
export const squareCount = (designs: number) => designs > 1 ? 2 : 1;
export function renderAutoSquares(designs: Pattern[], { title, shop }: { title: string; shop: string }, size = 2000): { name: string; canvas: HTMLCanvasElement }[] {
  const T = setTheme(shop), fable = T.id === "fable", n = designs.length, x = fable ? 60 : 90, w = 2000 - 2 * x;
  const square = (name: string, body: (ctx: Ctx, box: Box, scale: number) => void) => {
    const { canvas, ctx, S } = sheet(size, 2000);
    backdrop(ctx, 2000, 2000);
    const y = header(ctx, T, designs, title, x, fable ? 68 : 95, w, SQUARE_HEADER) + 40;
    body(ctx, { x, y, w, h: 2000 - x - y }, S);
    return { name, canvas };
  };
  return [
    ...(n > 1 ? [square("pattern-tiles", (ctx, box, S) => cards(ctx, T, designs.map(cropped), box, S))] : []),
    square(n > 1 ? "all-patterns" : "pattern", (ctx, box, S) => { if (!fable) card(ctx, box); spread(ctx, T, designs.map(cropped), { x: box.x + 25, y: box.y + 25, w: box.w - 50, h: box.h - 50 }, S); }),
  ];
}
