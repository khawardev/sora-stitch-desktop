// Stitch-level edits for the MCP's paint_pattern tool: the editor's brush, eraser, Shift-line, selection copy/move/flip,
// recolour-in-selection and mirror tools as data, plus rectangles and flood fill. Coordinates are 1-based column/row
// numbers, as printed on the editor rulers, view_pattern and the PDF chart. A null thread is blank fabric (erase).
import { DMC, rgbToLab } from "../lib/pattern.ts";
import { brushArea } from "../lib/render.ts";
import { textCells } from "../lib/pixel-font.ts";
import { clearRect, copyRect, flipClip, mirrorHalf, pasteClip, scaleClip, type MirrorDirection, type Rect } from "../lib/selection.ts";
import type { Pattern } from "../lib/types.ts";

export type Point = [number, number];
export type Area = { x: number; y: number; w: number; h: number };
type ThreadCode = string | null;
export type PatternOp =
  | { op: "paint"; thread: ThreadCode; points: Point[]; brush?: number }
  | { op: "line"; thread: ThreadCode; from: Point; to: Point; brush?: number }
  | { op: "rect"; thread: ThreadCode; area: Area; outline?: boolean }
  | { op: "fill"; thread: ThreadCode; at: Point; diagonal?: boolean }
  | { op: "recolor"; from: string | string[]; to: ThreadCode; area?: Area }
  | { op: "smooth"; area?: Area; minSame?: number; passes?: number; keep?: string[] }
  | { op: "text"; text: string; at: Point; thread: string; font?: "5x7" | "3x5"; scale?: number; align?: "left" | "center"; background?: ThreadCode }
  | { op: "copy"; area: Area; to: Point; flip?: "horizontal" | "vertical"; move?: boolean }
  | { op: "resize"; area: Area; scale: number; to?: Point }
  | { op: "mirror"; direction: MirrorDirection; area?: Area };

export function applyOps(p: Pattern, ops: PatternOp[]): Pattern {
  const { width, height } = p, palette = [...p.palette];
  let cells = [...p.cells];
  // A DMC code's palette index, adding the thread when the chart doesn't use it yet.
  const thread = (code: ThreadCode) => {
    if (code === null) return -1;
    const at = palette.findIndex(t => t.code === code);
    if (at >= 0) return at;
    const dmc = DMC.find(t => t.code === code);
    if (!dmc) throw new Error(`Unknown DMC code ${code}. Use find_threads.`);
    return palette.push({ ...dmc }) - 1;
  };
  const index = ([x, y]: Point, label: string) => {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 1 || y < 1 || x > width || y > height) throw new Error(`${label} (${x}, ${y}) is outside the chart: columns 1-${width}, rows 1-${height}.`);
    return (y - 1) * width + x - 1;
  };
  const rect = (a: Area | undefined, label: string): Rect => {
    if (!a) return { x: 0, y: 0, w: width, h: height };
    index([a.x, a.y], `${label} start`);
    index([a.x + a.w - 1, a.y + a.h - 1], `${label} end`);
    return { x: a.x - 1, y: a.y - 1, w: a.w, h: a.h };
  };
  const stamp = (i: number, c: number, brush = 1) => {
    const b = brushArea(p, i, brush);
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) cells[y * width + x] = c;
  };

  ops.forEach((o, n) => {
    const label = `Edit ${n + 1} (${o.op})`;
    switch (o.op) {
      case "paint": { const c = thread(o.thread); for (const pt of o.points) stamp(index(pt, label), c, o.brush); break; }
      case "line": {
        // Same stepping as the editor's drag: one square per step along the longer axis.
        const c = thread(o.thread), a = index(o.from, label), b = index(o.to, label);
        const [x0, y0, x1, y1] = [a % width, Math.floor(a / width), b % width, Math.floor(b / width)], steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
        for (let s = 0; s <= steps; s++) stamp(Math.round(y0 + (y1 - y0) * s / steps) * width + Math.round(x0 + (x1 - x0) * s / steps), c, o.brush);
        break;
      }
      case "rect": {
        const c = thread(o.thread), r = rect(o.area, label);
        for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++)
          if (!o.outline || y === r.y || x === r.x || y === r.y + r.h - 1 || x === r.x + r.w - 1) cells[y * width + x] = c;
        break;
      }
      case "fill": {
        // Flood fill: every connected square of the clicked colour (blank included).
        const c = thread(o.thread), start = index(o.at, label), from = cells[start];
        if (from === c) break;
        const steps = o.diagonal ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]], stack = [start];
        cells[start] = c;
        while (stack.length) {
          const i = stack.pop()!, x = i % width, y = Math.floor(i / width);
          for (const [dx, dy] of steps) {
            const nx = x + dx, ny = y + dy, j = ny * width + nx;
            if (nx >= 0 && ny >= 0 && nx < width && ny < height && cells[j] === from) { cells[j] = c; stack.push(j); }
          }
        }
        break;
      }
      case "recolor": {
        const from = [o.from].flat().map(code => { const i = palette.findIndex(t => t.code === code); if (i < 0) throw new Error(`${label}: thread ${code} is not in this pattern.`); return i; });
        const c = thread(o.to), r = rect(o.area, label);
        for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (from.includes(cells[y * width + x])) cells[y * width + x] = c;
        break;
      }
      case "smooth": {
        // Majority filter: a stitch whose 8 neighbours are mostly (minSame+) one other thread takes that thread. Blank
        // fabric is never filled or counted, and `keep` threads (highlights, lettering) never change.
        const r = rect(o.area, label), minSame = o.minSame ?? 5, keep = new Set((o.keep ?? []).map(code => palette.findIndex(t => t.code === code)));
        for (let pass = 0; pass < (o.passes ?? 1); pass++) {
          const snap = [...cells];
          for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
            const i = y * width + x, v = snap[i];
            if (v < 0 || keep.has(v)) continue;
            const counts = new Map<number, number>();
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx, ny = y + dy, n = snap[ny * width + nx];
              if ((dx || dy) && nx >= 0 && ny >= 0 && nx < width && ny < height && n >= 0) counts.set(n, (counts.get(n) ?? 0) + 1);
            }
            const [best, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
            if (best !== undefined && best !== v && count >= minSame) cells[i] = best;
          }
        }
        break;
      }
      case "text": {
        const t = textCells(o.text, o.font, o.scale), c = thread(o.thread);
        const left = o.at[0] - 1 - (o.align === "center" ? Math.floor(t.width / 2) : 0), top = o.at[1] - 1;
        rect({ x: left + 1, y: top + 1, w: Math.max(1, t.width), h: t.height }, `${label} "${o.text}"`);
        if (o.background !== undefined) { const b = thread(o.background); for (let y = top; y < top + t.height; y++) cells.fill(b, y * width + left, y * width + left + t.width); }
        for (const [dx, dy] of t.cells) cells[(top + dy) * width + left + dx] = c;
        break;
      }
      case "copy": {
        const r = rect(o.area, label), [tx, ty] = o.to;
        index(o.to, `${label} target`);
        let clip = copyRect(cells, width, r);
        if (o.flip) clip = flipClip(clip, o.flip);
        if (o.move) for (let y = r.y; y < r.y + r.h; y++) cells.fill(-1, y * width + r.x, y * width + r.x + r.w);
        cells = pasteClip(cells, width, height, clip, tx - 1, ty - 1);
        break;
      }
      case "resize": {
        // The editor's Resize: lifted off the chart, scaled around its centre (or to `to`), pasted over what is there.
        const r = rect(o.area, label), clip = scaleClip(copyRect(cells, width, r), o.scale);
        const left = o.to ? o.to[0] - 1 : r.x + Math.round((r.w - clip.w) / 2), top = o.to ? o.to[1] - 1 : r.y + Math.round((r.h - clip.h) / 2);
        if (left < 0 || top < 0 || left + clip.w > width || top + clip.h > height) throw new Error(`${label}: ${clip.w} x ${clip.h} stitches at (${left + 1}, ${top + 1}) does not fit the ${width} x ${height} chart. Use a smaller scale, another \`to\`, or add room with adjust_pattern_canvas.`);
        cells = pasteClip(clearRect(cells, width, r), width, height, clip, left, top, true);
        break;
      }
      case "mirror": cells = mirrorHalf(cells, width, rect(o.area, label), o.direction); break;
    }
  });
  return { ...p, palette, cells, testStitched: false };
}

// Clears a light ring around the design: stitches touching the outside blank fabric that are much lighter than the
// stitch beside them inside (the white or pale-grey edge a cut-out background leaves around a dark outline). Light
// areas that reach the edge on their own (a pale glass with no outline) are kept. Two passes catch two-stitch rings.
export function removeHalo(p: Pattern, passes = 2): { pattern: Pattern; removed: number } {
  const { width, height } = p, cells = [...p.cells], light = p.palette.map(t => rgbToLab(t.rgb)[0]);
  let removed = 0;
  for (let pass = 0; pass < passes; pass++) {
    // Blank squares connected to the chart border are the outside.
    const outside = new Uint8Array(width * height), queue: number[] = [];
    const add = (i: number) => { if (!outside[i] && cells[i] < 0) { outside[i] = 1; queue.push(i); } };
    for (let x = 0; x < width; x++) { add(x); add((height - 1) * width + x); }
    for (let y = 0; y < height; y++) { add(y * width); add(y * width + width - 1); }
    for (let n = 0; n < queue.length; n++) { const i = queue[n], x = i % width; if (x > 0) add(i - 1); if (x + 1 < width) add(i + 1); if (i >= width) add(i - width); if (i + width < width * height) add(i + width); }
    const ring: number[] = [];
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] < 0 || light[cells[i]] < 70) continue;
      const x = i % width, near = [x > 0 ? i - 1 : -1, x + 1 < width ? i + 1 : -1, i >= width ? i - width : -1, i + width < cells.length ? i + width : -1].filter(j => j >= 0);
      if (near.some(j => outside[j]) && near.some(j => cells[j] >= 0 && light[cells[i]] - light[cells[j]] > 25)) ring.push(i);
    }
    if (!ring.length) break;
    for (const i of ring) cells[i] = -1;
    removed += ring.length;
  }
  return { pattern: { ...p, cells, testStitched: removed ? false : p.testStitched }, removed };
}
