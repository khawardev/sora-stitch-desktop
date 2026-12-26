// Tapestry crochet MCP tools: image → colour chart, edits, views and the customer package (pattern graph, graph on
// several pages, colour blocks, written instructions, numbered chart PNG, zip). Own file format
// (.tapestry.json, the app's Tapestry crochet page) and own output folder (<out>/tapestry/<title>/).
import { readFile, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { createCanvas, loadImage, type Canvas } from "@napi-rs/canvas";
import { applyTapestryOps, artworkColours, blankTapestry, convertToTapestry, getPreset, presetConv, presetConvert, presetGauge, TAPESTRY_PRESETS, drawTapestry, MAX_COLOURS, MAX_STITCHES, parseTapestry, tapestryFilename, tapestryStats, textGrid, writtenRows, YARNS, yarnPreset, LETTERS, FRAME_STYLES, type FrameStyle, type TapestryOp, type TapestryPattern } from "../lib/tapestry.ts";
import { tapestryFiles } from "../lib/tapestry-files.ts";
import { tapestryPdf } from "../lib/tapestry-pdf.ts";
import { renderTapestryHero, renderTapestryListing, tapestryCleanPreview, tapestryListingName, TAPESTRY_HERO_NAME, TAPESTRY_HERO_SQUARE_NAME, TAPESTRY_HERO_TALL_NAME, HERO_TALL, TAPESTRY_LISTING, TAPESTRY_MADE_BY_ME } from "../lib/tapestry-listing.ts";
import { brand, DEFAULT_BRAND } from "../lib/brand.ts";
import { productSlug } from "../lib/craft-pdf.ts";
import { chartPng, datedFolder, gatherFiles, home, packageList, put, zipBytes } from "./craft-common.ts";
import { seoText, type SeoResult } from "../lib/seo.ts";
import { DEFAULT_TAPESTRY_KEYWORDS } from "../lib/tapestry-seo.ts";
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
const FRAME_IDS = FRAME_STYLES.map(f => f.id) as [FrameStyle, ...FrameStyle[]];
const YARN_IDS = YARNS.map(y => y.id) as [string, ...string[]];
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const rect = z.object({ x: z.number().int().min(1), row: z.number().int().min(1), w: z.number().int().min(1), h: z.number().int().min(1) }).describe("x = column counted from the LEFT, row = BOTTOM row of the area (row 1 = bottom), w/h in stitches");
const colour = z.number().int().min(0).max(MAX_COLOURS - 1).describe("Colour index in the key (A = 0, B = 1, ... as in the text grid)");
const opSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set"), colour, points: z.array(z.tuple([z.number().int().min(1), z.number().int().min(1)])).max(5000).optional().describe("[column from left, row from bottom]"), rect: rect.optional() }),
  z.object({ op: z.literal("replace"), from: colour, to: colour, rect: rect.optional() }),
  z.object({ op: z.literal("mirror"), direction: z.enum(["left-to-right", "right-to-left", "bottom-to-top", "top-to-bottom"]) }),
  z.object({ op: z.literal("flip"), axis: z.enum(["horizontal", "vertical"]) }),
  z.object({ op: z.literal("border"), colour, width: z.number().int().min(1).max(20) }),
  z.object({ op: z.literal("unframe") }).describe("Remove the border preset (crops its rows/columns and restores the corner stitches)."),
  z.object({ op: z.literal("frame"), style: z.enum(FRAME_IDS), colour, width: z.number().int().min(1).max(20) }).describe(`Border preset (grows the chart; corners only cover background): ${FRAME_STYLES.map(f => `${f.id} = ${f.blurb}`).join("; ")}.`),
  z.object({ op: z.literal("cleanup") }),
  z.object({ op: z.literal("invert") }).describe("Swap light and dark: the lightest colour's stitches take the darkest colour and vice versa (black on white becomes white on black)."),
  z.object({ op: z.literal("yarn"), colour, name: z.string().max(40).optional(), hex: hex.optional(), yarn: z.string().max(80).optional().describe("Yarn line printed in the key, e.g. 'Hobbii Friends Cotton 8/4 - 124 Black'") }),
  z.object({ op: z.literal("addColour"), name: z.string().min(1).max(40), hex, yarn: z.string().max(80).optional() }),
]);
const meta = {
  title: z.string().max(120).optional(),
  yarn: z.enum(YARN_IDS).optional().describe(`Yarn/gauge preset: ${YARNS.map(y => `${y.id} = ${y.yarn}, ${y.stitchesPerInch} sc × ${y.rowsPerInch} rows per inch`).join("; ")}.`),
  stitchesPerInch: z.number().min(1).max(14).optional().describe("Custom gauge, overrides the preset."),
  rowsPerInch: z.number().min(1).max(14).optional(),
  worked: z.enum(["flat", "round"]).optional().describe("flat (default): RS rows right to left, WS rows left to right; round: every round right to left."),
  notes: z.string().max(600).optional().describe("Designer's note printed on the finishing page."),
  yarns: z.array(z.object({ name: z.string().max(40).optional(), hex: hex.optional(), yarn: z.string().max(80).optional() })).max(MAX_COLOURS).optional().describe("Per colour (in key order): rename, recolour or set the yarn line."),
};
type Meta = { title?: string; yarn?: string; stitchesPerInch?: number; rowsPerInch?: number; worked?: "flat" | "round"; notes?: string; yarns?: { name?: string; hex?: string; yarn?: string }[] };
function withMeta(p: TapestryPattern, m: Meta): TapestryPattern {
  const gauge = { ...(m.yarn ? yarnPreset(m.yarn) : p.gauge) };
  if (m.stitchesPerInch) gauge.stitchesPerInch = m.stitchesPerInch;
  if (m.rowsPerInch) gauge.rowsPerInch = m.rowsPerInch;
  const next = { ...p, gauge, title: m.title ?? p.title, worked: m.worked ?? p.worked, notes: m.notes ?? p.notes };
  const ops: TapestryOp[] = (m.yarns ?? []).flatMap((y, i) => i < p.palette.length ? [{ op: "yarn" as const, colour: i, ...y }] : []);
  return ops.length ? applyTapestryOps(next, ops) : next;
}

// Same /api/seo route as the Tapestry page: it builds the chart PDF and facts from the pattern itself.
async function tapestrySeo(p: TapestryPattern, keywords: string[], shop: string): Promise<SeoResult> {
  const form = new FormData();
  form.append("craft", "tapestry"); form.append("tapestry", JSON.stringify(p)); form.append("title", p.title);
  form.append("keywords", JSON.stringify([...DEFAULT_TAPESTRY_KEYWORDS, ...keywords])); form.append("shop", shop);
  const response = await fetch("/api/seo", { method: "POST", body: form }), result = await response.json() as SeoResult & { error?: string };
  if (!response.ok || !result.title) throw new Error(result.error || "SEO generation failed.");
  return result;
}

export function registerTapestryTools<R>({ tool, ok, thumb, readSource, pixelsFrom, save, out, pdfVideo }: Deps<R>) {
  const dirFor = (p: TapestryPattern) => path.join(out, "tapestry", tapestryFilename(p.title));
  async function load(file: string) {
    try { return parseTapestry(/^https?:\/\//i.test(file) ? await (await fetch(file)).json() : JSON.parse(await readFile(path.resolve(file), "utf8"))); }
    catch (error) { throw new Error(`${file}: ${error instanceof Error ? error.message : "not a tapestry file"}`); }
  }
  const preview = (p: TapestryPattern, cell = Math.max(4, Math.min(20, Math.floor(1800 / Math.max(p.width, p.height))))) => {
    const canvas = createCanvas(p.width * cell, p.height * cell); drawTapestry(canvas.getContext("2d") as unknown as CanvasRenderingContext2D, p, cell); return canvas.toBuffer("image/png");
  };
  const summary = (p: TapestryPattern) => {
    const s = tapestryStats(p);
    return {
      title: p.title, width: p.width, height: p.height, worked: p.worked, gauge: p.gauge, colourChanges: s.colourChanges,
      finishedInches: { width: +s.inches.width.toFixed(2), height: +s.inches.height.toFixed(2) },
      key: p.palette.map((y, i) => ({ letter: LETTERS[i], index: i, ...y, stitches: s.totals[i], yards: s.yarn[i].yards })),
      grid: p.width <= 100 && p.height <= 100 ? textGrid(p) : "Too large to print here: use view_tapestry_pattern with an area.",
    };
  };
  async function writePackage(p: TapestryPattern, dir: string, o: { paper: "a4" | "letter"; shop?: string }) {
    const entries = await tapestryFiles(p, chartPng, o), saved = await Promise.all(entries.map(e => save(path.join(dir, e.name), e.data)));
    return {
      patternGraph: saved[0], patternGraphPages: saved[1], colorBlocks: saved[2], writtenInstructions: saved[3], numberedChart: saved[4],
      zip: await save(path.join(dir, `${productSlug(p.title, "tapestry-crochet")}-tapestry-pattern.zip`), await zipBytes(entries)),
    };
  }
  async function write(p: TapestryPattern, file: string, pkg: false | { paper: "a4" | "letter"; shop?: string }) {
    const img = preview(p), files: Record<string, string> = { pattern: await save(file, JSON.stringify(p)), preview: await save(file.replace(/\.tapestry\.json$/, "-preview.png"), img) };
    if (pkg) Object.assign(files, await writePackage(p, path.dirname(file), pkg));
    return { files, img };
  }
  const pkgArgs = {
    paper: z.enum(["a4", "letter"]).default("a4"),
    shop: z.string().max(60).optional().describe("Shop name on the PDFs (default: the account's branding, else SoraStitch)."),
  };

  tool("create_tapestry_pattern", `Turn an image into a TAPESTRY CROCHET chart (single crochet, several colours carried; not cross stitch or filet). Each square is one sc in one of 2–${MAX_COLOURS} colours. Saves a .tapestry.json, a preview PNG and, by default, the customer package: Pattern graph PDF, Pattern graph on several pages PDF, Color blocks PDF, Written instructions PDF, numbered chart PNG and a zip of all five (deliver the zip). Size by widthStitches or widthInches (rows follow the picture and the gauge unless heightRows is set; at most ${MAX_STITCHES} per side). The grid prints one letter per colour (A = colour 0), rows numbered from the bottom (row 1 is worked first, right to left).`, {
    image: z.string().describe("Image path, http(s) URL or data URL. Bold shapes and flat colours convert best."),
    preset: z.enum(["wall-hanging", "tall-banner", "square"]).optional().describe(`Project format: ${TAPESTRY_PRESETS.map(p => `${p.id} = ${p.label} (${p.ratio.width}:${p.ratio.height} finished panel, ${p.width} stitches wide, artwork ${p.canvas.width}x${p.canvas.height} px)`).join("; ")}. Sets black/white Hobbii Friends Cotton 8/4 yarns, rows from the gauge, picture padded with white (never cropped or stretched), crop off, cleanup on, transparency on white. widthStitches, widthInches, colours and yarn/gauge still override.`),
    colours: z.number().int().min(2).max(MAX_COLOURS).optional().describe("Colour count. Default: counted from the artwork's own colours, as the app does on upload. Raise or lower it after looking at the image: use the fewest colours that keep the design looking the same."),
    widthStitches: z.number().int().min(5).max(MAX_STITCHES).optional().describe("Chart width in stitches (default 80)."),
    widthInches: z.number().min(1).max(80).optional(),
    heightRows: z.number().int().min(5).max(MAX_STITCHES).optional(),
    margins: z.boolean().default(false).describe("With a preset: fit the artwork inside a 10% margin (the app's Fit within margins). Use for black-and-white designs before adding a border."),
    cleanup: z.boolean().default(true).describe("Recolour single stray stitches surrounded by one other colour."),
    crop: z.boolean().default(true),
    background: hex.optional().describe("Colour behind transparent areas (default white)."),
    border: z.object({ colour, width: z.number().int().min(1).max(20), style: z.enum(FRAME_IDS).default("solid") }).optional().describe(`Border preset: ${FRAME_STYLES.map(f => f.id).join(", ")}.`),
    package: z.boolean().default(true).describe("Also write the customer package (PDFs, PNG, zip)."),
    ...pkgArgs,
    ...meta,
  }, async a => {
    const pixels = await pixelsFrom(await readSource(a.image));
    const pr = getPreset(a.preset), start = blankTapestry(1, 1, a.title || "Crochet tapestry pattern", pr ? presetGauge() : undefined);
    const base = withMeta(pr ? { ...start, preset: pr.id, worked: "flat" } : start, { ...a, yarns: undefined });
    const colours = a.colours ?? artworkColours(pixels);
    const w = a.widthStitches ?? (a.widthInches ? Math.round(a.widthInches * base.gauge.stitchesPerInch) : pr?.width ?? 80);
    // shortcut: with a preset, crop/cleanup/heightRows/background are fixed by the preset (zod defaults hide whether the agent set them); add explicit overrides if needed.
    let p = convertToTapestry(pixels, pr ? presetConvert(pr, { ...presetConv(pr), width: w, colours, margins: a.margins }, base.gauge) : { width: w, height: a.heightRows, colours, cleanup: a.cleanup, crop: a.crop, background: a.background }, base);
    if (a.border) p = applyTapestryOps(p, [{ op: "frame", ...a.border }]);
    p = withMeta(p, { yarns: a.yarns });
    const { files, img } = await write(p, path.join(dirFor(p), `${tapestryFilename(p.title)}.tapestry.json`), a.package && { paper: a.paper, shop: a.shop });
    return ok({ ...files, coloursUsed: colours, ...summary(p), next: "Check the preview. Fix stitches with edit_tapestry_pattern (or change colours/width and convert again), name the yarns (op yarn), then create_tapestry_pdf." }, [await thumb(img)]);
  });

  tool("edit_tapestry_pattern", "Edit a tapestry crochet chart (.tapestry.json): set stitches to a colour by points or rectangle, replace one colour with another, mirror a half, flip, add a border (op frame: solid, corner triangles, striped corners, stepped corners, double line, dotted), clean up stray stitches, rename/recolour a colour or set its yarn line, add a colour. Coordinates: column 1 = LEFT, row 1 = BOTTOM. Colours no stitch uses are dropped from the key. Saves a new version (earlier files are the undo history); package: true also rebuilds the customer package.", {
    file: z.string(),
    ops: z.array(opSchema).max(200).default([]),
    package: z.boolean().default(false),
    ...pkgArgs,
    ...meta,
  }, async a => {
    const p = withMeta(applyTapestryOps(await load(a.file), a.ops as TapestryOp[]), a);
    const dir = /^https?:\/\//i.test(a.file) ? dirFor(p) : path.dirname(path.resolve(a.file));
    const { files, img } = await write(p, path.join(dir, `${tapestryFilename(p.title)}-edit-${randomUUID().slice(0, 8)}.tapestry.json`), a.package && { paper: a.paper, shop: a.shop });
    return ok({ ...files, previousFile: a.file, ...summary(p) }, [await thumb(img)]);
  });

  tool("view_tapestry_pattern", "See a tapestry crochet chart (whole or an area), its colour key with stitch counts and yarn estimates, its text grid (one letter per colour, rows numbered from the bottom) and optionally the written row-by-row instructions.", {
    file: z.string(),
    area: rect.optional(),
    written: z.boolean().default(false),
  }, async a => {
    const p = await load(a.file), r = a.area ?? { x: 1, row: 1, w: p.width, h: p.height };
    if (r.x > p.width || r.row > p.height) throw new Error(`The area must start inside the ${p.width} × ${p.height} chart.`);
    const w = Math.min(r.w, p.width - r.x + 1), h = Math.min(r.h, p.height - r.row + 1), cells: number[] = [];
    for (let y = p.height - (r.row + h - 1); y < p.height - r.row + 1; y++) for (let x = r.x - 1; x < r.x - 1 + w; x++) cells.push(p.cells[y * p.width + x]);
    const part = a.area ? { ...p, width: w, height: h, cells } : p;
    return ok({ ...summary(p), grid: textGrid(p, { x: r.x, row: r.row, w, h }), ...(a.written ? { written: writtenRows(p) } : {}) }, [await thumb(preview(part, Math.max(6, Math.min(30, Math.floor(1200 / Math.max(w, h))))), 1200)]);
  });

  tool("create_tapestry_pdf", "Make the tapestry customer package from a .tapestry.json: Pattern graph, Pattern graph on several pages, Color blocks, Written instructions PDFs (infographic style), the numbered chart PNG and a zip of all five (deliver the zip). Every row is verified against the chart before writing.", {
    file: z.string(),
    ...pkgArgs,
  }, async a => {
    const p = await load(a.file), dir = /^https?:\/\//i.test(a.file) ? dirFor(p) : path.dirname(path.resolve(a.file));
    return ok({ ...(await writePackage(p, dir, { paper: a.paper, shop: a.shop })), pattern: a.file, ...summary(p) }, [await thumb(preview(p))]);
  });

  tool("export_tapestry_listing", `Everything to list a tapestry crochet pattern on Etsy, like export_listing for cross stitch: <slug>-export/ with <slug>-order-download/ (the 5 buyer files: 4 PDFs, numbered chart PNG; the only subfolder) and, in the main folder, ${TAPESTRY_LISTING.length} square listing photos (${TAPESTRY_LISTING.map(l => l.label.toLowerCase()).join(", ")}), plus <slug>-etsy-seo.txt (title, description, 13 tags; needs OPENAI_API_KEY) and <slug>-all-files.zip of the whole folder.`, {
    file: z.string().optional(),
    files: z.array(z.string()).min(1).max(30).optional().describe("Several .tapestry.json files exported at the same time (much faster than one call each: the SEO AI calls run in parallel). Use instead of file."),
    seo: z.boolean().default(true).describe("Write the Etsy SEO text file (retried; the export fails without it). SoraStitch only for now: other shops never get it."),
    video: z.boolean().default(true).describe("Write 06-video.mp4, the 1:1 listing video (clean preview, then the pattern graph scrolling; needs ffmpeg)."),
    keywords: z.array(z.string().max(60)).max(100).optional().describe("Extra keywords added to the tapestry keyword pool."),
    ...pkgArgs,
  }, async a => {
    if (a.files) {
      const done = await Promise.all(a.files.map(f => exportOne(f).then(r => r, (e: Error) => ({ error: `${f}: ${e.message}` }))));
      const good = done.filter((r): r is Awaited<ReturnType<typeof exportOne>> => !("error" in r));
      return ok({ exports: done.map(r => "error" in r ? r : { folder: r.folder, files: r.files, zip: r.zip, title: r.title, key: r.key }) }, await Promise.all(good.map(r => thumb(preview(r.p)))));
    }
    if (!a.file) throw new Error("Pass file or files.");
    const r = await exportOne(a.file);
    return ok({ folder: r.folder, files: r.files, zip: r.zip, ...summary(r.p) }, [await thumb(preview(r.p))]);
    async function exportOne(file: string) {
      const p = await load(file), slug = productSlug(p.title, "tapestry-crochet"), base = /^https?:\/\//i.test(file) ? dirFor(p) : path.dirname(path.resolve(file));
      // The 5 buyer deliverables in <slug>-order-download/; listing photos and SEO stay outside it (as on the Tapestry page).
      const dir = path.join(base, `${slug}-export`), entries = (await tapestryFiles(p, chartPng, { paper: a.paper, shop: a.shop })).map(e => ({ ...e, name: `${slug}-order-download/${e.name}` }));
      for (let i = 0; i < TAPESTRY_LISTING.length; i++) entries.push({ name: `${tapestryListingName(i)}.jpg`, data: await (renderTapestryListing(p, TAPESTRY_LISTING[i].id, 2000, a.shop) as unknown as Canvas).encode("jpeg", 90) });
      // The 1:1 video after the photos, as on the Tapestry page: the clean preview, then the pattern graph PDF scrolling.
      if (a.video) {
        const shopName = brand({ shopName: a.shop }).name, tmp = path.join(base, `${slug}-video-${randomUUID()}.mp4`);
        await pdfVideo(new Uint8Array(tapestryPdf("graph", p, { paper: a.paper, shop: shopName }).output("arraybuffer")), tapestryCleanPreview(p, 1600), tmp, false, shopName);
        entries.push({ name: `${String(TAPESTRY_LISTING.length + 1).padStart(2, "0")}-video.mp4`, data: await readFile(tmp) });
        await rm(tmp, { force: true });
      }
      // shortcut: read from the project's public/ folder (works for the local MCP run from the project); a deploy whose
      // function bundle leaves public/ out just skips it, upgrade to fetching it from the site if that matters.
      // The made-by-me clip is SoraStitch's own; other shops don't get it.
      const clip = brand({ shopName: a.shop }).name === DEFAULT_BRAND.name ? await readFile(path.join(process.cwd(), "public", TAPESTRY_MADE_BY_ME.path)).catch(() => null) : null;
      if (clip) entries.push({ name: TAPESTRY_MADE_BY_ME.name, data: clip });
      // Etsy SEO file is SoraStitch's only for now; other shops (Fable & Row) skip it. The SEO code stays.
      if (a.seo && brand({ shopName: a.shop }).name === DEFAULT_BRAND.name) for (let attempt = 1; ; attempt++) {
        try { entries.push({ name: `${slug}-etsy-seo.txt`, data: new TextEncoder().encode(seoText(await tapestrySeo(p, a.keywords ?? [], brand({ shopName: a.shop }).name))) }); break; }
        catch (e) { if (attempt >= 3) throw new Error(`Etsy SEO could not be written, so no zip was made: ${(e as Error).message}`); }
      }
      const saved = await Promise.all(entries.map(e => save(path.join(dir, e.name), e.data)));
      const zip = await save(path.join(base, `${slug}-all-files.zip`), await zipBytes(entries.map(e => ({ ...e, name: `${slug}-export/${e.name}` }))));
      return { p, folder: dir, files: saved, zip, ...summary(p) };
    }
  });

  // Workflow delivery (local runs): files go to a dated Downloads folder, like the cross stitch deliveries.
  const folderArg = z.string().optional().describe("Output folder (default ~/Downloads/<D Mon> tapestry patterns).");
  const folderFor = (f?: string) => datedFolder("tapestry", f);
  const heroJpgs = async (photo: string, shop?: string) => {
    const img = await loadImage(await readSource(home(photo))) as unknown as CanvasImageSource & { width: number; height: number }, blank = blankTapestry(1, 1);
    const jpg = (square: boolean, ratio?: number) => (renderTapestryHero(blank, img, 2000, square, brand({ shopName: shop }).name, undefined, ratio) as unknown as Canvas).encode("jpeg", 92);
    return { cover: await jpg(false), square: await jpg(true), tall: await jpg(false, HERO_TALL) };
  };
  const shopArg = z.string().max(60).optional().describe("Shop whose look the hero uses (default: the account's branding, else SoraStitch).");
  const slugOf = (name: string) => productSlug(name, "tapestry-crochet");

  tool("save_tapestry_preview", "Save the CLEAN PREVIEW PNG of a tapestry chart (the finished panel, no grid or numbers; the same file as the app's Clean preview PNG button) to the Downloads folder. Use it to make the hero photo.", {
    file: z.string(), folder: folderArg,
  }, async a => {
    const p = await load(a.file), png = await (tapestryCleanPreview(p) as unknown as Canvas).encode("png");
    return ok({ preview: await put(folderFor(a.folder), `${slugOf(p.title)}-preview.png`, png), title: p.title }, [await thumb(png)]);
  });

  tool("create_tapestry_hero", `Make the hero mockup from a photo (the user's photo made from the clean preview): ${TAPESTRY_HERO_NAME}.jpg (4:5 cover with heading and INSTANT PDF badge), ${TAPESTRY_HERO_SQUARE_NAME}.jpg (1:1, photo with the INSTANT PDF badge, no heading) and ${TAPESTRY_HERO_TALL_NAME}.jpg (the cover at 3:4), as the app's Hero buttons. Saved in <folder>/<slug>-hero/.`, {
    photo: z.string().describe("Photo path, URL or data URL."),
    name: z.string().max(120).describe("Pattern name (or pass file)").optional(),
    file: z.string().optional().describe(".tapestry.json: its title names the files."),
    shop: shopArg,
    folder: folderArg,
  }, async a => {
    const name = a.name ?? (a.file ? (await load(a.file)).title : path.parse(a.photo).name), dir = path.join(folderFor(a.folder), `${slugOf(name)}-hero`), h = await heroJpgs(a.photo, a.shop);
    return ok({ cover: await put(dir, `${TAPESTRY_HERO_NAME}.jpg`, h.cover), square: await put(dir, `${TAPESTRY_HERO_SQUARE_NAME}.jpg`, h.square), tall: await put(dir, `${TAPESTRY_HERO_TALL_NAME}.jpg`, h.tall) }, [await thumb(h.cover), await thumb(h.square), await thumb(h.tall)]);
  });

  tool("package_tapestry", "Combine each pattern's files into ONE zip per pattern (separately for every pattern): every file the user supplies (files, folders keep their name, zips are unpacked) plus the hero mockup (4:5 + 1:1 + 3:4, rendered from the hero photo). Everything sits in the zip's main folder; only the *-order-download folder (buyer files) is kept as a folder (a *-listing folder's files move to the main folder). Writes <folder>/<slug>-tapestry-pattern.zip per pattern.", {
    patterns: z.array(z.object({
      name: z.string().min(1).max(120).describe("Pattern name: names the zip."),
      files: z.array(z.string()).min(1).describe("The user's files for this pattern: file, folder or zip paths."),
      hero: z.string().optional().describe("The hero photo (same one given to create_tapestry_hero)."),
    })).min(1).max(30),
    shop: shopArg,
    folder: folderArg,
  }, async a => {
    const results = [];
    for (const pt of a.patterns) {
      const entries = await gatherFiles(pt.name, pt.files);
      const slug = slugOf(pt.name);
      if (pt.hero) {
        const h = await heroJpgs(pt.hero, a.shop);
        entries.set(`${TAPESTRY_HERO_NAME}.jpg`, h.cover); entries.set(`${TAPESTRY_HERO_SQUARE_NAME}.jpg`, h.square); entries.set(`${TAPESTRY_HERO_TALL_NAME}.jpg`, h.tall);
      }
      const list = packageList(entries);
      results.push({ name: pt.name, zip: await put(folderFor(a.folder), `${slug}-tapestry-pattern.zip`, await zipBytes(list)), files: list.map(e => e.name) });
    }
    return ok({ zips: results });
  });
}
