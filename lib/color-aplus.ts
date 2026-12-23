import { COLORS, gridSpan, SHAPES, toColour, type ColorGrid, type Shape } from "./color-mosaic";
import { background, BIG, cell, coded, colour, css, fitSize, isDark, LENS, line, noise, place, PLURAL, prop, ribbon, shade, softWall, type Ctx, type Face, type Props } from "./color-cover";
import { standingCover } from "./kdp-aplus";

// Amazon A+ images for the colour mystery book, from its own pictures and cover, in the cover's lettering and squares.
// 1940 × 1200 is twice the 970 × 600 module. Shoppers see them at a phone's width, so lettering stays large. Amazon takes up to five per listing.
type Img = CanvasImageSource & { width: number; height: number };
// `back`: the front cover's background colour (brightColour).
export type ColorAplusBook = { grids: ColorGrid[]; cover: Img; back: number; props: Props; blackDone?: boolean };
export type AplusImage = { name: string; alt: string; canvas: HTMLCanvasElement };
const W = 1940, H = 1200, U = 150, CAP = .72;

// `n` pictures spread evenly over the book.
export const pickEven = <T,>(list: T[], n: number) => Array.from({ length: Math.min(n, list.length) }, (_, i) => list[Math.floor(i * list.length / Math.min(n, list.length))]);

function sheet(paint: (f: Face) => void) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d")!; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  paint({ ctx, u: U, W, H, x0: 90, x1: W - 90, y0: 80, y1: H - 80, cx: W / 2 });
  return c;
}
// The cover's wall of squares in a picture's own background colour.
function wall(f: Face, g: ColorGrid | number) {
  const v = typeof g === "number" ? g : background(g).colour; softWall(f, `rgb(${shade(v, -.23).join()})`, (_, r, i) => `rgb(${shade(v, (noise(i) - .5) * .13 - r * .008).join()})`);
}
const headline = (f: Face, s: string, cx: number, y: number, size: number, width: number, fill = "#fff") => { const z = Math.min(size, fitSize(f.ctx, s, width, BIG)); line(f.ctx, s, cx, y + z * CAP, z, width * 1.01, { ...BIG, fill }); return y + z * CAP; };

type Page = { g: ColorGrid; x: number; y: number; p: number; blackDone?: boolean };
// A black book page `w` wide centred on (cx, cy). Cells for which `open` is true still show their code. Returns where its grid is, before the turn.
function page(ctx: Ctx, g: ColorGrid, cx: number, cy: number, w: number, turn: number, open: (x: number, y: number) => boolean, blackDone?: boolean): Page {
  const h = w * 11 / 8.5, m = w * .055, s = gridSpan(g), p = Math.min((w - m * 2) / s.w, (h - m * 2) / s.h), x = -s.w * p / 2, y = -s.h * p / 2;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(turn);
  ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 44; ctx.shadowOffsetY = 18; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 10); ctx.fill(); ctx.shadowColor = "transparent";
  place(g, x, y, p, (_, X, Y, v) => { const o = toColour(v, blackDone) && open((X - x) / (s.w * p), (Y - y) / (s.h * p)); cell(ctx, g.shape, X, Y, p, o ? "#fff" : css(v)); if (o) coded(ctx, v, X, Y, p * 1.05, "#55555d"); });
  ctx.restore();
  return { g, x: cx + x, y: cy + y, p, blackDone };
}
// The cover's magnifying glass, `tall` px, its lens centred on (lx, ly): the page's cells under it, enlarged until the codes read easily.
function glassOver(f: Face, glass: Props["glass"], { g, x, y, p, blackDone }: Page, lx: number, ly: number, tall: number, big: number) {
  if (!glass) return;
  const { ctx } = f, k = tall / glass.height, r = LENS.r * k, m = big / p;
  ctx.save(); ctx.beginPath(); ctx.arc(lx, ly, r * 1.04, 0, 7); ctx.clip(); ctx.fillStyle = "#000"; ctx.fillRect(lx - r * 2, ly - r * 2, r * 4, r * 4);
  place(g, x, y, p, (_, X, Y, v) => { const a = lx + (X - lx) * m, b = ly + (Y - ly) * m; if (Math.hypot(a - lx, b - ly) > r + big || !toColour(v, blackDone)) return; cell(ctx, g.shape, a, b, big, "#fff"); coded(ctx, v, a, b, big * 1.05, "#44444c"); });
  ctx.restore(); prop(f, glass, lx - (LENS.x - glass.width / 2) * k, ly - (LENS.y - glass.height / 2) * k, tall / f.u);
}
// An arrow made of the book's own cells.
function arrow(ctx: Ctx, shape: Shape, cx: number, cy: number, p: number, fill: string) {
  const cells = [[-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [1, -1], [0, -2], [1, 1], [0, 2]];
  for (const [x, y] of cells) cell(ctx, shape, cx + x * p, cy + y * p, p * 1.35, "#000");
  for (const [x, y] of cells) { cell(ctx, shape, cx + x * p, cy + y * p, p, fill); }
}
const plural = (n: number, s: string) => `${n} ${s}${n === 1 ? "" : "S"}`;

export function colorAplus({ grids, cover, back, props, blackDone }: ColorAplusBook): AplusImage[] {
  const out: AplusImage[] = [], n = grids.length, yellow = colour("Yellow"), add = (name: string, alt: string, paint: (f: Face) => void) => out.push({ name, alt, canvas: sheet(paint) });
  const shapes = SHAPES.filter(s => grids.some(g => g.shape === s));

  // A wall that contrasts with the picture on it: another background colour from the book, a different one for each `k`.
  const walls = [...new Map(grids.map(g => [background(g).colour, g])).values()], other = (g: ColorGrid, k: number) => { const free = walls.filter(x => background(x).colour !== background(g).colour); return free[k % free.length] ?? g; }, ink = (g: ColorGrid) => isDark(background(g).colour) ? "#fff" : "#000";
  const label = (f: Face, shape: Shape, s: string, cx: number, y: number, w: number, h: number, size = h * .58) => { const { ctx } = f; ctx.fillStyle = "#000"; ctx.beginPath(); ctx.roundRect(cx - w / 2, y, w, h, h * .2); ctx.fill(); cell(ctx, shape, cx - w / 2 + h * .52, y + h / 2, h * (shape === "diamond" ? .74 : .62), yellow); headlineLeft(ctx, s, cx - w / 2 + h * .98, y + h / 2, size, w - h * 1.2); };

  // 1. The book, with what it is in three lines.
  add("cover", `Front cover of the book: ${n} hidden pictures on black pages, colored by number`, f => {
    const { ctx } = f; wall(f, back); standingCover(ctx, cover, 480, 600, 1010, -.04);
    const x = 1390; headline(f, "EVERY PAGE HIDES", x, 185, 200, 900, isDark(back) ? "#fff" : "#000");
    const onYellow = ["Yellow", "Golden Yellow"].includes(COLORS[Math.max(0, back)].name), y = ribbon({ ...f, cx: x, x0: x - 470, x1: x + 470 }, "A PICTURE", 330, 1.05, onYellow ? yellow : "#000", onYellow ? "#000" : yellow);
    [plural(n, "HIDDEN PICTURE"), "BLACK PAGES", `${COLORS.length} COLORS`].forEach((s, i) => {
      label(f, SHAPES[i], s, x, y + 75 + i * 165, 880, 135);
    });
  });

  // 2. One picture, three stages.
  add("steps", "Three stages of one page: match each code to its color, color the cells, reveal the picture", f => {
    const { ctx } = f, g = grids[Math.min(1, n - 1)]; wall(f, other(g, 2));
    ["MATCH", "COLOR", "REVEAL"].forEach((s, i) => {
      const cx = 340 + i * 630, w = 540, pg = page(ctx, g, cx, 505, w, 0, (x, y) => i === 0 || i === 1 && x + (1 - y) < 1, blackDone);
      if (!i) glassOver(f, props.glass, pg, cx - 10, 420, 540, 74);
      ctx.fillStyle = "#000"; ctx.beginPath(); ctx.roundRect(cx - 270, 935, 540, 165, 34); ctx.fill();
      cell(ctx, SHAPES[i], cx - 190, 1017, SHAPES[i] === "diamond" ? 130 : 108, yellow); line(ctx, String(i + 1), cx - 190, 1041, 66, 90, { chunky: .1, fill: "#000" }); headlineLeft(ctx, s, cx - 115, 1017, 96, 355);
      if (i) arrow(ctx, g.shape, cx - 315, 505, 24, yellow);
    });
  });

  // 3. All the cell shapes, each on a different picture, half colored.
  if (shapes.length > 1) add("shapes", `Half-colored pages with ${shapes.map(s => PLURAL[s].toLowerCase()).join(", ")}, one hidden picture each`, f => {
    const back = other(grids[0], 1), w = Math.min(430, 1780 / shapes.length - 25), step = w + 35; wall(f, back); headline(f, `${["TWO", "THREE", "FOUR"][shapes.length - 2]} KINDS OF CELLS`, f.cx, 80, 150, 1700, ink(back));
    shapes.forEach((shape, i) => {
      const cx = f.cx + (i - (shapes.length - 1) / 2) * step, all = grids.filter(g => g.shape === shape);
      page(f.ctx, all[all.length - 1], cx, 605, w, 0, (x, y) => x + (1 - y) < .85, blackDone); label(f, shape, PLURAL[shape], cx, 950, w, 130, 55);
    });
  });

  // 4. Finished pictures; the last one is left for the reader.
  const show = pickEven(grids, 10), cols = Math.min(5, Math.ceil(show.length / (show.length > 4 ? 2 : 1))), rows = Math.ceil(show.length / cols);
  add("gallery", `${show.length} pictures from the book, colored in on black, one still waiting to be colored`, f => {
    const { ctx } = f; headline(f, "WHAT WILL YOU REVEAL?", f.cx, 65, 125, 1700, yellow);
    const gap = 26, cw = (1800 - gap * (cols - 1)) / cols, ch = (H - 215 - 50 - gap * (rows - 1)) / rows; let last: Page | undefined;
    show.forEach((g, i) => {
      const s = gridSpan(g), p = Math.min(cw / s.w, ch / s.h), w = s.w * p, h = s.h * p, inRow = Math.min(cols, show.length - Math.floor(i / cols) * cols), open = show.length > 2 && i === show.length - 1;
      const x = W / 2 + (i % cols - (inRow - 1) / 2) * (w + (cols > 4 ? gap : gap * 2)) - w / 2, y = 215 + (ch * rows - h * rows) / 2 + Math.floor(i / cols) * (h + gap);
      place(g, x, y, p, (_, X, Y, v) => { const o = open && toColour(v, blackDone); cell(ctx, g.shape, X, Y, p, o ? "#fff" : css(v)); if (o) coded(ctx, v, X, Y, p * 1.1, "#77777f"); }); if (open) last = { g, x, y, p, blackDone };
    });
    if (last) { const s = gridSpan(last.g); glassOver(f, props.glass, last, last.x + s.w * last.p * .42, last.y + s.h * last.p * .4, s.h * last.p * .85, s.h * last.p * .135); }
  });
  return out;
}
// Left-aligned lettering centred on `cy`.
function headlineLeft(ctx: Ctx, s: string, x: number, cy: number, size: number, width: number) { const z = Math.min(size, fitSize(ctx, s, width, BIG)); line(ctx, s, x, cy + z * CAP / 2, z, width * 1.01, { ...BIG, align: "left" }); }
