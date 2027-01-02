// Etsy listing images for a tapestry crochet pattern, in the same SoraStitch infographic look as the cross-stitch
// listing (frame, white cards, tracked labels): what's included, finished size, a clean
// preview, three ways to follow the pattern and how the order works. Plus the clean preview image on its own (no grid,
// numbers, title or legend). Everything is drawn from the chart, so the images show exactly the stitches sold.
import { bar, card, frame, label, orderGuide, pill, setTheme, tracked } from "./listing-graphics";
import { createGrid } from "./listing-grid";
import { allRows, complexity, runsText, tapestryStats, type TapestryPattern } from "./tapestry";
import { brand } from "./brand";

export const TAPESTRY_LISTING = [
  { id: "info-included", label: "What's included" },
  { id: "info-sizes", label: "Finished size and yarn" },
  { id: "info-preview", label: "Pattern preview" },
  { id: "info-follow", label: "Three ways to follow" },
  { id: "info-order-download", label: "How your order works" },
] as const;
export type TapestryListingId = (typeof TAPESTRY_LISTING)[number]["id"];
// "01-wall-mockup.jpg": numbered in Etsy photo order.
export const tapestryListingName = (i: number) => `${String(i + 1).padStart(2, "0")}-${TAPESTRY_LISTING[i].id}`;

// The shop's look (brand.ts), set by each renderer before drawing.
let SANS = "Manrope, sans-serif", INK = "#1d1d1b", SOFT = "#55554f", STRIPE = "#f6f6f4";
const useShop = (shop: string) => { const t = setTheme(shop); ({ sans: SANS, ink: INK, soft: SOFT, stripe: STRIPE } = t); return t; };
type Box = { x: number; y: number; w: number; h: number };
const newCanvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const ctx = c.getContext("2d"); if (!ctx) throw new Error("Images aren't supported here."); ctx.imageSmoothingEnabled = true; return { c, ctx }; };
const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
// The finished panel's proportions: a stitch is 1/spi wide and 1/rpi tall.
const panelAspect = (p: TapestryPattern) => (p.width / p.gauge.stitchesPerInch) / (p.height / p.gauge.rowsPerInch);
const fit = (aspect: number, b: Box): Box => { const w = Math.min(b.w, b.h * aspect), h = w / aspect; return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h }; };

// One single crochet: a plump "V" of two yarn legs that fills its square and tucks under the row above.
function crochetTile(hex: string, size: number) {
  const { c, ctx } = newCanvas(size, size), n = parseInt(hex.slice(1), 16), dark = lum(hex) < 60;
  const shade = (k: number, add = 0) => `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * k + add)))).join()})`;
  ctx.fillStyle = shade(0.7); ctx.fillRect(0, 0, size, size); ctx.lineCap = "round"; ctx.scale(size, size);
  // Drawn for the rows above and below too, so the legs run on from tile to tile.
  for (const dy of [-1, 0, 1]) for (const side of [-1, 1]) for (const [width, colour, off] of [[0.44, shade(0.86), 0], [0.34, shade(1, dark ? 8 : 0), 0], [0.08, shade(1.08, dark ? 34 : 16), -0.07]] as const) {
    ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.beginPath();
    ctx.moveTo(0.5 + side * 0.3 + off, dy + 0.02); ctx.quadraticCurveTo(0.5 + side * 0.27 + off, dy + 0.55, 0.5 + side * 0.1 + off, dy + 0.92); ctx.stroke();
  }
  return c;
}
// The whole piece in crocheted stitches, drawn large and scaled down where it is used.
export function crochetedPanel(p: TapestryPattern): HTMLCanvasElement {
  const cell = Math.max(6, Math.min(20, Math.floor(2400 / Math.max(p.width, p.height)))), { c, ctx } = newCanvas(p.width * cell, p.height * cell), tiles = p.palette.map(y => crochetTile(y.hex, cell * 3));
  ctx.imageSmoothingQuality = "high";
  p.cells.forEach((v, i) => ctx.drawImage(tiles[v], (i % p.width) * cell, Math.floor(i / p.width) * cell, cell, cell));
  return c;
}
// Every stitch as a coloured cell, or the crocheted piece (`stitched`).
function drawPanel(ctx: CanvasRenderingContext2D, p: TapestryPattern, b: Box, stitched = false) {
  if (stitched) { ctx.imageSmoothingQuality = "high"; ctx.drawImage(crochetedPanel(p), b.x, b.y, b.w, b.h); return; }
  const cw = b.w / p.width, ch = b.h / p.height;
  for (let i = 0; i < p.cells.length; i++) { ctx.fillStyle = p.palette[p.cells[i]].hex; ctx.fillRect(b.x + (i % p.width) * cw, b.y + Math.floor(i / p.width) * ch, cw + 0.6, ch + 0.6); }
}
// Chart look: square cells, light grid, darker every 10 stitches counted from the bottom-right (row 1, stitch 1).
function drawGrid(ctx: CanvasRenderingContext2D, p: TapestryPattern, r: { x: number; y: number; w: number; h: number }, b: Box) {
  const c = Math.min(b.w / r.w, b.h / r.h), x0 = b.x + (b.w - r.w * c) / 2, y0 = b.y + (b.h - r.h * c) / 2;
  for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) { ctx.fillStyle = p.palette[p.cells[(r.y + j) * p.width + r.x + i]].hex; ctx.fillRect(x0 + i * c, y0 + j * c, c + 0.5, c + 0.5); }
  for (const heavy of [false, true]) {
    ctx.strokeStyle = heavy ? "rgba(40,40,38,0.85)" : "rgba(120,120,114,0.55)"; ctx.lineWidth = heavy ? Math.max(1, c * 0.1) : Math.max(0.5, c * 0.04); ctx.beginPath();
    for (let i = 0; i <= r.w; i++) if (((p.width - r.x - i) % 10 === 0) === heavy) { ctx.moveTo(x0 + i * c, y0); ctx.lineTo(x0 + i * c, y0 + r.h * c); }
    for (let j = 0; j <= r.h; j++) if (((p.height - r.y - j) % 10 === 0) === heavy) { ctx.moveTo(x0, y0 + j * c); ctx.lineTo(x0 + r.w * c, y0 + j * c); }
    ctx.stroke();
  }
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, c * 0.12); ctx.strokeRect(x0, y0, r.w * c, r.h * c);
}
// The busiest window (most colour changes): the close-ups show real detail, not plain background.
function busyWindow(p: TapestryPattern, w: number, h: number) {
  w = Math.min(w, p.width); h = Math.min(h, p.height);
  let best = { x: 0, y: 0, w, h }, score = -1;
  for (let y = 0; y + h <= p.height; y += Math.max(1, h >> 2)) for (let x = 0; x + w <= p.width; x += Math.max(1, w >> 2)) {
    let n = 0; for (let j = y; j < y + h; j++) for (let i = x + 1; i < x + w; i++) if (p.cells[j * p.width + i] !== p.cells[j * p.width + i - 1]) n++;
    if (n > score) { score = n; best = { x, y, w, h }; }
  }
  return best;
}
// Rows with the most colour changes, in working order, for the colour-block and written-row samples.
const sampleRows = (p: TapestryPattern, n: number) => { const rows = allRows(p), best = rows.reduce((a, r) => (r.runs.length > a.runs.length ? r : a), rows[0]); const i = Math.max(0, Math.min(rows.length - n, best.row - 1 - Math.floor(n / 2))); return rows.slice(i, i + n); };
function drawBlocks(ctx: CanvasRenderingContext2D, p: TapestryPattern, b: Box, n = 6) {
  const rows = sampleRows(p, n), rh = b.h / rows.length, bh = rh * 0.62, fs = bh * 0.5;
  rows.forEach((r, k) => {
    const y = b.y + k * rh + (rh - bh) / 2;
    ctx.fillStyle = INK; ctx.font = `700 ${fs}px ${SANS}`; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(`Row ${r.row}`, b.x, y + bh / 2);
    let x = b.x + fs * 4.2;
    for (const run of r.runs) {
      ctx.font = `700 ${fs * 0.9}px ${SANS}`; const w = Math.max(bh, ctx.measureText(String(run.count)).width + bh * 0.5);
      if (x + w > b.x + b.w) break;
      const hex = p.palette[run.colour].hex; ctx.fillStyle = hex; ctx.fillRect(x, y, w, bh); ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 1; ctx.strokeRect(x, y, w, bh);
      ctx.fillStyle = lum(hex) < 120 ? "#ffffff" : INK; ctx.textAlign = "center"; ctx.fillText(String(run.count), x + w / 2, y + bh / 2 + 1); x += w + bh * 0.18;
    }
  });
}
function drawWritten(ctx: CanvasRenderingContext2D, p: TapestryPattern, b: Box, n = 5) {
  const rows = sampleRows(p, n), rh = b.h / rows.length, fs = rh * 0.24;
  rows.forEach((r, k) => {
    const y = b.y + k * rh;
    ctx.fillStyle = INK; ctx.font = `700 ${fs}px ${SANS}`; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillText(`Row ${r.row} (${r.side})`, b.x, y);
    ctx.font = `400 ${fs * 0.92}px ${SANS}`; ctx.fillStyle = SOFT;
    const words = runsText(p, r.runs).split(" "), lines: string[] = [""];
    for (const w of words) { const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w; if (ctx.measureText(t).width > b.w && lines[lines.length - 1]) { if (lines.length === 2) { while (ctx.measureText(`${lines[1]} …`).width > b.w) lines[1] = lines[1].slice(0, lines[1].lastIndexOf(" ")); lines[1] += " …"; break; } lines.push(w); } else lines[lines.length - 1] = t; }
    lines.forEach((l, i) => ctx.fillText(l, b.x, y + fs * 1.35 + i * fs * 1.2));
  });
}
function table(ctx: CanvasRenderingContext2D, rows: [string, string][], b: Box) {
  const rh = b.h / rows.length, fs = rh * 0.34;
  rows.forEach(([a, v], k) => {
    const y = b.y + k * rh;
    ctx.fillStyle = k % 2 ? "#ffffff" : STRIPE; ctx.fillRect(b.x, y, b.w, rh);
    ctx.fillStyle = INK; ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.font = `700 ${fs}px ${SANS}`; ctx.fillText(a, b.x + fs * 0.8, y + rh / 2);
    ctx.font = `500 ${fs}px ${SANS}`; let t = v; while (t.length > 4 && ctx.measureText(t).width > b.w * 0.62 - fs) t = t.slice(0, -2).trimEnd() + "…";
    ctx.fillText(t, b.x + b.w * 0.36, y + rh / 2);
  });
  ctx.strokeStyle = "rgba(0,0,0,0.12)"; ctx.lineWidth = 1; ctx.strokeRect(b.x, b.y, b.w, b.h);
}

// The clean preview: just the stitches at the finished panel's proportions. No grid, numbers, title or legend.
export function tapestryCleanPreview(p: TapestryPattern, longSide = 2000): HTMLCanvasElement {
  const a = panelAspect(p), w = Math.round(a >= 1 ? longSide : longSide * a), h = Math.round(a >= 1 ? longSide / a : longSide), { c, ctx } = newCanvas(w, h);
  // One pixel per stitch, scaled up unsmoothed: crisp edges with no seams between cells.
  const one = newCanvas(p.width, p.height); drawPanel(one.ctx, p, { x: 0, y: 0, w: p.width, h: p.height });
  ctx.imageSmoothingEnabled = false; ctx.drawImage(one.c, 0, 0, w, h);
  return c;
}

// Fable & Row's versions (listing-grid.ts).
function gridListing(ctx: CanvasRenderingContext2D, p: TapestryPattern, id: TapestryListingId, S: number, shop: string, look: ReturnType<typeof useShop>) {
  const grid = createGrid(ctx, S, look, shop), s = tapestryStats(p), aspect = panelAspect(p), n = p.palette.length, whole = { x: 0, y: 0, w: p.width, h: p.height };
  const art = (cx: CanvasRenderingContext2D, b: Box) => drawPanel(cx, p, fit(aspect, b), true), inch = (v: number) => +v.toFixed(1);
  if (id === "info-preview") return grid.preview(art, p.title, [`${p.width} stitches × ${p.height} rows`, `${n} yarn color${n === 1 ? "" : "s"}`, `${inch(s.inches.width)} × ${inch(s.inches.height)} in finished`]);
  if (id === "info-sizes") return grid.facts([`${inch(s.inches.width)} × ${inch(s.inches.height)} in`, `${s.cm.width.toFixed(0)} × ${s.cm.height.toFixed(0)} cm, panel only`], art, [[
    ["Chart", `${p.width} stitches × ${p.height} rows`], ["Stitches", `${s.stitches.toLocaleString("en-US")} single crochet`], ["Gauge", `${p.gauge.stitchesPerInch} sc × ${p.gauge.rowsPerInch} rows per inch`],
    ["Hook", p.gauge.hook ? `${p.gauge.hook} to start` : "To obtain gauge"], ["Yarn", p.gauge.yarn || "Yarn of your choice"], ["Skill level", complexity(p).level],
  ], p.palette.map((y, i): [string, string] => [y.name, `about ${s.yarn[i].yards} yd (${s.yarn[i].meters} m)`])], "Size and yarn are estimates at the stated gauge: swatch first. Rod and cord are extra.");
  if (id === "info-included") return grid.included(["Tapestry", "pattern PDFs"], [
    grid.page("Pattern graph", "The whole chart on one page.", (cx, b) => drawGrid(cx, p, whole, b)),
    grid.page("Color blocks", "Every row counted, with a tick box.", (cx, b) => drawBlocks(cx, p, b, 16)),
    grid.page("Written instructions", "The same rows in words.", (cx, b) => drawWritten(cx, p, b, 9)),
  ], [["4", "PDFs, plus a", "numbered chart image"], [String(n), `yarn color${n === 1 ? "" : "s"}, with`, "yardage for each"], [String(p.height), "rows, all charted", "and written out"], ["3", "ways to follow", "the same pattern"]]);
  const pad = (b: Box) => ({ x: b.x + 60, y: b.y + 70, w: b.w - 110, h: b.h - 110 });
  grid.panels([
    { draw: (cx, b) => drawGrid(cx, p, busyWindow(p, 18, 40), b), name: "Graph", lines: ["One square is one", "single crochet."] },
    { draw: (cx, b) => drawBlocks(cx, p, pad(b), 12), name: "Color blocks", lines: ["Count each color", "along the row."] },
    { draw: (cx, b) => drawWritten(cx, p, pad(b), 7), name: "Written rows", lines: ["The same rows,", "word for word."] },
  ], "All three are included");
}

export function renderTapestryListing(p: TapestryPattern, id: TapestryListingId, S = 2000, shop = brand().name): HTMLCanvasElement {
  const look = useShop(shop), { c, ctx } = newCanvas(S, S), s = tapestryStats(p), aspect = panelAspect(p);
  if (id === "info-order-download") { orderGuide(ctx, S, shop, "tapestry"); return c; }
  if (look.id === "fable") { gridListing(ctx, p, id, S, shop, look); return c; }
  if (id === "info-preview") {
    frame(ctx, S, S, "Pattern Preview", shop);
    const b = { x: S * 0.12, y: S * 0.2, w: S * 0.76, h: S * 0.67 }; card(ctx, b);
    drawPanel(ctx, p, fit(aspect, { x: b.x + b.w * 0.06, y: b.y + b.h * 0.05, w: b.w * 0.88, h: b.h * 0.9 }), true);
    return c;
  }
  if (id === "info-sizes") {
    frame(ctx, S, S, "Finished Size", shop);
    const b = { x: S * 0.075, y: S * 0.185, w: S * 0.85, h: S * 0.71 }; card(ctx, b);
    const pv = fit(aspect, { x: b.x + b.w * 0.05, y: b.y + b.h * 0.1, w: b.w * 0.3, h: b.h * 0.8 }); drawPanel(ctx, p, pv, true);
    ctx.fillStyle = INK; ctx.font = `600 ${S * 0.018}px ${SANS}`; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.fillText(`${+s.inches.width.toFixed(1)}" (${s.cm.width.toFixed(0)} cm)`, pv.x + pv.w / 2, pv.y - S * 0.012);
    ctx.save(); ctx.translate(pv.x - S * 0.012, pv.y + pv.h / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(`${+s.inches.height.toFixed(1)}" (${s.cm.height.toFixed(0)} cm)`, 0, 0); ctx.restore();
    const rows: [string, string][] = [
      ["Chart", `${p.width} stitches x ${p.height} rows`], ["Stitches", `${s.stitches.toLocaleString("en-US")} single crochet`],
      ["Finished size", `${+s.inches.width.toFixed(1)}" x ${+s.inches.height.toFixed(1)}" (${s.cm.width.toFixed(0)} x ${s.cm.height.toFixed(0)} cm)`],
      ["Gauge", `${p.gauge.stitchesPerInch} sc x ${p.gauge.rowsPerInch} rows per inch`], ["Hook", p.gauge.hook ? `${p.gauge.hook} to start` : "To obtain gauge"],
      ["Yarn", p.gauge.yarn || "Yarn of your choice"],
      ...p.palette.map((y, i) => [y.name, `about ${s.yarn[i].yards} yd (${s.yarn[i].meters} m)`] as [string, string]),
      ["Skill level", complexity(p).level],
    ];
    table(ctx, rows, { x: b.x + b.w * 0.4, y: b.y + b.h * 0.08, w: b.w * 0.55, h: Math.min(b.h * 0.76, rows.length * S * 0.052) });
    ctx.fillStyle = "#666"; ctx.font = `500 ${S * 0.015}px ${SANS}`; ctx.textAlign = "center";
    ctx.fillText("Panel only (rod and cord extra). Size and yarn are estimates at the stated gauge: swatch first.", S / 2, b.y + b.h * 0.95);
    return c;
  }
  if (id === "info-included") {
    frame(ctx, S, S, "What's Included", shop);
    const top = [0.075, 0.375, 0.675].map(x => ({ x: S * x, y: S * 0.27, w: S * 0.25, h: S * 0.3 }));
    const titles = [["1. Pattern graph", "whole chart"], ["2. Graph on", "several pages"], ["3. Numbered", "chart image"]];
    top.forEach((b, k) => {
      label(ctx, titles[k], b.x + b.w / 2, S * 0.2, S * 0.022); card(ctx, b);
      const inner = { x: b.x + b.w * 0.05, y: b.y + b.h * 0.05, w: b.w * 0.9, h: b.h * 0.9 };
      if (k === 1) drawGrid(ctx, p, busyWindow(p, 20, 24), inner);
      else drawGrid(ctx, p, { x: 0, y: 0, w: p.width, h: p.height }, inner);
    });
    const bottom = [0.075, 0.525].map(x => ({ x: S * x, y: S * 0.7, w: S * 0.4, h: S * 0.2 }));
    label(ctx, ["4. Colour blocks"], bottom[0].x + bottom[0].w / 2, S * 0.655, S * 0.022);
    label(ctx, ["5. Written instructions"], bottom[1].x + bottom[1].w / 2, S * 0.655, S * 0.022);
    bottom.forEach(b => card(ctx, b));
    drawBlocks(ctx, p, { x: bottom[0].x + S * 0.015, y: bottom[0].y + S * 0.012, w: bottom[0].w - S * 0.03, h: bottom[0].h - S * 0.024 }, 5);
    drawWritten(ctx, p, { x: bottom[1].x + S * 0.015, y: bottom[1].y + S * 0.012, w: bottom[1].w - S * 0.03, h: bottom[1].h - S * 0.024 }, 4);
    return c;
  }
  // info-follow: the same stitches three ways (graph, colour blocks, written rows): use whichever suits you.
  frame(ctx, S, S, "Three Ways to Follow", shop);
  const boxes = [0.07, 0.38, 0.69].map(x => ({ x: S * x, y: S * 0.2, w: S * 0.24, h: S * 0.56 }));
  boxes.forEach(b => card(ctx, b));
  const pad = (b: Box) => ({ x: b.x + S * 0.012, y: b.y + S * 0.015, w: b.w - S * 0.024, h: b.h - S * 0.03 });
  drawGrid(ctx, p, busyWindow(p, 16, 36), pad(boxes[0]));
  drawBlocks(ctx, p, pad(boxes[1]), 12);
  drawWritten(ctx, p, pad(boxes[2]), 7);
  ["Graph", "Colour blocks", "Written rows"].forEach((t, k) => {
    const b = boxes[k], strip = { x: b.x, y: S * 0.79, w: b.w, h: S * 0.08 };
    bar(ctx, strip);
    ctx.fillStyle = look.barInk; ctx.font = `600 ${S * 0.018}px ${SANS}`; ctx.textBaseline = "middle"; tracked(ctx, t.toUpperCase(), strip.x + strip.w / 2, strip.y + strip.h / 2, S * 0.004);
  });
  return c;
}

// The hero cover from the seller's own photo of the finished piece (e.g. made with ChatGPT from the clean preview), laid
// laid out for Etsy search: "TAPESTRY CROCHET PATTERN" heading, the photo zoomed in on the wall hanging in a rounded
// window, and an "INSTANT PDF" pill badge. `square` makes the 1:1 version: the photo window and badge, no heading.
// The shop's own "No AI, all the patterns made by me" clip (public/videos/tapestry-made-by-me.mp4, 2x speed), added to the listing
// folder of every zip after the generated video.
export const TAPESTRY_MADE_BY_ME = { path: "/videos/tapestry-made-by-me.mp4", name: `${String(TAPESTRY_LISTING.length + 2).padStart(2, "0")}-made-by-me.mp4` };
export const TAPESTRY_HERO_NAME = "00-hero-photo", TAPESTRY_HERO_SQUARE_NAME = "00b-hero-photo-square", TAPESTRY_HERO_TALL_NAME = "00c-hero-photo-3x4";
export const HERO_TALL = 4 / 3; // height / width of the 3:4 cover
// `heading` is the cover's craft line (the filet hero reuses this with "FILET CROCHET PATTERN"). "\n" starts a new line, which
// moves the photo down; a line too wide for the cover is drawn smaller. `low` (bundle covers) crops a tall
// photo mostly at the bottom, so its own top margin leaves room for the badge above the designs. `subject` is what the
// photo is centred on (filet finds its own: lib/filet-listing.ts meshBox).
export function renderTapestryHero(_p: TapestryPattern | null, photo: CanvasImageSource & { width: number; height: number }, size = 2000, square = false, shop = brand().name, heading = "TAPESTRY CROCHET PATTERN", ratio = 1.25, plainRatio = 1, low = false, subject: { cx: number; cy: number } = subjectBox(photo)): HTMLCanvasElement {
  const look = useShop(shop);
  // 4:5 portrait unless `ratio` (height / width) says otherwise. `square` (no heading) is 1:1 unless `plainRatio` does. `size` wide.
  const H = Math.round(size * (square ? plainRatio : ratio)), { c, ctx } = newCanvas(size, H), S = size / 2000;
  ctx.imageSmoothingQuality = "high";
  // The photo scaled to fill `w` (cropped, never stretched), centred on the wall hanging as far as its edges allow.
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const fill = (c2: CanvasRenderingContext2D, w: { x: number; y: number; w: number; h: number }, lower = false) => {
    const k = Math.max(w.w / photo.width, w.h / photo.height), pw = photo.width * k, ph = photo.height * k;
    c2.drawImage(photo, clamp(w.x + w.w / 2 - subject.cx * k, w.x + w.w - pw, w.x), lower ? w.y - (ph - w.h) * 0.2 : clamp(w.y + w.h / 2 - subject.cy * k, w.y + w.h - ph, w.y), pw, ph);
  };
  if (look.id === "fable") {
    // "TAPESTRY CROCHET PATTERN" -> "Tapestry crochet pattern", line by line.
    const lines = square ? [] : heading.split("\n").map(t => t.toLowerCase().replace(/\p{L}/u, ch => ch.toUpperCase()));
    createGrid(ctx, size, look, shop, H / S).cover(lines, "Instant PDF", fill);
    return c;
  }
  ctx.fillStyle = look.panel; ctx.fillRect(0, 0, size, H);
  ctx.fillStyle = INK; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  const lines = square ? [] : heading.split("\n"), extra = Math.max(0, lines.length - 1) * 116 * S;
  lines.forEach((line, i) => {
    const y = 168 * S + i * 116 * S, font = (k: number) => `700 ${84 * S * k}px ${SANS}`;
    ctx.font = font(1);
    const fit = Math.min(1, 1880 * S / (ctx.measureText(line).width + 8 * S * line.length));
    ctx.font = font(fit);
    tracked(ctx, line, size / 2, y, 8 * S * fit);
  });

  // The photo covers everything below the heading (scaled to fill, cropped, never stretched), centred on the wall
  // hanging as far as the photo's edges allow, so no gap is left to fill.
  const WIN = square ? { x: 60 * S, y: 60 * S, w: 1880 * S, h: H - 120 * S } : { x: 60 * S, y: 240 * S + extra, w: 1880 * S, h: H - 300 * S - extra };
  ctx.save();
  ctx.beginPath(); ctx.roundRect(WIN.x, WIN.y, WIN.w, WIN.h, 56 * S); ctx.clip();
  fill(ctx, WIN, low && !square);
  ctx.restore();

  // "INSTANT PDF" pill, top right of the photo.
  const fs = 72 * S, sp = fs * 0.08, h = 140 * S, text = "INSTANT PDF";
  ctx.font = `800 ${fs}px ${SANS}`;
  const tw = [...text].reduce((a, ch) => a + ctx.measureText(ch).width, 0) + sp * (text.length - 1), w = tw + 128 * S;
  const inset = (low ? 24 : 48) * S, px = WIN.x + WIN.w - inset - w, py = WIN.y + inset;
  pill(ctx, px, py, w, h);
  ctx.fillStyle = look.barInk; ctx.textBaseline = "middle"; tracked(ctx, text, px + w / 2, py + h / 2 + 3 * S, sp);
  return c;
}

// The wall hanging's box in the photo: the panel's two sides are the outermost long straight vertical edges (a plant or
// the figure inside has no edge that long and straight), its top is the dowel and its bottom the panel's lower edge: the
// first and last long straight horizontal edges between the sides. The hanging cord is left out. Falls back to the whole photo.
export function subjectBox(photo: CanvasImageSource & { width: number; height: number }) {
  const n = 200, sx = photo.width / n, sy = photo.height / n, { ctx } = newCanvas(n, n);
  ctx.drawImage(photo, 0, 0, n, n);
  // Colour difference, not brightness: light green yarn on a beige wall has almost the same brightness.
  const d = ctx.getImageData(0, 0, n, n).data, diff = (x1: number, y1: number, x2: number, y2: number) => {
    const i = (y1 * n + x1) * 4, j = (y2 * n + x2) * 4;
    return Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]);
  };
  const whole = { x: 0, y: 0, w: photo.width, h: photo.height, cx: photo.width / 2, cy: photo.height / 2 };
  // Longest unbroken run of edge cells along a line.
  const longest = (len: number, edge: (i: number) => boolean) => { let best = 0, run = 0; for (let i = 0; i < len; i++) { run = edge(i) ? run + 1 : 0; best = Math.max(best, run); } return best; };
  // A cream panel on a cream wall has faint sides, so the edge threshold is lowered step by step until both sides show.
  for (const T of [45, 30, 20, 14]) {
    const vRun = Array.from({ length: n }, (_, x) => x < 1 || x > n - 2 ? 0 : longest(n, y => diff(x + 1, y, x - 1, y) > T));
    const vMax = Math.max(...vRun);
    if (vMax < n * 0.25) continue;
    const left = vRun.findIndex(v => v >= vMax * 0.6), right = n - 1 - [...vRun].reverse().findIndex(v => v >= vMax * 0.6);
    if (right - left < n * 0.15) continue;
    const hRun = Array.from({ length: n }, (_, y) => y < 1 || y > n - 2 ? 0 : longest(right - left + 1, i => diff(left + i, y + 1, left + i, y - 1) > T));
    const span = (right - left) * 0.5, top = hRun.findIndex(v => v >= span), bottom = n - 1 - [...hRun].reverse().findIndex(v => v >= span);
    if (top < 0 || bottom - top < n * 0.15) continue;
    return { x: left * sx, y: top * sy, w: (right - left + 1) * sx, h: (bottom - top + 1) * sy, cx: (left + right + 1) / 2 * sx, cy: (top + bottom + 1) / 2 * sy };
  }
  return whole;
}
