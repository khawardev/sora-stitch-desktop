import { jsPDF } from "jspdf";
import { MANROPE_BOLD, MANROPE_REGULAR } from "./fonts-manrope";
import { CORMORANT_MEDIUM } from "./fonts-cormorant";
import { brand as shopBrand, brandLabel, copyrightLine, rgbOf, themeFor } from "./brand";
import { INTER_TIGHT_BOLD, INTER_TIGHT_MEDIUM } from "./fonts-fable";
import { drawPdfSymbol } from "./pdf-symbols";

// Shared page kit for the crochet PDFs (filet and tapestry), in the same infographic look as the cross-stitch PDF:
// a light grey panel page, a centred Cormorant heading with a short subtitle, white cards, tables with a black header
// bar and zebra rows (gold for the row that matters most), and the cross-stitch footer (copyright left, "Page x of y"
// right). Chart pages stay white for printing. Also the numbered chart drawer both crafts share.
export type RGB = [number, number, number];
export type Paper = "letter" | "a4";
export const INK: RGB = [25, 25, 25], MUTED: RGB = [95, 95, 90], RULE: RGB = [214, 214, 208], PANEL: RGB = [242, 242, 241], ZEBRA: RGB = [246, 246, 244], GOLD: RGB = [246, 231, 184], BAR: RGB = [21, 21, 21], ACCENT: RGB = [21, 21, 21], WHITE: RGB = [255, 255, 255], FAINT: RGB = [190, 190, 186];
export const plain = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e\n©×–·]/g, "");
export const hexRgb = (h: string): RGB => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) || 0) as RGB;
export const num = (v: number) => v.toLocaleString("en-US");
const lum = (rgb: RGB) => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
// Black or white text on a coloured box, whichever reads better.
export const onColour = (rgb: RGB): RGB => lum(rgb) > 150 ? INK : WHITE;
type Align = "left" | "center" | "right";
type Font = "serif" | "sans" | "mono";
// A table cell: text, or a colour swatch (with its chart symbol) followed by optional text.
export type Cell = string | { text?: string; rgb?: RGB; sym?: number; bold?: boolean };
export type Col = { title: string; w: number; align?: Align };

export function createKit({ paper, title, subject, studio }: { paper: Paper; title: string; subject: string; studio: string }) {
  const doc = new jsPDF({ unit: "mm", format: paper, compress: true });
  doc.setProperties({ title: plain(title), subject, creator: studio, author: studio });
  // The shop's look (brand.ts): Fable & Row's Inter Tight fills the same family slots ("Manrope" = sans, "Cormorant" = serif).
  const look = themeFor(studio), fable = look.id === "fable", ink = fable ? rgbOf(look.ink) : INK, headInk = fable ? ink : WHITE, mark = look.wordmark ?? studio;
  doc.addFileToVFS("Manrope-Regular.ttf", fable ? INTER_TIGHT_MEDIUM : MANROPE_REGULAR); doc.addFont("Manrope-Regular.ttf", "Manrope", "normal");
  doc.addFileToVFS("Manrope-Bold.ttf", fable ? INTER_TIGHT_BOLD : MANROPE_BOLD); doc.addFont("Manrope-Bold.ttf", "Manrope", "bold");
  doc.addFileToVFS("Cormorant-Medium.ttf", fable ? INTER_TIGHT_BOLD : CORMORANT_MEDIUM); doc.addFont("Cormorant-Medium.ttf", "Cormorant", "normal");
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 14, CW = W - 2 * M;
  const setFont = (font: Font, bold: boolean, size: number) => {
    if (font === "serif") doc.setFont("Cormorant", "normal"); else if (font === "mono") doc.setFont("courier", bold ? "bold" : "normal"); else doc.setFont("Manrope", bold ? "bold" : "normal");
    doc.setFontSize(size);
  };
  const text = (t: string, x: number, y: number, { size = 9, font = "sans" as Font, bold = false, color = ink as RGB, align = "left" as Align, charSpace = 0 } = {}) => {
    setFont(font, bold, size); doc.setTextColor(...color);
    const s = plain(t);
    // jsPDF centres/right-aligns without charSpace, so tracked text is positioned by hand.
    if (charSpace && align !== "left") { const w = doc.getTextWidth(s) + charSpace * Math.max(0, s.length - 1); x = align === "center" ? x - w / 2 : x - w; align = "left"; }
    doc.text(s, x, y, { align, charSpace });
  };
  const width = (t: string, size: number, font: Font = "sans", bold = false) => { setFont(font, bold, size); return doc.getTextWidth(plain(t)); };
  const wrap = (t: string, w: number, size: number, font: Font = "sans", bold = false): string[] => { setFont(font, bold, size); return doc.splitTextToSize(plain(t), w) as string[]; };
  const lh = (size: number) => size * 0.3528 * 1.25;
  // Small bold label (card titles, key labels).
  const label = (t: string, x: number, y: number, { size = 8, color = ink as RGB, align = "left" as Align, bold = true } = {}) => text(t, x, y, { size, bold, color, align });
  const fill = (rgb: RGB, x: number, y: number, w: number, h: number) => { doc.setFillColor(...rgb); doc.rect(x, y, w, h, "F"); };
  const rule = (x1: number, y: number, x2: number, rgb: RGB = RULE, lw = 0.25) => { doc.setDrawColor(...rgb); doc.setLineWidth(lw); doc.line(x1, y, x2, y); };
  const box = (x: number, y: number, w: number, h: number, rgb: RGB = RULE, lw = 0.25) => { doc.setDrawColor(...rgb); doc.setLineWidth(lw); doc.rect(x, y, w, h); };
  // Infographic pieces: the grey page panel, white cards, black header bars.
  // Fable: the listing images' grid. White pages, pale cards, thin rules instead of bars, everything from the left margin.
  const bg = () => { if (!fable) fill(rgbOf(look.panel), 6, 6, pw() - 12, ph() - 12); };
  const card = (x: number, y: number, w: number, h: number) => fill(fable ? [245, 247, 250] : WHITE, x, y, w, h);
  const bar = (x: number, y: number, w: number, h: number) => fable ? fill(ink, x, y + h - 0.4, w, 0.4) : fill(BAR, x, y, w, h);
  // A line that opens part of a page: centred, or at the left margin for Fable.
  const lead = (t: string, y: number, o: { size?: number; font?: Font; color?: RGB } = {}) => fable ? text(t, M, y, o) : text(t, pw() / 2, y, { ...o, align: "center" });
  // A white card with a black title bar; returns the y where its body text starts.
  const titledCard = (title: string, x: number, y: number, w: number, h: number) => { card(x, y, w, h); bar(x, y, w, 8); text(title, x + 4, y + 5.4, { size: 9, bold: true, color: headInk }); return y + 14; };
  const arrow = (x1: number, y: number, x2: number, rgb: RGB = INK, head = 1.1, lw = 0.3) => {
    doc.setDrawColor(...rgb); doc.setLineWidth(lw); doc.line(x1, y, x2, y);
    const d = x2 > x1 ? -1 : 1; doc.setFillColor(...rgb); doc.triangle(x2, y, x2 + d * head * 1.5, y - head * 0.75, x2 + d * head * 1.5, y + head * 0.75, "F");
  };
  const checkbox = (x: number, y: number, s = 3.6) => { fill(WHITE, x, y, s, s); box(x, y, s, s, MUTED, 0.3); };
  // Colour swatch with its chart symbol, as in the cross-stitch floss palette.
  const swatch = (rgb: RGB, x: number, y: number, w = 7, h = 7, sym?: number) => {
    fill(rgb, x, y, w, h); box(x, y, w, h, [150, 150, 146], 0.2);
    if (sym !== undefined) drawPdfSymbol(doc, sym, x + w / 2, y + h / 2, Math.min(w, h) * 0.65, lum(rgb) < 140);
  };
  let first = true;
  // The document opens with a portrait page; a landscape first page replaces it.
  const page = (orientation: "portrait" | "landscape" = "portrait") => { if (!first) doc.addPage(paper, orientation); else { first = false; if (orientation === "landscape") { doc.addPage(paper, orientation); doc.deletePage(1); } } };
  const pw = () => doc.internal.pageSize.getWidth(), ph = () => doc.internal.pageSize.getHeight();
  // Centred heading + subtitle, like the cross-stitch pages; returns the y where content starts.
  function header(heading: string, subtitle = "") {
    const w = pw() - (fable ? width(mark, 10, "sans", true) + 5 : 0);
    let size = 22; let lines = wrap(heading, w - 2 * M - 10, size, "serif");
    while (lines.length > 1 && size > 15) lines = wrap(heading, w - 2 * M - 10, --size, "serif");
    lead(lines.join("\n"), 17, { size, font: "serif" });
    if (fable) text(mark, pw() - M, 17, { size: 10, bold: true, align: "right" });
    let y = 17 + (lines.length - 1) * size * 0.3528 * 1.1;
    if (subtitle) { const sub = wrap(subtitle, w - 2 * M - 10, 9); lead(sub.join("\n"), y + 7, { size: 9, color: fable ? rgbOf(look.soft) : [55, 55, 52] }); y += 7 + (sub.length - 1) * lh(9); }
    return y + 9;
  }
  const colX = (cols: Col[], x: number, w: number) => { let a = x; return cols.map(c => { const cx = a; a += c.w * w; return { x: cx, w: c.w * w, align: c.align ?? "left" as Align }; }); };
  const cellText = (c: Cell) => typeof c === "string" ? c : c.text ?? "";
  const hasSwatch = (c: Cell) => typeof c !== "string" && !!c.rgb;
  // Height of one table row: wrapped lines of its tallest cell.
  function rowHeight(cols: Col[], w: number, row: Cell[], size = 8.5, minH = 7.5) {
    const cx = colX(cols, 0, w);
    const n = Math.max(1, ...row.map((c, i) => wrap(cellText(c), cx[i].w - 5 - (hasSwatch(c) ? 9 : 0), size, "sans", typeof c !== "string" && !!c.bold).length));
    return Math.max(minH, n * lh(size) + 3.6);
  }
  // Cross-stitch-style table: black header bar, zebra rows, `highlight` rows in gold and bold. Returns the bottom y.
  function table(x: number, y: number, w: number, cols: Col[], rows: Cell[][], { size = 8.5, minH = 7.5, highlight = [] as number[], head = true } = {}) {
    const cx = colX(cols, x, w), at = (i: number, tw = 0) => cx[i].align === "center" ? cx[i].x + cx[i].w / 2 : cx[i].align === "right" ? cx[i].x + cx[i].w - 2.5 : cx[i].x + 2.5 + tw;
    if (head) { bar(x, y, w, 8.4); cols.forEach((c, i) => text(c.title, at(i), y + 5.5, { size: 8.5, bold: true, color: headInk, align: cx[i].align })); y += 8.4; }
    rows.forEach((row, r) => {
      const h = rowHeight(cols, w, row, size, minH), gold = highlight.includes(r);
      fill(gold ? rgbOf(look.gold) : r % 2 ? rgbOf(look.stripe) : WHITE, x, y, w, h);
      if (fable) rule(x, y + h, x + w, [207, 214, 226], 0.2);
      row.forEach((c, i) => {
        const sw = hasSwatch(c), bold = gold || (typeof c !== "string" && !!c.bold);
        if (sw) { const o = c as Exclude<Cell, string>; swatch(o.rgb!, cx[i].x + 2.5, y + (h - 6) / 2, 6.5, 6, o.sym); }
        const ls = wrap(cellText(c), cx[i].w - 5 - (sw ? 9 : 0), size, "sans", bold);
        if (ls.length && ls[0]) text(ls.join("\n"), at(i, sw ? 9 : 0), y + h / 2 - (ls.length - 1) * lh(size) / 2 + size * 0.13, { size, bold, align: cx[i].align });
      });
      y += h;
    });
    return y;
  }
  // Footer on every page, as on the cross-stitch PDF; call once at the end.
  function footers() {
    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      text(`© ${studio} - ${copyrightLine(shopBrand({ shopName: studio }).url)}`, M, ph() - 9, { size: 7.5 });
      text(`Page ${p} of ${pages}`, pw() - M, ph() - 9, { size: 7.5, align: "right" });
    }
  }
  // Brand line as on the cross-stitch cover: "SoraStitch" -> tracked "SORA STITCH".
  const brand = (y = 22) => text(brandLabel(studio), pw() / 2, y, { size: 26, font: "serif", align: "center", charSpace: 2.2, color: [29, 29, 27] });
  // Cover: brand, the design on a card, title and craft line, then the details table (`gold` = its highlighted row).
  // Fable: title top left, the design in the open space, a full-width table.
  function cover(title: string, sub: string, cols: Col[], rows: Cell[][], art: (x: number, y: number, w: number, h: number) => unknown, gold = 2) {
    bg();
    const most = CW * (fable ? 0.7 : 0.8), least = fable ? 18 : 14, tw = CW * (fable ? 1 : 0.84), tx = M + (CW - tw) / 2, th = 8.4 + rows.reduce((n, r) => n + rowHeight(cols, tw, r), 0), tableTop = H - 20 - th;
    let ts = fable ? 34 : 24, tl = wrap(title, most, ts, "serif");
    while (tl.length > 2 && ts > least) tl = wrap(title, most, --ts, "serif");
    const drop = (tl.length - 1) * ts * 0.3528 * 1.15;
    if (fable) {
      text(tl.join("\n"), M, 26, { size: ts, font: "serif" }); text(mark, W - M, 22, { size: 11, bold: true, align: "right" });
      text(sub, M, 33 + drop, { size: 11, color: rgbOf(look.soft) });
      art(M, 40 + drop, CW, tableTop - 8 - 40 - drop);
    } else {
      brand();
      const titleY = tableTop - 17 - drop;
      card(M - 2, 30, CW + 4, titleY - ts * 0.27 - 6 - 30);
      art(M + 4, 36, CW - 8, titleY - ts * 0.27 - 10 - 36);
      text(tl.join("\n"), pw() / 2, titleY, { size: ts, font: "serif", align: "center" });
      text(sub, pw() / 2, tableTop - 7, { size: 10.5, align: "center" });
    }
    table(tx, tableTop, tw, cols, rows, { highlight: [gold] });
  }
  return { doc, W, H, M, CW, text, width, wrap, lh, label, fill, rule, box, bg, card, bar, titledCard, swatch, arrow, checkbox, page, pw, ph, header, rowHeight, table, footers, cover, lead, headInk };
}
export type Kit = ReturnType<typeof createKit>;

// ---------- numbered chart (PDF) ----------
// Chart coordinates as printed: column 1 = left, row 1 = BOTTOM. `colour(col, row)` = RGB or null (blank).
export type ChartSpec = {
  width: number; height: number;
  colour: (col: number, row: number) => RGB | null;
  startsRight: (row: number) => boolean; // which edge each row begins on (its number + arrow go there)
  colNumber?: (col: number) => number; // printed column number (tapestry counts from the right edge)
  overlay?: (doc: jsPDF, x0: number, y0: number, c: number, tile: Tile) => void; // extra symbols (filet lacets/bars)
  symbol?: (col: number, row: number) => number | null; // chart symbol index per square (tapestry colours)
};
export type Tile = { x: number; row: number; w: number; h: number };
export function drawChart(kit: Kit, s: ChartSpec, t: Tile, x0: number, y0: number, c: number, { labels = true, rowEvery = 0, colEvery = 0, faded = false, symbols = true } = {}) {
  const { doc } = kit, top = s.height - (t.row + t.h - 1);
  // Runs of one colour per row become one rect (smaller, faster PDFs).
  for (let yy = 0; yy < t.h; yy++) {
    const row = s.height - top - yy;
    let start = 0, prev: RGB | null = null;
    for (let xx = 0; xx <= t.w; xx++) {
      const v = xx < t.w ? s.colour(t.x + xx, row) : null, same = v && prev && v[0] === prev[0] && v[1] === prev[1] && v[2] === prev[2];
      if (same) continue;
      if (prev) { const rgb: RGB = faded ? prev.map(k => Math.round(255 - (255 - k) * 0.3)) as RGB : prev; doc.setFillColor(...rgb); doc.rect(x0 + start * c, y0 + yy * c, (xx - start) * c, c, "F"); }
      start = xx; prev = v;
    }
  }
  // Symbols tell close colours apart (as on the cross-stitch chart); skipped when squares are too small to read.
  if (s.symbol && symbols && !faded && c >= 2.2) for (let yy = 0; yy < t.h; yy++) for (let xx = 0; xx < t.w; xx++) {
    const row = s.height - top - yy, v = s.symbol(t.x + xx, row), rgb = s.colour(t.x + xx, row);
    if (v !== null && rgb) drawPdfSymbol(doc, v, x0 + (xx + 0.5) * c, y0 + (yy + 0.5) * c, c, lum(rgb) < 140);
  }
  const minor = Math.min(0.12, Math.max(0.04, c * 0.035)), mid = Math.min(0.28, Math.max(0.1, c * 0.07)), major = Math.min(0.45, Math.max(0.16, c * 0.1));
  const line = (heavy: 0 | 1 | 2, x1: number, y1: number, x2: number, y2: number) => { doc.setDrawColor(...([[178, 178, 172], [120, 120, 114], [55, 55, 52]][heavy] as RGB)); doc.setLineWidth([minor, mid, major][heavy]); doc.line(x1, y1, x2, y2); };
  // Light grid, medium every 5, heavy every 10 (counted from column 1 / row 1).
  const weight = (n: number): 0 | 1 | 2 => n % 10 === 0 ? 2 : n % 5 === 0 ? 1 : 0;
  for (const pass of [0, 1, 2]) {
    for (let xx = 0; xx <= t.w; xx++) { const k = weight(t.x - 1 + xx); if (k === pass) line(k, x0 + xx * c, y0, x0 + xx * c, y0 + t.h * c); }
    for (let yy = 0; yy <= t.h; yy++) { const k = weight(t.row - 1 + t.h - yy); if (k === pass) line(k, x0, y0 + yy * c, x0 + t.w * c, y0 + yy * c); }
  }
  doc.setDrawColor(40, 40, 38); doc.setLineWidth(major); doc.rect(x0, y0, t.w * c, t.h * c);
  s.overlay?.(doc, x0, y0, c, t);
  if (!labels) return;
  // Every row when there is room; otherwise row 1, the first and last of the part, and pairs (10 & 11, 20 & 21...)
  // so both edges keep numbers (odd rows start on one side, even rows on the other).
  const size = Math.max(4.2, Math.min(7.5, c * 1.45)), re = rowEvery || (c >= 2.6 ? 1 : c >= 1.3 ? 5 : 10), ce = colEvery || (c >= 2.2 ? 5 : 10);
  for (let row = t.row; row < t.row + t.h; row++) {
    if (re > 1 && row !== 1 && row % re > 1 && row !== t.row && row !== t.row + t.h - 1) continue;
    const y = y0 + (t.row + t.h - 1 - row + 0.5) * c, right = s.startsRight(row), al = size * 1.25;
    // The row's number with an arrow pointing the way it is worked, on the side where it starts.
    if (right) { kit.text(String(row), x0 + t.w * c + 1.6 + al + 1, y + size * 0.13, { size, bold: true }); kit.arrow(x0 + t.w * c + 1.4 + al, y, x0 + t.w * c + 1.4, INK, size * 0.11, 0.18); }
    else { kit.text(String(row), x0 - 1.6 - al - 1, y + size * 0.13, { size, bold: true, align: "right" }); kit.arrow(x0 - 1.4 - al, y, x0 - 1.4, INK, size * 0.11, 0.18); }
  }
  const cn = s.colNumber ?? (col => col);
  for (let col = t.x; col < t.x + t.w; col++) {
    const n = cn(col);
    // 1, every 5 (or 10), and the part's edge columns unless that would crowd a neighbouring label.
    const edge = col === t.x || col === t.x + t.w - 1, gap = Math.min(n % ce, ce - n % ce);
    if (n !== 1 && n % ce && !(edge && gap >= 2)) continue;
    kit.text(String(n), x0 + (col - t.x + 0.5) * c, y0 + t.h * c + 2 + size * 0.35, { size, color: [70, 70, 66], align: "center" });
    kit.text(String(n), x0 + (col - t.x + 0.5) * c, y0 - 1.5, { size: size * 0.85, color: MUTED, align: "center" });
  }
}

// Sections for the enlarged working charts. Section 1 = bottom-right (where row 1 starts), then right to left, then up.
export function planSections(width: number, height: number, area: { w: number; h: number }, minCell = 4.2, maxCell = 6.5) {
  const cols = Math.max(1, Math.floor(area.w / minCell)), rows = Math.max(1, Math.floor(area.h / minCell));
  const across = Math.ceil(width / cols), down = Math.ceil(height / rows), tw = Math.ceil(width / across), th = Math.ceil(height / down);
  const tiles: (Tile & { n: number; gx: number; gy: number })[] = [];
  for (let r = 0; r < down; r++) for (let k = 0; k < across; k++) {
    const gx = across - 1 - k, x = gx * tw + 1, row = r * th + 1;
    if (x > width || row > height) continue;
    tiles.push({ n: tiles.length + 1, gx, gy: r, x, row, w: Math.min(tw, width - x + 1), h: Math.min(th, height - row + 1) });
  }
  return { tiles, across, down, cell: Math.min(maxCell, area.w / tw, area.h / th) };
}
// Little section locator: the sections as a grid (top row = top of the chart), `current` dark.
export function sectionMap(kit: Kit, plan: ReturnType<typeof planSections>, x: number, y: number, current: number, cell = 8.5) {
  const gap = 1.2;
  for (const t of plan.tiles) {
    const bx = x + t.gx * (cell + gap), by = y + (plan.down - 1 - t.gy) * (cell + gap), on = t.n === current;
    kit.fill(on ? INK : WHITE, bx, by, cell, cell); kit.box(bx, by, cell, cell, on ? INK : FAINT, 0.25);
    kit.text(String(t.n), bx + cell / 2, by + cell * 0.52, { size: Math.min(9, cell * 0.9), bold: true, color: on ? WHITE : [90, 90, 86], align: "center" });
    if (cell >= 8) kit.text("SECTION", bx + cell / 2, by + cell * 0.82, { size: 3.4, color: on ? WHITE : MUTED, align: "center" });
  }
  return { w: plan.across * (cell + gap) - gap, h: plan.down * (cell + gap) - gap };
}
// Fits a run of rows to pages: returns groups of row numbers so each group's rendered height fits `avail`.
export function paginate<T>(items: T[], height: (item: T) => number, firstAvail: number, avail: number): T[][] {
  const pages: T[][] = []; let cur: T[] = [], used = 0, cap = firstAvail;
  for (const it of items) {
    const h = height(it);
    if (cur.length && used + h > cap) { pages.push(cur); cur = []; used = 0; cap = avail; }
    cur.push(it); used += h;
  }
  if (cur.length) pages.push(cur);
  return pages;
}
// File-name stem for a product: "Luna Moth Celestial Filet Crochet Pattern" → "luna-moth-celestial" (the file names
// then add "-filet-a4.pdf" etc., as in the reference set).
export const productSlug = (title: string, fallback: string) => title.replace(/\s+(filet\s+|tapestry\s+)?(crochet\s+)?(tapestry\s+)?(pattern|chart)s?\s*$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || fallback;
