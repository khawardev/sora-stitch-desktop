// Borders for cross stitch charts: the same presets as tapestry and filet (lib/tapestry.ts framePanel), stitched in one
// thread around the design, plus postage-stamp borders (cross stitch only). Blank fabric plays the background, so corner
// trims only fill blank squares and never cover the design; the chart grows by the border, so nothing is cut.
import { FRAME_STYLES, framePanel, type FrameStyle, type TapestryPattern } from "./tapestry";
import { MAX_CHART_HEIGHT, MAX_CHART_WIDTH, threadKey, trimPattern } from "./pattern";
import { shiftBackstitch } from "./backstitch";
import type { Pattern, Thread } from "./types";

export const CROSS_STYLES = [
  ...FRAME_STYLES,
  { id: "stamp", label: "Stamp", blurb: "Postage stamp: a perforated edge all round" },
  { id: "stamp-caption", label: "Stamp + caption", blurb: "Postage stamp with room at the bottom for text" },
] as const;
export type CrossStyle = FrameStyle | "stamp" | "stamp-caption";
// A locked square: 0 blank fabric, 1 the border thread.
type Lock = [index: number, value: 0 | 1];
// What a border added, so it can be swapped, removed, or re-applied after the chart is regenerated or resized.
// `extra`: rows added below the design on top of `grow` (the stamp's caption strip).
export type CrossBorder = { style: CrossStyle; width: number; thread: Thread; pad: boolean; grow: number; extra: number; painted: number[]; canvas: Pattern["canvas"]; size: { width: number; height: number };
  // Every square the border owns (band, gaps between teeth, corner trims). Hand edits can't change them.
  locked: Lock[] };

// Postage stamp, all in the border thread: a solid band whose outer edge is a zigzag of triangular teeth (2 rows deep,
// one every 4 stitches: 1 then 3 wide), measured from each corner so both ends match and every corner is cut on the
// diagonal. Band width adds solid rows inside the teeth (at least 2); space around the design adds 2 more. The caption
// variant adds a strip below the design for text.
const TOOTH = [(a: number) => a % 4 === 2, (a: number) => a % 4 !== 0]; // row 0 (outermost), row 1
function stamp(t: Pattern, f: number, n: number, pad: boolean, caption: boolean) {
  const g = 2 + Math.max(2, n) + (pad ? 2 : 0), extra = caption ? Math.max(9, Math.round(t.height * 0.15)) : 0;
  const w = t.width + 2 * g, h = t.height + 2 * g + extra;
  if (w > MAX_CHART_WIDTH || h > MAX_CHART_HEIGHT) throw new Error(`A chart can be at most ${MAX_CHART_WIDTH} stitches on a side: use a narrower border.`);
  const cells = new Array<number>(w * h), locked: Lock[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (x >= g && y >= g && x < g + t.width && y < g + t.height) { cells[i] = t.cells[(y - g) * t.width + x - g]; continue; }
    // Inside the teeth unless it falls in a notch of any edge it is near (corners: both edges).
    const ax = Math.min(x, w - 1 - x), ay = Math.min(y, h - 1 - y);
    const on = (ay >= 2 || TOOTH[ay](ax)) && (ax >= 2 || TOOTH[ax](ay));
    cells[i] = on ? f : -1;
    // The caption strip stays editable, for text.
    if (!(caption && y >= g + t.height && y < h - g && x >= g && x < w - g)) locked.push([i, on ? 1 : 0]);
  }
  return { width: w, height: h, cells, grow: g, extra, locked };
}

// `pad` false: the border hugs the stitched design (no blank canvas space or inner strip between them).
export function addBorder(p: Pattern, style: CrossStyle, width: number, thread: Thread, pad = true): { pattern: Pattern; border: CrossBorder } {
  const t = trimPattern(pad ? p : { ...p, canvas: undefined });
  const ensure = (list: Thread[], th: Thread): [Thread[], number] => { const i = list.findIndex(x => threadKey(x) === threadKey(th)); return i >= 0 ? [list, i] : [[...list, th], list.length]; };
  const [palette, f] = ensure(t.palette, thread);
  let r: { width: number; height: number; cells: number[]; grow: number; extra: number; locked: Lock[] }, painted: number[] = [];
  if (style === "stamp" || style === "stamp-caption") {
    r = stamp(t, f, Math.max(1, Math.round(width)), pad, style === "stamp-caption");
  } else {
    const blank = palette.length;
    const panel = { width: t.width, height: t.height, cells: t.cells.map(c => (c < 0 ? blank : c)), palette: [...palette, { hex: "#ffffff" }] } as unknown as TapestryPattern;
    const fr = framePanel(panel, style, f, width, Math.min(MAX_CHART_WIDTH, MAX_CHART_HEIGHT), blank, pad);
    const g = fr.frame!.grow, cells = fr.cells.map(c => (c === blank ? -1 : c)), w = fr.width, h = fr.height, locked: Lock[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < g || y < g || x >= w - g || y >= h - g) locked.push([y * w + x, cells[y * w + x] === f ? 1 : 0]);
    for (const i of fr.frame!.painted) { const x = i % t.width, j = (i - x) / t.width * w + w * g + x + g; locked.push([j, cells[j] === f ? 1 : 0]); }
    painted = fr.frame!.painted;
    r = { width: w, height: h, cells, grow: g, extra: 0, locked };
  }
  const g = r.grow;
  return {
    pattern: { ...t, width: r.width, height: r.height, cells: r.cells, palette, testStitched: false, canvas: { left: 0, top: 0, width: r.width, height: r.height }, ...(t.backstitch ? { backstitch: shiftBackstitch(t.backstitch, g, g) } : {}) },
    border: { style, width, thread, pad, grow: g, extra: r.extra, painted, canvas: t.canvas, size: { width: r.width, height: r.height }, locked: r.locked },
  };
}

// Where text goes for a corner or edge centre: inside the border if there is one (Stamp + caption: the bottom row is
// centred in the caption strip). Space from the edge: about 7% of the chart, at least 3 squares.
export function textSpot(p: Pattern, clip: { w: number; h: number }, v: "top" | "bottom", h: "left" | "center" | "right", border: CrossBorder | null) {
  const W = p.width, H = p.height, on = border && hasBorder(p, border) ? border : null, g = on?.grow ?? 0;
  const pad = Math.max(3, Math.round(Math.min(W - 2 * g, H - 2 * g) * 0.07));
  const left = h === "left" ? g + pad : h === "right" ? W - g - pad - clip.w : Math.floor((W - clip.w) / 2);
  const top = v === "top" ? g + pad : on?.extra ? H - g - on.extra + Math.floor((on.extra - clip.h) / 2) : H - g - pad - clip.h;
  return { left: Math.max(0, left), top: Math.max(0, top) };
}

// True while the chart still carries this border (not undone, resized or replaced since).
export function hasBorder(p: Pattern, b: CrossBorder) {
  const t = trimPattern(p);
  return t.width === b.size.width && t.height === b.size.height;
}

// Crops the border off and blanks the corner squares it painted; hand edits inside the design are kept.
export function removeBorder(p: Pattern, b: CrossBorder): Pattern {
  const t = trimPattern(p), g = b.grow, width = t.width - 2 * g, height = t.height - 2 * g - b.extra, cells: number[] = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) cells.push(t.cells[(y + g) * t.width + x + g]);
  for (const i of b.painted) cells[i] = -1;
  const { canvas: _old, ...rest } = t; void _old;
  return { ...rest, width, height, cells, testStitched: false, ...(b.canvas ? { canvas: b.canvas } : {}), ...(t.backstitch ? { backstitch: shiftBackstitch(t.backstitch, -g, -g) } : {}) };
}

// Puts the border's squares back after a hand edit (paint, erase, paste, recolour, thread swap...), so the border is locked.
export function lockBorder(next: Pattern, b: CrossBorder): Pattern {
  if (next.width !== b.size.width || next.height !== b.size.height) return next;
  let palette = next.palette;
  const index = (th: Thread) => { let i = palette.findIndex(x => threadKey(x) === threadKey(th)); if (i < 0) { palette = [...palette, th]; i = palette.length - 1; } return i; };
  const values = [-1, index(b.thread)];
  const cells = [...next.cells];
  let changed = palette !== next.palette;
  for (const [i, v] of b.locked) if (cells[i] !== values[v]) { cells[i] = values[v]; changed = true; }
  return changed ? { ...next, cells, palette } : next;
}
