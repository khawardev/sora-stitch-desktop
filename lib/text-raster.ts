import { trimMask, type TextMask } from "./text-pattern";

// Browser only: draws `text` in a loaded font so capital letters are `height` squares tall, then fits it to the stitch
// grid the way font hinting fits pixels: each line moves vertically, and each letter (or joined script word) sideways,
// by under half a square to wherever its edges land closest to whole squares, so stems come out an even number of
// squares wide. Letters are then laid out in whole squares with at least one empty column between them, so they never
// merge; letter spacing adds or removes whole squares from those gaps. Lines are drawn whole so ligatures, script joins
// and kerning survive. Thickness (0 … 100) outlines the glyphs by up to 0.4 of a square. Lines centred, `lineSpacing`
// empty rows apart.
const R = 12; // canvas pixels per square while sampling
type Piece = { mask: Uint8Array; width: number; col: number };
export function rasterizeText(text: string, family: string, weight: number, height: number, thickness: number, letterSpacing: number, lineSpacing: number): TextMask {
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  // The outline grows letters on every side, so capitals plus outline make up the height and stay on square edges.
  const outline = Math.max(0, Math.min(100, thickness)) / 100 * .4 * R;
  ctx.font = `${weight} 100px ${family}`;
  const size = (height * R - 2 * outline) * 100 / (ctx.measureText("H").actualBoundingBoxAscent || 70), font = `${weight} ${size}px ${family}`;
  ctx.font = font;
  const m = ctx.measureText("Hgjy"), ascent = Math.ceil(Math.max(m.fontBoundingBoxAscent ?? 0, m.actualBoundingBoxAscent) / R + .5) * R;
  const lineH = ascent + Math.ceil(Math.max(m.fontBoundingBoxDescent ?? 0, m.actualBoundingBoxDescent) / R + .5) * R;
  const lines = text.split("\n");
  // Each line renders into a band one square wider and taller than its ink on every side, so it can move half a square.
  const width = Math.ceil((Math.max(R, ...lines.map(l => ctx.measureText(l).width)) + outline * 2 + 2 * R) / R) * R, bandH = lineH + 2 * R, bandRows = bandH / R;
  if (width * bandH * lines.length > 64e6) throw new Error("That text is too large. Use fewer letters or a smaller height.");
  canvas.width = width; canvas.height = bandH;
  const laid = lines.map(line => {
    ctx.clearRect(0, 0, width, bandH);
    ctx.font = font; ctx.fillStyle = ctx.strokeStyle = "#000"; ctx.textBaseline = "alphabetic"; ctx.lineJoin = "round"; ctx.lineWidth = outline * 2;
    ctx.fillText(line, R + outline, R + ascent - outline);
    if (outline) ctx.strokeText(line, R + outline, R + ascent - outline);
    const data = ctx.getImageData(0, 0, width, bandH).data, raw = new Float32Array(width * bandH);
    for (let i = 0; i < raw.length; i++) raw[i] = data[i * 4 + 3] / 255;
    // Capitals already end on square edges; the line only moves when its lowercase lands cleaner elsewhere.
    const dy = bestShift(raw, width, bandH, 0, width, true), src = new Float32Array(width * bandH);
    for (let y = 0; y < bandH; y++) if (y + dy >= 0 && y + dy < bandH) src.set(raw.subarray(y * width, y * width + width), (y + dy) * width);
    const pieces: Piece[] = [];
    for (const [l, r] of groups(src, width, bandH)) {
      const dx = bestShift(src, width, bandH, l, r, false), c0 = Math.floor((l + dx) / R), cw = Math.ceil((r + dx) / R) - c0, cov = new Float32Array(cw * bandRows);
      for (let y = 0; y < bandH; y++) for (let x = l; x < r; x++) cov[Math.floor(y / R) * cw + Math.floor((x + dx) / R) - c0] += src[y * width + x] / (R * R);
      const full = pickTextStitches(cov, cw, bandRows), used = (x: number) => { for (let y = 0; y < bandRows; y++) if (full[y * cw + x]) return true; return false; };
      let first = 0, last = cw - 1;
      while (first < cw && !used(first)) first++;
      while (last > first && !used(last)) last--;
      if (first === cw) continue;
      const pw = last - first + 1, mask = new Uint8Array(pw * bandRows);
      for (let y = 0; y < bandRows; y++) mask.set(full.subarray(y * cw + first, y * cw + first + pw), y * pw);
      pieces.push({ mask, width: pw, col: c0 + first });
    }
    // Whole-square layout: the font's own gaps, plus letter spacing, never closer than one empty column.
    let end = 0, prevEnd = 0;
    pieces.forEach((p, i) => { const gap = p.col - prevEnd; prevEnd = p.col + p.width; p.col = i ? end + 1 + Math.max(0, gap - 1 + letterSpacing) : 0; end = p.col + p.width; });
    return { pieces, width: end };
  });
  // Line spacing is the number of empty rows between one line's stitches and the next; an empty line takes a
  // capital's height.
  const inkRows = laid.map(({ pieces }) => {
    let top = bandRows, bottom = -1;
    for (const p of pieces) for (let y = 0; y < bandRows; y++) for (let x = 0; x < p.width; x++) if (p.mask[y * p.width + x]) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
    return bottom < 0 ? null : { top, bottom };
  });
  const offsets: number[] = [];
  let cursor = 0;
  inkRows.forEach(r => { offsets.push(r ? cursor - r.top : 0); cursor += (r ? r.bottom - r.top + 1 : height) + lineSpacing; });
  const cols = Math.max(1, ...laid.map(l => l.width)), rows = Math.max(1, cursor), out = new Uint8Array(cols * rows);
  laid.forEach(({ pieces, width: lw }, li) => {
    const x0 = Math.floor((cols - lw) / 2);
    for (const p of pieces) for (let y = 0; y < bandRows; y++) {
      const gy = offsets[li] + y;
      if (gy >= 0 && gy < rows) for (let x = 0; x < p.width; x++) if (p.mask[y * p.width + x]) out[gy * cols + x0 + p.col + x] = 1;
    }
  });
  return trimMask({ mask: out, width: cols, height: rows });
}

// Column ranges of ink separated by empty columns: each printed letter, or each joined script word.
function groups(a: Float32Array, w: number, h: number): [number, number][] {
  const out: [number, number][] = [];
  for (let x = 0; x < w; x++) {
    let any = false;
    for (let y = 0; y < h && !any; y++) any = a[y * w + x] > .02;
    if (!any) continue;
    const last = out[out.length - 1];
    if (last && last[1] === x) last[1] = x + 1; else out.push([x, x + 1]);
  }
  return out;
}

// The shift (−R/2 … R/2−1 pixels) of columns l…r — sideways, or of the whole band vertically — that leaves its squares
// closest to fully empty or fully covered. Scored from prefix sums, without redrawing; ties keep the smaller move.
function bestShift(a: Float32Array, w: number, h: number, l: number, r: number, vertical: boolean): number {
  const len = vertical ? h : w, cost = new Float64Array(R), P = new Float64Array(len + 1);
  const at = (i: number) => P[Math.max(0, Math.min(len, i))];
  const score = () => { for (let s = 0; s < R; s++) for (let c = 0; c < len / R; c++) { const v = (at(c * R - s + R / 2 + R) - at(c * R - s + R / 2)) / (R * R); cost[s] += Math.min(v, 1 - v); } };
  if (vertical) for (let x0 = 0; x0 < w; x0 += R) {
    for (let y = 0; y < h; y++) { let s = 0; for (let x = x0; x < x0 + R; x++) s += a[y * w + x]; P[y + 1] = P[y] + s; }
    score();
  } else for (let y0 = 0; y0 < h; y0 += R) {
    for (let x = 0; x < w; x++) { let s = 0; if (x >= l && x < r) for (let y = y0; y < y0 + R; y++) s += a[y * w + x]; P[x + 1] = P[x] + s; }
    score();
  }
  let best = 0;
  for (let s = 1; s <= R / 2; s++) for (const d of [-s, s]) if (d < R / 2 && cost[d + R / 2] < cost[best + R / 2] - 1e-6) best = d;
  return best;
}

// Half-covered squares are stitched. A thinner stroke (a serif hairline, a script join) keeps its single fullest square
// across the line, so it neither vanishes nor doubles. That square needs faint ink continuing along the line, and not
// from a line running the other way, so solid-stroke edges, the overshoot under an "o" and bumps at hairline ends never
// qualify.
export function pickTextStitches(cov: ArrayLike<number>, cols: number, rows: number): Uint8Array {
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= cols || y >= rows ? 0 : cov[y * cols + x];
  const faint = (x: number, y: number) => at(x, y) >= .1 && at(x, y) < .5;
  // Peak across the line (dx, dy): both sides thinner than a stitch. A square in line with solid stitches along the line
  // wins near-ties, so a hairline straddling two rows joins the stroke it belongs to; exact ties keep the first square.
  const solid = (x: number, y: number) => at(x, y) >= .5 ? .5 : 0;
  const score = (x: number, y: number, dx: number, dy: number) => at(x, y) + solid(x + dy, y + dx) + solid(x - dy, y - dx);
  const peak = (x: number, y: number, dx: number, dy: number) => {
    if (!faint(x, y) || at(x - dx, y - dy) >= .5 || at(x + dx, y + dy) >= .5) return false;
    const c = score(x, y, dx, dy);
    return c > score(x - dx, y - dy, dx, dy) && c >= score(x + dx, y + dy, dx, dy);
  };
  const keep = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const along = (dx: number, dy: number) => [[x + dx, y + dy], [x - dx, y - dy]].some(([u, v]) => faint(u, v) && !peak(u, v, dx, dy));
    keep[y * cols + x] = at(x, y) >= .5 || (peak(x, y, 1, 0) && along(0, 1)) || (peak(x, y, 0, 1) && along(1, 0)) ? 1 : 0;
  }
  // Thin curves and diagonals can still break where their ink straddles two squares. An inked square whose stitched
  // neighbours fall into separate pieces (corner contact counts as joined, as on fabric) rejoins them.
  const ring = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
  // Squares in line with stitches (edge neighbours) go first and qualify on less ink, so a curve rejoins along itself
  // rather than through a nub beside it.
  const k = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows ? keep[y * cols + x] : 0;
  const edge = (i: number) => { const x = i % cols, y = (i - x) / cols; return k(x - 1, y) + k(x + 1, y) + k(x, y - 1) + k(x, y + 1); };
  const between = (i: number) => { const x = i % cols, y = (i - x) / cols; return (k(x - 1, y) && k(x + 1, y)) || (k(x, y - 1) && k(x, y + 1)); };
  const gaps: number[] = [];
  for (let i = 0; i < keep.length; i++) if (!keep[i] && (cov[i] >= .2 || (cov[i] >= .1 && between(i)))) gaps.push(i);
  const rank = new Map(gaps.map(i => [i, edge(i)]));
  gaps.sort((a, b) => rank.get(b)! - rank.get(a)! || cov[b] - cov[a]);
  for (const i of gaps) {
    const x = i % cols, y = (i - x) / cols, on = ring.map(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < cols && y + dy < rows && keep[(y + dy) * cols + x + dx] === 1);
    // Pieces around the ring: neighbours in ring order touch, and so do the edge-adjacent squares either side of a corner.
    let pieces = 0;
    for (let k = 0; k < 8; k++) if (on[k] && !on[(k + 7) % 8] && !(k % 2 === 1 && on[(k + 6) % 8])) pieces++;
    if (pieces === 0 && on.every(Boolean)) pieces = 1;
    if (pieces > 1) keep[i] = 1;
  }
  // Last, faint bumps: a faint stitch whose stitched neighbours all sit on one side (within three squares of the ring)
  // adds no line, only a nub on an edge, such as the overshoot under a round letter.
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (!keep[i] || cov[i] >= .5) continue;
    const on = ring.map(([dx, dy]) => k(x + dx, y + dy) === 1), n = on.filter(Boolean).length;
    if (n >= 2 && n <= 3 && [0, 1, 2, 3, 4, 5, 6, 7].some(s => on.every((v, j) => !v || (j - s + 8) % 8 < 3))) keep[i] = 0;
  }
  return keep;
}
