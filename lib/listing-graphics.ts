// Listing infographics: square images that show a buyer what the pattern download contains at a glance (a clean
// pattern preview, what's included, the two chart styles), in the SoraStitch look: Cormorant Garamond headings like
// the wordmark, Manrope labels, charts drawn the way the PDF draws them (symbols, 10-stitch grid, numbered rulers).
import { chartRgb, renderPatternStitchCanvas } from "./stitch-texture";
import { getPdfSymbol } from "./pdf-symbols";
import { fabricCountsWith, patternStats, trimPattern } from "./pattern";
import { fabricDimensions, validatePdfSettings } from "./pdf-settings";
import type { Pattern } from "./types";
import { brand, brandLabel, SORA_THEME, themeFor, type Theme } from "./brand";
import { createGrid } from "./listing-grid";
import { pdfPageCount, sizeRowLabel, sizeRows } from "./pdf";
import { planChart } from "./pdf-settings";

export const LISTING_GRAPHICS = [
  { id: "info-preview", label: "Infographic: pattern preview" },
  { id: "info-sizes", label: "Infographic: finished size by fabric" },
  { id: "info-included", label: "Infographic: what's included" },
  { id: "info-chart-styles", label: "Infographic: two chart styles" },
  { id: "info-order-download", label: "How your order works: instant download" },
  { id: "info-order-bundle", label: "How your order works: bundle" },
  { id: "info-order", label: "How your order works: custom pattern" },
] as const;
export type ListingGraphicId = (typeof LISTING_GRAPHICS)[number]["id"];
export const isListingGraphic = (scene: string): scene is ListingGraphicId => LISTING_GRAPHICS.some(g => g.id === scene);

// The shop's look (brand.ts): every renderer sets it from the shop name before drawing. Drawing is synchronous, so the
// module-level theme can't leak between images.
let T: Theme = SORA_THEME, SERIF = T.serif, SANS = T.sans, INK = T.ink;
export function setTheme(shop: string) { T = themeFor(shop); SERIF = T.serif; SANS = T.sans; INK = T.ink; return T; }
export const theme = () => T;
type Box = { x: number; y: number; w: number; h: number };
type Region = { x: number; y: number; w: number; h: number };

const luma = (rgb: number[]) => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
const css = (rgb: number[]) => `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;

// Text with even letter spacing (canvas letterSpacing isn't available everywhere), centred on cx.
// Scalloped "verified" seal (8 lobes round a core) with a square-ended tick, centred on cx, cy; r = core radius.
export function seal(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string, tick: string) {
  ctx.fillStyle = fill;
  if (T.id === "fable") {
    // Round stamp: a disc with a fine inner ring and a round-ended tick.
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = tick; ctx.lineWidth = r * 0.07; ctx.beginPath(); ctx.arc(cx, cy, r * 0.98, 0, Math.PI * 2); ctx.stroke();
    ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = r * 0.2;
    ctx.beginPath(); ctx.moveTo(cx - r * 0.42, cy + r * 0.02); ctx.lineTo(cx - r * 0.12, cy + r * 0.32); ctx.lineTo(cx + r * 0.45, cy - r * 0.3); ctx.stroke();
    return;
  }
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  for (let l = 0; l < 8; l++) { const a = l * Math.PI / 4; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7, r * 0.59, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = tick; ctx.lineCap = "butt"; ctx.lineJoin = "miter"; ctx.lineWidth = r * 0.27;
  ctx.beginPath(); ctx.moveTo(cx - r * 0.56, cy + r * 0.03); ctx.lineTo(cx - r * 0.18, cy + r * 0.41); ctx.lineTo(cx + r * 0.59, cy - r * 0.41); ctx.stroke();
}

export function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  if (T.id === "sora") { ctx.shadowColor = "rgba(0,0,0,0.2)"; ctx.shadowBlur = h / 4; ctx.shadowOffsetY = h / 12; }
  ctx.fillStyle = T.bar;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, T.id === "fable" ? h * 0.24 : h / 2); ctx.fill();
  ctx.restore();
}

export function tracked(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, spacing: number) {
  const widths = [...text].map(ch => ctx.measureText(ch).width), total = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1);
  let x = cx - total / 2;
  ctx.textAlign = "left";
  [...text].forEach((ch, i) => { ctx.fillText(ch, x, y); x += widths[i] + spacing; });
}

// The PDF's symbol for a palette index, drawn on canvas: letters and digits in bold Manrope, shapes as paths.
function drawSymbol(ctx: CanvasRenderingContext2D, index: number, cx: number, cy: number, size: number, ink: string) {
  const symbol = getPdfSymbol(index);
  ctx.fillStyle = ink; ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1, size * 0.09);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const shape = /^(circle|square|diamond|up|down)-(solid|outline)$/.exec(symbol);
  if (!shape) { ctx.font = `700 ${size * (symbol.length === 1 ? 0.78 : symbol.length === 2 ? 0.52 : 0.4)}px ${SANS}`; ctx.fillText(symbol, cx, cy + size * 0.04); return; }
  const r = size * 0.27;
  ctx.beginPath();
  if (shape[1] === "circle") ctx.arc(cx, cy, r, 0, Math.PI * 2);
  else if (shape[1] === "square") ctx.rect(cx - r, cy - r, r * 2, r * 2);
  else if (shape[1] === "diamond") { ctx.moveTo(cx, cy - r * 1.2); ctx.lineTo(cx + r * 1.2, cy); ctx.lineTo(cx, cy + r * 1.2); ctx.lineTo(cx - r * 1.2, cy); ctx.closePath(); }
  else if (shape[1] === "up") { ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy + r); ctx.lineTo(cx - r, cy + r); ctx.closePath(); }
  else { ctx.moveTo(cx, cy + r); ctx.lineTo(cx + r, cy - r); ctx.lineTo(cx - r, cy - r); ctx.closePath(); }
  if (shape[2] === "solid") ctx.fill(); else ctx.stroke();
}

// The most interesting window of the chart for a close-up: most colours, mostly stitched.
export function pickRegion(p: Pattern, cols: number, rows: number): Region {
  const w = Math.min(cols, p.width), h = Math.min(rows, p.height);
  let best: Region = { x: 0, y: 0, w, h }, bestScore = -1;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 6));
  for (let y = 0; y + h <= p.height; y += step) for (let x = 0; x + w <= p.width; x += step) {
    const seen = new Set<number>(); let filled = 0;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const c = p.cells[j * p.width + i]; if (c >= 0) { seen.add(c); filled++; } }
    const score = seen.size * 3 + (filled / (w * h)) * 10;
    if (score > bestScore) { bestScore = score; best = { x, y, w, h }; }
  }
  return best;
}

// A chart close-up like the PDF's chart pages: colour squares with symbols (or black symbols on white), a light grid,
// a darker line every 10 stitches and, with `rulers`, stitch numbers every 10 along the top and left.
function drawChart(ctx: CanvasRenderingContext2D, p: Pattern, region: Region, box: Box, { colour, rulers, symbols = true }: { colour: boolean; rulers: boolean; symbols?: boolean }) {
  const margin = rulers ? Math.min(box.w, box.h) * 0.07 : 0;
  const cell = Math.min((box.w - margin) / region.w, (box.h - margin) / region.h);
  const gw = cell * region.w, gh = cell * region.h;
  const x0 = box.x + margin + (box.w - margin - gw) / 2, y0 = box.y + margin + (box.h - margin - gh) / 2;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(box.x, box.y, box.w, box.h);
  for (let j = 0; j < region.h; j++) for (let i = 0; i < region.w; i++) {
    const c = p.cells[(region.y + j) * p.width + region.x + i];
    if (c < 0) continue;
    const rgb = chartRgb(p.palette[c]), x = x0 + i * cell, y = y0 + j * cell;
    if (colour) { ctx.fillStyle = css(rgb); ctx.fillRect(x, y, cell + 0.5, cell + 0.5); }
    if (symbols && cell >= 7) drawSymbol(ctx, c, x + cell / 2, y + cell / 2, cell, colour && luma(rgb) < 120 ? "#ffffff" : INK);
  }
  if (cell >= 3) {
    ctx.strokeStyle = "rgba(0,0,0,0.16)"; ctx.lineWidth = Math.max(0.5, cell * 0.04);
    ctx.beginPath();
    for (let i = 0; i <= region.w; i++) { ctx.moveTo(x0 + i * cell, y0); ctx.lineTo(x0 + i * cell, y0 + gh); }
    for (let j = 0; j <= region.h; j++) { ctx.moveTo(x0, y0 + j * cell); ctx.lineTo(x0 + gw, y0 + j * cell); }
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(0,0,0,0.55)"; ctx.lineWidth = Math.max(1, cell * 0.09);
  ctx.beginPath();
  for (let i = 0; i <= region.w; i++) if ((region.x + i) % 10 === 0) { ctx.moveTo(x0 + i * cell, y0); ctx.lineTo(x0 + i * cell, y0 + gh); }
  for (let j = 0; j <= region.h; j++) if ((region.y + j) % 10 === 0) { ctx.moveTo(x0, y0 + j * cell); ctx.lineTo(x0 + gw, y0 + j * cell); }
  ctx.stroke();
  ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.lineWidth = Math.max(1, cell * 0.06); ctx.strokeRect(x0, y0, gw, gh);
  if (rulers) {
    ctx.fillStyle = "#555"; ctx.font = `500 ${margin * 0.42}px ${SANS}`; ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    for (let i = 0; i <= region.w; i++) if ((region.x + i) % 10 === 0 && region.x + i > 0) ctx.fillText(String(region.x + i), x0 + i * cell, y0 - margin * 0.45);
    ctx.textAlign = "right";
    for (let j = 0; j <= region.h; j++) if ((region.y + j) % 10 === 0 && region.y + j > 0) ctx.fillText(String(region.y + j), x0 - margin * 0.2, y0 + j * cell);
  }
}

// Thread & symbol key: the most-used threads (symbol, colour chip with symbol, DMC number, name).
// Row height of the thread key: 6 threads, header and "more" line share the box height. Designs with fewer threads keep
// that height, or the text outgrows its columns and the size table beside it runs off the image.
function keyRowHeight(p: Pattern, h: number) {
  const used = new Set(p.cells.filter(c => c >= 0)).size;
  return h / (used > 6 ? 8 : 7);
}
function drawKey(ctx: CanvasRenderingContext2D, p: Pattern, box: Box) {
  const counts = p.palette.map((_, i) => ({ i, n: 0 }));
  p.cells.forEach(c => { if (c >= 0) counts[c].n++; });
  const used = counts.filter(c => c.n > 0).sort((a, b) => b.n - a.n), maxRows = 6, rows = used.slice(0, maxRows), more = used.length - rows.length;
  const rh = keyRowHeight(p, box.h), cols = [0, 0.18, 0.36, 0.62, 1].map(f => box.x + f * box.w);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(box.x, box.y, box.w, rh * (rows.length + 1));
  ctx.textBaseline = "middle"; ctx.font = `700 ${rh * 0.38}px ${SANS}`; ctx.fillStyle = INK; ctx.textAlign = "center";
  ["Symbol", "Colour", "Number", "Name"].forEach((t, k) => ctx.fillText(t, (cols[k] + cols[k + 1]) / 2, box.y + rh / 2));
  rows.forEach((r, k) => {
    const y = box.y + rh * (k + 1), t = p.palette[r.i], rgb = chartRgb(t), chip = rh * 0.62;
    drawSymbol(ctx, r.i, (cols[0] + cols[1]) / 2, y + rh / 2, rh * 0.62, INK);
    const cx = (cols[1] + cols[2]) / 2;
    ctx.fillStyle = css(rgb); ctx.fillRect(cx - chip / 2, y + (rh - chip) / 2, chip, chip);
    ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = 1; ctx.strokeRect(cx - chip / 2, y + (rh - chip) / 2, chip, chip);
    drawSymbol(ctx, r.i, cx, y + rh / 2, chip, luma(rgb) < 120 ? "#ffffff" : INK);
    ctx.fillStyle = INK; ctx.font = `700 ${rh * 0.36}px ${SANS}`; ctx.textAlign = "center";
    ctx.fillText(t.code.startsWith("DMC") || t.code.includes("+") ? t.code : `DMC ${t.code}`, (cols[2] + cols[3]) / 2, y + rh / 2);
    ctx.font = `500 ${rh * 0.34}px ${SANS}`; ctx.textAlign = "left";
    let name = t.name; while (name.length > 4 && ctx.measureText(name).width > cols[4] - cols[3] - rh * 0.4) name = name.slice(0, -2).trimEnd() + "…";
    ctx.fillText(name, cols[3] + rh * 0.2, y + rh / 2);
  });
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, rh * 0.04);
  ctx.strokeRect(box.x, box.y, box.w, rh * (rows.length + 1));
  ctx.beginPath();
  for (let k = 1; k <= rows.length; k++) { ctx.moveTo(box.x, box.y + rh * k); ctx.lineTo(box.x + box.w, box.y + rh * k); }
  for (const x of cols.slice(1, -1)) { ctx.moveTo(x, box.y); ctx.lineTo(x, box.y + rh * (rows.length + 1)); }
  ctx.stroke();
  if (more > 0) { ctx.fillStyle = "#555"; ctx.font = `500 ${rh * 0.34}px ${SANS}`; ctx.textAlign = "center"; ctx.fillText(`+ ${more} more colour${more === 1 ? "" : "s"} in the full key`, box.x + box.w / 2, box.y + rh * (rows.length + 1.5)); }
}

// Finished size by fabric count, the same numbers as the PDF cover table (its counts, margin and "over"; a requested
// canvas counts as the full layout, blank fabric included), the project's own count highlighted. `rh` is the row height;
// text scales with it. Returns the table's bottom edge.
function drawSizeTable(ctx: CanvasRenderingContext2D, input: Pattern, box: { x: number; y: number; w: number }, rh: number, S: number, { counts = [11, 14, 16, 18, 22, 28, 32], bordered = false } = {}) {
  const p = trimPattern(input), settings = validatePdfSettings(input.pdfSettings), over = settings.stitchingOver;
  const cw = input.canvas ? input.width : p.width, ch = input.canvas ? input.height : p.height;
  const inch = (v: number) => `${+v.toFixed(2)}"`, cols = [0, 0.3, 0.65, 1].map(f => box.x + f * box.w), centre = (k: number) => (cols[k] + cols[k + 1]) / 2;
  const heads = ["Fabric count", "Finished size", "Fabric to buy"], bottom = box.y + rh * (counts.length + 1);
  if (bordered) {
    // The thread key's look, so the two tables sit side by side as a pair: white, ruled, bold header text.
    ctx.fillStyle = "#ffffff"; ctx.fillRect(box.x, box.y, box.w, bottom - box.y);
    ctx.fillStyle = INK; ctx.font = `700 ${rh * 0.38}px ${SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    heads.forEach((t, k) => ctx.fillText(t, centre(k), box.y + rh / 2));
  } else {
    bar(ctx, { x: box.x, y: box.y, w: box.w, h: rh });
    ctx.fillStyle = T.barInk; ctx.font = `600 ${rh * 0.41}px ${SANS}`; ctx.textBaseline = "middle";
    heads.forEach((t, k) => tracked(ctx, t.toUpperCase(), centre(k), box.y + rh / 2, rh * 0.073));
  }
  counts = fabricCountsWith(counts, input.fabricCount, counts.length < 7);
  counts.forEach((count, row) => {
    const y = box.y + rh * (row + 1), own = count === input.fabricCount;
    const finished = fabricDimensions(cw, ch, count, over, 0), cut = fabricDimensions(cw, ch, count, over, settings.marginInches);
    // The project's own fabric count stands out in a soft gold band.
    ctx.fillStyle = own ? T.gold : bordered || row % 2 ? "#ffffff" : T.stripe; ctx.fillRect(box.x, y, box.w, rh);
    ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `${own ? 700 : 500} ${rh * (bordered ? 0.36 : 0.49)}px ${SANS}`;
    [over === 1 ? `${count} ct` : `${count} ct (over ${over})`, `${inch(finished.inchesWidth)} x ${inch(finished.inchesHeight)}`, `${inch(cut.cutWidth)} x ${inch(cut.cutHeight)}`].forEach((t, k) => ctx.fillText(t, centre(k), y + rh / 2));
  });
  if (bordered) {
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, rh * 0.04);
    ctx.strokeRect(box.x, box.y, box.w, bottom - box.y);
    ctx.beginPath();
    for (let k = 1; k <= counts.length; k++) { ctx.moveTo(box.x, box.y + rh * k); ctx.lineTo(box.x + box.w, box.y + rh * k); }
    for (const x of cols.slice(1, -1)) { ctx.moveTo(x, box.y); ctx.lineTo(x, bottom); }
    ctx.stroke();
  }
  return bottom;
}

// White border, then a light grey panel holding everything (the cards go white on it), the heading in the wordmark's
// face and the shop name tracked at the foot. Sizes follow the width, so square images and 9:16 video frames match.
// `headY`/`footY` place the heading and shop name (defaults suit a square image).
export function frame(ctx: CanvasRenderingContext2D, W: number, H: number, title: string, shop = brand().name, headY = W * 0.135, footY = H - W * 0.06) {
  setTheme(shop);
  backdrop(ctx, W, H);
  ctx.fillStyle = INK; ctx.textBaseline = "alphabetic"; ctx.textAlign = "center";
  if (T.id === "fable") {
    // Heading left, shop name right on the same line (video frames; the images use listing-grid.ts).
    ctx.font = `400 ${W * 0.075}px ${SERIF}`; ctx.textAlign = "left"; ctx.fillText(title, W * 0.055, headY);
    ctx.font = `400 ${W * 0.026}px ${SERIF}`; ctx.textAlign = "right"; ctx.fillText(T.wordmark ?? shop, W * 0.945, headY);
    return;
  }
  ctx.font = `500 ${W * 0.085}px ${SERIF}`; ctx.fillText(title, W / 2, headY);
  ctx.font = `500 ${W * 0.03}px ${SERIF}`; tracked(ctx, brandLabel(shop), W / 2, footY, W * 0.008);
}
// Page background: SoraStitch = white border round a grey panel; Fable = plain white.
export function backdrop(ctx: CanvasRenderingContext2D, W: number, H: number, b = Math.min(W, H) * 0.025) {
  ctx.fillStyle = T.page; ctx.fillRect(0, 0, W, H);
  if (T.id === "fable") return;
  ctx.fillStyle = T.panel; ctx.fillRect(b, b, W - 2 * b, H - 2 * b);
}
const drawBar = (ctx: CanvasRenderingContext2D, b: Box) => bar(ctx, b);
// Dark header bar (table heads, chart-style captions).
export function bar(ctx: CanvasRenderingContext2D, b: Box) {
  ctx.fillStyle = T.bar;
  ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.fill();
}
export function label(ctx: CanvasRenderingContext2D, lines: string[], cx: number, y: number, size: number) {
  ctx.textBaseline = "alphabetic";
  if (T.id === "fable") {
    // Sentence case under the heading, at the left margin: no tracked capitals.
    ctx.fillStyle = T.soft; ctx.font = `500 ${size * 1.25}px ${SANS}`; ctx.textAlign = "left";
    lines.forEach((l, k) => ctx.fillText(l, ctx.canvas.width * 0.055, y + k * size * 1.5));
    return;
  }
  ctx.fillStyle = INK; ctx.font = `600 ${size}px ${SANS}`;
  lines.forEach((l, k) => tracked(ctx, l.toUpperCase(), cx, y + k * size * 1.3, size * 0.14));
}
export function card(ctx: CanvasRenderingContext2D, b: Box) {
  // Flat white card, no shadow, a hairline edge only.
  ctx.fillStyle = "#ffffff"; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = "rgba(0,0,0,0.08)"; ctx.lineWidth = 1; ctx.strokeRect(b.x, b.y, b.w, b.h);
}

export function renderListingGraphic(input: Pattern, id: ListingGraphicId, size = 2000, shop = brand(input.pdfSettings).name, bundle = false): HTMLCanvasElement {
  setTheme(shop);
  // `design`: without the blank fabric round it, so its picture is as large as it fits.
  const p = trimPattern(input), design = trimPattern({ ...input, canvas: undefined }), S = size, canvas = document.createElement("canvas");
  canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Images aren't supported by this browser.");
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  if (T.id === "fable" && !id.startsWith("info-order")) { gridGraphic(ctx, input, p, id, S, shop, bundle); return canvas; }
  if (id === "info-preview") {
    frame(ctx, S, S, "Pattern Preview", shop);
    const b = { x: S * 0.12, y: S * 0.2, w: S * 0.76, h: S * 0.67 };
    card(ctx, b);
    // Stitched, not flat colour: the buyer sees the finished piece. Drawn at the card's own resolution so every stitch
    // stays crisp (and small enough to use the listing-photo stitch).
    const inner = { x: b.x + b.w * 0.06, y: b.y + b.h * 0.06, w: b.w * 0.88, h: b.h * 0.88 };
    const stitched = renderPatternStitchCanvas(design, design.palette.map(t => t.rgb as [number, number, number]), Math.min(inner.w / design.width, inner.h / design.height), true, "solid", true);
    const k = Math.min(inner.w / stitched.width, inner.h / stitched.height);
    ctx.drawImage(stitched, inner.x + (inner.w - stitched.width * k) / 2, inner.y + (inner.h - stitched.height * k) / 2, stitched.width * k, stitched.height * k);
  } else if (id === "info-sizes") {
    frame(ctx, S, S, "Finished Size", shop);
    const b = { x: S * 0.075, y: S * 0.185, w: S * 0.85, h: S * 0.71 };
    card(ctx, b);
    const cw = input.canvas ? input.width : p.width, ch = input.canvas ? input.height : p.height;
    const stitched = renderPatternStitchCanvas(design, design.palette.map(t => t.rgb as [number, number, number]), Math.min(24, S * 0.6 / Math.max(design.width, design.height)), true, "solid", true);
    const area = { x: b.x, y: b.y + b.h * 0.04, w: b.w, h: b.h * 0.3 }, k = Math.min(area.w * 0.9 / stitched.width, area.h / stitched.height);
    ctx.drawImage(stitched, area.x + (area.w - stitched.width * k) / 2, area.y + (area.h - stitched.height * k) / 2, stitched.width * k, stitched.height * k);
    ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.font = `600 ${S * 0.022}px ${SANS}`;
    ctx.fillText(`${cw} x ${ch} stitches  ·  ${patternStats(p).total.toLocaleString("en-US")} stitches  ·  ${p.palette.length} colours`, S / 2, b.y + b.h * 0.42);
    const end = drawSizeTable(ctx, input, { x: b.x + b.w * 0.1, y: b.y + b.h * 0.47, w: b.w * 0.8 }, S * 0.041, S);
    const margin = +validatePdfSettings(input.pdfSettings).marginInches.toFixed(2);
    ctx.fillStyle = "#666"; ctx.font = `500 ${S * 0.015}px ${SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillText(`Fabric to buy includes a ${margin}" margin on every side for framing.`, S / 2, end + S * 0.032);
  } else if (id === "info-included") {
    frame(ctx, S, S, "What's Included", shop);
    const top = [0.075, 0.375, 0.675].map(x => ({ x: S * x, y: S * 0.27, w: S * 0.25, h: S * 0.3 }));
    const region = pickRegion(p, 24, Math.round(24 * 0.3 / 0.25));
    const titles = [["1. Colour", "symbol chart"], ["2. Black & white", "symbol chart"], ["3. One page", "chart"]];
    top.forEach((b, k) => {
      label(ctx, titles[k], b.x + b.w / 2, S * 0.2, S * 0.022);
      card(ctx, b);
      const inner = { x: b.x + b.w * 0.04, y: b.y + b.h * 0.04, w: b.w * 0.92, h: b.h * 0.92 };
      if (k < 2) drawChart(ctx, p, region, inner, { colour: k === 0, rulers: false });
      else drawChart(ctx, p, { x: 0, y: 0, w: p.width, h: p.height }, inner, { colour: true, rulers: false });
    });
    label(ctx, ["4. Thread &", "symbol key"], S * 0.3, S * 0.635, S * 0.022);
    drawKey(ctx, p, { x: S * 0.075, y: S * 0.7, w: S * 0.45, h: S * 0.2 });
    label(ctx, ["5. Finished size", "by fabric count"], S * 0.75, S * 0.635, S * 0.022);
    // Same rows and row height as the thread key beside it (6 threads + header in 0.2S, plus its "more" line), so the
    // two tables align top and bottom.
    drawSizeTable(ctx, input, { x: S * 0.57, y: S * 0.7, w: S * 0.36 }, keyRowHeight(p, S * 0.2), S, { counts: [11, 14, 16, 18, 22, 28], bordered: true });
  } else if (id.startsWith("info-order")) {
    orderGuide(ctx, S, shop, id === "info-order" ? "custom" : id === "info-order-bundle" ? "bundle" : "download");
  } else {
    frame(ctx, S, S, "Two Chart Styles", shop);
    const boxes = [0.07, 0.52].map(x => ({ x: S * x, y: S * 0.2, w: S * 0.41, h: S * 0.53 }));
    const region = pickRegion(p, 30, Math.round(30 * 0.53 / 0.41));
    const names = [["Colour symbols"], ["Black & white", "symbols"]];
    boxes.forEach((b, k) => {
      card(ctx, b);
      drawChart(ctx, p, region, { x: b.x + b.w * 0.03, y: b.y + b.h * 0.03, w: b.w * 0.94, h: b.h * 0.94 }, { colour: k === 0, rulers: true });
      const bar = { x: b.x, y: S * 0.77, w: b.w, h: S * 0.1 };
      drawBar(ctx, bar);
      ctx.fillStyle = T.barInk; ctx.font = `600 ${S * 0.024}px ${SANS}`; ctx.textBaseline = "middle";
      const lines = names[k];
      lines.forEach((l, i) => tracked(ctx, l.toUpperCase(), bar.x + bar.w / 2, bar.y + bar.h / 2 + (i - (lines.length - 1) / 2) * S * 0.034, S * 0.006));
    });
  }
  return canvas;
}

// Fable & Row's versions (listing-grid.ts). `bundle`: the sample stands for every design, so the heading gives no page count.
function gridGraphic(ctx: CanvasRenderingContext2D, input: Pattern, p: Pattern, id: ListingGraphicId, S: number, shop: string, bundle: boolean) {
  const grid = createGrid(ctx, S, T, shop), settings = validatePdfSettings(input.pdfSettings), stats = patternStats(p), over = settings.stitchingOver;
  const cw = input.canvas ? input.width : p.width, ch = input.canvas ? input.height : p.height, whole = { x: 0, y: 0, w: p.width, h: p.height };
  const plural = (n: number, word: string) => `${word}${n === 1 ? "" : "s"}`, stitches = `${cw} × ${ch} stitches`;
  const art = (c: CanvasRenderingContext2D, b: Box) => {
    const d = trimPattern({ ...input, canvas: undefined }), s = renderPatternStitchCanvas(d, d.palette.map(t => t.rgb as [number, number, number]), Math.min(b.w / d.width, b.h / d.height), true, "solid", true), k = Math.min(b.w / s.width, b.h / s.height);
    c.drawImage(s, b.x + (b.w - s.width * k) / 2, b.y + (b.h - s.height * k) / 2, s.width * k, s.height * k);
  };
  // The PDF cover's own rows.
  const sizes = sizeRows(input.fabricCount, over), own = sizes.findIndex(([n, o]) => n === input.fabricCount && o === over), counts = sizes.map(([n]) => n), inch = (w: number, h: number) => `${+w.toFixed(1)} × ${+h.toFixed(1)} in`;
  const rows = sizes.map(([n, o]) => {
    const done = fabricDimensions(cw, ch, n, o, 0), cut = fabricDimensions(cw, ch, n, o, settings.marginInches);
    return [sizeRowLabel(n, o).replace("ct", "count"), inch(done.inchesWidth, done.inchesHeight), inch(cut.cutWidth, cut.cutHeight)];
  });
  if (id === "info-preview") {
    const kinds = [stats.total && !p.palette.some(t => t.half) ? "Full cross stitch" : stats.total ? "Cross and half stitch" : "", p.backstitch?.paths.length ? "backstitch" : ""].filter(Boolean).join(" + ");
    grid.preview(art, p.title, [stitches, `${stats.usedColors} DMC ${plural(stats.usedColors, "color")}`, kinds.charAt(0).toUpperCase() + kinds.slice(1)]);
  } else if (id === "info-sizes") {
    grid.sizes([`${stitches}.`, "Pick the fabric count that", "gives the size you want."], art, ["Fabric", "Design size", "Fabric to buy"], rows, own, settings.marginInches ? `Fabric to buy includes ${+settings.marginInches.toFixed(2)} in on every side for framing.` : "");
  } else if (id === "info-included") {
    const sections = planChart(input.width, input.height, settings).tiles.length, pages = pdfPageCount(input);
    const cover = grid.page(p.title, "Cross Stitch Pattern", (c, b) => {
      art(c, { ...b, h: b.h * 0.68 });
      const rh = b.h * 0.27 / rows.length;
      rows.forEach((r, k) => {
        const y = b.y + b.h * 0.73 + k * rh;
        c.fillStyle = k === own ? T.gold : "#ffffff"; c.fillRect(b.x, y, b.w, rh); c.fillStyle = "#cfd6e2"; c.fillRect(b.x, y, b.w, 1.5);
        c.fillStyle = INK; c.font = `500 ${b.w * 0.032}px ${k === own ? SERIF : SANS}`; c.textAlign = "left"; c.textBaseline = "middle";
        r.forEach((t, i) => c.fillText(t, b.x + b.w * [0.02, 0.32, 0.67][i], y + rh / 2));
      });
    });
    const part = pickRegion(p, 26, 34);
    grid.included(bundle ? ["Inside each", "pattern PDF"] : [`${pages}-page`, "pattern PDF"], [
      cover,
      grid.page("Complete chart", "The whole design on one page with every square.", (c, b) => drawChart(c, p, whole, b, { colour: true, rulers: false, symbols: false })),
      grid.page("Color & symbol chart", "Blank squares remain unstitched.", (c, b) => drawChart(c, p, part, b, { colour: true, rulers: false })),
    ], [
      [String(sections), "large chart", plural(sections, "section")], [String(stats.usedColors), `DMC ${plural(stats.usedColors, "color")}, with`, "skeins to buy"],
      [String(counts.length), "finished sizes,", `${Math.min(...counts)} to ${Math.max(...counts)} count`], ["2", "chart styles: color", "and black & white"],
    ]);
  } else {
    const part = pickRegion(p, 28, 41), chart = (colour: boolean) => (c: CanvasRenderingContext2D, b: Box) => drawChart(c, p, part, b, { colour, rulers: false });
    grid.panels([
      { draw: chart(true), name: "Color", lines: ["Every square in its thread", "color, with a symbol on top."] },
      { draw: chart(false), name: "Black & white", lines: ["Symbols only. Saves ink", "and is easy to mark off."] },
    ], "Both PDFs are included");
  }
}

// The guide's words per listing type: a custom pattern is made to order from the buyer's photo; a ready pattern and a
// bundle are instant downloads (a bundle arrives zipped, with a colour and a black & white PDF per design).
// "tapestry": the crochet tapestry download (graphs, colour blocks and written rows instead of chart PDFs).
export type OrderKind = "custom" | "download" | "bundle" | "tapestry" | "filet";
const ORDER_COPY: Record<OrderKind, { lead: string; rest: string; steps: [string, string, string?][]; cards: [string, string[]][]; facts: string[]; checks?: string }> = {
  tapestry: {
    lead: "Instant download:", rest: " no waiting, nothing to send.",
    steps: [["You buy the pattern", "Check out on Etsy. There is nothing to fill in."], ["Download your files", "Find them in Purchases & Reviews ", "right after payment"], ["Print and crochet", "Print at home or open the PDFs on a tablet."]],
    cards: [["1. Pattern graphs", ["Whole chart, plus", "enlarged sections."]], ["2. Colour blocks & rows", ["Every row counted,", "with a tick box."]]],
    facts: ["Instant download", "Digital files only", "Nothing is shipped"],
    checks: "\u2713 Yarn colour key        \u2713 Crochet instructions",
  },
  filet: {
    lead: "Instant download:", rest: " no waiting, nothing to send.",
    steps: [["You buy the pattern", "Check out on Etsy. There is nothing to fill in."], ["Download your files", "Find them in Purchases & Reviews ", "right after payment"], ["Print and crochet", "Print at home or open the PDF on a tablet."]],
    cards: [["1. Filet charts", ["Whole chart, plus", "enlarged sections."]], ["2. Row guide & written rows", ["Every row counted,", "with a tick box."]]],
    facts: ["Instant download", "Digital files only", "Nothing is shipped"],
    checks: "\u2713 A4 + US Letter PDFs      \u2713 Chart + crocheted-look PNGs",
  },
  custom: {
    lead: "After you make a purchase,", rest: " there's nothing else to do.",
    steps: [["You place your order", "Add your photo, finished size and fabric count."], ["We make your pattern", "Your custom cross-stitch pattern is ready ", "within 48 hours"], ["You get it by email", "Two PDF files, ready to print and stitch."]],
    cards: [["1. Colour chart PDF", ["Each stitch in its", "thread colour."]], ["2. Black & white chart PDF", ["A symbol for each colour.", "Easy to print."]]],
    facts: ["Made to order", "Digital files only", "Nothing is shipped"],
  },
  download: {
    lead: "Instant download:", rest: " no waiting, nothing to send.",
    steps: [["You buy the pattern", "Check out on Etsy. There is nothing to fill in."], ["Download your files", "Find them in Purchases & Reviews ", "right after payment"], ["Print and stitch", "Print at home or open the PDF on a tablet."]],
    cards: [["1. Colour chart PDF", ["Each stitch in its", "thread colour."]], ["2. Black & white chart PDF", ["A symbol for each colour.", "Easy to print."]]],
    facts: ["Instant download", "Digital files only", "Nothing is shipped"],
  },
  bundle: {
    lead: "Instant download:", rest: " every pattern in the set.",
    steps: [["You buy the bundle", "One checkout for every design in the set."], ["Download your zip files", "Find them in Purchases & Reviews ", "right after payment"], ["Unzip, print and stitch", "Each design has its own PDF pattern."]],
    cards: [["1. A colour PDF per design", ["Each stitch in its", "thread colour."]], ["2. A B&W PDF per design", ["A symbol for each colour.", "Easy to print."]]],
    facts: ["Instant download", "Digital files only", "Nothing is shipped"],
  },
};

// "How Your Order Works": the buyer guide as a square listing image (the same for every pattern of a listing type).
// Laid out on a 2000px grid and scaled, so it matches the printed guide: three steps, the two chart PDFs, the facts.
export function orderGuide(ctx: CanvasRenderingContext2D, S: number, shop: string, kind: OrderKind = "custom") {
  const copy = ORDER_COPY[kind];
  setTheme(shop);
  if (T.id === "fable") {
    ctx.save();
    createGrid(ctx, S, T, shop).order(copy.steps.map(([title, text, bold]) => [title, bold ? `${text}${bold}.` : text]), `${copy.facts[0]}. Digital files only, nothing is shipped.`);
    ctx.restore();
    return;
  }
  const u = S / 2000, SOFT = T.soft;
  ctx.save();
  ctx.scale(u, u);
  backdrop(ctx, 2000, 2000, 48);
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "center"; ctx.fillStyle = INK;
  ctx.font = `500 150px ${SERIF}`; ctx.fillText("How Your Order Works", 1000, 286);
  // Bold lead, then the softer reassurance, centred together.
  const { lead, rest } = copy;
  ctx.font = `600 42px ${SANS}`; const lw = ctx.measureText(lead).width;
  ctx.font = `400 42px ${SANS}`; const rw = ctx.measureText(rest).width;
  ctx.textAlign = "left";
  ctx.font = `600 42px ${SANS}`; ctx.fillText(lead, 1000 - (lw + rw) / 2, 384);
  ctx.font = `400 42px ${SANS}`; ctx.fillStyle = SOFT; ctx.fillText(rest, 1000 - (lw + rw) / 2 + lw, 384);
  const icon = (k: number, cx: number, cy: number) => {
    ctx.save(); ctx.translate(cx - 38, cy - 38); ctx.scale(76 / 24, 76 / 24);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.beginPath();
    if (k === 0) { ctx.moveTo(5, 12.5); ctx.lineTo(9.2, 16.7); ctx.lineTo(19, 7); }
    else if (k === 1) { ctx.arc(12, 12, 8.5, 0, Math.PI * 2); ctx.moveTo(12, 7.5); ctx.lineTo(12, 12); ctx.lineTo(15, 14); }
    else { ctx.rect(3.5, 6, 17, 12); ctx.moveTo(3.5, 6.5); ctx.lineTo(12, 13); ctx.lineTo(20.5, 6.5); }
    ctx.stroke(); ctx.restore();
  };
  copy.steps.forEach(([title, text, bold], k) => {
    const y = 466 + k * 196;
    ctx.fillStyle = k === 1 ? T.gold : T.card; ctx.fillRect(198, y, 1604, 172);
    // Manrope digits: Cormorant's old-style numerals make "1" read as "I" and canvas can't switch them to lining.
    ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.font = `400 84px ${SANS}`; ctx.fillText(String(k + 1), 282, y + 116);
    icon(k, 396, y + 86);
    ctx.font = `600 32px ${SANS}`; ctx.textAlign = "left";
    let x = 476; for (const ch of title.toUpperCase()) { ctx.fillText(ch, x, y + 70); x += ctx.measureText(ch).width + 32 * 0.16; }
    ctx.font = `400 36px ${SANS}`; ctx.fillStyle = SOFT; ctx.fillText(text, 476, y + 128);
    if (bold) { const w = ctx.measureText(text).width; ctx.font = `600 36px ${SANS}`; ctx.fillStyle = INK; ctx.fillText(bold, 476 + w, y + 128); const bw = ctx.measureText(bold).width; ctx.font = `400 36px ${SANS}`; ctx.fillStyle = SOFT; ctx.fillText(".", 476 + w + bw, y + 128); }
  });
  ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.font = `500 84px ${SERIF}`; ctx.fillText("What You Will Receive", 1000, 1170);
  const colours = ["#c98b6b", "#e7c3a4", "#3b5b3a", "#b0454a"], marks = ["x", "dot", "up", "square"];
  copy.cards.forEach(([title, lines], k) => {
    const x = k ? 1012 : 198;
    ctx.fillStyle = T.card; ctx.fillRect(x, 1220, 790, 272);
    ctx.fillStyle = T.bar; ctx.fillRect(x, 1220, 790, 82);
    ctx.fillStyle = T.barInk; ctx.font = `600 28px ${SANS}`; ctx.textBaseline = "middle";
    tracked(ctx, title.toUpperCase(), x + 395, 1261, 28 * 0.16);
    const cx = x + 36, cy = 1332, cell = 19.3;
    ctx.strokeStyle = "#dcdcd8"; ctx.lineWidth = 2; ctx.strokeRect(cx, cy, 130, 130);
    for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
      const n = (i * 7 + j * 3 + ((i * j) % 4)) % 4, px = cx + 7 + i * cell, py = cy + 7 + j * cell;
      if (!k) { ctx.fillStyle = kind === "filet" ? (n % 2 ? "#1b1b19" : "#ffffff") : colours[n]; ctx.fillRect(px, py, cell - 2, cell - 2); continue; }
      const m = marks[n], mx = px + cell / 2 - 1, my = py + cell / 2 - 1, r = 6.5;
      ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath();
      if (m === "x") { ctx.moveTo(mx - r * 0.8, my - r * 0.8); ctx.lineTo(mx + r * 0.8, my + r * 0.8); ctx.moveTo(mx + r * 0.8, my - r * 0.8); ctx.lineTo(mx - r * 0.8, my + r * 0.8); ctx.stroke(); }
      else if (m === "dot") { ctx.arc(mx, my, 3.2, 0, Math.PI * 2); ctx.fill(); }
      else if (m === "up") { ctx.moveTo(mx, my - r); ctx.lineTo(mx + r, my + r * 0.8); ctx.lineTo(mx - r, my + r * 0.8); ctx.closePath(); ctx.fill(); }
      else { ctx.rect(mx - r * 0.8, my - r * 0.8, r * 1.6, r * 1.6); ctx.fill(); }
    }
    ctx.fillStyle = SOFT; ctx.font = `400 34px ${SANS}`; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    lines.forEach((l, i) => ctx.fillText(l, cx + 162, 1390 + i * 48));
    ctx.textAlign = "center";
  });
  ctx.fillStyle = INK; ctx.font = `400 34px ${SANS}`; ctx.fillText(copy.checks ?? "\u2713 Thread colour key        \u2713 Stitching instructions", 1000, 1560);
  const help = "Questions?", more = " Message us on Etsy";
  ctx.font = `600 34px ${SANS}`; const hw = ctx.measureText(help).width; ctx.font = `400 34px ${SANS}`; const mw = ctx.measureText(more).width;
  ctx.textAlign = "left"; ctx.font = `600 34px ${SANS}`; ctx.fillText(help, 1000 - (hw + mw) / 2, 1724);
  ctx.font = `400 34px ${SANS}`; ctx.fillStyle = SOFT; ctx.fillText(more, 1000 - (hw + mw) / 2 + hw, 1724);
  facts(ctx, copy.facts, 1000, 1790, 28);
  ctx.fillStyle = INK; ctx.font = `500 44px ${SERIF}`; tracked(ctx, brandLabel(shop), 1000, 1870, 44 * 0.42);
  ctx.restore();
}

// A row of tracked uppercase facts split by hairlines, centred on cx (alphabetic baseline y).
export function facts(ctx: CanvasRenderingContext2D, items: string[], cx: number, y: number, size: number) {
  ctx.font = `600 ${size}px ${SANS}`; ctx.fillStyle = INK; ctx.textBaseline = "alphabetic";
  const sp = size * 0.18, pad = size * 1.1;
  const width = (t: string) => [...t].reduce((a, ch) => a + ctx.measureText(ch).width, 0) + sp * (t.length - 1);
  const ws = items.map(t => width(t.toUpperCase())), total = ws.reduce((a, b) => a + b, 0) + pad * 2 * (items.length - 1);
  let x = cx - total / 2;
  items.forEach((t, i) => {
    tracked(ctx, t.toUpperCase(), x + ws[i] / 2, y, sp);
    x += ws[i];
    if (i < items.length - 1) { ctx.fillStyle = "#b9b9b3"; ctx.fillRect(x + pad - 1, y - size * 0.95, 2, size * 1.25); ctx.fillStyle = INK; x += pad * 2; }
  });
}
