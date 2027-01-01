// The MCP server end to end through a real MCP client: every local (non-OpenAI) tool on the example goose.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import "../mcp/node-env.ts";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { Pattern } from "../lib/types.ts";

process.env.STITCH_MCP_OUTPUT = await mkdtemp(path.join(tmpdir(), "stitch-mcp-"));
const { createMcpServer } = await import("../mcp/server.ts");
const handler = createMcpHandler(createMcpServer);
const client = new Client({ name: "test", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL("http://local/mcp"), { fetch: (url, init) => handler.fetch(new Request(url, init)) }));

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { type: string; text?: string }[] };
  assert.ok(!result.isError, `${name}: ${result.content[0]?.text}`);
  return JSON.parse(result.content[0].text!);
}

test("lists every tool and its options", async () => {
  const { tools } = await client.listTools();
  for (const name of ["stitch_capabilities", "create_pattern", "preview_pattern", "edit_pattern", "create_pdf", "create_mockups", "create_video", "create_vertical_video", "create_embroidery_media", "export_listing", "auto_create_listing", "generate_ideas", "generate_seo", "upload_template", "list_templates", "create_template_mockups", "update_template_crops", "delete_template", "detect_template_areas", "view_template", "update_template", "create_mockup_batch"]) assert.ok(tools.some(t => t.name === name), name);
  const caps = await call("stitch_capabilities");
  assert.equal(caps.inspirationShops.length, 11);
  assert.ok(caps.styles.length > 10 && caps.mockupScenes.length === 26 && ["hand-oak", "hand-rustic-sleeve", "hand-oak-clean", "cover-photo", "cover-made-from", "cover-personalize", "info-preview", "info-sizes", "info-included", "info-chart-styles", "info-order", "info-order-download", "info-order-bundle"].every(id => caps.mockupScenes.some((m: { id: string }) => m.id === id)) && caps.fabricCounts.includes(14));
  for (const name of ["view_artwork", "pick_pattern_colors", "refine_pattern", "diagnose_pattern", "adjust_pattern_canvas", "edit_pattern", "paint_pattern", "resize_pattern", "find_threads", "view_pattern", "compare_to_source", "preview_pattern"]) {
    assert.ok(tools.some(t => t.name === name), name);
    assert.ok(caps.editing.refinementTools.includes(name), name);
  }
  const create = tools.find(t => t.name === "create_pattern")!.inputSchema.properties!;
  const refine = tools.find(t => t.name === "refine_pattern")!.inputSchema.properties!.settings as { properties: Record<string, unknown> };
  for (const key of ["colors", "autoColors", "removeBackground", "crop", "fit", "cropX", "cropY", "coverage", "safeAreas", "outlineBoost", "sampling", "colorDistance", "dithering", "ditherStrength", "photoChroma", "lockedColors", "excludedColors", "inventory"]) {
    assert.ok(key in create && key in refine.properties, `${key} must be exposed for both creation and refinement`);
  }
});

test("stitched-image tools take a stitchStyle (solid default, gaps, classic)", async () => {
  const { tools } = await client.listTools();
  const caps = await call("stitch_capabilities");
  assert.equal(caps.stitchStyles.default, "solid");
  assert.deepEqual(caps.stitchStyles.options.map((o: { id: string }) => o.id), ["gaps", "solid", "classic"]);
  for (const name of caps.stitchStyles.tools) {
    const tool = tools.find(t => t.name === name);
    assert.ok(tool, `${name} is a real tool`);
    assert.deepEqual((tool!.inputSchema.properties!.stitchStyle as { enum: string[] }).enum, ["gaps", "solid", "classic"], name);
  }
  assert.ok(!("stitchStyle" in tools.find(t => t.name === "generate_ideas")!.inputSchema.properties!));
});

test("source viewing returns real PNG pixels, source crops and colour-picker samples", async () => {
  const sharp = (await import("sharp")).default;
  const raw = Buffer.from([255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255, 255, 0, 255, 0, 255]);
  const png = await sharp(raw, { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer();
  const image = "data:image/png;base64," + png.toString("base64");
  const result = await client.callTool({ name: "view_artwork", arguments: { image, points: [[1, 1], [2, 1]] } });
  assert.ok(!result.isError);
  const text = result.content.find(c => c.type === "text"), visual = result.content.find(c => c.type === "image");
  assert.ok(text?.type === "text" && visual?.type === "image");
  const data = JSON.parse(text.text);
  assert.deepEqual(data.source, { width: 2, height: 2, transparency: { transparentPixels: 1, partiallyTransparentPixels: 0, opaquePixels: 3, hasTransparency: true } });
  assert.deepEqual([data.samples[0].rgb, data.samples[0].alpha, data.samples[0].hex], [[255, 0, 0], 255, "#ff0000"]);
  assert.equal(data.samples[1].nearestThread, null);
  assert.equal(visual.mimeType, "image/png");
  assert.ok((await sharp(Buffer.from(visual.data, "base64")).raw().toBuffer()).equals(raw));
  const crop = await client.callTool({ name: "view_artwork", arguments: { image, area: { x: 2, y: 2, w: 1, h: 1 }, points: [[1, 1]] } });
  assert.ok(!crop.isError);
  const cropped = crop.content.find(c => c.type === "image");
  assert.ok(cropped?.type === "image");
  const pixel = await sharp(Buffer.from(cropped.data, "base64")).resize(1, 1).raw().toBuffer();
  assert.deepEqual([...pixel], [0, 255, 0, 255]);
  const invalid = await client.callTool({ name: "view_artwork", arguments: { image, area: { x: 2, y: 2, w: 2, h: 2 } } });
  assert.equal(invalid.isError, true);
});

test("transparent source stays unstitched while intentional white fills remain real stitches", async () => {
  const sharp = (await import("sharp")).default;
  const { previewPng } = await import("../lib/render.ts");
  const raw = Buffer.alloc(28 * 28 * 4);
  for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
    const inside = x >= 7 && x < 21 && y >= 7 && y < 21;
    const dark = inside && x >= 11 && x < 14 && y >= 11 && y < 17;
    // Invisible white RGB must not turn into white stitches. Subject opacity also matches partial-alpha PNGs.
    raw.set([dark ? 0 : 255, dark ? 0 : 255, dark ? 0 : 255, inside ? 253 : 0], (y * 28 + x) * 4);
  }
  const png = await sharp(raw, { raw: { width: 28, height: 28, channels: 4 } }).png().toBuffer();
  const made = await call("create_pattern", { image: "data:image/png;base64," + png.toString("base64"), title: "Transparency regression", widthInches: 10, heightInches: 14, fabricCount: 14, autoRefine: false, colors: 2, autoColors: false, dithering: "none", removeBackground: false });
  assert.equal(made.sourceTransparency.hasTransparency, true);
  assert.equal(made.sourceTransparency.opaquePixels, 0);
  assert.equal(made.sourceTransparency.partiallyTransparentPixels, 14 * 14);
  assert.deepEqual([made.gridCells, made.stitches, made.blankCells], [140 * 196, 70 * 70, 140 * 196 - 70 * 70]);
  const p: Pattern = JSON.parse(await readFile(made.file, "utf8"));
  const pick = await call("pick_pattern_colors", { pattern: made.file, points: [[1, 1], [40, 70]] });
  assert.equal(pick.samples[0].thread, null);
  assert.ok(pick.samples[1].thread.rgb.every((v: number) => v > 220), "intentional white subject fill must survive");
  const transparent = await call("preview_pattern", { pattern: made.file });
  const chart = await call("preview_pattern", { pattern: made.file, framing: "chart" });
  assert.deepEqual([transparent.background, transparent.displayBackgroundCountsAsStitches, transparent.stitches, transparent.blankCells], ["transparent", false, made.stitches, made.blankCells]);
  assert.equal(chart.background, "white fabric display only");
  assert.deepEqual([chart.stitches, chart.blankCells], [made.stitches, made.blankCells]);
  assert.ok((await readFile(transparent.preview)).equals(Buffer.from(previewPng(p).split(",")[1], "base64")), "final transparent export must match browser bytes");
  assert.deepEqual(JSON.parse(await readFile(made.file, "utf8")), p, "previewing must never create background stitches");
  const caps = await call("stitch_capabilities");
  assert.match(caps.visualRefinementWorkflow.referenceFidelity, /recreate\/retype/);
  assert.match(caps.visualRefinementWorkflow.steps.at(-1), /framing=design/);
});

test("displayIn sizes like the editor's frame/hoop buttons (width x height) and edit_pattern merges rare colours", async () => {
  const sharp = (await import("sharp")).default;
  const raw = Buffer.alloc(20 * 20 * 4);
  for (let i = 0; i < 400; i++) raw.set(i === 0 ? [200, 30, 30, 255] : [20, 40, 160, 255], i * 4);
  const image = "data:image/png;base64," + (await sharp(raw, { raw: { width: 20, height: 20, channels: 4 } }).png().toBuffer()).toString("base64");
  const base = { image, autoRefine: false, colors: 2, autoColors: false, dithering: "none", removeBackground: false, fabricCount: 14 };
  const frame = await call("create_pattern", { ...base, displayIn: { kind: "frame", width: 5, height: 7 } });
  assert.deepEqual([frame.chartWidth, frame.chartHeight], [63, 91], "5x7 frame = 4.5 x 6.5 in = 63 x 91 on 14 ct");
  const metric = await call("create_pattern", { ...base, displayIn: { kind: "frame", width: 30 / 2.54, height: 30 / 2.54 }, pdfSettings: { units: "cm" } });
  const saved: Pattern = JSON.parse(await readFile(metric.file, "utf8"));
  assert.deepEqual([metric.chartWidth, saved.pdfSettings?.units, saved.pdfSettings?.display?.kind], [158, "cm", "frame"], "a 30 x 30 cm frame keeps its unit for the PDF");
  const hoop = await call("create_pattern", { ...base, displayIn: { kind: "hoop", width: 8 } });
  assert.deepEqual([hoop.chartWidth, hoop.chartHeight], [98, 98], "8-inch hoop = 7 x 7 in");
  const edited = await call("edit_pattern", { pattern: frame.file, mergeRareColors: 30 });
  const p: Pattern = JSON.parse(await readFile(edited.file, "utf8")), counts = new Map<number, number>();
  for (const c of p.cells) if (c >= 0) counts.set(c, (counts.get(c) ?? 0) + 1);
  assert.ok([...counts.values()].every(n => n >= 30), "no colour under 30 stitches after merging");
});

test("10 x 14 on 14-count supports visual inspection, precise edits and accurate previews without final deliverables", async () => {
  const sharp = (await import("sharp")).default;
  const { renderPatternStitchCanvas } = await import("../lib/stitch-texture.ts");
  const { trimPattern } = await import("../lib/pattern.ts");
  const caps = await call("stitch_capabilities");
  assert.deepEqual(caps.visualRefinementWorkflow.sizingExample.expectedChart, { width: 140, height: 196 });
  assert.match(caps.visualRefinementWorkflow.steps.at(-1), /wait for feedback/);
  const made = await call("create_pattern", { image: "public/example-goose.png", title: "Review before deliverables", ...caps.visualRefinementWorkflow.sizingExample.createPattern });
  assert.deepEqual([made.chartWidth, made.chartHeight, made.chartInches, made.fabricCount], [140, 196, { width: 10, height: 14 }, 14]);
  const auto = await call("refine_pattern", { pattern: made.file, image: made.source, settings: made.settingsUsed, maxStitches: 50 });
  assert.deepEqual([auto.chartWidth, auto.chartHeight, auto.chartInches], [140, 196, { width: 10, height: 14 }], "automatic cleanup must preserve the requested physical size");
  assert.equal(auto.budgetMet, false);
  const before = await readFile(made.file);
  const reference = await client.callTool({ name: "view_artwork", arguments: { image: made.source } });
  assert.ok(!reference.isError && reference.content.some(c => c.type === "image"));
  const painted = await call("paint_pattern", { pattern: made.file, edits: [{ op: "rect", thread: "666", area: { x: 10, y: 10, w: 3, h: 3 } }] });
  const picked = await call("pick_pattern_colors", { pattern: painted.file, points: [[10, 10], [1, 1]] });
  assert.equal(picked.samples[0].thread.code, "666");
  assert.equal(picked.samples[1].thread, null);
  const badPick = await client.callTool({ name: "pick_pattern_colors", arguments: { pattern: painted.file, points: [[141, 1]] } });
  assert.equal(badPick.isError, true);
  const closeup = await client.callTool({ name: "view_pattern", arguments: { pattern: painted.file, area: { x: 10, y: 10, w: 5, h: 5 }, mode: "stitches" } });
  assert.ok(!closeup.isError && closeup.content.some(c => c.type === "image" && c.mimeType === "image/png"));
  const comparison = await client.callTool({ name: "compare_to_source", arguments: { pattern: painted.file, image: made.source } });
  assert.ok(!comparison.isError && comparison.content.some(c => c.type === "image" && c.mimeType === "image/png"));
  const result = await client.callTool({ name: "preview_pattern", arguments: { pattern: painted.file, framing: "chart" } });
  const text = result.content.find(c => c.type === "text"), visual = result.content.find(c => c.type === "image");
  assert.ok(!result.isError && text?.type === "text" && visual?.type === "image");
  const preview = JSON.parse(text.text), bytes = Buffer.from(visual.data, "base64");
  assert.deepEqual([preview.framing, preview.chartWidth, preview.chartHeight, preview.chartInches], ["chart", 140, 196, { width: 10, height: 14 }]);
  const p = trimPattern(JSON.parse(await readFile(painted.file, "utf8")) as Pattern);
  const expected = renderPatternStitchCanvas(p, p.palette.map(t => t.rgb as [number, number, number]), Math.min(28, 1600 / Math.max(p.width, p.height))).toDataURL("image/png");
  assert.ok(bytes.equals(Buffer.from(expected.split(",")[1], "base64")), "must render current editable stitches with the whole canvas");
  const small = (style: "solid" | "gaps", closeUp?: boolean) => renderPatternStitchCanvas({ ...p, width: 1, height: 1, cells: [0] }, [[200, 30, 40]], 12, true, style, closeUp).toDataURL("image/png");
  assert.equal(small("solid"), small("solid", true), "small solid stitches use the close-up stitch");
  assert.equal(small("gaps"), small("gaps", false), "other styles keep their own small stitch");
  assert.notEqual(small("solid"), small("solid", false));
  assert.ok(bytes.equals(await readFile(preview.preview)));
  const meta = await sharp(bytes).metadata();
  assert.ok(Math.abs(meta.width! / meta.height! - 10 / 14) < .001);
  assert.ok((await readFile(made.file)).equals(before));
  assert.equal(made.delivered, undefined);
  assert.ok((await readdir(path.dirname(made.file))).every(f => /\.(stitch\.json|png)$/.test(f)), "review phase must not generate final deliverables");
});

test("refinement applies editor settings exactly, preserves project metadata and saves an undo version", async () => {
  const { convertPixels } = await import("../lib/pattern.ts");
  const { EDITOR_SETTINGS: DEFAULT_SETTINGS } = await import("../lib/types.ts");
  const sharp = (await import("sharp")).default;
  const made = await call("create_pattern", { image: "public/example-goose.png", title: "Refinement", widthStitches: 40 });
  const meta = await call("edit_pattern", { pattern: made.file, notes: "Keep my project notes", fabricCount: 18, strands: 3, testStitched: true, pdfSettings: { paperSize: "letter" } });
  const before = await readFile(meta.file);
  const settings = { ...DEFAULT_SETTINGS, width: 48, height: 60, colors: 5, autoColors: false, removeBackground: true, coverage: .3, safeAreas: [{ x: .25, y: .25, width: .5, height: .5, coverage: .08 }], dithering: "none" as const, lockedColors: ["310"], excludedColors: ["666"] };
  const result = await call("refine_pattern", { pattern: meta.file, image: made.source, autoRefine: false, settings });
  const p: Pattern = JSON.parse(await readFile(result.file, "utf8"));
  const { data, info } = await sharp(made.source).rotate().toColorspace("srgb").resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const expected = convertPixels({ width: info.width, height: info.height, data: new Uint8ClampedArray(data) }, settings, p.title);
  assert.deepEqual(p.cells, expected.cells);
  assert.deepEqual(p.palette, expected.palette);
  assert.deepEqual([p.notes, p.fabricCount, p.strands, p.pdfSettings?.paperSize, p.testStitched], ["Keep my project notes", 18, 3, "letter", false]);
  assert.deepEqual(result.settingsUsed.safeAreas, settings.safeAreas);
  assert.equal(result.previousFile, meta.file);
  assert.notEqual(result.file, meta.file);
  assert.ok((await readFile(meta.file)).equals(before));
  assert.ok((await stat(result.source)).size > 0);
  const cleared = await call("refine_pattern", { pattern: result.file, image: result.source, autoRefine: false, settings: { ...result.settingsUsed, height: null, safeAreas: [] } });
  assert.deepEqual(cleared.settingsUsed.safeAreas, []);
  assert.equal(cleared.settingsUsed.height, undefined);
  const invalid = await client.callTool({ name: "refine_pattern", arguments: { pattern: meta.file, image: made.source, settings: { coverage: 2 } } });
  assert.equal(invalid.isError, true);
  assert.ok((await readFile(meta.file)).equals(before));
});

test("Auto refine matches the editor and reports when a fixed canvas exceeds the budget", async () => {
  const { analyzeArtwork, refinedSettings, convertWithinBudget } = await import("../lib/auto-refine.ts");
  const { convertPixels } = await import("../lib/pattern.ts");
  const sharp = (await import("sharp")).default;
  const made = await call("create_pattern", { image: "public/example-goose.png", title: "Auto refinement", widthStitches: 40 });
  const { data, info } = await sharp(made.source).rotate().toColorspace("srgb").resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const pixels = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
  const expected = await convertWithinBudget(pixels, refinedSettings(analyzeArtwork(pixels), made.settingsUsed), "Auto refinement", async (px, settings, title) => convertPixels(px, settings, title), 500);
  const refined = await call("refine_pattern", { pattern: made.file, image: made.source, settings: made.settingsUsed, preserveSize: false, maxStitches: 500 });
  const p: Pattern = JSON.parse(await readFile(refined.file, "utf8"));
  assert.deepEqual(p.cells, expected.pattern.cells);
  assert.deepEqual(refined.settingsUsed, JSON.parse(JSON.stringify(expected.settings)));
  assert.equal(refined.budgetMet, refined.stitches <= 500);
  const fixed = await call("refine_pattern", { pattern: made.file, image: made.source, autoRefine: false, settings: { ...made.settingsUsed, width: 100, height: 120 }, maxStitches: 50 });
  assert.deepEqual([fixed.gridWidth, fixed.gridHeight, fixed.budgetMet], [100, 120, false]);
});

test("diagnostics locate exact problem stitches and canvas adjustment preserves stitches and chart bounds", async () => {
  const { DMC } = await import("../lib/pattern.ts");
  const file = path.join(process.env.STITCH_MCP_OUTPUT!, "diagnostic.stitch.json");
  const p: Pattern = { version: 1, title: "Diagnostic", width: 6, height: 4, cells: [0, 0, -1, -1, -1, 1, 0, 0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 1, -1, -1, -1, -1, -1], palette: [DMC.find(t => t.code === "310")!, DMC.find(t => t.code === "666")!], fabricCount: 14, strands: 2, notes: "", testStitched: true, canvas: { left: 0, top: 0, width: 6, height: 4 } };
  await writeFile(file, JSON.stringify(p));
  const diag = await call("diagnose_pattern", { pattern: file, limit: 1, rareThreadMax: 2 });
  assert.deepEqual(diag.isolated, { total: 2, offset: 0, locations: [{ column: 6, row: 1, thread: "666" }], nextOffset: 1 });
  const next = await call("diagnose_pattern", { pattern: file, limit: 1, offset: diag.isolated.nextOffset });
  assert.deepEqual(next.isolated.locations, [{ column: 1, row: 4, thread: "666" }]);
  assert.equal(next.isolated.nextOffset, null);
  assert.deepEqual(diag.rareThreads, [{ code: "666", stitches: 2, locations: [{ column: 6, row: 1, thread: "666" }, { column: 1, row: 4, thread: "666" }] }]);
  const padded = await call("adjust_pattern_canvas", { pattern: file, padding: 3 });
  assert.deepEqual([padded.gridWidth, padded.gridHeight, padded.stitches, padded.chartWidth, padded.chartHeight], [12, 10, 6, 6, 4]);
  assert.equal(padded.previousFile, file);
  const trim = await call("adjust_pattern_canvas", { pattern: padded.file, trim: true });
  const trimmed: Pattern = JSON.parse(await readFile(trim.file, "utf8"));
  assert.deepEqual(trimmed, p);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), p);
  const invalid = await client.callTool({ name: "adjust_pattern_canvas", arguments: { pattern: file } });
  assert.equal(invalid.isError, true);
});

test("erasing all stitches remains an editable version and repeated edits and resizes keep earlier files", async () => {
  const made = await call("create_pattern", { image: "public/example-goose.png", title: "Undo versions", widthStitches: 40 });
  const original = await readFile(made.file);
  const first = await call("edit_pattern", { pattern: made.file, notes: "first" });
  const second = await call("edit_pattern", { pattern: made.file, notes: "second" });
  assert.notEqual(first.file, second.file);
  const resize1 = await call("resize_pattern", { pattern: first.file, widthStitches: 35 });
  const resize2 = await call("resize_pattern", { pattern: first.file, widthStitches: 35 });
  assert.notEqual(resize1.file, resize2.file);
  assert.ok((await readFile(made.file)).equals(original));
  const cleared = await call("paint_pattern", { pattern: second.file, edits: [{ op: "rect", thread: null, area: { x: 1, y: 1, w: second.gridWidth, h: second.gridHeight } }] });
  assert.equal(cleared.stitches, 0);
  assert.equal(cleared.preview, null);
  assert.equal((await call("pattern_info", { pattern: cleared.file })).stitches, 0);
  const restored = await call("paint_pattern", { pattern: cleared.file, edits: [{ op: "paint", thread: "310", points: [[1, 1]] }] });
  assert.equal(restored.stitches, 1);
  assert.ok(restored.preview);
  const unchanged = await call("edit_pattern", { pattern: restored.file, replaceThreads: [{ from: "310", to: "310" }] });
  assert.equal(unchanged.stitches, restored.stitches);
  assert.deepEqual((JSON.parse(await readFile(unchanged.file, "utf8")) as Pattern).cells, (JSON.parse(await readFile(restored.file, "utf8")) as Pattern).cells);
});

test("preview_pattern returns the full transparent stitched PNG as native MCP image content", async () => {
  const sharp = (await import("sharp")).default;
  const { previewPng } = await import("../lib/render.ts");
  const made = await call("create_pattern", { image: "public/example-goose.png", title: "Goose preview", widthStitches: 40 });
  const edited = await call("paint_pattern", { pattern: made.file, edits: [{ op: "rect", thread: "666", area: { x: 1, y: 1, w: 3, h: 3 } }] });
  for (const file of [made.file, edited.file]) {
    const result = await client.callTool({ name: "preview_pattern", arguments: { pattern: file } });
    assert.ok(!result.isError);
    const text = result.content.find(c => c.type === "text");
    const image = result.content.find(c => c.type === "image");
    assert.ok(text?.type === "text" && image?.type === "image");
    const preview = JSON.parse(text.text), bytes = Buffer.from(image.data, "base64");
    const expected = previewPng(JSON.parse(await readFile(file, "utf8")));
    assert.equal(image.mimeType, "image/png");
    assert.ok(bytes.equals(Buffer.from(expected.split(",")[1], "base64")));
    assert.ok(bytes.equals(await readFile(preview.preview)));
    const meta = await sharp(bytes).metadata();
    assert.deepEqual([preview.width, preview.height, preview.mimeType], [meta.width, meta.height, "image/png"]);
    assert.ok(Math.max(meta.width!, meta.height!) > 640, "must not return the inspection thumbnail");
    assert.equal(meta.hasAlpha, true);
  }
  const missing = await client.callTool({ name: "preview_pattern", arguments: { pattern: path.join(process.env.STITCH_MCP_OUTPUT!, "missing.stitch.json") } });
  assert.equal(missing.isError, true);
  assert.ok(missing.content.every(c => c.type === "text"));
});

test("converts to an exact stitch count, a physical size and a colour limit, then edits, prints and mocks up", async () => {
  const target = await call("create_pattern", { image: "public/example-goose.png", title: "Goose target", targetStitches: 3000 });
  assert.ok(Math.abs(target.stitches - 3000) <= 3000 * 0.05, `got ${target.stitches} stitches`);

  const inches = await call("create_pattern", { image: "public/example-goose.png", title: "Goose inches", widthInches: 5, fabricCount: 18, colors: 4 });
  assert.equal(inches.gridWidth, 90);
  assert.ok(inches.colours <= 4);
  assert.equal(inches.fabricCount, 18);

  const capped = await call("create_pattern", { image: "public/example-goose.png", title: "Goose capped", widthStitches: 200, maxStitches: 1500 });
  assert.ok(capped.stitches <= 1500);

  const from = inches.threads[0].code, to = from === "310" ? "666" : "310";
  const edited = await call("edit_pattern", { pattern: inches.file, replaceThreads: [{ from, to }], removeIsolated: true, title: "Goose recoloured" });
  assert.ok(edited.threads.some((t: { code: string }) => t.code === to) && !edited.threads.some((t: { code: string }) => t.code === from));
  assert.equal(edited.quality.isolatedStitches, 0);

  const { files: pdfs } = await call("create_pdf", { patterns: [edited.file, target.file], variants: ["bw"], pdfSettings: { paperSize: "letter", chartPages: 4 } });
  assert.equal(pdfs.length, 1);
  assert.ok((await stat(pdfs[0])).size > 10_000);

  const { files: mockups } = await call("create_mockups", { pattern: edited.file, scenes: ["hoop-photo"], size: 800 });
  assert.ok((await stat(mockups[0])).size > 10_000);
});

test("create_pattern gives the same chart and numbers as uploading in the editor and choosing 14 x 18 in on 14-count", async () => {
  const { readFile } = await import("node:fs/promises");
  const sharp = (await import("sharp")).default;
  const { analyzeArtwork, convertWithinBudget, photoImportSettings, refinedSettings } = await import("../lib/auto-refine.ts");
  const { convertPixels, patternStats, threadChanges, isolatedCells } = await import("../lib/pattern.ts");
  const { EDITOR_SETTINGS: DEFAULT_SETTINGS } = await import("../lib/types.ts");
  // Lettering artwork (goose) and plain artwork (funny) take the editor's two upload paths, at its fixed thread count.
  for (const image of ["public/example-goose.png", "public/styles/funny.png"]) {
    const { data, info } = await sharp(await readFile(image)).rotate().toColorspace("srgb").resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const px = { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) };
    // Editor: upload with its default settings, then set 196 x 252 stitches (14 x 18 in on 14-count).
    const convert = async (p: typeof px, s: typeof DEFAULT_SETTINGS, t: string) => convertPixels(p, s, t), analysis = analyzeArtwork(px);
    const photo = { ...photoImportSettings(px, DEFAULT_SETTINGS), autoColors: false };
    const upload = analysis.text ? await convertWithinBudget(px, { ...refinedSettings(analysis, DEFAULT_SETTINGS), autoColors: false }, "t", convert) : { settings: photo, pattern: convertPixels(px, photo, "t") };
    const app = convertPixels(px, { ...upload.settings, colors: upload.pattern.palette.length, width: 196, height: 252 }, "t"), stats = patternStats(app);
    const mcp = await call("create_pattern", { image, title: "Parity", widthInches: 14, heightInches: 18, fabricCount: 14 });
    if (image.endsWith("goose.png")) {
      // The editor's 10 x 14 size button: same as typing 10 x 14 inches.
      const preset = await call("create_pattern", { image, title: "Preset", finishedSize: "10x14", fabricCount: 14 });
      assert.deepEqual([preset.chartWidth, preset.chartHeight], [140, 196]);
    }
    assert.deepEqual([mcp.chartWidth, mcp.chartHeight, mcp.chartInches], [196, 252, { width: 14, height: 18 }], image);
    assert.deepEqual([mcp.stitches, mcp.colours, mcp.designWidth, mcp.designHeight], [stats.total, stats.usedColors, stats.width, stats.height], image);
    assert.deepEqual([mcp.quality.isolatedStitches, mcp.quality.threadChanges], [isolatedCells(app).length, threadChanges(app)], image);
    assert.equal(mcp.finishedInches.width, +(stats.width / 14).toFixed(2));
    // The preview file is the editor's "Save preview image" of the same chart.
    const saved = (await import("../lib/render.ts")).previewPng(app);
    assert.ok((await readFile(mcp.preview)).equals(Buffer.from(saved.slice(saved.indexOf(",") + 1), "base64")), `${image} preview`);
  }
});

test("views, paints, resizes and compares a pattern stitch by stitch", async () => {
  const made = await call("create_pattern", { image: "public/example-goose.png", title: "Goose fine-tune", widthStitches: 40, colors: 6 });
  const view = await call("view_pattern", { pattern: made.file, area: { x: 1, y: 1, w: 20, h: 10 }, mode: "symbols" });
  assert.equal(view.grid.rows.length, 10);
  assert.ok(view.grid.rows[0].startsWith("1: ") && view.grid.rows[0].length === "1: ".length + 20);
  assert.ok((await stat((await call("pattern_info", { pattern: made.file })).preview)).size > 1000);
  const painted = await call("paint_pattern", { pattern: made.file, edits: [{ op: "rect", thread: "666", area: { x: 1, y: 1, w: 3, h: 3 } }, { op: "paint", thread: null, points: [[2, 2]] }] });
  assert.notEqual(painted.file, made.file);
  assert.equal(painted.changedStitches > 0, true);
  const after = await call("view_pattern", { pattern: painted.file, area: { x: 1, y: 1, w: 3, h: 3 } });
  const red = Object.entries(after.grid.legend).find(([, v]) => String(v).startsWith("DMC 666 "))![0];
  assert.deepEqual(after.grid.rows.map((r: string) => r.split(": ")[1]), [red.repeat(3), `${red}.${red}`, red.repeat(3)]);
  const resized = await call("resize_pattern", { pattern: painted.file, widthInches: 2, fabricCount: 18 });
  assert.equal(resized.designWidth, 36);
  assert.equal(resized.fabricCount, 18);
  const result = await client.callTool({ name: "compare_to_source", arguments: { pattern: made.file, image: made.source } }) as { isError?: boolean; content: { type: string }[] };
  assert.ok(!result.isError && result.content.some(c => c.type === "image"));
});

test("bulk-edits images like the Bulk editor and makes close-up mockups", async () => {
  const bulk = await call("bulk_edit_images", { images: [{ image: "public/example-goose.png", name: "goose" }, { image: "public/styles/funny.png" }], ratio: "4:5", fit: "contain", start: 7, logos: [{ image: "public/sorastitch-logo.png", x: 0.5, y: 0.9, width: 0.3, opacity: 0.8 }] });
  assert.deepEqual(bulk.listings.map((l: { file: string }) => l.file), ["7.jpg", "8.jpg"]);
  const sharp = (await import("sharp")).default, meta = await sharp(bulk.files[0]).metadata();
  assert.ok(Math.abs(meta.width! / meta.height! - 0.8) < 0.01, `ratio ${meta.width}x${meta.height}`);
  assert.ok(bulk.files.some((f: string) => f.endsWith("listings.csv")) && (await stat(bulk.zip)).size > 10_000);
  const made = await call("create_pattern", { image: "public/example-goose.png", title: "Goose closeup", widthStitches: 40 });
  const { files } = await call("create_mockups", { pattern: made.file, scenes: ["frame-photo", "hoop-photo"], size: 800 });
  assert.equal(files.length, 2);
  assert.ok((await stat(files[0])).size > 10_000);
  // The listing type picks the photo set and its Etsy slot numbers.
  const names = async (listingType: string) => (await call("create_mockups", { pattern: made.file, listingType, size: 600 })).files.map((f: string) => path.basename(f));
  assert.deepEqual(await names("custom"), ["01-cover-photo.jpg", "02-cover-made-from.jpg", "03-cover-personalize.jpg", "04-info-included.jpg", "05-info-sizes.jpg", "06-info-chart-styles.jpg", "07-info-order.jpg"]);
  const single = await names("single"), bundled = await names("bundle");
  assert.equal(single[0], "02-info-included.jpg"); assert.equal(single.at(-1), "06-info-order-download.jpg"); assert.equal(bundled.at(-1), "06-info-order-bundle.jpg");
  assert.ok(![...single, ...bundled].some((n: string) => /hoop-photo|frame-photo/.test(n)), "hoop and frame photos left out of downloads for now");
  assert.ok(!single.some((n: string) => n.includes("cover")));
});

test("exports a listing folder and zip without the AI steps", { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 && "ffmpeg not installed" }, async () => {
  const made = await call("create_pattern", { image: "public/example-goose.png", title: "Goose export", widthStitches: 40 });
  const result = await call("export_listing", { patterns: [made.file], delivery: "agent", aiPhoto: false, seo: false, scenes: ["frame-photo"] });
  assert.ok(result.files.some((f: string) => f.endsWith("-stitch-video.mp4")) && !result.files.some((f: string) => f.endsWith("-9x16-preview.mp4")) && result.files.filter((f: string) => f.endsWith(".pdf")).length === 2);
  assert.ok((await stat(result.zip)).size > 50_000);
  // Only what was asked for, right after converting: colour PDF + 9:16 video, 1080×1920.
  const picked = await call("create_pattern", { image: "public/example-goose.png", title: "Goose deliver", widthStitches: 40, deliver: ["colourPdf", "verticalVideo"] });
  assert.deepEqual(Object.keys(picked.delivered).sort(), ["colourPdf", "verticalVideo"]);
  const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0", picked.delivered.verticalVideo]).stdout.toString();
  assert.match(probe, /^1080,1920\s+1[12]\.\d+/);
});

test("package_bundle zips a folder per design with both PDFs, templates, a rendered hero and the listing text", async () => {
  const designs = await Promise.all(["Goose A", "Goose B", "Goose C"].map(async (title, i) => ({ pattern: (await call("create_pattern", { image: "public/example-goose.png", title, widthStitches: 30 + i * 4 })).file, name: title })));
  const out = await call("package_bundle", { title: "Goose Trio", designs, templates: ["public/example-goose.png"], listing: { title: "Goose Trio Bundle", description: "Three geese.", tags: ["goose", "bundle"] } });
  for (const [i, n] of ["01 - Goose A", "02 - Goose B", "03 - Goose C"].entries()) {
    const files = out.contents.filter((c: string) => c.startsWith(`Goose Trio/Designs/${n}/`));
    assert.ok(files.includes(`Goose Trio/Designs/${n}/${n.slice(5)} - Colour.pdf`) && files.includes(`Goose Trio/Designs/${n}/${n.slice(5)} - Black and White.pdf`));
    assert.equal(files.filter((f: string) => f.endsWith(".pdf")).length, 2, `design ${i + 1}: ${JSON.stringify(out.contents)}`);
    assert.equal(files.length, 2, "design folders hold only the two PDFs");
    assert.ok(out.contents.includes(`Goose Trio/${n}.png`), "preview at the bundle root");
  }
  assert.ok(out.contents.some((c: string) => /^Goose Trio\/Templates\/01 - example-goose\.png$/.test(c)));
  assert.ok(out.contents.some((c: string) => /^Goose Trio\/Templates\/00 - Goose Trio - Hero\.jpg$/.test(c)));
  assert.ok(out.contents.includes("Goose Trio/Goose Trio - Title, Description and Tags.txt"));
  assert.ok((await stat(out.zip)).size > 10000);
});

test("set_border and add_text: caption text goes inside the border, edits leave it alone, and it comes off again", async () => {
  const read = async (f: string) => JSON.parse(await readFile(f, "utf8")) as Pattern;
  const plain = await call("create_pattern", { image: "public/example-goose.png", title: "Framed", widthStitches: 60 }), before = await read(plain.file);
  const framed = await call("set_border", { pattern: plain.file, style: "stamp-caption", width: 2, thread: "321" }), p1 = await read(framed.file);
  assert.ok(p1.width > before.width && p1.height > before.height);
  const text = await call("add_text", { pattern: framed.file, text: "Goose", font: "pacifico", height: 5, thread: "310", place: "bottom-center", border: framed.border });
  assert.ok(text.textArea.y > before.height, "in the caption strip");
  // The top-left tooth is border: painting over it changes nothing.
  const locked = await call("paint_pattern", { pattern: text.file, border: framed.border, edits: [{ op: "rect", thread: "310", area: { x: 1, y: 1, w: p1.width, h: 3 } }] });
  assert.equal(locked.changedStitches, 0);
  const off = await read((await call("set_border", { pattern: text.file, style: "none", border: framed.border })).file);
  const codes = (p: Pattern) => p.cells.map(c => p.palette[c]?.code ?? null);
  assert.equal(off.width, p1.width - 8);
  assert.equal(codes(off).filter(Boolean).length, codes(before).filter(Boolean).length);
  const fail = await client.callTool({ name: "add_text", arguments: { pattern: plain.file, text: "Far too long for this chart", height: 14 } }) as { isError?: boolean };
  assert.ok(fail.isError);
});

test("add_text draws each editor font differently", async () => {
  const { file } = await call("create_pattern", { image: "public/example-goose.png", title: "Fonts", widthStitches: 150 });
  const shapes = await Promise.all(["slab", "playfair", "montserrat", "bebas", "courier", "pacifico", "lobster", "dancing", "caveat", "vibes"].map(async font => (await readFile((await call("add_text", { pattern: file, text: "Hag", font, height: 20, thread: "310" })).file, "utf8")).replace(/\s/g, "")));
  assert.equal(new Set(shapes).size, 10);
});

test("edit_pattern changes and removes backstitch without tracing again", async () => {
  const made = await call("create_pattern", { image: "public/example-goose.png", title: "Lines", widthStitches: 40 });
  const traced = await call("add_backstitch", { pattern: made.file, image: "public/example-goose.png", settings: made.settingsUsed });
  const read = async (f: string) => JSON.parse(await readFile(f, "utf8")) as Pattern, was = (await read(traced.file)).backstitch!;
  const changed = await call("edit_pattern", { pattern: traced.file, backstitch: { thread: "321", strands: 1 } }), now = (await read(changed.file)).backstitch!;
  assert.deepEqual([now.thread.code, now.strands, now.paths], ["321", 1, was.paths]);
  assert.equal((await read((await call("edit_pattern", { pattern: changed.file, backstitch: { remove: true } })).file)).backstitch, undefined);
});

test("create_bundle_patterns uses shared settings, own settings per design, and reports one bad artwork", async () => {
  const image = "public/example-goose.png";
  const { patterns } = await call("create_bundle_patterns", { size: "custom-4x5", colors: 6, designs: [{ image, name: "All" }, { image, name: "Own", size: "hoop-5x5", colors: 2 }, { image: "nope.png", name: "Bad" }] });
  const [all, own, bad] = patterns;
  assert.deepEqual([all.settingsUsed.width, all.settingsUsed.height, all.settingsUsed.colors], [56, 70, 6]);
  assert.deepEqual([own.settingsUsed.width, own.settingsUsed.height, own.settingsUsed.colors], [56, 56, 2]);
  assert.deepEqual(own.pdfSettings.display, { kind: "hoop", width: 5, height: 5 });
  assert.ok(bad.error && !bad.file);
  assert.equal(path.dirname(all.preview), path.dirname(all.file), "no subfolders");
  const { BUNDLE_DEFAULTS } = await import("../lib/bundle-pattern.ts"), used = (await call("create_bundle_patterns", { designs: [{ image }] })).patterns[0];
  assert.deepEqual([used.settingsUsed.colors, used.settingsUsed.sampling, used.pdfSettings.display.kind], [BUNDLE_DEFAULTS.colors, BUNDLE_DEFAULTS.sampling, "hoop"], "the page's defaults");
  const wrong = await client.callTool({ name: "create_bundle_patterns", arguments: { designs: [{ image }], size: "9x99" } }).catch(() => ({ isError: true })) as { isError?: boolean };
  assert.ok(wrong.isError);
});

test("create_pattern_cover makes the 3:4 cover and export_listing puts it first", async () => {
  const file = (await call("create_pattern", { image: "public/example-goose.png", title: "Cover Goose", widthStitches: 30 })).file, photo = "public/example-goose.png";
  const { cover } = await call("create_pattern_cover", { pattern: file, photo });
  const { width, height } = await (await import("sharp")).default(cover).metadata();
  assert.deepEqual([path.basename(cover), width, height], ["cover-goose-01-cover.jpg", 2000, 2667]);
  const usual = await readFile(cover), typed = await call("create_pattern_cover", { pattern: file, photo, coverText: "Other words" });
  assert.ok(!usual.equals(await readFile(typed.cover)), "the typed heading changes the cover");
  const plain = { patterns: [file], delivery: "agent", video: false, seo: false, scenes: ["frame-photo"] };
  const out = await call("export_listing", { ...plain, cover: photo, aiPhoto: true });
  const first = out.files.find((f: string) => path.basename(f) === "01-cover.jpg");
  assert.ok(first && usual.equals(await readFile(first)), "the same cover is listing image 01");
  assert.deepEqual(out.imageTasks.map((t: { saveAs: string }) => path.basename(t.saveAs)), ["02-detail-ai-photo.jpg"], "no second hero");
  const more = await call("create_pattern_cover", { pattern: file, photo, photos: [cover, photo] });
  const sizes = await Promise.all(more.photos.map(async (f: string) => { const m = await (await import("sharp")).default(f).metadata(); return [path.basename(f), m.width, m.height]; }));
  assert.deepEqual(sizes, [["cover-goose-02-photo.jpg", 2000, 2667], ["cover-goose-03-photo.jpg", 2000, 2000]], "tall photos stay 3:4, the rest are 1:1");
  const three = await call("export_listing", { ...plain, scenes: undefined, cover: photo, photos: [cover, photo] });
  const slots = three.files.map((f: string) => path.basename(f)).filter((f: string) => /^\d\d-.*jpg$/.test(f)).sort();
  assert.deepEqual(slots.slice(0, 5), ["01-cover.jpg", "02-photo.jpg", "03-photo.jpg", "04-pattern.jpg", "05-info-included.jpg"]);
  assert.deepEqual(slots.map((f: string) => Number(f.slice(0, 2))), slots.map((_: string, i: number) => i + 1), "mockups follow the photos, one image per slot");
  assert.ok((await call("export_listing", { ...plain, photos: [photo] })).notes.some((n: string) => /pass cover too/.test(n)));
  const two = await call("export_listing", { ...plain, patterns: [file, file], cover: photo });
  const drawn = await call("create_pattern_cover", { pattern: file }), auto = (await call("export_listing", plain)).files.find((f: string) => path.basename(f) === "01-cover.jpg");
  assert.ok(auto && (await readFile(drawn.cover)).equals(await readFile(auto)) && !usual.equals(await readFile(auto)), "without a photo the cover is drawn from the pattern");
  assert.ok(two.files.some((f: string) => f.endsWith("01-cover.jpg")) && two.notes.some((n: string) => /package_pattern_bundle/.test(n)));
});

test("package_pattern_bundle splits buyer PDFs into zips and orders the listing images", async () => {
  const { unzipFiles } = await import("../lib/zip.ts");
  const file = (await call("create_pattern", { image: "public/example-goose.png", title: "Goose", widthStitches: 30 })).file;
  const designs = ["Goose A", "Goose B", "Goose C"].map(name => ({ pattern: file, name }));
  const out = await call("package_pattern_bundle", { title: "Goose Set", designs, cover: "public/example-goose.png", photos: ["public/example-goose.png"], include: ["zips", "photos", "infographics"] });
  assert.equal(out.buyerZips.length, 2);
  const names: string[] = [];
  for (const z of out.buyerZips) {
    assert.ok((await stat(z.file)).size < 20_000_000);
    names.push(...(await unzipFiles(await readFile(z.file))).map(e => e.name));
  }
  assert.deepEqual(names, ["a", "b", "c"].flatMap((n, i) => ["color", "black-and-white"].map(v => `0${i + 1}-goose-${n}-${v}.pdf`)));
  assert.deepEqual(out.listingImages.map((f: string) => path.basename(f)), ["01-cover.jpg", "02-photo.jpg", "03-pattern-tiles.jpg", "04-all-patterns.jpg", "05-info-included.jpg", "06-info-sizes.jpg", "07-info-preview.jpg", "08-info-chart-styles.jpg", "09-info-order-bundle.jpg"]);
  const { width, height } = await (await import("sharp")).default(out.listingImages[0]).metadata();
  assert.deepEqual([width, height], [2000, 2667], "3:4 cover");
  assert.deepEqual([...new Set([...out.listingImages, ...out.buyerZips.map((z: { file: string }) => z.file)].map(f => path.dirname(f)))], [out.folder], "one folder, no subfolders");
  assert.deepEqual(out.notes, []);
  const bare = await call("package_pattern_bundle", { title: "Goose Set", designs, include: ["zips", "photos", "infographics"] });
  assert.deepEqual([bare.notes, bare.listingImages.slice(0, 2).map((f: string) => path.basename(f))], [[], ["01-cover.jpg", "02-pattern-tiles.jpg"]], "without a photo the cover is drawn from the patterns");
  const quick = await call("package_pattern_bundle", { title: "Goose Set", designs, cover: "public/example-goose.png", include: ["photos"] });
  assert.deepEqual([quick.buyerZips, quick.listingImages.length, quick.video], [[], 1, undefined]);
  const clip = await call("package_pattern_bundle", { title: "Goose Set", designs, photos: ["public/example-goose.png"], include: ["video"] });
  assert.equal(path.basename(clip.video), "10-video.mp4", "numbered after the infographics");
  assert.ok((await stat(clip.video)).size > 10_000);
  const shape = (video: string) => spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0", video]).stdout.toString().trim().split(/\s+/);
  assert.deepEqual(shape(clip.video).map(v => v.split(",").map(Number)), [[1080, 1080], [9.5]], "the bundle stitch video, under 10 s");
  const single = await call("create_video", { pattern: file, shop: "Fable & Row" });
  assert.match(single.file, /goose-stitch-video\.mp4$/);
  assert.deepEqual(shape(single.file).map(v => v.split(",").map(Number)), [[1080, 1080], [9]]);
});

test("blended threads and half stitches flow through create_pattern, set_stitch_type, previews and PDFs", async () => {
  const made = await call("create_pattern", { image: "public/styles/scenic.png", title: "Depth", widthStitches: 90, colors: 16, blends: true });
  assert.ok(made.threads.every((t: { blend?: string[] }) => !t.blend), "blended shading keeps one thread per stitch");
  const strands = await call("create_pattern", { image: "public/styles/scenic.png", title: "Strands", widthStitches: 90, colors: 16, blends: true, blendStrands: true });
  assert.ok(strands.threads.some((t: { blend?: string[] }) => t.blend), "2-thread blends keyed as A+B");
  assert.ok(strands.flossToBuy.every((c: string) => !c.includes("+")), "only real DMC codes to buy");
  assert.ok(made.flossToBuy.length > 0 && made.flossToBuy.every((c: string) => !c.includes("+")), "only real DMC codes to buy");
  const half = await call("set_stitch_type", { pattern: made.file, area: { x: 1, y: 1, w: 30, h: 20 }, half: true });
  assert.ok(half.threads.some((t: { half?: boolean }) => t.half), "half-stitch entries");
  assert.notEqual(half.file, made.file);
  const full = await call("set_stitch_type", { pattern: half.file, area: { x: 1, y: 1, w: 200, h: 200 }, half: false });
  assert.ok(full.threads.every((t: { half?: boolean }) => !t.half), "all back to full crosses");
  const { files } = await call("create_pdf", { patterns: [half.file], variants: ["colour"] });
  assert.ok((await stat(files[0])).size > 0);
  const shown = await call("preview_pattern", { pattern: half.file, framing: "design" });
  assert.ok(shown.preview);
});

test("image tools hand the agent the exact prompt and references instead of calling an image model", async () => {
  const sharp = (await import("sharp")).default;
  // Without any provider key a real image call would fail, so success proves none is made.
  const keys = { openai: process.env.OPENAI_API_KEY, gemini: process.env.GEMINI_API_KEY };
  delete process.env.OPENAI_API_KEY; delete process.env.GEMINI_API_KEY;
  try {
    const raw = await client.callTool({ name: "generate_artwork", arguments: { delivery: "agent", prompt: "A small red fox curled up asleep under falling autumn leaves.", title: "Sleepy Fox" } }) as { content: { type: string; text?: string }[] };
    const art = JSON.parse(raw.content[0].text!);
    assert.match(art.imageTask.action, /YOURSELF/);
    assert.equal(art.imageTask.transparent, true);
    assert.deepEqual(art.imageTask.references, []);
    assert.match(art.imageTask.then, /create_pattern/);
    assert.equal(await readFile(art.imageTask.promptFile, "utf8"), art.imageTask.prompt);
    // The server's full artwork prompt (the concept wrapped in its stitch rules), at the image model size it would use.
    assert.ok(art.imageTask.prompt.includes("A small red fox curled up asleep") && art.imageTask.prompt.length > 300);
    assert.match(art.imageTask.size, /^(1536x1024|1024x1024)$/);

    const made = await call("create_pattern", { image: "public/example-goose.png", title: "Agent photo", widthStitches: 60 });
    const photoResult = await client.callTool({ name: "create_ai_photo", arguments: { delivery: "agent", patterns: [made.file] } }) as { content: { type: string; text?: string }[] };
    const { imageTask } = JSON.parse(photoResult.content[0].text!);
    assert.equal(imageTask.references.length, 2, "layout mockup and stitch chart");
    assert.equal(photoResult.content.filter(c => c.type === "image").length, 2, "references attached for the agent");
    for (const file of imageTask.references) assert.ok((await stat(file)).size > 1000);
    assert.match(imageTask.prompt, /oak/i);
    assert.match(imageTask.then, /save_generated_image/);

    const plain = await call("export_listing", { patterns: [made.file], delivery: "agent", video: false, seo: false, scenes: ["frame-photo"] });
    assert.equal(plain.imageTasks, undefined, "export_listing makes no AI photo unless asked (our own mockups only)");
    // Fable & Row: no Etsy SEO even when it is left on, so no AI key is needed.
    const fable = await call("export_listing", { patterns: [made.file], delivery: "agent", video: false, scenes: ["frame-photo"], pdfSettings: { shopName: "Fable & Row" } });
    assert.ok(!fable.files.some((f: string) => f.endsWith("-etsy-seo.txt")) && fable.notes.some((n: string) => /without Etsy SEO/.test(n)));
    const exported = await call("export_listing", { patterns: [made.file], delivery: "agent", aiPhoto: true, video: false, seo: false, scenes: ["frame-photo"] });
    assert.ok(exported.files.some((f: string) => f.endsWith("-preview.png") && path.dirname(f) === exported.folder), "the stitched preview sits at the zip root");
    assert.equal(exported.imageTasks.length, 2, "with aiPhoto, export_listing hands its two AI photos (01 hero, 02 detail) to the agent");
    assert.match(exported.imageTasks[0].saveAs, /01-hero-ai-photo\.jpg$/);
    assert.match(exported.imageTasks[0].prompt, /Read the design's subject, season and niche from the chart/);
    assert.match(exported.imageTasks[1].prompt, /close-up detail photo/);
    assert.ok(!exported.files.some((f: string) => f.endsWith("-ai-photo.jpg")));

    const second = await call("create_pattern", { image: "public/example-goose.png", title: "Agent photo two", widthStitches: 40 });
    const bundle = await call("create_bundle_images", { delivery: "agent", designs: [{ pattern: made.file }, { pattern: second.file }], title: "Goose Friends" });
    assert.equal(bundle.imageTasks.length, 6, "cover, all designs, four groups");
    assert.match(bundle.imageTasks[0].prompt, /exactly "2 in 1"/);
    assert.match(bundle.imageTasks[0].prompt, /exactly "GOOSE FRIENDS"/);
    for (const t of bundle.imageTasks) assert.deepEqual(t.references.map((r: string) => path.basename(r).replace(/^.*reference-\d-/, "")), ["layout.jpg", "designs.jpg"]);

    // Bundles never get the single-design AI photo: their photos come from create_bundle_images.
    const bundleExport = await call("export_listing", { patterns: [made.file, second.file], delivery: "agent", video: false, seo: false, scenes: ["frame-photo"] });
    assert.ok(!bundleExport.imageTasks && bundleExport.notes.some((n: string) => n.includes("create_bundle_images")));
    const many = await client.callTool({ name: "create_ai_photo", arguments: { delivery: "agent", patterns: [made.file, second.file] } }) as { isError?: boolean; content: { text?: string }[] };
    assert.ok(many.isError && /create_bundle_images/.test(many.content[0].text!));

    // The agent's image is finished like the server's own photos: 2000 x 2000 JPEG at saveAs.
    const generated = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: "#c8b89a" } }).png().toBuffer();
    const saved = await call("save_generated_image", { image: "data:image/png;base64," + generated.toString("base64"), saveAs: imageTask.saveAs });
    assert.equal(saved.file, imageTask.saveAs);
    const meta = await sharp(saved.file).metadata();
    assert.deepEqual([meta.width, meta.height, meta.format], [2000, 2000, "jpeg"]);
  } finally {
    if (keys.openai !== undefined) process.env.OPENAI_API_KEY = keys.openai;
    if (keys.gemini !== undefined) process.env.GEMINI_API_KEY = keys.gemini;
  }
});

// The agent token is checked by app/api/mcp before mcpFetch runs; here only the upload's own validation.
test("hosted upload: PUT takes an image or zip within the size limit", async () => {
  const { mcpFetch } = await import("../mcp/server.ts");
  const mcp = mcpFetch();
  assert.equal((await mcp(new Request("http://local/mcp", { method: "PUT", body: "not an image" }))).status, 415);
  assert.equal((await mcp(new Request("http://local/mcp", { method: "PUT", body: new Uint8Array(4_500_000) }))).status, 413);
});

test("prompts delivery: one copy-paste file per job, and import_designs brings the zip back", async () => {
  const { zipFiles } = await import("../lib/zip.ts");
  const sharp = (await import("sharp")).default;
  const designs = ["Snowy fox in a scarf.", "Robin on a holly branch.", "Gingerbread house with icing."].map((prompt, i) => ({ prompt: `A cute ${prompt}`, title: `Christmas ${i + 1}` }));
  const art = await call("generate_artwork", { designs, title: "Christmas Bundle" });
  assert.equal(art.delivery, "prompts", "prompts unless the user prefers the agent to generate");
  assert.equal(art.count, 3);
  const text = await readFile(art.promptsFile, "utf8");
  for (const d of designs) assert.ok(text.includes(d.prompt), "every design's prompt is in the one file");
  assert.match(text, /TRANSPARENT/); assert.match(text, /square 1:1/); assert.match(text, /ONE zip/); assert.match(text, /cross-stitch/);
  assert.match(text, /3 of 3: Christmas 3/); assert.match(text, /Save as: 03-christmas-3\.png/);
  assert.ok(!art.referencesZip, "artwork prompts need no references");

  const made = await call("create_pattern", { image: "public/example-goose.png", title: "Prompt photo", widthStitches: 40 });
  const second = await call("create_pattern", { image: "public/example-goose.png", title: "Prompt photo two", widthStitches: 30 });
  const photo = await call("create_ai_photo", { delivery: "prompts", patterns: [made.file] });
  assert.match(await readFile(photo.promptsFile, "utf8"), /Attach these reference images in this order: 01-1-layout\.jpg, 01-2-chart\.png/);
  assert.ok((await stat(photo.referencesZip)).size > 1000);
  const bundle = await call("create_bundle_images", { delivery: "prompts", designs: [{ pattern: made.file }, { pattern: second.file }], title: "Goose Friends" });
  assert.equal(bundle.count, 6); assert.equal(bundle.saveAs.length, 6);
  assert.match(await readFile(bundle.promptsFile, "utf8"), /exactly "2 in 1"/);

  // The user's zip of generated designs comes back in file order, ready for create_pattern.
  const png = await sharp("public/example-goose.png").ensureAlpha().png().toBuffer();
  const zip = new Uint8Array(await zipFiles([{ name: "designs/02-robin.png", data: png }, { name: "designs/01-snowy-fox.png", data: png }, { name: "notes.txt", data: new Uint8Array(3) }]).arrayBuffer());
  const back = await call("import_designs", { zip: "data:application/zip;base64," + Buffer.from(zip).toString("base64"), name: "Christmas Bundle" });
  assert.deepEqual(back.images.map((d: { name: string }) => d.name), ["snowy fox", "robin"]);
  assert.ok(back.images.every((d: { transparent: boolean }) => d.transparent));
  const pattern = await call("create_pattern", { image: back.images[0].image, title: "From zip", widthStitches: 20 });
  assert.ok(pattern.file);
});
