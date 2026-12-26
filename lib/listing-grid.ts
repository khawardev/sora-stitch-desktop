// Fable & Row's listing infographics: a clean grid on white. Heavy left-aligned Inter Tight headings, the shop name top
// right, thin rules, and one mustard highlight. Each craft (cross stitch, tapestry, filet) passes its own charts and
// words to these layouts. Everything is laid out on a 2000px square (a cover may be taller) and scaled.
import type { Theme } from "./brand";

type Ctx = CanvasRenderingContext2D;
export type Box = { x: number; y: number; w: number; h: number };
export type Draw = (ctx: Ctx, box: Box) => void;
const L = 110, R = 1890, EDGE = "#cfd6e2";
// The wall behind photos and hoops: a soft denim blue-grey instead of SoraStitch's linen.
export const GRID_WALL = "#dfe5ec";

export function createGrid(ctx: Ctx, S: number, look: Theme, shop: string, H = 2000) {
  const name = look.wordmark ?? shop;
  ctx.setTransform(S / 2000, 0, 0, S / 2000, 0, 0);
  ctx.fillStyle = look.page; ctx.fillRect(0, 0, 2000, H);

  const setFont = (size: number, bold: boolean) => { ctx.font = `500 ${size}px ${bold ? look.serif : look.sans}`; };
  // One line of text, drawn smaller when wider than `max`.
  function line(t: string, x: number, y: number, size: number, { bold = false, soft = false, max = 0, align = "left" as CanvasTextAlign, tight = 0 } = {}) {
    // Tighter heading letters where the canvas supports it.
    ctx.letterSpacing = `${-size * tight}px`;
    setFont(size, bold);
    const w = ctx.measureText(t).width;
    if (max && w > max) { size *= max / w; ctx.letterSpacing = `${-size * tight}px`; setFont(size, bold); }
    ctx.fillStyle = soft ? look.soft : look.ink; ctx.textAlign = align; ctx.textBaseline = "alphabetic";
    ctx.fillText(t, x, y);
    ctx.letterSpacing = "0px";
    return size;
  }
  function wrap(t: string, size: number, bold: boolean, max: number) {
    setFont(size, bold);
    const out: string[] = [];
    for (const w of t.split(/\s+/)) { const last = out.at(-1); if (last && ctx.measureText(`${last} ${w}`).width <= max) out[out.length - 1] = `${last} ${w}`; else out.push(w); }
    return out;
  }
  const rule = (y: number, x = L, w = R - L, h = 4, color = look.ink) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  const mark = (x = R, y = 148, align: CanvasTextAlign = "right") => line(name, x, y, 44, { bold: true, align, max: 480 });
  const title = (lines: string[], max = 1200) => lines.forEach((t, i) => line(t, L - 6, 262 + i * 196, 208, { bold: true, tight: 0.028, max }));

  return {
    // A cover: the heading, the photo, then facts, the shop name and a mustard tag. Without facts the photo runs edge to
    // edge to the bottom with the tag on it; without a heading it starts at the top.
    cover(heading: string[], tag: string, art: Draw, facts: [string, string][] = []) {
      setFont(190, true);
      let size = 190, lines = heading;
      const widest = () => Math.max(...lines.map(t => ctx.measureText(t).width));
      // One long line (a pattern's name) breaks in two rather than shrinking away.
      if (heading.length === 1 && widest() > 1780 / 0.72) { size = 150; do lines = wrap(heading[0], size, true, 1780); while (lines.length > 2 && --size > 60); }
      else if (heading.length) size = Math.min(190, 190 * 1780 / widest());
      lines.forEach((t, i) => line(t, L - 6, 90 + size * 0.75 + i * size, size, { bold: true, tight: 0.028, max: R - L }));
      const y = lines.length ? 170 + size * (lines.length - 0.25) : 0, box = facts.length ? { x: L, y, w: R - L, h: H - 370 - y } : { x: 0, y, w: 2000, h: H - y };
      ctx.save(); ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip(); art(ctx, box); ctx.restore();
      setFont(64, true);
      const w = ctx.measureText(tag).width + 88;
      const label = (x: number, top: number) => { ctx.fillStyle = look.gold; ctx.fillRect(x, top, w, 130); line(tag, x + 44, top + 88, 64, { bold: true }); };
      if (!facts.length) return label(L, y);
      const col = (R - L) / facts.length;
      setFont(62, true);
      const fs = Math.min(62, 62 * (col - 40) / Math.max(...facts.map(f => ctx.measureText(f[0]).width)));
      facts.forEach(([a, b], i) => { line(a, L + i * col, H - 270, fs, { bold: true, tight: 0.015 }); line(b, L + i * col, H - 208, 44, { soft: true, max: col - 40 }); });
      mark(L, H - 78, "left"); label(R - w, H - 160);
    },
    // What the buyer gets: three PDF pages in a row, four counts under a rule.
    included(heading: string[], pages: Draw[], counts: [string, string, string][]) {
      title(heading); mark();
      pages.forEach((draw, i) => {
        const b = { x: L + i * 610, y: 600, w: 560, h: 792 };
        ctx.save(); draw(ctx, b); ctx.restore();
        ctx.strokeStyle = EDGE; ctx.lineWidth = 3; ctx.strokeRect(b.x, b.y, b.w, b.h);
      });
      rule(1510);
      counts.forEach(([n, a, b], i) => { const x = L + i * 445; line(n, x, 1692, 150, { bold: true, tight: 0.03, max: 400 }); line(a, x, 1776, 46, { soft: true, max: 415 }); line(b, x, 1836, 46, { soft: true, max: 415 }); });
    },
    // A PDF page in miniature: heading, small line, then `body` in the space left (margins as printed).
    page(heading: string, sub: string, body: Draw): Draw {
      return (c, b) => {
        const m = b.w * 0.067;
        line(heading, b.x + m, b.y + m * 1.75, b.w * 0.058, { bold: true, max: b.w - 2 * m }); line(sub, b.x + m, b.y + m * 2.5, b.w * 0.026, { soft: true, max: b.w - 2 * m });
        body(c, { x: b.x + m, y: b.y + m * 3.3, w: b.w - 2 * m, h: b.h - m * 4.6 });
      };
    },
    // Finished size by fabric: the design top right, a full-width table, the project's own row in mustard.
    sizes(notes: string[], art: Draw, head: string[], rows: string[][], own: number, foot: string) {
      title(["Finished", "size"], 820); mark();
      notes.forEach((t, i) => line(t, L, 610 + i * 76, 58, { soft: true, max: 860 }));
      ctx.save(); art(ctx, { x: 1040, y: 240, w: 850, h: 780 }); ctx.restore();
      const cols = [L, L + 560, L + 1210], rh = Math.min(128, 640 / rows.length);
      head.forEach((t, i) => line(t, cols[i], 1150, 46, { bold: true }));
      rows.forEach((r, k) => {
        const y = 1190 + k * rh;
        if (k === own) { ctx.fillStyle = look.gold; ctx.fillRect(L - 36, y, R - L + 72, rh); }
        else if (k !== own + 1) rule(y, L - 36, R - L + 72, 3, EDGE);
        r.forEach((t, i) => line(t, cols[i], y + rh / 2 + 20, Math.min(58, rh * 0.5), { bold: k === own, max: 540 }));
      });
      line(foot, L, 1912, 46, { soft: true, max: R - L });
    },
    // Finished size for crochet and embroidery (a row may carry a thread colour): the design, its size in large type, then the facts in two ruled columns.
    facts(size: string[], art: Draw, columns: [string, string, string?][][], foot: string) {
      title(["Finished", "size"], 820); mark();
      line(size[0], L, 640, 96, { bold: true, tight: 0.02, max: 860 });
      size.slice(1).forEach((t, i) => line(t, L, 722 + i * 70, 54, { soft: true, max: 860 }));
      ctx.save(); art(ctx, { x: 1040, y: 240, w: 850, h: 780 }); ctx.restore();
      const most = Math.max(...columns.map(c => c.length)), rh = Math.min(150, 720 / most), fs = Math.min(46, rh * 0.52);
      columns.forEach((rows, c) => {
        const x = c ? 1040 : L, w = 850;
        rows.forEach(([a, b, swatch], k) => {
          const y = 1100 + k * rh;
          rule(y, x, w, 3, k ? EDGE : look.ink);
          if (swatch) { const s = rh * 0.6; ctx.fillStyle = swatch; ctx.fillRect(x + w - s, y + rh * 0.2, s, s); ctx.strokeStyle = EDGE; ctx.lineWidth = 3; ctx.strokeRect(x + w - s, y + rh * 0.2, s, s); }
          line(a, x, y + rh / 2 + fs * 0.36, fs, { bold: true, max: w * 0.34 }); 
          // A long value (gauge) takes two lines when the row has room, else it is drawn smaller.
          const two = rh >= 100 ? wrap(b, fs * 0.9, false, w * 0.63) : [b], parts = two.length === 2 ? two : [b];
          parts.forEach((t, i) => line(t, x + w * 0.37, y + rh / 2 + fs * (0.36 + (i - (parts.length - 1) / 2) * 1.1), parts.length > 1 ? fs * 0.9 : fs, { max: w * 0.63 - (swatch ? rh * 0.7 : 0) }));
        });
      });
      line(foot, L, 1912, 44, { soft: true, max: R - L });
    },
    // The finished design as large as fits, its name and three facts below a rule.
    preview(art: Draw, heading: string, facts: string[]) {
      ctx.save(); art(ctx, { x: L, y: 80, w: R - L, h: 1380 }); ctx.restore();
      rule(1530);
      let size = 150, lines = wrap(heading, size, true, 1050);
      // Two lines, or three small ones for a very long name.
      while (lines.length > (size > 100 ? 2 : 3) && size > 50) lines = wrap(heading, --size, true, 1050);
      lines.forEach((t, i) => line(t, L - 4, 1580 + size * 0.88 + i * size, size, { bold: true, tight: 0.028, max: 1050 }));
      facts.forEach((t, i) => line(t, 1230, 1640 + i * 74, 54, { max: 660 }));
      mark(1230, 1880, "left");
    },
    // The same part of the chart side by side, edge to edge, each way of reading it named below.
    panels(items: { draw: Draw; name: string; lines: [string, string] }[], foot: string) {
      const n = items.length, w = 2000 / n, pad = n > 2 ? 60 : L;
      items.forEach((it, i) => {
        const b = { x: i * w, y: 0, w, h: 1460 };
        ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y, b.w, b.h); ctx.clip(); it.draw(ctx, b); ctx.restore();
        if (i) { ctx.fillStyle = look.ink; ctx.fillRect(b.x - 6, 0, 12, 1460); }
        line(it.name, b.x + pad, 1636, n > 2 ? 78 : 120, { bold: true, tight: 0.028, max: w - 2 * pad });
        it.lines.forEach((t, k) => line(t, b.x + pad, 1716 + k * 64, n > 2 ? 44 : 50, { soft: true, max: w - pad * 1.5 }));
      });
      rule(1460, 0, 2000, 3, EDGE);
      line(foot, pad, 1902, 44, { bold: true, max: 900 });
      mark((n - 1) * w + pad, 1902, "left");
    },
    // Three numbered steps and a mustard band.
    order(steps: [string, string][], band: string) {
      title(["How it", "works"]); mark();
      steps.forEach(([a, b], i) => {
        const y = 620 + i * 345;
        rule(y); line(String(i + 1), L, y + 214, 220, { bold: true });
        line(a, 555, y + 126, 92, { bold: true, tight: 0.022, max: R - 555 }); line(b, 555, y + 212, 54, { soft: true, max: R - 555 });
      });
      ctx.fillStyle = look.gold; ctx.fillRect(0, 1700, 2000, 300);
      line(band, L, 1872, 64, { bold: true, tight: 0.015, max: R - L });
    },
  };
}
