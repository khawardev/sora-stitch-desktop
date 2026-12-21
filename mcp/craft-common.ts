// Shared by the filet and tapestry MCP tools: the numbered chart PNG (Node canvas), zip bytes and the Downloads delivery helpers.
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { drawNumberedChart, numberedChartLayout, type PngChartSpec } from "../lib/craft-chart-png.ts";
import { unzipFiles, zipFiles, type ZipEntry } from "../lib/zip.ts";

export function chartPng(spec: PngChartSpec, cell: number): Uint8Array {
  const L = numberedChartLayout(spec, cell), canvas = createCanvas(L.width, L.height);
  drawNumberedChart(canvas.getContext("2d") as unknown as CanvasRenderingContext2D, spec, cell);
  return new Uint8Array(canvas.toBuffer("image/png"));
}
export const zipBytes = async (entries: ZipEntry[]) => new Uint8Array(await zipFiles(entries).arrayBuffer());

export const home = (f: string) => path.resolve(f.replace(/^~(?=$|\/)/, homedir()));
// Workflow delivery (local runs): a dated Downloads folder, e.g. "~/Downloads/19 Dec tapestry patterns".
export const datedFolder = (kind: string, f?: string) => home(f ?? path.join("~/Downloads", `${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${kind} patterns`));
export async function put(dir: string, name: string, data: Uint8Array) { await mkdir(dir, { recursive: true }); const f = path.join(dir, name); await writeFile(f, data); return f; }
// The user's files for one package zip: files, folders (keep their name) and zips (unpacked), minus macOS junk.
export async function gatherFiles(label: string, sources: string[]): Promise<Map<string, Uint8Array>> {
  const entries = new Map<string, Uint8Array>(), skip = (n: string) => n.endsWith("/") || /(^|\/)(__MACOSX|\.DS_Store)/.test(n);
  const addDir = async (dir: string, prefix: string): Promise<void> => {
    for (const d of await readdir(dir, { withFileTypes: true })) {
      const f = path.join(dir, d.name), n = `${prefix}${d.name}`;
      if (d.isDirectory()) await addDir(f, `${n}/`); else if (!skip(n)) entries.set(n, await readFile(f));
    }
  };
  for (const src of sources) {
    const f = home(src), info = await stat(f).catch(() => null);
    if (!info) throw new Error(`${label}: ${src} was not found.`);
    if (info.isDirectory()) await addDir(f, `${path.basename(f)}/`);
    else if (/\.zip$/i.test(f)) for (const e of await unzipFiles(new Uint8Array(await readFile(f)))) { if (!skip(e.name)) entries.set(e.name, e.data); }
    else entries.set(path.basename(f), await readFile(f));
  }
  return entries;
}
// Only the buyer folder stays a folder: listing files (any *-listing/ folder) move to the zip's main folder.
export const packageList = (entries: Map<string, Uint8Array>): ZipEntry[] => [...entries].map(([name, data]) => ({ name: name.replace(/^(?:[^/]*\/)*?[^/]*-listing\//, ""), data }));
