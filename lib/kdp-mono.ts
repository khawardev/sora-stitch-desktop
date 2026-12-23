import type { jsPDF } from "jspdf";
import { BARCODE, BLEED, bookTitle, coverSize, insideMargin, maxPages, newDoc, plain, printedPages, spineFont, spineHasText, TRIMS, write, type BookInfo, type RGB } from "./kdp";
import { MARKS, monoPreview, monoStats, type MonoGrid } from "./mono-mosaic";

// Monochrome mosaic paperback for KDP: interior PDF (trim size, no bleed, B&W) and a one-piece cover PDF (with bleed).
// Each puzzle takes a sheet: the number grid on the right-hand page, its key on the back, so ink that shows through
// lands on a page nobody colours.
export type MonoPuzzle = { title: string; grid: MonoGrid };
export type MonoBookText = { reviewLink?: string };
const MM = 25.4, HAIR = .27, OUT = .5 * MM, TOP = .5 * MM, BOTTOM = .5 * MM;
const INK: RGB = [20, 20, 20], SOFT: RGB = [90, 90, 90], LINE: RGB = [150, 150, 150], NUM: RGB = [105, 105, 105];
export const SOLUTIONS_PER_PAGE = 20, FRONT_PAGES = 8;
export const monoPageCount = (n: number) => FRONT_PAGES + n * 2 + Math.ceil(n / SOLUTIONS_PER_PAGE) + 1;

// One pen mark in a square at (x, y) of side s (mm).
export function drawMark(doc: jsPDF, code: number, x: number, y: number, s: number, rgb: RGB = INK) {
  const p = s * .16, lw = Math.max(HAIR, s * .07);
  doc.setDrawColor(...rgb); doc.setFillColor(...rgb); doc.setLineWidth(lw);
  const slash = () => doc.line(x + p, y + s - p, x + s - p, y + p), back = () => doc.line(x + p, y + p, x + s - p, y + s - p);
  if (code === 0) doc.circle(x + s / 2, y + s / 2, Math.max(.35, s * .09), "F");
  if (code === 1 || code === 3 || code === 4) slash();
  if (code === 2 || code === 3 || code === 4) back();
  if (code === 4) { doc.line(x + s / 2, y + p * .7, x + s / 2, y + s - p * .7); doc.line(x + p * .7, y + s / 2, x + s - p * .7, y + s / 2); }
  if (code === 5) doc.rect(x + s * .08, y + s * .08, s * .84, s * .84, "F");
  doc.setLineWidth(HAIR);
}
function box(doc: jsPDF, x: number, y: number, s: number) { doc.setDrawColor(...LINE); doc.setLineWidth(HAIR); doc.rect(x, y, s, s); }
// The finished picture as a PNG (browser only), about `dpi` at `inches` wide.
function picture(g: MonoGrid, inches: number, dpi = 300) {
  const px = Math.max(2, Math.ceil(dpi * inches / g.cols)), img = monoPreview(g, px), c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  c.getContext("2d")!.putImageData(new ImageData(img.data as Uint8ClampedArray<ArrayBuffer>, img.width, img.height), 0, 0);
  const url = c.toDataURL("image/png"); c.width = c.height = 1;
  return url;
}
function contain(w: number, h: number, bw: number, bh: number) { const k = Math.min(bw / w, bh / h); return { w: w * k, h: h * k }; }
const titleParts = (t: string) => t.split("|").map(s => s.trim()).filter(Boolean);

export function createMonoInteriorPdf(puzzles: MonoPuzzle[], info: BookInfo, text: MonoBookText = {}) {
  const n = puzzles.length;
  if (!n) throw new Error("Add at least one picture.");
  const total = monoPageCount(n), printed = printedPages(total), limit = maxPages(info.trim, info.paper);
  if (printed < 24) throw new Error(`KDP needs at least 24 pages: this book has ${printed}. Add ${Math.ceil((24 - printed) / 2)} more pictures.`);
  if (printed > limit) throw new Error(`${printed} pages is over KDP's ${limit}-page limit for this trim and paper.`);
  const [tw, th] = TRIMS[info.trim], W = tw * MM, H = th * MM, gut = insideMargin(printed) * MM, doc = newDoc([W, H]);
  doc.setProperties({ title: plain(bookTitle(info.title)), author: plain(info.author), creator: "SoraStitch" });
  let page = 0;
  // Content box of the current page: the gutter is on the left of right-hand (odd) pages.
  const frame = () => { const odd = page % 2 === 1, x = odd ? gut : OUT; return { x, y: TOP, w: W - gut - OUT, h: H - TOP - BOTTOM, cx: x + (W - gut - OUT) / 2 }; };
  const next = (numbered = true) => {
    if (page++) doc.addPage([W, H]);
    if (numbered) write(doc, String(page), frame().cx, H - BOTTOM / 2, 7, { align: "center", rgb: SOFT });
    return frame();
  };
  const heading = (f: ReturnType<typeof frame>, s: string, y = f.y + 12) => write(doc, s.toUpperCase(), f.cx, y, 22, { serif: true, align: "center" }) + y;
  const para = (f: ReturnType<typeof frame>, s: string, y: number, size = 11, rgb = INK) => y + write(doc, s, f.x + 8, y, size, { maxWidth: f.w - 16, rgb }) + 2;
  const bullets = (f: ReturnType<typeof frame>, items: string[], y: number) => {
    for (const t of items) { write(doc, "•", f.x + 8, y, 11, { bold: true }); y += write(doc, t, f.x + 14, y, 11, { maxWidth: f.w - 22 }) + 1.5; }
    return y;
  };
  const legend = (f: ReturnType<typeof frame>, y: number, share?: number[]) => {
    const rowH = 15, s = 10, cols = [f.x + 10, f.x + 30, f.x + 46, f.w + f.x - 30];
    write(doc, "Mark", cols[0], y, 9, { bold: true, rgb: SOFT }); write(doc, "Code", cols[1], y, 9, { bold: true, rgb: SOFT });
    write(doc, "Name", cols[2], y, 9, { bold: true, rgb: SOFT }); if (share) write(doc, "Share", cols[3], y, 9, { bold: true, rgb: SOFT });
    y += 4;
    for (const m of MARKS) {
      box(doc, cols[0], y + (rowH - s) / 2, s); drawMark(doc, m.code, cols[0], y + (rowH - s) / 2, s);
      write(doc, String(m.code), cols[1] + 2, y + rowH / 2 + 2, 14, { bold: true });
      write(doc, m.name, cols[2], y + rowH / 2 - .5, 11, { bold: true }); write(doc, m.hint, cols[2], y + rowH / 2 + 4, 8, { rgb: SOFT });
      if (share) write(doc, `${(share[m.code] * 100).toFixed(1)}%`, cols[3], y + rowH / 2 + 2, 11);
      doc.setDrawColor(220, 220, 220); doc.line(f.x + 8, y + rowH, f.x + f.w - 8, y + rowH);
      y += rowH;
    }
    write(doc, "Blank squares: leave them white.", cols[0], y + 6, 9, { rgb: SOFT });
    return y + 10;
  };
  // The number grid, as large as fits under the header.
  const grid = (f: ReturnType<typeof frame>, g: MonoGrid, top: number) => {
    const cell = Math.min(f.w / g.cols, (f.y + f.h - top) / g.rows), gw = cell * g.cols, gh = cell * g.rows, x0 = f.x + (f.w - gw) / 2, y0 = top;
    doc.setDrawColor(...LINE); doc.setLineWidth(HAIR);
    for (let c = 0; c <= g.cols; c++) doc.line(x0 + c * cell, y0, x0 + c * cell, y0 + gh);
    for (let r = 0; r <= g.rows; r++) doc.line(x0, y0 + r * cell, x0 + gw, y0 + r * cell);
    // KDP's smallest readable text is 7 pt; bigger squares get bigger numbers.
    const fs = Math.min(14, Math.max(7, cell / .3528 * .6));
    doc.setFont("Inter", "normal"); doc.setFontSize(fs); doc.setTextColor(...NUM);
    g.cells.forEach((v, i) => { if (v >= 0) doc.text(String(v), x0 + (i % g.cols + .5) * cell, y0 + (Math.floor(i / g.cols) + .5) * cell + fs * .3528 * .35, { align: "center" }); });
  };
  const cells = (f: ReturnType<typeof frame>, y: number, count: number, s: number, example?: number) => {
    const x0 = f.x + (f.w - count * s) / 2;
    for (let i = 0; i < count; i++) { box(doc, x0 + i * s, y, s); if (i === 0 && example !== undefined) drawMark(doc, example, x0, y, s, SOFT); }
    return y + s;
  };

  // 1. Title
  let f = next(false), y = f.y + f.h * .2;
  for (const line of titleParts(info.title)) y += write(doc, line.toUpperCase(), f.cx, y, 30, { serif: true, align: "center", maxWidth: f.w }) + 2;
  if (info.subtitle) y += write(doc, info.subtitle, f.cx, y + 4, 13, { align: "center", rgb: SOFT, maxWidth: f.w - 20 }) + 6;
  const cover = puzzles[0].grid, size = contain(cover.cols, cover.rows, f.w * .5, f.y + f.h - 30 - y);
  doc.addImage(picture(cover, size.w / MM), "PNG", f.cx - size.w / 2, y + 8, size.w, size.h);
  if (info.author) write(doc, info.author, f.cx, f.y + f.h - 6, 13, { align: "center", bold: true });

  // 2. Copyright
  f = next(); y = f.y + f.h * .55;
  const year = new Date().getFullYear();
  y = para(f, `Copyright © ${year} ${info.author || ""}`.trim(), y, 10);
  y = para(f, "All rights reserved. No part of this book may be reproduced, stored in a retrieval system or transmitted in any form or by any means, electronic, mechanical, photocopying, recording or otherwise, without prior written permission from the author.", y, 9, SOFT);
  if (info.isbn?.trim()) y = para(f, `ISBN ${info.isbn.trim()}`, y, 9, SOFT);
  y = para(f, "Independently published", y, 9, SOFT);
  for (const l of (info.links ?? "").split("\n").map(s => s.trim()).filter(Boolean)) y = para(f, l, y, 9, SOFT);

  // 3. How to use
  f = next(); y = heading(f, "How to use this book") + 6;
  y = bullets(f, ["Every square holds a number from 0 to 5.", "Find the number in the key below and draw its mark in the square.", "Leave squares with no number white.", "Use one black pen. Step back when you finish: the hidden picture appears."], y) + 6;
  legend(f, y);

  // 4. Tips
  f = next(); y = heading(f, "Pens and tips") + 6;
  y = para(f, "Best pens", y, 12); y = bullets(f, ["Fine liner, 0.5–0.8 mm", "Black gel pen", "Black ballpoint pen"], y) + 2;
  y = para(f, "Avoid permanent and alcohol markers: they soak through the paper. With a wet pen, slip a spare sheet behind the page.", y, 10, SOFT) + 4;
  y = para(f, "Tips", y, 12);
  bullets(f, ["Work one row at a time and lay a ruler or card under it.", "Fill a 5 edge to edge; keep dots small and centred.", "Draw the same marks the same way every time: even marks give even greys.", "Each puzzle's key is on the back of its page, with how much of the picture each mark covers.", "Finished pictures are at the back of the book: no peeking!"], y);

  // 5. Warm-up
  f = next(); y = heading(f, "Warm-up") + 2;
  y = para(f, "Practise each mark. The first square shows how.", y + 2, 10, SOFT) + 2;
  for (const m of MARKS) { y = para(f, `${m.code} · ${m.name}`, y + 8, 10) - 2; y = cells(f, y, 14, 9, m.code) + 2; }

  // 6. Pen test
  f = next(); y = heading(f, "Pen test") + 2;
  y = para(f, "Try your pens here and check the back of the page for show-through.", y + 2, 10, SOFT) + 2;
  for (let i = 1; i <= 4; i++) { y = para(f, `Pen ${i}: _______________________________`, y + 6, 10); y = cells(f, y + 1, 14, 9) + 2; doc.setDrawColor(...LINE); doc.rect(f.x + 8, y + 1, f.w - 16, 14); y += 16; }

  // 7–8. Practice puzzle: the first picture on a small grid, then its key.
  const mini = practiceGrid(puzzles[0].grid);
  f = next(); y = heading(f, "Practice puzzle");
  grid(f, mini, y + 6);
  f = next(); y = heading(f, "Practice key") + 6;
  legend(f, y, monoStats(mini).share);

  // Puzzles: grid on a right-hand page, key on its back.
  puzzles.forEach((p, i) => {
    const label = `Mystery #${String(i + 1).padStart(2, "0")}`;
    f = next(); write(doc, label, f.x, f.y + 4, 11, { bold: true });
    grid(f, p.grid, f.y + 8);
    f = next(); y = heading(f, label, f.y + 16) + 8;
    y = legend(f, y, monoStats(p.grid).share) + 6;
    para(f, "I think it is: ______________________________      Finished on: ____________", y, 10, SOFT);
  });

  // Solutions
  for (let s = 0; s < Math.ceil(n / SOLUTIONS_PER_PAGE); s++) {
    f = next(); y = heading(f, "Solutions") + 4;
    const cols = 4, rows = SOLUTIONS_PER_PAGE / cols, cw = f.w / cols, ch = (f.y + f.h - y) / rows;
    puzzles.slice(s * SOLUTIONS_PER_PAGE, (s + 1) * SOLUTIONS_PER_PAGE).forEach((p, k) => {
      const i = s * SOLUTIONS_PER_PAGE + k, x = f.x + (k % cols) * cw, top = y + Math.floor(k / cols) * ch, sz = contain(p.grid.cols, p.grid.rows, cw - 8, ch - 10);
      doc.addImage(picture(p.grid, sz.w / MM, 200), "PNG", x + (cw - sz.w) / 2, top, sz.w, sz.h);
      write(doc, `#${String(i + 1).padStart(2, "0")} ${p.title}`, x + cw / 2, top + sz.h + 4, 7, { align: "center", maxWidth: cw - 4 });
    });
  }

  // Thank you
  f = next(); y = heading(f, "Thank you", f.y + f.h * .3) + 8;
  y = para(f, "We hope you enjoyed revealing every picture. If you did, a short review on Amazon helps other colourists find this book and means a lot to an independent author.", y, 11);
  if (text.reviewLink?.trim()) para(f, text.reviewLink.trim(), y + 2, 10, SOFT);

  if (page !== total) throw new Error(`Page count mismatch: ${page} ≠ ${total}`);
  return { doc, total, printed };
}

// A smaller version of a picture for the practice page: every 3 × 3 block becomes one square (its most common code).
export function practiceGrid(g: MonoGrid, k = 3): MonoGrid {
  const cols = Math.ceil(g.cols / k), rows = Math.ceil(g.rows / k), cells: number[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const count = new Map<number, number>();
    for (let y = r * k; y < Math.min(g.rows, r * k + k); y++) for (let x = c * k; x < Math.min(g.cols, c * k + k); x++) { const v = g.cells[y * g.cols + x]; count.set(v, (count.get(v) ?? 0) + 1); }
    cells.push([...count].sort((a, b) => b[1] - a[1])[0][0]);
  }
  return { cols, rows, cells };
}

// ---------- Cover: back + spine + front with 0.125" bleed. Black and white like the interior. ----------
export function createMonoCoverPdf(puzzles: MonoPuzzle[], info: BookInfo, pages: number, guides = false) {
  const printed = printedPages(pages), size = coverSize(info.trim, printed, info.paper), { trimWidth: tw, trimHeight: th, spine } = size;
  const mm = (v: number) => v * MM, doc = newDoc([mm(size.width), mm(size.height)]), n = puzzles.length;
  doc.setProperties({ title: `${plain(bookTitle(info.title))} cover`, author: plain(info.author), creator: "SoraStitch" });
  doc.setFillColor(255, 255, 255); doc.rect(0, 0, mm(size.width), mm(size.height), "F");
  const inset = mm(.5), spineLeft = BLEED + tw, spineRight = spineLeft + spine;
  const front = { x: mm(spineRight) + inset, w: mm(tw) - inset * 2 }, back = { x: mm(BLEED) + inset, w: mm(tw) - inset * 2 }, top = mm(BLEED) + inset, bottom = mm(BLEED + th) - inset;
  const fcx = front.x + front.w / 2;

  // Front: title, black band, a 3 × 3 wall of finished pictures, a facts line.
  let y = top + 14;
  for (const line of titleParts(info.title)) y += write(doc, line.toUpperCase(), fcx, y, 38, { serif: true, align: "center", maxWidth: front.w }) + 1;
  const band = "ONE COLOUR · PEN ONLY · COLOUR BY NUMBER";
  doc.setFillColor(...INK); doc.rect(front.x, y, front.w, 10, "F");
  write(doc, band, fcx, y + 6.6, 11, { bold: true, align: "center", rgb: [255, 255, 255] });
  y += 16;
  if (info.subtitle) y += write(doc, info.subtitle, fcx, y + 2, 12, { align: "center", rgb: SOFT, maxWidth: front.w }) + 4;
  const show = puzzles.slice(0, 9), cols = show.length >= 9 ? 3 : show.length >= 4 ? 2 : 1, rows = Math.ceil(show.length / cols);
  const wallH = bottom - 16 - y, cw = front.w / cols, ch = wallH / rows;
  show.forEach((p, i) => {
    const sz = contain(p.grid.cols, p.grid.rows, cw - 4, ch - 4);
    doc.addImage(picture(p.grid, sz.w / MM), "PNG", front.x + (i % cols) * cw + (cw - sz.w) / 2, y + Math.floor(i / cols) * ch + (ch - sz.h) / 2, sz.w, sz.h);
  });
  write(doc, `${n} mystery pictures  ·  6 simple pen marks  ·  Answer key`, fcx, bottom - 4, 11, { bold: true, align: "center" });
  if (info.author) write(doc, info.author, fcx, top + 4, 10, { align: "center", rgb: SOFT });

  // Back: how it works (the six marks), what's inside, the barcode corner left empty.
  const bcx = back.x + back.w / 2;
  y = top + 14;
  y += write(doc, "HOW IT WORKS", bcx, y, 24, { serif: true, align: "center" }) + 4;
  y += write(doc, "Every square has a number. Draw the matching mark with a black pen and watch a hidden picture appear in shades of grey.", bcx, y, 11, { align: "center", maxWidth: back.w - 10 }) + 4;
  const s = 11, gap = (back.w - 6 * s) / 7;
  MARKS.forEach((m, i) => { const x = back.x + gap + i * (s + gap); box(doc, x, y, s); drawMark(doc, m.code, x, y, s); write(doc, String(m.code), x + s / 2, y + s + 5, 10, { bold: true, align: "center" }); });
  y += s + 14;
  y += write(doc, "INSIDE", bcx, y, 18, { serif: true, align: "center" }) + 2;
  for (const t of [`${n} large-grid mystery pictures`, "One picture per sheet: the back of each puzzle is its key", "Warm-up, pen test and a practice puzzle", "All finished pictures at the back"]) {
    y += write(doc, `•  ${t}`, back.x + 6, y, 11, { maxWidth: back.w - 12 }) + 1;
  }
  const barTop = mm(BLEED + th - BARCODE.inset - BARCODE.height) - 4, strip = puzzles.slice(9, 13);
  if (strip.length) {
    const sw = back.w / strip.length, sh = Math.min(barTop - y - 10, sw * 1.35);
    if (sh > 20) strip.forEach((p, i) => { const sz = contain(p.grid.cols, p.grid.rows, sw - 4, sh); doc.addImage(picture(p.grid, sz.w / MM), "PNG", back.x + i * sw + (sw - sz.w) / 2, y + 6, sz.w, sz.h); });
  }

  spineLabel(doc, info, printed, size);
  if (guides) coverGuides(doc, size);
  return { doc, size };
}

// Title and author down the spine, when the spine is thick enough for KDP to allow text.
function spineLabel(doc: jsPDF, info: BookInfo, printed: number, size: ReturnType<typeof coverSize>) {
  if (!spineHasText(printed, info.paper)) return;
  const fs = spineFont(printed, info.paper), sx = (BLEED + size.trimWidth + size.spine / 2) * MM, label = `${bookTitle(info.title)}${info.author ? "   ·   " + info.author : ""}`;
  doc.setFont("Inter", "bold"); doc.setFontSize(fs);
  write(doc, label, sx - fs * .3528 * .35, size.height * MM / 2 - doc.getTextWidth(plain(label)) / 2, fs, { bold: true, angle: -90, rgb: INK });
}
// Fold lines, trim and barcode box, for checking only.
export function coverGuides(doc: jsPDF, { width, height, spine, trimWidth: tw, trimHeight: th }: ReturnType<typeof coverSize>) {
  const mm = (v: number) => v * MM, spineLeft = BLEED + tw;
  doc.setDrawColor(40, 60, 230); doc.setLineDashPattern([2, 2], 0);
  for (const x of [spineLeft, spineLeft + spine]) doc.line(mm(x), 0, mm(x), mm(height));
  doc.setLineDashPattern([], 0); doc.setDrawColor(230, 40, 40); doc.rect(mm(BLEED), mm(BLEED), mm(width - BLEED * 2), mm(th));
  doc.setFillColor(255, 235, 0); doc.rect(mm(spineLeft - BARCODE.inset - BARCODE.width), mm(BLEED + th - BARCODE.inset - BARCODE.height), mm(BARCODE.width), mm(BARCODE.height), "F");
}
