// The listing video (1080×1080): the finished design, then the same design stitched thread by thread, darkest first and
// row by row, then the total. A bundle shows all its designs, stitches up to three of them and ends on all of them.
// Two looks, like the infographics: SoraStitch (listing-graphics.ts) and the grid look of every other shop
// (listing-grid.ts). Always solid stitches, whatever style the previews use. Shared by the browser and MCP exports.
import { strokeBackstitch } from "./backstitch";
import { brand } from "./brand";
import { loadCanvasFonts } from "./canvas-fonts";
import { card, frame, label, setTheme } from "./listing-graphics";
import { trimPattern } from "./pattern";
import { bundlePreview, recordCanvas } from "./pattern-video";
import { chartRgb, renderPatternStitchCanvas } from "./stitch-texture";
import type { Pattern } from "./types";

export const W = 1080, H = 1080;
const L = 60, R = 1020, EDGE = "#cfd6e2";
// Under 10 seconds: 9 s for one design, 9.5 s for a bundle.
export const FADE = 300, INTRO = 1000, STITCH = 6000, END = 1700;
const BUNDLE_MS = 9500, BUNDLE_END = 1500;
// How much of a thread's time it stays finished before the next one starts.
const REST = 0.14;
type Ctx = CanvasRenderingContext2D;
type Used = { code: string; name: string; rgb: number[]; cells: number[] };
const luma = (rgb: number[]) => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
const css = (rgb: number[]) => `rgb(${rgb.join()})`;
const darkFirst = (a: Used, b: Used) => luma(a.rgb) - luma(b.rgb);

// The design's threads in the order they are stitched, each with its cells from the top row down.
export function videoThreads(p: Pattern): Used[] {
  const cells: number[][] = p.palette.map(() => []);
  p.cells.forEach((c, i) => { if (c >= 0) cells[c].push(i); });
  return p.palette.map((t, i) => ({ code: t.code.startsWith("DMC") || t.code.includes("+") ? t.code : `DMC ${t.code}`, name: t.name, rgb: chartRgb(t), cells: cells[i] })).filter(t => t.cells.length).sort(darkFirst);
}
// Which designs of a bundle are stitched: up to three, spread from the first to the last.
export const videoPicks = (count: number) => { const n = Math.min(3, count); return Array.from({ length: n }, (_, i) => n === 1 ? 0 : Math.round(i * (count - 1) / (n - 1))); };
// Stitches sewn of each thread `ms` into a design that takes `duration`. Bigger threads get more time, small ones enough to see.
export function sewnAt(counts: number[], duration: number, ms: number) {
  const weights = counts.map(n => Math.sqrt(n) + 4), sum = weights.reduce((a, b) => a + b, 0);
  let from = 0, current = 0;
  const sewn = counts.map((n, i) => {
    const time = duration * weights[i] / sum, done = Math.max(0, Math.min(1, (ms - from) / (time * (1 - REST))));
    if (ms >= from) current = i;
    from += time;
    return Math.round(n * done);
  });
  return { sewn, current };
}

// The parts every 1:1 video shares (crochet-video.ts too): the shop's page with the heading and `facts`, and the captions
// under the design's `area`.
export function videoPage({ title, shop, facts }: { title: string; shop: string; facts: string[] }) {
  const T = setTheme(shop), grid = T.id === "fable", name = title.trim();
  const spelled = (t: string) => grid ? t.replaceAll("olour", "olor") : t;
  const make = () => { const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H; return { canvas, ctx: canvas.getContext("2d")! }; };
  const area = grid ? { x: 0, y: 0, w: W, h: 646 } : { x: L, y: 172, w: R - L, h: 656 }, room = { w: R - L - 70, h: area.h - 70 };

  // Text, drawn smaller when wider than `max`.
  function text(c: Ctx, t: string, x: number, y: number, size: number, { weight = 500, serif = false, soft = false, align = "left" as CanvasTextAlign, tight = 0, max = 0 } = {}) {
    const set = () => { c.font = `${weight} ${size}px ${serif ? T.serif : T.sans}`; c.letterSpacing = `${-size * tight}px`; };
    set();
    const w = c.measureText(t).width;
    if (max && w > max) { size *= max / w; set(); }
    c.fillStyle = soft ? T.soft : T.ink; c.textAlign = align; c.textBaseline = "alphabetic"; c.fillText(t, x, y); c.letterSpacing = "0px";
  }

  // What never moves: the shop's page, the heading and the facts.
  facts = facts.map(spelled);
  const page = make();
  if (grid) {
    const c = page.ctx;
    c.fillStyle = T.page; c.fillRect(0, 0, W, H);
    let px = 88, lines: string[] = [];
    const wide = (t: string) => c.measureText(t).width > 590;
    const wrap = () => { c.font = `500 ${px}px ${T.serif}`; lines = []; for (const word of name.split(/\s+/)) { const last = lines.at(-1); if (last && !wide(`${last} ${word}`)) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word); } };
    for (wrap(); (lines.length > 2 || lines.some(wide)) && px > 40; px--) wrap();
    lines.slice(0, 4).forEach((t, i) => text(c, t, L - 3, 856 + px * 0.75 + i * px, px, { serif: true, tight: 0.028, max: 600 }));
    facts.forEach((t, i) => text(c, t, 700, 890 + i * 44, 31, { max: R - 700 }));
    text(c, T.wordmark ?? shop, 700, 1008, 27, { serif: true, max: R - 700 });
  } else {
    frame(page.ctx, W, H, "", shop, 104, 1026);
    text(page.ctx, name, W / 2, 104, 80, { serif: true, align: "center", max: R - L });
    label(page.ctx, [facts.join("  ·  ")], W / 2, 148, 20);
    card(page.ctx, area);
    page.ctx.fillStyle = "#fbfaf7"; page.ctx.fillRect(area.x + 1, area.y + 1, area.w - 2, area.h - 2);
  }

  const swatches = (c: Ctx, threads: { rgb: number[] }[], done: number) => {
    const step = grid ? (R - L) / threads.length : Math.min(50, (R - L) / threads.length), s = grid ? step : step * 0.8, x = grid ? L : W / 2 - (threads.length * step - step * 0.2) / 2;
    threads.forEach((t, i) => {
      const [y, h] = grid ? [790, 40] : [928, Math.max(24, s)];
      c.fillStyle = i < done ? css(t.rgb) : T.card; c.fillRect(x + i * step, y, s, h);
      c.strokeStyle = grid ? EDGE : i < done ? "rgba(0,0,0,0.3)" : "rgba(0,0,0,0.16)"; c.lineWidth = grid ? 2 : 1.5; c.strokeRect(x + i * step, y, s, h);
    });
  };
  const band = (c: Ctx) => { c.fillStyle = T.gold; c.fillRect(0, 646, W, 124); };
  const headline = (c: Ctx, t: string) => {
    if (grid) { band(c); text(c, t, L, 724, 46, { serif: true, tight: 0.015, max: R - L }); }
    else text(c, t, W / 2, 894, 50, { serif: true, align: "center", max: R - L });
  };
  // The thread in use (`rgb`: its swatch), how many stitches are in, and where we are.
  const status = (c: Ctx, t: { code: string; name: string; rgb?: number[] }, sewn: string, where: string) => {
    if (grid) band(c);
    const s = grid ? 76 : 64, top = grid ? 670 : 846, y1 = grid ? 704 : 872, y2 = grid ? 740 : 908, x = t.rgb ? L + s + 22 : L;
    if (t.rgb) { c.fillStyle = css(t.rgb); c.fillRect(L, top, s, s); c.strokeStyle = grid ? T.ink : "rgba(0,0,0,0.3)"; c.lineWidth = 2; c.strokeRect(L, top, s, s); }
    const strong = grid ? { px: 36, serif: true } : { px: 31, weight: 700 }, small = grid ? { px: 26 } : { px: 24, soft: true };
    const put = (v: string, px: number, y: number, right: boolean, o: object) => text(c, v, right ? R : x, y, px, { ...o, align: right ? "right" : "left", max: right ? 320 : 530 });
    put(t.code, strong.px, y1, false, strong); put(t.name, small.px, y2, false, small);
    put(grid ? sewn : where, grid ? strong.px : small.px, y1, true, grid ? strong : small); put(grid ? where : sewn, grid ? small.px : strong.px, y2, true, grid ? small : strong);
  };
  return { grid, spelled, make, area, room, page, swatches, headline, status };
}

export function stitchVideo(designs: Pattern[], { title, shop }: { title: string; shop: string }) {
  const list = designs.map(trimPattern), bundle = list.length > 1;
  const all = list.map(videoThreads), total = all.flat().reduce((n, t) => n + t.cells.length, 0);
  if (!total) throw new Error("There are no stitches to show in a video.");
  const merged = [...new Map(all.flat().map(t => [`${t.code}:${t.rgb}`, t])).values()].sort(darkFirst);
  const size = (k: "width" | "height") => Math.max(...designs.map((d, i) => d.canvas ? d[k] : list[i][k]));
  const facts = [`${list.some(p => p.width !== list[0].width || p.height !== list[0].height) ? "Up to " : ""}${size("width")} × ${size("height")} stitches`, `${merged.length} DMC ${merged.length === 1 ? "colour" : "colours"}`];
  const { grid, spelled, make, area, room, page, swatches, headline, status } = videoPage({ title: title.trim() || "Cross stitch pattern", shop, facts });
  const sewnText = (n: number) => `${n.toLocaleString("en-US")} stitches`;

  // One design being stitched: its fabric and its stitched picture, drawn whole stitches at a time. Big charts are drawn
  // at whole pixels per stitch too and scaled down to fit.
  const scene = (p: Pattern, threads: Used[], where: string | null) => {
    const fit = Math.min(40, room.w / p.width, room.h / p.height), cell = fit >= 8 ? Math.floor(fit) : Math.ceil(fit), pitch = Math.min(fit, cell);
    const w = p.width * pitch, h = p.height * pitch, x0 = Math.round(area.x + (area.w - w) / 2), y0 = Math.round(area.y + (area.h - h) / 2);
    const stitched = renderPatternStitchCanvas(p, p.palette.map(t => t.rgb as [number, number, number]), cell, true, "solid", true), fabric = make(), sewn = document.createElement("canvas");
    sewn.width = stitched.width; sewn.height = stitched.height;
    const f = fabric.ctx, s = sewn.getContext("2d")!, real = stitched.width / p.width;
    f.drawImage(page.canvas, 0, 0);
    // Aida holes, left out where they would only be noise.
    if (pitch >= 5) {
      f.save(); f.beginPath(); f.rect(area.x, area.y, area.w, area.h); f.clip(); f.fillStyle = grid ? "rgba(20,38,74,0.20)" : "rgba(30,20,15,0.20)";
      for (let y = y0 - Math.ceil((y0 - area.y) / pitch) * pitch; y <= area.y + area.h; y += pitch) for (let x = x0 - Math.ceil((x0 - area.x) / pitch) * pitch; x <= area.x + area.w; x += pitch) { f.beginPath(); f.arc(x, y, 1.25, 0, Math.PI * 2); f.fill(); }
      f.restore();
    }
    const counts = threads.map(t => t.cells.length), count = counts.reduce((a, b) => a + b, 0);
    let drawn = counts.map(() => 0), outlined = false;
    // The chart as it is `ms` into `duration`, with its caption.
    const at = (c: Ctx, ms: number, duration: number) => {
      const now = sewnAt(counts, duration, ms);
      if (now.sewn.some((n, i) => n < drawn[i])) { s.clearRect(0, 0, sewn.width, sewn.height); drawn = counts.map(() => 0); outlined = false; }
      threads.forEach((t, i) => { for (; drawn[i] < now.sewn[i]; drawn[i]++) { const k = t.cells[drawn[i]], x = k % p.width * real, y = Math.floor(k / p.width) * real; s.drawImage(stitched, x, y, real, real, x, y, real, real); } });
      const sum = drawn.reduce((a, b) => a + b, 0);
      // Backstitch goes on last, over the crosses.
      if (sum === count && !outlined) { strokeBackstitch(s, p.backstitch, real, 0, 0); outlined = true; }
      c.drawImage(fabric.canvas, 0, 0); c.drawImage(sewn, x0, y0, w, h);
      if (where === null) status(c, threads[now.current], sewnText(sum), spelled(`Colour ${now.current + 1} of ${threads.length}`)); else status(c, threads[now.current], sewnText(sum), where);
      swatches(c, threads, now.current + 1);
    };
    const finished = (c: Ctx) => { c.drawImage(fabric.canvas, 0, 0); c.drawImage(stitched, x0, y0, w, h); strokeBackstitch(c, p.backstitch, pitch, x0, y0); };
    return { at, finished };
  };

  const picks = (bundle ? videoPicks(list.length) : [0]).filter(i => all[i].length);
  const scenes = picks.map(i => scene(list[i], all[i], bundle ? `Design ${i + 1} of ${list.length}` : null));
  const still = (caption: string) => {
    const { canvas, ctx } = make();
    if (!bundle) scenes[0].finished(ctx);
    else {
      const every = bundlePreview(list.map(p => { const c = renderPatternStitchCanvas(p, p.palette.map(t => t.rgb as [number, number, number]), Math.max(1, Math.round(800 / Math.max(p.width, p.height))), true, "solid", true); strokeBackstitch(c.getContext("2d")!, p.backstitch, c.width / p.width, 0, 0); return c; }), Math.round(1800 * (area.h - 30) / (R - L - 20)));
      const k = (R - L - 20) / every.width;
      ctx.drawImage(page.canvas, 0, 0); ctx.drawImage(every, area.x + (area.w - every.width * k) / 2, area.y + (area.h - every.height * k) / 2, every.width * k, every.height * k);
    }
    headline(ctx, caption); swatches(ctx, merged, merged.length);
    return canvas;
  };
  const intro = still(bundle ? `${list.length} designs in one bundle` : spelled("Stitched colour by colour")), outro = still(`${total.toLocaleString("en-US")} stitches in total`);

  // Each design fades in from the picture before it, is stitched, and (in a bundle) holds for a moment.
  const each = bundle ? (BUNDLE_MS - INTRO - BUNDLE_END) / scenes.length : FADE + STITCH, hold = bundle ? 200 : 0, work = each - FADE - hold;
  const endAt = INTRO + each * scenes.length, durationMs = endAt + (bundle ? BUNDLE_END : END);
  const { canvas, ctx } = make(), before = make();
  let beforeOf = -1;
  const over = (image: HTMLCanvasElement, alpha: number) => { ctx.globalAlpha = alpha; ctx.drawImage(image, 0, 0); ctx.globalAlpha = 1; };
  // The last picture of scene `i`, kept for the fade into the next.
  const last = (i: number) => { if (beforeOf !== i) { scenes[i].at(before.ctx, work, work); beforeOf = i; } return before.canvas; };
  function frameAt(ms: number) {
    if (ms < INTRO) return over(intro, 1);
    if (ms >= endAt) {
      over(outro, 1);
      // One design ends on the same picture, so only its caption changes.
      if (bundle && ms < endAt + FADE) over(last(scenes.length - 1), 1 - (ms - endAt) / FADE);
      return;
    }
    const i = Math.min(scenes.length - 1, Math.floor((ms - INTRO) / each)), t = ms - INTRO - i * each;
    scenes[i].at(ctx, Math.min(work, t - FADE), work);
    if (t < FADE) over(i ? last(i - 1) : intro, 1 - t / FADE);
  }
  return { canvas, width: W, height: H, durationMs, frame: frameAt };
}

export async function createStitchVideo(designs: Pattern[], title: string, onProgress: (message: string) => void): Promise<{ blob: Blob; extension: string }> {
  onProgress("Preparing stitch video…");
  await loadCanvasFonts();
  const v = stitchVideo(designs, { title, shop: brand(designs[0].pdfSettings).name });
  return recordCanvas(v.canvas, v.durationMs, v.frame, percent => onProgress(`Recording stitch video… ${percent}%`));
}
