import type { jsPDF } from "jspdf";

// Flat vector illustrations for the book's instruction pages (drawn, not photos: sharp in print and free to sell).
// Every function draws inside the box (x, y, w, h) in mm. Lines stay at or above KDP's 0.75 pt minimum (0.27 mm).
type RGB = [number, number, number];
const INK: RGB = [38, 44, 44], GREY: RGB = [150, 150, 146], HOLE: RGB = [196, 192, 182], LINEN: RGB = [251, 249, 242];
const WOOD: RGB = [214, 172, 116], WOOD_DARK: RGB = [168, 122, 70], STEEL: RGB = [120, 124, 128];
const FLOSS: RGB[] = [[201, 72, 72], [92, 150, 96], [84, 126, 190], [232, 186, 74]];

const stroke = (doc: jsPDF, rgb: RGB, w: number) => { doc.setDrawColor(...rgb); doc.setLineWidth(Math.max(.27, w)); };
const label = (doc: jsPDF, s: string, x: number, y: number, size = 7, align: "left" | "center" | "right" = "center", rgb: RGB = INK) => {
  doc.setFont("Inter", "bold"); doc.setFontSize(size); doc.setTextColor(...rgb); doc.text(s, x, y, { align });
};
function arrowHead(doc: jsPDF, x: number, y: number, dx: number, dy: number, s: number, rgb: RGB) {
  const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
  doc.setFillColor(...rgb);
  doc.triangle(x, y, x - ux * s - uy * s * .55, y - uy * s + ux * s * .55, x - ux * s + uy * s * .55, y - uy * s - ux * s * .55, "F");
}
function arrow(doc: jsPDF, x1: number, y1: number, x2: number, y2: number, rgb: RGB = INK, w = .35) {
  stroke(doc, rgb, w); doc.line(x1, y1, x2 - (x2 - x1) * .08, y2 - (y2 - y1) * .08); arrowHead(doc, x2, y2, x2 - x1, y2 - y1, 1.8, rgb);
}

// Aida: a linen square with a hole at every grid corner. Returns the cell size and origin for stitching on it.
export function fabric(doc: jsPDF, x: number, y: number, cols: number, rows: number, cell: number) {
  doc.setFillColor(...LINEN); doc.setDrawColor(...HOLE); doc.setLineWidth(.27); doc.rect(x, y, cols * cell, rows * cell, "FD");
  doc.setFillColor(...HOLE);
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) doc.rect(x + c * cell - cell * .09, y + r * cell - cell * .09, cell * .18, cell * .18, "F");
}
function stitch(doc: jsPDF, x1: number, y1: number, x2: number, y2: number, rgb: RGB, cell: number) {
  stroke(doc, rgb, cell * .2); doc.setLineCap("round"); doc.line(x1, y1, x2, y2); doc.setLineCap("butt");
}
function cross(doc: jsPDF, x: number, y: number, cell: number, rgb: RGB, half = false) {
  stitch(doc, x, y + cell, x + cell, y, rgb, cell);
  if (!half) stitch(doc, x, y, x + cell, y + cell, rgb, cell);
}

// Three skeins of floss with their paper bands.
export function floss(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const sh = h / 4.2;
  FLOSS.slice(0, 3).forEach((rgb, i) => {
    const sx = x + i * w * .08, sy = y + h * .12 + i * sh * 1.25, sw = w * .82;
    doc.setFillColor(...rgb); doc.roundedRect(sx, sy, sw, sh, sh / 2, sh / 2, "F");
    stroke(doc, rgb.map(v => Math.min(255, v + 45)) as RGB, .27);
    for (let k = 1; k < 4; k++) doc.line(sx + sh * .5, sy + sh * k / 4, sx + sw - sh * .5, sy + sh * k / 4);
    doc.setFillColor(255, 255, 255);
    doc.rect(sx + sw * .18, sy - .3, sw * .16, sh + .6, "F"); doc.rect(sx + sw * .62, sy - .3, sw * .1, sh + .6, "F");
  });
}

export function aida(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const cell = Math.min(w, h) / 7;
  fabric(doc, x + (w - cell * 7) / 2, y + (h - cell * 7) / 2, 7, 7, cell);
  const ox = x + (w - cell * 7) / 2, oy = y + (h - cell * 7) / 2;
  [[1, 4], [2, 3], [3, 2], [4, 3], [5, 4], [2, 4], [4, 4], [3, 3]].forEach(([c, r], i) => cross(doc, ox + c * cell, oy + r * cell, cell, FLOSS[i < 5 ? 0 : 1]));
}

export function hoop(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const r = Math.min(w, h * .9) / 2 - 1, cx = x + w / 2, cy = y + h / 2 + 1.5;
  doc.setFillColor(...LINEN); doc.circle(cx, cy, r, "F");
  const cell = r / 3.2;
  [[-1, 0], [0, -1], [0, 0], [1, 0], [0, 1]].forEach(([c, rr]) => cross(doc, cx + c * cell - cell / 2, cy + rr * cell - cell / 2, cell, FLOSS[2]));
  stroke(doc, WOOD, 1.6); doc.circle(cx, cy, r, "S");
  stroke(doc, WOOD_DARK, .35); doc.circle(cx, cy, r - 1.1, "S");
  doc.setFillColor(...STEEL); doc.rect(cx - 1.6, cy - r - 2.6, 3.2, 2.2, "F"); doc.rect(cx - .5, cy - r - 4, 1, 1.6, "F");
}

export function needles(doc: jsPDF, x: number, y: number, w: number, h: number) {
  [0, 1].forEach(i => {
    const x1 = x + w * (.12 + i * .22), y1 = y + h * .92, x2 = x + w * (.7 + i * .22), y2 = y + h * .08;
    stroke(doc, STEEL, .55); doc.setLineCap("round"); doc.line(x1, y1, x2, y2); doc.setLineCap("butt");
    const ang = Math.atan2(y2 - y1, x2 - x1), ex = x2 - Math.cos(ang) * 2.2, ey = y2 - Math.sin(ang) * 2.2;
    doc.setFillColor(255, 255, 255); stroke(doc, STEEL, .27); doc.ellipse(ex, ey, .45, .45, "FD");
  });
  // A threaded tail on the first needle.
  stroke(doc, FLOSS[0], .5); doc.line(x + w * .66, y + h * .16, x + w * .5, y + h * .5); doc.line(x + w * .5, y + h * .5, x + w * .58, y + h * .9);
}

export function scissors(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const s = Math.min(w, h), cx = x + w / 2, cy = y + h / 2;
  stroke(doc, STEEL, .9); doc.setLineCap("round");
  doc.line(cx - s * .05, cy + s * .05, cx + s * .42, cy - s * .38); doc.line(cx - s * .05, cy - s * .05, cx + s * .42, cy - s * .2);
  doc.setLineCap("butt");
  stroke(doc, FLOSS[0], .9); doc.circle(cx - s * .22, cy + s * .2, s * .13, "S"); doc.circle(cx - s * .28, cy - s * .02, s * .13, "S");
  stroke(doc, FLOSS[0], .9); doc.line(cx - s * .12, cy + s * .1, cx + s * .02, cy - s * .02); doc.line(cx - s * .16, cy - s * .02, cx + s * .02, cy + s * .02);
  doc.setFillColor(...INK); doc.circle(cx, cy, .6, "F");
}

// Steps of one cross stitch: up at 1, down at 2; up at 3, down at 4.
export function crossSteps(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const panels = 3, gap = 4, pw = (w - gap * (panels - 1)) / panels, cell = Math.min(pw / 2.4, (h - 7) / 2.4);
  const pt = (n: string, px: number, py: number) => { doc.setFillColor(255, 255, 255); stroke(doc, INK, .27); doc.circle(px, py, 1.5, "FD"); label(doc, n, px, py + .9, 7); };
  for (let k = 0; k < panels; k++) {
    const ox = x + k * (pw + gap) + (pw - cell * 2) / 2, oy = y + 2;
    fabric(doc, ox, oy, 2, 2, cell);
    const sx = ox + cell * .5, sy = oy + cell * .5;
    if (k >= 0) stitch(doc, sx, sy + cell, sx + cell, sy, FLOSS[0], cell);
    if (k >= 1) stitch(doc, sx + cell, sy + cell, sx, sy, FLOSS[0], cell);
    if (k === 0) { pt("1", sx - 1.6, sy + cell + 1.6); pt("2", sx + cell + 1.6, sy - 1.6); }
    if (k === 1) { pt("3", sx + cell + 1.6, sy + cell + 1.6); pt("4", sx - 1.6, sy - 1.6); }
    label(doc, ["Half stitch", "Cross it", "One stitch"][k], x + k * (pw + gap) + pw / 2, oy + cell * 2 + 5, 7);
  }
}

// Working a row: half stitches along, then back to cross them.
export function rowSteps(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const cols = 5, gap = 5, pw = (w - gap) / 2, cell = Math.min(pw / cols, (h - 7) / 1);
  for (let k = 0; k < 2; k++) {
    const ox = x + k * (pw + gap) + (pw - cell * cols) / 2, oy = y + 2;
    fabric(doc, ox, oy, cols, 1, cell);
    for (let c = 0; c < cols; c++) cross(doc, ox + c * cell, oy, cell, FLOSS[2], k === 0);
    arrow(doc, ox + (k ? cell * cols : 0), oy + cell + 2.2, ox + (k ? 0 : cell * cols), oy + cell + 2.2, INK, .3);
    label(doc, k ? "Then back, crossing each" : "Half stitches along the row", x + k * (pw + gap) + pw / 2, oy + cell + 6.4, 7);
  }
}

// Fold the fabric in half both ways; the creases cross at the centre.
export function foldCentre(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const s = Math.min(w, h) - 2, ox = x + (w - s) / 2, oy = y + (h - s) / 2;
  doc.setFillColor(...LINEN); stroke(doc, HOLE, .35); doc.rect(ox, oy, s, s, "FD");
  stroke(doc, GREY, .35); doc.setLineDashPattern([1.2, 1], 0);
  doc.line(ox + s / 2, oy, ox + s / 2, oy + s); doc.line(ox, oy + s / 2, ox + s, oy + s / 2); doc.setLineDashPattern([], 0);
  const c = s * .1; cross(doc, ox + s / 2 - c / 2, oy + s / 2 - c / 2, c, FLOSS[0]);
  arrow(doc, ox + s * .15, oy + s * .25, ox + s * .4, oy + s * .25, INK, .3);
  arrow(doc, ox + s * .75, oy + s * .85, ox + s * .75, oy + s * .6, INK, .3);
}

// Six strands, pulled out one at a time.
export function strands(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const bx = x + w * .12, by = y + h * .82;
  stroke(doc, FLOSS[2], 1.2); doc.line(x, by, bx, by);
  for (let k = 0; k < 6; k++) {
    const ang = -Math.PI * (.08 + k * .075), ex = bx + Math.cos(ang) * w * .8, ey = by + Math.sin(ang) * h * .85;
    stroke(doc, FLOSS[2], .4); doc.line(bx, by, ex, ey);
    label(doc, String(k + 1), ex + 1.6, ey + 1, 7, "left");
  }
}

// Starting without a knot: the tail on the back is caught under the first stitches.
export function tail(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const cols = 6, cell = Math.min(w / (cols + 2), h / 2.2), ox = x, oy = y + 1;
  fabric(doc, ox, oy, cols, 1, cell);
  for (let c = 0; c < 4; c++) cross(doc, ox + c * cell, oy, cell, FLOSS[1]);
  stroke(doc, FLOSS[1], .45); doc.setLineDashPattern([1, .8], 0);
  doc.line(ox + cell * .3, oy + cell * .55, ox + cell * (cols + 1.4), oy + cell * .55); doc.setLineDashPattern([], 0);
  label(doc, "tail on the back", ox + cell * (cols + 1.5), oy + cell * 1.7, 7, "right", GREY);
}

// ---------- Fabrics and extra tools ----------
function weave(doc: jsPDF, x: number, y: number, w: number, h: number, n: number, bg: RGB, hole: RGB, holeR: number) {
  const s = Math.min(w, h), ox = x + (w - s) / 2, oy = y + (h - s) / 2, c = s / n;
  doc.setFillColor(...bg); doc.rect(ox, oy, s, s, "F"); doc.setFillColor(...hole);
  for (let r = 0; r <= n; r++) for (let k = 0; k <= n; k++) doc.rect(ox + k * c - holeR, oy + r * c - holeR, holeR * 2, holeR * 2, "F");
  return { ox, oy, c, s };
}
export function evenweave(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const { ox, oy, c } = weave(doc, x, y, w, h, 14, LINEN, HOLE, .12);
  [[5, 6], [6, 5], [7, 6], [6, 7], [8, 7]].forEach(([k, r]) => { stitch(doc, ox + k * c, oy + (r + 2) * c, ox + (k + 2) * c, oy + r * c, FLOSS[1], c * 1.6); stitch(doc, ox + k * c, oy + r * c, ox + (k + 2) * c, oy + (r + 2) * c, FLOSS[1], c * 1.6); });
}
export function soluble(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const { ox, oy, c, s } = weave(doc, x, y, w, h, 7, [226, 238, 248], [170, 196, 222], Math.min(w, h) / 7 * .09);
  [[2, 3], [3, 3], [4, 3], [3, 2], [3, 4]].forEach(([k, r]) => cross(doc, ox + k * c, oy + r * c, c, FLOSS[0]));
  doc.setFillColor(84, 150, 214); [[.12, .15], [.82, .2], [.85, .8]].forEach(([a, b]) => { doc.circle(ox + s * a, oy + s * b, 1, "F"); doc.triangle(ox + s * a - .95, oy + s * b - .3, ox + s * a + .95, oy + s * b - .3, ox + s * a, oy + s * b - 2.4, "F"); });
}
export function plasticCanvas(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const s = Math.min(w, h), ox = x + (w - s) / 2, oy = y + (h - s) / 2, n = 5, c = s / n;
  doc.setFillColor(236, 236, 232); doc.rect(ox, oy, s, s, "F");
  doc.setFillColor(255, 255, 255);
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) doc.roundedRect(ox + k * c + c * .22, oy + r * c + c * .22, c * .56, c * .56, c * .12, c * .12, "F");
  stroke(doc, GREY, .27); doc.rect(ox, oy, s, s, "S");
}
export function needleMinder(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const r = Math.min(w, h) * .3, cx = x + w / 2, cy = y + h / 2;
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; doc.setFillColor(...FLOSS[k % 2 ? 3 : 0]); doc.circle(cx + Math.cos(a) * r * .62, cy + Math.sin(a) * r * .62, r * .45, "F"); }
  doc.setFillColor(255, 255, 255); doc.circle(cx, cy, r * .42, "F"); doc.setFillColor(...FLOSS[3]); doc.circle(cx, cy, r * .28, "F");
  stroke(doc, STEEL, .5); doc.line(cx - r * 1.5, cy + r * 1.2, cx + r * 1.5, cy - r * 1.2);
}
export function fabricPen(doc: jsPDF, x: number, y: number, w: number, h: number) {
  stroke(doc, FLOSS[2], 2.4); doc.setLineCap("round"); doc.line(x + w * .2, y + h * .85, x + w * .7, y + h * .2); doc.setLineCap("butt");
  stroke(doc, [255, 255, 255], .5); doc.line(x + w * .3, y + h * .72, x + w * .45, y + h * .52);
  stroke(doc, INK, .6); doc.line(x + w * .7, y + h * .2, x + w * .76, y + h * .12);
  stroke(doc, FLOSS[2], .3); doc.setLineDashPattern([.8, .6], 0); doc.line(x + w * .1, y + h * .95, x + w * .9, y + h * .95); doc.setLineDashPattern([], 0);
}
export function bobbin(doc: jsPDF, x: number, y: number, w: number, h: number) {
  [0, 1].forEach(i => {
    const bw = w * .42, bh = h * .7, bx = x + w * .06 + i * w * .48, by = y + h * .15 - i * 1.5;
    doc.setFillColor(255, 255, 255); stroke(doc, GREY, .27); doc.rect(bx, by, bw, bh, "FD");
    doc.setFillColor(...FLOSS[i ? 1 : 0]); doc.rect(bx + bw * .2, by + bh * .25, bw * .6, bh * .5, "F");
    stroke(doc, FLOSS[i ? 1 : 0].map(v => Math.min(255, v + 50)) as RGB, .27);
    for (let k = 1; k < 4; k++) doc.line(bx + bw * .2, by + bh * (.25 + k * .125), bx + bw * .8, by + bh * (.25 + k * .125));
    label(doc, i ? "702" : "321", bx + bw / 2, by + bh * .17, 7);
  });
}
export function organiser(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const bx = x + 1, by = y + h * .15, bw = w - 2, bh = h * .7, cols = 4, rows = 2;
  doc.setFillColor(232, 232, 228); stroke(doc, GREY, .35); doc.rect(bx, by, bw, bh, "FD");
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) { doc.setFillColor(...FLOSS[(r * cols + k) % 4]); doc.rect(bx + 1 + k * (bw - 2) / cols + .5, by + 1 + r * (bh - 2) / rows + .5, (bw - 2) / cols - 1, (bh - 2) / rows - 1, "F"); }
}
export function conditioner(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const cx = x + w / 2, bw = w * .6, by = y + h * .35;
  doc.setFillColor(244, 214, 120); doc.rect(cx - bw / 2, by, bw, h * .45, "F");
  doc.setFillColor(...WOOD_DARK); doc.ellipse(cx, by, bw / 2, h * .1, "F");
  doc.setFillColor(250, 230, 160); doc.ellipse(cx, by + h * .45, bw / 2, h * .1, "F");
  stroke(doc, FLOSS[2], .45); doc.line(x + w * .05, y + h * .55, x + w * .95, y + h * .62);
}

// ---------- Preparing ----------
// Fraying stopped two ways: zigzag stitches along the edges, or masking tape folded over them.
export function edges(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const pw = (w - 5) / 2, cell = Math.min(pw / 8, h / 6);
  for (let k = 0; k < 2; k++) {
    const ox = x + k * (pw + 5) + (pw - cell * 8) / 2;
    fabric(doc, ox, y, 8, 6, cell);
    if (!k) { for (let c = 0; c < 8; c++) cross(doc, ox + c * cell, y, cell, FLOSS[2]); for (let r = 1; r < 6; r++) cross(doc, ox + 7 * cell, y + r * cell, cell, FLOSS[2]); }
    else { doc.setFillColor(236, 216, 176); doc.rect(ox, y, cell * 8, cell * .9, "F"); doc.rect(ox + cell * 7.1, y, cell * .9, cell * 6, "F"); }
  }
}
export function hoopAndFrame(doc: jsPDF, x: number, y: number, w: number, h: number) {
  hoop(doc, x, y, h, h);
  const fx = x + h + 6, fw = w - h - 8, fy = y + h * .18, fh = h * .7;
  doc.setFillColor(...LINEN); doc.rect(fx + 2, fy + 2, fw - 4, fh - 4, "F");
  stroke(doc, WOOD, 1.8); doc.rect(fx, fy, fw, fh, "S");
  doc.setFillColor(...STEEL); [[fx, fy], [fx + fw, fy], [fx, fy + fh], [fx + fw, fy + fh]].forEach(([a, b]) => doc.circle(a, b, .9, "F"));
}
// Cutting floss: pinch the band, pull a length, cut at 50 cm.
export function skeinCut(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const sh = Math.min(6, h * .3), sw = w * .42, sy = y + 2;
  doc.setFillColor(...FLOSS[2]); doc.roundedRect(x, sy, sw, sh, sh / 2, sh / 2, "F");
  doc.setFillColor(255, 255, 255); doc.rect(x + sw * .3, sy - .3, sw * .26, sh + .6, "F");
  stroke(doc, FLOSS[2], .5); doc.line(x + sw - 1, sy + sh / 2, x + w * .85, sy + sh / 2);
  arrow(doc, x + w * .86, sy + sh / 2, x + w, sy + sh / 2, FLOSS[0], .45); label(doc, "Pull", x + w * .93, sy + sh / 2 - 1.6, 7);
  label(doc, "Pinch the band", x + sw * .43, sy + sh + 4, 7);
  const ly = y + h - 3;
  stroke(doc, FLOSS[2], .5); doc.line(x + 8, ly, x + w, ly);
  scissors(doc, x - 1, ly - 4.5, 9, 9);
  label(doc, "50 cm (20 in) max", x + w * .55, ly - 1.8, 7);
}
// Six strands fanned out, then two threaded at an even length.
export function separate(doc: jsPDF, x: number, y: number, w: number, h: number) {
  strands(doc, x, y, w * .55, h);
  const nx = x + w * .68, ny = y + h * .9;
  stroke(doc, STEEL, .7); doc.setLineCap("round"); doc.line(nx, ny, nx + w * .12, y + h * .15); doc.setLineCap("butt");
  stroke(doc, FLOSS[2], .45); doc.line(nx + w * .1, y + h * .22, x + w * .97, y + h * .45); doc.line(nx + w * .1, y + h * .26, x + w * .97, y + h * .55);
  label(doc, "Even length", x + w * .9, y + h * .75, 7);
}

// ---------- Stitches ----------
// The chart symbol for a stitch type: a full square, or a line for backstitch.
export function symbolBox(doc: jsPDF, x: number, y: number, s: number, kind: "full" | "back") {
  doc.setFillColor(255, 255, 255); stroke(doc, INK, .6); doc.rect(x, y, s, s, "FD");
  if (kind === "full") { doc.setFillColor(...FLOSS[2]); doc.rect(x + s * .12, y + s * .12, s * .76, s * .76, "F"); doc.setFillColor(...INK); doc.triangle(x + s / 2, y + s * .25, x + s * .35, y + s / 2, x + s * .65, y + s / 2, "F"); doc.triangle(x + s / 2, y + s * .75, x + s * .35, y + s / 2, x + s * .65, y + s / 2, "F"); }
  else { stroke(doc, FLOSS[2], s * .14); doc.setLineCap("round"); doc.line(x + s / 2, y + s * .2, x + s / 2, y + s * .8); doc.setLineCap("butt"); }
}
// Backstitch in three steps along the holes.
export function backSteps(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const panels = 3, gap = 4, pw = (w - gap * 2) / panels, cell = Math.min(pw / 5, (h - 8) / 2);
  const caps = ["Up at 1, down at 2", "Up at 3, back down at 2", "Turn in any direction"];
  for (let k = 0; k < panels; k++) {
    const ox = x + k * (pw + gap) + (pw - cell * 5) / 2, oy = y + 1, my = oy + cell;
    fabric(doc, ox, oy, 5, 2, cell);
    const pts: number[][] = k === 0 ? [[1, 1], [2, 1]] : k === 1 ? [[1, 1], [2, 1], [3, 1]] : [[1, 1], [2, 1], [3, 1], [4, 0]];
    stroke(doc, FLOSS[2], cell * .22); doc.setLineCap("round");
    pts.slice(1).forEach((p, i) => doc.line(ox + pts[i][0] * cell, oy + pts[i][1] * cell, ox + p[0] * cell, oy + p[1] * cell));
    doc.setLineCap("butt");
    if (k === 1) arrow(doc, ox + 3 * cell, my + cell * .55, ox + 2.1 * cell, my + cell * .55, FLOSS[0], .35);
    label(doc, caps[k], x + k * (pw + gap) + pw / 2, oy + cell * 2 + 4.5, 7);
  }
}
// The nine holes a backstitch can use: four corners, plus the centre and edge midpoints (pierced with the needle).
export function nineHoles(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const s = Math.min(w, h) - 2, ox = x + (w - s) / 2, oy = y + (h - s) / 2;
  doc.setFillColor(...LINEN); stroke(doc, HOLE, .35); doc.rect(ox, oy, s, s, "FD");
  [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([a, b]) => { doc.setFillColor(...INK); doc.rect(ox + a * s - 1, oy + b * s - 1, 2, 2, "F"); });
  [[.5, .5], [.5, 0], [0, .5], [1, .5], [.5, 1]].forEach(([a, b]) => { doc.setFillColor(...FLOSS[0]); doc.circle(ox + a * s, oy + b * s, .9, "F"); });
}
// Backstitch on a chart (a coloured line) and the same on the fabric (in the legend's thread colour).
export function backOnChart(doc: jsPDF, x: number, y: number, w: number, h: number, stitched?: Box) {
  const pw = (w - 12) / 2, n = 6, cell = Math.min(pw / n, (h - 6) / 4), fill: RGB = [196, 148, 104];
  const cells = [[1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [4, 2]];
  const outline = [[1, 1], [5, 1], [5, 3], [1, 3], [1, 1]];
  for (let k = 0; k < 2; k++) {
    const ox = x + k * (pw + 12) + (pw - cell * n) / 2, oy = y + 1;
    if (!k) { doc.setFillColor(255, 255, 255); doc.rect(ox, oy, n * cell, 4 * cell, "F"); stroke(doc, [205, 205, 200], .27); for (let c = 0; c <= n; c++) doc.line(ox + c * cell, oy, ox + c * cell, oy + 4 * cell); for (let r = 0; r <= 4; r++) doc.line(ox, oy + r * cell, ox + n * cell, oy + r * cell); cells.forEach(([c, r]) => { doc.setFillColor(...fill); doc.rect(ox + c * cell, oy + r * cell, cell, cell, "F"); }); }
    else if (stitched) { stitched(ox, oy, n * cell, 4 * cell); label(doc, "Stitched in the legend's colour", x + k * (pw + 12) + pw / 2, oy + 4 * cell + 4.5, 7); continue; }
    else { fabric(doc, ox, oy, n, 4, cell); cells.forEach(([c, r]) => cross(doc, ox + c * cell, oy + r * cell, cell, fill)); }
    stroke(doc, k ? [92, 58, 30] : [74, 190, 74], cell * .22); doc.setLineCap("round");
    outline.slice(1).forEach((p, i) => doc.line(ox + outline[i][0] * cell, oy + outline[i][1] * cell, ox + p[0] * cell, oy + p[1] * cell));
    doc.setLineCap("butt");
    label(doc, k ? "Stitched in the legend's colour" : "Green line on the chart", x + k * (pw + 12) + pw / 2, oy + 4 * cell + 4.5, 7);
  }
  arrow(doc, x + pw + 2, y + 1 + cell * 2, x + pw + 10, y + 1 + cell * 2, FLOSS[0], .4);
}
// Common fractional stitches: chart symbol beside how it's stitched.
// `looks`: optional pictures drawn in place of the stitched square, one per kind (missing ones stay vector).
type Box = (x: number, y: number, w: number, h: number) => void;
export function fractionals(doc: jsPDF, x: number, y: number, w: number, h: number, cols = 3, looks: (Box | undefined)[] = []) {
  const A = FLOSS[2], B = FLOSS[0];
  const kinds: [string, (sx: number, sy: number, s: number) => void, (fx: number, fy: number, c: number) => void][] = [
    ["Quarter", (sx, sy, s) => { doc.setFillColor(...A); doc.rect(sx, sy + s / 2, s / 2, s / 2, "F"); }, (fx, fy, c) => stitch(doc, fx, fy + c, fx + c / 2, fy + c / 2, A, c * .6)],
    ["Half, left to right", (sx, sy, s) => { doc.setFillColor(...A); doc.triangle(sx, sy + s, sx + s, sy, sx + s, sy + s, "F"); }, (fx, fy, c) => stitch(doc, fx, fy + c, fx + c, fy, A, c * .6)],
    ["Half, right to left", (sx, sy, s) => { doc.setFillColor(...A); doc.triangle(sx, sy, sx, sy + s, sx + s, sy + s, "F"); }, (fx, fy, c) => stitch(doc, fx, fy, fx + c, fy + c, A, c * .6)],
    ["Three-quarter", (sx, sy, s) => { doc.setFillColor(...A); doc.rect(sx, sy, s, s, "F"); doc.setFillColor(255, 255, 255); doc.triangle(sx, sy, sx + s, sy, sx + s / 2, sy + s / 2, "F"); }, (fx, fy, c) => { stitch(doc, fx, fy + c, fx + c, fy, A, c * .6); stitch(doc, fx, fy, fx + c / 2, fy + c / 2, A, c * .6); }],
    ["Two quarters", (sx, sy, s) => { doc.setFillColor(...A); doc.rect(sx, sy + s / 2, s / 2, s / 2, "F"); doc.setFillColor(...B); doc.rect(sx + s / 2, sy, s / 2, s / 2, "F"); }, (fx, fy, c) => { stitch(doc, fx, fy + c, fx + c / 2, fy + c / 2, A, c * .6); stitch(doc, fx + c, fy, fx + c / 2, fy + c / 2, B, c * .6); }],
    ["Two three-quarters", (sx, sy, s) => { doc.setFillColor(...A); doc.triangle(sx, sy, sx, sy + s, sx + s, sy + s, "F"); doc.setFillColor(...B); doc.triangle(sx, sy, sx + s, sy, sx + s, sy + s, "F"); }, (fx, fy, c) => { stitch(doc, fx, fy, fx + c, fy + c, A, c * .6); stitch(doc, fx, fy + c, fx + c / 2, fy + c / 2, A, c * .6); stitch(doc, fx + c, fy, fx + c / 2, fy + c / 2, B, c * .6); }],
  ];
  const rows = Math.ceil(kinds.length / cols), pw = w / cols, ph = h / rows, s = Math.min(pw * .32, ph - 8, 11);
  kinds.forEach(([name, sym, st], k) => {
    const cx = x + (k % cols) * pw + pw / 2, top = y + Math.floor(k / cols) * ph;
    label(doc, name, cx, top + 3, 7);
    const sy = top + 5;
    doc.setFillColor(255, 255, 255); doc.rect(cx - s - 1.5, sy, s, s, "F"); sym(cx - s - 1.5, sy, s); stroke(doc, INK, .45); doc.rect(cx - s - 1.5, sy, s, s, "S");
    if (looks[k]) looks[k]!(cx + 1.5, sy, s, s); else { fabric(doc, cx + 1.5, sy, 1, 1, s); st(cx + 1.5, sy, s); }
  });
}
// Embellishments: what each looks like, and its chart symbol.
export function embellishments(doc: jsPDF, x: number, y: number, w: number, h: number, looks: (Box | undefined)[] = []) {
  const items: [string, (cx: number, cy: number, r: number) => void, (cx: number, cy: number, r: number) => void][] = [
    ["French knot", (cx, cy, r) => { doc.setFillColor(...FLOSS[2]); doc.circle(cx, cy, r, "F"); stroke(doc, [255, 255, 255], .35); doc.circle(cx, cy, r * .6, "S"); doc.circle(cx, cy, r * .25, "S"); }, (cx, cy, r) => { doc.setFillColor(...INK); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; doc.ellipse(cx + Math.cos(a) * r * .45, cy + Math.sin(a) * r * .45, r * .35, r * .35, "F"); } }],
    ["Bead", (cx, cy, r) => { doc.setFillColor(...FLOSS[2]); doc.circle(cx, cy, r, "F"); doc.setFillColor(255, 255, 255); doc.circle(cx - r * .35, cy - r * .35, r * .22, "F"); }, (cx, cy, r) => { stroke(doc, INK, .45); doc.circle(cx, cy, r, "S"); doc.setFillColor(...INK); doc.circle(cx, cy, r * .3, "F"); }],
    ["Button", (cx, cy, r) => { doc.setFillColor(...FLOSS[2]); doc.circle(cx, cy, r, "F"); doc.setFillColor(255, 255, 255); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => doc.circle(cx + a * r * .3, cy + b * r * .3, r * .12, "F")); }, (cx, cy, r) => { stroke(doc, INK, .45); doc.circle(cx, cy, r, "S"); doc.setFillColor(...INK); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => doc.circle(cx + a * r * .3, cy + b * r * .3, r * .1, "F")); }],
    ["Bugle bead", (cx, cy, r) => { stroke(doc, FLOSS[2], r * .7); doc.setLineCap("round"); doc.line(cx - r * .8, cy + r * .5, cx + r * .8, cy - r * .5); doc.setLineCap("butt"); }, (cx, cy, r) => { stroke(doc, INK, .45); doc.line(cx - r * .8, cy + r * .3, cx + r * .5, cy - r * .7); doc.line(cx - r * .5, cy + r * .7, cx + r * .8, cy - r * .3); }],
  ];
  const cols = items.length, pw = w / cols, s = Math.min(pw * .4, h - 8, 12);
  items.forEach(([name, look, sym], k) => {
    const cx = x + k * pw + pw / 2, sy = y + 5;
    label(doc, name, cx, y + 3, 7);
    for (let j = 0; j < 2; j++) { const bx = j ? cx + 1 : cx - s - 1; if (!j && looks[k]) { looks[k]!(bx, sy, s, s); continue; } doc.setFillColor(255, 255, 255); stroke(doc, INK, .45); doc.rect(bx, sy, s, s, "FD"); (j ? sym : look)(bx + s / 2, sy + s / 2, s * .32); }
    doc.setFont("Inter", "normal"); doc.setFontSize(7); doc.setTextColor(...GREY); doc.text("Look", cx - s / 2 - 1, sy + s + 3.4, { align: "center" }); doc.text("Symbol", cx + s / 2 + 1, sy + s + 3.4, { align: "center" });
  });
}
