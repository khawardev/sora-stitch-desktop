// The high-resolution "numbered chart" image shipped with each crochet pattern (filet and tapestry): title and size at
// the top, every row numbered on the side where it starts with an arrow showing the working direction, column numbers
// below, light / every-5 / every-10 grid lines, and a colour key. Works on a browser canvas and on @napi-rs/canvas.
type Ctx = CanvasRenderingContext2D;
export type PngChartSpec = {
  width: number; height: number;
  colour: (col: number, row: number) => string | null; // col 1 = left, row 1 = bottom
  startsRight: (row: number) => boolean;
  colNumber?: (col: number) => number;
  overlay?: (ctx: Ctx, x0: number, y0: number, cell: number) => void;
  title: string; meta: string;
  legend: { label: string; fill: string }[];
};
// Cell size so the long side lands near `target` px (about 4000 like the reference), never below 10 px.
export const pngCell = (w: number, h: number, target = 4000) => Math.max(10, Math.min(48, Math.floor(target / Math.max(w + 10, (h + 9) * 0.71))));
const KEY_PER_LINE = 4;
export function numberedChartLayout(s: Pick<PngChartSpec, "width" | "height" | "legend">, cell: number) {
  const side = Math.round(cell * 3.6), top = Math.round(cell * 3.4), bottom = Math.round(cell * (3.2 + 1.2 * Math.ceil(s.legend.length / KEY_PER_LINE)));
  return { side, top, bottom, width: s.width * cell + side * 2, height: s.height * cell + top + bottom };
}
export function drawNumberedChart(ctx: Ctx, s: PngChartSpec, cell: number) {
  const L = numberedChartLayout(s, cell), x0 = L.side, y0 = L.top, gw = s.width * cell, gh = s.height * cell;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, L.width, L.height);
  for (let row = s.height; row >= 1; row--) {
    const y = y0 + (s.height - row) * cell;
    for (let col = 1; col <= s.width; col++) { const c = s.colour(col, row); if (c) { ctx.fillStyle = c; ctx.fillRect(x0 + (col - 1) * cell, y, cell + 0.5, cell + 0.5); } }
  }
  const weight = (n: number) => n % 10 === 0 ? 2 : n % 5 === 0 ? 1 : 0, styles = [["#c4c4bf", Math.max(1, cell / 22)], ["#8e8e88", Math.max(1.5, cell / 12)], ["#3a3a37", Math.max(2, cell / 8)]] as const;
  for (const pass of [0, 1, 2]) {
    ctx.strokeStyle = styles[pass][0]; ctx.lineWidth = styles[pass][1]; ctx.beginPath();
    for (let x = 0; x <= s.width; x++) if (weight(x) === pass) { ctx.moveTo(x0 + x * cell, y0); ctx.lineTo(x0 + x * cell, y0 + gh); }
    for (let y = 0; y <= s.height; y++) if (weight(s.height - y) === pass) { ctx.moveTo(x0, y0 + y * cell); ctx.lineTo(x0 + gw, y0 + y * cell); }
    ctx.stroke();
  }
  ctx.strokeStyle = "#1b1b19"; ctx.lineWidth = Math.max(2, cell / 7); ctx.strokeRect(x0, y0, gw, gh);
  s.overlay?.(ctx, x0, y0, cell);
  const font = (px: number, bold = false, family = "Manrope, sans-serif") => `${bold ? "700" : "400"} ${Math.round(px)}px ${family}`;
  ctx.fillStyle = "#1b1b19"; ctx.textBaseline = "alphabetic";
  ctx.font = font(cell * 1.15, true, "'Cormorant Garamond', Georgia, serif"); ctx.textAlign = "left"; ctx.fillText(s.title, x0, cell * 1.9);
  ctx.font = font(cell * 0.42, true); ctx.textAlign = "right"; ctx.fillStyle = "#55554f"; ctx.fillText(s.meta.toUpperCase(), x0 + gw, cell * 1.9);
  // Row numbers with arrows, every row, on its starting side.
  const fs = Math.min(cell * 0.5, 22); ctx.font = font(fs, true); ctx.textBaseline = "middle";
  const arrow = (xa: number, xb: number, y: number) => {
    const h = fs * 0.28, d = xb > xa ? -1 : 1;
    ctx.strokeStyle = "#1b1b19"; ctx.lineWidth = Math.max(1, fs / 9); ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xb, y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(xb, y); ctx.lineTo(xb + d * h * 1.6, y - h); ctx.lineTo(xb + d * h * 1.6, y + h); ctx.closePath(); ctx.fill();
  };
  for (let row = 1; row <= s.height; row++) {
    const y = y0 + (s.height - row + 0.5) * cell, al = fs * 1.3;
    ctx.fillStyle = "#1b1b19";
    if (s.startsRight(row)) { arrow(x0 + gw + cell * 0.25 + al, x0 + gw + cell * 0.25, y); ctx.textAlign = "left"; ctx.fillText(String(row), x0 + gw + cell * 0.25 + al + fs * 0.35, y); }
    else { arrow(x0 - cell * 0.25 - al, x0 - cell * 0.25, y); ctx.textAlign = "right"; ctx.fillText(String(row), x0 - cell * 0.25 - al - fs * 0.35, y); }
  }
  // Column numbers: every column when they fit, else 1 and every 5.
  const cn = s.colNumber ?? (c => c), every = fs * 1.9 <= cell ? 1 : 5;
  ctx.font = font(Math.min(fs, cell * 0.42), true); ctx.textAlign = "center"; ctx.fillStyle = "#3a3a37";
  for (let col = 1; col <= s.width; col++) { const n = cn(col); if (every === 1 || n === 1 || n % 5 === 0) ctx.fillText(String(n), x0 + (col - 0.5) * cell, y0 + gh + cell * 0.7); }
  ctx.font = font(cell * 0.34, true); ctx.fillStyle = "#55554f";
  ctx.fillText("C O L U M N S", x0 + gw / 2, y0 + gh + cell * 1.6);
  ctx.save(); ctx.translate(cell * 0.55, y0 + gh / 2); ctx.rotate(-Math.PI / 2); ctx.fillText("R O W S", 0, 0); ctx.restore();
  // Key.
  let kx = x0, ky = y0 + gh + cell * 3.1; const sw = cell * 0.75;
  ctx.textAlign = "left"; ctx.font = font(cell * 0.4, true);
  for (const [i, k] of s.legend.entries()) {
    if (i && i % KEY_PER_LINE === 0) { kx = x0; ky += cell * 1.2; }
    ctx.fillStyle = k.fill; ctx.fillRect(kx, ky - sw / 2, sw, sw); ctx.strokeStyle = "#8e8e88"; ctx.lineWidth = Math.max(1, cell / 22); ctx.strokeRect(kx, ky - sw / 2, sw, sw);
    ctx.fillStyle = "#1b1b19"; ctx.fillText(k.label, kx + sw + cell * 0.3, ky);
    kx += sw + cell * 0.3 + ctx.measureText(k.label).width + cell * 1.2;
  }
}
// Browser: the numbered chart as PNG bytes (registers the PDF fonts on the page first).
export async function browserChartPng(spec: PngChartSpec, cell: number): Promise<Uint8Array> {
  const { loadCanvasFonts } = await import("./canvas-fonts");
  await loadCanvasFonts();
  const L = numberedChartLayout(spec, cell), canvas = document.createElement("canvas");
  canvas.width = L.width; canvas.height = L.height;
  drawNumberedChart(canvas.getContext("2d")!, spec, cell);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("The chart image could not be made.")), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}
