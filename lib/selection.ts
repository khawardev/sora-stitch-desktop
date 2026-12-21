// Copy, flip, paste and mirror for a rectangle of chart squares. Every operation returns new cells, so the editor can
// commit it as one undoable step. Pasting and mirroring replace every square in the target, empty squares included,
// so a pasted copy matches its source exactly.
export type Rect = { x: number; y: number; w: number; h: number };
export type Clip = { w: number; h: number; cells: number[] };
export type MirrorDirection = "left-to-right" | "right-to-left" | "top-to-bottom" | "bottom-to-top";
// A copy lifted off the chart, waiting to be pasted at `left`, `top`. An overlay (placed text) keeps the chart under
// its empty squares instead of clearing them.
// A resized copy also keeps the unscaled `source` (each new size samples it afresh, so steps don't compound) and the
// `cut` area it was lifted from, which is cleared when it is pasted.
export type Floating = { clip: Clip; left: number; top: number; overlay?: boolean; source?: Clip; scale?: number; cut?: Rect };
export const MIRRORS: { value: MirrorDirection; label: string }[] = [
  { value: "left-to-right", label: "Left half onto right" },
  { value: "right-to-left", label: "Right half onto left" },
  { value: "top-to-bottom", label: "Top half onto bottom" },
  { value: "bottom-to-top", label: "Bottom half onto top" },
];

export function normalizeRect(ax: number, ay: number, bx: number, by: number): Rect {
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax) + 1, h: Math.abs(by - ay) + 1 };
}

export function copyRect(cells: ArrayLike<number>, width: number, r: Rect): Clip {
  const out: number[] = [];
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) out.push(cells[(r.y + y) * width + r.x + x]);
  return { w: r.w, h: r.h, cells: out };
}

export function flipClip(clip: Clip, axis: "horizontal" | "vertical"): Clip {
  const out: number[] = [];
  for (let y = 0; y < clip.h; y++) for (let x = 0; x < clip.w; x++) {
    const sx = axis === "horizontal" ? clip.w - 1 - x : x, sy = axis === "vertical" ? clip.h - 1 - y : y;
    out.push(clip.cells[sy * clip.w + sx]);
  }
  return { ...clip, cells: out };
}

// Resizes a clip by `scale`: each new square takes the most common square (thread or blank) it covers, so only the
// clip's own threads appear.
export function scaleClip(clip: Clip, scale: number): Clip {
  const w = Math.max(1, Math.round(clip.w * scale)), h = Math.max(1, Math.round(clip.h * scale)), sx = clip.w / w, sy = clip.h / h, cells: number[] = [], counts = new Map<number, number>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    counts.clear();
    for (let v = Math.floor(y * sy); v < Math.max(Math.floor(y * sy) + 1, Math.ceil((y + 1) * sy)); v++)
      for (let u = Math.floor(x * sx); u < Math.max(Math.floor(x * sx) + 1, Math.ceil((x + 1) * sx)); u++) { const c = clip.cells[v * clip.w + u]; counts.set(c, (counts.get(c) ?? 0) + 1); }
    let best = -1, most = 0;
    for (const [c, n] of counts) if (n > most || (n === most && c >= 0 && best < 0)) { most = n; best = c; }
    cells.push(best);
  }
  return { w, h, cells };
}

// Clears a rectangle to blank squares (where a resized copy was lifted from).
export function clearRect(cells: number[], width: number, r: Rect): number[] {
  const out = [...cells];
  for (let y = r.y; y < r.y + r.h; y++) out.fill(-1, y * width + r.x, y * width + r.x + r.w);
  return out;
}

// Squares that fall outside the chart are dropped. With `overlay`, empty squares of the clip leave the chart as it is.
export function pasteClip(cells: number[], width: number, height: number, clip: Clip, left: number, top: number, overlay = false): number[] {
  const out = [...cells];
  for (let y = 0; y < clip.h; y++) for (let x = 0; x < clip.w; x++) {
    const tx = left + x, ty = top + y, c = clip.cells[y * clip.w + x];
    if (tx >= 0 && ty >= 0 && tx < width && ty < height && (c >= 0 || !overlay)) out[ty * width + tx] = c;
  }
  return out;
}

// Copies one half of the area onto the other half as its mirror image. With an odd size the middle row or column
// stays as it is.
export function mirrorHalf(cells: number[], width: number, area: Rect, direction: MirrorDirection): number[] {
  const out = [...cells];
  for (let y = 0; y < area.h; y++) for (let x = 0; x < area.w; x++) {
    const horizontal = direction === "left-to-right" || direction === "right-to-left";
    const size = horizontal ? area.w : area.h, pos = horizontal ? x : y, mirror = size - 1 - pos;
    const isTarget = direction === "left-to-right" || direction === "top-to-bottom" ? pos > mirror : pos < mirror;
    if (!isTarget) continue;
    const sx = horizontal ? area.x + mirror : area.x + x, sy = horizontal ? area.y + y : area.y + mirror;
    out[(area.y + y) * width + area.x + x] = cells[sy * width + sx];
  }
  return out;
}

// Flipping a selection places the flipped copy beside it (right of it, or below for a vertical flip), on the other
// side when there is no room.
export function besideSelection(r: Rect, axis: "horizontal" | "vertical", width: number, height: number) {
  if (axis === "horizontal") return { left: r.x + 2 * r.w <= width ? r.x + r.w : Math.max(0, r.x - r.w), top: r.y };
  return { left: r.x, top: r.y + 2 * r.h <= height ? r.y + r.h : Math.max(0, r.y - r.h) };
}
