// Tapestry crochet MCP tools end to end through a real MCP client.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import "../mcp/node-env.ts";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { unzipFiles } from "../lib/zip.ts";

process.env.STITCH_MCP_OUTPUT = await mkdtemp(path.join(tmpdir(), "tapestry-mcp-"));
const { createMcpServer } = await import("../mcp/server.ts");
const handler = createMcpHandler(createMcpServer);
const client = new Client({ name: "test", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL("http://local/mcp"), { fetch: (url, init) => handler.fetch(new Request(url, init)) }));
async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { type: string; text?: string }[] };
  assert.ok(!result.isError, `${name}: ${result.content[0]?.text}`);
  return JSON.parse(result.content[0].text!);
}

test("create → view → edit → package", async () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#f4f0e6"/><rect x="0" y="0" width="150" height="300" fill="#141414"/><circle cx="225" cy="150" r="40" fill="#c8282d"/></svg>`;
  const image = "data:image/png;base64," + (await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64");
  const made = await call("create_tapestry_pattern", { image, title: "Red Sun Tapestry Crochet Pattern", colours: 3, widthStitches: 30, crop: false });
  assert.equal(made.width, 30);
  assert.deepEqual(made.key.map((k: { name: string }) => k.name), ["Black", "Red", "White"]);
  const names = (await unzipFiles(new Uint8Array(await readFile(made.zip)))).map(e => e.name).filter(n => !n.endsWith("/"));
  assert.deepEqual(names, ["red-sun-pattern-graph.pdf", "red-sun-pattern-graph-several-pages.pdf", "red-sun-color-blocks.pdf", "red-sun-written-instructions.pdf", "red-sun-numbered-chart.png"]);
  for (const f of [made.patternGraph, made.colorBlocks, made.writtenInstructions]) assert.equal((await readFile(f)).subarray(0, 4).toString(), "%PDF");

  const viewed = await call("view_tapestry_pattern", { file: made.pattern, area: { x: 1, row: 1, w: 3, h: 2 }, written: true });
  assert.equal(viewed.grid, "  2 AAA\n  1 AAA");
  assert.match(viewed.written[1], /^<- Row 1 \[RS\]: Join Black at the start of this row and carry it to the end of the pattern\. \(White\) x 15, \(Black\) x 15$/);

  const edited = await call("edit_tapestry_pattern", { file: made.pattern, ops: [{ op: "yarn", colour: 2, name: "Ivory", yarn: "Fingering cotton - Ivory" }, { op: "set", colour: 1, points: [[1, 1]] }], package: true, worked: "round" });
  assert.equal(edited.key[2].name, "Ivory"); assert.equal(edited.worked, "round");
  const pkg = await call("create_tapestry_pdf", { file: edited.pattern, paper: "letter" });
  assert.match(path.basename(pkg.zip), /red-sun-tapestry-pattern\.zip$/);
  assert.equal(JSON.parse(await readFile(made.pattern, "utf8")).worked, "flat");
});

test("export_tapestry_listing: package and 5 listing photos in one folder + zip, no preview image", async () => {
  const image = `data:image/png;base64,${(await sharp({ create: { width: 40, height: 60, channels: 3, background: "#ffffff" } }).composite([{ input: { create: { width: 20, height: 30, channels: 3, background: "#000000" } }, left: 10, top: 15 }]).png().toBuffer()).toString("base64")}`;
  const made = await call("create_tapestry_pattern", { image, title: "Listing Test", preset: "wall-hanging", package: false });
  const out = await call("export_tapestry_listing", { file: made.pattern, seo: false });
  const names = (await unzipFiles(new Uint8Array(await readFile(out.zip)))).map(e => e.name);
  for (const n of ["01-info-included", "02-info-sizes", "03-info-preview", "04-info-follow", "05-info-order-download"]) assert.ok(names.includes(`listing-test-export/${n}.jpg`), n);
  assert.ok(!names.some(n => n.endsWith("-preview.png")), "no preview image in the export");
  assert.ok(names.includes("listing-test-export/07-made-by-me.mp4"), "made-by-me video in the main folder");
  assert.ok(names.includes("listing-test-export/06-video.mp4"), "1:1 listing video in the main folder");
  assert.ok(names.some(n => n.endsWith("-pattern-graph.pdf")));
  const other = await call("export_tapestry_listing", { file: made.pattern, seo: false, shop: "Fable and Row" });
  assert.ok(!(await unzipFiles(new Uint8Array(await readFile(other.zip)))).some(e => e.name.endsWith("made-by-me.mp4")), "made-by-me video is SoraStitch only");
  const second = await call("create_tapestry_pattern", { image, title: "Listing Two", preset: "wall-hanging", package: false });
  const many = await call("export_tapestry_listing", { files: [made.pattern, second.pattern, "/nope.tapestry.json"], seo: false });
  assert.deepEqual(many.exports.map((e: { title?: string; error?: string }) => e.title ?? "error"), ["Listing Test", "Listing Two", "error"]);
  assert.ok((await unzipFiles(new Uint8Array(await readFile(many.exports[1].zip)))).some(e => e.name === "listing-two-export/01-info-included.jpg"));
});

test("workflow: default colours from artwork → clean preview → hero → one zip per pattern", async () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="#ffffff"/><rect x="40" y="60" width="100" height="200" fill="#141414"/><circle cx="210" cy="200" r="60" fill="#c8282d"/></svg>`;
  const image = "data:image/png;base64," + (await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64");
  const folder = await mkdtemp(path.join(tmpdir(), "tapestry-flow-"));
  const made = await call("create_tapestry_pattern", { image, title: "Red Moon", preset: "wall-hanging", package: false });
  assert.equal(made.coloursUsed, 3);
  const pv = await call("save_tapestry_preview", { file: made.pattern, folder });
  assert.equal(path.basename(pv.preview), "red-moon-preview.png");
  const photo = path.join(folder, "photo.png"); await (await import("node:fs/promises")).writeFile(photo, await sharp({ create: { width: 800, height: 1000, channels: 3, background: "#777777" } }).png().toBuffer());
  const hero = await call("create_tapestry_hero", { photo, name: "Red Moon", folder });
  assert.match(hero.cover, /red-moon-hero\/00-hero-photo\.jpg$/);
  const userZip = path.join(folder, "app.zip"); await (await import("node:fs/promises")).writeFile(userZip, await (await import("../mcp/craft-common.ts")).zipBytes([{ name: "red-moon-order-download/a.pdf", data: new Uint8Array([1]) }, { name: "red-moon-listing/01-info.jpg", data: new Uint8Array([2]) }]));
  const pkg = await call("package_tapestry", { folder, patterns: [{ name: "Red Moon", files: [userZip, pv.preview], hero: photo }, { name: "Blue Sun", files: [pv.preview] }] });
  assert.equal(pkg.zips.length, 2);
  const names = (await unzipFiles(new Uint8Array(await readFile(pkg.zips[0].zip)))).map(e => e.name);
  assert.deepEqual(names.sort(), ["00-hero-photo.jpg", "00b-hero-photo-square.jpg", "00c-hero-photo-3x4.jpg", "01-info.jpg", "red-moon-order-download/a.pdf", "red-moon-preview.png"]);
  assert.match(pkg.zips[1].zip, /blue-sun-tapestry-pattern\.zip$/);
});
