import { artworkPlacement, removeEdgeBackground } from "./pattern";
import type { Backstitch, BackstitchSettings, ConversionSettings, PixelBuffer } from "./types";

export const BACKSTITCH_DEFAULTS: BackstitchSettings = { lines: 120, contrast: 66, sensitivity: 62, smoothness: 40, minLength: 1.5 };
// Longest single backstitch, in stitches: longer lines snag (bookmarks, cushions) and are hard to place.
const MAX_STITCH = 2;

// Backstitch lines from the artwork, in chart holes (grid corners) of the chart `convertPixels` makes with `conversion`.
// Thin strokes (handwriting, lines) become their centre line; filled shapes wider than ~2 stitches become their outline.
// Pipeline: darkness raster → local contrast → ink threshold → hollow thick areas → thinning → trace → simplify → snap.
export function traceBackstitch(input: PixelBuffer, conversion: ConversionSettings, s: BackstitchSettings = BACKSTITCH_DEFAULTS): number[][] {
  const pixels = conversion.removeBackground ? removeEdgeBackground(input) : input;
  // Raster pixels per stitch: enough to tell a thin pen stroke (centre line) from a filled shape (outline); doubled for half holes.
  const grid = s.halfHoles ? .5 : 1, S = 4 / grid;
  const { content, view } = artworkPlacement(pixels, conversion);
  const cw = content.width * S, ch = content.height * S, W = cw + 2, H = ch + 2; // 1px empty border for the 3×3 tests
  // Darkness (0 white/transparent … 1 black), composited on white, area-averaged into the raster.
  const pw = pixels.width, ph = pixels.height, d = pixels.data, dark = new Float32Array(W * H);
  for (let ty = 0; ty < ch; ty++) {
    const sy0 = view.top + ty * view.height / ch, iy0 = Math.max(0, Math.floor(sy0)), iy1 = Math.min(ph, Math.max(iy0 + 1, Math.ceil(view.top + (ty + 1) * view.height / ch)));
    for (let tx = 0; tx < cw; tx++) {
      const sx0 = view.left + tx * view.width / cw, ix0 = Math.max(0, Math.floor(sx0)), ix1 = Math.min(pw, Math.max(ix0 + 1, Math.ceil(view.left + (tx + 1) * view.width / cw)));
      let sum = 0, n = 0;
      for (let y = iy0; y < iy1; y++) for (let x = ix0; x < ix1; x++) {
        const j = (y * pw + x) * 4;
        sum += d[j + 3] / 255 * (1 - (.2126 * d[j] + .7152 * d[j + 1] + .0722 * d[j + 2]) / 255); n++;
      }
      dark[(ty + 1) * W + tx + 1] = n ? sum / n : 0;
    }
  }
  // Local contrast: push each pixel away from its neighbourhood mean (2 stitches around), so faint lines on flat areas show.
  const mean = boxMeans(dark, W, H, 2 * S), boost = s.contrast / 50, threshold = .05 + (1 - s.sensitivity / 100) * .6;
  const ink = new Uint8Array(W * H);
  for (let i = 0; i < ink.length; i++) ink[i] = dark[i] + boost * (dark[i] - mean[i]) > threshold ? 1 : 0;
  // Keep only a band along the edge of thick areas (interior: every pixel within S is ink), so they trace as outlines.
  const full = boxMeans(ink, W, H, S), line = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; line[i] = ink[i] && full[i] < .999 ? 1 : 0; }
  thin(line, W, H);
  const eps = (.15 + s.smoothness * .006) * grid, toStitch = (i: number): [number, number] => [(i % W - 1 + .5) / S, (Math.floor(i / W) - 1 + .5) / S];
  const paths = bridgeGaps(tracePixels(line, W, H).map(px => {
    return snapPath(simplify(px.map(toStitch), eps).flatMap(([x, y]) => [x + content.x, y + content.y]), grid);
  }).filter(p => p.length >= 4 && pathLength(p) >= s.minLength)); // filter first: a bridged speck is still a speck
  return paths.sort((a, b) => pathLength(b) - pathLength(a)).slice(0, Math.max(0, Math.round(s.lines)));
}

// Thinning breaks pen strokes where they cross or touch, leaving loose ends a hole or so short of the other line.
// Each loose end is extended to the nearest hole of another line (or a far part of its own) within `maxGap` stitches.
export function bridgeGaps(paths: number[][], maxGap = 1.5): number[][] {
  const out = paths.map(p => [...p]);
  out.forEach((p, pi) => {
    for (const end of [0, 1]) {
      const n = p.length / 2, ex = end ? p[p.length - 2] : p[0], ey = end ? p[p.length - 1] : p[1];
      let best: [number, number] | null = null, bestD = maxGap + 1e-9, joined = false;
      for (let qi = 0; qi < out.length; qi++) {
        const q = out[qi];
        for (let i = 0; i < q.length; i += 2) {
          // Own line: skip the holes next to this end, so a line never bridges onto itself.
          if (qi === pi && (end ? n - 1 - i / 2 : i / 2) < 4) continue;
          const d = Math.hypot(q[i] - ex, q[i + 1] - ey);
          if (d === 0) joined = true;
          else if (d < bestD) { bestD = d; best = [q[i], q[i + 1]]; }
        }
      }
      if (best && !joined) { if (end) p.push(...best); else p.unshift(...best); }
    }
  });
  return out;
}

// Snaps [x0,y0,x1,y1,…] to holes (grid 1) or holes and square centres (grid .5), keeping straight runs as single
// stitches of any angle up to MAX_STITCH long, so curves follow the pen instead of a one-square staircase.
export function snapPath(points: number[], grid: number): number[] {
  const out: number[] = [], snap = (v: number) => Math.round(v / grid) * grid;
  for (let i = 0; i < points.length; i += 2) {
    const gx = snap(points[i]), gy = snap(points[i + 1]);
    if (!out.length) { out.push(gx, gy); continue; }
    const ax = out[out.length - 2], ay = out[out.length - 1], n = Math.ceil(Math.hypot(gx - ax, gy - ay) / MAX_STITCH - 1e-9);
    for (let k = 1; k <= n; k++) {
      const x = k === n ? gx : snap(ax + (gx - ax) * k / n), y = k === n ? gy : snap(ay + (gy - ay) * k / n);
      if (x !== out[out.length - 2] || y !== out[out.length - 1]) out.push(x, y);
    }
  }
  return out;
}
// Rounds [x0,y0,x1,y1,…] to holes and fills gaps one hole per step (straight or diagonal), so each stitch spans one square.
export function holeSteps(points: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < points.length; i += 2) {
    const gx = Math.round(points[i]), gy = Math.round(points[i + 1]);
    if (!out.length) { out.push(gx, gy); continue; }
    const ax = out[out.length - 2], ay = out[out.length - 1], n = Math.max(Math.abs(gx - ax), Math.abs(gy - ay));
    for (let k = 1; k <= n; k++) out.push(ax + Math.round((gx - ax) * k / n), ay + Math.round((gy - ay) * k / n));
  }
  return out;
}
export const pathLength = (p: number[]) => { let n = 0; for (let i = 2; i < p.length; i += 2) n += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return n; };
export const backstitchCount = (b?: Backstitch) => b ? b.paths.reduce((n, p) => n + p.length / 2 - 1, 0) : 0;
// Moves every hole by dx, dy; with a size, drops lines that leave the 0…width × 0…height chart.
export function shiftBackstitch(b: Backstitch | undefined, dx: number, dy: number, width?: number, height?: number): Backstitch | undefined {
  if (!b) return b;
  const paths = b.paths.map(p => p.map((v, i) => v + (i % 2 ? dy : dx)));
  return { ...b, paths: width === undefined ? paths : paths.filter(p => p.every((v, i) => v >= 0 && v <= (i % 2 ? height! : width))) };
}
// Squares the lines touch: {left, top, right, bottom} in chart squares, or null.
export function backstitchBounds(b?: Backstitch) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of b?.paths ?? []) for (let i = 0; i < p.length; i += 2) { left = Math.min(left, p[i]); right = Math.max(right, p[i]); top = Math.min(top, p[i + 1]); bottom = Math.max(bottom, p[i + 1]); }
  return right < left ? null : { left, top, right: Math.max(left, right - 1), bottom: Math.max(top, bottom - 1) };
}
// Draws the lines with a canvas 2D context; x, y is the chart's top-left corner, `cell` one square.
export function strokeBackstitch(ctx: CanvasRenderingContext2D, b: Backstitch | undefined, cell: number, x: number, y: number, colour?: string) {
  if (!b?.paths.length) return;
  ctx.save();
  ctx.strokeStyle = colour ?? b.thread.hex; ctx.lineWidth = Math.max(1.5, cell * .09 * b.strands); ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath();
  for (const p of b.paths) { ctx.moveTo(x + p[0] * cell, y + p[1] * cell); for (let i = 2; i < p.length; i += 2) ctx.lineTo(x + p[i] * cell, y + p[i + 1] * cell); }
  ctx.stroke(); ctx.restore();
}

// Mean of `v` over the (2r+1)² box around each pixel (clipped at the edges), from an integral image.
function boxMeans(v: ArrayLike<number>, W: number, H: number, r: number): Float32Array {
  const sum = new Float64Array((W + 1) * (H + 1)), out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += v[y * W + x]; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row; } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1);
    out[y * W + x] = (sum[y1 * (W + 1) + x1] - sum[y0 * (W + 1) + x1] - sum[y1 * (W + 1) + x0] + sum[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }
  return out;
}
// 8-neighbour offsets (sides first, then diagonals) with their dx, dy.
const RING: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
// Neighbours of pixel i, and how many separate groups they form (touching neighbours are one group).
function around(img: Uint8Array, W: number, i: number) {
  const on = RING.filter(([dx, dy]) => img[i + dy * W + dx]), group = on.map((_, k) => k);
  const root = (k: number): number => group[k] === k ? k : group[k] = root(group[k]);
  for (let a = 0; a < on.length; a++) for (let b = a + 1; b < on.length; b++) if (Math.abs(on[a][0] - on[b][0]) <= 1 && Math.abs(on[a][1] - on[b][1]) <= 1) group[root(a)] = root(b);
  return { on, groups: on.filter((_, k) => root(k) === k).length };
}
// Zhang–Suen thinning to 1-pixel lines, then removes leftover redundant pixels (neighbours already touch each other,
// e.g. staircase corners), so a line pixel has exactly two neighbours. The border row/column must be empty.
function thin(img: Uint8Array, W: number, H: number) {
  const del: number[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (const step of [0, 1]) {
      del.length = 0;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x; if (!img[i]) continue;
        const p2 = img[i - W], p3 = img[i - W + 1], p4 = img[i + 1], p5 = img[i + W + 1], p6 = img[i + W], p7 = img[i + W - 1], p8 = img[i - 1], p9 = img[i - W - 1];
        const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9; if (b < 2 || b > 6) continue;
        const a = +(!p2 && !!p3) + +(!p3 && !!p4) + +(!p4 && !!p5) + +(!p5 && !!p6) + +(!p6 && !!p7) + +(!p7 && !!p8) + +(!p8 && !!p9) + +(!p9 && !!p2);
        if (a !== 1 || (step === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8)) continue;
        del.push(i);
      }
      for (const i of del) img[i] = 0;
      if (del.length) changed = true;
    }
  }
  for (let changed = true; changed;) {
    changed = false;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (!img[i]) continue;
      const { on, groups } = around(img, W, i);
      if (on.length >= 2 && groups === 1) { img[i] = 0; changed = true; }
    }
  }
}
// Splits a 1-pixel skeleton into pixel chains: between ends/junctions, then closed loops.
function tracePixels(img: Uint8Array, W: number, H: number): number[][] {
  const node = new Uint8Array(W * H), visited = new Uint8Array(W * H), out: number[][] = [], seen = new Set<string>();
  for (let i = W; i < W * (H - 1); i++) if (img[i]) node[i] = around(img, W, i).groups !== 2 ? 1 : 0;
  const touching = (a: number, b: number) => Math.abs(a % W - b % W) <= 1 && Math.abs(Math.floor(a / W) - Math.floor(b / W)) <= 1;
  const walk = (a: number, b: number) => {
    const pts = [a]; let prev = a, cur = b;
    if (!node[a]) visited[a] = 1;
    for (;;) {
      pts.push(cur);
      if (node[cur]) break;
      visited[cur] = 1;
      let next = -1;
      // Onward: a neighbour on the far side, not one touching where we came from.
      for (const [dx, dy] of RING) { const n = cur + dy * W + dx; if (!img[n] || n === prev || touching(n, prev)) continue; if (n === a || node[n] || !visited[n]) { next = n; break; } }
      if (next < 0) break;
      if (next === a) { pts.push(a); break; }
      prev = cur; cur = next;
    }
    return pts;
  };
  for (let i = W; i < W * (H - 1); i++) if (img[i] && node[i]) for (const [dx, dy] of RING) {
    const n = i + dy * W + dx; if (!img[n]) continue;
    if (node[n]) { const key = `${Math.min(i, n)},${Math.max(i, n)}`; if (seen.has(key)) continue; seen.add(key); out.push([i, n]); }
    else if (!visited[n]) out.push(walk(i, n));
  }
  for (let i = W; i < W * (H - 1); i++) if (img[i] && !visited[i] && !node[i]) { const n = RING.map(([dx, dy]) => i + dy * W + dx).find(j => img[j]); if (n !== undefined) out.push(walk(i, n)); }
  return out;
}
// Ramer–Douglas–Peucker: drops points closer than eps to the line through their neighbours.
function simplify(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!, [ax, ay] = pts[a], [bx, by] = pts[b], len = Math.hypot(bx - ax, by - ay);
    let far = -1, best = eps;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i], dist = len ? Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len : Math.hypot(px - ax, py - ay);
      if (dist > best) { best = dist; far = i; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
