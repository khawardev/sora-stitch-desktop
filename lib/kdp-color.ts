import type { jsPDF } from "jspdf";
import QRCode from "qrcode";
import { BLEED, PAPERS, bookTitle, coverSize, insideMargin, maxPages, MIN_TEXT_PT, newDoc, plain, printedPages, spineHasText, TRIMS, write, type BookInfo, type Paper, type RGB, type Trim } from "./kdp";
import { COLORS, colorStats, eachCell, gridJpeg, gridSpan, HALF, OUTLINES, SHAPES, toColour, type ColorGrid, type Shape } from "./color-mosaic";
import { coverGuides } from "./kdp-mono";

// Colour mystery paperback for KDP: a B&W interior on black pages (so the whole file has bleed) and a colour cover.
// Each puzzle is a spread: its colour key on the left page, the picture on the right, so both are in view.
export type ColorPuzzle = { title: string; grid: ColorGrid };
export type ColorBookText = { reviewLink?: string; bonusLink?: string; blackDone?: boolean }; // blackDone: black cells print black, with no code
const MM = 25.4, PT = .3528, SOLUTIONS = 20;
const WHITE: RGB = [255, 255, 255], BLACK: RGB = [0, 0, 0], PALE: RGB = [200, 200, 200], NUM: RGB = [110, 110, 110];
// KDP: with bleed, everything that matters stays 0.375" inside the trim. A hair more absorbs rounding.
// Amazon's previewer draws its outer line .25" inside the trim, .13" clear of that; AIR leaves the same gap at the spine.
const OUT = .38, AIR = .13;
export const colorPageCount = (n: number) => 5 + n * 2 + Math.ceil(n / SOLUTIONS) + 1;
export const interiorPageSize = (trim: Trim) => [TRIMS[trim][0] + BLEED, TRIMS[trim][1] + BLEED * 2] as [number, number];
// Colour ink prints the real colours on the key pages, the solutions and the title page.
export const colourInk = (paper: Paper) => !paper.startsWith("bw");
// KDP's printing cost for a large trim sold in the US, in dollars (kdp.amazon.com, checked December 2026): fixed + per page.
export const printCost = (paper: Paper, printed: number) => 1 + printed * (paper === "premium-color" ? .08 : paper === "standard-color" ? .0402 : .017);
// 1 to 3, from how many pencils a picture needs.
const difficulty = (pencils: number) => pencils <= 5 ? 1 : pencils <= 8 ? 2 : 3;
// The live area of a page in inches. Bleed is on the outside edge only: right on odd pages, left on even ones.
export function liveBox(trim: Trim, printed: number, page: number) {
  const [tw, th] = TRIMS[trim], gutter = insideMargin(printed) + AIR, odd = page % 2 === 1;
  return { x: odd ? gutter : BLEED + OUT, y: BLEED + OUT, w: tw - gutter - OUT, h: th - OUT * 2 };
}
const pitchIn = (g: ColorGrid, w: number, h: number) => { const s = gridSpan(g); return Math.min(w / s.w, h / s.h); };
export const codeSize = (shape: Shape, pitchMm: number) => Math.min(12, pitchMm / PT * (shape === "diamond" ? .42 : .58));

function tile(doc: jsPDF, shape: Shape, cx: number, cy: number, pitch: number, style: "F" | "S" = "F") {
  if (shape === "dot") { doc.circle(cx, cy, pitch * HALF, style); return; }
  const { start, sides } = OUTLINES[shape], moves: number[][] = [];
  let [x, y] = start;
  // jsPDF wants every point relative to where the last segment ended.
  for (const { line, curve } of sides) {
    moves.push([(line[0] - x) * pitch, (line[1] - y) * pitch]);
    moves.push(curve.flatMap(p => [(p[0] - line[0]) * pitch, (p[1] - line[1]) * pitch])); [x, y] = curve[2];
  }
  doc.lines(moves, cx + start[0] * pitch, cy + start[1] * pitch, [1, 1], style, true);
}
const SHAPE_NAMES: Record<Shape, string> = { square: "Squares", dot: "Dots", diamond: "Diamonds", hexagon: "Hexagons" };
const code = (doc: jsPDF, s: string, cx: number, cy: number, size: number, rgb: RGB, bold = true) => write(doc, s, cx, cy + size * PT * .36, size, { align: "center", bold, rgb });
function fitted(doc: jsPDF, s: string, cx: number, y: number, max: number, width: number, rgb: RGB) {
  let size = max;
  doc.setFont("Pixel", "normal"); doc.setFontSize(size);
  while (size > 14 && doc.getTextWidth(plain(s)) > width) doc.setFontSize(--size);
  y += size * PT * .8;
  write(doc, s, cx, y, size, { serif: true, align: "center", rgb });
  return y + size * PT * .4;
}
const titleParts = (t: string) => t.split("|").map(s => s.trim()).filter(Boolean);
const isLink = (s?: string) => /^https?:\/\/\S+$/i.test(s?.trim() ?? "");
function qr(doc: jsPDF, link: string, x: number, y: number, size: number) {
  const m = QRCode.create(link, { errorCorrectionLevel: "M" }).modules, q = size / (m.size + 8);
  doc.setFillColor(...WHITE); doc.rect(x, y, size, size, "F"); doc.setFillColor(...BLACK);
  for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.data[r * m.size + c]) doc.rect(x + (c + 4) * q, y + (r + 4) * q, q + .02, q + .02, "F");
}

// Never refuses an unfinished book: colorBookChecks says what KDP still needs.
// `front`: the title page as a JPEG data URL, the size of a page with bleed.
export function createColorInteriorPdf(puzzles: ColorPuzzle[], info: BookInfo, front: string, text: ColorBookText = {}) {
  const n = puzzles.length, total = colorPageCount(n), printed = printedPages(total), ink = colourInk(info.paper);
  if (!n) throw new Error("Add at least one picture.");
  const [W, H] = interiorPageSize(info.trim).map(v => v * MM), doc = newDoc([W, H]);
  doc.setProperties({ title: plain(bookTitle(info.title)), author: plain(info.author), creator: "SoraStitch" });
  let page = 0;
  const next = (black = true) => {
    if (page++) doc.addPage([W, H]);
    if (black) { doc.setFillColor(...BLACK); doc.rect(-1, -1, W + 2, H + 2, "F"); }
    const b = liveBox(info.trim, printed, page), x = b.x * MM, y = b.y * MM, w = b.w * MM, h = b.h * MM;
    return { x, y, w, h, cx: x + w / 2, bottom: y + h };
  };

  const chip = (shape: Shape, c: number, x: number, y: number, pitch: number, size: number) => {
    const { rgb, code: k } = COLORS[c], dark = rgb[0] * .3 + rgb[1] * .59 + rgb[2] * .11 < 130;
    if (ink) { doc.setFillColor(...rgb); tile(doc, shape, x, y, pitch); }
    if (!ink || !c) { doc.setDrawColor(...PALE); doc.setLineWidth(.4); tile(doc, shape, x, y, pitch, "S"); }
    code(doc, k, x, y, size, ink && !dark ? BLACK : WHITE);
  };
  // 1. Title page
  let f = next(), y = 0;
  doc.addImage(front, "JPEG", 0, 0, W, H);

  // 2. Whose book it is, and the copyright lines
  f = next(); y = fitted(doc, "THIS BOOK BELONGS TO", f.cx, f.y + f.h * .3, 26, f.w - 20, WHITE) + 16;
  doc.setDrawColor(...PALE); doc.setLineWidth(.4); doc.line(f.cx - 50, y, f.cx + 50, y); write(doc, "Started on ______________", f.cx, y + 14, 11, { align: "center", rgb: PALE });
  const legal = [bookTitle(info.title), info.subtitle, `Copyright © ${new Date().getFullYear()} ${info.author}. All rights reserved.`.replace(" .", "."), info.isbn?.trim() && `ISBN ${info.isbn.trim()}`, "No part of this book may be reproduced or shared in any form without written permission from the author, except brief excerpts in reviews.", ...(info.links ?? "").split("\n")].map(s => s?.trim()).filter(Boolean) as string[];
  y = f.bottom - 42;
  legal.forEach((s, i) => { y += write(doc, s, f.cx, y, i ? 8.5 : 12, { align: "center", bold: !i, maxWidth: f.w - 20, rgb: i ? PALE : WHITE }) + 1.5; });

  // 3. How it works
  f = next(); y = fitted(doc, "HOW IT WORKS", f.cx, f.y + 12, 30, f.w, WHITE) + 8;
  const steps = [
    ["Match", `Every cell holds a number or a letter. The key on the left page ${ink ? "shows" : "names"} its color.`],
    ["Color", "Fill each cell with that color. Cells with no code stay white."],
    ["Reveal", "Hold the page at arm's length: the hidden picture appears as you go."],
    ["Check", "Every finished picture is at the back of the book. No peeking!"],
  ];
  steps.forEach(([a, b], i) => {
    doc.setFillColor(...WHITE); tile(doc, SHAPES[i], f.x + 16, y + 6, SHAPES[i] === "diamond" ? 22 : 18); code(doc, String(i + 1), f.x + 16, y + 6, 16, BLACK);
    write(doc, a, f.x + 34, y + 3, 15, { bold: true, rgb: WHITE }); write(doc, b, f.x + 34, y + 10, 11, { rgb: PALE, maxWidth: f.w - 42 });
    y += 26;
  });
  y += 2; write(doc, "Tips", f.x + 8, y, 15, { bold: true, rgb: WHITE }); y += 9;
  for (const t of ["Colored pencils suit this paper best. With markers, slide a sheet of card behind the page.", "Work one color at a time, lightest first, and lay a ruler under your row.", text.blackDone ? "Black areas are already printed. Color only the cells with a code." : "Code 0 is black. Press lightly, or leave it for last.", "The color palette is printed on the back cover. Try your own pencils on the next page.", "Finished a picture? Color in its cell on the Mystery Tracker page."]) {
    doc.setFillColor(...WHITE); doc.circle(f.x + 10, y - 1.3, .8, "F");
    y += write(doc, t, f.x + 15, y, 11, { rgb: PALE, maxWidth: f.w - 24 }) + 3;
  }

  // The shapes this book uses, nested as they are on the puzzle pages
  const shapes = SHAPES.filter(s => puzzles.some(p => p.grid.shape === s)), slot = f.w / shapes.length;
  y += 8; write(doc, shapes.length > 1 ? "Cell shapes in this book" : "Cell shape in this book", f.x + 8, y, 15, { bold: true, rgb: WHITE }); y += 8;
  shapes.forEach((shape, i) => {
    const mini = { shape, cols: shape === "diamond" ? 3 : 4, rows: shape === "diamond" ? 5 : 3 }, span = gridSpan(mini), pitch = 34 / span.w, cx = f.x + (i + .5) * slot, top = y + (28 - span.h * pitch) / 2;
    doc.setFillColor(...WHITE);
    eachCell(mini, (_, x, cy) => tile(doc, shape, cx - 17 + x * pitch, top + cy * pitch, pitch));
    eachCell(mini, (j, x, cy) => code(doc, COLORS[(j * 5 + 3) % COLORS.length || 1].code, cx - 17 + x * pitch, top + cy * pitch, 9, NUM, false));
    write(doc, SHAPE_NAMES[shape], cx, y + 36, 11, { align: "center", rgb: PALE });
  });

  // 4. Colour test: one swatch of each cell shape
  f = next(); y = fitted(doc, "MY COLORS", f.cx, f.y + 6, 26, f.w, WHITE) + 1;
  y += write(doc, "Try each pencil here and note its brand or number. No code in a cell? Leave it white.", f.cx, y + 3, 10, { align: "center", rgb: PALE }) + 6;
  const rowH = (f.bottom - y) / 12, colW = f.w / 2;
  COLORS.forEach((c, i) => {
    const x = f.x + Math.floor(i / 12) * colW, cy = y + (i % 12 + .5) * rowH;
    chip("square", i, x + 5, cy, 12, 13); write(doc, !i && text.blackDone ? "Black (printed)" : c.name, x + 13, cy + 1.4, 10, { rgb: PALE });
    doc.setFillColor(...WHITE); SHAPES.forEach((shape, k) => tile(doc, shape, x + 47 + k * 12.5, cy, shape === "diamond" ? 13.5 : 11.5));
  });

  // 5. Tracker: one cell to fill for every finished picture
  f = next(); y = fitted(doc, "MYSTERY TRACKER", f.cx, f.y + 6, 26, f.w, WHITE) + 1;
  y += write(doc, "Finished one? Fill its cell with the color you used most, and watch your tracker grow.", f.cx, y + 3, 10, { align: "center", rgb: PALE }) + 8;
  const room = f.bottom - y, across = Math.max(5, Math.ceil(Math.sqrt(n * f.w / room))), down = Math.ceil(n / across), mp = Math.min(20, f.w / across, room / down);
  const even: Record<Shape, number> = { square: .79, dot: .84, diamond: .95, hexagon: .82 }; // between equal width and equal area: they look the same size
  for (let i = 0; i < n; i++) {
    const mx = f.cx + (i % across - (across - 1) / 2) * mp, my = y + (Math.floor(i / across) + .5) * mp;
    doc.setFillColor(...WHITE); tile(doc, puzzles[i].grid.shape, mx, my, mp * even[puzzles[i].grid.shape]); code(doc, String(i + 1), mx, my, Math.max(MIN_TEXT_PT, Math.min(11, mp * .7)), NUM, false);
  }

  // Puzzles: key on the left page, picture on the right
  puzzles.forEach(({ grid: g }, i) => {
    f = next();
    const stats = colorStats(g), used = stats.used.filter(c => toColour(c, text.blackDone)), counts = stats.counts.map((c, k) => toColour(k, text.blackDone) ? c : 0), level = difficulty(used.length), row = Math.min(18, (f.h - 72) / used.length), most = Math.max(...counts), size = row * .82;
    y = f.y + 12; // the heading has the same place on every key page
    y = fitted(doc, `MYSTERY ${i + 1}`, f.cx, y, 34, f.w, WHITE) + 7;
    const facts = `${["Easy", "Medium", "Challenging"][level - 1]}  ·  ${used.length} colors  ·  ${counts.reduce((a, b) => a + b, 0).toLocaleString("en-US")} cells`; doc.setFont("Inter", "normal"); doc.setFontSize(10.5);
    const fx = f.cx - (19 + doc.getTextWidth(plain(facts))) / 2;
    for (let k = 0; k < 3; k++) { doc.setFillColor(...WHITE); doc.setDrawColor(...PALE); doc.setLineWidth(.4); tile(doc, g.shape, fx + 2.5 + k * 6, y - 1.3, 5, k < level ? "F" : "S"); }
    write(doc, facts, fx + 19, y, 10.5, { rgb: PALE });
    // The list, centered by its real width: chip, longest name, longest bar with its number.
    const ns = Math.min(12, size * 1.25); doc.setFontSize(ns); const names = Math.max(0, ...used.map(c => doc.getTextWidth(COLORS[c].name))); doc.setFontSize(9);
    const bars = size + 4 + names + 14, wide = bars + 49 + doc.getTextWidth(String(most)), kx = f.cx - wide / 2, spare = f.bottom - 12 - y - row * used.length;
    y += Math.max(14, spare * .4);
    used.forEach((c, k) => {
      const cy = y + (k + .5) * row, bits = Math.max(1, Math.round(counts[c] / most * 12));
      chip(g.shape, c, kx + size / 2, cy, size * (g.shape === "diamond" ? 1.15 : 1), Math.min(12, size * 1.1)); write(doc, COLORS[c].name, kx + size + 4, cy + 1.5, ns, { rgb: WHITE });
      // How much of the picture this colour fills, in cells of the puzzle's own shape
      doc.setFillColor(...(ink && c ? COLORS[c].rgb : PALE)); for (let b = 0; b < bits; b++) tile(doc, g.shape, kx + bars + 2 + b * 4, cy, 4);
      write(doc, String(counts[c]), kx + bars + 1 + bits * 4, cy + 1.2, 9, { rgb: PALE });
    });
    if (!ink) write(doc, "See every color in print on the back cover.", f.cx, f.bottom - 5, 10, { align: "center", rgb: PALE });

    f = next();
    const pitch = pitchIn(g, f.w, f.h), span = gridSpan(g), x0 = f.x + (f.w - span.w * pitch) / 2, y0 = f.y + (f.h - span.h * pitch) / 2, fs = codeSize(g.shape, pitch);
    doc.setFillColor(...WHITE);
    eachCell(g, (j, x, cy) => { if (toColour(g.cells[j], text.blackDone)) tile(doc, g.shape, x0 + x * pitch, y0 + cy * pitch, pitch); });
    doc.setFont("Inter", "normal"); doc.setFontSize(fs); doc.setTextColor(...NUM);
    eachCell(g, (j, x, cy) => { if (g.cells[j] >= 0 && toColour(g.cells[j], text.blackDone)) doc.text(COLORS[g.cells[j]].code, x0 + x * pitch, y0 + cy * pitch + fs * PT * .36, { align: "center" }); });
  });

  // Solutions, in grey unless the book prints in colour
  for (let s = 0; s < n; s += SOLUTIONS) {
    f = next(); y = fitted(doc, "SOLUTIONS", f.cx, f.y, 20, f.w, WHITE) + 2;
    const cw = f.w / 4, ch = (f.bottom - y) / 5;
    puzzles.slice(s, s + SOLUTIONS).forEach((p, k) => {
      const span = gridSpan(p.grid), pitch = pitchIn(p.grid, cw - 5, ch - 7), w = span.w * pitch, h = span.h * pitch, x = f.x + (k % 4) * cw, top = y + Math.floor(k / 4) * ch;
      doc.addImage(gridJpeg(p.grid, w / MM * 400, { grey: !ink }), "JPEG", x + (cw - w) / 2, top, w, h);
      let label = plain(`${s + k + 1}. ${p.title}`);
      doc.setFont("Inter", "normal"); doc.setFontSize(MIN_TEXT_PT);
      while (label.length > 4 && doc.getTextWidth(label) > cw - 3) label = label.slice(0, -1);
      write(doc, label, x + cw / 2, top + h + 3.6, MIN_TEXT_PT, { align: "center", rgb: WHITE });
    });
  }

  // Thank you, review, bonus (KDP: don't put bonus content at the front)
  f = next(); y = fitted(doc, "THANK YOU", f.cx, f.y + f.h * .16, 34, f.w, WHITE) + 8;
  y += write(doc, "I hope you enjoyed revealing every picture. An honest review on Amazon helps other colorists find this book.", f.cx, y, 12, { align: "center", rgb: PALE, maxWidth: f.w - 40 }) + 12;
  for (const [label, link] of [["Leave a review", text.reviewLink], ["Free bonus pages", text.bonusLink]]) if (isLink(link)) {
    write(doc, label!, f.cx, y, 14, { bold: true, align: "center", rgb: WHITE });
    qr(doc, link!.trim(), f.cx - 20, y + 5, 40); write(doc, link!.trim(), f.cx, y + 51, 9, { align: "center", rgb: PALE, maxWidth: f.w - 20 }); y += 68;
  }
  if (info.author) write(doc, info.author.toUpperCase(), f.cx, f.bottom - 8, 16, { bold: true, align: "center", rgb: WHITE });
  if (page !== total) throw new Error(`Page count mismatch: ${page} ≠ ${total}`);
  return { doc, total, printed };
}

// ---------- Cover: back + spine + front. The pictures are JPEG data URLs that include their bleed (lib/color-cover.ts); `spine` is the one between them. ----------
export function createColorCoverPdf(info: BookInfo, pages: number, { front, back, spine }: { front: string; back: string; spine: string }, guides = false) {
  const printed = printedPages(pages), size = coverSize(info.trim, printed, info.paper), mm = (v: number) => v * MM, doc = newDoc([mm(size.width), mm(size.height)]), side = mm(size.trimWidth + BLEED);
  doc.setProperties({ title: `${plain(bookTitle(info.title))} cover`, author: plain(info.author), creator: "SoraStitch" });
  doc.setFillColor(...BLACK); doc.rect(-1, -1, mm(size.width) + 2, mm(size.height) + 2, "F");
  doc.addImage(back, "JPEG", 0, 0, side, mm(size.height)); doc.addImage(front, "JPEG", mm(size.width) - side, 0, side, mm(size.height));
  if (spineHasText(printed, info.paper)) doc.addImage(spine, "JPEG", side, 0, mm(size.spine), mm(size.height));
  if (guides) coverGuides(doc, size);
  return { doc, size };
}

// ---------- Checks before upload ----------
export type BookCheck = { level: "ok" | "warn" | "error"; text: string };
const validIsbn = (s: string) => { const d = s.replace(/[\s-]/g, ""); return /^97[89]\d{10}$/.test(d) && [...d].reduce((a, c, i) => a + +c * (i % 2 ? 3 : 1), 0) % 10 === 0; };
export function colorBookChecks(puzzles: (ColorPuzzle & { src?: string })[], info: BookInfo, text: ColorBookText = {}): BookCheck[] {
  const printed = printedPages(colorPageCount(puzzles.length)), limit = maxPages(info.trim, info.paper), [pw, ph] = interiorPageSize(info.trim), live = liveBox(info.trim, printed, 5);
  const smallest = Math.min(...puzzles.map(p => codeSize(p.grid.shape, pitchIn(p.grid, live.w, live.h) * MM))), least = PAPERS[info.paper].min, weak = puzzles.filter(p => colorStats(p.grid).warnings.length).length;
  const srcs = puzzles.map(p => p.src).filter(Boolean), repeats = srcs.length - new Set(srcs).size, isbn = info.isbn?.trim();
  const check = (ok: boolean, good: string, bad: string, level: "warn" | "error" = "error"): BookCheck => ok ? { level: "ok", text: good } : { level, text: bad };
  return [
    check(printed >= least && printed <= limit, `${printed} pages (KDP: ${least}–${limit})`, limit ? `${printed} pages: KDP needs ${least}–${limit} on this paper` : "KDP doesn't offer this paper in this trim size"),
    { level: "ok", text: `Interior ${pw.toFixed(3)}" × ${ph.toFixed(3)}" with bleed, gutter ${insideMargin(printed)}"` },
    ...(puzzles.length ? [check(smallest >= MIN_TEXT_PT, `Smallest code ${smallest.toFixed(1)} pt (KDP: ${MIN_TEXT_PT}+)`, `Codes are ${smallest.toFixed(1)} pt, under KDP's ${MIN_TEXT_PT} pt: use large print or a bigger trim`)] : []),
    check(titleParts(info.title).length > 0, "Title set. Type it in KDP exactly as on the cover", "Add a title"),
    // A cover that promises more pictures than the book holds is misleading, and KDP rejects those.
    ...(/^\d{2,3}\s/.test(info.title.trim()) && puzzles.length ? [check(parseInt(info.title) === puzzles.length, `${puzzles.length} pictures, as the title says`, `The title says ${parseInt(info.title)} pictures, the book has ${puzzles.length}`)] : []),
    check(bookTitle(info.title).length + info.subtitle.length < 200, "Title and subtitle under 200 characters", "Title and subtitle must be under 200 characters together"),
    check(!!info.author.trim(), "Author set", "Add the author name exactly as you will enter it in KDP", "warn"),
    ...(isbn ? [check(validIsbn(isbn), "ISBN is valid", "ISBN is not a valid 13-digit number")] : []),
    check(repeats === 0, "No repeated pictures", `${repeats} repeated picture${repeats === 1 ? "" : "s"}: KDP rejects duplicate content`),
    check(weak === 0, "Every picture converts cleanly", `${weak} picture${weak === 1 ? " has" : "s have"} a warning below`, "warn"),
    ...([["Review", text.reviewLink], ["Bonus", text.bonusLink]] as const).filter(([, l]) => l?.trim()).map(([k, l]) => check(isLink(l), `${k} link becomes a QR code`, `${k} link must start with https://`)),
  ];
}
