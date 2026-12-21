import { chartSymbols, indexOf, BLOCK, type FiletPattern } from "./filet";
import { productSlug } from "./craft-pdf";
import { createFiletPdf } from "./filet-pdf";
import { brand } from "./brand";
import { pngCell, type PngChartSpec } from "./craft-chart-png";
import type { ZipEntry } from "./zip";

// The customer download for a filet pattern, as in the reference set: the PDF on A4 and on US Letter, plus the
// high-resolution numbered chart image.
export function filetPngSpec(p: FiletPattern): PngChartSpec {
  return {
    width: p.width, height: p.height, title: p.title, meta: `${p.width} meshes × ${p.height} rows`,
    colour: (col, row) => p.cells[indexOf(p, col, row)] === BLOCK ? "#1b1b19" : null,
    startsRight: row => row % 2 === 1,
    legend: [{ label: "OM · open mesh", fill: "#ffffff" }, { label: "SB · solid block", fill: "#1b1b19" }, ...(p.cells.includes(2) ? [{ label: "V over 2 squares · lacet", fill: "#ffffff" }] : []), ...(p.cells.includes(3) ? [{ label: "Line over 2 squares · bar", fill: "#ffffff" }] : [])],
    overlay: (ctx, x0, y0, c) => {
      const { lacets, bars } = chartSymbols(p);
      ctx.strokeStyle = "#1b1b19"; ctx.lineCap = "round";
      for (const [list, w] of [[lacets, 0.12], [bars, 0.16]] as const) { ctx.lineWidth = c * w; ctx.beginPath(); for (const [a, b, cc, d] of list) { ctx.moveTo(x0 + a * c, y0 + b * c); ctx.lineTo(x0 + cc * c, y0 + d * c); } ctx.stroke(); }
      ctx.lineCap = "butt";
    },
  };
}
// lace: the crocheted-look image (a picture of the finished lace), rendered by the caller's canvas.
export async function filetFiles(p: FiletPattern, png: (spec: PngChartSpec, cell: number) => Promise<Uint8Array> | Uint8Array, shop = brand().name, lace?: (p: FiletPattern) => Promise<Uint8Array> | Uint8Array): Promise<ZipEntry[]> {
  const slug = productSlug(p.title, "filet-crochet"), pdf = (paper: "a4" | "letter") => new Uint8Array(createFiletPdf(p, { paper, shop }).output("arraybuffer"));
  return [
    { name: `${slug}-filet-a4.pdf`, data: pdf("a4") },
    { name: `${slug}-filet-letter.pdf`, data: pdf("letter") },
    { name: `${slug}-filet-numbered-chart.png`, data: await png(filetPngSpec(p), pngCell(p.width, p.height)) },
    ...(lace ? [{ name: `${slug}-filet-crocheted-look.png`, data: await lace(p) }] : []),
  ];
}
