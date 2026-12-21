// Hand-held listing covers: a background-removed photo of a hand holding an empty frame, on a linen
// window under a "CROSS STITCH PATTERN" heading, with PDF and stitch-count pills and three fact ticks. The photo's fabric
// is redrawn exactly as in the "Christmas frame in hand" mockup (stitchIntoPhoto); fingers over the opening stay on top.
import { LINEN } from "./fabric-color";
import { patternStats } from "./pattern";
import { stitchIntoPhoto, type Fabric } from "./mockup";
import { frameFit } from "./pdf-settings";
import { ornament, pill, seal, setTheme, tracked } from "./listing-graphics";
import { brand } from "./brand";
import type { Pattern } from "./types";

type Rect = [x0: number, x1: number, y0: number, y1: number];
// Photos in public/textures, each edge-extended 300px so a hand cut at the photo's edge runs off the window.
// open: the fabric to redraw; outer: the frame's outside edge (what the layout fits).
// skin: whether fingers can cover the opening (the oak frame's warm wood would read as skin, and no finger covers it).
export const HAND_COVERS = [
  { id: "hand-oak", label: "Hand-held oak frame", file: "hand-oak.webp", open: [587, 1404, 532, 1383], outer: [493, 1501, 447, 1478], skin: false },
  { id: "hand-whitewash", label: "Whitewashed frame in hand", file: "hand-whitewash.webp", open: [711, 1313, 676, 1177], outer: [615, 1415, 590, 1265], skin: true },
  { id: "hand-silver-wide", label: "Silver frame in hand, landscape", file: "hand-silver-wide.webp", open: [545, 1288, 587, 1195], outer: [505, 1330, 545, 1235], skin: true },
  { id: "hand-silver-tall", label: "Silver frame in hand, portrait", file: "hand-silver-tall.webp", open: [655, 1191, 585, 1263], outer: [620, 1235, 550, 1300], skin: true },
  { id: "hand-silver-mat", label: "Silver frame with mat, two hands", file: "hand-silver-mat.webp", open: [750, 1155, 628, 1156], outer: [570, 1330, 448, 1348], skin: true },
  { id: "hand-rustic-sleeve", label: "Rustic frame, sweater sleeve", file: "hand-rustic-sleeve.webp", open: [772, 1151, 733, 1206], outer: [730, 1193, 698, 1245], skin: true },
] as const satisfies readonly { id: string; label: string; file: string; open: Rect; outer: Rect; skin: boolean }[];
export type HandCoverId = (typeof HAND_COVERS)[number]["id"];
export const isHandCover = (scene: string): scene is HandCoverId => HAND_COVERS.some(c => c.id === scene);
// The same photos without the heading, pills and ticks: just the stitched frame in hand on the linen backdrop.
export const HAND_CLEAN = HAND_COVERS.map(c => ({ id: `${c.id}-clean` as `${HandCoverId}-clean`, label: `${c.label}, clean` }));
export type HandCleanId = `${HandCoverId}-clean`;
export const isHandClean = (scene: string): scene is HandCleanId => HAND_CLEAN.some(c => c.id === scene);

const canvasOf = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };


// The redrawn opening: the same cream Aida and stitches as the "Christmas frame in hand" mockup (stitchIntoPhoto,
// motif at 84%), with the photo put back wherever a finger covers the opening.
function stitchedOpening(p: Pattern, photo: CanvasImageSource, src: { x: number; y: number; w: number; h: number }, fw: number, fh: number, skin: boolean, fabric?: Fabric) {
  const t = canvasOf(fw, fh), tc = t.getContext("2d")!;
  tc.imageSmoothingQuality = "high";
  tc.drawImage(photo, src.x, src.y, src.w, src.h, 0, 0, fw, fh);
  const tp = tc.getImageData(0, 0, fw, fh).data;
  const out = stitchIntoPhoto(t, fw, fh, p, { x: 0, y: 0, w: fw, h: fh }, { fill: 0.84, fabric }), oc = out.getContext("2d")!;
  const img = oc.getImageData(0, 0, fw, fh), d = img.data;
  for (let i = 0; i < fw * fh; i++) {
    const R = tp[i * 4], G = tp[i * 4 + 1], B = tp[i * 4 + 2];
    if (tp[i * 4 + 3] < 128 || (skin && R - B > 38 && R > G)) d[i * 4 + 3] = 0;
  }
  oc.putImageData(img, 0, 0);
  return out;
}

// The stitched frame in hand on linen, W x H: the frame as large as fits between `top`, `bot` and `side` margins,
// centred; the photo always covers the canvas, so a hand cut at the photo's edge runs off it.
// `mirror` (Fable & Row): the photo flipped left-right, so the hand and frame sit differently from the SoraStitch covers;
// the stitches are drawn after the flip and read the right way round.
function handScene(p: Pattern, T: (typeof HAND_COVERS)[number], photo: CanvasImageSource & { width: number; height: number }, W: number, H: number, top: number, bot: number, side: number, fabric?: Fabric, mirror = false, wall = `rgb(${LINEN[0]},${LINEN[1]},${LINEN[2]})`) {
  if (mirror) {
    const f = canvasOf(photo.width, photo.height), fc = f.getContext("2d")!;
    fc.translate(photo.width, 0); fc.scale(-1, 1); fc.drawImage(photo, 0, 0);
    const flip = ([x0, x1, y0, y1]: Rect): Rect => [photo.width - x1, photo.width - x0, y0, y1];
    T = { ...T, open: flip(T.open), outer: flip(T.outer) } as typeof T;
    photo = f;
  }
  const [gx0, gx1, gy0, gy1] = T.outer, AW = photo.width, AH = photo.height;
  const k = Math.min((H - top - bot) / (gy1 - gy0), (W - 2 * side) / (gx1 - gx0));
  const ox = Math.min(0, Math.max(W - AW * k, W / 2 - (gx0 + gx1) / 2 * k)), oy = Math.min(0, Math.max(H - AH * k, top + (H - top - bot) / 2 - (gy0 + gy1) / 2 * k));
  const win = canvasOf(W, H), wc = win.getContext("2d")!;
  wc.imageSmoothingQuality = "high";
  wc.fillStyle = wall; wc.fillRect(0, 0, win.width, win.height);
  // Cast shadow like a frame held off a sunlit wall: down-right by a share of the frame, soft, warm.
  const frW = (gx1 - gx0) * k, frH = (gy1 - gy0) * k;
  wc.save();
  wc.shadowColor = "rgba(62,46,34,0.26)"; wc.shadowBlur = Math.max(8, frW * 0.028); wc.shadowOffsetX = frW * 0.11; wc.shadowOffsetY = frH * 0.08;
  wc.drawImage(photo, ox, oy, AW * k, AH * k);
  wc.restore();
  const [rx0, rx1, ry0, ry1] = T.open, src = { x: rx0, y: ry0, w: rx1 - rx0, h: ry1 - ry0 };
  const fx = Math.round(ox + src.x * k), fy = Math.round(oy + src.y * k), fw = Math.round(src.w * k), fh = Math.round(src.h * k);
  wc.drawImage(stitchedOpening(p, photo, src, fw, fh, T.skin, fabric), fx, fy);
  return win;
}

// `fabric`: the Aida colour in the frame (cream unless asked, e.g. white for the KDP book so it stands out from the backdrop).
// Fable & Row's wall behind the hand photos: a soft denim blue-grey instead of linen.
const FABLE_WALL = "#dfe5ec";

export function renderHandClean(p: Pattern, id: HandCleanId, size: number, photo: CanvasImageSource & { width: number; height: number }, fabric?: Fabric): HTMLCanvasElement {
  const T = HAND_COVERS.find(c => `${c.id}-clean` === id)!, look = setTheme(brand(p.pdfSettings).name), fable = look.id === "fable";
  return handScene(p, T, photo, size, size, size * 0.07, size * 0.07, size * 0.12, fabric, fable, fable ? FABLE_WALL : undefined);
}

export function renderHandCover(input: Pattern, id: HandCoverId, size: number, photo: CanvasImageSource & { width: number; height: number }): HTMLCanvasElement {
  const T = HAND_COVERS.find(c => c.id === id)!, S = size / 2000, p = input;
  const look = setTheme(brand(p.pdfSettings).name), fable = look.id === "fable", { ink: INK, soft: SOFT, sans: SANS, bar: BAR, barInk } = look;
  const canvas = canvasOf(size, size), ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Mockups aren't supported by this browser.");
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = look.panel; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = INK; ctx.textBaseline = "alphabetic";
  // Fable: serif title case with the ornament under it; SoraStitch: tracked bold capitals.
  if (fable) { ctx.font = `400 ${118 * S}px ${look.serif}`; ctx.textAlign = "center"; ctx.fillText("Cross Stitch Pattern", size / 2, 158 * S); ornament(ctx, size / 2, 204 * S, 150 * S); }
  else { ctx.font = `700 ${92 * S}px ${SANS}`; tracked(ctx, "CROSS STITCH PATTERN", size / 2, 168 * S, 9.2 * S); }

  // Window: the frame as large as fits below the pills, centred.
  const WIN = { x: 90 * S, y: 250 * S, w: 1820 * S, h: 1480 * S, r: 64 * S };
  // Fable's pills sit along the bottom of the window, so the frame gets the top margin and room below.
  const win = fable ? handScene(p, T, photo, WIN.w, WIN.h, 60 * S, 170 * S, 110 * S, undefined, true, FABLE_WALL) : handScene(p, T, photo, WIN.w, WIN.h, 190 * S, 40 * S, 110 * S);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(WIN.x, WIN.y, WIN.w, WIN.h, WIN.r); ctx.clip();
  ctx.drawImage(win, WIN.x, WIN.y);
  ctx.restore();

  // Pills: PDF PATTERN (with a white seal) top-left, the stitch count top-right.
  const stats = patternStats(p), ph = 96 * S, fs = 50 * S, sp = fs * 0.06;
  const textW = (s: string) => [...s].reduce((a, ch) => a + ctx.measureText(ch).width, 0) + sp * (s.length - 1);
  ctx.font = `700 ${fs}px ${SANS}`; ctx.textBaseline = "middle";
  const pt = "PDF PATTERN", pw = textW(pt) + 150 * S, px = WIN.x + 56 * S, py = fable ? WIN.y + WIN.h - 56 * S - ph : WIN.y + 56 * S;
  pill(ctx, px, py, pw, ph);
  ctx.fillStyle = barInk; tracked(ctx, pt, px + (pw + 66 * S) / 2, py + ph / 2 + 3 * S, sp);
  seal(ctx, px + 66 * S, py + ph / 2, 22 * S, barInk, BAR);
  const st = `${stats.total.toLocaleString("en-US")} STITCHES`, sw = textW(st) + 84 * S, sx = WIN.x + WIN.w - 56 * S - sw;
  ctx.font = `700 ${fs}px ${SANS}`; pill(ctx, sx, py, sw, ph);
  ctx.fillStyle = barInk; ctx.textBaseline = "middle"; tracked(ctx, st, sx + sw / 2, py + ph / 2 + 3 * S, sp);

  // Fact ticks under the window, from the pattern itself.
  const over = p.pdfSettings?.stitchingOver ?? 1, fit = frameFit(stats.width, stats.height, p.fabricCount, over, undefined, p.pdfSettings?.display);
  const size2 = fit.frame ? `Fits ${/^(8|11|18)$/.test(String(fit.frame[0])) ? "an" : "a"} ${fit.frame[0]}x${fit.frame[1]} frame` : `${stats.inchesWidth.toFixed(1)} x ${stats.inchesHeight.toFixed(1)} in`;
  const rows: [string, string][] = [
    [size2, `on ${p.fabricCount} ct${over > 1 ? ` over ${over}` : " Aida"}`],
    [`${stats.usedColors} DMC colors`, p.palette.some(t => t.half) ? "colour + B&W charts" : "full cross stitches"],
    ["Instant download", "printable PDF"],
  ];
  const colW = WIN.w / rows.length, iy = WIN.y + WIN.h + (size - WIN.y - WIN.h) / 2;
  rows.forEach(([lead, rest], i) => {
    ctx.font = `700 ${fs}px ${SANS}`; const lw = ctx.measureText(lead).width;
    ctx.font = `500 ${42 * S}px ${SANS}`; const tw = Math.max(lw, ctx.measureText(rest).width);
    const x0 = WIN.x + colW * i + (colW - (96 * S + tw)) / 2;
    seal(ctx, x0 + 38 * S, iy, 34 * S, fable ? look.mark : BAR, barInk);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = INK; ctx.font = `700 ${fs}px ${SANS}`; ctx.fillText(lead, x0 + 96 * S, iy - 6 * S);
    ctx.fillStyle = SOFT; ctx.font = `500 ${42 * S}px ${SANS}`; ctx.fillText(rest, x0 + 96 * S, iy + 44 * S);
  });
  return canvas;
}
