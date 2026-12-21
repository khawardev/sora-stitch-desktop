import { indexOf, rowWord, type TapestryPattern } from "./tapestry";
import { tapestryPdf, TAPESTRY_DOCS } from "./tapestry-pdf";
import { brand } from "./brand";
import { productSlug, type Paper } from "./craft-pdf";
import { pngCell, type PngChartSpec } from "./craft-chart-png";
import type { ZipEntry } from "./zip";

// The customer download for a tapestry pattern, as in the reference set: pattern graph, graph on several pages,
// colour blocks and written instructions (PDFs), plus the numbered chart image.
export function tapestryPngSpec(p: TapestryPattern): PngChartSpec {
  return {
    width: p.width, height: p.height, title: p.title, meta: `${p.width} stitches × ${p.height} ${rowWord(p).toLowerCase()}s`,
    colour: (col, row) => p.palette[p.cells[indexOf(p, col, row)]].hex,
    startsRight: row => p.worked === "round" || row % 2 === 1,
    colNumber: col => p.width - col + 1,
    legend: p.palette.map(y => ({ label: y.yarn ? `${y.name} · ${y.yarn}` : y.name, fill: y.hex })),
  };
}
export async function tapestryFiles(p: TapestryPattern, png: (spec: PngChartSpec, cell: number) => Promise<Uint8Array> | Uint8Array, { paper = "a4" as Paper, shop = brand().name } = {}): Promise<ZipEntry[]> {
  const slug = productSlug(p.title, "tapestry-crochet");
  return [
    ...TAPESTRY_DOCS.map(d => ({ name: `${slug}-${d.file}.pdf`, data: new Uint8Array(tapestryPdf(d.id, p, { paper, shop }).output("arraybuffer")) })),
    { name: `${slug}-numbered-chart.png`, data: await png(tapestryPngSpec(p), pngCell(p.width, p.height)) },
  ];
}
