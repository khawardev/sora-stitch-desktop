// Picture → one darkness value per filet square. A plain grid lands differently on every copy of a motif and halves
// thin lines, so the grid is first nudged (at most half a square) to where the design sits best:
// motifs separated by open space move on their own, matching motifs get the same position (and so the same squares),
// and a mirrored picture is centred so both halves come out alike.
export type Lum = { data: Float32Array; width: number; height: number };
const INK = 128, STEPS = 8;

function transpose({ data, width, height }: Lum): Lum {
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[x * height + y] = data[y * width + x];
  return { data: out, width: height, height: width };
}
// Sums of everything above and left of each point, so any box (with fractional edges) averages in constant time.
function boxAverage({ data, width, height }: Lum) {
  const W = width + 1, sum = new Float64Array(W * (height + 1));
  for (let y = 0; y < height; y++) { let row = 0; for (let x = 0; x < width; x++) { row += data[y * width + x]; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; } }
  const at = (x: number, y: number) => {
    const xi = Math.min(width - 1, Math.floor(x)), yi = Math.min(height - 1, Math.floor(y)), fx = x - xi, fy = y - yi, i = yi * W + xi;
    return (sum[i] * (1 - fx) + sum[i + 1] * fx) * (1 - fy) + (sum[i + W] * (1 - fx) + sum[i + W + 1] * fx) * fy;
  };
  const inX = (v: number) => Math.max(0, Math.min(width, v)), inY = (v: number) => Math.max(0, Math.min(height, v));
  // Edges outside the picture are cut off, so a square on the rim averages only what is there.
  return (xa: number, ya: number, xb: number, yb: number) => {
    xa = inX(xa); xb = inX(xb); ya = inY(ya); yb = inY(yb);
    const area = (xb - xa) * (yb - ya);
    return area > 1e-6 ? (at(xb, yb) - at(xa, yb) - at(xb, ya) + at(xa, ya)) / area : 255;
  };
}

type Band = { from: number; to: number };
// Runs of rows holding ink, split where at least one square's height is open.
function bands(l: Lum, cell: number): Band[] {
  const out: Band[] = [];
  for (let y = 0; y < l.height; y++) {
    let ink = false;
    for (let x = y * l.width, end = x + l.width; x < end; x++) if (l.data[x] < INK) { ink = true; break; }
    if (!ink) continue;
    const last = out[out.length - 1];
    if (last && y - last.to < cell) last.to = y + 1; else out.push({ from: y, to: y + 1 });
  }
  return out;
}
// Share of the ink that differs between two bands laid on each other.
function difference(l: Lum, a: Band, b: Band) {
  let ink = 0, off = 0;
  for (let y = 0; y < Math.max(a.to - a.from, b.to - b.from); y += 2) for (let x = 0; x < l.width; x += 2) {
    const p = a.from + y < a.to && l.data[(a.from + y) * l.width + x] < INK, q = b.from + y < b.to && l.data[(b.from + y) * l.width + x] < INK;
    if (p || q) { ink++; if (p !== q) off++; }
  }
  return ink ? off / ink : 1;
}
// The row a picture mirrors around (top ↔ bottom), or null when it isn't symmetric.
function mirrorAxis(l: Lum, cell: number): number | null {
  const all = bands(l, l.height); if (!all.length) return null;
  const { from, to } = all[0], mid = (from + to) / 2, reach = Math.max(1, Math.ceil(cell / 2));
  let best = 1, axis = mid;
  for (let a = Math.round(2 * (mid - reach)); a <= 2 * (mid + reach); a++) {
    let ink = 0, off = 0;
    // Starts at whichever end reaches further out, so an edge without a partner counts as a difference.
    for (let y = Math.max(0, Math.min(from, a - to)); y < a / 2; y++) {
      const m = a - 1 - y;
      for (let x = 0; x < l.width; x += 4) {
        const p = l.data[y * l.width + x] < INK, q = m < l.height && l.data[m * l.width + x] < INK;
        if (p || q) { ink++; if (p !== q) off++; }
      }
    }
    if (ink && (off / ink < best || (off / ink === best && Math.abs(a / 2 - mid) < Math.abs(axis - mid)))) { best = off / ink; axis = a / 2; }
  }
  return best < 0.12 ? axis : null;
}

type Fit = { shift: number[]; same: number[][]; mirror: number | null };
// Where each of `rows` rows samples the picture: shift in pixels per row, sets of rows showing the same motif row, and
// the mirror (row i ↔ mirror - i).
function fitRows(l: Lum, rows: number, columns: number, columnShift: number[]): Fit {
  const cell = l.height / rows, cw = l.width / columns, average = boxAverage(l), shift = new Array<number>(rows).fill(0), same: number[][] = [];
  // How far the squares are from plainly dark or plainly light with this row placed at `top`.
  const doubt = (top: number) => { let s = 0; for (let x = 0; x < columns; x++) { const v = average(x * cw + columnShift[x], top, (x + 1) * cw + columnShift[x], top + cell); s += Math.min(v, 255 - v); } return s; };
  const list = bands(l, cell), axis = mirrorAxis(l, cell);
  if (axis !== null) {
    // The axis goes on a square's edge or centre.
    const options = [Math.floor(axis / cell * 2) / 2, Math.ceil(axis / cell * 2) / 2].map(at => ({ at, by: axis - at * cell }));
    const cost = options.map(o => { let s = Math.abs(o.by) * 1e-6; for (let r = 0; r < rows; r++) s += doubt(r * cell + o.by); return s; });
    const pick = options[cost[1] < cost[0] ? 1 : 0];
    return { shift: shift.fill(pick.by), same, mirror: Math.round(pick.at * 2) - 1 };
  }
  const groups: Band[][] = [], placed: { start: number; end: number; by: number }[] = [];
  for (const b of list) {
    const g = groups.find(g => Math.abs((g[0].to - g[0].from) - (b.to - b.from)) < cell / 2 && difference(l, g[0], b) < 0.12);
    if (g) g.push(b); else groups.push([b]);
  }
  for (const g of groups) {
    let best = Infinity, starts: number[] = [], shifts: number[] = [];
    for (let k = 0; k < STEPS; k++) {
      // Phase k: the motif starts k/STEPS of a square into its first row. One motif alone starts from its own place (k = 0 keeps it).
      const own = g.length === 1 ? g[0].from / cell % 1 : 0, phase = (own + k / STEPS) % 1;
      const first = g.map(b => Math.round(b.from / cell - phase)), by = g.map((b, i) => b.from - (first[i] + phase) * cell);
      let s = 0;
      g.forEach((b, i) => { for (let r = Math.max(0, first[i]); r < Math.min(rows, first[i] + Math.ceil((b.to - b.from) / cell + phase)); r++) s += doubt(r * cell + by[i]); });
      s += g.length * 1e-6 * k;
      if (s < best - 1e-9) { best = s; starts = first; shifts = by; }
    }
    g.forEach((b, i) => placed.push({ start: starts[i], end: starts[i] + Math.ceil((b.to - shifts[i]) / cell - starts[i] - 1e-6), by: shifts[i] }));
    if (g.length > 1) for (let j = 0; j <= Math.ceil((g[0].to - g[0].from) / cell); j++) { const set = starts.map(s => s + j).filter(r => r >= 0 && r < rows); if (set.length > 1) same.push(set); }
  }
  // A motif's rows move with it. An open row between two motifs takes the neighbour's position that shows no ink.
  const light = (r: number, by: number) => average(0, r * cell + by, l.width, (r + 1) * cell + by);
  for (let r = 0; r < rows; r++) {
    const inside = placed.filter(p => r >= p.start && r < p.end), near = inside.length ? inside : [placed.filter(p => p.end <= r).sort((a, b) => b.end - a.end)[0], placed.filter(p => p.start > r).sort((a, b) => a.start - b.start)[0]].filter(Boolean);
    if (near.length) shift[r] = near.map(p => p.by).sort((a, b) => (light(r, a) - light(r, b)) * (inside.length ? 1 : -1))[0];
  }
  return { shift, same, mirror: null };
}

// Average darkness (0 = black … 255 = white) of every square, row by row from the top.
export function sampleSquares(l: Lum, width: number, height: number): Float32Array {
  // A light design on black is read as its negative: the design, not its background, decides the position.
  let dark = 0; for (const v of l.data) if (v < INK) dark++;
  if (dark > l.data.length / 2) return sampleSquares({ ...l, data: l.data.map(v => 255 - v) }, width, height).map(v => 255 - v);
  const cw = l.width / width, ch = l.height / height;
  const cols = fitRows(transpose(l), width, height, new Array(height).fill(0)), rows = fitRows(l, height, width, cols.shift), average = boxAverage(l);
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[y * width + x] = average(x * cw + cols.shift[x], y * ch + rows.shift[y], (x + 1) * cw + cols.shift[x], (y + 1) * ch + rows.shift[y]);
  // Copies and mirrored halves share their average, so small drawing differences can't make them differ. Squares that
  // clearly differ (a wink, a letter) are left alone.
  const share = (cells: number[]) => { const all = cells.map(i => out[i]); if (Math.max(...all) - Math.min(...all) > INK) return; const v = cells.reduce((s, i) => s + out[i], 0) / cells.length; for (const i of cells) out[i] = v; };
  for (const set of rows.same) for (let x = 0; x < width; x++) share(set.map(y => y * width + x));
  for (const set of cols.same) for (let y = 0; y < height; y++) share(set.map(x => y * width + x));
  if (cols.mirror !== null) for (let x = 0; x < width; x++) { const m = cols.mirror - x; if (m > x && m < width) for (let y = 0; y < height; y++) share([y * width + x, y * width + m]); }
  if (rows.mirror !== null) for (let y = 0; y < height; y++) { const m = rows.mirror - y; if (m > y && m < height) for (let x = 0; x < width; x++) share([y * width + x, m * width + x]); }
  return out;
}
// Thin lines and gaps narrower than a square only half-fill it. A square lighter (or darker) than its neighbours
// leans further that way, which keeps them.
export function sharpen(v: Float32Array, width: number, height: number, amount = 0.4): Float32Array {
  return v.map((c, i) => {
    const x = i % width, y = (i - x) / width; let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if ((dx || dy) && X >= 0 && Y >= 0 && X < width && Y < height) { const w = dx && dy ? 1 : 2; s += v[Y * width + X] * w; n += w; } }
    return n ? Math.max(0, Math.min(255, c + amount * (c - s / n))) : c;
  });
}
