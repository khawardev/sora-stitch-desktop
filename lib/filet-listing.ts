// Etsy listing images for a filet crochet pattern, in the same infographic look as the tapestry listing (frame, white
// cards, tracked labels): what's included, finished size and thread, the pattern preview, three ways to follow
// and how the order works. Plus the clean preview (the design alone, no grid) used to make the hero photo. Everything is
// drawn from the chart, so the images show exactly the squares sold.
import { bar, card, frame, label, orderGuide, setTheme, tracked } from "./listing-graphics";
import { createGrid } from "./listing-grid";
import { planFiletPages } from "./filet-pdf";
import { BLOCK, chartSymbols, filetComplexity, filetStats, gaugeText, otsu, rowRuns, runText, type FiletPattern } from "./filet";
import { brand } from "./brand";
import { renderTapestryHero, subjectBox } from "./tapestry-listing";

export const FILET_LISTING = [
  { id: "info-included", label: "What's included" },
  { id: "info-sizes", label: "Finished size and thread" },
  { id: "info-preview", label: "Pattern preview" },
  { id: "info-follow", label: "Three ways to follow" },
  { id: "info-order-download", label: "How your order works" },
] as const;
export type FiletListingId = (typeof FILET_LISTING)[number]["id"];
export const filetListingName = (i: number) => `${String(i + 1).padStart(2, "0")}-${FILET_LISTING[i].id}`;
export const FILET_HERO_HEADING = "FILET CROCHET PATTERN";

let SANS = "Manrope, sans-serif", INK = "#1d1d1b", SOFT = "#55554f", STRIPE = "#f6f6f4";
const applyShop = (shop: string) => { const t = setTheme(shop); ({ sans: SANS, ink: INK, soft: SOFT, stripe: STRIPE } = t); return t; };
type Box = { x: number; y: number; w: number; h: number };
const newCanvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const ctx = c.getContext("2d"); if (!ctx) throw new Error("Images aren't supported here."); return { c, ctx }; };
// The finished piece's proportions: a square is 1/spi wide and a row 1/rpi tall.
const pieceAspect = (p: FiletPattern) => (p.width / p.gauge.squaresPerInch) / (p.height / p.gauge.rowsPerInch);
const fit = (aspect: number, b: Box): Box => { const w = Math.min(b.w, b.h * aspect), h = w / aspect; return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h }; };
const INK_BLOCK = "#1b1b19";

// The design alone: black blocks on white, lacet/bar symbols, no grid.
function drawArt(ctx: CanvasRenderingContext2D, p: FiletPattern, b: Box) {
  const cw = b.w / p.width, ch = b.h / p.height;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = INK_BLOCK;
  p.cells.forEach((v, i) => { if (v === BLOCK) ctx.fillRect(b.x + (i % p.width) * cw, b.y + Math.floor(i / p.width) * ch, cw + 0.6, ch + 0.6); });
  symbols(ctx, p, b.x, b.y, cw, ch, { x: 0, y: 0, w: p.width, h: p.height });
}
function symbols(ctx: CanvasRenderingContext2D, p: FiletPattern, x0: number, y0: number, cw: number, ch: number, r: { x: number; y: number; w: number; h: number }) {
  const { lacets, bars } = chartSymbols(p);
  if (!lacets.length && !bars.length) return;
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, r.w * cw, r.h * ch); ctx.clip();
  ctx.strokeStyle = INK_BLOCK; ctx.lineCap = "round";
  for (const [list, w] of [[lacets, 0.12], [bars, 0.16]] as const) {
    ctx.lineWidth = Math.max(1, cw * w); ctx.beginPath();
    for (const [a, b, c, d] of list) { ctx.moveTo(x0 + (a - r.x) * cw, y0 + (b - r.y) * ch); ctx.lineTo(x0 + (c - r.x) * cw, y0 + (d - r.y) * ch); }
    ctx.stroke();
  }
  ctx.restore();
}
// Chart look: square cells, light grid, heavier every 10 counted from row 1 (bottom) and column 1 (left).
function drawGrid(ctx: CanvasRenderingContext2D, p: FiletPattern, r: { x: number; y: number; w: number; h: number }, b: Box) {
  const c = Math.min(b.w / r.w, b.h / r.h), x0 = b.x + (b.w - r.w * c) / 2, y0 = b.y + (b.h - r.h * c) / 2;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(x0, y0, r.w * c, r.h * c);
  ctx.fillStyle = INK_BLOCK;
  for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) if (p.cells[(r.y + j) * p.width + r.x + i] === BLOCK) ctx.fillRect(x0 + i * c, y0 + j * c, c + 0.5, c + 0.5);
  symbols(ctx, p, x0, y0, c, c, r);
  for (const heavy of [false, true]) {
    ctx.strokeStyle = heavy ? "rgba(40,40,38,0.85)" : "rgba(120,120,114,0.55)"; ctx.lineWidth = heavy ? Math.max(1, c * 0.1) : Math.max(0.5, c * 0.04); ctx.beginPath();
    for (let i = 0; i <= r.w; i++) if (((r.x + i) % 10 === 0) === heavy) { ctx.moveTo(x0 + i * c, y0); ctx.lineTo(x0 + i * c, y0 + r.h * c); }
    for (let j = 0; j <= r.h; j++) if (((p.height - r.y - j) % 10 === 0) === heavy) { ctx.moveTo(x0, y0 + j * c); ctx.lineTo(x0 + r.w * c, y0 + j * c); }
    ctx.stroke();
  }
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, c * 0.12); ctx.strokeRect(x0, y0, r.w * c, r.h * c);
}
// The busiest window (most block/mesh changes): close-ups show real detail, not plain mesh.
function busyWindow(p: FiletPattern, w: number, h: number) {
  w = Math.min(w, p.width); h = Math.min(h, p.height);
  let best = { x: 0, y: 0, w, h }, score = -1;
  for (let y = 0; y + h <= p.height; y += Math.max(1, h >> 2)) for (let x = 0; x + w <= p.width; x += Math.max(1, w >> 2)) {
    let n = 0; for (let j = y; j < y + h; j++) for (let i = x + 1; i < x + w; i++) if (p.cells[j * p.width + i] !== p.cells[j * p.width + i - 1]) n++;
    if (n > score) { score = n; best = { x, y, w, h }; }
  }
  return best;
}
// Consecutive rows around the busiest one, in working order.
function sampleRows(p: FiletPattern, n: number) {
  const runs = Array.from({ length: p.height }, (_, i) => ({ row: i + 1, ...rowRuns(p, i + 1) })), best = runs.reduce((a, r) => (r.runs.length > a.runs.length ? r : a), runs[0]);
  const i = Math.max(0, Math.min(runs.length - n, best.row - 1 - Math.floor(n / 2)));
  return runs.slice(i, i + n);
}
const CODE = { space: "OM", block: "SB", lacet: "LC", bar: "BR" } as const;
const DIR = { rtl: "right to left", ltr: "left to right" } as const;
// Text rows that wrap to at most `maxLines` lines, "…" when cut.
function rowsText(ctx: CanvasRenderingContext2D, rows: { head: string; body: string }[], b: Box, maxLines = 2) {
  const rh = b.h / rows.length, fs = rh / (1.35 + maxLines * 1.2 + 0.2);
  rows.forEach((r, k) => {
    const y = b.y + k * rh;
    ctx.fillStyle = INK; ctx.font = `700 ${fs}px ${SANS}`; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillText(r.head, b.x, y);
    ctx.font = `400 ${fs * 0.92}px ${SANS}`; ctx.fillStyle = SOFT;
    const lines: string[] = [""];
    for (const w of r.body.split(" ")) {
      const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w;
      if (ctx.measureText(t).width > b.w && lines[lines.length - 1]) { if (lines.length === maxLines) { const k = maxLines - 1; while (ctx.measureText(`${lines[k]} …`).width > b.w) lines[k] = lines[k].slice(0, lines[k].lastIndexOf(" ")); lines[k] += " …"; break; } lines.push(w); } else lines[lines.length - 1] = t;
    }
    lines.forEach((l, i) => ctx.fillText(l, b.x, y + fs * 1.35 + i * fs * 1.2));
  });
}
const guideRows = (p: FiletPattern, n: number) => sampleRows(p, n).map(r => ({ head: `Row ${r.row}`, body: r.runs.map(x => `${x.count}${CODE[x.stitch]}`).join(" / ") }));
const writtenRows = (p: FiletPattern, n: number) => sampleRows(p, n).map(r => ({ head: `Row ${r.row} (${DIR[r.direction]})`, body: `${runText(r.runs)}.` }));
function table(ctx: CanvasRenderingContext2D, rows: [string, string][], b: Box) {
  const rh = b.h / rows.length, fs = rh * 0.34;
  rows.forEach(([a, v], k) => {
    const y = b.y + k * rh;
    ctx.fillStyle = k % 2 ? "#ffffff" : STRIPE; ctx.fillRect(b.x, y, b.w, rh);
    ctx.fillStyle = INK; ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.font = `700 ${fs}px ${SANS}`; ctx.fillText(a, b.x + fs * 0.8, y + rh / 2);
    // A long value (gauge) shrinks to fit its row, down to 70%; only then is it cut.
    ctx.font = `500 ${fs}px ${SANS}`; ctx.font = `500 ${fs * Math.max(0.7, Math.min(1, (b.w * 0.62 - fs) / ctx.measureText(v).width))}px ${SANS}`;
    let t = v; while (t.length > 4 && ctx.measureText(t).width > b.w * 0.62 - fs) t = t.slice(0, -2).trimEnd() + "…";
    ctx.fillText(t, b.x + b.w * 0.36, y + rh / 2);
  });
  ctx.strokeStyle = "rgba(0,0,0,0.12)"; ctx.lineWidth = 1; ctx.strokeRect(b.x, b.y, b.w, b.h);
}
// The clean preview: the design at the finished piece's proportions. No grid, numbers, title or legend.
export function filetCleanPreview(p: FiletPattern, longSide = 2000): HTMLCanvasElement {
  const a = pieceAspect(p), w = Math.round(a >= 1 ? longSide : longSide * a), h = Math.round(a >= 1 ? longSide / a : longSide), { c, ctx } = newCanvas(w, h);
  drawArt(ctx, p, { x: 0, y: 0, w, h });
  return c;
}

// Fable & Row's versions (listing-grid.ts).
function gridListing(ctx: CanvasRenderingContext2D, p: FiletPattern, id: FiletListingId, S: number, shop: string, look: ReturnType<typeof applyShop>) {
  const grid = createGrid(ctx, S, look, shop), s = filetStats(p), whole = { x: 0, y: 0, w: p.width, h: p.height }, inch = (v: number) => +v.toFixed(1);
  const art = (cx: CanvasRenderingContext2D, b: Box) => { const f = fit(pieceAspect(p), b); drawArt(cx, p, f); cx.strokeStyle = "#cfd6e2"; cx.lineWidth = 3; cx.strokeRect(f.x, f.y, f.w, f.h); };
  if (id === "info-preview") return grid.preview(art, p.title, [`${p.width} meshes × ${p.height} rows`, p.gauge.thread || "Crochet thread", `${inch(s.inches.width)} × ${inch(s.inches.height)} in finished`]);
  if (id === "info-sizes") return grid.facts([`${inch(s.inches.width)} × ${inch(s.inches.height)} in`, `${s.cm.width.toFixed(0)} × ${s.cm.height.toFixed(0)} cm after blocking`], art, [[
    ["Chart", `${p.width} meshes × ${p.height} rows`], ["Foundation", `Ch ${s.foundationChain}`], ["Gauge", gaugeText(p.gauge)], ["Terms", p.terms === "US" ? "US terms (UK key)" : "UK terms (US key)"],
  ], [
    ["Thread", p.gauge.thread || "Crochet thread of your choice"], ["Hook", p.gauge.hook || "To obtain gauge"], ["Thread needed", `about ${s.thread.yards.toLocaleString("en-US")} yd (${s.thread.meters.toLocaleString("en-US")} m)`], ["Skill level", filetComplexity(p).level],
  ]], "Size and thread are estimates at the stated gauge: swatch first.");
  const sections = planFiletPages(p, "a4").tiles.length;
  if (id === "info-included") return grid.included(["Filet crochet", "pattern PDF"], [
    grid.page("Complete chart", "The full design on one page.", (cx, b) => drawGrid(cx, p, whole, b)),
    grid.page("Row guide", "Every row counted, with a tick box.", (cx, b) => rowsText(cx, guideRows(p, 14), b, 2)),
    grid.page("Written instructions", "The same rows in words.", (cx, b) => rowsText(cx, writtenRows(p, 10), b, 3)),
  ], [["2", "paper sizes: A4", "and US Letter"], [String(sections), "enlarged chart", `section${sections === 1 ? "" : "s"}`], [String(p.height), "rows, all charted", "and written out"], ["3", "ways to follow", "the same pattern"]]);
  const pad = (b: Box) => ({ x: b.x + 60, y: b.y + 70, w: b.w - 110, h: b.h - 110 });
  grid.panels([
    { draw: (cx, b) => drawGrid(cx, p, busyWindow(p, 18, 40), b), name: "Chart", lines: ["Black is a block,", "white is open mesh."] },
    { draw: (cx, b) => rowsText(cx, guideRows(p, 9), pad(b), 2), name: "Row guide", lines: ["Quick codes: SB block,", "OM open mesh."] },
    { draw: (cx, b) => rowsText(cx, writtenRows(p, 6), pad(b), 3), name: "Written rows", lines: ["The same rows,", "word for word."] },
  ], "All three are included");
}

export function renderFiletListing(p: FiletPattern, id: FiletListingId, S = 2000, shop = brand().name): HTMLCanvasElement {
  const look = applyShop(shop), { c, ctx } = newCanvas(S, S), s = filetStats(p), aspect = pieceAspect(p);
  if (id === "info-order-download") { orderGuide(ctx, S, shop, "filet"); return c; }
  if (look.id === "fable") { gridListing(ctx, p, id, S, shop, look); return c; }
  if (id === "info-preview") {
    frame(ctx, S, S, "Pattern Preview", shop);
    const b = { x: S * 0.12, y: S * 0.2, w: S * 0.76, h: S * 0.67 }; card(ctx, b);
    // Black blocks on white, as in the chart: light lace on a dark ground looked like an inverted pattern.
    const pv = fit(aspect, { x: b.x + b.w * 0.06, y: b.y + b.h * 0.05, w: b.w * 0.88, h: b.h * 0.9 }); drawArt(ctx, p, pv);
    ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = 2; ctx.strokeRect(pv.x, pv.y, pv.w, pv.h);
    return c;
  }
  if (id === "info-sizes") {
    frame(ctx, S, S, "Finished Size", shop);
    const b = { x: S * 0.075, y: S * 0.185, w: S * 0.85, h: S * 0.71 }; card(ctx, b);
    const pv = fit(aspect, { x: b.x + b.w * 0.05, y: b.y + b.h * 0.1, w: b.w * 0.3, h: b.h * 0.8 }); drawArt(ctx, p, pv);
    ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = 2; ctx.strokeRect(pv.x, pv.y, pv.w, pv.h);
    ctx.fillStyle = INK; ctx.font = `600 ${S * 0.018}px ${SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillText(`${+s.inches.width.toFixed(1)}" (${s.cm.width.toFixed(0)} cm)`, pv.x + pv.w / 2, pv.y - S * 0.012);
    ctx.save(); ctx.translate(pv.x - S * 0.012, pv.y + pv.h / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(`${+s.inches.height.toFixed(1)}" (${s.cm.height.toFixed(0)} cm)`, 0, 0); ctx.restore();
    const rows: [string, string][] = [
      ["Chart", `${p.width} meshes x ${p.height} rows`],
      ["Finished size", `${+s.inches.width.toFixed(1)}" x ${+s.inches.height.toFixed(1)}" (${s.cm.width.toFixed(0)} x ${s.cm.height.toFixed(0)} cm)`],
      ["Foundation", `Ch ${s.foundationChain}`],
      ["Gauge", gaugeText(p.gauge)],
      ["Thread", p.gauge.thread || "Crochet thread of your choice"],
      ["Hook", p.gauge.hook || "To obtain gauge"],
      ["Thread needed", `about ${s.thread.yards.toLocaleString("en-US")} yd (${s.thread.meters.toLocaleString("en-US")} m)`],
      ["Skill level", filetComplexity(p).level],
      ["Terms", p.terms === "US" ? "US terms (UK key)" : "UK terms (US key)"],
    ];
    table(ctx, rows, { x: b.x + b.w * 0.4, y: b.y + b.h * 0.08, w: b.w * 0.55, h: Math.min(b.h * 0.76, rows.length * S * 0.06) });
    ctx.fillStyle = "#666"; ctx.font = `500 ${S * 0.015}px ${SANS}`; ctx.textAlign = "center";
    ctx.fillText("Size and thread are estimates at the stated gauge, after blocking: swatch first.", S / 2, b.y + b.h * 0.95);
    return c;
  }
  if (id === "info-included") {
    frame(ctx, S, S, "What's Included", shop);
    const top = [0.075, 0.375, 0.675].map(x => ({ x: S * x, y: S * 0.27, w: S * 0.25, h: S * 0.3 }));
    const titles = [["1. Complete chart", "A4 + US Letter PDF"], ["2. Enlarged", "working sections"], ["3. Numbered", "chart image"]];
    top.forEach((b, k) => {
      label(ctx, titles[k], b.x + b.w / 2, S * 0.2, S * 0.022); card(ctx, b);
      const inner = { x: b.x + b.w * 0.05, y: b.y + b.h * 0.05, w: b.w * 0.9, h: b.h * 0.9 };
      drawGrid(ctx, p, k === 1 ? busyWindow(p, 20, 24) : { x: 0, y: 0, w: p.width, h: p.height }, inner);
    });
    const bottom = [0.075, 0.525].map(x => ({ x: S * x, y: S * 0.7, w: S * 0.4, h: S * 0.2 }));
    label(ctx, ["4. Quick-read row guide"], bottom[0].x + bottom[0].w / 2, S * 0.655, S * 0.022);
    label(ctx, ["5. Written row pattern"], bottom[1].x + bottom[1].w / 2, S * 0.655, S * 0.022);
    bottom.forEach(b => card(ctx, b));
    const pad = (b: Box) => ({ x: b.x + S * 0.015, y: b.y + S * 0.012, w: b.w - S * 0.03, h: b.h - S * 0.024 });
    rowsText(ctx, guideRows(p, 4), pad(bottom[0]), 1);
    rowsText(ctx, writtenRows(p, 3), pad(bottom[1]));
    return c;
  }
  // info-follow: the same squares three ways (chart, quick-read row guide, written rows).
  frame(ctx, S, S, "Three Ways to Follow", shop);
  const boxes = [0.07, 0.38, 0.69].map(x => ({ x: S * x, y: S * 0.2, w: S * 0.24, h: S * 0.56 }));
  boxes.forEach(b => card(ctx, b));
  const pad = (b: Box) => ({ x: b.x + S * 0.012, y: b.y + S * 0.015, w: b.w - S * 0.024, h: b.h - S * 0.03 });
  drawGrid(ctx, p, busyWindow(p, 16, 36), pad(boxes[0]));
  rowsText(ctx, guideRows(p, 9), pad(boxes[1]), 2);
  rowsText(ctx, writtenRows(p, 6), pad(boxes[2]), 3);
  ["Chart", "Row guide", "Written rows"].forEach((t, k) => {
    const b = boxes[k], strip = { x: b.x, y: S * 0.79, w: b.w, h: S * 0.08 };
    bar(ctx, strip);
    ctx.fillStyle = look.barInk; ctx.font = `600 ${S * 0.018}px ${SANS}`; ctx.textBaseline = "middle"; tracked(ctx, t.toUpperCase(), strip.x + strip.w / 2, strip.y + strip.h / 2, S * 0.004);
  });
  return c;
}

// The hero covers from the seller's photo, centred on the crocheted piece.
export const renderFiletHero = (photo: CanvasImageSource & { width: number; height: number }, size: number, square: boolean, shop: string) =>
  renderTapestryHero(null, photo, size, square, shop, FILET_HERO_HEADING, undefined, undefined, undefined, meshBox(photo));

// The filet piece's box in the photo. Its open mesh is the only thing in a room with fine detail both across and down all
// over, so window frames, table edges and plants don't mislead it (they do mislead subjectBox, made for tapestry on a
// plain wall, which is still used when no mesh is found).
export function meshBox(photo: CanvasImageSource & { width: number; height: number }) {
  const B = 16, k = 960 / Math.max(photo.width, photo.height), W = Math.max(1, Math.floor(photo.width * k / B)), H = Math.max(1, Math.floor(photo.height * k / B)), w = W * B, h = H * B;
  const { ctx } = newCanvas(w, h);
  ctx.drawImage(photo, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data, light = Float32Array.from({ length: w * h }, (_, i) => 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]);
  // Detail per 16-pixel block: how much a pixel stands out from those 4 away, across and down (an edge only does one).
  const detail = new Float32Array(W * H);
  for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) {
    const i = y * w + x, across = Math.abs(2 * light[i] - light[i - 4] - light[i + 4]), down = Math.abs(2 * light[i] - light[i - 4 * w] - light[i + 4 * w]);
    detail[Math.floor(y / B) * W + Math.floor(x / B)] += Math.min(60, Math.min(across, down) + 0.25 * Math.max(across, down));
  }
  const near = (i: number) => { const x = i % W, y = (i - x) / W, out: number[] = []; for (let Y = Math.max(0, y - 1); Y <= Math.min(H - 1, y + 1); Y++) for (let X = Math.max(0, x - 1); X <= Math.min(W - 1, x + 1); X++) out.push(Y * W + X); return out; };
  const smooth = detail.map((_, i) => { const n = near(i); return n.reduce((s, j) => s + detail[j], 0) / n.length; }), max = smooth.reduce((a, b) => Math.max(a, b), 1);
  const level = smooth.map(v => v / max * 255), cut = otsu(level), seen = new Set<number>();
  // The largest connected area of detail.
  let mesh: number[] = [];
  level.forEach((v, start) => {
    if (v <= cut || seen.has(start)) return;
    const area = [start]; seen.add(start);
    for (const i of area) for (const j of near(i)) if (level[j] > cut && !seen.has(j)) { seen.add(j); area.push(j); }
    if (area.length > mesh.length) mesh = area;
  });
  // Its sides: the first and last columns and rows at least half as full as the well-filled ones (a plant touching it is thinner).
  const sides = (n: number, at: (i: number) => number) => {
    const count = new Array<number>(n).fill(0); for (const i of mesh) count[at(i)]++;
    const enough = [...count].sort((a, b) => b - a)[Math.floor(n * 0.15)] / 2, on = (v: number) => v > 0 && v >= enough;
    return [count.findIndex(on), n - [...count].reverse().findIndex(on)];
  };
  const [x0, x1] = sides(W, i => i % W), [y0, y1] = sides(H, i => Math.floor(i / W)), sx = photo.width / W, sy = photo.height / H;
  if (mesh.length < W * H * 0.08 || mesh.length < (x1 - x0) * (y1 - y0) * 0.6) return subjectBox(photo);
  return { x: x0 * sx, y: y0 * sy, w: (x1 - x0) * sx, h: (y1 - y0) * sy, cx: (x0 + x1) / 2 * sx, cy: (y0 + y1) / 2 * sy };
}
