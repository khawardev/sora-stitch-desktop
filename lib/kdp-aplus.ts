// Amazon A+ content images for a KDP pattern book (1940 × 1200, twice the 970 × 600 module): split panels joined by a
// cross-stitch pixel seam, open-book spreads of real interior pages, page cards and chart close-ups, in the book's
// accent colour with Inter for copy and the Sora Pixel stitch lettering for display lines. The caller supplies already-loaded images.
import type { Pattern } from "./types";
import { hoopInches, stitchedCanvas, usedThreads } from "./kdp";
import { INTER_BOLD, INTER_REGULAR } from "./fonts-inter";
import { loadCanvasFonts } from "./canvas-fonts";
import { drawDisplay, loadMockupTextures } from "./mockup";

type Img = CanvasImageSource & { width: number; height: number };
const W = 1940, H = 1200;
const SANS = "'Book Inter', Inter, 'Helvetica Neue', Arial, sans-serif", SERIF = "'Sora Pixel', monospace";
const INK = "#1d1d1b", NIGHT = "#202326", PAPER = "#e6e5e1";

function canvas(w: number, h: number) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  return [c, c.getContext("2d")!] as const;
}
const contain = (iw: number, ih: number, x: number, y: number, w: number, h: number) => { const s = Math.min(w / iw, h / ih); return [x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s] as const; };

// Rows alternate n and n-1 cells (staggered like brickwork); picks the n giving the largest cells for `count` designs.
export function collectionGrid(count: number, w = W, h = H, pad = 24) {
  let best = { cols: 1, rows: count, size: 0 };
  for (let cols = 2; cols <= 40; cols++) {
    let rows = 0, fit = 0;
    while (fit < count) fit += rows++ % 2 ? cols - 1 : cols;
    const size = Math.min((w - pad * 2) / cols, (h - pad * 2) / rows);
    if (size > best.size) best = { cols, rows, size };
  }
  const { cols, rows, size } = best, cells: { x: number; y: number }[] = [], top = (h - rows * size) / 2;
  for (let r = 0, i = 0; i < count; r++) {
    const n = Math.min(r % 2 ? cols - 1 : cols, count - i), left = (w - n * size) / 2;
    for (let k = 0; k < n; k++, i++) cells.push({ x: left + k * size, y: top + r * size });
  }
  return { size, cells };
}

export function collectionImage(patterns: Pattern[]) {
  const [c, ctx] = canvas(W, H), { size, cells } = collectionGrid(patterns.length);
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  const lw = Math.max(2, size * .02);
  cells.forEach(({ x, y }, i) => {
    // Stitched look (real X stitches on transparent fabric), rendered at about 2 px per screen pixel for crisp downscaling.
    const p = patterns[i], inset = size * .1, d = stitchedCanvas(p, true, Math.max(6, Math.ceil(size * 1.6 / Math.max(p.width, p.height))));
    ctx.drawImage(d, ...contain(d.width, d.height, x + inset, y + inset, size - inset * 2, size - inset * 2));
    ctx.strokeStyle = "#111"; ctx.lineWidth = lw; ctx.strokeRect(x, y, size, size);
  });
  return c;
}

// ---------- Pieces ----------
const hexRgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
// Text colour that reads on `hex`: white on dark fills, ink on light ones.
const onColour = (hex: string) => { const [r, g, b] = hexRgb(hex); return .299 * r + .587 * g + .114 * b > 150 ? INK : "#fff"; };

function shadowed(ctx: CanvasRenderingContext2D, draw: () => void, blur = 40, dx = 12, dy = 20, alpha = .45) {
  ctx.save(); ctx.shadowColor = `rgba(0,0,0,${alpha})`; ctx.shadowBlur = blur; ctx.shadowOffsetX = dx; ctx.shadowOffsetY = dy; draw(); ctx.restore();
}
// Two panels split at x, the left one stepping into the right with pixel diamonds (one stitch = q px), like a
// cross-stitched edge.
function panels(ctx: CanvasRenderingContext2D, x: number, left: string, right: string, q = 14) {
  ctx.fillStyle = right; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = left; ctx.fillRect(0, 0, x, H);
  for (let y = q * 2, k = 0; y < H; y += q * 6, k++) {
    // A filled diamond (rows -2..2 at depth 0, -1..1 at depth 1, 0 at depth 2) and a lone stitch between diamonds.
    for (const [dx, dy] of [[0, -2], [0, -1], [0, 0], [0, 1], [0, 2], [1, -1], [1, 0], [1, 1], [2, 0]]) ctx.fillRect(x + dx * q, y + dy * q, q, q);
    ctx.fillRect(x + q * 4 * (k % 2), y + q * 3, q, q);
  }
}
// One line of text; with `max` its font shrinks (by its px size) until the line fits that width.
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, colour: string, o: { align?: CanvasTextAlign; spacing?: number; max?: number } = {}) {
  ctx.font = font; ctx.fillStyle = colour; ctx.textAlign = o.align ?? "left"; ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = `${o.spacing ?? 0}px`;
  for (let px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? "0"); o.max && px > 12 && ctx.measureText(s).width > o.max; px--) ctx.font = font.replace(/\d+(?:\.\d+)?px/, `${px - 1}px`);
  ctx.fillText(s, x, y); ctx.letterSpacing = "0px";
}
// Square bullets with one line each; returns the y after the list.
function bullets(ctx: CanvasRenderingContext2D, items: string[], x: number, y: number, size: number, colour: string, mark: string, max = Infinity) {
  items.forEach((s, i) => {
    const yy = y + i * size * 1.55;
    ctx.fillStyle = mark; ctx.fillRect(x, yy - size * .52, size * .3, size * .3);
    text(ctx, s, x + size * .75, yy, `500 ${size}px ${SANS}`, colour, { max: max - size * .75 });
  });
  return y + items.length * size * 1.55;
}
// An open book lying slightly turned: two pages, a page block under them, gutter shading and a soft shadow. Pages are
// `ph` tall, less if the spread would be wider than `maxW`.
function openBook(ctx: CanvasRenderingContext2D, left: Img, right: Img, cx: number, cy: number, ph: number, maxW: number, angle = -.03) {
  ph = Math.min(ph, maxW / 2 * left.height / left.width);
  const pw = ph * left.width / left.height;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle);
  shadowed(ctx, () => { ctx.fillStyle = "#d8d6d0"; ctx.fillRect(-pw - 10, -ph / 2 + 4, pw * 2 + 20, ph + 12); }, 60, 18, 30, .5);
  ctx.fillStyle = "#c9c6be"; ctx.fillRect(-pw - 6, -ph / 2 + 2, pw * 2 + 12, ph + 8);
  ctx.drawImage(left, -pw, -ph / 2, pw, ph); ctx.drawImage(right, 0, -ph / 2, pw, ph);
  const g = ctx.createLinearGradient(-pw * .14, 0, pw * .14, 0);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(.47, "rgba(0,0,0,.2)"); g.addColorStop(.5, "rgba(0,0,0,.32)"); g.addColorStop(.53, "rgba(0,0,0,.2)"); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(-pw * .14, -ph / 2, pw * .28, ph);
  // Pages curl up a little at the outer edges.
  for (const [x0, x1] of [[-pw, -pw + 40], [pw, pw - 40]]) {
    const e = ctx.createLinearGradient(x0, 0, x1, 0); e.addColorStop(0, "rgba(0,0,0,.12)"); e.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = e; ctx.fillRect(Math.min(x0, x1), -ph / 2, 40, ph);
  }
  ctx.restore();
}
// A single loose page with a shadow, centred on (cx, cy).
function pageCard(ctx: CanvasRenderingContext2D, page: Img, cx: number, cy: number, w: number, angle = 0) {
  const h = w * page.height / page.width;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle);
  shadowed(ctx, () => { ctx.fillStyle = "#fff"; ctx.fillRect(-w / 2, -h / 2, w, h); }, 30, 8, 14, .35);
  ctx.drawImage(page, -w / 2, -h / 2, w, h);
  ctx.restore();
}
// A round magnifier on part of a page (source square at sx, sy of side s, in fractions of the page).
function zoom(ctx: CanvasRenderingContext2D, page: Img, sx: number, sy: number, s: number, cx: number, cy: number, r: number, ring: string) {
  const side = s * page.width;
  shadowed(ctx, () => { ctx.beginPath(); ctx.arc(cx, cy, r + 12, 0, Math.PI * 2); ctx.fillStyle = ring; ctx.fill(); }, 30, 6, 12, .4);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = "#fff"; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.drawImage(page, sx * page.width, sy * page.height, side, side, cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
}
// The front cover standing up: shadow, a light catch along the spine edge.
export function standingCover(ctx: CanvasRenderingContext2D, cover: Img, cx: number, cy: number, h: number, angle = -.03) {
  const w = h * cover.width / cover.height;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(angle);
  shadowed(ctx, () => ctx.drawImage(cover, -w / 2, -h / 2, w, h), 60, 24, 34, .55);
  const spine = ctx.createLinearGradient(-w / 2, 0, -w / 2 + 34, 0);
  spine.addColorStop(0, "rgba(255,255,255,.3)"); spine.addColorStop(.4, "rgba(0,0,0,.2)"); spine.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = spine; ctx.fillRect(-w / 2, -h / 2, 34, h);
  ctx.restore();
}

// A double-headed arrow from x1 to x2 at y with a label in a gap in the middle, like a size callout.
function sizeArrow(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, label: string, colour: string) {
  ctx.font = `600 110px ${SERIF}`; const gap = ctx.measureText(label).width / 2 + 34, cx = (x1 + x2) / 2, head = 46, t = 26;
  ctx.fillStyle = colour;
  for (const [a, b, dir] of [[x1, cx - gap, -1], [x2, cx + gap, 1]] as const) {
    ctx.fillRect(Math.min(a, b) + (dir < 0 ? head * .9 : 0), y - t / 2, Math.abs(b - a) - head * .9, t);
    ctx.beginPath(); ctx.moveTo(a, y); ctx.lineTo(a - dir * head * 1.3, y - head); ctx.lineTo(a - dir * head * 1.3, y + head); ctx.closePath(); ctx.fill();
  }
  text(ctx, label, cx, y + 38, `600 110px ${SERIF}`, colour, { align: "center" });
}

// ---------- The set ----------
// `pages[i]`: design i's chart page and specifications page, rendered (the first three designs, repeated if fewer).
export type AplusBook = { patterns: Pattern[]; cover: Img; accent: string; pages: { chart: Img; spec: Img }[]; hasLinks: boolean };

let fonts: Promise<void> | null = null;
function loadFonts() {
  fonts ??= Promise.all([
    loadCanvasFonts(),
    ...([[INTER_REGULAR, "400 500"], [INTER_BOLD, "600 900"]] as const).map(([data, weight]) =>
      new FontFace("Book Inter", `url(data:font/ttf;base64,${data})`, { weight }).load().then(f => { document.fonts.add(f); })),
    new FontFace("Book Inter", `url(data:font/ttf;base64,${INTER_BOLD})`, { weight: "600 900", style: "italic" }).load().then(f => { document.fonts.add(f); }),
    new FontFace("Sora Pixel", "url(/fonts/SoraPixel.ttf)", { weight: "100 900" }).load().then(f => { document.fonts.add(f); }),
  ]).then(() => undefined, () => { fonts = null; });
  return fonts;
}

// Size levels by the longer side in stitches.
export function sizeLevels(patterns: Pattern[]) {
  const side = (p: Pattern) => Math.max(p.width, p.height);
  return { small: patterns.filter(p => side(p) <= 50).length, medium: patterns.filter(p => side(p) > 50 && side(p) <= 100).length, large: patterns.filter(p => side(p) > 100).length };
}

export async function aplusImages(b: AplusBook): Promise<[string, HTMLCanvasElement][]> {
  await Promise.all([loadFonts(), loadMockupTextures()]);
  const n = b.patterns.length, acc = b.accent, onAcc = onColour(acc), page = (i: number) => b.pages[i % b.pages.length];
  const threads = new Set(b.patterns.flatMap(p => usedThreads(p).map(i => p.palette[i].code))).size;
  const out: [string, HTMLCanvasElement][] = [];

  // 1. Cover: the front standing on an accent panel; three page cards and the design count beside it.
  {
    const [c, ctx] = canvas(W, H);
    panels(ctx, 860, acc, PAPER);
    standingCover(ctx, b.cover, 430, 600, 960);
    pageCard(ctx, page(0).spec, 1140, 480, 400, -.05); pageCard(ctx, page(1).chart, 1700, 490, 400, .05); pageCard(ctx, page(0).chart, 1420, 450, 400, .01);
    // A light accent (e.g. a cream cover's own tone) vanishes on the paper side, so the count falls back to ink.
    const count = onAcc === "#fff" ? acc : INK;
    text(ctx, String(n), 990, 1080, `600 210px ${SERIF}`, count);
    ctx.font = `600 210px ${SERIF}`; const nw = ctx.measureText(String(n)).width;
    text(ctx, n === 1 ? "Design" : "Designs", 1010 + nw, 1076, `700 84px ${SANS}`, count, { max: 1880 - 1010 - nw });
    out.push(["cover", c]);
  }
  // 2. Inside this book: the contents list on the accent panel with a big stitched design, an open spread beside it.
  {
    const [c, ctx] = canvas(W, H);
    panels(ctx, 780, acc, PAPER);
    text(ctx, "INSIDE THIS BOOK", 90, 170, `italic 800 70px ${SANS}`, onAcc, { spacing: 2, max: 620 });
    const end = bullets(ctx, [`${n} cross-stitch pattern${n === 1 ? "" : "s"}`, "Full-colour charts", "DMC colour & symbol keys", "Stitch counts", "Finished size information", "Step-by-step stitching guide"], 96, 280, 42, onAcc, onAcc, 620);
    const art = stitchedCanvas(b.patterns[0], true, 12), box = H - end - 50;
    if (box > 180) ctx.drawImage(art, ...contain(art.width, art.height, 90, end + 10, 560, box));
    openBook(ctx, page(0).spec, page(0).chart, 1370, 610, 900, 1040, -.035);
    out.push(["inside", c]);
  }
  // 3. Page spreads: four loose pages on paper, a pixel seam, an open spread on a dark ground.
  {
    const [c, ctx] = canvas(W, H);
    panels(ctx, 760, PAPER, NIGHT);
    pageCard(ctx, page(1).spec, 200, 310, 345, -.03); pageCard(ctx, page(1).chart, 535, 330, 345, .03);
    pageCard(ctx, page(2).chart, 205, 880, 345, .02); pageCard(ctx, page(2).spec, 540, 895, 345, -.03);
    openBook(ctx, page(2).spec, page(2).chart, 1360, 600, 980, 1060, .015);
    out.push(["pages", c]);
  }
  // 4. Levels by size: an open spread on paper, the size levels and thread count on a dark panel.
  {
    const [c, ctx] = canvas(W, H);
    panels(ctx, 1080, PAPER, NIGHT);
    openBook(ctx, page(1).chart, page(1).spec, 540, 470, 760, 960, -.02);
    const lv = sizeLevels(b.patterns), rows = ([["small", lv.small], ["medium", lv.medium], ["large", lv.large]] as const).filter(([, k]) => k);
    text(ctx, "Levels by size:", 1190, 280, `600 110px ${SERIF}`, "#fff", { max: 700 });
    rows.forEach(([name, k], i) => text(ctx, `${k} ${name}`, 1196, 420 + i * 100, `500 74px ${SANS}`, "#fff"));
    ["Small: up to 50 stitches", "Medium: 51 to 100 stitches", "Large: over 100 stitches"].forEach((s, i) => text(ctx, s, 1196, 470 + rows.length * 100 + i * 46, `400 32px ${SANS}`, "rgba(255,255,255,.7)"));
    text(ctx, b.hasLinks ? "DIGITAL PATTERNS INCLUDED" : `${threads} DMC COLOURS`, 80, 1010, `700 50px ${SANS}`, INK, { spacing: 2, max: 940 });
    text(ctx, b.hasLinks ? "Scan the QR code inside the book to download each design." : "Every thread listed with its symbol and stitch count.", 80, 1080, `400 36px ${SANS}`, INK, { max: 940 });
    out.push(["levels", c]);
  }
  // 5. Scan · download · stitch (only when designs have download links): two chart close-ups on the dark panel.
  if (b.hasLinks) {
    const [c, ctx] = canvas(W, H);
    panels(ctx, 760, NIGHT, acc);
    text(ctx, "SCAN • DOWNLOAD • STITCH", 80, 160, `italic 800 54px ${SANS}`, "#fff", { spacing: 1, max: 620 });
    ["Every design includes a QR code", "that opens its download page", "with the pattern as a PDF:"].forEach((s, i) => text(ctx, s, 80, 260 + i * 60, `500 44px ${SANS}`, "#fff", { max: 620 }));
    bullets(ctx, ["PRINTABLE CHARTS", "COLOUR & SYMBOLS", "PRINT AT ANY SIZE"], 86, 500, 40, "#fff", acc, 620);
    zoom(ctx, page(0).chart, .2, .22, .26, 240, 890, 190, acc); zoom(ctx, page(1).chart, .3, .3, .2, 560, 1020, 150, "#fff");
    openBook(ctx, page(0).spec, page(0).chart, 1360, 610, 960, 1060, .02);
    out.push(["scan", c]);
  }
  // 6. On display: the first design framed and in a hoop, each with its size under it.
  {
    const [c, ctx] = canvas(W, H), p = b.patterns[0];
    ctx.fillStyle = acc; ctx.fillRect(0, 0, W, H);
    const inch = (v: number) => `${Number((v / 14).toFixed(1))}″`;
    const hoopIn = hoopInches(p); // the hoop the design's spec page recommends
    const items: [ "frame" | "hoop", string][] = [["frame", p.width === p.height ? inch(p.width) : `${inch(p.width)} × ${inch(p.height)}`], ...(hoopIn ? [["hoop", `${hoopIn}″`] as ["hoop", string]] : [])];
    const slot = W / items.length, size = 760;
    items.forEach(([kind, label], i) => {
      const cx = slot * (i + .5);
      drawDisplay(ctx, p, kind, cx, 470, size);
      sizeArrow(ctx, cx - size / 2, cx + size / 2, 1035, label, onAcc);
    });
    out.push(["display", c]);
  }
  out.push(["collection", collectionImage(b.patterns)]);
  return out;
}
