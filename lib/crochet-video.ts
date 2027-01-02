// The listing video (1080×1080, 9 s) for the crochet pages, the same template as the cross stitch one (stitch-video.ts): the
// finished piece (or the seller's own photo), then the piece crocheted row by row from the bottom, each row in its
// working direction, then the total. In the shop's look, with crocheted stitches. Shared by the browser and MCP exports.
import { loadCanvasFonts } from "./canvas-fonts";
import { BLOCK, laceCell, laceGeometry, type FiletPattern } from "./filet";
import { recordCanvas } from "./pattern-video";
import { END, FADE, H, INTRO, STITCH, videoPage, W } from "./stitch-video";
import { allRows, hexToRgb, rowWord, type TapestryPattern } from "./tapestry";
import { crochetedPanel } from "./tapestry-listing";

type Photo = CanvasImageSource & { width: number; height: number };
type Piece = {
  title: string; width: number; height: number; facts: string[]; word: string; unit: string;
  // The finished piece with `margin` empty squares around it, and how wide a square is for its height.
  picture: HTMLCanvasElement; margin: number; aspect: number;
  rtl: (row: number) => boolean;
  // The yarns in the order they come in, with the number of stitches made before each (none for one thread).
  yarns: { rgb: number[]; from: number }[];
};

export function tapestryPiece(p: TapestryPattern): Piece {
  const rows = allRows(p), from = new Map<number, number>();
  rows.forEach((r, i) => { let n = i * p.width; for (const run of r.runs) { if (!from.has(run.colour)) from.set(run.colour, n); n += run.count; } });
  return {
    title: p.title, width: p.width, height: p.height, facts: [`${p.width} stitches × ${p.height} ${rowWord(p).toLowerCase()}s`, `${from.size} yarn ${from.size === 1 ? "colour" : "colours"}`], word: rowWord(p), unit: "stitches",
    picture: crochetedPanel(p), margin: 0, aspect: p.gauge.rowsPerInch / p.gauge.stitchesPerInch, rtl: row => rows[row - 1].direction === "rtl",
    yarns: [...from].map(([colour, n]) => ({ rgb: hexToRgb(p.palette[colour].hex), from: n })),
  };
}
// Dark thread on the light page, like the filet listing images: light lace on a dark ground looked like an inverted
// pattern. Fine mesh, so the blocks stand out, with the double crochet posts showing in them.
export function filetPiece(p: FiletPattern): Piece {
  const cell = laceCell(p), picture = document.createElement("canvas");
  picture.width = (p.width + 2) * cell; picture.height = (p.height + 2) * cell;
  const c = picture.getContext("2d")!, { rects, lines } = laceGeometry(p, 0.13, 0.11);
  c.scale(cell, cell); c.translate(1, 1); c.fillStyle = c.strokeStyle = "#1b1b19"; c.lineWidth = 0.11; c.lineCap = "round";
  for (const [x, y, w, h] of rects) c.fillRect(x, y, w, h);
  c.beginPath(); for (const [x1, y1, x2, y2] of lines) { c.moveTo(x1, y1); c.lineTo(x2, y2); } c.stroke();
  c.fillStyle = "#62625e";
  p.cells.forEach((v, i) => { if (v === BLOCK) for (const k of [0.25, 0.5, 0.75]) c.fillRect(i % p.width + k - 0.045, Math.floor(i / p.width) + 0.16, 0.09, 0.68); });
  return {
    title: p.title, width: p.width, height: p.height, facts: [`${p.width} meshes × ${p.height} rows`, p.gauge.thread || "Crochet thread"], word: "Row", unit: "squares",
    picture, margin: 1, aspect: p.gauge.rowsPerInch / p.gauge.squaresPerInch, rtl: row => row % 2 === 1,
    yarns: [],
  };
}

export function crochetVideo(p: Piece, shop: string, photo?: Photo) {
  const { spelled, make, area, room, page, swatches, headline, status } = videoPage({ title: p.title, shop, facts: p.facts });
  const total = p.width * p.height, cols = p.width + 2 * p.margin, rows = p.height + 2 * p.margin, ch = Math.min(room.w / (cols * p.aspect), room.h / rows), cw = ch * p.aspect;
  const w = cols * cw, h = rows * ch, x0 = Math.round(area.x + (area.w - w) / 2), y0 = Math.round(area.y + (area.h - h) / 2), sx = p.picture.width / cols, sy = p.picture.height / rows;
  // Part of the finished picture, in squares from its top-left corner.
  const show = (c: CanvasRenderingContext2D, x: number, y: number, sw: number, sh: number) => { if (sw > 0 && sh > 0) c.drawImage(p.picture, x * sx, y * sy, sw * sx, sh * sy, x0 + x * cw, y0 + y * ch, sw * cw, sh * ch); };
  const { canvas, ctx } = make();
  // The piece with its first `n` stitches made, inside a hairline where the rest will be.
  const at = (n: number) => {
    ctx.drawImage(page.canvas, 0, 0);
    ctx.strokeStyle = "rgba(30,30,30,0.18)"; ctx.lineWidth = 2; ctx.strokeRect(x0 + p.margin * cw, y0 + p.margin * ch, p.width * cw, p.height * ch);
    // Lace threads lie on the lines between squares, so a made row shows a little above its squares.
    const done = Math.floor(n / p.width), part = n % p.width, top = p.margin + p.height - done, lip = p.margin ? 0.12 : 0;
    if (done) show(ctx, 0, top - lip, cols, rows - top + lip);
    if (part) { const edge = p.margin + part; show(ctx, p.rtl(done + 1) ? cols - edge : 0, top - 1 - lip, edge, 1 + lip); }
    const row = Math.min(p.height, done + 1);
    status(ctx, { code: `${p.word} ${row} of ${p.height}`, name: p.rtl(row) ? "Right to left" : "Left to right" }, `${n.toLocaleString("en-US")} ${p.unit}`, `${Math.floor(n / total * 100)}% done`);
    swatches(ctx, p.yarns, p.yarns.filter(y => y.from < n).length);
  };
  const still = (caption: string, image?: Photo) => {
    const s = make(), c = s.ctx;
    c.drawImage(page.canvas, 0, 0);
    if (image) { const k = Math.min(room.w / image.width, room.h / image.height), iw = image.width * k, ih = image.height * k; c.drawImage(image, area.x + (area.w - iw) / 2, area.y + (area.h - ih) / 2, iw, ih); }
    else show(c, 0, 0, cols, rows);
    headline(c, caption); swatches(c, p.yarns, p.yarns.length);
    return s.canvas;
  };
  const intro = still(`Crocheted ${p.word.toLowerCase()} by ${p.word.toLowerCase()}`, photo), outro = still(spelled(`${total.toLocaleString("en-US")} ${p.unit} in total`));
  const endAt = INTRO + FADE + STITCH;
  const frame = (ms: number) => {
    if (ms < INTRO) return void ctx.drawImage(intro, 0, 0);
    if (ms >= endAt) return void ctx.drawImage(outro, 0, 0);
    const t = ms - INTRO;
    // Finished just before the end, so the last row is seen.
    at(Math.round(total * Math.max(0, Math.min(1, (t - FADE) / (STITCH * 0.97)))));
    if (t < FADE) { ctx.globalAlpha = 1 - t / FADE; ctx.drawImage(intro, 0, 0); ctx.globalAlpha = 1; }
  };
  return { canvas, width: W, height: H, durationMs: endAt + END, frame };
}

// `piece` is made after the fonts are in.
export async function createCrochetVideo(piece: () => Piece, shop: string, photo: Photo | undefined, onProgress: (message: string) => void): Promise<{ blob: Blob; extension: string }> {
  onProgress("Preparing crochet video…");
  await loadCanvasFonts();
  const v = crochetVideo(piece(), shop, photo);
  return recordCanvas(v.canvas, v.durationMs, v.frame, percent => onProgress(`Recording crochet video… ${percent}%`));
}
