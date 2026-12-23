import { jsPDF, type jsPDFOptions } from "jspdf";
import { PIXEL_FONT } from "./fonts-pixel";
import { INTER_BOLD, INTER_REGULAR } from "./fonts-inter";
import { drawPdfSymbol } from "./pdf-symbols";
import { aida, backOnChart, backSteps, bobbin, conditioner, crossSteps, edges, embellishments, evenweave, fabricPen, floss, foldCentre, fractionals, hoop, hoopAndFrame, needleMinder, needles, nineHoles, organiser, plasticCanvas, rowSteps, scissors, separate, skeinCut, soluble, symbolBox, tail } from "./kdp-illustrations";
import QRCode from "qrcode";
import { chartRgb, getStitchStyle, renderPatternStitchCanvas } from "./stitch-texture";
import type { Pattern, Thread } from "./types";

// Amazon KDP paperback: an interior PDF (trim size, no bleed) and a one-piece cover PDF (back + spine + front, with bleed).
// Specs from KDP help (Set Trim Size, Bleed and Margins; Paperback Cover; Manuscript PDF): 0.125" cover bleed, 0.125" safe
// zone, 2" × 1.2" barcode box 0.25" from the back cover's bottom-right trim, text ≥ 7 pt, lines ≥ 0.75 pt, no annotations.
// Standard KDP paperback trims big enough for charts. 8.25 × 11 is a KDP custom trim (allowed: 4–8.5" wide, 6–11.69" tall).
export const TRIMS = {
  "6x9": [6, 9], "7x10": [7, 10], "7.5x9.25": [7.5, 9.25], "8x10": [8, 10], "8.25x8.25": [8.25, 8.25],
  "8.5x8.5": [8.5, 8.5], "8.5x11": [8.5, 11], "8.27x11.69": [8.27, 11.69], "8.25x11": [8.25, 11],
} as const;
export type Trim = keyof typeof TRIMS;
export const PAPERS = {
  "premium-color": { label: "Premium colour · white paper", inch: 0.002347, min: 24 },
  "standard-color": { label: "Standard colour · white paper", inch: 0.002252, min: 72 },
  "bw-white": { label: "Black & white · white paper", inch: 0.002252, min: 24 },
  "bw-cream": { label: "Black & white · cream paper", inch: 0.0025, min: 24 },
} as const;
export type Paper = keyof typeof PAPERS;
// KDP's maximum page counts by trim and paper (0 = combination not offered).
export function maxPages(trim: Trim, paper: Paper) {
  const [w, h] = TRIMS[trim], cream = paper === "bw-cream";
  if (paper === "standard-color") return trim === "8.27x11.69" ? 0 : 600;
  if (trim === "8.27x11.69") return cream ? 730 : paper === "bw-white" ? 780 : 590;
  if (w >= 8.5 || h > 10) return cream ? 550 : 590;
  if (w > 8) return cream ? 750 : 800;
  return cream ? 776 : 828;
}
export const BLEED = 0.125, SAFE = 0.125, SPINE_SAFE = 0.0625, BARCODE = { width: 2, height: 1.2, inset: 0.25 };
export const SPINE_TEXT_MIN_PAGES = 80, MIN_TEXT_PT = 7;
// "Mini" patterns: the longest side stays under 4 inches on 14-count Aida.
export const MAX_MINI_STITCHES = 56;
// Accent presets for headings, rules, table headers and the cover title line. The first is the default.
export const ACCENTS = [["Forest", "#3f6b55"], ["Terracotta", "#b85c38"], ["Navy", "#2f4a73"], ["Teal", "#2b7a78"], ["Rose", "#b04f68"], ["Mustard", "#b8872a"], ["Plum", "#6e4a7e"], ["Charcoal", "#3b3b3b"]] as const;
export const DEFAULT_ACCENT = ACCENTS[0][1];
const MM = 25.4, DPI = 300;
// KDP's thinnest printable line is 0.75 pt (0.265 mm).
const HAIR = .27;

// `isbn` and `links` (one line each: shop, social handles, website) appear on the copyright page.
export type BookInfo = { title: string; subtitle: string; author: string; trim: Trim; paper: Paper; isbn?: string; links?: string };
// `colour` is the fabric behind the motifs, `accent` the second title line, badge and spine. `seed` picks the scatter layout.
export type CoverArt = { colour: string; accent: string; badge: string; seed: number } & ({ mode: "auto" } | { mode: "upload"; front: string; back: string });
// "250 Mini | Cross Stitch Patterns": the part after "|" is the coloured title line; everywhere else it reads as one title.
export const bookTitle = (title: string) => title.replace(/\s*\|\s*/g, " ").trim() || "Cross Stitch Patterns";
const titleLines = (title: string) => { const [a, b = ""] = title.split("|").map(t => t.trim()); return { first: a || (b ? "" : "Cross Stitch Patterns"), second: b }; };

export const insideMargin = (pages: number) => pages <= 150 ? .375 : pages <= 300 ? .5 : pages <= 500 ? .625 : pages <= 700 ? .75 : .875;
export const spineWidth = (pages: number, paper: Paper) => pages * PAPERS[paper].inch;
// Spine title size in points: it fills 60% of the spine inside the 0.0625" clearances. Below 7 pt the spine stays blank.
export const spineFont = (pages: number, paper: Paper) => pages < SPINE_TEXT_MIN_PAGES ? 0 : Math.min(14, (spineWidth(pages, paper) - SPINE_SAFE * 2) * MM * .6 / .3528);
export const spineHasText = (pages: number, paper: Paper) => spineFont(pages, paper) >= MIN_TEXT_PT;
export function coverSize(trim: Trim, pages: number, paper: Paper) {
  const [trimWidth, trimHeight] = TRIMS[trim], spine = spineWidth(pages, paper);
  return { width: BLEED * 2 + trimWidth * 2 + spine, height: BLEED * 2 + trimHeight, spine, trimWidth, trimHeight };
}
export const fabricSize = (stitches: number, count: number) => ({ inches: stitches / count, cm: stitches / count * 2.54 });
// Cached per cells array (a changed pattern gets new cells): the KDP page asks for every card on each render.
const used = new WeakMap<number[], number[]>();
export const usedThreads = (p: Pattern) => {
  let list = used.get(p.cells);
  if (!list) used.set(p.cells, list = [...new Set(p.cells.filter(c => c >= 0))].sort((a, b) => a - b));
  return [...list];
};
// Every stitch in DMC `from` becomes `to`; if `to` is already in the chart the two merge. Unchanged pattern when `from` isn't used.
export function swapThread(p: Pattern, from: string, to: Thread): Pattern {
  const index = p.palette.findIndex((t, i) => t.code === from && p.cells.includes(i));
  if (index < 0 || from === to.code) return p;
  const existing = p.palette.findIndex(t => t.code === to.code);
  if (existing >= 0) return { ...p, cells: p.cells.map(c => c === index ? existing : c), testStitched: false };
  return { ...p, palette: p.palette.map((t, i) => i === index ? to : t), testStitched: false };
}
// Book-wide swaps (from → to) on a pattern, in order.
export const applySwaps = (p: Pattern, swaps: [string, Thread][] = []) => swaps.reduce((q, [from, to]) => swapThread(q, from, to), p);

// ASCII plus the few typographic characters the Inter subset has (© · × ÷ – — •).
export const plain = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e©·×÷–—•]/g, "").trim();
export function newDoc(format: [number, number]) {
  // lineWidth: jsPDF's 0.2 mm default would otherwise open every page below KDP's 0.75 pt minimum.
  // putOnlyUsedFonts: otherwise the PDF lists jsPDF's 14 standard fonts, unembedded, and KDP wants every font embedded.
  const doc = new jsPDF({ unit: "mm", format, orientation: format[0] > format[1] ? "landscape" : "portrait", compress: true, lineWidth: HAIR, putOnlyUsedFonts: true } as jsPDFOptions);
  doc.addFileToVFS("Inter-Regular.ttf", INTER_REGULAR); doc.addFont("Inter-Regular.ttf", "Inter", "normal");
  doc.addFileToVFS("Inter-Bold.ttf", INTER_BOLD); doc.addFont("Inter-Bold.ttf", "Inter", "bold");
  // Headings use the stitched pixel lettering; it has one weight, so bold maps to it too.
  doc.addFileToVFS("SoraPixel.ttf", PIXEL_FONT); doc.addFont("SoraPixel.ttf", "Pixel", "normal"); doc.addFont("SoraPixel.ttf", "Pixel", "bold");
  return doc;
}
// Infographic look (as the listing graphics): dark ink, soft grey copy, black title bars, white cards, gold highlight.
export type RGB = [number, number, number];
const INK: RGB = [29, 29, 27], SOFT: RGB = [85, 85, 79], FAINT: RGB = [130, 130, 126], RULE: RGB = [205, 205, 200];
const BAR: RGB = [21, 21, 21], GOLD: RGB = [246, 231, 184], ZEBRA: RGB = [246, 246, 244], EDGE: RGB = [214, 214, 210];
export function write(doc: jsPDF, s: string, x: number, y: number, size: number, opts: { bold?: boolean; serif?: boolean; align?: "left" | "center" | "right"; rgb?: RGB; maxWidth?: number; angle?: number } = {}) {
  doc.setFont(opts.serif ? "Pixel" : "Inter", opts.bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(...(opts.rgb ?? INK));
  const text = opts.maxWidth ? doc.splitTextToSize(plain(s), opts.maxWidth) as string[] : plain(s);
  doc.text(text, x, y, { align: opts.align, angle: opts.angle, lineHeightFactor: opts.serif ? 1.1 : 1.3 });
  return Array.isArray(text) ? text.length * size * .3528 * (opts.serif ? 1.1 : 1.3) : size * .3528 * (opts.serif ? 1.1 : 1.3);
}
// Tracked uppercase label, the infographics' label style (bold Inter, or the Sora Pixel stitch lettering). Returns its width.
function capsWidth(doc: jsPDF, s: string, size: number, serif = false) {
  const t = plain(s).toUpperCase(), sp = size * .3528 * (serif ? .3 : .16);
  if (serif) doc.setFont("Pixel", "normal"); else doc.setFont("Inter", "bold");
  doc.setFontSize(size);
  return doc.getTextWidth(t) + sp * Math.max(0, t.length - 1);
}
function caps(doc: jsPDF, s: string, x: number, y: number, size: number, o: { align?: "left" | "center" | "right"; rgb?: RGB; serif?: boolean } = {}) {
  const t = plain(s).toUpperCase(), sp = size * .3528 * (o.serif ? .3 : .16), w = capsWidth(doc, s, size, o.serif);
  doc.setTextColor(...(o.rgb ?? INK));
  doc.text(t, o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x, y, { charSpace: sp });
  return w;
}
// A row of tracked facts split by hairlines, centred on cx (the infographics' footer line).
function factsRow(doc: jsPDF, items: string[], cx: number, y: number, size: number) {
  const ws = items.map(f => capsWidth(doc, f, size)), gap = size * 1.6, total = ws.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
  let x = cx - total / 2;
  items.forEach((f, i) => {
    caps(doc, f, x + ws[i] / 2, y, size, { align: "center" }); x += ws[i];
    if (i < items.length - 1) { doc.setDrawColor(185, 185, 179); doc.setLineWidth(HAIR); doc.line(x + gap / 2, y - size * .42, x + gap / 2, y + size * .14); x += gap; }
  });
}
// Flat white card: no outline or shadow, the white on the grey panel is the edge.
function card(doc: jsPDF, x: number, y: number, w: number, h: number, fill: RGB = [255, 255, 255]) {
  doc.setFillColor(...fill); doc.rect(x, y, w, h, "F");
}
const BAR_H = 7;
function bar(doc: jsPDF, label: string, x: number, y: number, w: number) {
  doc.setFillColor(...BAR); doc.rect(x, y, w, BAR_H, "F");
  caps(doc, label, x + w / 2, y + BAR_H / 2 + 1.2, 7.5, { align: "center", rgb: [255, 255, 255] });
}
// One line, cut with an ellipsis to fit `width`.
function fitLine(doc: jsPDF, s: string, width: number, size: number, bold = false, serif = false) {
  if (serif) doc.setFont("Pixel", "normal"); else doc.setFont("Inter", bold ? "bold" : "normal");
  doc.setFontSize(size);
  let t = plain(s);
  if (doc.getTextWidth(t) <= width) return t;
  while (t.length > 1 && doc.getTextWidth(t + "…") > width) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}
const luma = (rgb: number[]) => rgb[0] * .299 + rgb[1] * .587 + rgb[2] * .114;
const hexRgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) || 0) as RGB;
// mulberry32: the same book always lays out the same way.
function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Small round social icons for the copyright page: dark disc with a simple white glyph.
type Social = "facebook" | "instagram" | "tiktok" | "youtube" | "pinterest" | "etsy";
function socialIcon(doc: jsPDF, kind: Social, cx: number, cy: number, r: number) {
  doc.setFillColor(...INK); doc.circle(cx, cy, r, "F");
  doc.setFillColor(255, 255, 255); doc.setDrawColor(255, 255, 255); doc.setLineWidth(r * .16);
  const letter = (t: string) => write(doc, t, cx, cy + r * .42, r * 3.6, { bold: true, rgb: [255, 255, 255], align: "center" });
  if (kind === "facebook") letter("f");
  else if (kind === "pinterest") letter("P");
  else if (kind === "etsy") letter("E");
  else if (kind === "instagram") { doc.roundedRect(cx - r * .55, cy - r * .55, r * 1.1, r * 1.1, r * .3, r * .3, "S"); doc.circle(cx, cy, r * .26, "S"); doc.circle(cx + r * .3, cy - r * .3, r * .06, "F"); }
  else if (kind === "youtube") { doc.roundedRect(cx - r * .62, cy - r * .42, r * 1.24, r * .84, r * .22, r * .22, "F"); doc.setFillColor(...INK); doc.triangle(cx - r * .18, cy - r * .24, cx - r * .18, cy + r * .24, cx + r * .26, cy, "F"); }
  else { doc.circle(cx - r * .18, cy + r * .3, r * .22, "F"); doc.rect(cx - r * .02, cy - r * .55, r * .16, r * .85, "F"); doc.line(cx + r * .06, cy - r * .5, cx + r * .45, cy - r * .3); }
}
// Stitched (Aida) preview of one design, cached per pattern object so the interior and cover reuse it.
const stitched = new WeakMap<Pattern, Map<string, HTMLCanvasElement>>();
export function stitchedCanvas(p: Pattern, transparent = false, tile = 20) {
  const key = `${transparent}-${tile}-${getStitchStyle()}`, cache = stitched.get(p) ?? new Map<string, HTMLCanvasElement>();
  stitched.set(p, cache);
  let canvas = cache.get(key);
  if (!canvas) { canvas = renderPatternStitchCanvas(p, p.palette.map(t => [t.rgb[0], t.rgb[1], t.rgb[2]] as RGB), tile, transparent); cache.set(key, canvas); }
  return canvas;
}
// The stitched preview as a JPEG, sharp enough for 300 DPI at the largest size it is printed (about 3").
const previews = new WeakMap<Pattern, { style: string; url: string }>();
function previewJpeg(p: Pattern) {
  const style = getStitchStyle(), cached = previews.get(p);
  if (cached?.style === style) return cached.url;
  const url = stitchedCanvas(p, false, Math.max(12, Math.min(48, Math.ceil(1000 / Math.max(p.width, p.height))))).toDataURL("image/jpeg", .92);
  previews.set(p, { style, url });
  return url;
}
// Two clean hand-held mockups per design for its spec page (the silver frame, landscape and portrait, on white Aida so
// the fabric stands out from the backdrop), rendered once per chart (cells + palette, so a renamed design reuses them)
// and kept as JPEG data URLs: ~2.7" printed, so 800 px is 300 DPI.
const BOOK_SCENES = ["hand-silver-wide-clean", "hand-silver-tall-clean"] as const;
const mockCache = new WeakMap<number[], { palette: Thread[]; urls: string[] }>();
export const bookMockups = (p: Pattern) => { const c = mockCache.get(p.cells); return c?.palette === p.palette ? c.urls : undefined; };
// Renders the missing ones a design at a time, yielding between designs so the page stays responsive. Returns whether
// anything new was rendered. `stale` stops early when the book changed meanwhile.
export async function renderBookMockups(patterns: Pattern[], stale = () => false) {
  const { loadMockupTextures, renderMockup } = await import("./mockup");
  await loadMockupTextures();
  let rendered = false;
  for (const p of patterns) {
    if (stale()) return rendered;
    if (bookMockups(p)) continue;
    try {
      const urls = BOOK_SCENES.map(scene => renderMockup(p, scene, 800, { fabric: "white" }).toDataURL("image/jpeg", .88));
      mockCache.set(p.cells, { palette: p.palette, urls }); rendered = true;
    } catch { /* Photos didn't load: that spec page shows the stitched preview alone. */ }
    await new Promise(r => setTimeout(r, 0));
  }
  return rendered;
}
function contain(w: number, h: number, box: { x: number; y: number; w: number; h: number }) {
  const k = Math.min(box.w / w, box.h / h);
  return { x: box.x + (box.w - w * k) / 2, y: box.y + (box.h - h * k) / 2, w: w * k, h: h * k };
}

// Ruled table: a black header with white tracked labels ("dark", the infographic size table) or bold ink labels on white
// ("light", inside a card that already has a title bar); zebra rows; `highlight` marks one row in gold (e.g. 14 count).
type Cell = string | ((x: number, y: number, w: number, h: number) => void);
type TableOpts = { rowH?: number; size?: number; align?: ("left" | "right" | "center")[]; head?: "dark" | "light"; highlight?: number };
function table(doc: jsPDF, x: number, y: number, widths: number[], header: string[], rows: Cell[][], opts: TableOpts = {}) {
  const rowH = opts.rowH ?? 5.6, size = opts.size ?? 8.4, total = widths.reduce((a, b) => a + b, 0), pad = 1.6, dark = opts.head !== "light";
  const cellText = (s: string, cx: number, cy: number, w: number, i: number, bold: boolean, rgb: RGB) => {
    const align = opts.align?.[i] ?? "left", t = fitLine(doc, s, w - pad * 2, size, bold);
    write(doc, t, align === "right" ? cx + w - pad : align === "center" ? cx + w / 2 : cx + pad, cy + rowH * .66, size, { bold, rgb, align });
  };
  if (dark) { doc.setFillColor(...BAR); doc.rect(x, y, total, rowH, "F"); }
  let cx = x;
  header.forEach((h, i) => {
    const align = opts.align?.[i] ?? "left", hx = align === "right" ? cx + widths[i] - pad : align === "center" ? cx + widths[i] / 2 : cx + pad;
    // Room for the tracking caps() adds between letters.
    if (h) caps(doc, fitLine(doc, h.toUpperCase(), widths[i] - pad * 2 - h.length * 7 * .3528 * .16, 7, true), hx, y + rowH * .66, 7, { align, rgb: dark ? [255, 255, 255] : INK });
    cx += widths[i];
  });
  rows.forEach((row, r) => {
    const ry = y + rowH * (r + 1), gold = r === opts.highlight;
    if (gold || r % 2) { doc.setFillColor(...(gold ? GOLD : ZEBRA)); doc.rect(x, ry, total, rowH, "F"); }
    let cx = x;
    row.forEach((c, i) => { if (typeof c === "string") cellText(c, cx, ry, widths[i], i, gold || !i, gold || !i ? INK : SOFT); else c(cx, ry, widths[i], rowH); cx += widths[i]; });
  });
  doc.setDrawColor(...EDGE); doc.setLineWidth(HAIR);
  if (!dark) doc.line(x, y + rowH, x + total, y + rowH);
  doc.rect(x, y, total, rowH * (rows.length + 1));
  return rowH * (rows.length + 1);
}

// ---------- Book copy (original text) ----------
// Strands and needle per Aida count: [count, squares per cm, cross-stitch strands, needle size].
const AIDA: [number, number, string, number][] = [[11, 4.3, "3", 22], [14, 5.5, "2", 24], [16, 6.3, "2", 26], [18, 7.1, "2", 26], [20, 7.9, "1", 28]];

// ---------- Interior ----------
// Structure (like a published pattern collection): title, copyright, contents, How to Use This Book, illustrated guide
// (Tools & Materials, Preparing to Stitch, How to Cross Stitch), Pattern Index (thumbnails), then two pages per design (full chart with a symbol key; pattern specifications with
// the preview, colour & symbol legend with thread amounts and finished sizes) and, when designs have download links, a Digital Downloads
// page of QR codes. Notes pages are added only when the book is under KDP's minimum. An odd count is fine: KDP adds
// the final blank page itself.
// Optional artwork the seller can supply as transparent PNGs in public/kdp-art/<key>.png. Each one replaces the drawn
// illustration in the same spot; missing files keep the drawing.
export const BOOK_ART = ["floss", "hoop", "aida", "evenweave", "soluble", "plastic-canvas", "needles", "scissors", "needle-minder", "fabric-pen", "bobbin", "organiser", "conditioner", "floss-border", "habit-1", "habit-2", "habit-3", "habit-4", "habit-5", "habit-6",
  "prep-edges", "prep-centre", "prep-hoop", "floss-cut", "floss-separate", "start-tail", "end-thread", "finish-wash", "finish-press", "finish-hoop", "finish-frame", "finish-ornament",
  "trouble-tangle", "trouble-uneven", "trouble-count", "trouble-gaps", "trouble-runout", "sign-work",
  "stitch-full", "stitch-back", "stitch-points", "stitch-chart", "stitch-fractional", "emb-knots", "emb-beads",
  "step-half", "step-cross", "step-one", "row-half", "row-back", "back-1", "back-2", "back-3",
  "look-quarter", "look-half-lr", "look-half-rl", "look-three-quarter", "look-two-quarters", "look-two-three-quarters", "look-knot", "look-bead", "look-button", "look-bugle", "back-stitched", "strands"] as const;
export type BookArtKey = (typeof BOOK_ART)[number];
export type InteriorBook = { doc: jsPDF; total: number; sections: [string, number][]; patternPages: number[] };
// The page count KDP prints and uses for the spine: odd interiors get a blank last page.
export const printedPages = (pages: number) => pages + (pages % 2);
// Hoop for a design on 14 count: the smallest standard hoop whose visible opening (about 1/2" under its size) clears the
// farthest stitch from the design's centre by 1/4" all round, so round designs get the small hoop their corners allow.
// Undefined when the design is too large for a 12" hoop.
export function hoopInches(p: Pattern) {
  let reach = 0;
  p.cells.forEach((c, k) => { if (c >= 0) reach = Math.max(reach, Math.hypot((k % p.width) + .5 - p.width / 2, Math.floor(k / p.width) + .5 - p.height / 2)); });
  const needIn = reach * 2 / 14 + .5;
  return [3, 4, 5, 6, 7, 8, 10, 12].find(d => d - .5 >= needIn);
}
// Only web links become QR codes.
const isLink = (s?: string) => !!s && /^https?:\/\/\S+$/i.test(s.trim());
// Page frame: a grey panel 0.3" from the trim (the inside edge at the gutter) with a double-rule border 3 mm inside it
// and an interlocking-fret ornament in each corner; content starts 13.5 mm inside the panel, clear of the border (the
// ornament reaches 9.6 mm in). The folio sits in a gap of the bottom rules.
const EDGE_IN = .3, PANEL_PAD = 13.5, BORDER_IN = 3, FRAME: RGB = [38, 48, 48];
// The corner ornament as M/H/V/Z paths in an 80-unit square (top-left corner, inward positive); CU mm per unit.
export const CORNER_PATH = "M 80 0 H 28 V 33 H 7 V 10 H 45 V 19 H 0 V 0 H 19 V 48 H 0 V 80 M 80 8 H 36 V 25 H 0 V 80 M 12 80 V 42 H 30 V 17 H 12 Z";
const CU = .2;

// The gutter depends on the final page count, so the book is laid out again if it ends up in a wider gutter band.
// `downloads[i]` is design i's download page (optional): it gets a QR code on the Digital Downloads page.
// `mockups[i]`: design i's hand-held mockups as JPEG data URLs (see renderBookMockups); the spec page shows up to two.
// `pics`: optional transparent PNGs (data URLs) by BOOK_ART key; each replaces its drawn illustration.
export function createInteriorPdf(patterns: Pattern[], info: BookInfo, accentHex: string = DEFAULT_ACCENT, downloads: (string | undefined)[] = [], mockups: (string[] | undefined)[] = [], pics: Partial<Record<BookArtKey, string>> = {}): InteriorBook {
  if (!patterns.length) throw new Error("Add at least one design.");
  const limit = maxPages(info.trim, info.paper);
  if (!limit) throw new Error("KDP doesn't print standard colour on this trim size. Pick premium colour or another size.");
  let gutter = insideMargin(patterns.length * 2 + 6);
  for (;;) {
    const book = renderInterior(patterns, info, accentHex, gutter, downloads, mockups, pics), printed = printedPages(book.total);
    if (insideMargin(printed) <= gutter) {
      if (printed > limit) throw new Error(`Too many designs: ${printed} pages is over KDP's ${limit}-page limit for this trim and paper.`);
      return book;
    }
    gutter = insideMargin(printed);
  }
}

function renderInterior(patterns: Pattern[], info: BookInfo, accentHex: string, gutterInches: number, downloads: (string | undefined)[], mockups: (string[] | undefined)[], pics: Partial<Record<BookArtKey, string>>): InteriorBook {
  const [tw, th] = TRIMS[info.trim], W = tw * MM, H = th * MM, n = patterns.length;
  const accent = hexRgb(accentHex), title = bookTitle(info.title), { first, second } = titleLines(info.title);
  const links = patterns.map((_, i) => isLink(downloads[i]) ? downloads[i]!.trim() : ""), hasLinks = links.some(Boolean);
  // Black-ink papers need at least a 10% tint to print evenly.
  const panel: RGB = info.paper.startsWith("bw") ? [230, 230, 230] : [242, 242, 241];
  const doc = newDoc([W, H]);
  doc.setProperties({ title: plain(title), subject: plain(info.subtitle), author: plain(info.author), creator: "SoraStitch" });
  const sections: [string, number][] = [], patternPages: number[] = [];
  let page = 0;
  const frame = (pg: number) => {
    const recto = pg % 2 === 1, edge = EDGE_IN * MM, gut = gutterInches * MM;
    const px1 = recto ? gut : edge, px2 = W - (recto ? edge : gut), py1 = edge, py2 = H - edge;
    return { px1, px2, py1, py2, left: px1 + PANEL_PAD, right: px2 - PANEL_PAD, top: py1 + PANEL_PAD, bottom: py2 - PANEL_PAD, width: px2 - px1 - PANEL_PAD * 2 };
  };
  function next(folio = true) {
    if (page++) doc.addPage([W, H], "portrait");
    const f = frame(page);
    doc.setFillColor(...panel); doc.rect(f.px1, f.py1, f.px2 - f.px1, f.py2 - f.py1, "F");
    border(f, folio ? String(page) : "");
    return f;
  }
  // Double rules (8 units apart top and bottom, 12 at the sides) between four mirrored fret corners; the folio breaks
  // the bottom rules.
  function border(f: ReturnType<typeof frame>, folio: string) {
    const x1 = f.px1 + BORDER_IN, x2 = f.px2 - BORDER_IN, y1 = f.py1 + BORDER_IN, y2 = f.py2 - BORDER_IN, cx = (x1 + x2) / 2;
    doc.setDrawColor(...FRAME); doc.setLineWidth(HAIR); doc.setLineCap("square");
    const corner = (ox: number, oy: number, sx: number, sy: number) => {
      const t = CORNER_PATH.split(" ");
      let x = 0, y = 0, x0 = 0, y0 = 0;
      const to = (nx: number, ny: number) => { doc.line(ox + sx * x * CU, oy + sy * y * CU, ox + sx * nx * CU, oy + sy * ny * CU); x = nx; y = ny; };
      for (let i = 0; i < t.length;) {
        const c = t[i++];
        if (c === "M") { x = x0 = +t[i++]; y = y0 = +t[i++]; } else if (c === "H") to(+t[i++], y); else if (c === "V") to(x, +t[i++]); else if (c === "Z") to(x0, y0);
      }
    };
    corner(x1, y1, 1, 1); corner(x2, y1, -1, 1); corner(x1, y2, 1, -1); corner(x2, y2, -1, -1);
    doc.setLineCap("butt");
    doc.setFont("Inter", "normal"); doc.setFontSize(8);
    const gap = folio ? doc.getTextWidth(folio) / 2 + 2.6 : 0, c = 80 * CU;
    [0, 8 * CU].forEach(d => {
      doc.line(x1 + c, y1 + d, x2 - c, y1 + d);
      if (gap) { doc.line(x1 + c, y2 - d, cx - gap, y2 - d); doc.line(cx + gap, y2 - d, x2 - c, y2 - d); } else doc.line(x1 + c, y2 - d, x2 - c, y2 - d);
    });
    [0, 12 * CU].forEach(d => { doc.line(x1 + d, y1 + c, x1 + d, y2 - c); doc.line(x2 - d, y1 + c, x2 - d, y2 - c); });
    if (folio) write(doc, folio, cx, y2 + 1, 8, { align: "center", rgb: SOFT });
  }
  // Separator: a thin rule broken by a four-loop knot with a small diamond at its centre.
  function ornament(cx: number, yy: number, w: number) {
    const r = 1.35, s = r * 2 + 1.6, d = .8;
    doc.setDrawColor(...FRAME); doc.setFillColor(...FRAME); doc.setLineWidth(HAIR);
    doc.line(cx - w / 2, yy, cx - s, yy); doc.line(cx + s, yy, cx + w / 2, yy);
    [[-r, 0], [r, 0], [0, -r], [0, r]].forEach(([dx, dy]) => doc.circle(cx + dx, yy + dy, r, "S"));
    doc.triangle(cx - d, yy, cx, yy - d, cx + d, yy, "F"); doc.triangle(cx - d, yy, cx, yy + d, cx + d, yy, "F");
  }
  function image(p: Pattern, box: { x: number; y: number; w: number; h: number }) {
    const r = contain(p.width, p.height, box);
    doc.addImage(previewJpeg(p), "JPEG", r.x, r.y, r.w, r.h, undefined, "FAST");
  }
  // A seller-supplied picture (see BOOK_ART) fitted to the box, or the drawn fallback.
  const pic = (key: BookArtKey, fallback?: (x: number, y: number, w: number, h: number) => void) => (x: number, y: number, w: number, h: number) => {
    const src = pics[key];
    if (!src) { fallback?.(x, y, w, h); return; }
    const pr = doc.getImageProperties(src), r = contain(pr.width, pr.height, { x, y, w, h });
    doc.addImage(src, "PNG", r.x, r.y, r.w, r.h, `art-${key}`, "FAST");
  };
  // A wooden embroidery hoop round a circle of Aida; `fill` draws inside the circle (clipped).
  function hoopArt(cx: number, cy: number, r: number, fill: () => void) {
    doc.saveGraphicsState();
    doc.circle(cx, cy, r, null); doc.clip(); doc.discardPath();
    doc.setFillColor(255, 255, 255); doc.rect(cx - r, cy - r, r * 2, r * 2, "F");
    fill();
    doc.restoreGraphicsState();
    const ring = Math.max(1.2, r * .085);
    doc.setDrawColor(214, 176, 128); doc.setLineWidth(ring); doc.circle(cx, cy, r + ring / 2, "S");
    doc.setDrawColor(176, 132, 86); doc.setLineWidth(Math.max(HAIR, ring * .3)); doc.circle(cx, cy, r + ring * 1.15, "S");
    doc.setFillColor(176, 132, 86); doc.rect(cx - ring * 1.5, cy - r - ring * 2.7, ring * 3, ring * 1.7, "F");
    doc.setFillColor(200, 172, 96); doc.rect(cx - ring * .6, cy - r - ring * 3.8, ring * 1.2, ring * 1.2, "F");
  }
  // A design stitched in a hoop: its stitched preview centred on the hoop's fabric.
  const hoopDesign = (p: Pattern, cx: number, cy: number, r: number) => hoopArt(cx, cy, r, () => image(p, { x: cx - r * .72, y: cy - r * .72, w: r * 1.44, h: r * 1.44 }));

  // ----- Flow: `y` is the next free line. Blocks are white cards built from measured pieces; a block moves to the next
  // page when it doesn't fit (or splits between pieces when taller than a page).
  let m = frame(1), y = 0;
  const GAP = 3.5, PAD = 4.5, lh = (size: number) => size * .3528 * 1.38;
  const inner = () => m.width - PAD * 2;
  const newPage = () => { m = next(); y = m.top; };
  const wrap = (s: string, size: number, w: number, bold = false) => { doc.setFont("Inter", bold ? "bold" : "normal"); doc.setFontSize(size); return doc.splitTextToSize(plain(s), w) as string[]; };
  // A page that opens with a serif title (Basics, How to Use, Contents, Digital Downloads).
  function titled(label: string, size = 26) {
    newPage(); sections.push([label, page]);
    write(doc, label, (m.left + m.right) / 2, y + 9, size, { serif: true, align: "center" });
    ornament((m.left + m.right) / 2, y + 14.5, 70);
    y += 20;
  }
  type Piece = { h: number; draw: (x: number, top: number, w: number) => void };
  const para = (s: string, size = 10.2, gap = 1.6): Piece => {
    const lines = wrap(s, size, inner());
    return { h: lines.length * lh(size) + gap, draw: (x, t) => lines.forEach((l, i) => write(doc, l, x, t + i * lh(size) + size * .3528, size, { rgb: SOFT })) };
  };
  const tablePiece = (fracs: number[], header: string[], rows: Cell[][], o: TableOpts = {}): Piece =>
    ({ h: (o.rowH ?? 5.6) * (rows.length + 1) + 2, draw: (x, t, w) => { table(doc, x, t, fracs.map(f => f * w), header, rows, o); } });
  function block(heading: string, pieces: Piece[]) {
    const head = heading ? 7 : 0, chrome = PAD * 2 + head - 1.6, total = chrome + pieces.reduce((a, p) => a + p.h, 0);
    if (y + total > m.bottom && total <= m.bottom - m.top && y > m.top + .1) newPage();
    for (let firstChunk = true; pieces.length; firstChunk = false) {
      if (y + chrome + pieces[0].h > m.bottom) newPage();
      const avail = m.bottom - y - chrome;
      let k = 0, sum = 0;
      while (k < pieces.length && sum + pieces[k].h <= avail) sum += pieces[k++].h;
      if (!k) { k = 1; sum = pieces[0].h; }
      const h = chrome + sum;
      card(doc, m.left, y, m.width, h);
      let t = y + PAD;
      if (heading) { caps(doc, firstChunk ? heading : `${heading} (continued)`, m.left + PAD, t + 3, 8); t += head; }
      for (const p of pieces.slice(0, k)) { p.draw(m.left + PAD, t, inner()); t += p.h; }
      y += h + GAP; pieces = pieces.slice(k);
      if (pieces.length) newPage();
    }
  }
  const num = (i: number) => String(i + 1).padStart(2, "0");
  // A lined page for the stitcher's notes.
  function notesPage() {
    m = next();
    write(doc, "Notes", (m.left + m.right) / 2, m.top + 7, 19, { serif: true, align: "center" });
    card(doc, m.left, m.top + 12, m.width, m.bottom - m.top - 12);
    doc.setDrawColor(...RULE); doc.setLineWidth(HAIR);
    for (let ly = m.top + 21; ly < m.bottom - 3; ly += 8.5) doc.line(m.left + PAD, ly, m.right - PAD, ly);
  }
  // Headed paragraphs in two columns, paired side by side in rows (stacked on narrow trims): short lines read easily.
  // An item's optional third entry is a BOOK_ART picture, drawn beside its text when the seller supplied it.
  const columns = (items: ([string, string] | [string, string, BookArtKey])[], size = 8.8): Piece[] => {
    const two = m.width >= 150, cg = 7, cw = two ? (inner() - cg) / 2 : inner(), iw = 26, ih = 22;
    const cells = items.map(([h, s, key]) => {
      const img = key && pics[key] ? key : undefined, lines = wrap(s, size, img ? cw - iw - 4 : cw);
      return { h, lines, img, height: (h ? 5.5 : 0) + Math.max(img ? ih : 0, lines.length * lh(size)) + 4 };
    });
    const out: Piece[] = [];
    for (let k = 0; k < cells.length; k += two ? 2 : 1) {
      const row = cells.slice(k, k + (two ? 2 : 1));
      out.push({ h: Math.max(...row.map(c => c.height)), draw: (x, t) => row.forEach((c, j) => {
        const cx = x + j * (cw + cg);
        if (c.h) write(doc, c.h, cx, t + 3.4, 9.5, { bold: true, rgb: accent });
        const top = t + (c.h ? 5.5 : 0), tx = c.img ? cx + iw + 4 : cx;
        if (c.img) pic(c.img)(cx, top, iw, ih);
        c.lines.forEach((l, q) => write(doc, l, tx, top + q * lh(size) + size * .3528, size, { rgb: SOFT }));
      }) });
    }
    return out;
  };
  // Numbered cards, two across (one on narrow trims): an accent badge, a heading and a short text. `picOf(k)` names the
  // seller's picture for card k, drawn above the heading when supplied.
  function numberedCards(items: [string, string][], picOf: (k: number) => BookArtKey | undefined = () => undefined) {
    const withPics = items.some((_, k) => { const key = picOf(k); return !!key && !!pics[key]; });
    const cols = m.width >= 150 ? 2 : 1, cw = (m.width - GAP * (cols - 1)) / cols, size = 9.2, iw = 40, ih = withPics ? 17 : 0;
    for (let k = 0; k < items.length; k += cols) {
      const row = items.slice(k, k + cols).map(([head, text], j) => ({ head, k: k + j, lines: wrap(text, size, cw - PAD * 2) }));
      const h = PAD * 2 + (withPics ? ih + 9 : 9) + Math.max(...row.map(r => r.lines.length * lh(size)));
      if (y + h > m.bottom) newPage();
      row.forEach((r, c) => {
        const x = m.left + c * (cw + GAP), key = picOf(r.k);
        card(doc, x, y, cw, h);
        doc.setFillColor(...accent); doc.circle(x + PAD + 3.2, y + PAD + 3.2, 3.2, "F");
        write(doc, String(r.k + 1), x + PAD + 3.2, y + PAD + 4.4, 8.5, { bold: true, align: "center", rgb: [255, 255, 255] });
        if (key) pic(key)(x + cw - PAD - iw, y + PAD, iw, ih);
        write(doc, r.head, withPics ? x + PAD : x + PAD + 9, withPics ? y + PAD + ih + 4 : y + PAD + 4.6, 10, { bold: true, rgb: accent });
        r.lines.forEach((l, q) => write(doc, l, x + PAD, y + PAD + (withPics ? ih + 9 : 9) + q * lh(size) + size * .3528, size, { rgb: SOFT }));
      });
      y += h + GAP;
    }
  }
  // A table that fills the page and continues on the next ones.
  function longTable(heading: string, fracs: number[], head: string[], rows: Cell[][], o: TableOpts) {
    const chrome = PAD * 2 + (heading ? 7 : 0) - 1.6, rh = o.rowH ?? 5.6;
    for (let rest = rows, k = 0; rest.length; k++) {
      let fit = Math.floor((m.bottom - y - chrome - 2) / rh) - 1;
      if (fit < Math.min(5, rest.length)) { newPage(); fit = Math.floor((m.bottom - y - chrome - 2) / rh) - 1; }
      block(k && heading ? `${heading} (continued)` : heading, [tablePiece(fracs, head, rest.slice(0, fit), o)]);
      rest = rest.slice(fit);
    }
  }
  // Every thread in the book with its total stitches and the number of designs using it, most used first.
  const threadTotals = new Map<string, { t: Thread; stitches: number; designs: number }>();
  patterns.forEach(p => {
    const counts = new Map<number, number>();
    p.cells.forEach(c => { if (c >= 0) counts.set(c, (counts.get(c) ?? 0) + 1); });
    counts.forEach((k, c) => { const t = p.palette[c], e = threadTotals.get(t.code) ?? { t, stitches: 0, designs: 0 }; e.stitches += k; e.designs++; threadTotals.set(t.code, e); });
  });
  const bookThreads = [...threadTotals.values()].sort((a, b) => b.stitches - a.stitches);

  // 1. Title page, laid out like a classic cover: the uppercase bold title at the top, a separator, the subtitle,
  // designs bar and gallery, then a separator over the author at the foot.
  m = next(false); sections.push(["Title page", 1]);
  {
    const cx = (m.left + m.right) / 2, titleW = m.width * .9, T1 = first.toUpperCase(), T2 = second.toUpperCase();
    // The title shrinks (34 pt down to 18 pt) until it fits in three lines.
    let ts = 34;
    const titleRows = () => { doc.setFont("Pixel", "bold"); doc.setFontSize(ts); return [T1, T2].filter(Boolean).reduce((a, t) => a + (doc.splitTextToSize(plain(t), titleW) as string[]).length, 0); };
    while (ts > 18 && titleRows() > 3) ts--;
    y = m.top + 4 + ts * .3528;
    if (T1) y += write(doc, T1, cx, y, ts, { serif: true, bold: true, align: "center", maxWidth: titleW });
    if (T2) y += write(doc, T2, cx, y, ts, { serif: true, bold: true, align: "center", maxWidth: titleW, rgb: accent });
    // y is now the last title line's baseline: separator 7 mm below it, the subtitle 9 mm below that.
    y -= ts * .3528 * 1.1;
    ornament(cx, y + 7, m.width * .5);
    y += 7;
    // The subtitle sits below the separator on two lines of about equal width (one when it is short), at 14 pt
    // shrinking to 10 pt until both lines fit.
    if (info.subtitle) {
      const words = plain(info.subtitle).split(/\s+/), sw = m.width * .86;
      let ss = 14, lines: string[] = [];
      doc.setFont("Inter", "normal");
      for (; ss >= 10; ss -= .5) {
        doc.setFontSize(ss);
        const all = words.join(" ");
        if (doc.getTextWidth(all) <= sw * .55) { lines = [all]; break; }
        // Break where the longer of the two lines is shortest.
        let best = Infinity;
        for (let k = 1; k < words.length; k++) {
          const a = words.slice(0, k).join(" "), b = words.slice(k).join(" "), w = Math.max(doc.getTextWidth(a), doc.getTextWidth(b));
          if (w < best) { best = w; lines = [a, b]; }
        }
        if (best <= sw) break;
      }
      ss = Math.max(ss, 10);
      y += 9;
      lines.forEach(l => { y += write(doc, l, cx, y, ss, { align: "center", maxWidth: sw, rgb: SOFT }); });
    }
    const label = `${n} design${n === 1 ? "" : "s"}`, lw = capsWidth(doc, label, 8.5) + 12;
    doc.setFillColor(...BAR); doc.rect(cx - lw / 2, y + 4, lw, 9, "F");
    caps(doc, label, cx, y + 4 + 4.5 + 1.1, 8.5, { align: "center", rgb: [255, 255, 255] });
    // Design gallery: shuffled designs in rows of 4 or 5 (3 or 4 on narrow trims) picked at random, filling the space
    // above the bottom ornament. Seeded by the book, so the page doesn't change between rebuilds.
    const rng = seededRandom(n * 7919 + title.length * 31 + (first.charCodeAt(0) || 0));
    const order = patterns.map(p => [rng(), p] as const).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
    const g = 3, few = m.width >= 150 ? 4 : 3, top = y + 20, avail = m.bottom - (info.author ? 20 : 12) - top, rows: [Pattern[], number][] = [];
    let used = 0, at = 0;
    while (at < order.length) {
      const c = few + (rng() < .5 ? 0 : 1), cw = Math.min(40, (m.width * .9 - g * (c - 1)) / c);
      if (used + cw > avail) break;
      rows.push([order.slice(at, at + c), cw]); at += c; used += cw + g;
    }
    let ty = top + Math.max(0, (avail - used + g) / 2);
    rows.forEach(([r, cw]) => {
      const row = r.length * cw + g * (r.length - 1);
      r.forEach((p, k) => { const x = cx - row / 2 + k * (cw + g); card(doc, x, ty, cw, cw); image(p, { x: x + 2.5, y: ty + 2.5, w: cw - 5, h: cw - 5 }); });
      ty += cw + g;
    });
    ornament(cx, m.bottom - (info.author ? 9 : 3), m.width * .55);
    if (info.author) caps(doc, info.author, cx, m.bottom - 0.5, 10.5, { align: "center", serif: true });
  }

  // 2. Copyright page (a left page), top-aligned like printed craft books: social accounts with small icons, other links,
  // ISBN, the rights notice, the author line and the © line.
  m = next(false); sections.push(["Copyright", page]);
  {
    const year = new Date().getFullYear(), owner = plain(info.author).replace(/^by\s+/i, "") || "the author";
    const tw = Math.min(m.width, 140), size = 10.2, lead = size * .3528 * 1.45;
    const SOCIAL: [Social, RegExp][] = [["facebook", /facebook|fb\.com|^fb\b/i], ["instagram", /instagram|^ig\b/i], ["tiktok", /tiktok/i], ["youtube", /youtube|youtu\.be/i], ["pinterest", /pinterest/i], ["etsy", /etsy/i]];
    const lines = (info.links ?? "").split("\n").map(plain).filter(Boolean).map(l => {
      const kind = SOCIAL.find(([, re]) => re.test(l))?.[0];
      // "Instagram: @shop" shows just "@shop" beside the icon.
      return { kind, text: kind ? l.replace(/^[a-z ]+:\s*/i, "") : l };
    });
    const social = lines.filter(l => l.kind), other = lines.filter(l => !l.kind);
    // Laid out twice: once to measure, then drawn so the whole notice ends at the foot of the page (bottom left).
    let ly = 0;
    const layout = (draw: boolean) => {
      const para = (t: string, gap = 4.5) => { const w = wrap(t, size, tw); if (draw) w.forEach((l, k) => write(doc, l, m.left, ly + k * lead + size * .3528, size, { rgb: INK })); ly += w.length * lead + gap; };
      if (social.length) {
        para("Follow me on social media", 4);
        social.forEach(({ kind, text }) => { if (draw) { socialIcon(doc, kind!, m.left + 3, ly + 2.6, 3); write(doc, text, m.left + 9, ly + 2.6 + size * .3528 * .35, size, { rgb: INK, maxWidth: tw - 9 }); } ly += 8.2; });
        ly += 2.5;
      }
      other.forEach(l => para(l.text, 3)); if (other.length) ly += 1.5;
      if (info.isbn?.trim()) para(`ISBN ${info.isbn.trim()}`);
      para("All rights reserved. No part of this publication, including its patterns and charts, may be reproduced, copied, stored or transmitted in any form or by any means, electronic or mechanical, including photocopying and recording, without written permission from the publisher, except for brief quotations in reviews. Any person who does any unauthorised act in relation to this publication may be liable to civil claims for damages.");
      para("The patterns are for your personal use. You are welcome to give away or sell a small number of pieces you have stitched yourself, but the patterns and charts themselves may not be copied, shared or sold.");
      para(`${owner} is hereby identified as the author of this work.`);
      para(`© ${year} ${owner}`);
      return ly;
    };
    ly = m.bottom - layout(false) + 4.5; layout(true);
  }

  // 3. Contents: the guide pages in two columns (before and after the patterns) with dotted leaders, then every design as a
  // small thumbnail card with its number and page. Reserved here and drawn once every page number is known.
  const front = ["Welcome", "A Guide to the Collection", "Tools & Materials", "Preparing to Stitch", "How to Cross Stitch", "Stitching Habits", "Thread Shopping List", "Pattern Index"];
  const pageOf = (label: string) => sections.find(s => s[0] === label)?.[1] ?? 0;
  function leader(x: number, yy: number, w: number, label: string, pg: number) {
    const pgText = String(pg), labelText = fitLine(doc, label, w - 12, 9);
    write(doc, labelText, x, yy, 9); write(doc, pgText, x + w, yy, 9, { bold: true, align: "right" });
    doc.setFont("Inter", "normal"); doc.setFontSize(9);
    const from = x + doc.getTextWidth(labelText) + 2;
    doc.setFont("Inter", "bold");
    const to = x + w - doc.getTextWidth(pgText) - 2;
    if (to > from) { doc.setDrawColor(...FAINT); doc.setLineWidth(.3); doc.setLineCap("round"); doc.setLineDashPattern([0, 1.4], 0); doc.line(from, yy - .4, to, yy - .4); doc.setLineDashPattern([], 0); doc.setLineCap("butt"); }
  }
  // Lays the contents out from page `from`; draws when asked. Returns the page count.
  function tocLayout(ends: string[], from: number, draw: boolean) {
    let at = from, f = frame(at), yy = f.top + 20;
    const go = () => { at++; f = frame(at); yy = f.top; if (draw) doc.setPage(at); };
    if (draw) { doc.setPage(at); write(doc, "Contents", (f.left + f.right) / 2, f.top + 9, 30, { serif: true, align: "center" }); ornament((f.left + f.right) / 2, f.top + 14.5, 70); }
    const two = f.width >= 150, cg = 8, cw = two ? (f.width - PAD * 2 - cg) / 2 : f.width - PAD * 2, row = 6;
    const cols: [string, string[]][] = two ? [["Before you stitch", front], ["After the patterns", ends]] : [["Before you stitch", front], ["After the patterns", ends]];
    const listH = two ? PAD * 2 + 7 + Math.max(front.length, ends.length) * row : PAD * 2 + 7 * 2 + (front.length + ends.length) * row + 3;
    if (draw) {
      card(doc, f.left, yy, f.width, listH);
      let ty = yy + PAD;
      cols.forEach(([head, items], c) => {
        const x = two ? f.left + PAD + c * (cw + cg) : f.left + PAD;
        if (two) ty = yy + PAD; else if (c) ty += 3;
        caps(doc, head, x, ty + 3, 7.5, { rgb: accent }); ty += 7;
        items.forEach(label => { leader(x, ty + 4, cw, label, pageOf(label)); ty += row; });
      });
    }
    yy += listH + GAP;
    // The designs: three columns of thumbnail cards (two on narrow trims).
    const gc = two ? 3 : 2, g = 2, cellW = (f.width - g * (gc - 1)) / gc, cellH = 12;
    if (yy + 8 + cellH > f.bottom) go();
    if (draw) { caps(doc, `The ${n} pattern${n === 1 ? "" : "s"}`, f.left, yy + 4, 8, { rgb: accent }); write(doc, "Each pattern starts on the page shown", f.right, yy + 4, 7.5, { align: "right", rgb: SOFT }); }
    yy += 8;
    patterns.forEach((p, i) => {
      const c = i % gc;
      if (!c) { if (i) yy += cellH + g; if (yy + cellH > f.bottom) go(); }
      if (!draw) return;
      const x = f.left + c * (cellW + g), tx = x + cellH + 1;
      card(doc, x, yy, cellW, cellH);
      image(p, { x: x + 1.5, y: yy + 1.5, w: cellH - 3, h: cellH - 3 });
      caps(doc, num(i), tx, yy + 4.4, 6.5, { rgb: accent });
      const pgText = String(patternPages[i] ?? 0);
      write(doc, pgText, x + cellW - 3, yy + 9, 8.5, { bold: true, align: "right" });
      doc.setFont("Inter", "bold"); doc.setFontSize(8.5);
      write(doc, fitLine(doc, p.title, x + cellW - 3 - doc.getTextWidth(pgText) - 3 - tx, 8.5, true), tx, yy + 9, 8.5, { bold: true });
    });
    return at - from + 1;
  }
  const endNames = (all: boolean) => ["Finishing & Display", "Troubleshooting", "My Stitching Journal", ...(all || hasLinks ? ["Digital Downloads"] : []), ...(all || sections.some(s => s[0] === "Notes") ? ["Notes"] : [])];
  const tocPage = page + 1, tocPages = tocLayout(endNames(true), tocPage, false);
  for (let t = 0; t < tocPages; t++) next();
  sections.push(["Contents", tocPage]);

  // Instruction pages: illustrated cards (drawn vector art beside the text).
  // maxW keeps wide diagrams at a natural width, centred in the card.
  const art = (h: number, draw: (x: number, y: number, w: number, h: number) => void, maxW = Infinity): Piece => ({ h: h + 2, draw: (x, t, w) => { const dw = Math.min(w, maxW); draw(x + (w - dw) / 2, t, dw, h); } });
  const illus = (s: string, iw: number, ih: number, draw: (x: number, y: number, w: number, h: number) => void, size = 9.8): Piece => {
    const lines = wrap(s, size, inner() - iw - 5);
    return { h: Math.max(ih, lines.length * lh(size)) + 2, draw: (x, t) => { draw(x, t, iw, ih); lines.forEach((l, k) => write(doc, l, x + iw + 5, t + k * lh(size) + size * .3528, size, { rgb: SOFT })); } };
  };
  const ART = (fn: (d: jsPDF, x: number, y: number, w: number, h: number) => void) => (x: number, y: number, w: number, h: number) => fn(doc, x, y, w, h);
  const p0 = patterns[0];

  // 4. Welcome: a letter to the stitcher on a rounded card, closing with three of the designs stitched in hoops.
  newPage(); sections.push(["Welcome", page]);
  {
    const cx = (m.left + m.right) / 2, tw = m.width * .8, size = 10.5, owner = plain(info.author).replace(/^by\s+/i, "");
    const letter: [string, string][] = [
      ["Welcome, fellow stitcher", `Thank you for choosing this book. I made these ${n} little design${n === 1 ? "" : "s"} for you: small enough to finish in an evening or two, and sweet enough to keep, hang up or give to someone you love. Make a cup of tea, find your comfiest chair and pick the one that makes you smile.`],
      ["New to cross stitch? Don't worry", "Cross stitch is just tiny X-shaped stitches on Aida, a fabric with a neat grid of holes. Count, stitch, repeat, and little by little a picture appears. There's no drawing and no special talent needed: if you can count to ten, you can do this."],
      ["How the charts work", "One square on the chart is one stitch on your fabric. The symbol tells you the colour, and the key tells you which DMC thread to use. Start at the arrows in the middle, follow the squares and watch your design grow."],
    ];
    const blocks = letter.map(([head, text]) => ({ head, lines: wrap(text, size, tw) })), gapB = 9, signH = owner ? 16 : 0;
    const textH = blocks.reduce((a, bl) => a + 7 + bl.lines.length * lh(size), 0) + gapB * (blocks.length - 1) + signH;
    // Hoops as large as the space under the letter allows (three across), the letter centred above them.
    const r = Math.min(m.width / 3 * .4, 32, (m.bottom - m.top - textH - 34) / 2), hoops = r >= 12, hoopTop = hoops ? m.bottom - 10 - r * 2 - 4 : m.bottom;
    let ty = m.top + Math.max(4, (hoopTop - m.top - textH) / 2);
    blocks.forEach(({ head, lines }) => {
      write(doc, head, cx, ty + 5, 17, { serif: true, align: "center", rgb: accent }); ty += 7 + 4;
      lines.forEach((l, k) => write(doc, l, cx, ty + k * lh(size), size, { align: "center", rgb: SOFT }));
      ty += lines.length * lh(size) + gapB - 4;
    });
    if (owner) { ty += 2; write(doc, "Happy stitching,", cx, ty, size, { align: "center", rgb: SOFT }); write(doc, owner, cx, ty + 7, 16, { serif: true, align: "center", rgb: accent }); }
    if (hoops) {
      const picks = [0, Math.floor(n / 2), n - 1].filter((v, k, a) => a.indexOf(v) === k).map(k => patterns[k]), hy = m.bottom - 10 - r;
      picks.forEach((p, k) => hoopDesign(p, cx + (k - (picks.length - 1) / 2) * m.width / 3.15, hy, r));
    }
  }

  // 5. A Guide to the Collection: the journey from this page to a finished piece, as six numbered steps.
  titled("A Guide to the Collection");
  block("", [para("Six simple steps take you from opening this book to hanging up your finished piece. Follow them in order the first time; after that, jump straight to step 1.", 9.3, 0)]);
  numberedCards([
    ["Choose your design", "Flip through the Pattern Index and pick the one that makes you smile. Each pattern page shows its size, colours and skill level, so you know what you're starting."],
    ["Gather your threads", `Check the colour legend on the design's page, or use the Thread Shopping List to buy all ${bookThreads.length} DMC colours for the whole book in one trip.`],
    ["Get your fabric ready", "Cut 14-count Aida to the \"fabric to cut\" size on the pattern page, stop the edges fraying and find the centre. Preparing to Stitch shows you how."],
    ["Learn the stitch", "How to Cross Stitch walks you through your first X, a whole row and backstitch. Stitching Habits adds the little touches that make your work look neat."],
    ["Stitch from the centre", "Start at the arrows in the middle of the chart and work outwards, one colour at a time. Tick off finished areas on a photocopy so you never lose your place."],
    ["Finish and celebrate", "Wash, press and display your piece, then tick it off in My Stitching Journal at the back of the book. One down, more to go!"],
  ]);
  if (hasLinks) block("Digital downloads", [para("Designs with a QR code also come as PDF files. Turn to Digital Downloads at the end of the book and scan a code with your phone camera to open that design's download page.", 9.8)]);
  {
    // The book's most used threads as floss bobbins along the foot of the page (or the seller's own picture).
    const room = m.bottom - y;
    if (room >= 26) {
      const bh = Math.min(30, room), by = m.bottom - bh;
      if (pics["floss-border"]) pic("floss-border")(m.left, by, m.width, bh);
      else {
        const show = bookThreads.slice(0, Math.max(1, Math.floor(m.width / 15))), bw = Math.min(13, (m.width - 2 * (show.length - 1)) / show.length), total = show.length * bw + 2 * (show.length - 1);
        show.forEach(({ t }, k) => {
          const x = m.left + (m.width - total) / 2 + k * (bw + 2), cy = by + bh - bw * 1.25, rgb = hexRgb(t.hex);
          doc.setFillColor(252, 249, 240); doc.setDrawColor(...EDGE); doc.setLineWidth(HAIR); doc.rect(x, cy, bw, bw * 1.25, "FD");
          doc.setFillColor(...rgb); doc.rect(x + bw * .12, cy + bw * .42, bw * .76, bw * .62, "F");
          write(doc, t.code, x + bw / 2, cy + bw * .3, 6.5, { bold: true, align: "center", rgb: SOFT });
        });
      }
    }
  }

  // 5. Tools & Materials: grouped tool cards (two columns on wide trims, icon beside the text).
  type Tool = [string, string, (x: number, y: number, w: number, h: number) => void];
  // The bar moves to the next page with its content (`need` mm) so it never sits alone.
  function group(label: string, need = 45) { if (y + BAR_H + GAP + need > m.bottom) newPage(); bar(doc, label, m.left, y, m.width); y += BAR_H + GAP; }
  function toolCards(tools: Tool[]) {
    // Seller pictures read better larger than the drawn icons.
    const big = Object.keys(pics).length > 0, cols = m.width >= 150 ? 2 : 1, cw = (m.width - GAP * (cols - 1)) / cols, iw = big ? 30 : 22, ih = big ? 24 : 18, size = 8.6;
    for (let k = 0; k < tools.length; k += cols) {
      const row = tools.slice(k, k + cols).map(([heading, text, draw]) => ({ heading, draw, lines: wrap(text, size, cw - PAD * 2 - iw - 4) }));
      const h = PAD * 2 + 7 + Math.max(...row.map(r => Math.max(ih, r.lines.length * lh(size))));
      if (y + h > m.bottom) newPage();
      row.forEach((r, c) => {
        const x = m.left + c * (cw + GAP);
        card(doc, x, y, cw, h); caps(doc, r.heading, x + PAD, y + PAD + 3, 8);
        r.draw(x + PAD, y + PAD + 7, iw, ih);
        r.lines.forEach((l, j) => write(doc, l, x + PAD + iw + 4, y + PAD + 7 + j * lh(size) + size * .3528, size, { rgb: SOFT }));
      });
      y += h + GAP;
    }
  }
  titled("Tools & Materials");
  block("", [para("To begin any cross-stitch project you need only a few tools and materials. Here's what each one does and what to look for.")]);
  group("Thread and hoops");
  toolCards([
    ["Embroidery floss", "This book uses DMC six-stranded cotton floss, sold in 8 m skeins and numbered by colour. Each design lists the DMC numbers you need and how many skeins. Other brands work too, but their shades differ slightly.", pic("floss", ART(floss))],
    ["Hoops and frames", "A hoop or frame keeps the fabric taut while you stitch. They come in many sizes, some on a stand. If you're a beginner, a hoop of about 5 inches is easiest to hold.", pic("hoop", ART(hoop))],
  ]);
  group("Fabrics");
  toolCards([
    ["Aida", "The most common cross-stitch fabric, woven with clear holes at each square's corners. Its count is the squares per inch: 14 count has 14. Start with 11, 14 or 16 count; higher counts are smaller and harder to see.", pic("aida", ART(aida))],
    ["Evenweave", "Finer and softer than Aida, with much smaller holes. You stitch over two threads, so it's best for experienced stitchers, but it's lovely for fractional stitches.", pic("evenweave", ART(evenweave))],
    ["Soluble canvas", "Stitch through it on top of another fabric, such as a T-shirt or cushion cover, then wash it away in warm water to leave just your stitching.", pic("soluble", ART(soluble))],
    ["Plastic canvas", "A stiff plastic grid that's great for gift tags, bookmarks and keyrings. It suits full stitches only, and its large holes make it easy for children.", pic("plastic-canvas", ART(plasticCanvas))],
  ]);
  group("Needles", 62);
  block("", [
    illus("Embroidery or tapestry needles are like sewing needles but with a blunt end and a larger eye, so they slide between the woven threads without splitting them. The size depends on your fabric:", 24, 16, pic("needles", ART(needles))),
    tablePiece([.5, .5], ["Aida count", "Needle size"], AIDA.map(([ct, , , needle]) => [`${ct} count`, `Size ${needle}`]), { rowH: 5.2, size: 7.4, highlight: 1 }),
  ]);
  group("Handy extras");
  toolCards([
    ["Embroidery scissors", "Small, very sharp scissors snip threads close to the fabric cleanly, without shredding them. Ordinary scissors will do if you don't have a pair.", pic("scissors", ART(scissors))],
    ["Needle minders", "Magnets that sit on your fabric and hold your needle so it never gets lost. They come in many cute designs, but aren't essential.", pic("needle-minder", ART(needleMinder))],
    ["Fabric pens", "A washable pen to mark the centre or grid lines on your fabric. The marks rinse out when you wash the finished piece.", pic("fabric-pen", ART(fabricPen))],
    ["Floss bobbins", "Small cards to wind each colour on, labelled with its DMC number, so threads stay tidy and never tangle.", pic("bobbin", ART(bobbin))],
    ["Floss organisers", "Boxes with compartments to keep your bobbins sorted, so you can find each colour in seconds.", pic("organiser", ART(organiser))],
    ["Floss conditioners", "Beeswax or silicone that coats the thread lightly so it glides through the fabric without snagging, fraying or knotting.", pic("conditioner", ART(conditioner))],
  ]);

  // 6. Preparing to Stitch
  titled("Preparing to Stitch");
  {
    const cw = Math.min(p0.width, 20), ch = Math.min(p0.height, 16), sx = Math.floor((p0.width - cw) / 2), sy = Math.floor((p0.height - ch) / 2);
    const crop: Pattern = { ...p0, width: cw, height: ch, cells: Array.from({ length: cw * ch }, (_, k) => p0.cells[(sy + Math.floor(k / cw)) * p0.width + sx + (k % cw)]) };
    const legendCols = usedThreads(crop).slice(0, 8), chartW = inner() * .58, chartH = Math.min(62, chartW * ch / cw + CHART_PAD * 2), top = 8, kx = chartW + 6;
    block("Reading a cross-stitch chart", [
      { h: top + chartH + 2, draw: (x, t) => {
        const g = chart(doc, crop, x, t + top, chartW, chartH);
        // Callouts: the centre arrow and the stitch numbers.
        const ax = g.ox + g.cw / 2, nx = g.ox + Math.min(9.5, cw - .5) * g.cell;
        write(doc, "Design middle", ax - 4, t + 2.5, 7.5, { bold: true, align: "right" });
        doc.setDrawColor(...accent); doc.setLineWidth(.35); doc.line(ax - 3.5, t + 2, ax - .5, t + top + 1);
        write(doc, "Stitch numbers", nx + 4, t + 2.5, 7.5, { bold: true });
        doc.line(nx + 3.5, t + 2, nx + .5, t + top + 6.5);
        caps(doc, "Legend", x + kx, t + top + 4, 7.5);
        legendCols.forEach((c, k) => {
          const lx = x + kx + (k % 2) * 22, ly = t + top + 8 + Math.floor(k / 2) * 6.5, rgb = chartRgb(crop.palette[c]);
          doc.setFillColor(...rgb); doc.setDrawColor(150, 150, 150); doc.setLineWidth(HAIR); doc.rect(lx, ly, 4.6, 4.6, "FD");
          drawPdfSymbol(doc, c, lx + 2.3, ly + 2.3, 4.6, luma(rgb) < 140, "Inter");
          write(doc, crop.palette[c].code, lx + 6.2, ly + 3.4, 7.5);
        });
      } },
      para("The chart tells you everything you need: where to stitch, which stitch to use and in what colour. Each square is one cross stitch on the Aida. Its symbol and colour match the legend, which gives the DMC number. The numbers count stitches, bold lines mark every 10 squares, and the arrows show the centre of the design, where you start.", 9.8),
    ]);
  }
  {
    const maxW = Math.max(...patterns.map(p => p.width)), maxH = Math.max(...patterns.map(p => p.height));
    const sz = (st: number, ct: number, edge: number) => fabricSize(st, ct).inches + edge * 2;
    block("Fabric size for the designs in this book", [
      para(`Divide a design's stitch count by your fabric count to get its size in inches. The largest design in this book is ${maxW} × ${maxH} stitches, so on 14 count it is ${maxW} ÷ 14 = ${fabricSize(maxW, 14).inches.toFixed(1)} in wide. Add 2 in (5 cm) on every side for hooping and framing. Every design's own sizes are on its specifications page.`, 9.8),
      tablePiece([.2, .2, .2, .2, .2], ["Aida", "Largest (in)", "Largest (cm)", "With edge (in)", "With edge (cm)"], AIDA.map(([ct]) => [`${ct} count`, `${sz(maxW, ct, 0).toFixed(1)} × ${sz(maxH, ct, 0).toFixed(1)}`, `${(sz(maxW, ct, 0) * 2.54).toFixed(1)} × ${(sz(maxH, ct, 0) * 2.54).toFixed(1)}`, `${sz(maxW, ct, 2).toFixed(1)} × ${sz(maxH, ct, 2).toFixed(1)}`, `${(sz(maxW, ct, 2) * 2.54).toFixed(1)} × ${(sz(maxH, ct, 2) * 2.54).toFixed(1)}`]), { rowH: 5.2, size: 7.4, highlight: 1 }),
    ]);
  }
  block("Preparing the fabric", [
    art(pics["prep-edges"] ? 40 : 22, pic("prep-edges", ART(edges)), pics["prep-edges"] ? 60 : 110),
    para("Cut the Aida to size. Stop the edges fraying with a row of stitches along them, or fold masking tape over them.", 9.8),
    illus("To find the centre, fold the fabric in half and then in half again the other way. Open it out and mark where the creases cross with a fabric pen or a small stitch you can remove later.", pics["prep-centre"] ? 34 : 26, pics["prep-centre"] ? 32 : 24, pic("prep-centre", ART(foldCentre))),
    art(pics["prep-hoop"] ? 38 : 24, pic("prep-hoop", ART(hoopAndFrame)), 90),
    para("Start stitching from the centre of your design so you never run out of fabric. Place the fabric in a hoop or frame and pull it taut, but not so tight that it distorts the weave.", 9.8),
  ]);
  block("Cutting the floss", [art(pics["floss-cut"] ? 38 : 20, pic("floss-cut", ART(skeinCut)), 100), para("Find the loose end at the band with the DMC number. Pinch the band and slowly pull out a length no longer than 50 cm (20 in): longer threads tangle as you stitch. Then cut.", 9.8)]);
  block("Separating the strands", [art(pics["floss-separate"] ? 38 : 24, pic("floss-separate", ART(separate)), 100), para("Each length splits into six strands. Pull them out one at a time, holding the rest, so they don't knot. Then thread the needle with the number you need, keeping the ends even.", 9.8)]);
  block("Number of strands", [
    pics.strands ? illus("The more strands you use, the thicker your stitches: here 1, 2 and 3 strands on 14 count. Backstitch usually uses half as many as cross stitch, unless the pattern says otherwise.", 40, 20, pic("strands")) : para("The more strands you use, the thicker your stitches. Backstitch usually uses half as many as cross stitch, unless the pattern says otherwise.", 9.8),
    tablePiece([.34, .33, .33], ["Aida count", "Cross stitch", "Backstitch"], AIDA.map(([ct, , st]) => [`${ct} count`, `${st} strand${st === "1" ? "" : "s"}`, ct <= 11 ? "2 strands" : "1 strand"]), { rowH: 5.2, size: 7.4, highlight: 1 }),
  ]);
  block("Starting your cross stitching", [illus("Bring the needle up from the back where you want to begin, leaving a tail of about an inch behind. Hold it so your first few stitches cover it, then trim any excess. No knot needed.", pics["start-tail"] ? 34 : 42, pics["start-tail"] ? 30 : 13, pic("start-tail", ART(tail)))]);
  block("Ending and finishing", [pics["end-thread"] ? illus("When a colour is done or you run out, weave the needle under a few stitches on the back and trim close. When the project is finished, hand wash it with a little mild detergent, lay it flat to dry, press out the creases face down on a towel, and proudly display your work.", 34, 30, pic("end-thread")) : para("When a colour is done or you run out, weave the needle under a few stitches on the back and trim close. When the project is finished, hand wash it with a little mild detergent, lay it flat to dry, press out the creases face down on a towel, and proudly display your work.", 9.8)]);

  // 7. How to Cross Stitch
  titled("How to Cross Stitch");
  // The seller's picture beside the text when supplied, else the small symbol box (or a plain paragraph).
  const lead = (key: BookArtKey, text: string, symbol?: "full" | "back") => pics[key] ? illus(text, 26, 23, pic(key))
    : symbol ? illus(text, 12, 12, (x, yy) => symbolBox(doc, x, yy, 12, symbol)) : para(text, 9.8);
  // Step pictures in a row, each captioned like the vector diagrams they replace (null when any picture is missing).
  const picRow = (keys: BookArtKey[], caps: string[], h: number, maxW: number) => keys.every(k => pics[k]) ? art(h, (x, yy, w) => {
    const gap = 4, pw = (w - gap * (keys.length - 1)) / keys.length;
    keys.forEach((k, i) => { pic(k)(x + i * (pw + gap), yy, pw, h - 5); write(doc, caps[i], x + i * (pw + gap) + pw / 2, yy + h - 1, 7, { bold: true, align: "center", rgb: INK }); });
  }, maxW) : null;
  // The numbered cross-stitch steps with the matching picture to the left of each panel (crossSteps' own layout, shifted right).
  const crossRow = ["step-half", "step-cross", "step-one"].every(k => pics[k as BookArtKey]) ? art(26, (x, yy, w, h) => {
    const sh = w * .12, pw = (w - sh - 8) / 3, cell = Math.min(pw / 2.4, (h - 7) / 2.4);
    crossSteps(doc, x + sh, yy, w - sh, h);
    (["step-half", "step-cross", "step-one"] as const).forEach((k, i) => { const fx = x + sh + i * (pw + 4) + (pw - cell * 2) / 2; pic(k)(fx - 22, yy, 19, cell * 2 + 2); });
  }, 150) : art(26, ART(crossSteps), 140);
  block("Full cross stitch", [
    lead("stitch-full", "The basic stitch: two diagonal stitches that cross in the middle of a square to form an X. Work them one at a time or a whole row at once, and keep the top stitches all slanting the same way for a neater finish.", "full"),
    crossRow,
    picRow(["row-half", "row-back"], ["Half stitches along the row", "Then back, crossing each"], 22, 150) ?? art(19, ART(rowSteps), 140),
  ]);
  block("Backstitch", [
    lead("stitch-back", "A straight line of stitches worked on top of the cross stitches once they're done. It can go in any direction, so it's used for outlines, fine details and lettering.", "back"),
    picRow(["back-1", "back-2", "back-3"], ["Up at 1, down at 2", "Up at 3, back down at 2", "Turn in any direction"], 24, 150) ?? art(20, ART(backSteps), 140),
  ]);
  {
    const t = "A backstitch can start and end at nine points on a square: the four corner holes, the centre, or the middle of an edge. For the centre or an edge, make a new hole by gently pushing the needle through the fabric.";
    block("Backstitch start and end points", pics["stitch-points"] ? [illus(t, 50, 23, (x, yy, _w, h) => { pic("stitch-points")(x, yy, 26, h); nineHoles(doc, x + 30, yy + 1.5, 20, 20); })] : [illus(t, 20, 20, ART(nineHoles))]);
  }
  block("Backstitch on a chart", [
    lead("stitch-chart", "Backstitch is shown as a coloured line. To keep the chart readable, the line's colour may not be the thread colour: the legend tells you which floss to use for each line."),
    art(28, (x, yy, w, h) => backOnChart(doc, x, yy, w, h, pics["back-stitched"] ? pic("back-stitched") : undefined), 110),
  ]);
  {
    const cols = m.width >= 150 ? 6 : 3, rows = Math.ceil(6 / cols);
    block("Fractional stitches", [
      lead("stitch-fractional", "Used when only part of a square is stitched. You may need to push the needle through the centre of the square to make a new hole. The designs in this book use full and half stitches; you'll meet the others in many patterns."),
      art(rows * 21, (x, yy, w, h) => fractionals(doc, x, yy, w, h, cols, (["look-quarter", "look-half-lr", "look-half-rl", "look-three-quarter", "look-two-quarters", "look-two-three-quarters"] as const).map(k => pics[k] ? pic(k) : undefined))),
    ]);
  }
  block("Embellishments", [
    // Knots and beads pictures side by side beside the text (one row keeps the How-to section to two pages).
    pics["emb-beads"] ? illus("Extra decorative touches some patterns add on top of the stitching: French knots for eyes and flower centres, beads and buttons for a little sparkle. These are the most common, with the symbols charts use for them.", 52, 23, (x, yy, _w, h) => { pic("emb-knots")(x, yy, 25, h); pic("emb-beads")(x + 27, yy, 25, h); }) : lead("emb-knots", "Extra decorative touches some patterns add on top of the stitching: French knots for eyes and flower centres, beads and buttons for a little sparkle. These are the most common, with the symbols charts use for them."),
    art(24, (x, yy, w, h) => embellishments(doc, x, yy, w, h, (["look-knot", "look-bead", "look-button", "look-bugle"] as const).map(k => pics[k] ? pic(k) : undefined)), 150),
  ]);

  // Stitching Habits: six numbered cards (the seller's small pictures optional), then a care note.
  titled("Stitching Habits");
  block("", [para("Six small habits that turn neat stitching into beautiful stitching.", 9.8)]);
  {
    const habits: [string, string][] = [
      ["Even tension", "Pull each stitch until the thread lies flat on the fabric, then stop. The holes should stay the same size: if the fabric puckers or the holes stretch, ease off."],
      ["One direction", "Make every top stitch slant the same way across the whole piece. This one habit does more than any other to give your work a smooth, even finish."],
      ["Lay your strands", "As you make each top stitch, slide the needle between the two strands just before it enters the fabric. The strands lie side by side and cover the fabric better."],
      ["Tame the twist", "Thread twists a little with every stitch. Every so often, let the needle hang free from the fabric and the thread will unwind itself."],
      ["A tidy back", "Start and end under existing stitches, trim tails close and don't carry thread far across the back. A flat back means a flat front once framed."],
      ["Fix it early", "Count twice, stitch once. When you spot a mistake, unpick it straight away with the eye of the needle: a wrong stitch only gets harder to reach."],
    ];
    numberedCards(habits, k => `habit-${k + 1}` as BookArtKey);
    block("Before every session", [para("Wash and dry your hands, skip the hand cream and keep drinks at arm's length. Between sessions, take the fabric out of the hoop and store it flat or loosely rolled, away from direct sunlight.", 9.8)]);
  }

  // Thread Shopping List: every DMC colour in the book with total stitches, skeins and how many designs use it.
  titled("Thread Shopping List");
  block("", columns([
    ["Buy once, stitch everything", `These ${bookThreads.length} DMC colours cover every design in the book, most used first. Skeins assume 8 m skeins, 2 strands on 14-count Aida and a little spare for practice and the odd mistake.`],
    ["Dye lots", "Shades can differ very slightly between dye batches, so buy all the skeins of your most used colours in one trip. Tick off colours you already own before you shop."],
  ]));
  const chip = (t: Thread): Cell => (x, yy, _w, h) => { const sz = h * .7; doc.setFillColor(...chartRgb(t)); doc.setDrawColor(150, 150, 150); doc.setLineWidth(HAIR); doc.rect(x + 1.6, yy + (h - sz) / 2, sz, sz, "FD"); };
  longTable("Complete floss requirements", [.07, .13, .4, .14, .12, .14], ["", "DMC", "Name", "Stitches", "Skeins", "Designs"],
    bookThreads.map(({ t, stitches, designs }) => [chip(t), t.code, t.name.replace(/ \(half stitch\)$/, ""), stitches.toLocaleString("en-US"), String(Math.max(1, Math.ceil(stitches * 2 / 2875))), String(designs)]),
    { rowH: 5.4, size: 7.6, align: ["left", "left", "left", "right", "right", "right"] });

  // 8. Pattern Index: every design as a thumbnail card, reserved now and drawn once the pattern pages are known.
  const f1 = frame(1), tocCols = f1.width >= 150 ? 4 : 3, tocG = 3, tocW = (f1.width - tocG * (tocCols - 1)) / tocCols, tocImg = tocW * .78, tocH = tocImg + 11.5;
  const idxAvail = (t: number) => f1.bottom - f1.top - (t ? 0 : 20) - tocG;
  const idxSlots: number[] = [];
  for (let left = n, t = 0; left; t++) { const take = Math.min(left, Math.floor((idxAvail(t) + tocG) / (tocH + tocG)) * tocCols); idxSlots.push(take); left -= take; }
  const idxPage = page + 1;
  for (let t = 0; t < idxSlots.length; t++) next();
  sections.push(["Pattern Index", idxPage]);

  // Designs: two pages each. 1) Full chart with a compact symbol key. 2) Pattern specifications: details beside the
  // stitched preview, the colour & symbol legend with thread amounts, and finished sizes on every fabric.
  const rowH = 5.2;
  patterns.forEach((p, i) => {
    const used = usedThreads(p), counts = new Map<number, number>(), stitches = p.cells.filter(c => c >= 0).length;
    p.cells.forEach(c => { if (c >= 0) counts.set(c, (counts.get(c) ?? 0) + 1); });
    used.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
    const swatch = (c: number): Cell => (x, yy, _w, h) => { const t = p.palette[c], rgb = chartRgb(t), s = h * .78; doc.setFillColor(...rgb); doc.setDrawColor(150, 150, 150); doc.setLineWidth(HAIR); doc.rect(x + 1.2, yy + (h - s) / 2, s, s, "FD"); drawPdfSymbol(doc, c, x + 1.2 + s / 2, yy + h / 2, s, luma(rgb) < 140, "Inter"); };
    const name = (c: number) => `${p.palette[c].name.replace(/ \(half stitch\)$/, "")}${p.palette[c].half ? " (half)" : ""}`;
    const fin = (ct: number) => `${fabricSize(p.width, ct).inches.toFixed(1)} × ${fabricSize(p.height, ct).inches.toFixed(1)} in (${fabricSize(p.width, ct).cm.toFixed(1)} × ${fabricSize(p.height, ct).cm.toFixed(1)} cm)`;
    const header = () => caps(doc, `${num(i)}  ·  ${p.title}`, (m.left + m.right) / 2, m.top + 4, 7.5, { align: "center", rgb: SOFT });

    // 1. Full chart page, the key along the bottom.
    // The chart opens on a left page so it faces its specifications; a lined notes page fills a right page before it.
    if ((page + 1) % 2) notesPage();
    m = next(); patternPages.push(page);
    header();
    write(doc, fitLine(doc, `${p.width} × ${p.height} stitches  ·  ${used.length} DMC colours  ·  ${fin(14)} on 14 ct`, m.width, 7.5), (m.left + m.right) / 2, m.top + 9, 7.5, { align: "center", rgb: SOFT });
    const keyCols = Math.max(1, Math.floor((m.width - 6) / 24)), kg = 3, colW = (m.width - 6 - kg * (keyCols - 1)) / keyCols, perCol = Math.ceil(used.length / keyCols);
    const keyH = BAR_H + 3 + rowH * (perCol + 1) + 3, keyTop = m.bottom - keyH, chartTop = m.top + 13;
    card(doc, m.left, chartTop, m.width, keyTop - 3 - chartTop); bar(doc, "Full chart  ·  start at the arrows", m.left, chartTop, m.width);
    chart(doc, p, m.left + 2, chartTop + BAR_H + 1, m.width - 4, keyTop - 3 - chartTop - BAR_H - 3);
    card(doc, m.left, keyTop, m.width, keyH); bar(doc, "Symbol key", m.left, keyTop, m.width);
    for (let col = 0; col < keyCols; col++) {
      const rows = used.slice(col * perCol, (col + 1) * perCol).map(c => [swatch(c), p.palette[c].code] as Cell[]);
      if (rows.length) table(doc, m.left + 3 + col * (colW + kg), keyTop + BAR_H + 3, [6.5, colW - 6.5], ["", "DMC"], rows, { rowH, size: 7.2, head: "light" });
    }

    // 2. Pattern specifications.
    newPage(); header();
    write(doc, "Pattern Specifications", (m.left + m.right) / 2, m.top + 14, 22, { serif: true, align: "center" });
    y = m.top + 21;
    // Thread amounts as in the pattern PDF's shopping list: one 8 m skein (15% extra included) covers ~2,875 crosses
    // per strand on 14 ct; the book stitches with 2 strands.
    // shortcut: blends and half stitches count like full single-thread crosses, upgrade if the book gets blended threads.
    const metres = (c: number) => (counts.get(c) ?? 0) * 2 * 8 / 2875;
    // Narrow trims leave out yards (metres stay) so colour names keep their room.
    const yards = m.width >= 150, keep = <T,>(row: T[]) => yards ? row : row.filter((_, k) => k !== 6);
    const legend = used.map((c, r) => keep([String(r + 1), swatch(c), p.palette[c].code, name(c), (counts.get(c) ?? 0).toLocaleString("en-US"), metres(c).toFixed(2), (metres(c) * 1.0936).toFixed(2), String(Math.max(1, Math.ceil(metres(c) / 8)))] as Cell[]));
    // Number columns as wide as their headers, the name takes the rest.
    const head = keep(["#", "", "DMC", "Name", "Stitches", "Metres", "Yards", "Skeins"]), al = keep<"left" | "right">(["left", "left", "left", "left", "right", "right", "right", "right"]);
    const wid = head.map((h, k) => k === 1 ? 7 : k === 2 ? 13 : k === 3 ? 0 : capsWidth(doc, h, 7) + 5.5);
    wid[3] = inner() - wid.reduce((a, b) => a + b, 0);
    const fr = wid.map(w => w / inner());
    const chrome = PAD * 2 + 7 - 1.6, half = used.some(c => p.palette[c].half), blank = p.cells.some(c => c < 0);
    const cut = (ct: number) => [Math.ceil(fabricSize(p.width, ct).inches + 4), Math.ceil(fabricSize(p.height, ct).inches + 4)];
    const hoopIn = hoopInches(p);
    // Skill level from what the design asks of the stitcher: half stitches, many colours or a long stitch count.
    const skill = half || used.length > 15 || stitches > 3000 ? "Intermediate" : "Beginner";
    const specs: [string, string][] = [
      ["Stitches", `${p.width} wide × ${p.height} high`], ["Finished size", fin(14)],
      ["Fabric to cut", `${cut(14)[0]} × ${cut(14)[1]} in (${Math.round(cut(14)[0] * 2.54)} × ${Math.round(cut(14)[1] * 2.54)} cm)`],
      ["Fabric", "14-count white or ivory Aida"], ["Technique", half ? "Full and half cross stitch" : "Full cross stitches only"],
      ["Strands", "2 strands for every stitch"], ["Colours", `${used.length} DMC`], ["Total stitches", stitches.toLocaleString("en-US")],
      ["Skill level", skill], ["Hoop", hoopIn ? `${hoopIn} in or larger` : "Frame or Q-Snap (too large for a hoop)"],
    ];
    // Wide trims: pattern info beside the finished sizes; narrow trims stack them.
    const g = 3, side = m.width >= 150, infoRow = 5.8, infoH = BAR_H + 3 + specs.length * infoRow + 3;
    const lw = side ? Math.round((m.width - g) * .56) : m.width, rw = side ? m.width - g - lw : m.width;
    card(doc, m.left, y, lw, infoH); bar(doc, "Pattern info", m.left, y, lw);
    specs.forEach(([k, v], r) => {
      const ry = y + BAR_H + 3 + r * infoRow;
      write(doc, k, m.left + 4, ry + infoRow * .64, 7.5, { rgb: SOFT });
      write(doc, fitLine(doc, v, lw * .64 - 4, 7.5, true), m.left + lw * .36, ry + infoRow * .64, 7.5, { bold: true });
      if (r < specs.length - 1) { doc.setDrawColor(...RULE); doc.setLineWidth(HAIR); doc.line(m.left + 4, ry + infoRow, m.left + lw - 4, ry + infoRow); }
    });
    const sizeRows = AIDA.map(([ct]) => [`${ct} count`, `${fabricSize(p.width, ct).inches.toFixed(1)} × ${fabricSize(p.height, ct).inches.toFixed(1)}`, `${fabricSize(p.width, ct).cm.toFixed(1)} × ${fabricSize(p.height, ct).cm.toFixed(1)}`, `${cut(ct)[0]} × ${cut(ct)[1]}`]);
    const sizeNote = wrap("Fabric to cut adds 2 in (5 cm) on every side for hooping and framing. It is not the stitched size.", 7, rw - 8);
    const sizesH = BAR_H + 3 + rowH * (AIDA.length + 1) + 2 + sizeNote.length * lh(7) + 2;
    const sx = side ? m.left + lw + g : m.left, sy = side ? y : y + infoH + GAP;
    card(doc, sx, sy, rw, side ? infoH : sizesH); bar(doc, "Finished sizes", sx, sy, rw);
    table(doc, sx + 4, sy + BAR_H + 3, [.23, .24, .29, .24].map(f => f * (rw - 8)), ["Aida", "Inches", "cm", "Cut in"], sizeRows, { rowH, size: 7.2, highlight: 1 });
    sizeNote.forEach((l, k) => write(doc, l, sx + 4, sy + BAR_H + 3 + rowH * (AIDA.length + 1) + 4 + k * lh(7), 7, { rgb: SOFT }));
    y = (side ? y + Math.max(infoH, sizesH) : sy + sizesH) + GAP;

    // The legend fills the rest of the page and continues on the next one (header repeated). Its note covers strands and
    // anything unusual about the design.
    const notes = ["Use 2 strands of floss for every stitch.", half ? "Half stitches are marked (half) in the legend and drawn as a diagonal on the chart." : "", blank ? "Squares without a symbol are left unstitched: the fabric shows through as part of the design." : ""].filter(Boolean).join(" ");
    for (let rest = legend, k = 0; rest.length; k++) {
      let fit = Math.floor((m.bottom - y - chrome - 2 - lh(7) * 2) / rowH) - 1;
      if (fit < Math.min(5, rest.length)) { newPage(); header(); y += 8; fit = Math.floor((m.bottom - y - chrome - 2 - lh(7) * 2) / rowH) - 1; }
      const last = rest.length <= fit;
      block(k ? "Colour & symbol legend (continued)" : "Colour & symbol legend", [tablePiece(fr, head, rest.slice(0, fit), { rowH, size: 7.2, align: al }), ...(last ? [para(notes, 7, 0)] : [])]);
      rest = rest.slice(fit);
    }

    // Bottom row: the simulated stitched preview and two hand-held mockups, labelled so readers know what they show.
    // The row sits on the page's foot; a page without room for it moves it to the next page.
    const shots: [string, (box: { x: number; y: number; w: number; h: number }) => void][] = [[side ? "Simulated stitches" : "Simulated", box => image(p, box)]];
    (mockups[i] ?? []).slice(0, 2).forEach(url => shots.push([side ? "Example mockup" : "Mockup", box => { const r = contain(1, 1, box); doc.addImage(url, "JPEG", r.x, r.y, r.w, r.h, undefined, "FAST"); }]));
    const cols = 3, cw = (m.width - g * (cols - 1)) / cols, minRow = BAR_H + 6 + 32;
    if (m.bottom - y < minRow) { newPage(); header(); y += 8; }
    const imgH = Math.min(cw - 6, m.bottom - y - BAR_H - 6), rowTop = m.bottom - (BAR_H + 6 + imgH);
    const rowW = shots.length * cw + g * (shots.length - 1), rx0 = m.left + (m.width - rowW) / 2;
    shots.forEach(([label, draw], k) => {
      const x = rx0 + k * (cw + g);
      card(doc, x, rowTop, cw, BAR_H + 6 + imgH); bar(doc, label, x, rowTop, cw);
      draw({ x: x + 3, y: rowTop + BAR_H + 3, w: cw - 6, h: imgH });
    });
    y = m.bottom + GAP;
  });

  // After the patterns: finishing the piece, then quick fixes for common problems.
  titled("Finishing & Display");
  block("", columns([
    ["Washing", "Hand wash the finished piece in lukewarm water with a little mild soap to lift marks and hoop creases. If a colour runs, keep rinsing in cold water until the water stays clear. Don't wring it: roll it in a clean towel to take out most of the water.", "finish-wash"],
    ["Pressing", "While it is still slightly damp, lay the stitching face down on a thick, fluffy towel and press with a medium iron on the cotton setting. Lift and lower the iron rather than sliding it, so the stitches stay raised and the fabric doesn't stretch.", "finish-press"],
    ["In a hoop", "Centre the design in a small hoop and tighten the screw until the fabric is drum-tight. Trim the fabric to about 1 in (2.5 cm) outside the hoop, gather it at the back with a running stitch, and cover the back with a circle of felt.", "finish-hoop"],
    ["In a frame", "Lace or tape the fabric around acid-free mount board cut to the frame's opening, checking the design is straight and centred. Use spacers or a mount so glass doesn't flatten the stitches.", "finish-frame"],
    ["As an ornament", "Cut the stitching and a backing piece of felt about 1/4 in (6 mm) outside the design, join them with blanket stitch, and sew a ribbon loop to the top. A little stuffing before you close the last edge makes a soft, padded ornament.", "finish-ornament"],
  ]));
  titled("Troubleshooting");
  block("", columns([
    ["Tangled or knotted floss", "Work with lengths under 50 cm (20 in). Every few stitches, let the needle hang down so the thread untwists. A floss conditioner helps it glide.", "trouble-tangle"],
    ["Uneven stitches", "Keep every top stitch slanting the same way, keep the fabric taut in the hoop, and pull each stitch until it lies flat but doesn't pucker the fabric.", "trouble-uneven"],
    ["Counting mistakes", "Count twice and stitch once. Work in blocks of 10 that match the bold chart lines, and tick off finished areas on a photocopy. To fix a mistake, unpick with the needle or tweezers and use fresh thread: unpicked floss is frayed.", "trouble-count"],
    ["Fabric showing through", "Add a strand (3 instead of 2 on 14 count), stitch on a lower count fabric, or loosen your tension slightly so each cross sits fuller.", "trouble-gaps"],
    ["Running out of thread", "Buy another skein with the same DMC number: shades are consistent between skeins. Finish the old thread under a few stitches on the back and start the new one the same way.", "trouble-runout"],
  ]));

  // My Stitching Journal: a checklist of every design to tick off, then a closing note, so the book ends on finishing.
  titled("My Stitching Journal");
  block("", [para("Tick each design as you start and finish it, and note the date. Watching the list fill up is half the fun.", 9.8)]);
  const box: Cell = (x, yy, w, h) => { const s2 = h * .58; doc.setDrawColor(...SOFT); doc.setLineWidth(HAIR); doc.rect(x + (w - s2) / 2, yy + (h - s2) / 2, s2, s2); };
  const line: Cell = (x, yy, w, h) => { doc.setDrawColor(...RULE); doc.setLineWidth(HAIR); doc.line(x + 2, yy + h * .78, x + w - 2, yy + h * .78); };
  longTable("", [.08, .44, .1, .12, .12, .14], ["#", "Design", "Page", "Started", "Finished", "Date"], patterns.map((p, i) => [num(i), p.title, String(patternPages[i]), box, box, line]), { rowH: 7, size: 8, align: ["left", "left", "left", "center", "center", "left"] });
  block("Sign your work", [pics["sign-work"] ? illus("When you finish a piece, sign and date the back with a fabric pen or a few tiny stitches of your initials. Years from now you'll love knowing when, and for whom, you made it. Thank you for stitching with this book: may every finished piece bring you as much joy as the making. Happy stitching!", 40, 34, pic("sign-work")) : para("When you finish a piece, sign and date the back with a fabric pen or a few tiny stitches of your initials. Years from now you'll love knowing when, and for whom, you made it. Thank you for stitching with this book: may every finished piece bring you as much joy as the making. Happy stitching!", 9.8)]);

  // Digital downloads: a QR code card per linked design.
  if (hasLinks) {
    titled("Digital Downloads");
    block("", [para("Scan a code with your phone camera to open that design's download page with its PDF files.", 9.8)]);
    const cols = m.width >= 150 ? 4 : 3, g = 3, cw = (m.width - g * (cols - 1)) / cols, chh = cw + 12;
    let k = 0;
    links.forEach((link, i) => {
      if (!link) return;
      if (k === cols) { k = 0; y += chh + g; }
      if (y + chh > m.bottom) { newPage(); k = 0; }
      const x = m.left + k * (cw + g), qr = QRCode.create(link, { errorCorrectionLevel: "M" }), size = qr.modules.size, q = (cw - 10) / (size + 2);
      card(doc, x, y, cw, chh);
      doc.setFillColor(...INK);
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (qr.modules.data[r * size + c]) doc.rect(x + 5 + (c + 1) * q, y + 4 + (r + 1) * q, q + .02, q + .02, "F");
      caps(doc, num(i), x + cw / 2, y + cw + 1.5, 7, { align: "center", rgb: SOFT });
      write(doc, fitLine(doc, patterns[i].title, cw - 4, 7.5, true), x + cw / 2, y + cw + 6.2, 7.5, { bold: true, align: "center" });
      k++;
    });
    y += chh + GAP;
  }

  // Notes pages only when the book is under KDP's minimum page count.
  const notesFrom = page + 1;
  while (page < PAPERS[info.paper].min) {
    notesPage();
  }
  if (page >= notesFrom) sections.push(["Notes", notesFrom]);

  // Contents, now that every page number is known.
  tocLayout(endNames(false), tocPage, true);
  // Pattern Index: thumbnail cards (number, title, page).
  for (let t = 0, at = 0; t < idxSlots.length; t++) {
    doc.setPage(idxPage + t); m = frame(idxPage + t); y = m.top;
    if (!t) { write(doc, "Pattern Index", (m.left + m.right) / 2, m.top + 9, 30, { serif: true, align: "center" }); ornament((m.left + m.right) / 2, m.top + 14.5, 70); y += 20; }
    for (let k = 0; k < idxSlots[t]; k++, at++) {
      const x = m.left + (k % tocCols) * (tocW + tocG), cy = y + Math.floor(k / tocCols) * (tocH + tocG), p = patterns[at];
      card(doc, x, cy, tocW, tocH);
      image(p, { x: x + 3, y: cy + 3, w: tocW - 6, h: tocImg - 4 });
      const nw = capsWidth(doc, num(at), 7) + 1.6;
      caps(doc, num(at), x + 3, cy + tocImg + 3.4, 7, { rgb: accent });
      write(doc, fitLine(doc, p.title, tocW - 6 - nw, 7.5, true), x + 3 + nw, cy + tocImg + 3.4, 7.5, { bold: true });
      write(doc, `Page ${patternPages[at]}`, x + 3, cy + tocImg + 7.8, 7, { rgb: SOFT });
    }
  }
  doc.setPage(page);
  sections.sort((a, b) => a[1] - b[1]);
  return { doc, total: page, sections, patternPages };
}

// Full chart: colour squares with symbols, minor/major grid, half-stitch diagonals, stitch numbers every 10 on all four
// sides and centre arrows outside the numbers.
// Room around the chart for the edge numbers and centre arrows.
const CHART_PAD = 11;
function chart(doc: jsPDF, p: Pattern, x: number, y: number, w: number, h: number) {
  const pad = CHART_PAD, cell = Math.min((w - pad * 2) / p.width, (h - pad * 2) / p.height, 5.2);
  // Centred across, top-aligned under the key, so no gap opens between key and chart.
  const cw = p.width * cell, ch = p.height * cell, ox = x + (w - cw) / 2, oy = y + pad;
  const minor = HAIR, major = Math.max(.45, Math.min(.6, cell * .12));
  p.cells.forEach((c, i) => {
    if (c < 0) return;
    const t = p.palette[c], rgb = chartRgb(t), cx = ox + (i % p.width) * cell, cy = oy + Math.floor(i / p.width) * cell;
    doc.setFillColor(...rgb); doc.rect(cx, cy, cell, cell, "F");
    drawPdfSymbol(doc, c, cx + cell / 2, cy + cell / 2, cell, luma(rgb) < 140, "Inter");
    if (t.half) { doc.setDrawColor(90); doc.setLineWidth(minor); doc.line(cx, cy + cell, cx + cell, cy); }
  });
  const size = MIN_TEXT_PT;
  for (let gx = 0; gx <= p.width; gx++) {
    const heavy = gx % 10 === 0 || gx === p.width;
    doc.setDrawColor(heavy ? 70 : 200); doc.setLineWidth(heavy ? major : minor); doc.line(ox + gx * cell, oy, ox + gx * cell, oy + ch);
    if (gx < p.width && (gx === 0 || (gx + 1) % 10 === 0)) {
      write(doc, String(gx + 1), ox + (gx + .5) * cell, oy - 1.6, size, { align: "center", rgb: SOFT });
      write(doc, String(gx + 1), ox + (gx + .5) * cell, oy + ch + 1.6 + size * .3528, size, { align: "center", rgb: SOFT });
    }
  }
  for (let gy = 0; gy <= p.height; gy++) {
    const heavy = gy % 10 === 0 || gy === p.height;
    doc.setDrawColor(heavy ? 70 : 200); doc.setLineWidth(heavy ? major : minor); doc.line(ox, oy + gy * cell, ox + cw, oy + gy * cell);
    if (gy < p.height && (gy === 0 || (gy + 1) % 10 === 0)) {
      const ty = oy + (gy + .5) * cell + size * .3528 * .35;
      write(doc, String(gy + 1), ox - 1.6, ty, size, { align: "right", rgb: SOFT });
      write(doc, String(gy + 1), ox + cw + 1.6, ty, size, { align: "left", rgb: SOFT });
    }
  }
  const cx = ox + cw / 2, cy = oy + ch / 2, a = 1.5, off = 8;
  doc.setFillColor(...INK);
  doc.triangle(cx, oy - off + a * 1.3, cx - a, oy - off, cx + a, oy - off, "F");
  doc.triangle(cx, oy + ch + off - a * 1.3, cx - a, oy + ch + off, cx + a, oy + ch + off, "F");
  doc.triangle(ox - off + a * 1.3, cy, ox - off, cy - a, ox - off, cy + a, "F");
  doc.triangle(ox + cw + off - a * 1.3, cy, ox + cw + off, cy - a, ox + cw + off, cy + a, "F");
  return { ox, oy, cell, cw, ch };
}


// ---------- Cover ----------
// The shop's infographic cover look (as the cover templates in mockup.ts): a white wrap with a flat grey panel on the
// back and front, the title in Sora Pixel, a black label bar, a gold-highlighted second line, a flat white card of
// designs and a facts row. No shadows, rounded shapes or tilt, and the spine is white with no colour block, so KDP's
// spine and trim tolerances never show as a shifted edge. Upload mode uses the seller's own front and back images.
type Rect = { x: number; y: number; w: number; h: number };
async function drawPhoto(ctx: CanvasRenderingContext2D, src: string, box: Rect) {
  const img = new Image(); img.src = src; await img.decode();
  const k = Math.max(box.w / img.naturalWidth, box.h / img.naturalHeight);
  ctx.save(); ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip();
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, box.x + (box.w - img.naturalWidth * k) / 2, box.y + (box.h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
  ctx.restore();
}
// Effective print resolution of an uploaded panel image (KDP asks for 300 DPI).
export const panelDpi = (imageWidth: number, imageHeight: number, trim: Trim) => Math.round(Math.min(imageWidth / (TRIMS[trim][0] + BLEED), imageHeight / (TRIMS[trim][1] + BLEED * 2)));
// Panels sit 0.375" inside the trim and the spine folds (KDP: borders at least 0.25" inside the trim).
const COVER_INSET = .375;

// `pages` is the interior's page count (createInteriorPdf().total): it sets the spine width.
export async function createCoverPdf(patterns: Pattern[], info: BookInfo, art: CoverArt, pages: number, { guides = false, dpi = DPI }: { guides?: boolean; dpi?: number } = {}): Promise<jsPDF> {
  const printed = printedPages(pages), size = coverSize(info.trim, printed, info.paper);
  const { trimWidth: tw, trimHeight: th, spine } = size, mm = (v: number) => v * MM;
  const doc = newDoc([mm(size.width), mm(size.height)]);
  doc.setProperties({ title: `${plain(bookTitle(info.title))} cover`, author: plain(info.author), creator: "SoraStitch" });
  const spineLeft = BLEED + tw, spineRight = spineLeft + spine, accent = hexRgb(art.accent);

  if (art.mode === "upload") {
    // One 300 DPI image for the whole wrap (lower for live previews), the spine in the accent colour.
    const W = Math.ceil(size.width * dpi), H = Math.ceil(size.height * dpi), canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d")!, px = (v: number) => v * dpi;
    ctx.fillStyle = art.accent; ctx.fillRect(0, 0, W, H);
    if (art.back) await drawPhoto(ctx, art.back, { x: 0, y: 0, w: px(spineLeft), h: H }); // a designed cover may have no back: accent colour
    await drawPhoto(ctx, art.front, { x: px(spineRight), y: 0, w: W - px(spineRight), h: H });
    ctx.fillStyle = art.accent; ctx.fillRect(px(spineLeft), 0, px(spine), H);
    doc.addImage(canvas.toDataURL("image/jpeg", .93), "JPEG", 0, 0, mm(size.width), mm(size.height));
    canvas.width = canvas.height = 1;
  } else infographicCover(doc, patterns, info, art, size, spineLeft, spineRight);

  if (spineHasText(printed, info.paper)) {
    // Kept 0.25" inside the top and bottom trim.
    const sx = mm(spineLeft + spine / 2), fs = spineFont(printed, info.paper), text = fitLine(doc, `${bookTitle(info.title)}${info.author ? "   ·   " + info.author : ""}`, mm(th - .5), fs, true);
    const tl = doc.getTextWidth(text), rgb: RGB = art.mode === "auto" ? INK : luma(accent) < 128 ? [245, 245, 245] : [25, 25, 25];
    // Reads top to bottom (rotated clockwise); glyphs extend right of the baseline, so shift left by half the cap height.
    write(doc, text, sx - fs * .3528 * .35, mm(size.height) / 2 - tl / 2, fs, { bold: true, angle: -90, rgb });
  }

  if (guides) {
    // Like KDP's template: pink = bleed/out of live area, black = trim, blue dashes = spine folds, yellow = barcode.
    const pink = (x: number, y: number, w: number, h: number) => { if (w > 0 && h > 0) doc.rect(mm(x), mm(y), mm(w), mm(h), "F"); };
    doc.saveGraphicsState(); doc.setGState(new (doc as unknown as { GState: new (o: { opacity: number }) => unknown }).GState({ opacity: .55 }) as Parameters<typeof doc.setGState>[0]);
    doc.setFillColor(255, 160, 160);
    const edge = BLEED + SAFE;
    pink(0, 0, size.width, edge); pink(0, size.height - edge, size.width, edge);
    pink(0, edge, edge, th - SAFE * 2); pink(size.width - edge, edge, edge, th - SAFE * 2);
    pink(spineLeft - SAFE, edge, SAFE + SPINE_SAFE, th - SAFE * 2); pink(spineRight - SPINE_SAFE, edge, SAFE + SPINE_SAFE, th - SAFE * 2);
    doc.restoreGraphicsState();
    doc.setLineWidth(.3); doc.setDrawColor(0, 0, 0); doc.rect(mm(BLEED), mm(BLEED), mm(tw * 2 + spine), mm(th));
    doc.setDrawColor(40, 60, 230); doc.setLineDashPattern([2, 2], 0);
    doc.line(mm(spineLeft), 0, mm(spineLeft), mm(size.height)); doc.line(mm(spineRight), 0, mm(spineRight), mm(size.height));
    doc.setLineDashPattern([], 0); doc.setFillColor(255, 235, 0);
    doc.rect(mm(spineLeft - BARCODE.inset - BARCODE.width), mm(BLEED + th - BARCODE.inset - BARCODE.height), mm(BARCODE.width), mm(BARCODE.height), "F");
  }
  return doc;
}

function infographicCover(doc: jsPDF, patterns: Pattern[], info: BookInfo, art: CoverArt, size: ReturnType<typeof coverSize>, spineLeft: number, spineRight: number) {
  const mm = (v: number) => v * MM, th = size.trimHeight, n = patterns.length;
  doc.setFillColor(255, 255, 255); doc.rect(0, 0, mm(size.width), mm(size.height), "F");
  const top = mm(BLEED + COVER_INSET), bottom = mm(BLEED + th - COVER_INSET);
  const back = { x1: mm(BLEED + COVER_INSET), x2: mm(spineLeft - COVER_INSET) }, front = { x1: mm(spineRight + COVER_INSET), x2: mm(size.width - BLEED - COVER_INSET) };
  for (const p of [back, front]) { doc.setFillColor(242, 242, 241); doc.rect(p.x1, top, p.x2 - p.x1, bottom - top, "F"); }
  // Sizes follow the panel width, so every trim keeps the same proportions.
  const pw = front.x2 - front.x1, k = Math.min(1.5, Math.max(.9, pw / 133)), side = 8 * k, inner = pw - side * 2, cx = (front.x1 + front.x2) / 2;
  const { first, second } = titleLines(info.title), lineH = (fs: number) => fs * .3528 * 1.1;
  // "Shuffle" rotates which designs appear on the cover.
  const start = ((art.seed - 1) % n + n) % n, pick = (i: number) => patterns[(start + i) % n];
  const grid = (designs: Pattern[], x: number, y: number, w: number, h: number, cols: number, rows: number) => {
    const cell = Math.min((w - 4 * k) / cols, (h - 4 * k) / rows), gw = cell * cols, gh = cell * rows, ch = gh + 4 * k;
    card(doc, x, y + (h - ch) / 2, w, ch);
    designs.forEach((p, i) => {
      const r = contain(p.width, p.height, { x: x + (w - gw) / 2 + (i % cols) * cell + 2 * k, y: y + (h - gh) / 2 + Math.floor(i / cols) * cell + 2 * k, w: cell - 4 * k, h: cell - 4 * k });
      doc.addImage(previewJpeg(p), "JPEG", r.x, r.y, r.w, r.h, undefined, "FAST");
    });
  };

  // Front: wordmark-style author, heading, black bar, highlighted second line, subtitle, design card, facts.
  let y = top + 13 * k;
  if (info.author) caps(doc, info.author, cx, y, 9 * k, { align: "center", serif: true });
  y += 9 * k;
  const head = first || second;
  let fs = 52 * k;
  doc.setFont("Pixel", "normal"); doc.setFontSize(fs);
  while (doc.getTextWidth(plain(head)) > inner && fs > 30 * k) { fs -= 2; doc.setFontSize(fs); }
  y += fs * .3528 * .78;
  y += write(doc, head, cx, y, fs, { serif: true, align: "center", maxWidth: inner }) - lineH(fs) + 6 * k;
  const label = art.badge.trim() ? `${art.badge.trim()}  ·  ${n} patterns` : `${n} cross stitch patterns`, ls = 8.5 * k, barH = 9 * k, lw = capsWidth(doc, label, ls) + 12 * k;
  doc.setFillColor(...BAR); doc.rect(cx - lw / 2, y, lw, barH, "F");
  caps(doc, label, cx, y + barH / 2 + ls * .3528 * .36, ls, { align: "center", rgb: [255, 255, 255] });
  y += barH;
  if (first && second) {
    let hs = 30 * k;
    doc.setFont("Pixel", "normal"); doc.setFontSize(hs);
    while (doc.getTextWidth(plain(second)) > inner && hs > 16 * k) { hs -= 1; doc.setFontSize(hs); }
    const w = doc.getTextWidth(plain(second)), hm = hs * .3528;
    y += 6 * k + hm * .75;
    doc.setFillColor(...GOLD); doc.rect(cx - w / 2 - 2 * k, y - hm * .27, w + 4 * k, hm * .34, "F");
    write(doc, second, cx, y, hs, { serif: true, align: "center" });
  }
  y += 4 * k;
  if (info.subtitle) { y += 5 * k; y += write(doc, info.subtitle, cx, y, 10 * k, { align: "center", rgb: SOFT, maxWidth: inner }); }
  const shown = n >= 9 ? 9 : n >= 6 ? 6 : n >= 4 ? 4 : n, cols = shown === 4 ? 2 : Math.min(3, shown), rows = Math.ceil(shown / cols);
  const cardTop = y + 3 * k, cardBottom = bottom - 15 * k;
  grid(Array.from({ length: shown }, (_, i) => pick(i)), front.x1 + side, cardTop, inner, cardBottom - cardTop, cols, rows);
  factsRow(doc, [`${n} patterns`, "DMC threads", "Full charts"], cx, bottom - 7 * k, 7.5 * k);

  // Back: what's inside, a strip of more designs, the author; the barcode corner stays empty.
  const bcx = (back.x1 + back.x2) / 2, bw = back.x2 - back.x1 - side * 2, barcodeTop = mm(BLEED + th - BARCODE.inset - BARCODE.height) - 4;
  y = top + 17 * k;
  write(doc, "Inside This Book", bcx, y, 26 * k, { serif: true, align: "center" });
  y += 8 * k;
  const items = [`${n} cross stitch patterns`, "A full-page chart for every design, with symbols and colours", "A DMC thread key and stitched preview of each piece", "Finished sizes on every fabric count", "An illustrated how-to-stitch guide for beginners"];
  const bs = 9.5 * k, blh = bs * .3528 * 1.38;
  doc.setFont("Inter", "normal"); doc.setFontSize(bs);
  const wrapped = items.map(t => doc.splitTextToSize(plain(t), bw - 14 * k) as string[]), listH = wrapped.reduce((a, l) => a + l.length * blh + 1.5 * k, 0) + 9 * k;
  card(doc, back.x1 + side, y, bw, listH);
  let ly = y + 5 * k;
  wrapped.forEach(lines => {
    write(doc, "•", back.x1 + side + 5 * k, ly + bs * .3528, bs, { bold: true });
    lines.forEach(l => { write(doc, l, back.x1 + side + 10 * k, ly + bs * .3528, bs, { rgb: SOFT }); ly += blh; });
    ly += 1.5 * k;
  });
  y += listH + 5 * k;
  const stripH = Math.min(bw / 4, barcodeTop - y - 14 * k);
  if (stripH > 16 && n > shown) grid(Array.from({ length: Math.min(4, n - shown) }, (_, i) => pick(shown + i)), back.x1 + side, y, bw, stripH, Math.min(4, n - shown), 1);
  const sign = info.author || bookTitle(info.title), barcodeLeft = mm(spineLeft - BARCODE.inset - BARCODE.width) - 4;
  caps(doc, fitLine(doc, sign, barcodeLeft - back.x1 - side - 12, 9 * k), back.x1 + side, bottom - 7 * k, 9 * k, { serif: true });
}
