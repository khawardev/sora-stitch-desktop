// Filet crochet MCP tools: image → filet chart, edits, views, the PDF and the selling pipeline (clean preview, hero,
// Etsy listing export, package zip) as the tapestry tools. Separate from the cross-stitch tools:
// own file format (.filet.json, the /filet page's project file) and own output folder (<out>/filet/<title>/).
import { readFile, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { createCanvas, loadImage, type Canvas } from "@napi-rs/canvas";
import { applyFiletOps, laceCell, blankFilet, chartGeometry, convertToFilet, filetComplexity, filetPresetConvert, FILET_PRESETS, getFiletPreset, presetHeight, drawChart, drawLace, filetFilename, filetStats, MAX_SQUARES, parseFilet, stitchGuide, textGrid, THREADS, threadPreset, writtenRows, type FiletOp, type FiletPattern } from "../lib/filet.ts";
import { filetFiles } from "../lib/filet-files.ts";
import { productSlug } from "../lib/craft-pdf.ts";
import { uniqueSlugs } from "../lib/bundle-pattern.ts";
import { chartPng, datedFolder, gatherFiles, home, packageList, put, zipBytes } from "./craft-common.ts";
import { createFiletPdf } from "../lib/filet-pdf.ts";
import { FILET_HERO_HEADING, FILET_LISTING, filetCleanPreview, filetListingName, renderFiletHero, renderFiletListing } from "../lib/filet-listing.ts";
import { TAPESTRY_HERO_NAME, TAPESTRY_HERO_SQUARE_NAME } from "../lib/tapestry-listing.ts";
import { brand, DEFAULT_BRAND } from "../lib/brand.ts";
import { seoText, type SeoResult } from "../lib/seo.ts";
import { DEFAULT_FILET_KEYWORDS } from "../lib/filet-seo.ts";
import { FRAME_STYLES, type FrameStyle } from "../lib/tapestry.ts";
import type { PixelBuffer } from "../lib/types.ts";

type Deps<R> = {
  tool: <S extends z.ZodRawShape>(name: string, description: string, shape: S, run: (args: z.infer<z.ZodObject<S>>) => Promise<R>) => void;
  ok: (data: unknown, images?: Buffer[]) => R;
  thumb: (bytes: Buffer | Uint8Array, side?: number) => Promise<Buffer>;
  readSource: (source: string) => Promise<Buffer>;
  pixelsFrom: (bytes: Buffer) => Promise<PixelBuffer>;
  save: (file: string, data: Uint8Array | string) => Promise<string>;
  out: string;
  pdfVideo: (pdf: Uint8Array, preview: unknown, file: string, vertical?: boolean, shop?: string) => Promise<string>;
};

const THREAD_IDS = THREADS.map(t => t.id) as [string, ...string[]];
const FRAME_IDS = FRAME_STYLES.map(f => f.id) as [FrameStyle, ...FrameStyle[]];
const PRESET_IDS = FILET_PRESETS.map(f => f.id) as [(typeof FILET_PRESETS)[number]["id"], ...(typeof FILET_PRESETS)[number]["id"][]];
const rect = z.object({ x: z.number().int().min(1), row: z.number().int().min(1), w: z.number().int().min(1), h: z.number().int().min(1) }).describe("x = left column, row = BOTTOM row of the area (row 1 = bottom of the chart), w/h in squares");
const opSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set"), value: z.union([z.literal(0), z.literal(1), z.literal("toggle")]).describe("1 = block (filled), 0 = space (open), toggle = flip"), points: z.array(z.tuple([z.number().int().min(1), z.number().int().min(1)])).max(5000).optional().describe("[column, row] with row 1 = bottom"), rect: rect.optional() }),
  z.object({ op: z.literal("pair"), kind: z.enum(["lacet", "bar"]).describe("lacet = ch 3, sc, ch 3 over 2 squares (a V on the chart); bar = ch 5 over 2 squares (classic filet puts bars over lacets)"), points: z.array(z.tuple([z.number().int().min(1), z.number().int().min(1)])).max(2000).optional().describe("[column, row] of each pair's LEFT square, row 1 = bottom"), rect: rect.optional().describe("Fills the area with pairs from its left edge") }),
  z.object({ op: z.literal("invert"), rect: rect.optional() }),
  z.object({ op: z.literal("mirror"), direction: z.enum(["left-to-right", "right-to-left", "bottom-to-top", "top-to-bottom"]) }),
  z.object({ op: z.literal("flip"), axis: z.enum(["horizontal", "vertical"]) }),
  z.object({ op: z.literal("border"), frame: z.number().int().min(0).max(20).describe("solid block rings"), margin: z.number().int().min(0).max(20).describe("open mesh rings inside the frame") }),
  z.object({ op: z.literal("frame"), style: z.enum(FRAME_IDS), width: z.number().int().min(1).max(20).describe("band width in squares") }).describe(`Border preset in solid blocks (grows the chart; corner trims only fill open mesh; a second one swaps the first): ${FRAME_STYLES.map(f => `${f.id} = ${f.blurb}`).join("; ")}.`),
  z.object({ op: z.literal("unframe") }).describe("Remove the border preset (crops its rows/columns and reopens its corner squares)."),
  z.object({ op: z.literal("cleanup") }),
  z.object({ op: z.literal("trim") }),
]);
const meta = {
  title: z.string().max(120).optional(),
  terms: z.enum(["US", "UK"]).optional().describe("Crochet terms in the instructions: US (dc) or UK (tr)."),
  thread: z.enum(THREAD_IDS).optional().describe(`Thread/gauge preset: ${THREADS.map(t => `${t.id} = ${t.thread}, ${t.squaresPerInch} squares/in`).join("; ")}.`),
  squaresPerInch: z.number().min(0.5).max(12).optional().describe("Custom gauge, overrides the preset."),
  rowsPerInch: z.number().min(0.5).max(12).optional(),
  colour: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().describe("Thread colour for the crocheted-look preview."),
  notes: z.string().max(600).optional().describe("Short note printed on the PDF cover."),
};
const shopArg = z.string().max(60).optional().describe("Shop name on the PDFs and the listing look (default: the account's branding, else SoraStitch).");

// Same /api/seo route as the cross stitch and tapestry pages: it builds the PDF and facts from the pattern itself.
async function filetSeo(p: FiletPattern, keywords: string[], shop: string): Promise<SeoResult> {
  const form = new FormData();
  form.append("craft", "filet"); form.append("filet", JSON.stringify(p)); form.append("title", p.title);
  form.append("keywords", JSON.stringify([...DEFAULT_FILET_KEYWORDS, ...keywords])); form.append("shop", shop);
  const response = await fetch("/api/seo", { method: "POST", body: form }), result = await response.json() as SeoResult & { error?: string };
  if (!response.ok || !result.title) throw new Error(result.error || "SEO generation failed.");
  return result;
}
function withMeta(p: FiletPattern, m: { title?: string; terms?: "US" | "UK"; thread?: string; squaresPerInch?: number; rowsPerInch?: number; colour?: string; notes?: string }): FiletPattern {
  const gauge = { ...(m.thread ? threadPreset(m.thread) : p.gauge) };
  if (m.squaresPerInch) gauge.squaresPerInch = m.squaresPerInch;
  if (m.rowsPerInch) gauge.rowsPerInch = m.rowsPerInch;
  return { ...p, gauge, title: m.title ?? p.title, terms: m.terms ?? p.terms, colour: m.colour?.toLowerCase() ?? p.colour, notes: m.notes ?? p.notes };
}

export function registerFiletTools<R>({ tool, ok, thumb, readSource, pixelsFrom, save, out, pdfVideo }: Deps<R>) {
  const dirFor = (p: FiletPattern) => path.join(out, "filet", filetFilename(p.title));
  async function load(file: string) {
    try { return parseFilet(/^https?:\/\//i.test(file) ? await (await fetch(file)).json() : JSON.parse(await readFile(path.resolve(file), "utf8"))); }
    catch (error) { throw new Error(`${file}: ${error instanceof Error ? error.message : "not a filet file"}`); }
  }
  const lacePng = (p: FiletPattern) => new Uint8Array(png(p, "lace"));
  function png(p: FiletPattern, view: "chart" | "lace", cell = laceCell(p)) {
    const size = view === "lace" ? { width: p.width * cell + cell * 2, height: p.height * cell + cell * 2 } : chartGeometry(p, cell);
    const canvas = createCanvas(size.width, size.height), ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
    if (view === "lace") drawLace(ctx, p, cell); else drawChart(ctx, p, cell);
    return canvas.toBuffer("image/png");
  }
  // Pattern + chart/lace PNGs (+ PDF and written .txt) next to each other; returns the paths.
  async function write(p: FiletPattern, file: string, { pdf = false, paper = "letter" as "letter" | "a4", shop = undefined as string | undefined } = {}) {
    const base = file.replace(/\.filet\.json$/, ""), chart = png(p, "chart"), lace = png(p, "lace");
    const files: Record<string, string> = {
      pattern: await save(file, JSON.stringify(p)),
      chart: await save(`${base}-chart.png`, chart),
      crochetedLook: await save(`${base}-lace.png`, lace),
    };
    if (pdf) Object.assign(files, await writePdf(p, base, paper, shop));
    return { files, lace };
  }
  // The customer package (as the reference set): A4 PDF, US Letter PDF, numbered chart PNG, all three in a zip.
  async function writePdf(p: FiletPattern, base: string, paper: "letter" | "a4", shop?: string) {
    const entries = await filetFiles(p, chartPng, brand({ shopName: shop }).name, lacePng), dir = path.dirname(base), saved = await Promise.all(entries.map(e => save(path.join(dir, e.name), e.data)));
    return {
      pdf: saved[paper === "a4" ? 0 : 1], pdfA4: saved[0], pdfLetter: saved[1], numberedChart: saved[2], crochetedLook: saved[3],
      zip: await save(path.join(dir, `${productSlug(p.title, "filet-crochet")}-filet-pattern.zip`), await zipBytes(entries)),
      instructions: await save(`${base}.txt`, [p.title, "", ...stitchGuide(p.terms).map(g => `${g.title}: ${g.text}`), "", ...writtenRows(p)].join("\n")),
    };
  }
  const summary = (p: FiletPattern) => {
    const s = filetStats(p);
    return { title: p.title, width: p.width, height: p.height, preset: p.preset ?? "custom", border: p.frame?.style ?? "none", skill: filetComplexity(p).text, blocks: s.blocks, spaces: s.spaces, lacets: s.lacets, bars: s.bars, thread: s.thread, foundationChain: s.foundationChain, finishedInches: { width: +s.inches.width.toFixed(2), height: +s.inches.height.toFixed(2) }, gauge: p.gauge, terms: p.terms, ...(p.width <= 100 && p.height <= 100 ? { grid: textGrid(p) } : { grid: "Too large to print here: use view_filet_pattern with an area." }) };
  };

  tool("create_filet_pattern", `Turn an image (or several at once with images, one pattern each) into a FILET CROCHET chart (not cross stitch): each square is a filled block (dark areas) or an open space (light/transparent areas). Saves a .filet.json (opens in the app's Filet crochet page), chart PNG, crocheted-look PNG and, by default, the customer package: infographic PDF on A4 and US Letter, numbered chart PNG, crocheted-look PNG and a zip of the four (deliver the zip), plus the instructions as .txt. Pick a project format with preset (wall-hanging = the shop reference 86 × 126 size), or size by widthSquares or widthInches (height follows the picture and the gauge unless heightSquares is set; at most ${MAX_SQUARES} per side). The result's grid prints '#' = block, '.' = space, 'v' = lacet, '=' = bar (lacets/bars span 2 squares), rows numbered from the bottom (row 1 is worked first). Add lacets/bars with edit_filet_pattern op "pair".`, {
    image: z.string().optional().describe("Image path, http(s) URL or data URL. High-contrast silhouettes and lettering convert best."),
    images: z.array(z.object({ image: z.string(), title: z.string().min(1).max(120).describe("Names this pattern's files; different for each image.") })).min(1).max(30).optional().describe("Several images made into one pattern each, all with the settings of this call. Use instead of image and title; returns { patterns, failed }."),
    widthSquares: z.number().int().min(5).max(MAX_SQUARES).optional().describe("Chart width in squares (default 60)."),
    widthInches: z.number().min(1).max(100).optional().describe("Finished width in inches; squares = inches × gauge."),
    heightSquares: z.number().int().min(5).max(MAX_SQUARES).optional(),
    threshold: z.number().min(1).max(254).optional().describe("Darkness cut-off 0–255 (default: automatic, Otsu). Lower = fewer blocks."),
    invert: z.boolean().default(false).describe("Light areas become blocks instead of dark."),
    cleanup: z.boolean().default(false).describe("Flip lone squares that differ from all neighbours."),
    crop: z.boolean().default(false).describe("Crop the picture to its design before sizing."),
    preset: z.enum(PRESET_IDS).optional().describe(`Project format (sets width, rows from the gauge and fits the whole picture, never stretched): ${FILET_PRESETS.map(f => `${f.id} = ${f.label} ${f.ratio.width}:${f.ratio.height}, ${f.width} meshes`).join("; ")}. widthSquares still overrides the width.`),
    margins: z.boolean().default(false).describe("With a preset: crop to the design and fit it inside the preset's open margin."),
    border: z.object({ frame: z.number().int().min(0).max(20), margin: z.number().int().min(0).max(20) }).optional().describe("Plain border: open margin rings then solid frame rings around the design."),
    frame: z.object({ style: z.enum(FRAME_IDS), width: z.number().int().min(1).max(20) }).optional().describe("Border preset (after any plain border): same styles as edit op \"frame\"."),
    pdf: z.boolean().default(true),
    paper: z.enum(["letter", "a4"]).default("letter"),
    shop: shopArg,
    ...meta,
  }, async a => {
    const make = async (image: string, title?: string) => {
      const pixels = await pixelsFrom(await readSource(image));
      const base = withMeta(blankFilet(1, 1, title || "Filet crochet pattern"), { ...a, title });
      const pr = getFiletPreset(a.preset), width = a.widthSquares ?? (a.widthInches ? Math.round(a.widthInches * base.gauge.squaresPerInch) : pr?.width ?? 60);
      const fit = pr ? { ...filetPresetConvert(pr, base.gauge, a.margins), width, height: a.heightSquares ?? presetHeight(width, pr.ratio, base.gauge) } : { width, height: a.heightSquares, crop: a.crop };
      const { threshold, ...converted } = convertToFilet(pixels, { ...fit, threshold: a.threshold, invert: a.invert, cleanup: a.cleanup }, { ...base, ...(pr ? { preset: pr.id } : {}) });
      const ops: FiletOp[] = [...(a.border ? [{ op: "border" as const, ...a.border }] : []), ...(a.frame ? [{ op: "frame" as const, ...a.frame }] : [])];
      const p = ops.length ? applyFiletOps(converted, ops) : converted;
      const { files, lace } = await write(p, path.join(dirFor(p), `${filetFilename(p.title)}.filet.json`), { pdf: a.pdf, paper: a.paper, shop: a.shop });
      return { data: { ...files, thresholdUsed: threshold, ...summary(p) }, thumb: await thumb(lace) };
    };
    const next = "Check the crocheted-look image. Fix squares with edit_filet_pattern (lower/raise threshold or invert by calling create_filet_pattern again), then create_filet_pdf.";
    if (!a.images) {
      if (!a.image) throw new Error("Give image, or images for several patterns.");
      const made = await make(a.image, a.title);
      return ok({ ...made.data, next }, [made.thumb]);
    }
    if (a.image || a.title) throw new Error("Use images (each with its own title) or image and title, not both.");
    // Files are named after the title, so two equal names would overwrite each other.
    if (new Set(a.images.map(i => filetFilename(i.title).toLowerCase())).size < a.images.length) throw new Error("Give every image a different title.");
    const made: Awaited<ReturnType<typeof make>>[] = [], failed: { title: string; error: string }[] = [];
    for (const i of a.images) try { made.push(await make(i.image, i.title)); } catch (e) { failed.push({ title: i.title, error: e instanceof Error ? e.message : String(e) }); }
    if (!made.length) throw new Error(failed.map(f => `${f.title}: ${f.error}`).join(" "));
    return ok({ patterns: made.map(m => m.data), failed, next }, made.map(m => m.thumb));
  });

  tool("edit_filet_pattern", "Edit a filet crochet chart (.filet.json): set squares to block/space/toggle by points or rectangle, place lacets and bars (2 squares each), invert, mirror a half, flip, add plain border rings or a border preset (op frame: solid, folk lace, speckled lace, sawtooth, rope…; op unframe removes it), remove lone squares, trim open edges; and change title, terms, gauge, colour or notes. Coordinates are as printed on the chart: column 1 = left, row 1 = BOTTOM. Saves a new version (earlier files are the undo history) with fresh PNGs; pdf: true also rebuilds the PDF.", {
    file: z.string().describe(".filet.json path or URL."),
    ops: z.array(opSchema).max(200).default([]),
    pdf: z.boolean().default(false),
    paper: z.enum(["letter", "a4"]).default("letter"),
    shop: shopArg,
    ...meta,
  }, async a => {
    const p = withMeta(applyFiletOps(await load(a.file), a.ops as FiletOp[]), a);
    const dir = /^https?:\/\//i.test(a.file) ? dirFor(p) : path.dirname(path.resolve(a.file));
    const { files, lace } = await write(p, path.join(dir, `${filetFilename(p.title)}-edit-${randomUUID().slice(0, 8)}.filet.json`), { pdf: a.pdf, paper: a.paper, shop: a.shop });
    return ok({ ...files, previousFile: a.file, ...summary(p) }, [await thumb(lace)]);
  });

  tool("view_filet_pattern", "See a filet crochet chart: the chart (with row numbers) or crocheted-look image of the whole chart or an area, its text grid ('#' block, '.' space, 'v' lacet, '=' bar; rows numbered from the bottom) and optionally the written row-by-row instructions.", {
    file: z.string(),
    mode: z.enum(["chart", "lace"]).default("chart"),
    area: rect.optional(),
    written: z.boolean().default(false).describe("Include the written instructions."),
  }, async a => {
    const p = await load(a.file), r = a.area ?? { x: 1, row: 1, w: p.width, h: p.height };
    if (r.x > p.width || r.row > p.height) throw new Error(`The area must start inside the ${p.width} × ${p.height} chart.`);
    // Crop: the area as its own small chart (rows keep their real numbers in the grid text).
    const w = Math.min(r.w, p.width - r.x + 1), h = Math.min(r.h, p.height - r.row + 1), cells: number[] = [];
    for (let y = p.height - (r.row + h - 1); y < p.height - r.row + 1; y++) for (let x = r.x - 1; x < r.x - 1 + w; x++) cells.push(p.cells[y * p.width + x]);
    const part = a.area ? { ...p, width: w, height: h, cells } : p;
    return ok({ ...summary(p), grid: textGrid(p, { x: r.x, row: r.row, w, h }), ...(a.written ? { written: writtenRows(p) } : {}) }, [await thumb(png(part, a.mode), 1200)]);
  });

  tool("create_filet_pdf", "Make the customer package from a .filet.json: the infographic pattern PDF on A4 and on US Letter (cover, pattern at a glance, how the chart works, design preview, complete chart, enlarged working-chart sections, quick-read row guide, written row pattern, finishing), the high-resolution numbered chart PNG, the crocheted-look PNG, a zip with all four (deliver this), and the instructions as .txt. Every written row is verified against the chart.", {
    file: z.string(),
    paper: z.enum(["letter", "a4"]).default("letter"),
    shop: shopArg,
  }, async a => {
    const p = await load(a.file);
    // Next to the pattern file, same name; a URL gets the title's folder.
    const base = /^https?:\/\//i.test(a.file) ? path.join(dirFor(p), filetFilename(p.title)) : path.resolve(a.file).replace(/\.filet\.json$|\.json$/, "");
    return ok({ ...(await writePdf(p, base, a.paper, a.shop)), pattern: a.file, ...summary(p) }, [await thumb(png(p, "lace"))]);
  });

  tool("export_filet_listing", `Everything to list a filet crochet pattern on Etsy, like export_tapestry_listing: <slug>-export/ with <slug>-order-download/ (the 4 buyer files: A4 PDF, US Letter PDF, numbered chart PNG, crocheted-look PNG; the only subfolder) and, in the main folder, ${FILET_LISTING.length} square listing photos (${FILET_LISTING.map(l => l.label.toLowerCase()).join(", ")}), a 1:1 video, <slug>-etsy-seo.txt (title, description, 13 tags; SoraStitch only, needs OPENAI_API_KEY) and <slug>-all-files.zip of the whole folder.`, {
    file: z.string().optional(),
    files: z.array(z.string()).min(1).max(30).optional().describe("Several .filet.json files exported at the same time (the SEO AI calls run in parallel). Use instead of file."),
    folder: z.string().optional().describe("One folder for everything: each pattern's <slug>-export folder and zip go in here (default: next to each pattern file)."),
    seo: z.boolean().default(true).describe("Write the Etsy SEO text file (retried; the export fails without it). SoraStitch only: other shops never get it."),
    video: z.boolean().default(true).describe("Write 06-video.mp4, the 1:1 listing video (clean preview, then the pattern PDF scrolling; needs ffmpeg)."),
    keywords: z.array(z.string().max(60)).max(100).optional().describe("Extra keywords added to the filet keyword pool."),
    shop: shopArg,
  }, async a => {
    const shop = brand({ shopName: a.shop }).name;
    // name: the pattern's folder and zip name, numbered when two patterns share a title.
    async function exportOne(file: string, name?: string) {
      const p = await load(file), slug = productSlug(p.title, "filet-crochet"), out = name ?? slug, base = a.folder ? home(a.folder) : /^https?:\/\//i.test(file) ? dirFor(p) : path.dirname(path.resolve(file));
      const dir = path.join(base, `${out}-export`), entries = (await filetFiles(p, chartPng, shop, lacePng)).map(e => ({ ...e, name: `${slug}-order-download/${e.name}` }));
      for (let i = 0; i < FILET_LISTING.length; i++) entries.push({ name: `${filetListingName(i)}.jpg`, data: await (renderFiletListing(p, FILET_LISTING[i].id, 2000, shop) as unknown as Canvas).encode("jpeg", 90) });
      if (a.video) {
        const tmp = path.join(base, `${slug}-video-${randomUUID()}.mp4`);
        await pdfVideo(new Uint8Array(createFiletPdf(p, { paper: "letter", shop }).output("arraybuffer")), filetCleanPreview(p, 1600), tmp, false, shop);
        entries.push({ name: `${String(FILET_LISTING.length + 1).padStart(2, "0")}-video.mp4`, data: await readFile(tmp) });
        await rm(tmp, { force: true });
      }
      if (a.seo && shop === DEFAULT_BRAND.name) for (let attempt = 1; ; attempt++) {
        try { entries.push({ name: `${slug}-etsy-seo.txt`, data: new TextEncoder().encode(seoText(await filetSeo(p, a.keywords ?? [], shop))) }); break; }
        catch (e) { if (attempt >= 3) throw new Error(`Etsy SEO could not be written, so no zip was made: ${(e as Error).message}`); }
      }
      const saved = await Promise.all(entries.map(e => save(path.join(dir, e.name), e.data)));
      const zip = await save(path.join(base, `${out}-all-files.zip`), await zipBytes(entries.map(e => ({ ...e, name: `${out}-export/${e.name}` }))));
      return { p, folder: dir, files: saved, zip };
    }
    const lace = (p: FiletPattern) => thumb(png(p, "lace"));
    if (a.files) {
      const titles = await Promise.all(a.files.map(f => load(f).then(p => p.title, () => "unreadable"))), names = a.folder ? uniqueSlugs(titles.map(t => productSlug(t, "filet-crochet"))) : [];
      const done = await Promise.all(a.files.map((f, i) => exportOne(f, names[i]).then(r => r, (e: Error) => ({ error: `${f}: ${e.message}` }))));
      const good = done.filter((r): r is Awaited<ReturnType<typeof exportOne>> => !("error" in r));
      return ok({ exports: done.map(r => "error" in r ? r : { folder: r.folder, files: r.files, zip: r.zip, title: r.p.title }) }, await Promise.all(good.map(r => lace(r.p))));
    }
    if (!a.file) throw new Error("Pass file or files.");
    const r = await exportOne(a.file);
    return ok({ folder: r.folder, files: r.files, zip: r.zip, ...summary(r.p) }, [await lace(r.p)]);
  });

  // Workflow delivery (local runs): a dated Downloads folder, as the tapestry tools.
  const folderArg = z.string().optional().describe("Output folder (default ~/Downloads/<D Mon> filet patterns).");
  const folderFor = (f?: string) => datedFolder("filet", f), slugOf = (name: string) => productSlug(name, "filet-crochet");
  const heroJpgs = async (photo: string, shop?: string) => {
    const img = await loadImage(await readSource(home(photo))) as unknown as CanvasImageSource & { width: number; height: number }, name = brand({ shopName: shop }).name;
    const jpg = (square: boolean) => (renderFiletHero(img, 2000, square, name) as unknown as Canvas).encode("jpeg", 92);
    return { cover: await jpg(false), square: await jpg(true) };
  };

  tool("save_filet_preview", "Save the CLEAN PREVIEW PNG of a filet chart (the design alone: black blocks on white at the finished piece's proportions, no grid or numbers) to the Downloads folder (several at once with files). Use it to make the hero photo.", {
    file: z.string().optional(),
    files: z.array(z.string()).min(1).max(30).optional().describe("Several .filet.json files; same titles are numbered. Use instead of file; returns { previews }."),
    look: z.enum(["clean", "crocheted"]).default("clean").describe("crocheted = the crocheted-look PNG (<slug>-crocheted-look.png) instead of the clean preview."),
    folder: folderArg,
  }, async a => {
    if (Boolean(a.file) === Boolean(a.files)) throw new Error("Give file, or files for several patterns.");
    const patterns = await Promise.all((a.files ?? [a.file!]).map(load)), names = uniqueSlugs(patterns.map(p => slugOf(p.title)));
    const previews: { preview: string; title: string }[] = [], thumbs: Buffer[] = [];
    for (const [i, p] of patterns.entries()) {
      const crocheted = a.look === "crocheted", img = crocheted ? png(p, "lace") : await (filetCleanPreview(p) as unknown as Canvas).encode("png");
      previews.push({ preview: await put(folderFor(a.folder), `${names[i]}-${crocheted ? "crocheted-look" : "preview"}.png`, img), title: p.title }); thumbs.push(await thumb(img));
    }
    return ok(a.files ? { previews } : previews[0], thumbs);
  });

  tool("create_filet_hero", `Make the hero mockup from a photo (the user's photo made from the clean preview): ${TAPESTRY_HERO_NAME}.jpg (4:5 cover with the "${FILET_HERO_HEADING}" heading and INSTANT PDF badge) and ${TAPESTRY_HERO_SQUARE_NAME}.jpg (1:1, photo with the INSTANT PDF badge, no heading). Saved in <folder>/<slug>-hero/.`, {
    photo: z.string().describe("Photo path, URL or data URL."),
    name: z.string().max(120).optional().describe("Pattern name (or pass file)."),
    file: z.string().optional().describe(".filet.json: its title names the files."),
    shop: shopArg,
    folder: folderArg,
  }, async a => {
    const name = a.name ?? (a.file ? (await load(a.file)).title : path.parse(a.photo).name), dir = path.join(folderFor(a.folder), `${slugOf(name)}-hero`), h = await heroJpgs(a.photo, a.shop);
    return ok({ cover: await put(dir, `${TAPESTRY_HERO_NAME}.jpg`, h.cover), square: await put(dir, `${TAPESTRY_HERO_SQUARE_NAME}.jpg`, h.square) }, [await thumb(h.cover), await thumb(h.square)]);
  });

  tool("package_filet", "Combine each filet pattern's files into ONE zip per pattern: every file the user supplies (files, folders keep their name, zips are unpacked) plus the hero mockup (4:5 + 1:1, rendered from the hero photo). Only the *-order-download folder (buyer files) stays a folder. Writes <folder>/<slug>-filet-pattern.zip per pattern.", {
    patterns: z.array(z.object({
      name: z.string().min(1).max(120).describe("Pattern name: names the zip."),
      files: z.array(z.string()).min(1).describe("The user's files for this pattern: file, folder or zip paths."),
      hero: z.string().optional().describe("The hero photo (same one given to create_filet_hero)."),
    })).min(1).max(30),
    shop: shopArg,
    folder: folderArg,
  }, async a => {
    const results = [];
    for (const pt of a.patterns) {
      const entries = await gatherFiles(pt.name, pt.files);
      if (pt.hero) { const h = await heroJpgs(pt.hero, a.shop); entries.set(`${TAPESTRY_HERO_NAME}.jpg`, h.cover); entries.set(`${TAPESTRY_HERO_SQUARE_NAME}.jpg`, h.square); }
      const list = packageList(entries);
      results.push({ name: pt.name, zip: await put(folderFor(a.folder), `${slugOf(pt.name)}-filet-pattern.zip`, await zipBytes(list)), files: list.map(e => e.name) });
    }
    return ok({ zips: results });
  });
}
