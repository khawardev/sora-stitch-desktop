// SoraStitch MCP server: the whole app flow as tools an agent can call — ideas, concepts, artwork, image → cross
// stitch conversion at any size or stitch count, editing, PDFs, mockups, AI listing photos, video, SEO, listing copy,
// bundles and a one-call listing export. It runs the app's own code (lib/ and the app/api route handlers) in Node.
// stdio: `npm run mcp`. HTTP: `npm run mcp -- --http` (POST /mcp, port STITCH_MCP_PORT or 3333).
import { ROOT, patchFetch, withCanvasGlobals } from "./node-env.ts";
import { readFile, writeFile, mkdir, stat, copyFile, chmod, readdir, rm } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { z } from "zod";
import { createCanvas, loadImage, type Canvas } from "@napi-rs/canvas";
import { del as deleteStored, listAll, put, TEMP } from "../lib/storage.ts";
import { currentActor, runAs } from "../lib/request-context.ts";
import { brand, setBrandSource, writesSeo } from "../lib/brand.ts";
import { createMcpHandler, McpServer, type ServerContext } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { convertPixels, cutBackdrop, DMC, flossCodes, isolatedCells, mergeRareColors, setStitchType, nearestThread, opaqueBounds, padPattern, patternStats, removeEdgeBackground, resizePattern, usesPhotoSampling, safeFilename, stitchesForInches, threadChanges, trimPattern, validatePattern } from "../lib/pattern.ts";
import { drawPattern, previewPng } from "../lib/render.ts";
import { BACKSTITCH_DEFAULTS, backstitchCount, strokeBackstitch, traceBackstitch } from "../lib/backstitch.ts";
import { MIRRORS, type MirrorDirection } from "../lib/selection.ts";
import { editPdf, inspectPdf } from "../lib/pdf-editor-mupdf.ts";
import { DEFAULT_PDF_OPTIONS, parsePdfOptions } from "../lib/pdf-editor-options.ts";
import { applyOps, removeHalo, type PatternOp } from "./pattern-ops.ts";
import { VISUAL_REFINEMENT_WORKFLOW } from "./refinement-workflow.ts";
import { analyzeArtwork, convertWithinBudget, MAX_STITCHES, photoImportSettings, refinedSettings, stitchCount } from "../lib/auto-refine.ts";
import { EDITOR_SETTINGS, FINISHED_SIZES, MAX_HEIGHT, MAX_WIDTH, displayDesignInches, fitCanvas, type DisplayKind, oversizeWarning, type ConversionSettings, type Pattern, type PixelBuffer } from "../lib/types.ts";
import { createPatternPdf, pdfFilename } from "../lib/pdf.ts";
import { formatReport, prepublishCheck } from "../lib/prepublish.ts";
import { CHART_PAGE_CHOICES, DEFAULT_PDF_SETTINGS, fabricDimensions, validatePdfSettings, type PdfSettings } from "../lib/pdf-settings.ts";
import { CROSS_STITCH_MADE_BY_ME, encodeWithinBudget, firstPhotoSlot, LISTING_KINDS, LISTING_PHOTO_ORDER, listingPhotoName, loadMockupTextures, MOCKUP_GROUPS, MOCKUP_SCENES, renderMockup, type ListingKind, type MockupSceneId } from "../lib/mockup.ts";
import { generate as aiPhoto } from "../lib/ai-mockup.ts";
import { bundleGrid, LISTING_DISPLAYS, type ListingDisplay } from "../lib/ai-mockup-prompt.ts";
import { renderPatternStitchCanvas, setStitchStyleSource, STITCH_STYLES, type StitchStyle } from "../lib/stitch-texture.ts";
import { AsyncLocalStorage } from "node:async_hooks";
import { designSize, embroideryCutout, embroideryDetails, embroideryImage, embroideryVideo, parseJef } from "../lib/embroidery-file.ts";
import { renderAutoCover, renderAutoSquares, squareCount } from "../lib/auto-cover.ts";
import { stitchVideo } from "../lib/stitch-video.ts";
import { drawVerticalVideoFrame, drawVideoFrame, SQUARE_PAGE_W, VERTICAL_SLOT, VERTICAL_VIDEO_MS } from "../lib/pattern-video.ts";
import { VIDEO_DURATION_MS, bundleHoldMs, videoPages } from "../lib/video-plan.ts";
import { DEFAULT_SEO_KEYWORDS, mergeKeywords, pdfTitle, seoFactsFor, seoText, type SeoResult } from "../lib/seo.ts";
import { unzipFiles, zipChunks, zipFiles, type ZipEntry } from "../lib/zip.ts";
import { createReadStream, createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { contactSheet } from "../lib/bundle.ts";
import { bundleFactsFor } from "../lib/bundle-seo.ts";
import { BUNDLE_DEFAULTS, BUNDLE_SIZES, bundleConversion, coverHeading, ETSY_MAX_FILES, ORDER_DEFAULTS, photoRatio, splitDeliverables, typedHeading, withDisplay, type BundleSettings } from "../lib/bundle-pattern.ts";
import { addBorder, CROSS_STYLES, hasBorder, lockBorder, removeBorder, textSpot, type CrossBorder, type CrossStyle } from "../lib/cross-border.ts";
import { pasteClip } from "../lib/selection.ts";
import { HERO_TALL, renderTapestryHero } from "../lib/tapestry-listing.ts";
import { MAX_SET, setDesignScene } from "../lib/bundle-designs.ts";
import { frame, itemNumber, layerBox, listingCsv, listingText, RATIOS, type Copy } from "../lib/bulk-editor.ts";
import { bundleImagePrompt, COVER_TEXT, coverBand, planBundleImages, WALL, type BundleImage } from "../lib/bundle-templates.ts";
import { DETAIL_LEVELS, NICHES, SEASONS, SURPRISE, type Concept, type Idea } from "../lib/idea-catalog.ts";
import { DESIGN_DIRECTIONS } from "../lib/design-inspiration.ts";
import { pastTitles, recentHistory } from "../lib/creative-history.ts";
import { boxSchema, cropFor, cropProblems, cropsSchema, designRadius, outputSize, overlaySchema, paddingSchema, PLATFORM_MAIN_RATIO, ratioSchema, renderTemplateMockup, resolveRatios, safeZoneWarnings, kindOf, TEMPLATE_KINDS, TEMPLATE_PLATFORMS, TEMPLATE_RATIOS, type Box, type MockupTemplate, type Overlay } from "../lib/template-mockup.ts";
import { createTemplate, deleteTemplate, detectAreas, getTemplate, listTemplates, pickTemplates, updateTemplate, updateTemplateCrops } from "../lib/template-store.ts";
import { AUTO_RATIOS } from "../lib/template-detect.ts";
import { geminiImage } from "../lib/gemini-image.ts";
import { openai } from "../lib/openai-server.ts";
import { fontTextMask, TEXT_FONTS } from "../lib/text-fonts.ts";
import { registerFiletTools } from "./filet-tools.ts";
import { registerTapestryTools } from "./tapestry-tools.ts";

// Hosted on Vercel only /tmp is writable; results are published to Cloudflare R2 (see publish).
const HOSTED = Boolean(process.env.VERCEL);
// PDFs, graphics and videos carry the token user's shop branding (Settings → Branding); none = SoraStitch.
// Local runs have no signed-in account: STITCH_SHOP_NAME / STITCH_SHOP_URL (set in .mcp.json) pick the shop instead.
const envBrand = process.env.STITCH_SHOP_NAME ? { name: process.env.STITCH_SHOP_NAME, url: process.env.STITCH_SHOP_URL } : undefined;
setBrandSource(() => currentActor()?.brand ?? envBrand);
const OUT = path.resolve(process.env.STITCH_MCP_OUTPUT || (HOSTED ? "/tmp/sorastitch-mcp" : path.join(ROOT, ".local-data/mcp")));
const isUrl = (s: string) => /^https?:\/\//i.test(s);
const FABRICS = [11, 14, 16, 18, 20, 22, 25, 28, 32] as const;
const fabricCountShape = z.number().min(6).max(40).describe("Fabric count in stitches per inch: standard Aida (11, 14, 16, 18...) or any linen/evenweave count, decimals allowed (e.g. 12.6).");

// ---------- files and inputs ----------
async function save(file: string, data: Uint8Array | string) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
  return file;
}
const blobBytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const dataUrl = (bytes: Uint8Array, mime: string) => `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
const designDir = (title: string) => path.join(OUT, safeFilename(title));

// An image given as a local path, an http(s) link (fetched through /api/image-url, which blocks private addresses)
// or a data URL.
async function readSource(source: string): Promise<Buffer> {
  if (source.startsWith("data:")) return Buffer.from(source.slice(source.indexOf(",") + 1), "base64");
  if (/^https?:\/\//i.test(source)) {
    const response = await fetch("/api/image-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: source, keepAlpha: true }) });
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "The image link could not be loaded.");
    return Buffer.from(await response.arrayBuffer());
  }
  return readFile(path.resolve(source));
}
// A PDF given as a local path, a public link (through /api/image-url in PDF mode) or a data URL.
async function readPdf(source: string): Promise<Buffer> {
  if (source.startsWith("data:") || !isUrl(source)) return readSource(source);
  const response = await fetch("/api/image-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: source, pdf: true }) });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "The PDF link could not be loaded.");
  return Buffer.from(await response.arrayBuffer());
}
// A zip given as a local path, an https link or a data URL (at most 300 MB).
async function readZip(source: string): Promise<Uint8Array> {
  if (source.startsWith("data:")) return Buffer.from(source.slice(source.indexOf(",") + 1), "base64");
  if (!/^https:\/\//i.test(source)) return readFile(path.resolve(source));
  const response = await fetch(source, { redirect: "follow" });
  if (!response.ok) throw new Error(`The zip link could not be loaded (${response.status}).`);
  if (Number(response.headers.get("content-length") || 0) > 300_000_000) throw new Error("The zip is larger than 300 MB.");
  return new Uint8Array(await response.arrayBuffer());
}
// Same as the browser's loadImage: upright, sRGB, at most 1600px on the longer side, with alpha.
async function pixelsFrom(bytes: Buffer): Promise<PixelBuffer> {
  const { data, info } = await sharp(bytes, { limitInputPixels: 60_000_000 }).rotate().toColorspace("srgb")
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    .catch(() => { throw new Error("This image could not be opened. Try a PNG, JPG, WebP or AVIF file."); });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) };
}
function sourceTransparency(pixels: PixelBuffer) {
  let transparentPixels = 0, partiallyTransparentPixels = 0, opaquePixels = 0;
  for (let i = 3; i < pixels.data.length; i += 4) {
    const alpha = pixels.data[i];
    if (alpha === 0) transparentPixels++;
    else if (alpha === 255) opaquePixels++;
    else partiallyTransparentPixels++;
  }
  return { transparentPixels, partiallyTransparentPixels, opaquePixels, hasTransparency: transparentPixels + partiallyTransparentPixels > 0 };
}
// A JPEG data URL on white, like the browser's jpegDataUrl: what the vision and image models are sent.
async function jpegUrl(bytes: Buffer | Uint8Array, maxSide: number, quality = 90) {
  const jpeg = await sharp(bytes).rotate().resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality }).toBuffer();
  return dataUrl(jpeg, "image/jpeg");
}
async function loadPattern(file: string): Promise<Pattern> {
  try { return validatePattern(isUrl(file) ? await (await fetch(file)).json() : JSON.parse(await readFile(path.resolve(file), "utf8"))); }
  catch (error) { throw new Error(`${file}: ${error instanceof Error ? error.message : "not a pattern file"}`); }
}
async function savePattern(p: Pattern, file?: string) {
  return save(file && !isUrl(file) ? path.resolve(file) : path.join(designDir(p.title), `${safeFilename(p.title)}.stitch.json`), JSON.stringify(p, null, 2));
}
const outDir = (patternFile: string) => isUrl(patternFile) ? path.join(OUT, "remote") : path.dirname(path.resolve(patternFile));
const revisionFile = (p: Pattern, file: string, action: string) => path.join(outDir(file), `${safeFilename(p.title)}-${action}-${randomUUID()}.stitch.json`);
// The editor's "Save preview image": the stitched design cropped to its stitches, transparent around it.
function previewBytes(p: Pattern) {
  const url = previewPng(p);
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}
// Retain the requested canvas for composition reviews; remove only extra editing margins.
function chartPreviewBytes(p: Pattern) {
  const chart = trimPattern(p);
  const canvas = renderPatternStitchCanvas(chart, chart.palette.map(t => t.rgb as [number, number, number]), Math.min(28, 1600 / Math.max(chart.width, chart.height)));
  strokeBackstitch(canvas.getContext("2d")!, chart.backstitch, canvas.width / chart.width, 0, 0);
  return Buffer.from(canvas.toDataURL("image/png").split(",")[1], "base64");
}

// The full-size preview beside a pattern file (or in the output folder for a URL), named after that file's version.
const savePreview = (p: Pattern, patternFile: string, bytes = previewBytes(p)) => save(path.join(outDir(patternFile), `${path.basename(patternFile).replace(/\.stitch\.json$|\.json$/, "")}-preview.png`), bytes);

// Calls an app route in-process; returns parsed JSON, or the raw Response for image routes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- route JSON, already validated by the route itself
async function api(route: string, body: unknown): Promise<Record<string, any>>;
async function api(route: string, body: unknown, raw: true): Promise<Response>;
async function api(route: string, body: unknown, raw = false) {
  const response = await fetch(`/api/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || `/api/${route} failed (${response.status}).`);
  return raw ? response : response.json();
}

// Idea and concept history, kept like the ideas page keeps it in the browser, so new batches never repeat old designs.
const HISTORY = path.join(OUT, "creative-history.json");
type History = { ideas: Idea[]; concepts: Idea[] };
const readHistory = async (): Promise<History> => JSON.parse(await readFile(HISTORY, "utf8").catch(() => '{"ideas":[],"concepts":[]}'));
const writeHistory = (h: History) => save(HISTORY, JSON.stringify(h, null, 2));

// ---------- shared option schemas ----------
// ---------- agent-made images ----------
// This server never calls an image model: the image routes answer its in-process calls with the exact prompt, size and
// reference images (mcp/node-env.ts), and the MCP client's agent generates the image with its own image tool.
type AgentImage = { prompt: string; size: string; transparent?: boolean; references: { name: string; dataUrl: string }[] };
const ARTWORK_NEXT = (args: string) => `create_pattern with image = your generated image (path, URL or data URL)${args}; add removeBackground: true if it has a white background instead of transparency.`;
const SAVE_PHOTO = "save_generated_image with image = your generated image and saveAs = this task's saveAs (stored as a 2000×2000 JPEG listing photo).";
// Saves the references (and the prompt) beside `saveAs`, and returns the task plus the references as image content.
async function imageTask(response: Response | Blob | AgentImage, saveAs: string, then: string) {
  const a = "prompt" in response ? response : (JSON.parse(await response.text()) as { agentImage?: AgentImage }).agentImage;
  if (!a) throw new Error("The image route returned no image task.");
  const base = saveAs.replace(/\.[^.]+$/, ""), bytes = a.references.map(r => Buffer.from(r.dataUrl.split(",")[1], "base64"));
  const references = await Promise.all(a.references.map((r, i) => save(`${base}-reference-${i + 1}-${r.name}`, bytes[i])));
  const task = {
    action: "GENERATE THIS IMAGE YOURSELF with your own image-generation capability (this server does not generate images).",
    how: `Use \`prompt\` exactly as written and in full: it is the complete art direction; never shorten, summarise or rewrite it. ${references.length ? `Give your image model the ${references.length} reference image(s) in this order (the prompt refers to them in that order); they are attached below and saved at \`references\`${HOSTED ? " (download URLs: fetch them to files first)" : ""}.` : "No reference images."} Output size ${a.size} (or the closest your model supports).${a.transparent ? " Transparent background if your model can; otherwise one flat pure-white (#FFFFFF) background with no shadow or texture, the design not touching the edges." : ""}`,
    check: "Before saving, compare your image with the references and the prompt: every design must match its reference exactly, the cross stitches must be clear, visible and look natural and real (individual X stitches on Aida), and any text must be spelled exactly in the font shown. If anything is off, generate again.",
    prompt: a.prompt, size: a.size, transparent: Boolean(a.transparent), references, promptFile: await save(`${base}-prompt.txt`, a.prompt), saveAs, then,
  };
  return { task, images: await Promise.all(bytes.map(b => thumb(b, 1536))) };
}
type ImageTask = Awaited<ReturnType<typeof imageTask>>["task"];

// How the images get made, by the user's preference: what they asked for now, else what they prefer, else ask once.
const delivery = z.enum(["agent", "prompts"]).default("prompts").describe("Follow the user's preference: what they asked for in this request wins (e.g. \"give me the prompts\" → prompts, \"generate them\" → agent), else the preference they already told you (reuse it, don't ask again), else ask once. \"agent\" = you generate the image(s) with your own image-generation tool; \"prompts\" (default) = the user gets ONE text file with every ready-to-copy prompt (plus a zip of reference images for photos), generates the images elsewhere and gives them back (import_designs).");
const PACK_RULES = {
  artwork: (n: number) => [
    `HOW TO USE: generate each of the ${n} prompt(s) below as its own separate image, one at a time, in order. Use every prompt exactly as written and in full.`,
    "Every image: TRANSPARENT background (real transparency, PNG; never white, a checkerboard pattern or a scene), the size given (square 1:1 unless stated), the whole design inside the canvas with a clear empty margin.",
    "These are artworks that become cross-stitch patterns: clean shapes, flat solid colours, clear outlines; no gradients, photo texture, blur, glow or tiny details, and no text unless the prompt asks for it.",
    "Name each file with its number and name as shown in \"Save as\" (e.g. 01-snowy-fox.png).",
    n > 1 ? `When all ${n} are done, put them all in ONE zip file and give it back to the agent, which turns them into cross-stitch patterns.` : "Give the finished image back to the agent, which turns it into a cross-stitch pattern.",
  ],
  photo: (n: number) => [
    `HOW TO USE: generate each of the ${n} listing photo(s) below as its own separate square image, in order. Use every prompt exactly as written and in full.`,
    "Attach the listed reference images (in the references zip) to each prompt, in the order listed: they show the exact designs and the exact layout to copy.",
    "Cross stitches must be clear, visible and look natural and real. Name each file with its \"Save as\" name.",
    "When done, give the photos (or one zip of them) back to the agent, which saves them as the listing photos.",
  ],
};
// "prompts" delivery: all tasks' prompts in ONE copy-paste text file, and their reference images in one zip.
async function promptPack(tasks: ImageTask[], file: string, kind: keyof typeof PACK_RULES, names: string[]) {
  const refs: ZipEntry[] = [], num = (i: number) => String(i + 1).padStart(2, "0");
  const blocks = await Promise.all(tasks.map(async (t, i) => {
    const attach = await Promise.all(t.references.map(async (r, j) => { const name = `${num(i)}-${j + 1}-${path.basename(r).replace(/^.*-reference-\d+-/, "")}`; refs.push({ name, data: await readFile(r) }); return name; }));
    return [`===== ${i + 1} of ${tasks.length}: ${names[i]} =====`, `Save as: ${path.basename(t.saveAs)}`, `Size: ${t.size}${t.transparent ? " · Background: TRANSPARENT" : ""}`,
      attach.length ? `Attach these reference images in this order: ${attach.join(", ")}` : "No reference images.", "PROMPT:", t.prompt].join("\n");
  }));
  const promptsFile = await save(file, [`SORASTITCH ${kind === "artwork" ? "DESIGN" : "LISTING PHOTO"} PROMPTS (${tasks.length})`, ...PACK_RULES[kind](tasks.length), "", ...blocks].join("\n\n"));
  const referencesZip = refs.length ? await save(file.replace(/\.txt$/, "-references.zip"), await blobBytes(zipFiles(refs))) : undefined;
  return {
    delivery: "prompts", promptsFile, ...(referencesZip ? { referencesZip } : {}), count: tasks.length, saveAs: tasks.map(t => t.saveAs),
    next: `Give the user ${referencesZip ? "both files" : "the prompts file"} to generate the images elsewhere. When they hand the images (or one zip) back, call import_designs, then ${kind === "artwork" ? "create_pattern for each design" : "save_generated_image for each photo with the matching saveAs"}.`,
  };
}

// The layout reference for one bundle photo: the planned frames on the wall with the real design previews inside
// (and, on the cover, the shop's band with its text), so the agent's image model copies the composition exactly.
async function bundleLayoutImage(plan: BundleImage, title: string, total: number, previews: Awaited<ReturnType<typeof loadImage>>[]) {
  const S = 1536, canvas = createCanvas(S, S), ctx = canvas.getContext("2d");
  ctx.fillStyle = WALL; ctx.fillRect(0, 0, S, S);
  if (plan.band) {
    const y = plan.band.y * S, h = plan.band.h * S, band = coverBand();
    ctx.fillStyle = band.hex; ctx.fillRect(0, y, S, h);
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `bold ${Math.round(h * COVER_TEXT.count.size)}px ${band.family}`; ctx.fillText(`${total} in 1`, S / 2, y + h * COVER_TEXT.count.at);
    ctx.font = `bold ${Math.round(h * COVER_TEXT.title.size)}px ${band.family}`; ctx.fillText(title.toUpperCase(), S / 2, y + h * COVER_TEXT.title.at, S * 0.9);
  }
  for (const s of plan.slots) {
    const x = s.x * S, y = s.y * S, w = s.w * S, h = s.h * S, b = Math.min(w, h) * 0.07;
    ctx.shadowColor = "rgba(40,30,20,0.25)"; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
    ctx.fillStyle = "#c69a63"; ctx.fillRect(x, y, w, h);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#fbfaf6"; ctx.fillRect(x + b, y + b, w - 2 * b, h - 2 * b);
    const art = previews[s.design - 1], room = Math.min(w, h) - 2 * b, scale = room * 0.8 / Math.max(art.width, art.height);
    ctx.drawImage(art, x + (w - art.width * scale) / 2, y + (h - art.height * scale) / 2, art.width * scale, art.height * scale);
  }
  return dataUrl(await sharp(canvas.toBuffer("image/png")).jpeg({ quality: 90 }).toBuffer(), "image/jpeg");
}

const ideaShape = {
  theme: z.string().default(SURPRISE).describe(`Season or occasion, exactly as listed by stitch_capabilities (e.g. "${SURPRISE}", "Year-round (no season)", "Christmas", "Halloween").`),
  niche: z.string().max(100).default("").describe("Optional subject, hobby or mood, e.g. Cats, Reading, Gardening."),
  style: z.string().default("mixed").describe("Design direction id from stitch_capabilities.styles (\"mixed\" = creative freedom)."),
  customStyle: z.object({ label: z.string(), guidance: z.string(), style: z.string(), rules: z.string() }).optional().describe("A custom style (e.g. analyze_inspiration's newStyle); overrides `style`."),
  detail: z.number().int().min(1).max(5).default(3).describe("1 Minimal … 5 Rich."),
  width: z.number().int().min(16).max(150).default(100).describe("Planned stitch width the artwork is designed for."),
  colors: z.number().int().min(2).max(30).default(14).describe("Planned maximum thread colours."),
  perImage: z.number().int().min(1).max(4).default(1).describe("Designs in a row in one artwork."),
};
type IdeaArgs = { theme: string; niche: string; style: string; customStyle?: { label: string; guidance: string; style: string; rules: string }; detail: number; width: number; colors: number; perImage: number };
const ideaSettings = (a: IdeaArgs, count = 1) => ({ theme: a.theme, niche: a.niche, count, width: a.width, colors: a.colors, detail: a.detail, perImage: a.perImage, ...(a.customStyle ? { inspiration: "custom-mcp", customStyle: a.customStyle } : { inspiration: a.style }) });

// paint_pattern / view_pattern inputs: 1-based chart coordinates and DMC codes (null = blank fabric).
const point = z.tuple([z.number().int().min(1), z.number().int().min(1)]).describe("[column, row], 1-based");
const area = z.object({ x: z.number().int().min(1), y: z.number().int().min(1), w: z.number().int().min(1), h: z.number().int().min(1) }).describe("x/y = top-left column/row (1-based), w/h = size in stitches");
const threadCode = z.string().nullable().describe("DMC code, or null for blank fabric (erase)");
const brush = z.number().int().min(1).max(25).optional().describe("Brush size in stitches (square), default 1.");
const pdfShape = z.object({
  paperSize: z.enum(["a4", "letter"]).optional(),
  chartCellSize: z.union([z.literal(3), z.literal(4), z.literal(5)]).optional().describe("Chart square size in mm."),
  chartPages: z.number().int().optional().describe(`Pages the chart is split over: 0 = automatic, or one of ${CHART_PAGE_CHOICES.join(", ")}.`),
  marginInches: z.number().min(0).max(6).optional().describe("Fabric margin per side for the cutting size."),
  stitchingOver: z.union([z.literal(1), z.literal(2)]).optional().describe("1 = over one Aida block, 2 = over two (evenweave/linen)."),
  shopName: z.string().max(80).optional().describe("Shop name on the PDF cover and footer. Default: the account's branding (Settings → Branding), else SoraStitch."),
  shopUrl: z.string().max(120).optional().describe("Shop link in the copyright footer, e.g. myshop.etsy.com. Default: the account's, else the named shop's own (Fable & Row = fableandrow.etsy.com), else sorastitch.etsy.com."),
  flossOrder: z.enum(["stitches", "code"]).optional(),
  units: z.enum(["in", "cm"]).optional().describe("The buyer's unit (editor's Units menu). \"cm\": the cover names the hoop / frame in cm and the size table shows cm next to inches. display / displayIn stay in inches: divide cm by 2.54, unrounded."),
  display: z.object({ kind: z.enum(["frame", "hoop", "qsnap"]), width: z.number().min(2).max(60), height: z.number().min(2).max(60) }).optional().describe("The buyer's hoop / frame / Q-Snap, width x height (hoop: height = width). The cover then says \"Fits a 14×10 frame…\", plus a shop tip in brackets when that size is hard to buy. Leave out for a plain finished size: the cover then has no fit line."),
}).optional().describe("PDF layout options; missing ones keep the pattern's own or the defaults.");
const templateRatios = z.array(ratioSchema).max(20).optional().describe("Output ratios: any \"W:H\" (e.g. \"1:1\", \"4:5\", \"9:16\", \"7:5\") or \"original\". Presets: 1:1 2000², 4:3 1600×1200, 4:5 1600×2000, 9:16 1080×1920, 2:3 1000×1500.");
const templateKind = z.enum(TEMPLATE_KINDS).describe("Template catalog: \"cross-stitch\" (charted patterns on Aida) or \"embroidery\" (embroidery designs placed as images on hoops, tees, hoodies, totes, caps…). Each kind has its own templates and random history.");
const templatePlatforms = z.array(z.enum(Object.keys(TEMPLATE_PLATFORMS) as [string, ...string[]])).optional().describe("etsy → 1:1, instagram → 4:3 + 4:5 + 1:1, tiktok → 9:16, pinterest → 9:16 + 2:3. Unioned with ratios; neither = 1:1.");
const pdfSettingsFor = (p: Pattern, override?: Partial<PdfSettings>) => validatePdfSettings({ ...DEFAULT_PDF_SETTINGS, ...p.pdfSettings, ...override });

// Shared by creation and refinement so every editor conversion control stays available in both.
const conversionShape = {
  removeBackground: z.boolean().optional().describe("Remove a flat background touching the edges. Creation auto-detects opaque artwork versus photos; refinement uses the supplied setting (otherwise false)."),
  crop: z.boolean().optional().describe("Crop to the visible subject before sizing (default false, like the editor: transparent margins count toward the size)."),
  fit: z.enum(["fit", "fill", "stretch"]).optional(), cropX: z.number().min(0).max(1).optional(), cropY: z.number().min(0).max(1).optional(),
  coverage: z.number().min(0.05).max(0.9).optional().describe("How much of a square must be covered to stitch it (default 0.08)."),
  safeAreas: z.array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), width: z.number().min(0).max(1), height: z.number().min(0).max(1), coverage: z.number().min(0.05).max(0.9) })).max(20).optional().describe("Areas (top-left x, y, width, height as 0-1 shares of the chart) that use their own coverage instead of `coverage`: e.g. keep a fine face at 0.08 while the rest uses 0.35 for clean outlines. Later areas win where they overlap."),
  outlineBoost: z.number().min(0).max(10).optional().describe("Keep thin outlines (0-10)."),
  sampling: z.enum(["auto", "photo", "artwork"]).optional(),
  colorDistance: z.enum(["oklab", "ciede2000", "bt709", "rgb"]).optional().describe("Default oklab, like the editor. All keep hue (a neon colour maps to a duller same-hue thread, not another hue)."),
  dithering: z.enum(["auto", "none", "classic", "floyd-steinberg", "atkinson", "jarvis", "stucki", "sierra"]).optional().describe("Photos only. Default classic (plain image-q Floyd-Steinberg), like the editor; floyd-steinberg is the tuned diffusion (ditherStrength applies)."),
  ditherStrength: z.number().min(0).max(1).optional(),
  richness: z.number().min(0).max(1).optional().describe("Colour grade before thread matching: richer saturation, more contrast, deeper shadows (stitched shop-photo look). Default 0 (exact artwork colours) like the editor; 0.4-0.75 for a richer look."),
  photoChroma: z.number().min(0.5).max(1.2).optional().describe("Photos: colour strength before thread matching. Default 0.95 (natural skin); 1 = exactly as photographed."),
  photoLift: z.number().min(0).max(0.5).optional().describe("Photos: midtone brightening before thread matching. Default 0 (exact photo lightness); raise for a brighter, airier chart."),
  blends: z.boolean().optional().describe("Blended shading: in-between shades made by mixing two chosen threads across neighbouring stitches, one thread per stitch, no extra skeins. Default false."),
  maxBlends: z.number().int().min(0).max(150).optional().describe("With blendStrands: at most this many blend (A+B) entries in the key, most useful first. Default 8, like the editor."),
  blendStrands: z.boolean().optional().describe("With blends: put both threads in the needle (one strand each, keyed as A+B), the editor's \"Blend 2 threads (smoothest)\" checkbox. Smoothest shading, more work to stitch. Uses colorDistance like every other mode (bt709 gives the original blend look). Default false (one thread per stitch)."),
  lockedColors: z.array(z.string()).optional().describe("DMC codes that must be used."),
  excludedColors: z.array(z.string()).optional().describe("DMC codes never to use."),
  inventory: z.array(z.string()).optional().describe("Only use these DMC codes."),
};

// ---------- core operations (also used by the one-call tools) ----------
type CreateArgs = Partial<ConversionSettings> & {
  image: string; title?: string; widthStitches?: number; heightStitches?: number; widthInches?: number; heightInches?: number;
  finishedSize?: keyof typeof FINISHED_SIZES; displayIn?: { kind: DisplayKind; width: number; height?: number }; targetStitches?: number; maxStitches?: number; fabricCount?: number; strands?: number; autoRefine?: boolean; pdfSettings?: Partial<PdfSettings>; output?: string;
};
async function createPattern(a: CreateArgs) {
  const { image, title: name, widthStitches, heightStitches, widthInches: inchesWide, heightInches: inchesTall, finishedSize, displayIn, targetStitches, maxStitches, fabricCount = 14, strands, autoRefine = true, pdfSettings, output, ...advanced } = a;
  const bytes = await readSource(image), pixels = await pixelsFrom(bytes);
  const title = (name || (image.startsWith("data:") || /^https?:/i.test(image) ? "Cross stitch pattern" : path.basename(image).replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "))).slice(0, 120);
  const over = pdfSettings?.stitchingOver ?? 1;
  // A finished-size preset is the editor's size button: the same inches as widthInches × heightInches.
  const [widthInches, heightInches] = finishedSize && inchesWide === undefined && inchesTall === undefined ? FINISHED_SIZES[finishedSize] : [inchesWide, inchesTall];
  // The editor's Hoop / Q-Snap / Frame buttons: the design that fits inside it (width × height), stitches rounded down.
  const shown = displayIn && widthStitches === undefined && inchesWide === undefined && inchesTall === undefined && !finishedSize ? displayDesignInches(displayIn.kind, displayIn.width, displayIn.height) : undefined;
  let width = widthStitches ?? (shown ? Math.floor(shown.width * fabricCount / over) : widthInches ? stitchesForInches(widthInches, fabricCount, over) : undefined);
  const height = heightStitches ?? (shown ? Math.floor(shown.height * fabricCount / over) : heightInches ? stitchesForInches(heightInches, fabricCount, over) : undefined);
  // Proportions of the part of the image that gets charted, to turn a height into a width and keep it under MAX_HEIGHT.
  // Artwork on a solid backdrop (no transparent corner, not a photo) gets the backdrop removed unless asked not to,
  // or it would be stitched; removeEdgeBackground also takes it out of the antialiased edge, so no light ring is left.
  const corners = [0, pixels.width - 1, (pixels.height - 1) * pixels.width, pixels.width * pixels.height - 1];
  const removeBackground = advanced.removeBackground ?? (corners.every(i => pixels.data[i * 4 + 3] > 128) && !usesPhotoSampling(pixels, advanced.sampling));
  const crop = advanced.crop ?? false, b = crop ? opaqueBounds(removeBackground ? removeEdgeBackground(pixels) : pixels) : { width: pixels.width, height: pixels.height };
  const aspect = b.width / Math.max(1, b.height);
  if (width === undefined && height !== undefined) width = Math.round(height * aspect);
  const analysis = analyzeArtwork(pixels);
  const convert = async (px: PixelBuffer, settings: ConversionSettings, t: string) => convertPixels(px, settings, t);
  let s: ConversionSettings = { ...EDITOR_SETTINGS, crop, ...advanced, removeBackground };
  // Same as uploading in the editor and then choosing a size, so both give the same chart: the upload conversion
  // (lettering sized to stay legible within the stitch budget, photos at photo settings, both at the fixed thread
  // count unless autoColors is asked for) sets the colour count, then the chosen size converts again with it.
  const fixed = { autoColors: a.autoColors ?? false };
  let upload: Pattern | undefined;
  if (autoRefine) {
    const first = analysis.text ? await convertWithinBudget(pixels, { ...refinedSettings(analysis, s), ...fixed }, title, convert) : { settings: { ...photoImportSettings(pixels, s), ...fixed }, pattern: undefined };
    upload = first.pattern ?? (a.colors === undefined ? await convert(pixels, first.settings, title) : undefined);
    s = upload ? { ...first.settings, colors: upload.palette.length } : first.settings;
  }
  if (width !== undefined) s.width = width;
  if (widthStitches !== undefined && heightStitches !== undefined || widthInches !== undefined && heightInches !== undefined || shown) s.height = height;
  if (a.colors !== undefined) { s.colors = a.colors; s.autoColors = a.autoColors ?? false; }
  else if (a.autoColors !== undefined) s.autoColors = a.autoColors;
  // Sizes beyond the largest canvas are scaled down proportionally, like the editor, instead of failing.
  Object.assign(s, fitCanvas(Math.max(12, Math.round(s.width)), s.height, aspect));
  const maxWidth = s.height ? MAX_WIDTH : Math.max(12, Math.min(MAX_WIDTH, Math.floor(MAX_HEIGHT * aspect)));
  let pattern: Pattern;
  if (targetStitches) {
    // Stitch count grows with the square of the width: rescale toward the target until within 2%.
    pattern = await convert(pixels, s, title);
    let best = { pattern, settings: s };
    for (let attempt = 0; attempt < 10; attempt++) {
      const n = stitchCount(pattern);
      if (Math.abs(n - targetStitches) <= targetStitches * 0.02) break;
      const ratio = Math.sqrt(targetStitches / Math.max(1, n));
      const next = { ...s, width: Math.max(12, Math.min(maxWidth, Math.round(s.width * ratio))), ...(s.height ? { height: Math.max(12, Math.min(MAX_HEIGHT, Math.round(s.height * ratio))) } : {}) };
      if (next.width === s.width && next.height === s.height) break;
      s = next;
      pattern = await convert(pixels, s, title);
      if (Math.abs(stitchCount(pattern) - targetStitches) < Math.abs(stitchCount(best.pattern) - targetStitches)) best = { pattern, settings: s };
    }
    ({ pattern, settings: s } = best);
  } else if (maxStitches) ({ pattern, settings: s } = await convertWithinBudget(pixels, s, title, convert, maxStitches));
  else pattern = upload && width === undefined && height === undefined && a.colors === undefined ? upload : await convert(pixels, s, title);
  // A displayIn hoop/frame is kept with the pattern so the PDF cover names it, like the editor's picked frame.
  const pickedDisplay = shown && displayIn ? { pdfSettings: { ...pdfSettings, display: { kind: displayIn.kind, width: displayIn.width, height: displayIn.kind === "hoop" ? displayIn.width : displayIn.height ?? displayIn.width } } } : {};
  const pdfAll = pickedDisplay.pdfSettings ?? pdfSettings;
  pattern = { ...pattern, fabricCount, strands: strands ?? 2, ...(pdfAll ? { pdfSettings: validatePdfSettings({ ...DEFAULT_PDF_SETTINGS, ...pdfAll }) } : {}) };
  const file = await savePattern(pattern, output);
  const preview = await save(path.join(outDir(file), `${safeFilename(title)}-preview.png`), previewBytes(pattern));
  const source = await save(path.join(outDir(file), `${safeFilename(title)}-source.png`), await sharp(bytes).rotate().png().toBuffer());
  return { pattern, file, preview, source, settings: s, text: analysis.text, sourceTransparency: sourceTransparency(pixels) };
}

function info(p: Pattern) {
  const stats = patternStats(p), over = p.pdfSettings?.stitchingOver ?? 1, isolated = isolatedCells(p).length;
  return {
    title: p.title, gridWidth: p.width, gridHeight: p.height, stitches: stats.total, blankCells: p.cells.length - stats.total, gridCells: p.cells.length, colours: stats.usedColors,
    // The same figures the editor shows: chart = the requested canvas (padding included), design = what is stitched.
    chartWidth: stats.chartWidth, chartHeight: stats.chartHeight, chartInches: { width: +stats.chartInchesWidth.toFixed(2), height: +stats.chartInchesHeight.toFixed(2) },
    designWidth: stats.width, designHeight: stats.height, fabricCount: p.fabricCount, strands: p.strands,
    finishedInches: { width: +stats.inchesWidth.toFixed(2), height: +stats.inchesHeight.toFixed(2) },
    sizeOnOtherFabrics: Object.fromEntries(FABRICS.slice(0, 5).map(count => { const d = fabricDimensions(stats.chartWidth, stats.chartHeight, count, over, 0); return [`${count}ct`, `${d.inchesWidth.toFixed(2)} x ${d.inchesHeight.toFixed(2)} in`]; })),
    threads: p.palette.map((t, i) => ({ code: t.code, name: t.name, hex: t.hex, stitches: stats.counts[i], ...(t.half ? { half: true } : {}), ...(t.blend ? { blend: t.blend } : {}) })).filter(t => t.stitches).sort((x, y) => y.stitches - x.stitches),
    flossToBuy: flossCodes(p),
    quality: { isolatedStitches: isolated, threadChanges: threadChanges(p), isolatedShare: +(isolated / Math.max(1, stats.total)).toFixed(3), threadChangesPerRow: +(threadChanges(p) / Math.max(1, stats.height)).toFixed(1) },
    pdfSettings: pdfSettingsFor(p),
    ...(oversizeWarning(stats.chartWidth, stats.chartHeight) ? { sizeWarning: oversizeWarning(stats.chartWidth, stats.chartHeight) } : {}),
  };
}

// Pre-publish check per design: pass/fail per rule plus a summary to paste into the listing description.
async function prepublish(patterns: Pattern[], pdfSettings?: Partial<PdfSettings>) {
  return Promise.all(patterns.map(async p => { const r = await prepublishCheck(trimPattern(p), pdfSettingsFor(p, pdfSettings)); return { title: p.title, pass: r.pass, patternKeeper: r.checks.some(c => c.name === "Pattern Keeper text extraction" && c.pass), report: formatReport(r), listingSummary: r.summary }; }));
}

async function pdfs(patterns: Pattern[], dir: string, { title, variants = ["colour", "bw"], pdfSettings }: { title?: string; variants?: ("colour" | "bw")[]; pdfSettings?: Partial<PdfSettings> }) {
  const name = title || patterns[0].title, settings = pdfSettingsFor(patterns[0], pdfSettings), files: string[] = [];
  for (const variant of variants) {
    const doc = createPatternPdf(patterns.map(trimPattern), { ...settings, chartMode: variant }, { title: name });
    files.push(await save(path.join(dir, pdfFilename({ title: name }, variant)), new Uint8Array(doc.output("arraybuffer"))));
  }
  return files;
}

// `kind`: the listing type; its photos are numbered by Etsy slot (see LISTING_PHOTO_ORDER), other scenes keep their
// picker position. `photoPath`: the customer's photo (path or bytes) for the custom covers.
async function mockups(p: Pattern, dir: string, scenes?: readonly MockupSceneId[], size = 2000, photoPath?: string | Buffer, kind: ListingKind = "single", firstSlot = firstPhotoSlot(kind)) {
  scenes ??= LISTING_PHOTO_ORDER[kind];
  const files: string[] = [], base = safeFilename(p.title);
  await loadMockupTextures(file => loadImage(path.join(ROOT, "public/textures", file)) as unknown as Promise<CanvasImageSource>);
  const photo = photoPath ? await loadImage(photoPath) as unknown as CanvasImageSource : undefined;
  for (const scene of scenes) {
    const canvas = renderMockup(trimPattern(p), scene, size, { photo, bundle: kind === "bundle" }) as unknown as Canvas;
    const blob = await encodeWithinBudget(async quality => new Blob([new Uint8Array(await canvas.encode("jpeg", Math.round(quality * 100)))]));
    const slot = (LISTING_PHOTO_ORDER[kind] as readonly string[]).indexOf(scene);
    files.push(await save(path.join(dir, slot >= 0 ? `${listingPhotoName(slot + firstSlot, scene)}.jpg` : `${base}-mockup-${MOCKUP_SCENES.findIndex(s => s.id === scene) + 2}-${scene}.jpg`), await blobBytes(blob)));
  }
  return files;
}

// One image per requested ratio from a saved template: each reads its stored crop (or a derived one, flagged), then
// the stitched preview goes into the overlay. Returns every output with the crop used, plus a zip.
const templateBackground = (t: MockupTemplate) => fetch(t.backgroundImage).then(r => { if (!r.ok) throw new Error(`The template background could not be loaded (${r.status}).`); return r.arrayBuffer(); }).then(b => loadImage(Buffer.from(b)));
// What goes into a template: a pattern's stitched preview, or an embroidery design image as it is.
type TemplateDesign = { title: string; art: Buffer };
const patternDesign = (p: Pattern): TemplateDesign => ({ title: p.title, art: previewBytes(p) });
// An embroidery design without transparency gets its plain light backdrop cut away (like the Embroidery page).
async function embroideryDesign(source: string, title: string): Promise<TemplateDesign> {
  const { data, info } = await sharp(await readSource(source)).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = new Uint8ClampedArray(data), opaque = !px.some((v, i) => i % 4 === 3 && v < 250);
  return { title, art: await sharp(Buffer.from(opaque ? cutBackdrop(px, info.width, info.height) : px), { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer() };
}
// Every requested ratio of one design in one template, saved in `dir`.
async function renderTemplateOutputs(p: TemplateDesign, t: MockupTemplate, wanted: { ratio: string; platform?: string }[], dir: string, size?: number) {
  const [background, art] = await Promise.all([templateBackground(t), loadImage(p.art)]);
  const base = safeFilename(p.title), radius = designRadius(art as never), outputs = [], learned: Record<string, Box> = {};
  for (const { ratio, platform } of wanted) {
    const { crop, derived } = cropFor(t, ratio), { width, height } = outputSize(t, ratio, size);
    const canvas = renderTemplateMockup(background as never, art as never, t, crop, width, height, radius) as unknown as Canvas;
    const url = await save(path.join(dir, `${base}-template-${t.id}-${ratio.replace(":", "x")}.jpg`), await canvas.encode("jpeg", 92));
    // A derived crop that keeps the whole subject is saved to the template, so the next render reads it as stored.
    const fits = derived && !cropProblems(t, ratio, crop).length;
    if (fits) learned[ratio] = crop;
    const warnings = [...safeZoneWarnings(t, ratio, crop), ...(derived && !fits ? [`No stored ${ratio} crop and the subject does not fit one: this derived crop cuts it. Use another ratio, or set the crop with update_template.`] : [])];
    outputs.push({ ratio, platform, width, height, url, crop, derived, ...(fits ? { savedToTemplate: true } : {}), ...(warnings.length ? { warnings } : {}) });
  }
  if (Object.keys(learned).length) { await updateTemplate(t.id, { crops: learned }); Object.assign(t.crops, learned); }
  return outputs;
}
async function templateMockups(p: TemplateDesign, dir: string, a: { templateId: string; ratios?: string[]; platforms?: string[]; size?: number }) {
  const t = await getTemplate(a.templateId), base = safeFilename(p.title), outputs = await renderTemplateOutputs(p, t, resolveRatios(a.ratios, a.platforms), dir, a.size);
  const zip = await save(path.join(dir, `${base}-template-${t.id}.zip`), await blobBytes(zipFiles(await Promise.all(outputs.map(async o => ({ name: path.basename(o.url), data: new Uint8Array(await readFile(o.url)) }))))));
  return { templateId: t.id, templateName: t.name, patternTitle: p.title, outputs, zip };
}

// The background with its areas drawn on (subject dashed, pattern area, each crop) and a labelled 10% grid, so an
// agent can read coordinates off it and adjust them.
async function areasImage(background: Awaited<ReturnType<typeof loadImage>>, areas: { overlay: Overlay; subjectBox: Box; crops: Record<string, Box> }) {
  const scale = 1200 / Math.max(background.width, background.height), w = Math.round(background.width * scale), h = Math.round(background.height * scale);
  const canvas = createCanvas(w, h), ctx = canvas.getContext("2d");
  ctx.drawImage(background, 0, 0, w, h);
  ctx.font = '13px "Manrope", sans-serif'; ctx.lineWidth = 1; ctx.strokeStyle = "#ffffff80"; ctx.fillStyle = "#ffffff";
  for (let i = 1; i < 10; i++) {
    ctx.beginPath(); ctx.moveTo(i * w / 10, 0); ctx.lineTo(i * w / 10, h); ctx.moveTo(0, i * h / 10); ctx.lineTo(w, i * h / 10); ctx.stroke();
    ctx.fillText(`${i / 10}`, i * w / 10 + 3, 14); ctx.fillText(`${i / 10}`, 3, i * h / 10 - 3);
  }
  const label = (text: string, x: number, y: number, colour: string) => { ctx.fillStyle = colour; ctx.fillRect(x, y, ctx.measureText(text).width + 8, 18); ctx.fillStyle = "#fff"; ctx.fillText(text, x + 4, y + 13); };
  const colours = ["#e5484d", "#3e63dd", "#e38a00", "#8e4ec6", "#12a594", "#d6409f"];
  Object.entries(areas.crops).forEach(([ratio, c], i) => {
    ctx.strokeStyle = colours[i % colours.length]; ctx.lineWidth = 3; ctx.setLineDash([]);
    ctx.strokeRect(c.x * w + 2, c.y * h + 2, c.width * w - 4, c.height * h - 4);
    label(`${ratio} crop`, c.x * w + 4, c.y * h + 4 + i * 20, colours[i % colours.length]);
  });
  const s = areas.subjectBox, o = areas.overlay;
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3; ctx.setLineDash([10, 6]); ctx.strokeRect(s.x * w, s.y * h, s.width * w, s.height * h);
  label("subject", s.x * w, s.y * h + s.height * h - 20, "#000000a0");
  ctx.setLineDash([]); ctx.strokeStyle = "#30a46c"; ctx.lineWidth = 4; ctx.fillStyle = "#30a46c33";
  ctx.save(); ctx.translate(o.x * w, o.y * h); ctx.rotate(o.rotation * Math.PI / 180); ctx.beginPath();
  if (o.shape === "circle") ctx.arc(0, 0, Math.min(o.width * w, o.height * h) / 2, 0, Math.PI * 2); else ctx.rect(-o.width * w / 2, -o.height * h / 2, o.width * w, o.height * h);
  ctx.fill(); ctx.stroke(); ctx.restore();
  label("pattern area", o.x * w - 40, o.y * h - 9, "#30a46c");
  return sharp(canvas.toBuffer("image/png")).jpeg({ quality: 85 }).toBuffer();
}

// The single-design AI listing photo (the one AI template) as an image task; bundles use create_bundle_images.
async function aiListingPhoto(p: Pattern, dir: string, { artwork, display = "auto", saveAs }: { artwork?: string; display?: ListingDisplay; saveAs?: string } = {}) {
  const design = trimPattern(p), file = path.join(dir, saveAs ?? `${safeFilename(design.title)}-mockup-1-ai-photo.jpg`);
  const art = artwork ? await jpegUrl(await readSource(artwork), 1536, 92) : undefined;
  return imageTask(await aiPhoto(design, art, undefined, display), file, SAVE_PHOTO);
}

// Vercel has no ffmpeg: use the static Linux build from the optional @ffmpeg-installer/linux-x64 dependency (traced
// into the function by next.config), copied to /tmp because the bundle is read-only and pnpm may skip its chmod.
async function ffmpegPath() {
  if (process.env.FFMPEG_PATH || !HOSTED) return process.env.FFMPEG_PATH || "ffmpeg";
  const bin = "/tmp/ffmpeg";
  if (await stat(bin).then(() => true, () => false)) return bin;
  const modules = path.join(ROOT, "node_modules"), pnpmDir = (await readdir(path.join(modules, ".pnpm")).catch(() => [])).find(d => d.startsWith("@ffmpeg-installer+linux-x64@"));
  const source = pnpmDir ? path.join(modules, ".pnpm", pnpmDir, "node_modules/@ffmpeg-installer/linux-x64/ffmpeg") : path.join(modules, "@ffmpeg-installer/linux-x64/ffmpeg");
  await copyFile(source, bin);
  await chmod(bin, 0o755);
  return bin;
}
// The listing video: the designs stitched thread by thread, the same frames as the browser export (lib/stitch-video).
async function stitchClip(designs: Pattern[], file: string, title: string, shop: string) {
  return recordVideo(stitchVideo(designs, { title, shop }), file);
}
async function recordVideo(v: ReturnType<typeof stitchVideo>, file: string) {
  const ctx = v.canvas.getContext("2d")!;
  return encodeVideo(file, v.width, v.height, Math.round(v.durationMs / 1000 * 30), i => { v.frame(i * 1000 / 30); return Buffer.from(ctx.getImageData(0, 0, v.width, v.height).data.buffer); });
}
const stitchClipFile = (p: Pattern, dir: string) => path.join(dir, `${safeFilename(p.title)}-stitch-video.mp4`);
// The PDF scroll videos. Only 9:16 is used now; the square one is kept as a backup for the stitch video. Both with the smooth page scroll: same frames as the browser export
// (lib/pattern-video), recorded with ffmpeg.
async function video(p: Pattern, dir: string, vertical = false) {
  const design = trimPattern(p);
  const bytes = new Uint8Array(createPatternPdf(design, { ...pdfSettingsFor(design), chartMode: "colour" }).output("arraybuffer"));
  const preview = renderPatternStitchCanvas(design, design.palette.map(t => t.rgb as [number, number, number]), Math.min(24, 1600 / Math.max(design.width, design.height)));
  return pdfVideo(bytes, preview, path.join(dir, `${safeFilename(design.title)}-${vertical ? "9x16" : "square"}-preview.mp4`), vertical);
}
// The finished piece (`preview`), then the PDF's pages scrolling past, as an MP4 at `file`.
async function pdfVideo(bytes: Uint8Array, preview: unknown, file: string, vertical = false, shop?: string, designs = 1) {
  const mupdf = await import("mupdf");
  const doc = mupdf.Document.openDocument(bytes, "application/pdf");
  const total = doc.countPages(), numbers = videoPages(total), pages: Awaited<ReturnType<typeof loadImage>>[] = [];
  for (const number of numbers) {
    const page = doc.loadPage(number - 1), [x0, y0, x1, y1] = page.getBounds(), scale = vertical ? Math.min(VERTICAL_SLOT.width / (x1 - x0), VERTICAL_SLOT.height / (y1 - y0)) : SQUARE_PAGE_W / (x1 - x0);
    pages.push(await loadImage(Buffer.from(page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false).asPNG())));
  }
  const logo = await loadImage(path.join(ROOT, "public/sorastitch-logo.png"));
  const canvas = (document.createElement("canvas") as unknown as Canvas);
  const W = 1080, H = vertical ? 1920 : 1080;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  return encodeVideo(file, W, H, Math.round((vertical ? VERTICAL_VIDEO_MS : VIDEO_DURATION_MS + bundleHoldMs(designs)) / 1000 * 30), i => {
    // Every frame moves (scroll, zoom), so each one is drawn.
    (vertical ? drawVerticalVideoFrame : drawVideoFrame)(ctx as unknown as CanvasRenderingContext2D, logo as unknown as HTMLImageElement, preview as HTMLCanvasElement, pages as unknown as HTMLImageElement[], numbers, total, i * 1000 / 30, shop, designs);
    return Buffer.from(ctx.getImageData(0, 0, W, H).data.buffer);
  });
}
// Pipes `frames` RGBA frames of W×H (from `frameAt`) into ffmpeg as a 30 fps H.264 MP4 at `file`.
async function encodeVideo(file: string, W: number, H: number, frames: number, frameAt: (i: number) => Buffer) {
  await mkdir(path.dirname(file), { recursive: true });
  const ffmpeg = spawn(/* turbopackIgnore: true */ await ffmpegPath(), ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-r", "30", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file]);
  let errors = "";
  ffmpeg.stderr.on("data", chunk => { errors += chunk; });
  const exit = new Promise<number>((resolve, reject) => { ffmpeg.on("error", () => reject(new Error("ffmpeg is needed for video. Install it (brew install ffmpeg) or set FFMPEG_PATH."))); ffmpeg.on("close", code => resolve(code ?? 1)); });
  try {
    for (let i = 0; i < frames; i++) if (!ffmpeg.stdin.write(frameAt(i))) await Promise.race([once(ffmpeg.stdin, "drain"), exit]);
  } finally { ffmpeg.stdin.end(); }
  if (await exit !== 0) throw new Error(`Video encoding failed: ${errors.slice(0, 300)}`);
  return file;
}

async function seo(patterns: Pattern[], dir: string, { title, keywords = [], patternKeeper, aiMockups }: { title?: string; keywords?: string[]; patternKeeper?: boolean; aiMockups?: boolean }) {
  const name = title || patterns[0].title;
  // Like the editor: the summary PDF (cover and floss pages) is what the SEO model reads.
  const pdf = createPatternPdf(patterns.map(trimPattern), { ...pdfSettingsFor(patterns[0]), chartMode: "colour" }, { title: name, summary: true }).output("arraybuffer");
  const form = new FormData();
  form.append("pdf", new File([pdf], `${safeFilename(name)}.pdf`, { type: "application/pdf" }));
  form.append("keywords", JSON.stringify(mergeKeywords(DEFAULT_SEO_KEYWORDS, keywords)));
  form.append("title", name);
  form.append("designs", String(patterns.length));
  // Single designs: the facts the code writes into the description (Pattern Keeper only when its check passed).
  if (patterns.length === 1) form.append("facts", JSON.stringify(seoFactsFor({ ...patterns[0], title: name }, { patternKeeper: patternKeeper ?? (await prepublish(patterns))[0].patternKeeper, aiMockups })));
  const response = await fetch("/api/seo", { method: "POST", body: form });
  const result = await response.json() as SeoResult & { error?: string };
  if (!response.ok || !result.title) throw new Error(result.error || "SEO generation failed.");
  const file = await save(path.join(dir, `${safeFilename(name)}-etsy-seo.txt`), seoText(result));
  return { ...result, file };
}

const NO_SEO = "Fable & Row lists without Etsy SEO text, so none was written.";
const shopOf = (p: Pattern | undefined, settings?: { shopName?: string }) => brand({ shopName: settings?.shopName || p?.pdfSettings?.shopName }).name;

type Extra = ServerContext;
function progress(extra: Extra) {
  let step = 0;
  return (message: string) => {
    console.error(message);
    const token = extra.mcpReq._meta?.progressToken;
    if (token !== undefined) void extra.mcpReq.notify({ method: "notifications/progress", params: { progressToken: token, progress: ++step, message } }).catch(() => {});
  };
}

// Listing image 01 when there is no cover photo: drawn from the patterns themselves, as both pattern pages do.
const autoCover = async (designs: Pattern[], title: string, shop: string) => ({ name: `${listingPhotoName(1, "cover")}.jpg`, data: await (renderAutoCover(designs, { title, shop }) as unknown as Canvas).encode("jpeg", 92) });
// The 1:1 images of the patterns that follow the cover and photos, numbered from `slot`.
const autoSquares = (designs: Pattern[], title: string, shop: string, slot: number) => Promise.all(renderAutoSquares(designs, { title, shop }).map(async (s, i) => ({ name: `${listingPhotoName(slot + i, s.name)}.jpg`, data: await (s.canvas as unknown as Canvas).encode("jpeg", 92) })));
// The single pattern page's cover photos in listing order: the first at 3:4 with the shop's heading, the others with the
// INSTANT PDF badge only, in their own shape (3:4 or 1:1).
async function patternCovers(p: Pattern, photos: (string | undefined)[], text: string | undefined, shop: string) {
  const heading = typedHeading(text?.trim() ? text : coverHeading(0, p.title, [p]));
  return Promise.all(photos.map(async (photo, i) => {
    if (!photo) return autoCover([p], p.title, shop);
    const img = await loadImage(await sharp(await readSource(photo)).rotate().png().toBuffer()) as unknown as CanvasImageSource & { width: number; height: number };
    return { name: `${listingPhotoName(i + 1, i ? "photo" : "cover")}.jpg`, data: await (renderTapestryHero(null, img, 2000, i > 0, shop, heading, HERO_TALL, photoRatio(img.width, img.height), i === 0) as unknown as Canvas).encode("jpeg", 92) };
  }));
}

async function exportListing(patternFiles: string[], a: { cover?: string; photos?: string[]; coverText?: string; listingType?: ListingKind | "auto"; templateId?: string; ratios?: string[]; platforms?: string[]; title?: string; aiPhoto?: boolean; delivery: "agent" | "prompts"; artwork?: string; display?: ListingDisplay; scenes?: MockupSceneId[]; video?: boolean; verticalVideo?: boolean; seo?: boolean; keywords?: string[]; pdfSettings?: Partial<PdfSettings> }, step: (m: string) => void) {
  const patterns = await Promise.all(patternFiles.map(loadPattern)), name = safeFilename(a.title || patterns[0].title);
  const dir = path.join(outDir(patternFiles[0]), `${name}-export`), listing = path.join(dir, `${name}-listing`), notes: string[] = [], files: string[] = [];
  const imageTasks: ImageTask[] = [], images: Buffer[] = [];
  const photo = (made: Awaited<ReturnType<typeof imageTask>>) => { imageTasks.push(made.task); images.push(...made.images); };
  step("PDFs");
  files.push(...await pdfs(patterns, dir, { title: a.title, pdfSettings: a.pdfSettings }));
  const checked = await prepublish(patterns, a.pdfSettings);
  for (const r of checked) notes.push(`Pre-publish check (${r.title}): ${r.pass ? "PASS" : "FAIL"}\n${r.report}`);
  // The stitched preview of every design (transparent PNG) sits at the top of the zip beside the PDFs.
  for (const [i, p] of patterns.entries()) files.push(await save(path.join(dir, `${patterns.length > 1 ? `${String(i + 1).padStart(2, "0")}-` : ""}${safeFilename(p.title)}-preview.png`), previewBytes(p)));
  const bundle = patterns.length > 1;
  // The listing type decides the photo set: single, bundle (several designs) or custom-from-photo (covers first).
  const kind: ListingKind = !a.listingType || a.listingType === "auto" ? (bundle ? "bundle" : "single") : a.listingType;
  const coverPhoto = kind === "custom" && a.artwork ? await readSource(a.artwork) : undefined;
  if (bundle) notes.push("Bundle listing photos: call create_bundle_images (cover, all designs, groups).");
  const ownCover = a.cover && kind === "single" ? a.cover : undefined;
  // Extra photos follow the cover, so every later image moves down by their number.
  const extra = ownCover ? a.photos?.length ?? 0 : 0;
  if (ownCover) for (const f of await patternCovers(trimPattern({ ...patterns[0], title: a.title ?? patterns[0].title }), [ownCover, ...a.photos ?? []], a.coverText, shopOf(patterns[0], a.pdfSettings))) files.push(await save(path.join(listing, f.name), f.data));
  else if (a.photos?.length && kind === "single") notes.push("The photos were left out: they follow your own cover, so pass cover too.");
  else if (a.cover) notes.push("The cover was left out: it is for single listings. For a bundle, use package_pattern_bundle.");
  // An AI hero (aiPhoto) takes image 01 itself, and custom listings lead with their own covers.
  if (!ownCover && kind !== "custom" && (bundle || a.aiPhoto !== true)) {
    const f = await autoCover(patterns, a.title ?? patterns[0].title, shopOf(patterns[0], a.pdfSettings));
    files.push(await save(path.join(listing, f.name), f.data));
  }
  // The 1:1 images come before the mockups. A bundle's mockups sit in a folder per design, so only a single's move down.
  const square = (a.aiPhoto === true && !bundle && kind !== "custom" ? 3 : 2) + extra, squares = kind === "custom" || bundle ? 0 : squareCount(1);
  if (kind !== "custom") for (const f of await autoSquares(patterns, a.title ?? patterns[0].title, shopOf(patterns[0], a.pdfSettings), square)) files.push(await save(path.join(listing, f.name), f.data));
  for (const [i, p] of patterns.entries()) {
    const folder = bundle ? path.join(listing, `design-${i + 1}-${safeFilename(p.title)}`) : listing;
    // The first two listing photos are AI photos the agent makes itself: 01 the in-use hero (a styled scene unless a
    // display is chosen; "ornament" for Christmas designs), 02 a close-up detail of the stitches, so our own images
    // start at 03.
    // Custom listings lead with their covers, so they get no AI hero; bundles get theirs from create_bundle_images.
    const ai = a.aiPhoto === true && !bundle && kind !== "custom";
    if (a.aiPhoto === true && kind === "custom" && i === 0) notes.push("Custom listings lead with the cover images, so no AI photo was made.");
    if (ai) {
      for (const [slot, display, label] of [[1, a.display === "auto" ? "scene" : a.display, "hero-ai-photo"], [2, "detail", "detail-ai-photo"]] as const) {
        if (slot === 1 && ownCover) continue;
        step(`AI listing photo ${slot} task`);
        try { photo(await aiListingPhoto(p, folder, { artwork: a.artwork, display, saveAs: `${listingPhotoName(slot + extra, label)}.jpg` })); } catch (e) { notes.push(`AI photo ${slot} skipped: ${(e as Error).message}`); }
      }
    }
    step(`Mockups: ${p.title}`);
    files.push(...await mockups(p, folder, a.scenes ?? LISTING_PHOTO_ORDER[kind], 2000, coverPhoto, kind, (ai ? 3 : firstPhotoSlot(kind)) + extra + squares));
    if (a.templateId) {
      step(`Template mockups: ${p.title}`);
      files.push(...(await templateMockups(patternDesign(p), folder, { templateId: a.templateId, ratios: a.ratios, platforms: a.platforms })).outputs.map(o => o.url));
    }
    if (a.video !== false) {
      step(`Video: ${p.title}`);
      try { files.push(await stitchClip([p], stitchClipFile(p, folder), p.title, shopOf(p, a.pdfSettings))); } catch (e) { notes.push(`video skipped: ${(e as Error).message}`); }
    }
    if (a.verticalVideo) {
      step(`9:16 video: ${p.title}`);
      try { files.push(await video(p, folder, true)); } catch (e) { notes.push(`9:16 video skipped: ${(e as Error).message}`); }
    }
  }
  // shortcut: read from the project's public/ folder (works for the local MCP run from the project); a deploy whose
  // function bundle leaves public/ out just skips it, upgrade to fetching it from the site if that matters.
  const clip = await readFile(path.join(process.cwd(), "public", CROSS_STITCH_MADE_BY_ME)).catch(() => null);
  if (clip) files.push(await save(path.join(listing, `${listingPhotoName(LISTING_PHOTO_ORDER[kind].length + firstPhotoSlot(kind) + 1 + extra + squares, "made-by-me")}.mp4`), clip));
  else notes.push("made-by-me video skipped: public/videos is not available here.");
  if (a.seo !== false && !writesSeo(shopOf(patterns[0], a.pdfSettings))) notes.push(NO_SEO);
  else if (a.seo !== false) {
    step("Etsy SEO");
    // The zip always carries the SEO: retried, and the export fails rather than zip without it.
    for (let attempt = 1; ; attempt++) {
      try { files.push((await seo(patterns, dir, { title: a.title, keywords: a.keywords, patternKeeper: checked[0]?.patternKeeper, aiMockups: Boolean(ownCover) || a.aiPhoto === true && !bundle && kind !== "custom" })).file); break; }
      catch (e) { if (attempt >= 3) throw new Error(`Etsy SEO could not be written, so no zip was made: ${(e as Error).message}`); }
    }
  }
  step("Zip");
  const entries = await Promise.all(files.map(async f => ({ name: path.relative(dir, f), data: new Uint8Array(await readFile(f)) })));
  const zip = await save(path.join(dir, `${name}-all-files.zip`), await blobBytes(zipFiles(entries)));
  // The agent makes the AI photo after this call, so it lands beside the zip rather than in it.
  if (imageTasks.length && a.delivery === "prompts") return { result: { folder: dir, zip, files, notes, aiPhoto: await promptPack(imageTasks, path.join(listing, `${name}-ai-photo-prompt.txt`), "photo", imageTasks.map(t => `${patterns[0].title}: ${path.basename(t.saveAs).startsWith("01") ? "01 hero (in-use scene)" : "02 close-up detail"}`)) }, images: [] };
  return { result: { folder: dir, zip, files, notes, ...(imageTasks.length ? { imageTasks, imageTasksNote: "Generate the AI photo yourself (see the task), then save it with save_generated_image. It is saved in the listing folder, not in the zip." } : {}) }, images };
}

// The short design name the app writes for PDFs, read from a small preview.
const aiName = async (p: Pattern) => (await api("pattern-name", { image: await jpegUrl(previewBytes(p), 512, 82) })).name as string;
const dmcThread = (code: string) => { const t = DMC.find(x => x.code === code); if (!t) throw new Error(`Unknown DMC code ${code}. Use find_threads.`); return { ...t }; };
// The border record set_border saves beside a pattern: what it added, so it can be changed, removed or protected later.
const borderArg = z.string().optional().describe("Path or URL of the `border` file set_border returned.");
async function loadBorder(file: string, p: Pattern): Promise<CrossBorder> {
  let b: CrossBorder;
  try { b = JSON.parse((isUrl(file) ? await (await fetch(file)).text() : await readFile(path.resolve(file), "utf8"))); } catch { throw new Error(`${file} is not a border file.`); }
  if (!b?.size || !b.thread || !Array.isArray(b.locked) || !Array.isArray(b.painted)) throw new Error(`${file} is not a border file.`);
  if (!hasBorder(p, b)) throw new Error("This chart no longer has that border (it was resized, reconverted or trimmed). Leave `border` out.");
  return b;
}

// Bundle designs as preview JPEGs, each with a name and a short description (patterns: size, colours and threads).
async function bundleDesigns(list: { pattern?: string; image?: string; name?: string }[], side: number, quality: number) {
  const previews: string[] = [], designs: { name: string; text: string }[] = [], patterns: Pattern[] = [];
  for (const [i, d] of list.entries()) {
    if (d.pattern) {
      const p = await loadPattern(d.pattern), s = info(p);
      previews.push(await jpegUrl(previewBytes(p), side, quality)); patterns.push({ ...p, title: d.name || p.title });
      designs.push({ name: d.name || p.title, text: `${s.designWidth} x ${s.designHeight} stitches, ${s.colours} colours: ${s.threads.slice(0, 8).map(t => `DMC ${t.code} ${t.name}`).join(", ")}` });
    } else if (d.image) { previews.push(await jpegUrl(await readSource(d.image), side, quality)); designs.push({ name: d.name || `Design ${i + 1}`, text: "" }); }
    else throw new Error(`Design ${i + 1} needs a pattern or an image.`);
  }
  return { previews, designs, patterns };
}

// ---------- tool results ----------
const ok = (data: unknown, images: Buffer[] = []) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }, ...images.map(b => ({ type: "image" as const, data: b.toString("base64"), mimeType: b[0] === 0x89 ? "image/png" : "image/jpeg" }))],
});
// Transparent artwork and pattern previews stay transparent (PNG); photos and mockups stay small JPEGs.
// 480px: every tool result carries it inline as base64; the full-size file is linked in the result.
const thumb = async (bytes: Buffer | Uint8Array, side = 480) => {
  const image = sharp(bytes).resize({ width: side, height: side, fit: "inside", withoutEnlargement: true });
  return (await sharp(bytes).metadata()).hasAlpha ? image.png().toBuffer() : image.jpeg({ quality: 80 }).toBuffer();
};
// Erasing a selection can leave an empty chart, which is still a valid editable project.
async function patternResult(p: Pattern, file: string, details: Record<string, unknown> = {}) {
  if (!p.cells.some(c => c >= 0)) return ok({ file, ...details, ...info(p), preview: null, note: "The chart is empty. Paint stitches before requesting a preview." });
  const bytes = previewBytes(p);
  return ok({ file, ...details, ...info(p), preview: await savePreview(p, file, bytes) }, [await thumb(bytes)]);
}
// Hosted: every output file path in a result becomes a public Cloudflare R2 URL the agent can download or pass back in.
async function publish(value: unknown, done = new Map<string, Promise<string>>()): Promise<unknown> {
  if (typeof value === "string") {
    if (!value.startsWith(OUT + path.sep) || !(await stat(value).then(s => s.isFile(), () => false))) return value;
    // Streamed from disk so a large zip is never held in memory.
    if (!done.has(value)) done.set(value, stat(value).then(s => put(`${TEMP}mcp/${path.relative(OUT, value)}`, createReadStream(value), { contentLength: s.size })).then(b => b.url));
    return done.get(value);
  }
  if (Array.isArray(value)) return Promise.all(value.map(v => publish(v, done)));
  if (value && typeof value === "object") return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await publish(v, done)])));
  return value;
}
// Hosted: /tmp (~500 MB) survives between calls on a warm instance, so it is scratch space only: every result is on
// R2 before a call returns, then the folder is emptied (or, while another call is running, files already on R2 and
// leftovers older than any call, maxDuration 300 s). Otherwise it fills up and every write fails with ENOSPC.
let running = 0;
async function sweep(published: Iterable<string>) {
  if (running === 0) {
    for (const e of await readdir(OUT).catch(() => [])) if (path.join(OUT, e) !== HISTORY) await rm(path.join(OUT, e), { recursive: true, force: true });
    return;
  }
  await Promise.all([...published].map(f => rm(f, { force: true })));
  const cutoff = Date.now() - 6 * 60_000;
  const files = await readdir(OUT, { recursive: true, withFileTypes: true }).catch(() => []);
  await Promise.all(files.filter(e => e.isFile()).map(async e => {
    const file = path.join(e.parentPath, e.name);
    if (file !== HISTORY && (await stat(file).then(s => s.mtimeMs < cutoff, () => false))) await rm(file, { force: true });
  }));
}
// Stitch look in every stitched image (previews, PDFs, mockups, video): per call, so concurrent hosted requests never
// mix styles. Default "solid" like the editor, or STITCH_STYLE in the environment.
const STITCH_STYLE_IDS = STITCH_STYLES.map(st => st.id) as [StitchStyle, ...StitchStyle[]];
const DEFAULT_STITCH_STYLE: StitchStyle = STITCH_STYLE_IDS.includes(process.env.STITCH_STYLE as StitchStyle) ? process.env.STITCH_STYLE as StitchStyle : "solid";
const stitchStyleStore = new AsyncLocalStorage<StitchStyle>();
setStitchStyleSource(() => stitchStyleStore.getStore());
const STYLED_TOOLS = new Set(["create_pattern", "pattern_info", "refine_pattern", "adjust_pattern_canvas", "preview_pattern", "edit_pattern", "view_pattern", "paint_pattern", "resize_pattern", "set_stitch_type", "add_backstitch", "set_border", "add_text", "create_bundle_patterns", "compare_to_source", "edit_pdf", "create_pdf", "create_mockups", "create_ai_photo", "create_template_mockups", "create_mockup_batch", "create_video", "create_vertical_video", "generate_listing_copy", "create_bundle_images", "generate_bundle_seo", "package_bundle", "package_pattern_bundle", "export_listing"]);
const stitchStyleArg = z.enum(STITCH_STYLE_IDS).optional().describe(`Stitch look in stitched images: "solid" (default: packed close-up stitches, no fabric showing), "gaps" (thin fabric slits and open corner holes) or "classic" (the original rendered stitch). The automatic cover, 1:1 images, cross stitch infographics and the stitch video are always solid, close-up.`);
const shopArg = z.string().trim().max(60).optional().describe("Shop whose name, link and look to use, like the app's shop menu: \"SoraStitch\" or \"Fable & Row\" (default: the account's branding, else SoraStitch).");
// A call's own `shop` is the active shop for everything that call makes.
const inShop = <T>(shop: unknown, fn: () => T) => typeof shop === "string" && shop.trim() ? runAs({ id: "local", plan: "pro", local: true, ...currentActor(), brand: brand({ shopName: shop }) }, fn) : fn();
function tool<S extends z.ZodRawShape>(server: McpServer, name: string, description: string, shape: S, run: (args: z.infer<z.ZodObject<S>>, extra: Extra) => Promise<ReturnType<typeof ok>>) {
  const styled = STYLED_TOOLS.has(name), inputShape = styled ? { ...shape, stitchStyle: stitchStyleArg } : shape;
  server.registerTool(name, { description, inputSchema: z.object(inputShape) }, (async (args: z.infer<z.ZodObject<S>> & { stitchStyle?: StitchStyle }, extra: Extra) => stitchStyleStore.run(args.stitchStyle ?? DEFAULT_STITCH_STYLE, async () => {
    const published = new Map<string, Promise<string>>();
    running++;
    try {
      const result = await inShop((args as { shop?: unknown }).shop, () => run(args, extra));
      if (HOSTED) result.content[0] = { type: "text", text: JSON.stringify(await publish(JSON.parse((result.content[0] as { text: string }).text), published), null, 2) };
      return result;
    }
    catch (error) { return { isError: true, content: [{ type: "text" as const, text: error instanceof Error ? error.message : String(error) }] }; }
    finally { running--; if (HOSTED) await sweep(published.keys()).catch(() => {}); }
  })) as never);
}

// Best-selling cross-stitch shops the agent studies for inspiration before planning new designs (never to copy).
const INSPIRATION_SHOPS = ["MoonPart", "WarmStitchPatterns", "XStitchGlow", "DiaStitchStudio", "RealmGarb", "StitchMyLove", "ThreadingOurJourney", "OpusLucens", "CanvoryUA", "StitchPlot", "Lagodargentoshop"].map(shop => `https://www.etsy.com/shop/${shop}`);
const INSPIRATION = `Inspiration: before planning new designs (generate_ideas, develop_concept, plan_bundle_set, generate_artwork from a fresh idea), if you can browse the web, visit these best-selling Etsy cross-stitch shops: ${INSPIRATION_SHOPS.join(", ")}. Look at their best sellers (most reviews and sales, "Bestseller" badges, newest popular listings) and note what sells: themes, subjects, styles, formats (single vs bundle, sizes), palettes, text treatments and how bundles are grouped. Then come up with several fresh directions and pass the strongest as the idea (and avoid list). Use them for inspiration only: every design must be original; never copy or closely imitate another shop's design, character, text or listing photo. If you cannot browse, continue without it.`;
const INSTRUCTIONS = `SoraStitch: create sellable cross-stitch patterns end to end. ${HOSTED ? "Every output file is returned as a public download URL; pass those URLs back as pattern or image inputs" : `Every file is written under ${OUT}`} (patterns as .stitch.json, which the web editor can open).
Visual refinement workflow (follow the user's requested review/approval boundary): ${JSON.stringify(VISUAL_REFINEMENT_WORKFLOW)}
Typical flow: stitch_capabilities (option lists) → generate_ideas → develop_concept → generate_artwork (returns an imageTask: you generate the artwork) → create_pattern (choose size by stitches, inches + fabric count, or an exact targetStitches like 120000) → pattern_info and diagnose_pattern (check quality and locate problem stitches) → compare_to_source and view_pattern (find problems) → paint_pattern / edit_pattern / resize_pattern (fix them, then view_pattern again) → preview_pattern (show the latest edits and wait for requested user review) → create_pattern_cover (the user's finished photo as the hero cover) → export_listing (PDFs, cover, AI photo, mockups, video, SEO, zip, only when authorized).
Refinement: diagnose_pattern locates isolated stitches and rare threads by 1-based column/row. Use refine_pattern with the original source image and previous settingsUsed to rerun Auto refine or change any converter control (autoRefine=false applies controls exactly). This regenerates cells and replaces manual edits; use paint_pattern, edit_pattern and resize_pattern to keep manual work. safeAreas preserves local outline coverage during reconversion, not painted cells. Use adjust_pattern_canvas to add blank working space or trim editing margins. These editing tools save new versions by default; use previousFile or another earlier file to undo. Inspect details with view_pattern, compare_to_source and diagnose_pattern after changes, then preview_pattern for the final user image. Isolated highlights and photo dithering can be intentional; never treat a low diagnostic count as proof of a perfect pattern.\nFine-tuning: view_pattern shows any area with ruler numbers and a text grid (one character per stitch); paint_pattern then paints, erases, draws lines and rectangles, flood-fills, recolours inside an area, copies/moves/flips areas and mirrors halves, all by 1-based column/row, and saves a new file each time (earlier files are your undo history).\nPreviews: when the user asks to see a cross-stitch pattern, call preview_pattern with framing=design and the latest .stitch.json path or URL after creating or editing it (including auto_create_listing). It returns the full stitched PNG as MCP image content: display that image in chat and provide the returned preview file or download URL. Other pattern tools include small thumbnails for inspection; preview_pattern supplies the full image for the user.\nApp pages → tools: Editor = view_artwork, pick_pattern_colors, create_pattern, refine_pattern, set_stitch_type, diagnose_pattern, adjust_pattern_canvas, pattern_info, preview_pattern, view_pattern, paint_pattern, edit_pattern, resize_pattern, create_pdf, create_mockups, create_video, create_vertical_video, generate_seo, export_listing (create_pattern's deliver also makes chosen PDFs/videos right away); Ideas = generate_ideas, develop_concept, generate_artwork, analyze_inspiration, check_freshness; Bundle designs = plan_bundle_set; Bundles = create_bundle_images, generate_bundle_seo, package_bundle (one zip: a folder per design with PDFs, Templates, hero, listing text); Templates = create_ai_photo with images, and mockup templates: upload_template (areas auto-detected when left out) → view_template (check them) → update_template (fix any setting, or redetect: true to auto-set everything again) → create_template_mockups (one design, one template, any ratios/sizes) or create_mockup_batch (many designs, a random template each, no repeats in the last 10, one zip with a folder per design); a ratio a template has no crop for is framed around the subject and saved to it automatically; Embroidery mockups page = create_embroidery_media (.jef → 1:1 image, transparent PNG, details image, stitch-out videos) and the same template tools with kind "embroidery" (blank hoops, tees, hoodies, totes, caps; designs are placed as images, never charted); detect_template_areas suggests areas without saving; update_template_crops / delete_template; Storage (Cloudflare R2) = list_stored_files, delete_stored_files; Bulk editor = bulk_edit_images, generate_listing_copy; PDF editor = edit_pdf.\nShortcuts: auto_create_listing runs idea → concept → artwork imageTask in one call and returns the create_pattern arguments to continue with. Any step works alone: create_pattern turns any image (path, URL or data URL) into a pattern; create_pdf, create_mockups, create_ai_photo, create_video and generate_seo each work on existing .stitch.json files.
Bundles: plan_bundle_set → generate_artwork per design → create_pattern per design → export_listing with all pattern files (one PDF with every design, a bundle AI photo) or create_bundle_images for styled bundle listing photos. To package a set like the app's Pattern bundle page (buyer zips Etsy accepts, listing photos in order, SEO), call create_bundle_patterns (artworks → patterns, shared and per-design settings), edit what needs it, then package_pattern_bundle.
Inspiration: analyze_inspiration reads a photo of designs you like and returns same-style piece formats and new design ideas (pass its format and the image to generate_artwork for a same-style piece).
Images: this server never calls an image model (no OpenAI or Gemini image APIs), except recreate_artwork: to turn a reference image into the same design as plain transparent artwork (no cross stitches), call recreate_artwork; it generates the PNG itself with OPENAI_API_KEY. Images are needed in exactly 4 places: (1) single design artwork, (2) bundle design artworks, (3) the single-design AI listing photo (the ONE AI main template; every other single-design mockup, the videos and PDFs are made by the server), (4) bundle listing photos (create_bundle_images: cover, all designs, groups). Pass \`delivery\` by the user's preference, keeping it simple for them: if this request says how (e.g. "give me the prompts" or "generate them for me"), do exactly that without asking; else use the preference they already gave you in this conversation or your memory of them; only if you have neither, ask once ("Should I generate the images with my own image tool, or give you the prompts to generate yourself?") and reuse the answer for the rest of the job. delivery "agent": the tool returns imageTask(s) with the server's exact prompt, size and reference images; generate each with YOUR OWN image tool, passing the full prompt unchanged (never shorten or rewrite it) and the references in order, run the task's \`check\`, regenerate if it fails, then follow its \`then\` (artwork → create_pattern; listing photos → save_generated_image). delivery "prompts": the tool returns ONE text file with every prompt and its rules (designs: transparent PNG, square 1:1, cross-stitch friendly, numbered files, all in one zip; photos: plus a zip of the reference images to attach); give the user the file(s), and when they hand the images or zip back call import_designs, then create_pattern for each design (or save_generated_image for each photo). Bundle of N designs (2-30, e.g. "30 stamp designs of US cities"): plan_bundle_set with count N and the user's idea → generate_artwork with its artworkDesigns as designs (one call) → (images back) create_pattern for each → create_bundle_images → package_bundle. Artwork must be transparent; cross stitches in every photo must be clear, visible and look natural and real; the bundle cover text is Manrope Bold as in the layout reference.${HOSTED ? " Hosted: to pass a local image or zip to this server, PUT its raw bytes (at most 4.4 MB; convert images to JPEG, split big zips or send an https link) to this same MCP URL with the same token (e.g. curl -X PUT --data-binary @file -H 'Authorization: Bearer <token>' <mcp url>); the reply is { url }, which you pass as the image or zip." : ""}
${INSPIRATION}
Filet crochet (a separate craft, one thread colour: blocks, open mesh, lacets and bars; files are .filet.json, the app's Filet crochet page): create_filet_pattern (image, or several images → one chart each, PNGs, customer package) → view_filet_pattern → edit_filet_pattern (rows numbered from the bottom) → create_filet_pdf (A4 + Letter PDFs, numbered chart PNG, zip: deliver the zip).
Tapestry crochet (single crochet in 2–12 carried colours; files are .tapestry.json, the app's Tapestry crochet page): create_tapestry_pattern → view_tapestry_pattern → edit_tapestry_pattern (name yarns with op yarn) → create_tapestry_pdf (Pattern graph, Graph on several pages, Color blocks, Written instructions PDFs + numbered chart PNG + zip: deliver the zip). Image-to-listing workflow (follow exactly, only with the user's own images/files, no browsing or verifying): 1) create_tapestry_pattern with preset wall-hanging (3:4, app defaults) and package false; look at the supplied image and re-run with a different colours value only if needed (fewest colours that keep the look). Check faces (eyes, mouth) and colours; fix with edit_tapestry_pattern or more colours. Black-and-white designs: margins true, then a border (edit op frame). 2) save_tapestry_preview → clean preview PNG in Downloads. 3) Stop and wait for the user's files. 4) create_tapestry_hero from the photo they supply. 5) package_tapestry: one zip per pattern with their files + the hero.
Text AI steps (ideas, concepts, inspiration, SEO, copy, template detection) need OPENAI_API_KEY in .env.local and take 20 s to 3 min; conversion, PDFs, mockups and video are local.`;

export function createMcpServer() {
  const server = new McpServer({ name: "sorastitch", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  tool(server, "stitch_capabilities", "Everything the server can do and every allowed option value: seasons, niches, design styles, detail levels, image models, mockup scenes, listing displays, bundle layouts, fabric counts, PDF options, conversion limits and defaults, saved mockup templates with their ratios and platforms. Call this first.", {}, async () => ok({
    outputFolder: OUT,
    visualRefinementWorkflow: VISUAL_REFINEMENT_WORKFLOW,
    seasons: SEASONS, niches: NICHES,
    styles: DESIGN_DIRECTIONS.map(d => ({ id: d.id, label: d.label })),
    detailLevels: DETAIL_LEVELS.map((d, i) => ({ level: i + 1, label: d.label, description: d.description })),
    inspirationShops: INSPIRATION_SHOPS,
    images: "No image APIs. Pass delivery by the user's preference (their request, else their known preference, else ask once): \"agent\" = imageTask(s) you generate with your own image tool; \"prompts\" = one copy-paste prompt file (plus reference zip) the user generates elsewhere and hands back via import_designs. Uses: single artwork, bundle artworks (generate_artwork designs), the single-design AI listing photo (create_ai_photo / export_listing), bundle photos (create_bundle_images).",
    mockupScenes: MOCKUP_SCENES, mockupGroups: MOCKUP_GROUPS, listingPhotoOrder: LISTING_PHOTO_ORDER, listingDisplays: LISTING_DISPLAYS,
    templates: (await listTemplates().catch(() => [])).map(t => ({ id: t.id, kind: kindOf(t), name: t.name, shape: t.overlay.shape, ratios: Object.keys(t.crops) })),
    templateRatios: { presets: Object.entries(TEMPLATE_RATIOS).map(([id, r]) => ({ id, ...r })), custom: "Any \"W:H\" between 1:5 and 5:1, rendered at `size` long edge (default 2000)." },
    templateKinds: TEMPLATE_KINDS, templatePlatforms: TEMPLATE_PLATFORMS, templatePlatformMainRatio: PLATFORM_MAIN_RATIO, templateAutoRatios: AUTO_RATIOS,
    bulkImageRatios: RATIOS.map(r => ({ id: r.id, label: r.label })),
    editing: { coordinates: "1-based [column, row] from the chart's top left", paintOps: ["paint", "line", "rect", "fill", "recolor", "smooth", "text", "copy", "resize", "mirror"], borderStyles: CROSS_STYLES, textFonts: TEXT_FONTS.map(({ id, label }) => ({ id, label })), refinementTools: ["set_stitch_type", "view_artwork", "pick_pattern_colors", "diagnose_pattern", "refine_pattern", "adjust_pattern_canvas", "edit_pattern", "paint_pattern", "add_text", "set_border", "add_backstitch", "resize_pattern", "find_threads", "view_pattern", "compare_to_source", "preview_pattern"], undo: "Use previousFile or an earlier file returned by a pattern tool. Edits save new versions unless saveAs explicitly overwrites.", mirrorDirections: MIRRORS.map(m => m.value), viewModes: ["blocks", "symbols", "stitches"], maxBrush: 25 },
    bundleImages: "create_bundle_images plans up to 6 photos: 1 cover (2-4 oak frames above and below a sage band with \"N in 1\" and the bundle name), 2 every design in a gallery wall, 3-6 groups in square frames (4×4, 3×3, 2×2, 3×2…).",
    patternBundle: { defaults: BUNDLE_DEFAULTS, orderDefaults: { ...ORDER_DEFAULTS, sampling: "auto" }, sizes: BUNDLE_SIZES.map(({ id, label }) => ({ id, label })), customSize: "custom-WxH in inches, e.g. custom-7x5" },
    stitchStyles: { options: STITCH_STYLES, default: DEFAULT_STITCH_STYLE, tools: [...STYLED_TOOLS], note: "Pass stitchStyle to any of these tools; it sets the look of stitches in its images." },
    fabricCounts: FABRICS,
    pdf: { defaults: DEFAULT_PDF_SETTINGS, chartPageChoices: [0, ...CHART_PAGE_CHOICES], variants: ["colour", "bw"] },
    conversion: {
      limits: { width: [12, MAX_WIDTH], height: [12, MAX_HEIGHT], colours: [1, 150], maxStitchesPossible: MAX_WIDTH * MAX_HEIGHT, oversize: "scaled down proportionally to fit" },
      sizeBy: ["widthStitches / heightStitches", "widthInches / heightInches with fabricCount", "finishedSize preset with fabricCount", "targetStitches (approximate total stitched squares)", "maxStitches (cap)"],
      finishedSizes: FINISHED_SIZES, editorDefaults: { colors: EDITOR_SETTINGS.colors, autoColors: false, colorDistance: EDITOR_SETTINGS.colorDistance, richness: EDITOR_SETTINGS.richness, dithering: EDITOR_SETTINGS.dithering, ditherStrength: EDITOR_SETTINGS.ditherStrength, fit: "fit" },
      dithering: ["auto", "none", "classic", "floyd-steinberg", "atkinson", "jarvis", "stucki", "sierra"], colorDistance: ["oklab", "ciede2000", "bt709", "rgb"], colorDistanceNote: "Every metric keeps hue: a colour brighter than any floss (neon lime) stitches as the nearest same-hue thread (a duller green), never an equally bright other hue (yellow).",
      sampling: ["auto", "photo", "artwork"], fit: ["fit", "fill", "stretch"], dmcThreads: DMC.length,
    },
  }));

  tool(server, "view_artwork", "See the actual source/reference image before conversion or compare a close-up during refinement. Returns a PNG as native MCP image content and optional pixel colour samples. Coordinates are 1-based pixels in the upright sRGB source normalized to at most 1600px (the same source used for conversion), not stitch coordinates.", {
    image: z.string().describe("Reference artwork path, URL or data URL; also accepts create_pattern's source."),
    area: area.optional().describe("Optional crop in normalized source pixels, not stitches. Omit for the whole reference."),
    points: z.array(point).max(100).default([]).describe("Optional colour-picker points in the whole normalized source, even when area is set."),
  }, async ({ image, area: crop, points }) => {
    const pixels = await pixelsFrom(await readSource(image));
    const r = crop ?? { x: 1, y: 1, w: pixels.width, h: pixels.height };
    if (r.x + r.w - 1 > pixels.width || r.y + r.h - 1 > pixels.height) throw new Error(`The source area must fit inside ${pixels.width} x ${pixels.height} pixels.`);
    const samples = points.map(([column, row]) => {
      if (column > pixels.width || row > pixels.height) throw new Error(`Source pixel (${column}, ${row}) is outside ${pixels.width} x ${pixels.height}.`);
      const i = ((row - 1) * pixels.width + column - 1) * 4;
      const rgb = Array.from(pixels.data.slice(i, i + 3)), alpha = pixels.data[i + 3];
      return { column, row, rgb, alpha, hex: "#" + rgb.map(v => v.toString(16).padStart(2, "0")).join(""), nearestThread: alpha ? nearestThread(rgb) : null };
    });
    const bytes = await sharp(Buffer.from(pixels.data), { raw: { width: pixels.width, height: pixels.height, channels: 4 } }).extract({ left: r.x - 1, top: r.y - 1, width: r.w, height: r.h }).resize({ width: 1600, height: 1600, fit: "inside", kernel: "nearest", withoutEnlargement: !crop }).png().toBuffer();
    const displayed = await sharp(bytes).metadata();
    return ok({ displayed: { width: displayed.width, height: displayed.height }, source: { width: pixels.width, height: pixels.height, transparency: sourceTransparency(pixels) }, area: r, coordinates: "1-based pixels in the whole normalized source; separate from chart coordinates", samples }, [bytes]);
  });

  tool(server, "pick_pattern_colors", "Colour picker for the actual editable pattern. Read DMC thread codes, names, RGB and hex at exact stitch coordinates; blank fabric returns thread=null. Use the sampled codes with paint_pattern or edit_pattern. Read-only.", {
    pattern: z.string(), points: z.array(point).min(1).max(200),
  }, async ({ pattern, points }) => {
    const p = await loadPattern(pattern);
    const samples = points.map(([column, row]) => {
      if (column > p.width || row > p.height) throw new Error(`Stitch (${column}, ${row}) is outside the ${p.width} x ${p.height} chart.`);
      const c = p.cells[(row - 1) * p.width + column - 1];
      return { column, row, thread: c < 0 ? null : p.palette[c] };
    });
    return ok({ samples });
  });

  tool(server, "find_threads", "Look up DMC threads by code, name or nearest to a hex colour. Use the codes for create_pattern's lockedColors/excludedColors/inventory or edit_pattern's replaceThreads.", {
    query: z.string().optional().describe("Code or part of a name, e.g. 310, 'red', 'sky blue'."),
    hex: z.string().regex(/^#?[0-9a-f]{6}$/i).optional().describe("Find the nearest threads to this colour."),
    limit: z.number().int().min(1).max(50).default(10),
  }, async ({ query, hex, limit }) => {
    if (hex) {
      const rgb = hex.replace("#", "").match(/../g)!.map(v => parseInt(v, 16)), best = nearestThread(rgb);
      const distance = (t: { rgb: number[] }) => t.rgb.reduce((s, v, i) => s + (v - rgb[i]) ** 2, 0);
      return ok({ nearest: best, close: [...DMC].sort((x, y) => distance(x) - distance(y)).slice(0, limit) });
    }
    const q = (query ?? "").toLowerCase();
    return ok(DMC.filter(t => t.code.toLowerCase() === q || t.name.toLowerCase().includes(q) || t.code.toLowerCase().startsWith(q)).slice(0, limit));
  });

  tool(server, "generate_ideas", "Generate fresh, sellable cross-stitch design ideas (title + one-sentence description). Remembers earlier ideas so batches never repeat. Study the inspiration shops first when you can browse (see instructions) and use what sells there to choose the theme, niche and style.", {
    count: z.number().int().min(1).max(12).default(6), ...ideaShape,
    remember: z.boolean().default(true).describe("Avoid and record past ideas."),
  }, async (a, extra) => {
    progress(extra)("Generating ideas");
    const history = a.remember ? await readHistory() : { ideas: [], concepts: [] };
    const { ideas } = await api("ideas", { ...ideaSettings(a, a.count), history: recentHistory(history.ideas), pastTitles: pastTitles(history.ideas) });
    if (a.remember) await writeHistory({ ...history, ideas: [...history.ideas, ...ideas.map((i: Idea) => ({ title: i.title, description: i.description }))] });
    return ok({ ideas });
  });

  tool(server, "develop_concept", "Turn one idea (from generate_ideas or your own words) into a full visual concept: title, composition, palette, layout and the image prompt for generate_artwork.", {
    idea: z.string().min(3).max(1500).describe("\"Title: description\" from generate_ideas, or any custom idea."),
    custom: z.boolean().default(false).describe("True when the idea is the user's own words rather than a generated idea."),
    ...ideaShape,
  }, async (a, extra) => {
    progress(extra)("Developing concept");
    const history = await readHistory();
    const concept = await api("concepts", { settings: ideaSettings(a), custom: a.custom, idea: a.idea, history: recentHistory(history.concepts) });
    await writeHistory({ ...history, concepts: [...history.concepts, { title: concept.title, description: concept.composition }] });
    return ok(concept);
  });

  tool(server, "generate_artwork", "Clean transparent design artwork ready to convert into cross stitches, for ONE design (prompt) or many at once (designs, e.g. a 30-design bundle). Pick delivery by the user's preference (see delivery). delivery \"agent\": returns one imageTask per design with the server's exact prompt; YOU generate each image (transparent, size given) with your own image tool, then pass it to create_pattern. delivery \"prompts\": returns ONE text file with every prompt and the rules (transparent, square 1:1, cross-stitch friendly, number the files, zip them all); the user generates them elsewhere and gives the zip back for import_designs. Pass a concept's prompt and layout, or any prompt. For same-style pieces, pass analyze_inspiration's format plus the inspiration image.", {
    delivery,
    prompt: z.string().min(10).max(6000).optional().describe("One design's prompt."), title: z.string().max(120).optional().describe("Design name (or the bundle name when designs are given)."), layout: z.string().optional().describe("Concept layout sentence."),
    designs: z.array(z.object({ prompt: z.string().min(10).max(6000), title: z.string().max(120).optional(), layout: z.string().optional() })).min(1).max(30).optional().describe("Several designs at once (e.g. every concept of plan_bundle_set): one prompt each."),
    ...ideaShape,
    inspiration: z.object({ format: z.record(z.string(), z.unknown()), image: z.string().describe("Inspiration image path, URL or data URL.") }).optional(),
  }, async (a, extra) => {
    const list = a.designs?.length ? a.designs : a.prompt ? [{ prompt: a.prompt, title: a.title, layout: a.layout }] : [];
    if (!list.length) throw new Error("Give a prompt or designs.");
    const step = progress(extra), reference = a.inspiration ? await jpegUrl(await readSource(a.inspiration.image), 1536) : undefined;
    const tasks: ImageTask[] = [], names: string[] = [], images: Buffer[] = [], group = list.length > 1 ? a.title || list[0].title || "designs" : "";
    const next = ARTWORK_NEXT(`, plannedWidth ${a.width} as widthStitches, plannedColors ${a.colors} as colors`);
    for (const [i, d] of list.entries()) {
      step(`Artwork prompt ${i + 1} of ${list.length}`);
      const response = await api("artwork", { prompt: d.prompt, layout: d.layout, title: d.title, settings: ideaSettings(a), ...(a.inspiration ? { format: a.inspiration.format, reference } : {}) }, true);
      const name = d.title || a.title || `Design ${i + 1}`, file = group ? path.join(designDir(group), "designs", `${String(i + 1).padStart(2, "0")}-${safeFilename(name)}.png`) : path.join(designDir(name), `${safeFilename(name)}-artwork.png`);
      const made = await imageTask(response, file, next);
      tasks.push(made.task); names.push(name); images.push(...made.images);
    }
    const planned = { plannedWidth: a.width, plannedColors: a.colors };
    if (a.delivery === "prompts") return ok({ ...await promptPack(tasks, path.join(designDir(group || names[0]), `${safeFilename(group || names[0])}-design-prompts.txt`), "artwork", names), ...planned });
    return ok(list.length === 1 ? { imageTask: tasks[0], ...planned } : { imageTasks: tasks, designs: names, ...planned }, images);
  });

  tool(server, "recreate_artwork", "Recreate a reference image (a cross-stitch photo, chart, mockup or any design) as the SAME design 1:1 in plain, flat transparent artwork: no cross stitches, fabric, hoop or frame. Unlike the other image steps, this server generates it itself with its OPENAI_API_KEY (gpt-image, 1-3 minutes). Returns a transparent PNG ready for create_pattern.", {
    image: z.string().describe("Reference design image path, URL or data URL."),
    title: z.string().max(120).default("recreated").describe("File name for the artwork."),
    notes: z.string().max(2000).optional().describe("Extra instructions (e.g. exact text spelling, colours to keep)."),
  }, async ({ image, title, notes }, extra) => {
    progress(extra)("Recreating artwork with OpenAI (1-3 minutes)");
    const source = await readSource(image), { width = 1, height = 1 } = await sharp(source).rotate().metadata();
    const size = width / height > 1.25 ? "1536x1024" : height / width > 1.25 ? "1024x1536" : "1024x1024";
    const reference = await sharp(source).rotate().resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true }).png().toBuffer();
    const prompt = `The reference is a photo, chart or mockup. Extract ONLY the artwork design(s) shown in it and redraw them as a clean flat digital illustration (vector style: smooth shapes, solid colour fills, clean outlines), exactly 1:1 with the reference: the same subject(s), shapes, proportions, poses, faces, every element and detail, the same colours, and any text spelled exactly as shown in the same lettering style. Keep several designs in the same arrangement as the reference. Do not add, remove or reinterpret anything.
REMOVE everything that is not the design itself: embroidery hoops, frames, screws, Aida fabric, cloth, table, props, plants, decorations around it, shadows, glow and lighting.
It must NOT look stitched or pixelated: no cross stitches, no X marks, no stitch grid, no square pixels or blocky edges, no thread, yarn or fabric texture. Turn stitched shapes into smooth illustrated shapes; small stitched X details become simple dots or shapes.
Fully transparent background: only the design itself is visible, centred, with no background colour, halo, vignette or glow around it.${notes ? `\nAlso: ${notes}` : ""}`;
    const form = new FormData();
    form.append("model", process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-sunburst");
    form.append("image[]", new Blob([new Uint8Array(reference)], { type: "image/png" }), "reference.png");
    form.append("prompt", prompt);
    form.append("background", "transparent");
    form.append("output_format", "png");
    form.append("size", size);
    form.append("quality", "high");
    form.append("n", "1");
    const data = (await openai("images/edits", form, 240000, extra.mcpReq.signal, geminiImage)).data?.[0]?.b64_json;
    if (!data) throw new Error("OpenAI returned no image. Please retry.");
    // The model leaves a faint glow (alpha 1-64) and never fully opaque pixels: snap alpha to 0/255 for a clean cutout.
    const raw = await sharp(Buffer.from(data, "base64")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 3; i < raw.data.length; i += 4) raw.data[i] = raw.data[i] < 128 ? 0 : 255;
    if (!raw.data.some((a, i) => i % 4 === 3 && a === 0)) throw new Error("The generated image has no transparent area. Try again.");
    const png = await sharp(raw.data, { raw: raw.info }).png().toBuffer();
    const file = await save(path.join(designDir(title), `${safeFilename(title)}-artwork.png`), png);
    return ok({ file, size, next: ARTWORK_NEXT("") }, [await thumb(png, 768)]);
  });

  tool(server, "analyze_inspiration","Study a photo of cross-stitch designs you like: returns its style (matched style id or a new custom style), the exact piece format, same-style new patterns and looser variations.", {
    image: z.string().describe("Image path, URL or data URL."),
    matching: z.number().int().min(0).max(16).default(3).describe("Same-style new pieces to plan."),
    variations: z.number().int().min(0).max(8).default(0),
    seasons: z.array(z.string()).default([]).describe("Retheme the new designs to these seasons."),
    bundle: z.boolean().default(false).describe("Plan the same-style pieces as one cohesive bundle."),
    ...ideaShape,
  }, async (a, extra) => {
    progress(extra)("Analysing inspiration (1-3 minutes)");
    return ok(await api("inspiration", { image: await jpegUrl(await readSource(a.image), 1536), matching: a.matching, variations: a.variations, seasons: a.seasons, bundle: a.bundle, customStyles: [], settings: ideaSettings(a) }));
  });

  tool(server, "create_pattern", "Convert any image into a cross-stitch pattern (.stitch.json + stitched preview). Size it by stitches, by inches on a fabric count, by an approximate total stitch count (targetStitches, e.g. 120000 or 9500) or cap it (maxStitches). Every converter option is available. Lettering and photos are auto-tuned unless autoRefine is false.", {
    image: z.string().describe("Image path, http(s) URL or data URL."),
    title: z.string().max(120).optional(),
    widthStitches: z.number().int().min(12).optional().describe(`Above ${MAX_WIDTH} (or a height above ${MAX_HEIGHT}) the canvas is scaled down proportionally to fit.`), heightStitches: z.number().int().min(12).optional().describe("With widthStitches: fixed canvas (see fit). Alone: width follows the image."),
    widthInches: z.number().positive().optional().describe("The stitched design's own size on fabricCount (and stitchingOver), e.g. \"a 5x7 inch design\". NOT for \"fits / for a 5x7 frame\", \"8-inch hoop\" or \"Q-Snap\": use displayIn, which leaves room for the frame edge or hoop ring."), heightInches: z.number().positive().optional().describe("The stitched design's own size on fabricCount (and stitchingOver), e.g. \"a 5x7 inch design\". NOT for \"fits / for a 5x7 frame\", \"8-inch hoop\" or \"Q-Snap\": use displayIn, which leaves room for the frame edge or hoop ring."),
    finishedSize: z.enum(Object.keys(FINISHED_SIZES) as [keyof typeof FINISHED_SIZES, ...(keyof typeof FINISHED_SIZES)[]]).optional().describe("Editor size preset in inches (5x7, 8x10, 10x14, 12x18) on fabricCount, applied as width x height: the stitched design's own size, not a frame (\"5x7 frame\" -> displayIn). Ignored when widthInches/heightInches are given."),
    displayIn: z.object({ kind: z.enum(["frame", "hoop", "qsnap"]), width: z.number().min(2), height: z.number().min(2).optional() }).optional().describe("Editor's Hoop / Q-Snap / Frame buttons: size the design to fit inside it on fabricCount, always width x height (frame 5x7 = 5 wide, 7 tall -> 4.5 x 6.5 in design; hoop 8 -> 7 x 7 in; Q-Snap 8x8 -> 7 x 7 in). Ignored when stitches, inches or finishedSize are given. Only displayIn puts a \"Fits a … frame\" line (and a shop tip for hard-to-buy sizes) on the PDF cover; a plain inches / finishedSize order gets no fit line."),
    targetStitches: z.number().int().min(50).max(MAX_WIDTH * MAX_HEIGHT).optional().describe("Aim for about this many stitched squares (±2%)."),
    maxStitches: z.number().int().min(50).optional().describe("Shrink until at most this many stitches."),
    colors: z.number().int().min(1).max(150).optional().describe("Thread colours. Default 32, like the editor."),
    autoColors: z.boolean().optional().describe("Let the converter choose the colour count (up to 100 for photos, 50 for artwork) instead of the fixed count. Default false, like the editor."),
    fabricCount: fabricCountShape.optional().describe("Default 14."),
    strands: z.number().int().min(1).max(6).optional().describe("Default 2."),
    autoRefine: z.boolean().optional().describe("Auto-tune for lettering/photos like the editor (default true)."),
    ...conversionShape,
    pdfSettings: pdfShape,
    output: z.string().optional().describe("Where to write the .stitch.json (default: output folder/<title>/)."),
    deliver: z.array(z.enum(["colourPdf", "bwPdf", "stitchVideo", "verticalVideo"])).max(4).optional().describe("Also make these right after converting, beside the pattern: colour PDF, black & white PDF, 1080×1080 stitch video (the design stitched colour by colour), 9:16 1080×1920 scrolling video (Reels/TikTok). Example: [\"colourPdf\", \"bwPdf\", \"verticalVideo\"]."),
  }, async ({ deliver = [], ...a }, extra) => {
    const step = progress(extra);
    step("Converting");
    const { pattern, file, preview, source, settings, text, sourceTransparency } = await createPattern(a as CreateArgs);
    const n = stitchCount(pattern), missed = a.targetStitches && Math.abs(n - a.targetStitches) > a.targetStitches * 0.05;
    // Transparent space and the canvas limit cap how many stitches an image can give.
    const note = missed ? `Closest reachable: ${n} stitches for a ${a.targetStitches} target (limit: ${MAX_WIDTH} wide, ${MAX_HEIGHT} tall; empty areas stay unstitched). Use a fuller image or fit: "fill" with widthStitches/heightStitches for more.` : undefined;
    const delivered: Record<string, string> = {}, dir = path.dirname(file), failed: string[] = [];
    const variants = (["colour", "bw"] as const).filter(v => deliver.includes(v === "colour" ? "colourPdf" : "bwPdf"));
    if (variants.length) { step("PDFs"); (await pdfs([pattern], dir, { variants, pdfSettings: a.pdfSettings })).forEach((pdf, i) => { delivered[`${variants[i]}Pdf`] = pdf; }); }
    for (const [kind, vertical] of [["stitchVideo", false], ["verticalVideo", true]] as const) {
      if (!deliver.includes(kind)) continue;
      step(vertical ? "Rendering 9:16 video" : "Rendering stitch video");
      try { delivered[kind] = vertical ? await video(pattern, dir, true) : await stitchClip([pattern], stitchClipFile(pattern, dir), pattern.title, shopOf(pattern, a.pdfSettings)); } catch (e) { failed.push(`${kind}: ${(e as Error).message}`); }
    }
    return ok({ file, preview, source, sourceTransparency, lettering: text, note, settingsUsed: settings, ...(deliver.length ? { delivered, ...(failed.length ? { deliveryFailed: failed } : {}) } : {}), ...info(pattern) }, [await thumb(await readFile(preview))]);
  });

  tool(server, "pattern_info", "Stats and quality check for a pattern: stitch count, colours, finished size per fabric count, thread list with counts, isolated stitches, plus a preview image.", {
    pattern: z.string().describe(".stitch.json path"),
  }, async ({ pattern }) => { const p = await loadPattern(pattern); return patternResult(p, pattern); });

  tool(server, "refine_pattern", "Reconvert an existing project from its original artwork using every editor refinement control, or rerun the editor's Auto refine. Saves a new version and keeps title, fabric, strands, notes and PDF settings. Replaces manual stitch edits; use paint_pattern/edit_pattern/resize_pattern to retain them. Return to the input file to undo.", {
    pattern: z.string().describe("Existing .stitch.json path or URL."),
    image: z.string().describe("Original artwork path, URL or data URL; use create_pattern's source."),
    autoRefine: z.boolean().default(true).describe("true = editor Auto refine (text-aware size and colours). false = apply settings exactly, like changing editor controls."),
    preserveSize: z.boolean().default(true).describe("In automatic mode keep the requested/current chart width and height while tuning colours. Set false to allow the editor's text-aware resizing and stitch-budget shrinking. Manual mode uses settings exactly."),
    settings: z.object({
      ...conversionShape,
      width: z.number().int().min(12).max(MAX_WIDTH).optional(),
      height: z.number().int().min(12).max(MAX_HEIGHT).nullable().optional().describe("Explicit fixed canvas height. In manual mode or with preserveSize=false, null or omitted follows source proportions. Fixed height is never silently shrunk to meet maxStitches."),
      colors: z.number().int().min(1).max(150).optional(),
      autoColors: z.boolean().optional(),
    }).strict().default({}).describe("Pass the previous settingsUsed, then change the desired controls. Without it, defaults use current chart width/colour count and standard converter settings. safeAreas protects outline coverage, not manually painted cells; [] clears protection. Auto refine retunes colours and cleanup, and width when preserveSize=false; use autoRefine=false for exact control."),
    maxStitches: z.number().int().min(50).max(MAX_WIDTH * MAX_HEIGHT).optional().describe("Automatic mode defaults to 10000. Optional cap in manual mode; fixed height keeps its requested size."),
    saveAs: z.string().optional().describe("Default: a new version beside the input. Pass the input path to overwrite."),
  }, async (a, extra) => {
    progress(extra)("Refining stitches");
    const before = await loadPattern(a.pattern), bytes = await readSource(a.image), pixels = await pixelsFrom(bytes);
    const analysis = analyzeArtwork(pixels);
    const base: ConversionSettings = { ...EDITOR_SETTINGS, width: Math.max(12, Math.min(MAX_WIDTH, before.canvas?.width ?? before.width)), colors: Math.max(1, Math.min(150, patternStats(before).usedColors)), ...a.settings, height: a.settings.height ?? undefined };
    const requested = a.autoRefine ? { ...refinedSettings(analysis, base), ...(a.preserveSize ? { width: base.width, height: base.height ?? before.canvas?.height ?? before.height } : {}) } : base;
    const budget = a.maxStitches ?? (a.autoRefine ? MAX_STITCHES : undefined);
    const convert = async (px: PixelBuffer, settings: ConversionSettings, title: string) => convertPixels(px, settings, title);
    const result = budget ? await convertWithinBudget(pixels, requested, before.title, convert, budget) : { pattern: await convert(pixels, requested, before.title), settings: requested };
    const p = validatePattern({ ...before, ...result.pattern, fabricCount: before.fabricCount, strands: before.strands, notes: before.notes, pdfSettings: before.pdfSettings, testStitched: false });
    const file = await savePattern(p, a.saveAs ?? revisionFile(p, a.pattern, "refined"));
    const source = await save(file.replace(/\.stitch\.json$|\.json$/, "") + "-source.png", await sharp(bytes).rotate().png().toBuffer());
    return patternResult(p, file, { source, sourceTransparency: sourceTransparency(pixels), previousFile: a.pattern, settingsUsed: result.settings, analysis, ...(budget ? { maxStitches: budget, budgetMet: stitchCount(p) <= budget } : {}) });
  });

  tool(server, "diagnose_pattern", "Locate isolated stitches and rarely used threads before refinement. Returns exact 1-based coordinates for paint_pattern/view_pattern; single stitches can be intentional details, so inspect before removing. Read-only; supports pagination for large charts.", {
    pattern: z.string(),
    offset: z.number().int().min(0).default(0),
    limit: z.number().int().min(1).max(1000).default(100),
    rareThreadMax: z.number().int().min(1).max(100).default(5).describe("Report threads used by this many stitches or fewer, with their locations."),
  }, async ({ pattern, offset, limit, rareThreadMax }) => {
    const p = await loadPattern(pattern), isolated = isolatedCells(p), stats = patternStats(p);
    const location = (i: number) => ({ column: i % p.width + 1, row: Math.floor(i / p.width) + 1, thread: p.palette[p.cells[i]].code });
    const rareThreads = p.palette.flatMap((t, index) => stats.counts[index] > 0 && stats.counts[index] <= rareThreadMax ? [{ code: t.code, stitches: stats.counts[index], locations: p.cells.flatMap((c, i) => c === index ? [location(i)] : []) }] : []);
    return ok({ ...info(p), isolated: { total: isolated.length, offset, locations: isolated.slice(offset, offset + limit).map(location), nextOffset: offset + limit < isolated.length ? offset + limit : null }, rareThreads, guidance: "Inspect faces, lettering and intentional single-stitch highlights with view_pattern before cleanup. Recheck against the source after each refinement; counts alone do not establish visual quality." });
  });

  tool(server, "adjust_pattern_canvas", "Trim empty editing margins and/or add blank stitches around a pattern without resampling or changing threads. Preserves the requested chart canvas when trimming, like editor exports. Saves a new version; use the returned coordinates for later edits.", {
    pattern: z.string(),
    trim: z.boolean().default(false),
    padding: z.number().int().min(0).max(250).default(0).describe("Blank stitches per side, added after trimming; limited by the chart maximum (largest canvas plus a 10-stitch margin per side)."),
    saveAs: z.string().optional(),
  }, async (a) => {
    if (!a.trim && !a.padding) throw new Error("Choose trim=true and/or padding greater than zero.");
    const before = await loadPattern(a.pattern), trimmed = a.trim ? trimPattern(before) : before;
    const p = validatePattern(padPattern(trimmed, a.padding));
    const file = await savePattern(p, a.saveAs ?? revisionFile(p, a.pattern, "canvas"));
    return patternResult(p, file, { previousFile: a.pattern, paddingApplied: { horizontal: (p.width - trimmed.width) / 2, vertical: (p.height - trimmed.height) / 2 } });
  });

  tool(server, "preview_pattern", "Show an accurate stitched PNG rendered from the actual editable pattern, as MCP image content plus a saved file/download URL. framing=chart shows the whole composition on white fabric, including the requested blank canvas; framing=design is the full-size transparent cutout. Use framing=design for the final user preview, exactly matching the browser transparent export; chart is only a labelled fabric composition view. Show the latest edited file and wait for feedback when the user requests review before deliverables.", {
    pattern: z.string().describe("The .stitch.json path or URL returned by create_pattern, auto_create_listing or a pattern editing tool."),
    framing: z.enum(["design", "chart"]).default("design").describe("chart preserves requested layout and blank fabric for composition review; design crops to stitches on transparency."),
  }, async ({ pattern, framing }) => {
    const p = await loadPattern(pattern), bytes = framing === "chart" ? chartPreviewBytes(p) : previewBytes(p);
    const preview = framing === "chart" ? await save(path.join(outDir(pattern), `${path.basename(pattern).replace(/\.stitch\.json$|\.json$/, "")}-chart-preview.png`), bytes) : await savePreview(p, pattern, bytes);
    const { width, height } = await sharp(bytes).metadata();
    const stats = info(p);
    return ok({ preview, pattern, title: p.title, mimeType: "image/png", width, height, framing, background: framing === "chart" ? "white fabric display only" : "transparent", displayBackgroundCountsAsStitches: false, stitches: stats.stitches, blankCells: stats.blankCells, gridCells: stats.gridCells, chartWidth: stats.chartWidth, chartHeight: stats.chartHeight, chartInches: stats.chartInches, fabricCount: p.fabricCount }, [bytes]);
  });

  tool(server, "edit_pattern", "Change a pattern: title, fabric count, strands, notes, PDF settings, swap threads for other DMC colours (recolour), merge rare colours, or clean up isolated single stitches.", {
    pattern: z.string(),
    title: z.string().max(120).optional(), fabricCount: fabricCountShape.optional(), strands: z.number().int().min(1).max(6).optional(), notes: z.string().max(3000).optional(),
    replaceThreads: z.array(z.object({ from: z.string(), to: z.string() })).optional().describe("Swap DMC code `from` for DMC code `to` everywhere."),
    removeIsolated: z.boolean().optional().describe("Give each isolated single stitch the most common colour around it."),
    mergeRareColors: z.number().int().min(1).max(500).optional().describe("Editor's \"Merge rare colours\": every thread with fewer stitches than this (e.g. 30) takes the closest remaining thread. Nothing is unstitched."),
    colorDistance: z.enum(["oklab", "ciede2000", "bt709", "rgb"]).optional().describe("How mergeRareColors finds the closest thread. Default oklab."),
    seoTitle: z.boolean().optional().describe("Editor's \"SEO title\": AI names the design and adds its size, e.g. \"Blue Hair Boy - 5x7\". Ignored when title is given."),
    backstitch: z.object({ thread: z.string().optional().describe("DMC code for every line."), strands: z.number().int().min(1).max(6).optional(), remove: z.boolean().optional().describe("Take all backstitch off.") }).optional().describe("Change or remove existing backstitch without tracing again (add_backstitch traces)."),
    removeHalo: z.boolean().optional().describe("Clear the white/pale ring around the design's outline (light stitches between the outside fabric and a darker outline). Erases them; never recolour a halo, a pale thread still reads as a white outline."),
    testStitched: z.boolean().optional().describe("Mark the chart as test-stitched (proofed). Any edit clears it unless set."),
    pdfSettings: pdfShape,
    saveAs: z.string().optional().describe("Default: a new version beside the input. Pass the input path to overwrite."),
  }, async (a) => {
    let p = await loadPattern(a.pattern);
    for (const { from, to } of a.replaceThreads ?? []) {
      const thread = DMC.find(t => t.code === to), index = p.palette.findIndex(t => t.code === from);
      if (!thread) throw new Error(`Unknown DMC code ${to}.`);
      if (index < 0) throw new Error(`Thread ${from} is not in this pattern.`);
      const existing = p.palette.findIndex(t => t.code === to);
      if (existing === index) continue;
      if (existing < 0) p = { ...p, palette: p.palette.map((t, i) => (i === index ? { ...thread } : t)) };
      else {
        // The target thread is already used: merge into it and drop the old entry.
        const cells = p.cells.map(c => (c === index ? existing : c)).map(c => (c > index ? c - 1 : c));
        p = { ...p, cells, palette: p.palette.filter((_, i) => i !== index) };
      }
    }
    let haloRemoved: number | undefined, merged: { from: string; to: string; stitches: number }[] | undefined;
    if (a.mergeRareColors) { const r = mergeRareColors(p, a.mergeRareColors, a.colorDistance); p = { ...p, cells: r.cells }; merged = r.merged; }
    if (a.removeHalo) ({ pattern: p, removed: haloRemoved } = removeHalo(p));
    if (a.removeIsolated) {
      const cells = [...p.cells];
      for (const i of isolatedCells(p)) {
        const x = i % p.width, y = Math.floor(i / p.width), votes = new Map<number, number>();
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if ((dx || dy) && xx >= 0 && yy >= 0 && xx < p.width && yy < p.height) { const c = p.cells[yy * p.width + xx]; votes.set(c, (votes.get(c) ?? 0) + 1); }
        }
        cells[i] = [...votes].sort((m, n) => n[1] - m[1])[0]?.[0] ?? -1;
      }
      p = { ...p, cells };
    }
    if (a.backstitch) {
      if (!p.backstitch) throw new Error("This pattern has no backstitch. Trace it with add_backstitch.");
      const { thread, strands, remove } = a.backstitch;
      p = { ...p, backstitch: remove ? undefined : { ...p.backstitch, ...(thread ? { thread: dmcThread(thread) } : {}), ...(strands ? { strands } : {}) } };
    }
    if (a.seoTitle && !a.title) {
      const title = pdfTitle(await aiName(p), p.canvas?.width ?? p.width, p.canvas?.height ?? p.height, (a.pdfSettings ?? p.pdfSettings)?.display, a.pdfSettings?.units ?? p.pdfSettings?.units);
      if (!title) throw new Error("Naming failed. Please retry.");
      p = { ...p, title };
    }
    p = validatePattern({ ...p, ...(a.title ? { title: a.title } : {}), ...(a.fabricCount ? { fabricCount: a.fabricCount } : {}), ...(a.strands ? { strands: a.strands } : {}), ...(a.notes !== undefined ? { notes: a.notes } : {}), ...(a.pdfSettings ? { pdfSettings: pdfSettingsFor(p, a.pdfSettings) } : {}), testStitched: a.testStitched ?? false });
    const file = await savePattern(p, a.saveAs ?? revisionFile(p, a.pattern, "edit"));
    return patternResult(p, file, { previousFile: a.pattern, haloRemoved, merged });
  });

  tool(server, "view_pattern", "Look closely at a pattern before fixing it: a zoomed chart image of an area with ruler numbers, plus (areas up to 120 × 120) a text grid with one character per stitch and a key. Coordinates are 1-based columns/rows, the same ones paint_pattern takes.", {
    pattern: z.string(), area: area.optional().describe("Default: the whole chart."),
    mode: z.enum(["blocks", "symbols", "stitches"]).default("blocks").describe("blocks = flat thread colours, symbols = the PDF symbols, stitches = stitched look."),
    text: z.boolean().default(true).describe("Include the text grid."),
  }, async (a) => {
    const p = await loadPattern(a.pattern), asked = a.area ?? { x: 1, y: 1, w: p.width, h: p.height };
    if (asked.x < 1 || asked.y < 1 || asked.x + asked.w - 1 > p.width || asked.y + asked.h - 1 > p.height) throw new Error(`The area must fit inside the chart: columns 1-${p.width}, rows 1-${p.height}.`);
    // Start on a 10-stitch boundary (1, 11, 21…) so the heavy gridlines match the PDF chart's.
    const x = Math.floor((asked.x - 1) / 10) * 10 + 1, y = Math.floor((asked.y - 1) / 10) * 10 + 1, r = { x, y, w: asked.w + asked.x - x, h: asked.h + asked.y - y };
    const cells: number[] = [];
    for (let y = r.y - 1; y < r.y - 1 + r.h; y++) cells.push(...p.cells.slice(y * p.width + r.x - 1, y * p.width + r.x - 1 + r.w));
    const sub = { ...p, width: r.w, height: r.h, cells }, cell = Math.max(4, Math.min(40, Math.floor(1800 / Math.max(r.w, r.h)))), pad = 28;
    const canvas = createCanvas(r.w * cell + pad * 2, r.h * cell + pad * 2), ctx = canvas.getContext("2d");
    drawPattern(ctx as unknown as CanvasRenderingContext2D, sub, cell, a.mode, true);
    // drawPattern numbers its rulers from 1; renumber them for where this area sits in the chart.
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, pad); ctx.fillRect(0, 0, pad, canvas.height);
    ctx.font = '10px "Manrope", sans-serif'; ctx.fillStyle = "#687166"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const every = cell >= 14 ? 5 : 10;
    for (let x = 0; x < r.w; x++) if (x === 0 || (r.x + x) % every === 0) ctx.fillText(String(r.x + x), pad + (x + 0.5) * cell, 14);
    for (let y = 0; y < r.h; y++) if (y === 0 || (r.y + y) % every === 0) ctx.fillText(String(r.y + y), 14, pad + (y + 0.5) * cell);
    const used = [...new Set(cells.filter(c => c >= 0))], chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#$%&*+=?@^~<>";
    const grid = a.text && r.w <= 120 && r.h <= 120 && used.length <= chars.length ? (() => {
      const key = new Map(used.map((c, i) => [c, chars[i]]));
      return { firstColumn: r.x, legend: { ".": "blank fabric", ...Object.fromEntries(used.map(c => [key.get(c)!, `DMC ${p.palette[c].code} ${p.palette[c].name}`])) }, rows: Array.from({ length: r.h }, (_, y) => `${r.y + y}: ${cells.slice(y * r.w, (y + 1) * r.w).map(c => (c < 0 ? "." : key.get(c))).join("")}`) };
    })() : undefined;
    return ok({ area: r, chart: { width: p.width, height: p.height }, grid }, [await sharp(canvas.toBuffer("image/png")).flatten({ background: "#ffffff" }).png().toBuffer()]);
  });

  tool(server, "paint_pattern", "Fine-tune a pattern stitch by stitch, like the editor's tools. `edits` run in order: paint (brush), line, rect, fill (flood fill), recolor (one or several threads to another, optionally inside an area), smooth (majority filter: removes speckle and evens fills in an area), text (crisp pixel-font lettering, replacing unreadable converted text), copy (copy/move a rectangle, optionally flipped), resize (scale a rectangle) and mirror (copy one half onto the other). Coordinates are 1-based columns/rows (see view_pattern). thread is a DMC code, or null for blank fabric (erase). Saves a new file by default, so the original stays as it was.", {
    pattern: z.string(),
    edits: z.array(z.discriminatedUnion("op", [
      z.object({ op: z.literal("paint"), thread: threadCode, points: z.array(point).min(1).max(20000), brush }),
      z.object({ op: z.literal("line"), thread: threadCode, from: point, to: point, brush }),
      z.object({ op: z.literal("rect"), thread: threadCode, area, outline: z.boolean().optional().describe("Only the border.") }),
      z.object({ op: z.literal("fill"), thread: threadCode, at: point, diagonal: z.boolean().optional().describe("Also spread through corners.") }),
      z.object({ op: z.literal("recolor"), from: z.union([z.string(), z.array(z.string()).min(1)]).describe("One DMC code, or several to merge into one (e.g. every siding shade → one thread)."), to: threadCode, area: area.optional().describe("Default: the whole chart. to=null removes the colour.") }),
      z.object({ op: z.literal("smooth"), area: area.optional().describe("Default: the whole chart."), minSame: z.number().int().min(3).max(8).optional().describe("Neighbours (of 8) that must share a thread before a stitch takes it. 5 (default) removes speckle and ragged edges; 7 only fixes lone stitches; 3-4 flattens hard."), passes: z.number().int().min(1).max(5).optional(), keep: z.array(z.string()).optional().describe("DMC codes that never change: lettering, highlights, eyes, small accents.") }),
      z.object({ op: z.literal("text"), text: z.string().min(1).max(60), at: point.describe("Top-left square, or top-centre with align: center."), thread: z.string().describe("DMC code."), font: z.enum(["5x7", "3x5"]).optional().describe("5x7 (default): A-Z, a-z, 0-9, punctuation, ♥. 3x5: A-Z (lowercase as capitals), 0-9 and . - / # ! ? : , ' & ♥, for tight spots."), scale: z.number().int().min(1).max(6).optional().describe("Multiply letter size (2 = 10×14 per letter)."), align: z.enum(["left", "center"]).optional(), background: threadCode.optional().describe("Fill the text box with this thread first, to cover blurry converted lettering (null = blank fabric).") }),
      z.object({ op: z.literal("copy"), area, to: point.describe("Top-left square of the paste."), flip: z.enum(["horizontal", "vertical"]).optional(), move: z.boolean().optional().describe("Clear the original area (move instead of copy).") }),
      z.object({ op: z.literal("resize"), area, scale: z.number().min(0.1).max(3).describe("1.5 = half as big again."), to: point.optional().describe("New top-left square. Default: around the area's centre.") }),
      z.object({ op: z.literal("mirror"), direction: z.enum(MIRRORS.map(m => m.value) as [MirrorDirection, ...MirrorDirection[]]), area: area.optional().describe("Default: the whole chart.") }),
    ])).min(1).max(500),
    border: borderArg.describe("The border file set_border returned: keeps the border's squares untouched by these edits, as in the editor."),
    saveAs: z.string().optional().describe("Output .stitch.json (default: a new version beside the original). Pass the input path to overwrite."),
  }, async (a) => {
    const before = await loadPattern(a.pattern), border = a.border ? await loadBorder(a.border, before) : null, edited = applyOps(before, a.edits as PatternOp[]);
    const p = validatePattern(border ? lockBorder(edited, border) : edited);
    const changed = p.cells.reduce((n, c, i) => n + (c === before.cells[i] ? 0 : 1), 0);
    const file = await savePattern(p, a.saveAs ?? revisionFile(p, a.pattern, "paint"));
    return patternResult(p, file, { previousFile: a.pattern, changedStitches: changed });
  });

  tool(server, "resize_pattern", "Resize an existing chart without going back to the image, so manual edits survive (each new square takes the most common thread it covers). Give widthStitches, or widthInches on a fabric count.", {
    pattern: z.string(),
    widthStitches: z.number().int().min(5).max(MAX_WIDTH).optional(), heightStitches: z.number().int().min(5).max(MAX_HEIGHT).optional().describe("Fixed height; see fit. Omit to keep proportions."),
    widthInches: z.number().positive().optional(), fabricCount: fabricCountShape.optional().describe("For widthInches; also set as the new fabric count."),
    fit: z.enum(["fit", "fill", "stretch"]).optional(), cropX: z.number().min(0).max(1).optional(), cropY: z.number().min(0).max(1).optional(),
    saveAs: z.string().optional().describe("Default: a new version beside the original. Pass the input path to overwrite."),
  }, async (a) => {
    const p = await loadPattern(a.pattern), count = a.fabricCount ?? p.fabricCount;
    const width = a.widthStitches ?? (a.widthInches ? stitchesForInches(a.widthInches, count, p.pdfSettings?.stitchingOver ?? 1) : undefined);
    if (!width) throw new Error("Give widthStitches or widthInches.");
    const resized = validatePattern({ ...resizePattern(p, width, a.heightStitches, a), fabricCount: count });
    const file = await savePattern(resized, a.saveAs ?? revisionFile(resized, a.pattern, "resized"));
    return patternResult(resized, file, { previousFile: a.pattern });
  });

  tool(server, "set_stitch_type", "Work an area of an existing chart in half stitches (one diagonal, bottom left to top right; lighter, for background depth) or back in full crosses. Half-stitch threads get their own key entries, as in printed patterns. Saves a new version.", {
    pattern: z.string(),
    area: area.describe("x/y = top-left column/row (1-based), w/h = size in stitches. Blank squares stay blank."),
    half: z.boolean().describe("true = half stitches, false = full crosses."),
    saveAs: z.string().optional().describe("Default: a new version beside the original. Pass the input path to overwrite."),
  }, async (a) => {
    const p = await loadPattern(a.pattern);
    const next = validatePattern(setStitchType(p, { x: a.area.x - 1, y: a.area.y - 1, w: a.area.w, h: a.area.h }, a.half));
    const file = await savePattern(next, a.saveAs ?? revisionFile(next, a.pattern, a.half ? "half" : "full"));
    return patternResult(next, file, { previousFile: a.pattern });
  });

  tool(server, "add_backstitch", "Editor's Backstitch panel: trace handwriting and outlines from the original artwork as backstitch lines through the fabric holes (thin strokes become centre lines, filled shapes their outline; photos get the silhouette and the edges between areas, not hair or skin texture; raise sensitivity for more lines, lower it for fewer). eraseCrosses gives a backstitch-only version. Saves a new version.", {
    pattern: z.string(),
    image: z.string().describe("Original artwork path, URL or data URL; use create_pattern's source."),
    settings: z.object({ ...conversionShape, width: z.number().int().min(12).max(MAX_WIDTH).optional(), height: z.number().int().min(12).max(MAX_HEIGHT).nullable().optional(), colors: z.number().int().min(1).max(150).optional(), autoColors: z.boolean().optional() }).strict().default({}).describe("The pattern's settingsUsed from create_pattern/refine_pattern, so lines land on the same chart squares."),
    thread: z.string().default("3371").describe("DMC code for every line (editor default 3371)."),
    strands: z.number().int().min(1).max(6).default(2),
    lines: z.number().int().min(1).max(300).optional(), contrast: z.number().min(0).max(100).optional(), sensitivity: z.number().min(0).max(100).optional(), smoothness: z.number().min(0).max(100).optional(), minLength: z.number().min(0).optional(),
    halfHoles: z.boolean().optional().describe("Also pierce square centres for smoother curves."),
    eraseCrosses: z.boolean().default(false).describe("Remove every cross stitch: backstitch only."),
    offset: z.object({ x: z.number().int(), y: z.number().int() }).optional().describe("Move every line by this many stitches, e.g. after moving the converted stitches with paint_pattern copy (move)."),
    saveAs: z.string().optional().describe("Default: a new version beside the original. Pass the input path to overwrite."),
  }, async (a) => {
    const p = await loadPattern(a.pattern), pixels = await pixelsFrom(await readSource(a.image));
    const thread = DMC.find(t => t.code === a.thread);
    if (!thread) throw new Error(`Unknown DMC code ${a.thread}.`);
    const conversion: ConversionSettings = { ...EDITOR_SETTINGS, width: p.canvas?.width ?? p.width, ...a.settings, height: a.settings.height ?? undefined };
    const settings = { ...BACKSTITCH_DEFAULTS, ...Object.fromEntries(Object.entries({ lines: a.lines, contrast: a.contrast, sensitivity: a.sensitivity, smoothness: a.smoothness, minLength: a.minLength, halfHoles: a.halfHoles }).filter(([, v]) => v !== undefined)) };
    // Same offset as the editor (components/studio.tsx): the conversion's chart sits at pattern.canvas.
    const dx = (p.canvas?.left ?? 0) + (a.offset?.x ?? 0), dy = (p.canvas?.top ?? 0) + (a.offset?.y ?? 0);
    const paths = traceBackstitch(pixels, conversion, settings).map(q => q.map((v, i) => v + (i % 2 ? dy : dx)));
    const next = validatePattern({ ...p, ...(a.eraseCrosses ? { cells: p.cells.map(() => -1) } : {}), backstitch: { paths, thread, strands: a.strands, settings }, testStitched: false });
    const file = await savePattern(next, a.saveAs ?? revisionFile(next, a.pattern, "backstitch"));
    return patternResult(next, file, { previousFile: a.pattern, backstitchLines: paths.length, backstitchStitches: backstitchCount(next.backstitch) });
  });

  tool(server, "compare_to_source", "Side-by-side image of the original artwork and current editable stitches to check shapes, faces, lettering, colours and composition. Defaults to the whole requested chart on white fabric; use view_artwork and view_pattern for close-ups. Compare again after corrections. This tool returns actual rendered pixels, not a model's visual judgment.", {
    pattern: z.string(), image: z.string().describe("The source image: path, URL or data URL."),
    framing: z.enum(["chart", "design"]).default("chart"),
  }, async (a) => {
    const p = await loadPattern(a.pattern);
    const height = 900, side = (bytes: Buffer | Uint8Array) => sharp(bytes).rotate().toColorspace("srgb").resize({ height, width: 900, fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer();
    const [left, right] = await Promise.all([side(await readSource(a.image)), side(a.framing === "chart" ? chartPreviewBytes(p) : previewBytes(p))]);
    const image = await sharp({ create: { width: 1820, height, channels: 3, background: "#ffffff" } }).composite([{ input: left, left: 0, top: 0 }, { input: right, left: 920, top: 0 }]).png().toBuffer();
    return ok({ left: "source", right: "pattern", framing: a.framing, pattern: a.pattern }, [image]);
  });

  tool(server, "edit_pdf", "Clean up any PDF (like the PDF editor page): white out areas (e.g. a watermark or old logo), remove links, annotations or metadata, flatten forms. Areas are fractions (0-1) of the page from its top left.", {
    pdf: z.string().describe("PDF path, URL or data URL."),
    regions: z.array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), width: z.number().positive().max(1), height: z.number().positive().max(1) })).max(50).default([]),
    scope: z.enum(["all", "page"]).default("all"), page: z.number().int().min(1).default(1),
    removeLinks: z.boolean().default(true), annotations: z.enum(["keep", "comments", "all"]).default("keep").describe("Annotations to remove."),
    cleanMetadata: z.boolean().default(false), flattenForms: z.boolean().default(false), redactImages: z.boolean().default(false).describe("Also blank images under the areas."),
    output: z.string().optional(),
  }, async ({ pdf, output, ...options }) => {
    const bytes = new Uint8Array(await readPdf(pdf)), edited = await editPdf(bytes, parsePdfOptions({ ...DEFAULT_PDF_OPTIONS, ...options }));
    const file = await save(output ? path.resolve(output) : path.join(OUT, "pdf-edits", `${path.basename(pdf).replace(/\.pdf.*$/i, "") || "document"}-edited-${Date.now()}.pdf`), edited);
    return ok({ file, before: await inspectPdf(bytes), after: await inspectPdf(edited) });
  });

  tool(server, "create_pdf", "Printable pattern PDF(s): colour and/or black & white charts, thread key and cover. Several patterns make one multi-design (bundle) PDF.", {
    patterns: z.array(z.string()).min(1).max(25), title: z.string().max(120).optional(),
    variants: z.array(z.enum(["colour", "bw"])).default(["colour", "bw"]), pdfSettings: pdfShape,
  }, async (a) => {
    const patterns = await Promise.all(a.patterns.map(loadPattern));
    return ok({ files: await pdfs(patterns, outDir(a.patterns[0]), a), prepublish: await prepublish(patterns, a.pdfSettings) });
  });

  tool(server, "create_mockups", "Listing mockups, 2000px JPEGs, chosen by listing type (listingType): every type gets the oak frame and wooden hoop photos (a full-rectangle design is cut to a circle in the hoop) and 4 infographics (What's Included, Finished Size, Pattern Preview, Two Chart Styles); then single listings add How Your Order Works for an instant download, bundles the one-zip version, and custom-from-photo listings the 3 cover templates (pass photo for the photo card) and the custom version (photo upload, 48 hours). Files are numbered by Etsy slot. Free and local, no AI. Groups: stitch_capabilities.mockupGroups.", {
    pattern: z.string(),
    listingType: z.enum(LISTING_KINDS as [ListingKind, ...ListingKind[]]).default("single").describe("single (one pattern, instant download), bundle (a set) or custom (made from the customer's photo). Picks the photo set and slot order."),
    scenes: z.array(z.enum(MOCKUP_SCENES.map(s => s.id) as [MockupSceneId, ...MockupSceneId[]])).optional().describe("Default: the listing type's set in Etsy slot order. Pass ids to pick others."),
    size: z.number().int().min(500).max(3000).default(2000),
    photo: z.string().optional().describe("The customer's photo (path) for the cover templates' \"your photo\" card; without it they show the hoop alone."),
  }, async (a) => {
    const files = await mockups(await loadPattern(a.pattern), outDir(a.pattern), a.scenes, a.size, a.photo, a.listingType);
    return ok({ files }, [await thumb(await readFile(files[0]))]);
  });

  tool(server, "create_ai_photo", "The ONE AI listing photo (main template) for a single design: the finished stitching in a light oak frame on a plain wall. The server makes every other mockup itself (create_mockups / export_listing). Bundles use create_bundle_images instead. Delivery by the user's preference: \"agent\" returns an imageTask (exact prompt + reference images: layout mockup, stitch chart, artwork) that YOU generate with your own image tool and save with save_generated_image; \"prompts\" returns a text file with the prompt plus a zip of the reference images for the user. Give one pattern file, or one plain design image (charted first).", {
    delivery,
    patterns: z.array(z.string()).max(25).default([]),
    images: z.array(z.string()).max(25).default([]).describe("Design images (path, URL or data URL), charted at 80 stitches wide like the Templates page."),
    artwork: z.string().optional().describe("Original artwork image, so the photo keeps details the chart lost (single pattern)."),
    display: z.enum(LISTING_DISPLAYS.map(d => d.id) as [ListingDisplay, ...ListingDisplay[]]).default("auto"),
  }, async (a, extra) => {
    if (!a.patterns.length && !a.images.length) throw new Error("Give a pattern or an image.");
    if (a.patterns.length + a.images.length > 1) throw new Error("create_ai_photo is for ONE design. For a bundle, use create_bundle_images.");
    progress(extra)("Preparing the AI photo task");
    const charted = await Promise.all(a.images.map((image, i) => createPattern({ image, title: `Design ${i + 1}`, widthStitches: 80, colors: 20, crop: true })));
    const designs = [...await Promise.all(a.patterns.map(loadPattern)), ...charted.map(c => c.pattern)];
    const made = await aiListingPhoto(designs[0], a.patterns[0] ? outDir(a.patterns[0]) : outDir(charted[0].file), { artwork: a.artwork ?? (a.images.length === 1 && !a.patterns.length ? a.images[0] : undefined), display: a.display });
    if (a.delivery === "prompts") return ok(await promptPack([made.task], made.task.saveAs.replace(/\.jpg$/, "-prompt-pack.txt"), "photo", [designs[0].title]));
    return ok({ imageTask: made.task }, made.images);
  });

  const autoRatios = z.array(ratioSchema).max(20).optional().describe(`Crops to set up automatically (default ${AUTO_RATIOS.join(", ")}); ones that would cut the subject are skipped and explained.`);
  const safeShare = z.number().min(0).max(0.45).optional();
  tool(server, "upload_template", "Save a blank mockup background once as a named template: kind \"cross-stitch\" (hoop, frame or flat lay with blank Aida) or \"embroidery\" (hoop, or a blank t-shirt, hoodie, tote, cap… where an embroidery design goes). Give overlay (where the pattern goes), subjectBox (what no crop may cut) and crops yourself, or leave any out: they are detected from the image (a vision model finds the hoop/frame, the blank fabric is traced in the pixels, crops are framed around the subject). Check the result with view_template. No pattern here; render with create_template_mockups or create_mockup_batch.", {
    name: z.string().min(1).max(120), image: z.string().describe("The blank background: path, URL or data URL."), kind: templateKind.default("cross-stitch"),
    overlay: overlaySchema.optional().describe("Where the pattern goes (centre + size, 0-1). Omit to detect."),
    subjectBox: boxSchema.optional().describe("What must never be cropped out (the hoop or frame and its fabric), top-left, 0-1. Omit to detect."),
    crops: cropsSchema.optional().describe("Ratio → crop. Omit to frame the ratios automatically."), ratios: autoRatios,
    safeTop: safeShare.describe("9:16 top UI zone, share of the height (default 0.12)."), safeBottom: safeShare,
    padding: paddingSchema.optional(),
  }, async (a, extra) => {
    progress(extra)("Saving template");
    const { template: t, skipped, detected } = await createTemplate({ ...a, image: await readSource(a.image) });
    return ok({ templateId: t.id, kind: kindOf(t), name: t.name, backgroundImage: t.backgroundImage, backgroundWidth: t.backgroundWidth, backgroundHeight: t.backgroundHeight, overlay: t.overlay, subjectBox: t.subjectBox, crops: t.crops, padding: t.padding, detected, skippedRatios: skipped }, [await areasImage(await templateBackground(t), t)]);
  });

  tool(server, "detect_template_areas", "Suggest a background's areas without saving: pattern area (circle for hoops, rectangle for frames and flat lays), subject and crops per ratio, plus an image with them drawn on a labelled 0-1 grid. Pass the values to upload_template / update_template, adjusted if the image shows they are off.", {
    image: z.string().optional().describe("Background path, URL or data URL."), templateId: z.string().optional().describe("Or re-detect a saved template's background."),
    kind: templateKind.optional().describe("What the background is for (default: the template's kind, else cross-stitch). Embroidery finds the design placement on a product (e.g. centre chest)."),
    ratios: autoRatios,
  }, async (a, extra) => {
    if (!a.image && !a.templateId) throw new Error("Give an image or a templateId.");
    progress(extra)("Detecting template areas");
    const saved = a.templateId ? await getTemplate(a.templateId) : undefined;
    const bytes = a.image ? await readSource(a.image) : Buffer.from(await (await fetch(saved!.backgroundImage)).arrayBuffer());
    const { image, ...areas } = await detectAreas(bytes, { ratios: a.ratios, kind: a.kind ?? (saved && kindOf(saved)) });
    return ok(areas, [await areasImage(await loadImage(image), areas)]);
  });

  tool(server, "view_template", "A saved template's settings and an image of its areas on a labelled 0-1 grid (pattern area, subject, each crop), plus optionally a sample mockup per stored ratio. Use it to check placement before rendering, then fix anything with update_template.", {
    templateId: z.string(), sample: z.string().optional().describe("A .stitch.json (or, for embroidery, a design image) to place as a sample (one small image per stored ratio)."),
  }, async a => {
    const t = await getTemplate(a.templateId), background = await templateBackground(t), images = [await areasImage(background, t)];
    if (a.sample) {
      const art = await loadImage((/\.stitch\.json$/i.test(a.sample) ? patternDesign(await loadPattern(a.sample)) : await embroideryDesign(a.sample, "Sample")).art), radius = designRadius(art as never);
      for (const [ratio, crop] of Object.entries(t.crops)) {
        const { width, height } = outputSize(t, ratio, 480);
        images.push(Buffer.from(await (renderTemplateMockup(background as never, art as never, t, crop, width, height, radius) as unknown as Canvas).encode("jpeg", 82)));
      }
    }
    return ok({ ...t, ratios: Object.keys(t.crops), safeZoneWarnings: safeZoneWarnings(t, "9:16", t.crops["9:16"] ?? cropFor(t, "9:16").crop) }, images);
  });

  tool(server, "list_templates", "Saved mockup templates, newest first: id, kind (cross-stitch / embroidery), name, background URL, overlay shape, stored crop ratios and createdAt, plus each template's full settings (overlay, subjectBox, crops, padding).", {
    search: z.string().max(120).optional(), kind: templateKind.optional().describe("Only this catalog (default: both)."),
  }, async a => ok({ templates: (await listTemplates(a.search, a.kind)).map(t => ({ id: t.id, kind: kindOf(t), name: t.name, backgroundImage: t.backgroundImage, shape: t.overlay.shape, ratios: Object.keys(t.crops), createdAt: t.createdAt, overlay: t.overlay, subjectBox: t.subjectBox, crops: t.crops, padding: t.padding, safeTop: t.safeTop, safeBottom: t.safeBottom })) }));

  tool(server, "create_template_mockups", "Mockups of a design in a saved template: for a cross-stitch template a pattern (or a plain design image, charted 80 stitches wide); for an embroidery template a design image placed as it is (a plain white background is removed), one image per ratio/platform, any \"W:H\" ratio and any size. Each ratio uses the template's stored crop; a ratio with no stored crop gets one framed around the subject automatically and saved to the template (derived: true, savedToTemplate: true). Returns every image URL, the crop used and a zip.", {
    pattern: z.string().optional().describe(".stitch.json path or URL."), image: z.string().optional().describe("Or a design image (path, URL or data URL)."),
    name: z.string().max(120).optional().describe("Design name for the files (default: the pattern title or image file name)."),
    templateId: z.string(), ratios: templateRatios, platforms: templatePlatforms,
    size: z.number().int().min(300).max(4000).optional().describe("Long edge in px (default: the ratio preset, 2000 for 1:1, 1920 for 9:16; 2000 for custom ratios)."),
  }, async (a, extra) => {
    if (!a.pattern && !a.image) throw new Error("Give a pattern or an image.");
    progress(extra)("Rendering template mockups");
    const t = await getTemplate(a.templateId), title = a.name || (a.image && !a.image.startsWith("data:") ? path.basename(a.image).replace(/\.[^.]+$/, "") : "Design");
    let result;
    if (a.image && kindOf(t) === "embroidery") result = await templateMockups(await embroideryDesign(a.image, title), path.join(OUT, "embroidery", safeFilename(title)), a);
    else {
      const made = a.pattern ? undefined : await createPattern({ image: a.image!, title, widthStitches: 80, colors: 20, crop: true });
      const p = made?.pattern ?? await loadPattern(a.pattern!);
      result = await templateMockups(patternDesign(a.name ? { ...p, title: a.name } : p), outDir(made?.file ?? a.pattern!), a);
    }
    return ok(result, [await thumb(await readFile(result.outputs[0].url))]);
  });

  tool(server, "create_mockup_batch", "Mockups for many designs at once: each design gets one template of the chosen kind picked at random from the saved ones (or from templateIds), never repeating a template used in the last 10 picks while another is free (remembered across calls and shared with the app), then every requested ratio of it. Platforms give one image each (etsy 1:1, instagram 4:5, tiktok 9:16, pinterest 2:3). Returns one zip with a folder per design.", {
    kind: templateKind.default("cross-stitch").describe("cross-stitch: images are charted 80 stitches wide; embroidery: images are placed as they are on embroidery templates."),
    designs: z.array(z.object({ pattern: z.string().optional(), image: z.string().optional().describe("Design image (path, URL or data URL)."), name: z.string().max(120).optional() })).min(1).max(50),
    ratios: templateRatios, platforms: templatePlatforms,
    templateIds: z.array(z.string()).max(100).optional().describe("Only pick from these templates (default: all)."),
    size: z.number().int().min(300).max(4000).optional().describe("Long edge in px (default: each ratio's preset)."),
  }, async (a, extra) => {
    const step = progress(extra), wanted = resolveRatios(a.ratios, a.platforms, true);
    const templates = await pickTemplates(a.designs.length, a.templateIds, a.kind);
    const dir = path.join(OUT, "template-batches", `${a.kind === "embroidery" ? "embroidery-" : ""}batch-${new Date().toISOString().replace(/[:.]/g, "-")}`), results = [], notes: string[] = [];
    for (const [i, d] of a.designs.entries()) {
      step(`Design ${i + 1} of ${a.designs.length}`);
      try {
        if (!d.pattern && !d.image) throw new Error("needs a pattern or an image");
        const title = d.name || `Design ${i + 1}`, t = templates[i];
        const design = d.pattern ? patternDesign({ ...await loadPattern(d.pattern), ...(d.name ? { title: d.name } : {}) })
          : a.kind === "embroidery" ? await embroideryDesign(d.image!, title)
          : patternDesign((await createPattern({ image: d.image!, title, widthStitches: 80, colors: 20, crop: true, output: path.join(dir, "charts", `design-${i + 1}.stitch.json`) })).pattern);
        const folder = path.join(dir, `${String(i + 1).padStart(2, "0")}-${safeFilename(design.title)}`);
        results.push({ design: design.title, templateId: t.id, templateName: t.name, outputs: await renderTemplateOutputs(design, t, wanted, folder, a.size) });
      } catch (e) { notes.push(`Design ${i + 1}: ${(e as Error).message}`); }
    }
    if (!results.length) throw new Error(notes.join("\n"));
    step("Zip");
    const files = results.flatMap(r => r.outputs.map(o => o.url));
    const zip = await save(path.join(dir, "template-mockups.zip"), await blobBytes(zipFiles(await Promise.all(files.map(async f => ({ name: path.relative(dir, f), data: new Uint8Array(await readFile(f)) }))))));
    return ok({ zip, designs: results, notes }, [await thumb(await readFile(files[0]))]);
  });

  tool(server, "update_template", "Change any setting of a saved template (cross-stitch or embroidery) without re-uploading: name, overlay (design area: shape, centre, size, rotation), subjectBox, crops (given ratios replace those, others stay), autoCrops (frame these ratios automatically around the subject, any \"W:H\"), removeCrops, safe zones and padding (space around the design). redetect: true re-runs the auto setup on the saved background (design area, subject, every stored ratio's crop). A new subjectBox re-frames stored crops it no longer fits in. Returns the areas image to check; everything is validated before saving.", {
    templateId: z.string(), name: z.string().max(120).optional(), overlay: overlaySchema.optional(), subjectBox: boxSchema.optional(),
    crops: cropsSchema.optional(), autoCrops: z.array(ratioSchema).max(20).optional(), removeCrops: z.array(z.string()).max(20).optional().describe("Ratios to drop (1:1 always stays)."),
    safeTop: safeShare, safeBottom: safeShare, padding: paddingSchema.optional(),
    redetect: z.boolean().optional().describe("Detect the design area, subject and crops again from the background (values given here still win)."),
  }, async ({ templateId, ...a }, extra) => {
    if (a.redetect) progress(extra)("Detecting template areas");
    const { template, skipped, detected } = await updateTemplate(templateId, a);
    return ok({ ...template, skippedRatios: skipped, detected }, [await areasImage(await templateBackground(template), template)]);
  });

  tool(server, "update_template_crops", "Tune a template's crops without re-uploading the background: replaces only the ratios given (others stay). An optional new subjectBox is applied first and every crop is checked against it again.", {
    templateId: z.string(), crops: cropsSchema, subjectBox: boxSchema.optional(),
  }, async a => ok(await updateTemplateCrops(a.templateId, a.crops, a.subjectBox)));

  tool(server, "delete_template", "Delete a saved mockup template and its background. Built-in mockup scenes cannot be deleted.", {
    templateId: z.string(),
  }, async a => {
    if (MOCKUP_SCENES.some(s => s.id === a.templateId)) throw new Error(`"${a.templateId}" is a built-in scene and cannot be deleted.`);
    return ok(await deleteTemplate(a.templateId));
  });

  tool(server, "list_stored_files", "Files stored in Cloudflare R2: \"temp/\" holds hosted tool outputs, uploads and generated images (auto-deleted after a day), \"app/templates/\" holds mockup templates (delete those with delete_template). Returns pathname, url, size and upload time, newest first.", {
    prefix: z.string().max(300).optional().describe("Only files whose pathname starts with this, e.g. \"temp/\"."),
    limit: z.number().int().min(1).max(1000).optional(),
  }, async a => {
    const files = (await listAll(a.prefix ?? "")).sort((x, y) => +y.uploadedAt - +x.uploadedAt);
    return ok({ total: files.length, totalBytes: files.reduce((n, f) => n + f.size, 0), files: files.slice(0, a.limit ?? 200).map(f => ({ ...f, uploadedAt: f.uploadedAt.toISOString() })) });
  });

  tool(server, "delete_stored_files", "Delete files from Cloudflare R2 by URL or pathname, or every file under a prefix. Deleting inside \"app/\" breaks those templates; use delete_template for them.", {
    files: z.array(z.string()).max(1000).optional(),
    prefix: z.string().min(1).max(300).optional().describe("Delete every file whose pathname starts with this."),
  }, async a => {
    const keys = [...(a.files ?? []), ...(a.prefix ? (await listAll(a.prefix)).map(f => f.pathname) : [])];
    if (!keys.length) throw new Error("Give files or a prefix that matches stored files.");
    return ok({ deleted: await deleteStored(keys) });
  });

  tool(server, "create_video", "The listing's stitch video, like the editor's Download stitch video: 1080×1080 MP4 with the finished design, then the design stitched colour by colour with each DMC thread and a live stitch count, then the total (9 s), in the shop's infographic look, always solid stitches. Several patterns make one bundle video: all designs, up to three of them stitched, then the total (9.5 s). For Reels/TikTok/Shorts use create_vertical_video. Needs ffmpeg.", {
    pattern: z.string().optional().describe("One pattern."), patterns: z.array(z.string()).min(1).max(25).optional().describe("A bundle's patterns, instead of pattern."),
    title: z.string().trim().max(140).optional().describe("Heading. Default: the pattern's title; give the bundle's name for several."), shop: shopArg,
  }, async (a, extra) => {
    const files = a.patterns ?? (a.pattern ? [a.pattern] : []);
    if (!files.length) throw new Error("Give a pattern.");
    progress(extra)("Rendering stitch video");
    const list = await Promise.all(files.map(loadPattern)), title = a.title || (list.length > 1 ? "Cross stitch patterns" : list[0].title);
    return ok({ file: await stitchClip(list, stitchClipFile({ ...list[0], title }, outDir(files[0])), title, shopOf(list[0], { shopName: a.shop })) });
  });

  tool(server, "create_vertical_video", "9:16 1080×1920 MP4 video (12 s) for Reels, TikTok, Shorts and Pinterest: the finished design with a slow zoom, then the colour PDF pages scrolling smoothly up one by one, with page labels and progress dots, text kept out of the apps' top/bottom zones. Needs ffmpeg.", {
    pattern: z.string(),
  }, async (a, extra) => { progress(extra)("Rendering 9:16 video"); return ok({ file: await video(await loadPattern(a.pattern), outDir(a.pattern), true) }); });

  tool(server, "create_embroidery_media", "Listing media from a machine embroidery file (.jef, Janome): a 2000×2000 image of the sewn design, a transparent PNG of it (use as the design in embroidery mockup templates), a 2000×2000 details image (finished size, stitch count, thread list), and stitch-out videos where the design sews itself in machine order then holds (square 1080×1080 and 9:16 1080×1920, 11.5 s). Also returns the size, stitch count and threads. Videos need ffmpeg.", {
    shop: shopArg,
    file: z.string().describe(".jef path, URL or data URL."), title: z.string().max(120).optional().describe("Design name (default: the file name)."),
    outputs: z.array(z.enum(["image", "transparent", "details", "squareVideo", "verticalVideo"])).min(1).max(5).default(["image", "transparent", "details", "squareVideo", "verticalVideo"]),
  }, async (a, extra) => {
    const step = progress(extra), d = parseJef(new Uint8Array(await readSource(a.file)));
    const title = a.title || (a.file.startsWith("data:") ? "Embroidery design" : path.basename(a.file).replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ")), base = safeFilename(title);
    const dir = path.join(OUT, "embroidery", base), files: Record<string, string> = {};
    if (a.outputs.includes("image")) files.image = await save(path.join(dir, `${base}-embroidery-1x1.jpg`), await (embroideryImage(d) as unknown as Canvas).encode("jpeg", 92));
    if (a.outputs.includes("transparent")) files.transparent = await save(path.join(dir, `${base}-embroidery.png`), await (embroideryCutout(d) as unknown as Canvas).encode("png"));
    if (a.outputs.includes("details")) files.details = await save(path.join(dir, `${base}-details-1x1.jpg`), await (embroideryDetails(d, title) as unknown as Canvas).encode("jpeg", 92));
    for (const [key, vertical] of [["squareVideo", false], ["verticalVideo", true]] as const) {
      if (!a.outputs.includes(key)) continue;
      step(vertical ? "Rendering 9:16 stitch-out video" : "Rendering stitch-out video");
      const v = embroideryVideo(d, vertical), ctx = v.canvas.getContext("2d")!;
      files[key] = await encodeVideo(path.join(dir, `${base}-stitch-out-${vertical ? "9x16" : "square"}.mp4`), v.width, v.height, Math.round(v.durationMs / 1000 * 30), i => { v.frame(i * 1000 / 30); return Buffer.from(ctx.getImageData(0, 0, v.width, v.height).data.buffer); });
    }
    const size = designSize(d), shown = files.image ?? files.details ?? files.transparent;
    return ok({ title, files, size: { mm: `${size.widthMm.toFixed(1)} × ${size.heightMm.toFixed(1)}`, inches: `${size.widthIn.toFixed(2)} × ${size.heightIn.toFixed(2)}` }, stitches: d.stitchCount, threads: d.threads.map(t => ({ janome: t.code, name: t.name, hex: `#${t.rgb.map(v => v.toString(16).padStart(2, "0")).join("")}` })), next: files.transparent ? "Use files.transparent as the image in create_mockup_batch / create_template_mockups with kind \"embroidery\"." : undefined }, shown ? [await thumb(await readFile(shown))] : []);
  });

  tool(server, "generate_seo", "Etsy SEO from the pattern(s): title, description and 13 tags (≤20 chars), using the keyword library. Several patterns = bundle listing SEO.", {
    patterns: z.array(z.string()).min(1).max(20), title: z.string().max(140).optional().describe("Listing name."),
    keywords: z.array(z.string()).default([]).describe("Extra keywords to add to the built-in library."),
  }, async (a, extra) => {
    const patterns = await Promise.all(a.patterns.map(loadPattern));
    if (!writesSeo(shopOf(patterns[0]))) throw new Error(NO_SEO);
    progress(extra)("Writing SEO");
    return ok(await seo(patterns, outDir(a.patterns[0]), a));
  });

  tool(server, "generate_listing_copy", "Short listing title and description for any image (pattern preview, mockup or photo) within character ranges, like the bulk editor.", {
    image: z.string().optional().describe("Image path, URL or data URL."), pattern: z.string().optional().describe("Or a .stitch.json, whose preview is used."),
    name: z.string().default(""), instructions: z.string().default(""), keywords: z.array(z.string()).max(50).default([]),
    title: z.object({ min: z.number().int(), max: z.number().int() }).optional().describe("Title length range (default 55-60)."),
    description: z.object({ min: z.number().int(), max: z.number().int() }).optional().describe("Description length range (default 150-200)."),
    fields: z.array(z.enum(["title", "description"])).default(["title", "description"]),
  }, async (a) => {
    if (!a.image && !a.pattern) throw new Error("Give an image or a pattern.");
    const bytes = a.pattern ? previewBytes(await loadPattern(a.pattern)) : await readSource(a.image!);
    return ok(await api("listing-copy", { image: await jpegUrl(bytes, 1024), name: a.name, instructions: a.instructions, keywords: a.keywords, title: a.title, description: a.description, fields: a.fields }));
  });

  tool(server, "plan_bundle_set", `Plan a matching set of 2-${MAX_SET} designs for one bundle listing (e.g. 30 stamp designs of US cities): bundle name, shared look and a title + scene per design. Returns artworkDesigns (each scene with the shared look added), ready to pass as generate_artwork's designs in one call. Study the inspiration shops first when you can browse (see instructions).`, {
    count: z.number().int().min(2).max(MAX_SET).default(6), idea: z.string().max(600).default("").describe("Theme of the set, e.g. 'vintage postage stamps of US cities'."),
    avoid: z.array(z.string()).default([]).describe("Design titles to avoid."), ...ideaShape,
  }, async (a, extra) => {
    progress(extra)(`Planning a ${a.count}-design bundle`);
    const plan = await api("bundle-designs", { settings: ideaSettings(a), count: a.count, idea: a.idea, avoid: a.avoid }) as { name: string; look: string; designs: { title: string; prompt: string }[] };
    const artworkDesigns = plan.designs.map((d, i) => ({ title: d.title, prompt: setDesignScene(plan, d, i, plan.designs.length) }));
    return ok({ ...plan, artworkDesigns, next: `generate_artwork with designs = artworkDesigns and title = "${plan.name}" (delivery by the user's preference).` });
  });

  tool(server, "create_bundle_images", "The bundle listing photo set (up to 6 square images) for 2-30 designs, with fixed layouts: 1 cover = a row of 2-4 identical oak frames above and below a sage band (navy for Fable & Row) reading \"N in 1\" and the bundle name; 2 = every design in an even gallery wall of identical portrait frames; 3-6 = groups in identical square frames (4×4, 3×3, 2×2, 3×2…), designs not shown yet first. Names the bundle when no title is given. Pick delivery by the user's preference (see delivery). \"agent\": one imageTask per photo (exact prompt, a layout reference with the real designs in place, and the designs in order); YOU generate each image with your own image tool, then save it with save_generated_image. \"prompts\": ONE text file with every photo prompt plus a zip of the reference images, for the user to generate elsewhere.", {
    shop: shopArg,
    delivery,
    designs: z.array(z.object({ pattern: z.string().optional(), image: z.string().optional(), name: z.string().optional() })).min(2).max(30),
    count: z.number().int().min(1).max(6).default(6).describe("Photos to plan, in order: cover, all designs, then groups."),
    title: z.string().max(140).optional().describe("Bundle name shown on the cover (generated when left out)."),
    output: z.string().optional().describe("Folder for the images."),
  }, async (a, extra) => {
    const step = progress(extra), { previews, designs } = await bundleDesigns(a.designs, 768, 88);
    let title = a.title ?? "";
    if (!title) { step("Naming the bundle"); title = (await api("bundle/name", { title: "", designs, count: 1, layouts: [], headline: "", notes: "" })).name; }
    const total = designs.length, art = await Promise.all(previews.map(p => loadImage(Buffer.from(p.split(",")[1], "base64"))));
    // The same bundle (title and size) always gets the same group combinations.
    const plans = planBundleImages(total, a.count, [...title].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) | 0, total));
    const dir = a.output ? path.resolve(a.output) : a.designs[0].pattern ? outDir(a.designs[0].pattern) : designDir(title);
    const imageTasks: ImageTask[] = [], images: Buffer[] = [];
    for (const [i, plan] of plans.entries()) {
      step(`Bundle image task ${i + 1} of ${plans.length}`);
      const references = [{ name: "layout.jpg", dataUrl: await bundleLayoutImage(plan, title, total, art) }, { name: "designs.jpg", dataUrl: await contactSheet(plan.designs.map(d => previews[d - 1])) }];
      const made = await imageTask({ prompt: bundleImagePrompt(plan, title, total), size: "2048x2048", references }, path.join(dir, `${safeFilename(title)}-bundle-${i + 1}-${plan.kind}.jpg`), SAVE_PHOTO);
      imageTasks.push({ ...made.task, designs: plan.designs.map(d => designs[d - 1].name) } as typeof made.task);
      images.push(...await Promise.all(made.images.map(b => thumb(b, 768))));
    }
    if (a.delivery === "prompts") return ok({ title, ...await promptPack(imageTasks, path.join(dir, `${safeFilename(title)}-bundle-photo-prompts.txt`), "photo", plans.map((p, i) => `${title} photo ${i + 1}: ${p.kind}`)) });
    return ok({ title, imageTasks }, images);
  });

  const bundleColors = z.number().int().min(1).max(150).describe("DMC colours. The page offers 6, 8, 12, 16, 24, 32, 46.");
  const bundleSizeArg = z.string().refine(s => BUNDLE_SIZES.some(b => b.id === s) || (/^custom-\d+(\.\d+)?x\d+(\.\d+)?$/.test(s) && s.slice(7).split("x").every(n => +n >= 1 && +n <= 80)), "Unknown size.").describe(`Finished size on 14 count: ${BUNDLE_SIZES.map(b => `${b.id} (${b.label})`).join(", ")}, or custom-WxH in inches (1-80), e.g. custom-7x5.`);
  const bundleDesign = z.object({ pattern: z.string().optional(), image: z.string().optional(), name: z.string().optional() });
  tool(server, "generate_bundle_seo", "Etsy SEO for a bundle listing, like the Bundles page: title, a description that lists every design, and 13 tags, from 2-25 designs (pattern files or images).", {
    shop: shopArg,
    designs: z.array(bundleDesign).min(2).max(25), title: z.string().max(140).default("").describe("Bundle name, if chosen."),
    notes: z.string().max(600).default("").describe("Shop notes, e.g. what the bundle includes."), keywords: z.array(z.string()).max(200).default([]),
    output: z.string().optional().describe("Folder for the SEO text file."),
  }, async (a, extra) => {
    if (!writesSeo(brand().name)) throw new Error(NO_SEO);
    progress(extra)("Writing bundle SEO (1-3 minutes)");
    const { previews, designs, patterns } = await bundleDesigns(a.designs, 512, 82);
    const result = await api("bundle/seo", { title: a.title, designs, facts: patterns.length === designs.length ? bundleFactsFor(patterns) : undefined, count: 1, layouts: [], headline: "", notes: a.notes, previews, keywords: mergeKeywords(DEFAULT_SEO_KEYWORDS, a.keywords) }) as SeoResult;
    const name = safeFilename(a.title || result.title), dir = a.output ? path.resolve(a.output) : a.designs[0].pattern ? outDir(a.designs[0].pattern) : designDir(a.title || result.title);
    return ok({ ...result, file: await save(path.join(dir, `${name}-bundle-etsy-seo.txt`), seoText(result)) });
  });

  tool(server, "package_bundle", "Package a finished bundle as ONE zip: Designs/NN - Name/ (colour PDF and black & white PDF for every design), a numbered transparent preview per design at the zip root (NN - Name.png), Templates/ (the bundle listing images you pass, e.g. 3x3 and 4x4 grids from create_bundle_images, plus the hero image), and a text file with the listing title, description and tags. Without a hero image it renders one: every design's stitched preview in one clean grid (works for any count up to 30).", {
    title: z.string().min(1).max(140).describe("Bundle name, used for the zip and folder names."),
    designs: z.array(z.object({ pattern: z.string().describe(".stitch.json path or URL"), name: z.string().max(120).optional() })).min(2).max(30),
    templates: z.array(z.string()).max(40).default([]).describe("Bundle images (paths or URLs) for the Templates folder."),
    hero: z.string().optional().describe("Main image with every design (path or URL). Omitted: a grid of all design previews is rendered."),
    listing: z.object({ title: z.string().max(200), description: z.string().max(20000), tags: z.array(z.string()).max(30).default([]) }).optional().describe("Listing text (e.g. from generate_bundle_seo)."),
    pdfSettings: pdfShape,
  }, async (a, extra) => {
    // Names inside the zip stay readable for buyers; only characters file systems reject are dropped.
    const nice = (t: string) => t.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "Design";
    const step = progress(extra), name = safeFilename(a.title), root = nice(a.title), dir = path.join(OUT, "bundles", `${name}-${Date.now()}`), entries: { name: string; read: () => Promise<Uint8Array> | Uint8Array }[] = [];
    // PDFs stay on disk until zipped: holding 60 of them (plus zip copies) in memory killed the 2 GB instance.
    const fromDisk = (file: string) => () => readFile(file), inMemory = (data: Uint8Array) => () => data;
    const ext = (src: string, b: Buffer) => (b[0] === 0x89 ? ".png" : b[0] === 0xff ? ".jpg" : b.subarray(8, 12).toString() === "WEBP" ? ".webp" : path.extname(src.split("?")[0]) || ".png");
    const previews: Buffer[] = [];
    for (const [i, d] of a.designs.entries()) {
      const p = await loadPattern(d.pattern), title = nice(d.name || p.title), num = String(i + 1).padStart(2, "0"), folder = `${root}/Designs/${num} - ${title}`;
      step(`PDFs ${i + 1}/${a.designs.length}: ${title}`);
      const [colour, bw] = await pdfs([p], path.join(dir, String(i + 1)), { title, pdfSettings: a.pdfSettings });
      entries.push({ name: `${folder}/${title} - Colour.pdf`, read: fromDisk(colour) }, { name: `${folder}/${title} - Black and White.pdf`, read: fromDisk(bw) });
      const preview = previewBytes(p); previews.push(preview);
      entries.push({ name: `${root}/${num} - ${title}.png`, read: inMemory(preview) }); // previews sit at the bundle root, numbered like the folders
    }
    for (const [i, t] of a.templates.entries()) { const b = await readSource(t); entries.push({ name: `${root}/Templates/${String(i + 1).padStart(2, "0")} - ${nice(path.basename(t.split("?")[0]).replace(/\.[^.]+$/, ""))}${ext(t, b)}`, read: inMemory(b) }); }
    // Hero: the given image, or every preview centred in its own cell of a square grid on Aida-coloured fabric.
    let hero: Buffer;
    if (a.hero) hero = await readSource(a.hero);
    else {
      step("Rendering hero image");
      const size = 3000, { columns, rows } = bundleGrid(previews.length), cell = Math.floor(size / Math.max(columns, rows)), inner = Math.floor(cell * 0.86);
      const left = Math.floor((size - cell * columns) / 2), top = Math.floor((size - cell * rows) / 2);
      const tiles = await Promise.all(previews.map(async (b, i) => {
        const tile = await sharp(b).resize({ width: inner, height: inner, fit: "inside" }).png().toBuffer(), m = await sharp(tile).metadata();
        const row = Math.floor(i / columns), inRow = Math.min(columns, previews.length - row * columns), shift = Math.floor((columns - inRow) * cell / 2); // centre a partial last row
        return { input: tile, left: left + shift + (i % columns) * cell + Math.floor((cell - m.width!) / 2), top: top + Math.floor(i / columns) * cell + Math.floor((cell - m.height!) / 2) };
      }));
      hero = await sharp({ create: { width: size, height: size, channels: 3, background: "#f4f1ea" } }).composite(tiles).jpeg({ quality: 92 }).toBuffer();
    }
    entries.push({ name: `${root}/Templates/00 - ${root} - Hero${a.hero ? ext(a.hero, hero) : ".jpg"}`, read: inMemory(hero) });
    if (a.listing) entries.push({ name: `${root}/${root} - Title, Description and Tags.txt`, read: inMemory(new TextEncoder().encode(`TITLE\n${a.listing.title}\n\nDESCRIPTION\n${a.listing.description}\n\nTAGS\n${a.listing.tags.join(", ")}\n`)) });
    step("Zipping");
    const zip = path.join(dir, `${name}.zip`);
    await mkdir(dir, { recursive: true });
    await pipeline(Readable.from(zipChunks(entries)), createWriteStream(zip));
    const heroFile = await save(path.join(dir, `${name}-hero${a.hero ? ext(a.hero, hero) : ".jpg"}`), hero);
    return ok({ zip, hero: heroFile, designs: a.designs.length, contents: entries.map(e => e.name) }, [await thumb(hero, 640)]);
  });

  tool(server, "set_border", "Editor's Border panel: add a border around a chart, change its style, width, colour or spacing, or take it off (style \"none\"). The chart grows by the border, so nothing is covered. Returns a `border` file: pass it back to change or remove this border later (hand edits inside it are kept), and to paint_pattern / add_text so they leave the border alone. Saves a new version.", {
    pattern: z.string(),
    style: z.enum(["none", ...CROSS_STYLES.map(s => s.id)] as [string, ...string[]]).describe(`none = remove. ${CROSS_STYLES.map(s => `${s.id}: ${s.blurb}`).join("; ")}.`),
    width: z.number().int().min(1).max(20).default(1).describe("Band width in stitches."),
    thread: z.string().default("310").describe("DMC code."),
    space: z.boolean().default(false).describe("Leave space between the border and the design."),
    border: borderArg.describe("The border already on this chart, to replace or remove. Left out: a border is added around everything."),
    saveAs: z.string().optional().describe("Default: a new version beside the original."),
  }, async (a) => {
    let p = await loadPattern(a.pattern);
    if (a.border) p = removeBorder(p, await loadBorder(a.border, p));
    else if (a.style === "none") throw new Error("Pass the `border` file set_border returned, or go back to the version before the border.");
    const made = a.style === "none" ? null : addBorder(p, a.style as CrossStyle, a.width, dmcThread(a.thread), a.space);
    const next = validatePattern(made?.pattern ?? p), file = await savePattern(next, a.saveAs ?? revisionFile(next, a.pattern, "border"));
    const border = made ? await save(`${file.replace(/\.stitch\.json$|\.json$/, "")}.border.json`, JSON.stringify(made.border)) : undefined;
    return patternResult(next, file, { previousFile: a.pattern, border });
  });

  tool(server, "add_text", "Editor's Text tool: write text on a chart in one of the editor's fonts, at a corner, an edge centre, the middle or an exact square. Several lines with \\n. The design stays under the letters. Under 10 squares tall the crisp 5x7 pixel font is used, under 7 the 3x5 one (capitals). Saves a new version.", {
    pattern: z.string(), text: z.string().min(1).max(200),
    font: z.enum(TEXT_FONTS.map(f => f.id) as [string, ...string[]]).default("slab").describe(TEXT_FONTS.map(f => `${f.id}: ${f.label}`).join(", ")),
    height: z.number().int().min(5).max(200).default(5).describe("Capital height in stitches. Editor sizes: 5, 7, 10, 14, 20, 30."),
    thread: z.string().default("310").describe("DMC code."),
    place: z.enum(["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right", "center"]).default("center"),
    at: point.optional().describe("Exact top-left square instead of place."),
    border: borderArg.describe("The border file set_border returned: text goes inside it (in the caption strip of stamp-caption) and never covers it."),
    saveAs: z.string().optional().describe("Default: a new version beside the original."),
  }, async (a) => {
    const p = await loadPattern(a.pattern), border = a.border ? await loadBorder(a.border, p) : null, thread = dmcThread(a.thread);
    const mask = await fontTextMask(a.text, TEXT_FONTS.find(f => f.id === a.font)!, { height: a.height, thickness: 50, letterSpacing: 0, lineSpacing: 2 });
    if (!mask.width || !mask.mask.some(Boolean)) throw new Error("That text has no letters this font can draw.");
    const found = p.palette.findIndex(t => t.code === a.thread && !t.half), palette = found < 0 ? [...p.palette, thread] : p.palette, color = found < 0 ? p.palette.length : found;
    const clip = { w: mask.width, h: mask.height, cells: Array.from(mask.mask, b => (b ? color : -1)) }, [v, h] = a.place.split("-") as ["top" | "bottom", "left" | "center" | "right"];
    const { left, top } = a.at ? { left: a.at[0] - 1, top: a.at[1] - 1 } : a.place === "center" ? { left: Math.floor((p.width - clip.w) / 2), top: Math.floor((p.height - clip.h) / 2) } : textSpot(p, clip, v, h, border);
    if (left < 0 || top < 0 || left + clip.w > p.width || top + clip.h > p.height) throw new Error(`The text is ${clip.w} x ${clip.h} stitches and does not fit there on the ${p.width} x ${p.height} chart. Use a smaller height, more lines, or add room with adjust_pattern_canvas.`);
    const written = { ...p, palette, cells: pasteClip(p.cells, p.width, p.height, clip, left, top, true), testStitched: false };
    const next = validatePattern(border ? lockBorder(written, border) : written), file = await savePattern(next, a.saveAs ?? revisionFile(next, a.pattern, "text"));
    return patternResult(next, file, { previousFile: a.pattern, textArea: { x: left + 1, y: top + 1, w: clip.w, h: clip.h } });
  });

  tool(server, "create_bundle_patterns", "Turn artworks into patterns with the exact settings and conversion of the app's Pattern bundle and Custom orders pages: one set of settings for all (defaults: the Pattern bundle page's), plus an own size or colour count per design. For a custom order pass that page's defaults, stitch_capabilities.patternBundle.orderDefaults. Like that page, name each design \"Cross stitch pattern\" unless the user gives a name (never the file name), and finish with create_pdf once per design with variants [\"colour\"]: a custom order has no black and white PDF. Also makes a numbered preview PNG of each. To rebuild a design with other settings, call it again with that artwork. Edit any result with the pattern tools (settingsUsed and source go into refine_pattern), then call package_pattern_bundle.", {
    designs: z.array(z.object({
      image: z.string().describe("Artwork path, URL or data URL."), name: z.string().trim().min(1).max(60).optional(),
      size: bundleSizeArg.optional(), colors: bundleColors.optional(), widthStitches: z.number().int().min(12).max(MAX_WIDTH).optional().describe("Own width in stitches instead of a size; the height follows the artwork."),
    })).min(1).max(25),
    size: bundleSizeArg.default(BUNDLE_DEFAULTS.size), colors: bundleColors.default(BUNDLE_DEFAULTS.colors),
    sampling: z.enum(["auto", "photo", "artwork"]).default(BUNDLE_DEFAULTS.sampling), colorDistance: z.enum(["oklab", "ciede2000", "bt709", "rgb"]).default("oklab"),
    dithering: z.enum(["none", "classic", "floyd-steinberg", "atkinson", "jarvis", "stucki", "sierra"]).default("none"),
    blendThreads: z.boolean().default(false).describe("\"Blend 2 threads (smoothest)\"."),
    nameDesigns: z.boolean().default(false).describe("\"Name patterns\": AI names each design that has no name (default: the file name)."),
    folder: z.string().max(120).default("bundle").describe("Folder name, e.g. the bundle name."),
  }, async (a, extra) => {
    const step = progress(extra), dir = path.join(OUT, "bundles", `${safeFilename(a.folder)}-patterns-${Date.now()}`), made: Record<string, unknown>[] = [], previews: Buffer[] = [];
    for (const [i, d] of a.designs.entries()) {
      step(`Pattern ${i + 1}/${a.designs.length}`);
      try {
        const bytes = await readSource(d.image), pixels = await pixelsFrom(bytes);
        const settings: BundleSettings = { size: d.size ?? a.size, colors: d.colors ?? a.colors, width: d.widthStitches, sampling: a.sampling, colorDistance: a.colorDistance, dithering: a.dithering, blends: a.blendThreads, blendStrands: a.blendThreads };
        const settingsUsed = bundleConversion(pixels, settings), fileName = /^(data:|https?:)/i.test(d.image) ? "" : path.basename(d.image).replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim().slice(0, 60);
        const p = withDisplay(convertPixels(pixels, settingsUsed, d.name ?? (fileName || `Pattern ${i + 1}`)), settings);
        if (a.nameDesigns && !d.name) p.title = await aiName(p);
        const base = path.join(dir, `${String(i + 1).padStart(2, "0")}-${safeFilename(p.title)}`), preview = previewBytes(p);
        const file = await savePattern(p, `${base}.stitch.json`);
        previews.push(await thumb(preview, 320));
        made.push({ name: p.title, file, preview: await save(`${base}.png`, preview), source: await save(`${base}-source.png`, await sharp(bytes).rotate().png().toBuffer()), settingsUsed, ...info(p) });
      } catch (e) { made.push({ name: d.name ?? `Design ${i + 1}`, error: (e as Error).message }); }
    }
    if (made.every(m => m.error)) throw new Error(made.map(m => `${m.name}: ${m.error}`).join("\n"));
    return ok({ patterns: made }, previews);
  });

  tool(server, "package_pattern_bundle", "Package a cross stitch bundle for Etsy exactly like the app's Pattern bundle page: buyer zips (colour and black & white PDF per design, split into 2 or more zips that each stay under Etsy's 20 MB), your finished photos in Etsy order (the cover gets the shop's heading and INSTANT PDF badge) followed by the 1:1 images of every pattern (tiles, then all together), 5 infographics and the stitch video (every design, up to three of them stitched colour by colour, then the total; needs ffmpeg), and the Etsy SEO text, all in one folder without subfolders. Deliver that folder as it is. Use package_bundle instead for one zip with everything in it.", {
    shop: shopArg,
    designs: z.array(z.object({ pattern: z.string().describe(".stitch.json path or URL"), name: z.string().trim().min(1).max(120).optional() })).min(2).max(25),
    title: z.string().trim().max(140).default("").describe("Bundle name (written by AI when left out)."),
    cover: z.string().optional().describe("Cover photo without text on it (path or URL). Left out: image 01 is drawn from the patterns themselves, in the shop's infographic style."),
    photos: z.array(z.string()).max(20).default([]).describe("Your other listing photos (paths or URLs), in listing order."),
    coverText: z.string().max(200).optional().describe('Cover heading, "\\n" for a new line. Default: "N ● BUNDLE NAME" and "W X H STITCHES" below it ("UP TO" the largest when sizes differ). Only with your own cover photo.'),
    nameDesigns: z.boolean().default(false).describe("AI names every design given without a name, as the page does (default: the pattern's own title)."),
    include: z.array(z.enum(["zips", "photos", "infographics", "video", "seo"])).min(1).default(["zips", "photos", "infographics", "video", "seo"]).describe("What to make. [\"photos\"] = the page's Download cover images: quick, for checking the cover text and photo order. seo takes 1-3 minutes."),
    keywords: z.array(z.string()).max(200).default([]), pdfSettings: pdfShape,
  }, async (a, extra) => {
    const step = progress(extra), numbered = (t: string, i: number) => `${String(i + 1).padStart(2, "0")} ${t}`;
    const makes = (part: (typeof a.include)[number]) => a.include.includes(part);
    const { previews, designs, patterns } = await bundleDesigns(a.designs, 512, 82), list = patterns.map(trimPattern);
    // Photos first: a bad path fails before the slow PDFs and the paid AI calls.
    const shop = brand().name, loaded: { img: Awaited<ReturnType<typeof loadImage>>; i: number }[] = [];
    for (const [i, src] of [a.cover, ...a.photos].entries()) {
      if (!src || !makes("photos")) continue;
      loaded.push({ img: await loadImage(await sharp(await readSource(src)).rotate().png().toBuffer()), i });
    }
    if (a.nameDesigns) for (const [i, p] of list.entries()) {
      if (a.designs[i].name) continue;
      step(`Naming pattern ${i + 1}`);
      list[i] = { ...p, title: designs[i].name = await aiName(p) };
    }
    const pdfFiles: ZipEntry[][] = [];
    if (makes("zips")) for (const [i, p] of list.entries()) {
      step(`PDFs ${i + 1}/${list.length}: ${p.title}`);
      pdfFiles.push((["colour", "bw"] as const).map(variant => ({
        name: pdfFilename({ title: numbered(p.title, i) }, variant),
        data: new Uint8Array(createPatternPdf(p, { ...pdfSettingsFor(p, a.pdfSettings), chartMode: variant }, { title: p.title }).output("arraybuffer")),
      })));
    }
    const zips = pdfFiles.length ? splitDeliverables(pdfFiles) : [], brief = { title: a.title, designs, count: 1, layouts: [], headline: "", notes: "" };
    if (!brief.title) { step("Naming the bundle"); brief.title = (await api("bundle/name", brief)).name; }
    const heading = typedHeading(a.coverText ?? coverHeading(list.length, brief.title, list)), photos: { name: string; data: Uint8Array }[] = [];
    if (makes("photos") && !a.cover) { step("Cover"); photos.push(await autoCover(list, brief.title, shop)); }
    for (const { img, i } of loaded) {
      step(`Listing photo ${i + 1}`);
      const isCover = i === 0;
      const canvas = renderTapestryHero(null, img as unknown as CanvasImageSource & { width: number; height: number }, 2000, !isCover, shop, heading, 4 / 3, photoRatio(img.width, img.height), isCover) as unknown as Canvas;
      photos.push({ name: `${listingPhotoName(i + 1, isCover ? "cover" : "photo")}.jpg`, data: await canvas.encode("jpeg", 92) });
    }
    const slug = safeFilename(brief.title), dir = path.join(OUT, "bundles", `${slug}-${Date.now()}`), notes: string[] = [];
    const buyerZips = [];
    for (const [i, entries] of zips.entries()) {
      const data = await blobBytes(zipFiles(entries));
      buyerZips.push({ file: await save(path.join(dir, `${slug}-part-${i + 1}-of-${zips.length}.zip`), data), megabytes: +(data.length / 1e6).toFixed(1), contents: entries.map(e => e.name) });
    }
    const listingImages = await Promise.all(photos.map(p => save(path.join(dir, p.name), p.data)));
    const first = a.photos.length + 2 + squareCount(list.length);
    if (makes("infographics")) {
      step("Infographics");
      for (const f of await autoSquares(list, brief.title, shop, a.photos.length + 2)) listingImages.push(await save(path.join(dir, f.name), f.data));
      listingImages.push(...await mockups(list[0], dir, undefined, 2000, undefined, "bundle", first));
    }
    let video: string | undefined;
    if (makes("video")) {
      step("Video");
      try {
        video = await stitchClip(list, path.join(dir, `${listingPhotoName(first + LISTING_PHOTO_ORDER.bundle.length, "video")}.mp4`), brief.title, shop);
      } catch (e) { notes.push(`Video was left out: ${(e as Error).message}`); }
    }
    if (zips.length > ETSY_MAX_FILES) notes.push(`Etsy takes ${ETSY_MAX_FILES} files per listing, so ${zips.length} zips won't fit: use fewer or smaller designs.`);
    let seo: (SeoResult & { file: string }) | undefined;
    if (makes("seo") && !writesSeo(shop)) notes.push(NO_SEO);
    else if (makes("seo")) {
      step("Writing bundle SEO (1-3 minutes)");
      // The files above are still worth having without it.
      try {
        const result = await api("bundle/seo", { ...brief, previews, facts: bundleFactsFor(list), aiMockups: Boolean(a.cover), keywords: mergeKeywords(DEFAULT_SEO_KEYWORDS, a.keywords) }) as SeoResult;
        seo = { ...result, file: await save(path.join(dir, `${slug}-etsy-seo.txt`), seoText(result)) };
      } catch (e) { notes.push(`Etsy SEO was left out: ${(e as Error).message}`); }
    }
    return ok({ title: brief.title, ...(HOSTED ? {} : { folder: dir }), buyerZips, listingImages, video, seo, notes }, photos.length ? [await thumb(photos[0].data)] : []);
  });

  tool(server, "check_freshness", "The Ideas page's freshness check: which candidate ideas (or compositions) repeat an earlier design, judged by meaning, against everything this server generated before plus any designs you list.", {
    candidates: z.array(z.object({ title: z.string().max(120), description: z.string().max(500) })).min(1).max(12),
    kind: z.enum(["idea", "composition"]).default("idea"),
    history: z.array(z.object({ title: z.string().max(120), description: z.string().max(500) })).max(200).default([]).describe("Other earlier designs to compare with (e.g. your shop's listings)."),
  }, async (a) => {
    const h = await readHistory(), prior = [...a.history, ...(a.kind === "idea" ? h.ideas : h.concepts)] as Idea[];
    const { repeatedIndices } = await api("ideas/check", { candidates: a.candidates, history: recentHistory(prior), kind: a.kind }) as { repeatedIndices: number[] };
    return ok({ repeated: repeatedIndices.map(i => a.candidates[i]?.title).filter(Boolean), fresh: a.candidates.filter((_, i) => !repeatedIndices.includes(i)).map(c => c.title) });
  });

  tool(server, "bulk_edit_images", "The Bulk editor: frame many images to one ratio (crop to fill or fit on white), place logos or watermarks on every image, optionally write an AI title and description for each, and number them from a start index. Saves the images, a text file per image, listings.csv, listings.txt and a zip.", {
    images: z.array(z.object({ image: z.string().describe("Path, URL or data URL."), name: z.string().optional() })).min(1).max(100),
    ratio: z.enum(RATIOS.map(r => r.id) as [string, ...string[]]).default("original"), fit: z.enum(["cover", "contain"]).default("cover").describe("cover = crop to fill the ratio, contain = fit on white."),
    format: z.enum(["jpeg", "png"]).default("jpeg"),
    logos: z.array(z.object({
      image: z.string(), x: z.number().min(0).max(1).default(0.5).describe("Centre, as a share of the width."), y: z.number().min(0).max(1).default(0.9).describe("Centre, as a share of the height."),
      width: z.number().min(0.01).max(1).default(0.2).describe("Logo width as a share of the image width."), opacity: z.number().min(0).max(1).default(1),
    })).max(10).default([]),
    start: z.number().int().min(0).default(1).describe("Number of the first image (files are named by number)."),
    copy: z.object({
      instructions: z.string().max(2000).default(""), keywords: z.array(z.string()).max(50).default([]),
      title: z.object({ min: z.number().int(), max: z.number().int() }).optional().describe("Default 55-60 characters."),
      description: z.object({ min: z.number().int(), max: z.number().int() }).optional().describe("Default 150-200 characters."),
    }).optional().describe("Write AI listing copy for each image."),
    output: z.string().optional().describe("Folder (default: output folder/bulk/images-<first>-<last>)."),
  }, async (a, extra) => {
    const step = progress(extra), ratio = RATIOS.find(r => r.id === a.ratio)!, ext = a.format === "png" ? "png" : "jpg";
    const dir = a.output ? path.resolve(a.output) : path.join(OUT, "bulk", `images-${itemNumber(a.start, 0)}-${itemNumber(a.start, a.images.length - 1)}`);
    const logos = await Promise.all(a.logos.map(async l => { const img = await loadImage(await readSource(l.image)); return { img, layer: { id: "", src: "", name: "", aspect: img.height / img.width, x: l.x, y: l.y, w: l.width, opacity: l.opacity } }; }));
    const rows: { n: number; file: string; source: string; copy?: Copy; bytes: Buffer }[] = [], notes: string[] = [];
    for (const [i, item] of a.images.entries()) {
      step(`Image ${i + 1} of ${a.images.length}`);
      // Same drawing as the Bulk editor's export: the framed photo, then every logo at its share of the size.
      const img = await loadImage(await readSource(item.image)), f = frame(img.width, img.height, ratio, a.fit);
      const canvas = createCanvas(f.width, f.height), ctx = canvas.getContext("2d");
      if (a.format === "jpeg" || a.fit === "contain") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, f.width, f.height); }
      ctx.drawImage(img, f.sx, f.sy, f.sw, f.sh, f.dx, f.dy, f.dw, f.dh);
      for (const { img: logo, layer } of logos) { const b = layerBox(layer, f.width, f.height); ctx.globalAlpha = layer.opacity; ctx.drawImage(logo, b.x, b.y, b.w, b.h); }
      ctx.globalAlpha = 1;
      const n = itemNumber(a.start, i), bytes = a.format === "png" ? await canvas.encode("png") : await canvas.encode("jpeg", 92);
      rows.push({ n, file: `${n}.${ext}`, source: item.name ?? path.basename(item.image.startsWith("data:") ? `image-${i + 1}` : item.image.split("?")[0]), bytes });
    }
    if (a.copy) {
      // Four at a time, like the editor.
      const copy = a.copy, queue = [...rows];
      await Promise.all(Array.from({ length: 4 }, async () => {
        for (let row = queue.shift(); row; row = queue.shift()) {
          step(`Listing copy #${row.n}`);
          try { row.copy = await api("listing-copy", { image: await jpegUrl(row.bytes, 768), fields: ["title", "description"], name: row.source, instructions: copy.instructions, keywords: copy.keywords, title: copy.title, description: copy.description }) as Copy; }
          catch (e) { notes.push(`#${row.n}: ${(e as Error).message}`); }
        }
      }));
    }
    const files: string[] = [];
    for (const row of rows) {
      files.push(await save(path.join(dir, "images", row.file), row.bytes));
      files.push(await save(path.join(dir, "text", `${row.n}.txt`), listingText(row.n, row.copy)));
    }
    files.push(await save(path.join(dir, "listings.csv"), listingCsv(rows)), await save(path.join(dir, "listings.txt"), rows.map(r => listingText(r.n, r.copy)).join("\n----------\n\n")));
    const zip = await save(path.join(dir, `images-${rows[0].n}-${rows[rows.length - 1].n}.zip`), await blobBytes(zipFiles(await Promise.all(files.map(async f => ({ name: path.relative(dir, f), data: new Uint8Array(await readFile(f)) }))))));
    return ok({ folder: dir, zip, files, listings: rows.map(r => ({ n: r.n, file: r.file, title: r.copy?.title, description: r.copy?.description })), notes }, [await thumb(rows[0].bytes)]);
  });

  const coverTextArg = z.string().max(120).optional().describe('Cover heading, "\\n" for a new line. Default: "PATTERN NAME" and "W X H STITCHES" below it. Only with your own cover photo.');
  const exportShape = {
    cover: z.string().optional().describe("Your own finished photo without text on it (path or URL; single listings): becomes listing image 01, the 3:4 hero cover, instead of the AI hero. Left out (and no aiPhoto): image 01 is drawn from the pattern itself."),
    photos: z.array(z.string()).max(10).default([]).describe("Your other listing photos (paths or URLs), in order, after `cover`: images 02, 03… with the INSTANT PDF badge. Tall photos become 3:4, the rest 1:1."), coverText: coverTextArg,
    title: z.string().max(120).optional().describe("Listing name (default: first pattern's title)."),
    listingType: z.enum(["auto", ...LISTING_KINDS] as ["auto", ...ListingKind[]]).default("auto").describe("Decides the listing photos: single (AI hero + detail when aiPhoto, our mockups and infographics, instant-download guide), bundle (one-zip guide; AI photos via create_bundle_images) or custom (covers first, customer photo = artwork, custom guide, no AI hero). auto = bundle for several patterns, else single."),
    delivery: delivery.describe("How the single-design AI photo gets made. " + delivery.description), aiPhoto: z.boolean().default(false).describe("Also make the first two listing photos with AI (imageTasks / prompts, generated by YOU, never by this server): 01 the in-use hero (styled scene; pass display \"ornament\" for Christmas designs) and 02 a close-up detail of the stitches. Our own images then start at 03. Off by default."), artwork: z.string().optional().describe("Original artwork for the AI photo."),
    display: z.enum(LISTING_DISPLAYS.map(d => d.id) as [ListingDisplay, ...ListingDisplay[]]).default("auto"),
    scenes: z.array(z.enum(MOCKUP_SCENES.map(s => s.id) as [MockupSceneId, ...MockupSceneId[]])).optional(),
    video: z.boolean().default(true).describe("1080×1080 stitch video (the design stitched colour by colour)."), verticalVideo: z.boolean().default(false).describe("9:16 1080×1920 scrolling video (Reels/TikTok). Off by default: listing zips carry only the stitch video."), seo: z.boolean().default(true), keywords: z.array(z.string()).default([]),
    pdfSettings: pdfShape,
    templateId: z.string().optional().describe("Also add mockups from this saved template (list_templates), beside the built-in ones."),
    ratios: templateRatios, platforms: templatePlatforms,
  };
  tool(server, "create_pattern_cover", "The hero cover and other listing photos of a single cross stitch pattern, like the editor's Hero & cover photos panel: the user's own finished photo (e.g. their AI image, no text on it) as a 3:4 JPEG (2000×2667) with the pattern name and size as heading and the shop's INSTANT PDF badge, saved as <name>-01-cover.jpg beside the pattern. Without `photo` the cover is drawn from the pattern itself (solid stitches, any shape) in the shop's infographic style. Also returns `squares`: the 1:1 image of the pattern that export_listing puts after the photos. `photos` become 02, 03… with the badge only (tall ones 3:4, the rest 1:1). export_listing takes the same `cover` and `photos` and puts them first in the listing. Bundles: package_pattern_bundle.", {
    pattern: z.string().describe(".stitch.json path or URL"), photo: z.string().optional().describe("Cover photo path or URL. Left out: drawn from the pattern."), photos: z.array(z.string()).max(10).default([]).describe("Other photos (paths or URLs), in listing order."), coverText: coverTextArg, shop: shopArg,
  }, async a => {
    const p = trimPattern(await loadPattern(a.pattern)), made = await patternCovers(p, [a.photo, ...a.photos], a.coverText, shopOf(p, { shopName: a.shop }));
    const [cover, ...photos] = await Promise.all(made.map(f => save(path.join(outDir(a.pattern), `${safeFilename(p.title)}-${f.name}`), f.data)));
    const squares = await Promise.all((await autoSquares([p], p.title, shopOf(p, { shopName: a.shop }), made.length + 1)).map(f => save(path.join(outDir(a.pattern), `${safeFilename(p.title)}-${f.name}`), f.data)));
    return ok({ cover, photos, squares }, await Promise.all(made.map(f => thumb(f.data))));
  });

  tool(server, "export_listing", "Everything for an Etsy listing in one call, like the editor's 'Download everything': colour + B&W PDFs, all our own mockups and infographics (plus a saved template's mockups when templateId is given), stitch video, 9:16 scrolling video, SEO text, and one zip. No AI image by default; with aiPhoto=true, a single design's first TWO listing photos (01 in-use hero, 02 stitch close-up) come back per delivery: imageTasks YOU generate and save with save_generated_image, or one prompt file for the user (several designs: create_bundle_images). AI steps that fail are skipped and reported.", {
    patterns: z.array(z.string()).min(1).max(25), ...exportShape,
  }, async (a, extra) => { const { result, images } = await exportListing(a.patterns, a, progress(extra)); return ok(result, images); });

  tool(server, "auto_create_listing", "Automatic: idea → concept → artwork imageTask. Give your own idea or let it invent one. Pick delivery by the user's preference (see delivery). It returns the concept and either an imageTask with the server's exact artwork prompt (delivery \"agent\": YOU generate the artwork with your own image tool) or a prompt file for the user (delivery \"prompts\": they generate it and give it back), then continue with the returned create_pattern arguments (and export_listing when export is true). For user review before deliverables use the individual tools, or export=false; never export before requested review.", {
    idea: z.string().max(1500).optional().describe("Your idea in words. Omit to generate one from theme/niche/style."),
    ...ideaShape,
    widthStitches: z.number().int().min(12).optional(), heightStitches: z.number().int().min(12).optional(),
    widthInches: z.number().positive().optional(), heightInches: z.number().positive().optional(),
    finishedSize: z.enum(Object.keys(FINISHED_SIZES) as [keyof typeof FINISHED_SIZES, ...(keyof typeof FINISHED_SIZES)[]]).optional().describe("Editor size preset in inches (5x7, 8x10, 10x14, 12x18) on fabricCount, applied as width x height."),
    targetStitches: z.number().int().min(50).max(MAX_WIDTH * MAX_HEIGHT).optional(), maxStitches: z.number().int().min(50).optional(),
    patternColors: z.number().int().min(1).max(150).optional().describe("Thread colours in the chart (default: the planned colors)."),
    fabricCount: fabricCountShape.optional(),
    export: z.boolean().default(true).describe("False stops after the pattern."),
    ...exportShape,
  }, async (a, extra) => {
    const step = progress(extra), history = await readHistory();
    let idea = a.idea;
    const custom = Boolean(a.idea);
    if (!idea) {
      step("Generating an idea");
      const [first] = (await api("ideas", { ...ideaSettings(a), history: recentHistory(history.ideas), pastTitles: pastTitles(history.ideas) })).ideas as Idea[];
      history.ideas.push({ title: first.title, description: first.description });
      idea = `${first.title}: ${first.description}`;
    }
    step("Developing the concept");
    const concept = await api("concepts", { settings: ideaSettings(a), custom, idea, history: recentHistory(history.concepts) }) as Concept & { inspiration: string };
    history.concepts.push({ title: concept.title, description: concept.composition });
    await writeHistory(history);
    step("Preparing the artwork prompt");
    const response = await api("artwork", { prompt: concept.prompt, layout: concept.layout, title: concept.title, settings: ideaSettings(a) }, true);
    const sized = a.widthStitches || a.heightStitches || a.widthInches || a.heightInches || a.finishedSize || a.targetStitches;
    const createArgs = Object.fromEntries(Object.entries({ title: concept.title, widthStitches: a.widthStitches ?? (sized ? undefined : a.width), heightStitches: a.heightStitches, widthInches: a.widthInches, heightInches: a.heightInches, finishedSize: a.finishedSize, targetStitches: a.targetStitches, maxStitches: a.maxStitches, colors: a.patternColors ?? a.colors, fabricCount: a.fabricCount, pdfSettings: a.pdfSettings }).filter(([, v]) => v !== undefined));
    const artworkFile = path.join(designDir(concept.title), `${safeFilename(concept.title)}-artwork.png`);
    const { task, images } = await imageTask(response, artworkFile, ARTWORK_NEXT(` and these arguments: ${JSON.stringify(createArgs)}`) + (a.export ? " Then export_listing with the new pattern file (artwork = the generated image) for the PDFs, mockups, video, SEO and the AI photo." : ""));
    if (a.delivery === "prompts") return ok({ idea, concept, artwork: await promptPack([task], artworkFile.replace(/\.png$/, "-prompt.txt"), "artwork", [concept.title]), createPatternArguments: createArgs });
    return ok({ idea, concept, imageTask: task, createPatternArguments: createArgs }, images);
  });

  tool(server, "import_designs", "Bring back images the user generated elsewhere (after delivery \"prompts\"): ONE zip of transparent designs or listing photos, and/or single images. Saves every image in file-name order (01, 02…) and returns them, ready for create_pattern (designs) or save_generated_image (listing photos, by their saveAs).", {
    zip: z.string().optional().describe("The zip: path, https URL or data URL (hosted: PUT it to this MCP URL first to get a URL)."),
    images: z.array(z.string()).max(60).default([]).describe("Single images: path, URL or data URL."),
    name: z.string().max(120).default("imported-designs").describe("Folder name, e.g. the bundle name."),
  }, async (a, extra) => {
    if (!a.zip && !a.images.length) throw new Error("Give a zip or images.");
    progress(extra)("Importing images");
    const fromZip = a.zip ? (await unzipFiles(await readZip(a.zip))).filter(f => /\.(png|jpe?g|webp|avif)$/i.test(f.name)).sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true })) : [];
    const sources = [...fromZip.map(f => ({ name: path.basename(f.name), bytes: Buffer.from(f.data) })), ...await Promise.all(a.images.map(async (src, i) => ({ name: src.startsWith("data:") ? `image-${i + 1}` : path.basename(src.split("?")[0]), bytes: await readSource(src) })))];
    if (!sources.length) throw new Error("No PNG, JPG, WebP or AVIF images found.");
    if (sources.length > 60) throw new Error("At most 60 images at once.");
    const dir = path.join(designDir(a.name), `imported-${Date.now()}`);
    const imported = await Promise.all(sources.map(async (src, i) => {
      const meta = await sharp(src.bytes).metadata().catch(() => { throw new Error(`${src.name} is not a readable image.`); });
      const stem = src.name.replace(/\.[^.]+$/, ""), ext = meta.format === "jpeg" ? "jpg" : meta.format === "heif" ? "avif" : meta.format;
      const image = await save(path.join(dir, `${String(i + 1).padStart(2, "0")}-${safeFilename(stem)}.${ext}`), src.bytes);
      return { name: stem.replace(/^\d+[-_ .]*/, "").replace(/[-_]+/g, " ").trim() || `Design ${i + 1}`, file: src.name, image, width: meta.width, height: meta.height, transparent: Boolean(meta.hasAlpha) };
    }));
    return ok({ count: imported.length, images: imported, next: "Designs: create_pattern for each image with the user's size and colour choices (removeBackground: true for any with transparent false), then preview_pattern. Listing photos: save_generated_image for each with the saveAs of the prompt it came from (matching \"Save as\" names)." }, await Promise.all(imported.slice(0, 8).map(async d => thumb(await readFile(d.image), 320))));
  });

  tool(server, "save_generated_image", "Save a listing photo (generated by you for an imageTask, or by the user from a prompt file) from create_ai_photo, create_bundle_images or export_listing at its saveAs, finished like the server's listing photos (2000×2000 JPEG; a .png saveAs keeps PNG with transparency). Artwork tasks go straight to create_pattern instead.", {
    image: z.string().describe("Your generated image: path, http(s) URL or data URL."),
    saveAs: z.string().describe("The imageTask's saveAs."),
  }, async ({ image, saveAs }) => {
    const bytes = await readSource(image), target = path.resolve(saveAs);
    // Hosted: only the scratch output folder is writable and published.
    const file = HOSTED && !target.startsWith(OUT + path.sep) ? path.join(OUT, path.basename(target)) : target;
    const out = /\.png$/i.test(file) ? await sharp(bytes).png().toBuffer() : await sharp(bytes).resize(2000, 2000).jpeg({ quality: 92 }).toBuffer();
    return ok({ file: await save(file, out) }, [await thumb(out)]);
  });

  registerFiletTools({ tool: (name, description, shape, run) => tool(server, name, description, shape, args => run(args)), ok, thumb, readSource, pixelsFrom, save, out: OUT, recordVideo });
  registerTapestryTools({ tool: (name, description, shape, run) => tool(server, name, description, shape, args => run(args)), ok, thumb, readSource, pixelsFrom, save, out: OUT, recordVideo });
  return server;
}

// The HTTP face (local --http and the hosted /api/mcp route). Serves both the 2026-07-28 protocol and 2025-era
// clients (stateless fallback). The token is accepted as a Bearer header or ?token=, for agents that only take a URL.
// PUT an image's raw bytes to the MCP URL (same token): stored on R2, answered with { url } to pass to any image
// input. A hosted agent's own files (generated images, design previews) reach the server this way, since an image
// can't fit in a tool call. Vercel caps request bodies at about 4.5 MB.
const UPLOAD_LIMIT = 4_400_000;
async function upload(request: Request) {
  const bytes = Buffer.from(await request.arrayBuffer());
  if (!bytes.length || bytes.length > UPLOAD_LIMIT) return Response.json({ error: "Send one image or zip of at most 4.4 MB (convert images to JPEG first; split big zips)." }, { status: 413 });
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return Response.json({ url: (await put(`${TEMP}uploads/agent/${randomUUID()}.zip`, bytes, { contentType: "application/zip" })).url });
  const format = await sharp(bytes).metadata().then(m => m.format, () => undefined);
  if (!format || !["jpeg", "png", "webp", "avif", "gif"].includes(format)) return Response.json({ error: "Not an image (PNG, JPG, WebP, AVIF or GIF) or a zip." }, { status: 415 });
  const stored = await put(`${TEMP}uploads/agent/${randomUUID()}.${format === "jpeg" ? "jpg" : format}`, bytes, { contentType: `image/${format}` });
  return Response.json({ url: stored.url });
}

// Authentication happens before this: the hosted route checks the user's agent token; local mode is this machine only.
export function mcpFetch() {
  const mcp = createMcpHandler(createMcpServer, { onerror: error => console.error(error) });
  return (request: Request) => {
    patchFetch();
    // Canvas globals exist only while an MCP request runs (node-env.ts), so pages rendered by the same process stay safe.
    return withCanvasGlobals(() => request.method === "PUT" ? upload(request) : mcp.fetch(request));
  };
}

async function main() {
  // Running locally there is no account: tools act as a local user (templates under app/templates/<id>/), uncharged.
  const local = { id: process.env.STITCH_MCP_USER || "local", plan: "pro", local: true };
  if (!process.argv.includes("--http")) {
    runAs(local, () => serveStdio(createMcpServer, { onerror: error => console.error(error) }));
    return;
  }
  // Stateless streamable HTTP on this machine only. Remote agents use the hosted /api/mcp with a personal agent token.
  const port = Number(process.env.STITCH_MCP_PORT || 3333), host = "127.0.0.1";
  const mcp = mcpFetch();
  const node = toNodeHandler({ fetch: (request: Request) => new URL(request.url).pathname === "/mcp" ? runAs(local, () => mcp(request)) : Promise.resolve(new Response(null, { status: 404 })) });
  createHttpServer((req, res) => void node(req, res)).listen(port, host, () => console.error(`SoraStitch MCP on http://${host}:${port}/mcp`));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().catch(error => { console.error(error); process.exit(1); });
