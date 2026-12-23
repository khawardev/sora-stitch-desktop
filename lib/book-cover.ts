// A KDP front cover: the seller's background image under a fixed text block (title, subtitle, tagline, knot separator,
// author) and a double-rule border with fret corners, in two seller-chosen colours. Measurements are 300 DPI pixels
// for an 8.5" wide cover and scale with the cover width; the text block is anchored to the bottom.
// A canvas larger than w × h is a KDP front panel with bleed: the image fills it all, the trim sits at the left
// (the spine side), centred top to bottom.
import { CORNER_PATH } from "./kdp";
import { CORMORANT_BOLD } from "./fonts-cormorant-bold";
import { INTER_REGULAR } from "./fonts-inter";
import { loadCanvasFonts } from "./canvas-fonts";

type Img = CanvasImageSource & { width: number; height: number };

// `fill`: an optional picture (e.g. a flag) painted inside the big first title word over the text colour, at `fillOpacity` (0–1).
export type CoverText = { title1: string; title2: string; subtitle: string; tagline: string; author: string; text: string; lines: string; background: string; fill?: Img; fillOpacity?: number;
  // `bigNumber`: a cover line starting with a number ("50 Projects…") puts that number large beside the second title line and the rest of the cover line.
  bigNumber?: boolean };
export const COVER_DEFAULTS: CoverText = {
  title1: "Christmas", title2: "Cross Stitch 2027", subtitle: "60 Mini Winter Festive Patterns",
  tagline: "Counted Designs for Ornaments, Handmade Gifts,\nand Cozy Holiday Winter Decor 2027", author: "Nora Hawthorne",
  text: "#f8eed6", lines: "#c9a862", background: "#4a5232",
};
const SERIF = "'Cormorant Garamond', Georgia, serif", SANS = "'Book Inter', Inter, Arial, sans-serif";

let fonts: Promise<void> | null = null;
export function loadCoverFonts() {
  fonts ??= Promise.all([
    loadCanvasFonts(),
    new FontFace("Cormorant Garamond", `url(data:font/ttf;base64,${CORMORANT_BOLD})`, { weight: "600 900" }).load().then(f => { document.fonts.add(f); }),
    new FontFace("Staatliches", "url(/fonts/Staatliches-Regular.ttf)", { weight: "400" }).load().then(f => { document.fonts.add(f); }),
    new FontFace("Book Inter", `url(data:font/ttf;base64,${INTER_REGULAR})`, { weight: "400" }).load().then(f => { document.fonts.add(f); }),
  ]).then(() => undefined, () => { fonts = null; });
  return fonts;
}

// The cover's title lines from the book title: "|" splits the two lines; otherwise the part before ":" is the title
// (first word large, the rest below once it has 3+ words) and the part after ":" is the bold line unless `line` is set.
export function coverTitle(title: string, line: string) {
  const colon = title.indexOf(":"), main = (colon < 0 ? title : title.slice(0, colon)).trim(), rest = colon < 0 ? "" : title.slice(colon + 1).trim();
  const bar = main.split("|").map(t => t.trim()), words = main.split(/\s+/);
  const [title1 = "", title2 = ""] = bar.length > 1 ? bar : words.length >= 3 ? [words[0], words.slice(1).join(" ")] : [main];
  return { title1, title2, subtitle: line.trim() || rest.replace(/\s*\|\s*/g, " ") };
}

// Splits one long line at the space nearest its middle.
function balance(s: string) {
  const mid = s.length / 2;
  let best = -1;
  for (let i = 0; i < s.length; i++) if (s[i] === " " && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  return best < 0 ? [s] : [s.slice(0, best), s.slice(best + 1)];
}


// Title, bold-line and author faces. `kindleBold` swaps Cormorant to its bold weight on the eBook cover.
export type CoverFont = { family: string; weight: number; upper?: boolean; spacing?: number };
export type CoverStyle = { title: CoverFont; line: CoverFont; author: CoverFont; kindleBold?: boolean };
const caps = (spacing: number): CoverFont => ({ family: "'Staatliches', Impact, sans-serif", weight: 400, upper: true, spacing });
export const COVER_STYLES = {
  classic: { title: { family: SERIF, weight: 500 }, line: { family: SERIF, weight: 700 }, author: { family: SERIF, weight: 500, upper: true, spacing: .24 }, kindleBold: true },
  // Condensed caps that stay readable as a 160 px Amazon thumbnail (the seller's pick).
  staatliches: { title: caps(.02), line: caps(.05), author: caps(.25) },
} satisfies Record<string, CoverStyle>;

const rgbAt = (d: Uint8ClampedArray, i: number) => [d[i], d[i + 1], d[i + 2]];
function pixels(img: Img, w: number, h: number, sy = 0, sh = img.height) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d")!; ctx.drawImage(img, 0, sy, img.width, sh, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}
// A cover's own background colour: the per-channel median of its bottom fifth (the calm text area), so the lettering
// and the art don't skew it.
export function coverTone(img: Img) {
  const d = pixels(img, 60, 30, img.height * .8, img.height * .2), ch: number[][] = [[], [], []];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) ch[k].push(d[i + k]);
  return "#" + ch.map(v => v.sort((x, y) => x - y)[v.length >> 1].toString(16).padStart(2, "0")).join("");
}
// Where the art's calm bottom area starts, as a fraction of its height: rows scanned upwards until more than 4% of a
// row differs clearly from the bottom colour (texture and soft shading stay under the threshold).
export function clearFrom(img: Img) {
  const w = 80, h = Math.max(1, Math.round(80 * img.height / img.width)), d = pixels(img, w, h);
  const [r, g, b] = coverTone(img).slice(1).match(/../g)!.map(v => parseInt(v, 16));
  let row = h - 1;
  for (; row >= 0; row--) {
    let busy = 0;
    for (let x = 0; x < w; x++) { const [pr, pg, pb] = rgbAt(d, (row * w + x) * 4); if (Math.max(Math.abs(pr - r), Math.abs(pg - g), Math.abs(pb - b)) > 45) busy++; }
    if (busy > w * .04) break;
  }
  return (row + 1) / h;
}

// `kindle`: the 1:1.6 eBook cover, made to read as a 160 px thumbnail: the art fills the width at the top and fades into
// its own colour below, larger and bolder text, heavier lines, no tagline (it belongs in KDP's subtitle field).
// The text stack is spaced by the letters' real ink (so any font gets even gaps) and shrinks if it would reach into the
// art above its calm bottom area.
export function drawBookCover(ctx: CanvasRenderingContext2D, w: number, h: number, t: CoverText, image?: Img, kindle = false, style: CoverStyle = COVER_STYLES.staatliches) {
  const s = w / 2550, cx = w / 2, W = ctx.canvas.width, H = ctx.canvas.height, dy = (H - h) / 2;
  ctx.fillStyle = image && kindle ? coverTone(image) : t.background; ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingQuality = "high";
  // Highest y (trim coordinates) the text may reach.
  let limit = h * .45;
  if (image) {
    const clear = clearFrom(image), calm = clear < .78;
    if (kindle) {
      const ih = image.height * W / image.width, fade = ih * .22;
      ctx.drawImage(image, 0, 0, W, ih);
      const g = ctx.createLinearGradient(0, ih - fade, 0, ih);
      g.addColorStop(0, `${ctx.fillStyle}00`); g.addColorStop(1, ctx.fillStyle as string);
      ctx.fillStyle = g; ctx.fillRect(0, ih - fade, W, fade + 1);
      limit = calm ? clear * ih - dy : h * .5;
    } else {
      const k = Math.max(W / image.width, H / image.height), iw = image.width * k, ih = image.height * k, oy = (H - ih) / 2;
      ctx.drawImage(image, (W - iw) / 2, oy, iw, ih);
      limit = calm ? oy + clear * ih - dy : h * .55;
    }
    limit += (kindle ? 70 : 50) * s;
  }
  ctx.save(); ctx.translate(0, dy);

  // Border: two rules between the four mirrored fret corners.
  const inset = 95 * s, u = (kindle ? 2.8 : 2.1) * s, x1 = inset, y1 = inset, x2 = w - inset, y2 = h - inset, c = 80 * u;
  ctx.strokeStyle = t.lines; ctx.lineWidth = (kindle ? 7 : 4.2) * s; ctx.lineCap = "square";
  ctx.beginPath();
  let px = 0, py = 0; // the pen, in corner units (H keeps y, V keeps x)
  const pen = (cmd: string, v: number, ox: number, oy: number, sx: number, sy: number) => {
    if (cmd === "H") px = v; else py = v;
    ctx.lineTo(ox + sx * px * u, oy + sy * py * u);
  };
  const drawCorner = (ox: number, oy: number, sx: number, sy: number) => {
    const p = CORNER_PATH.split(" ");
    let x0 = 0, y0 = 0;
    for (let i = 0; i < p.length;) {
      const cmd = p[i++];
      if (cmd === "M") { px = x0 = +p[i++]; py = y0 = +p[i++]; ctx.moveTo(ox + sx * px * u, oy + sy * py * u); }
      else if (cmd === "Z") { px = x0; py = y0; ctx.lineTo(ox + sx * px * u, oy + sy * py * u); }
      else pen(cmd, +p[i++], ox, oy, sx, sy);
    }
  };
  drawCorner(x1, y1, 1, 1); drawCorner(x2, y1, -1, 1); drawCorner(x1, y2, 1, -1); drawCorner(x2, y2, -1, -1);
  [0, 8 * u].forEach(d => { ctx.moveTo(x1 + c, y1 + d); ctx.lineTo(x2 - c, y1 + d); ctx.moveTo(x1 + c, y2 - d); ctx.lineTo(x2 - c, y2 - d); });
  [0, 12 * u].forEach(d => { ctx.moveTo(x1 + d, y1 + c); ctx.lineTo(x1 + d, y2 - c); ctx.moveTo(x2 - d, y1 + c); ctx.lineTo(x2 - d, y2 - c); });
  ctx.stroke();

  // Text stack, bottom up. Sizes and ink-to-ink gaps are 300 DPI pixels at 8.5" wide: [print, kindle].
  const K = kindle ? 1 : 0;
  const bold = (f: CoverFont) => kindle && style.kindleBold ? { ...f, weight: 700 } : f;
  const tag = kindle ? [] : (() => { const v = t.tagline.trim(); return !v ? [] : v.includes("\n") ? v.split("\n").map(l => l.trim()).filter(Boolean) : v.length > 48 ? balance(v) : [v]; })();
  const sans: CoverFont = { family: SANS, weight: 400 };
  type Item = { kind: "text"; str: string; f: CoverFont; size: number; max: number; gap: number; fill?: boolean } | { kind: "sep"; gap: number }
    | { kind: "pair"; num: string; top: string; bottom: string; f: CoverFont; g: CoverFont; size: number; max: number; gap: number };
  const items: Item[] = []; // each `gap` is the space above the item below it
  const add = (str: string, f: CoverFont, size: number[], max: number[], gap: number[]) => { if (str.trim()) items.push({ kind: "text", str: f.upper ? str.trim().toUpperCase() : str.trim(), f, size: size[K], max: max[K], gap: gap[K] }); };
  add(t.author, bold(style.author), [75, 115], [.62, .66], [0, 0]);
  items.push({ kind: "sep", gap: [95, 110][K] });
  tag.slice().reverse().forEach((l, i) => add(l, sans, [72, 72], [.76, .76], [i ? 28 : 95, 0]));
  const big = t.bigNumber && t.title2.trim() ? /^(\d+)\s+(.+)$/.exec(t.subtitle.trim()) : null;
  const up = (f: CoverFont, v: string) => f.upper ? v.toUpperCase() : v;
  if (big) items.push({ kind: "pair", num: big[1], top: up(bold(style.title), t.title2.trim()), bottom: up(style.line, big[2]), f: bold(style.title), g: style.line, size: [187, 230][K], max: [.82, .8][K], gap: [tag.length ? 125 : 105, 125][K] });
  else {
    add(t.subtitle, style.line, [132, 187], [.77, .77], [tag.length ? 125 : 105, 125]);
    add(t.title2, bold(style.title), [297, 396], [.82, .8], [60, 80]);
  }
  add(t.title1, bold(style.title), [462, 616], [.82, .8], [45, 60]);
  if (t.fill && t.title1.trim()) (items.at(-1) as Extract<Item, { kind: "text" }>).fill = true;
  const r0 = (kindle ? 20 : 15) * s;
  const fontOf = (f: CoverFont, px: number) => `${f.weight} ${px}px ${f.family}`;
  // Lays the stack out at `k` times the sizes and gaps; draws it when asked. Returns the top of the highest ink.
  const run = (k: number, draw: boolean) => {
    let top = y2 - (kindle ? 120 : 95) * s; // the author's baseline
    let first = true;
    for (const it of items) {
      if (it.kind === "sep") {
        const r = r0 * k, cy = top - it.gap * s * k - r * 2;
        if (draw) {
          const gap = r * 2 + 18 * s * k, half = (kindle ? .25 : .22) * w;
          ctx.strokeStyle = t.lines; ctx.lineWidth = (kindle ? 6 : 3.6) * s; ctx.beginPath();
          ctx.moveTo(cx - half, cy); ctx.lineTo(cx - gap, cy); ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + half, cy); ctx.stroke();
          [[-r, 0], [r, 0], [0, -r], [0, r]].forEach(([dx, dy]) => { ctx.beginPath(); ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2); ctx.stroke(); });
          const d = (kindle ? 11 : 8) * s * k; ctx.fillStyle = t.lines; ctx.beginPath(); ctx.moveTo(cx - d, cy); ctx.lineTo(cx, cy - d); ctx.lineTo(cx + d, cy); ctx.lineTo(cx, cy + d); ctx.closePath(); ctx.fill();
        }
        top = cy - r * 2; first = false; continue;
      }
      if (it.kind === "pair") {
        // Both lines are set to one width; the number's ink spans from the top line's cap to the bottom line's base.
        const fit = (f: CoverFont, str: string, px: number) => { ctx.font = fontOf(f, px); ctx.letterSpacing = `${(f.spacing ?? 0) * px}px`; return ctx.measureText(str); };
        let sT = it.size * s * k * 1.25, sB = it.size * s * k, line = 0, nSize = 0, nW = 0, total = 0, mT!: TextMetrics, mB!: TextMetrics, mN!: TextMetrics;
        const pad = () => .12 * sB, lead = () => .3 * sB;
        for (let pass = 0; pass < 4; pass++) {
          mT = fit(it.f, it.top, sT); line = mT.width;
          mB = fit(it.g, it.bottom, sB); sB *= line / mB.width; mB = fit(it.g, it.bottom, sB);
          const inkH = mT.actualBoundingBoxAscent + lead() + mB.actualBoundingBoxAscent;
          mN = fit(it.f, it.num, 100); nSize = 100 * inkH / mN.actualBoundingBoxAscent; mN = fit(it.f, it.num, nSize); nW = mN.width;
          total = nW + pad() + line;
          if (total <= it.max * w) break;
          const f = it.max * w / total; sT *= f; sB *= f;
        }
        const baseB = first ? top : top - it.gap * s * k - mB.actualBoundingBoxDescent, baseT = baseB - mB.actualBoundingBoxAscent - lead();
        const left = cx - total / 2, tx = left + nW + pad();
        if (draw) {
          ctx.fillStyle = t.text; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
          fit(it.f, it.num, nSize); ctx.fillText(it.num, left, baseB);
          fit(it.f, it.top, sT); ctx.fillText(it.top, tx, baseT);
          fit(it.g, it.bottom, sB); ctx.fillText(it.bottom, tx, baseB);
        }
        ctx.letterSpacing = "0px";
        top = baseT - mT.actualBoundingBoxAscent; first = false; continue;
      }
      let size = it.size * s * k;
      const sp = it.f.spacing ?? 0, set = () => { ctx.font = fontOf(it.f, size); ctx.letterSpacing = `${sp * size}px`; };
      set();
      while (size > 8 && ctx.measureText(it.str).width > it.max * w) { size *= .97; set(); }
      const m = ctx.measureText(it.str);
      const base = first ? top : top - it.gap * s * k - m.actualBoundingBoxDescent;
      if (draw && it.fill && t.fill) fillWithImage(ctx, it.str, cx + sp * size / 2, base, m, t.text, t.fill, t.fillOpacity ?? 1);
      else if (draw) { ctx.fillStyle = t.text; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.fillText(it.str, cx + sp * size / 2, base); }
      ctx.letterSpacing = "0px";
      top = base - m.actualBoundingBoxAscent; first = false;
    }
    return top;
  };
  // Grow into spare room (titles stay capped by width), shrink if it reaches the art; split what's left above and below.
  let k = kindle ? 1.3 : 1.15;
  while (k > .55 && run(k, false) < limit) k *= .97;
  ctx.translate(0, -Math.max(0, run(k, false) - limit) / 2);
  run(k, true);
  ctx.restore();
}

// One centred line of text with `img` covering its letters (cropped to fill the word's ink box) over `colour` at
// `opacity`, drawn on a scratch canvas so `source-atop` only touches the word's own pixels.
function fillWithImage(ctx: CanvasRenderingContext2D, str: string, x: number, base: number, m: TextMetrics, colour: string, img: Img, opacity: number) {
  const left = Math.floor(x - m.actualBoundingBoxLeft), top = Math.floor(base - m.actualBoundingBoxAscent);
  const bw = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + 2, bh = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) + 2;
  const c = document.createElement("canvas"); c.width = bw; c.height = bh;
  const g = c.getContext("2d")!;
  g.font = ctx.font; g.letterSpacing = ctx.letterSpacing; g.textAlign = "center"; g.textBaseline = "alphabetic";
  g.fillStyle = colour; g.fillText(str, x - left, base - top);
  g.globalCompositeOperation = "source-atop"; g.globalAlpha = opacity; g.imageSmoothingQuality = "high";
  const k = Math.max(bw / img.width, bh / img.height), iw = img.width * k, ih = img.height * k;
  g.drawImage(img, (bw - iw) / 2, (bh - ih) / 2, iw, ih);
  ctx.drawImage(c, left, top);
}

// A high-quality JPEG of the canvas tagged with its print resolution (JFIF density; browsers write 1:1 aspect only).
export async function jpegWithDpi(canvas: HTMLCanvasElement, dpi: number) {
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob(b => b ? ok(b) : fail(new Error("Could not encode the JPEG")), "image/jpeg", .95));
  const jpg = new Uint8Array(await blob.arrayBuffer());
  // SOI, then the APP0 "JFIF\0" segment: units at byte 13 (1 = dots per inch), X and Y density at 14 and 16.
  if (jpg[2] === 0xff && jpg[3] === 0xe0 && String.fromCharCode(...jpg.subarray(6, 10)) === "JFIF") {
    const view = new DataView(jpg.buffer, jpg.byteOffset);
    jpg[13] = 1; view.setUint16(14, dpi); view.setUint16(16, dpi);
  }
  return new Blob([jpg], { type: "image/jpeg" });
}
