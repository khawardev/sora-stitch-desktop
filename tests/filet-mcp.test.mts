// Filet crochet MCP tools end to end through a real MCP client.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import "../mcp/node-env.ts";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";

process.env.STITCH_MCP_OUTPUT = await mkdtemp(path.join(tmpdir(), "filet-mcp-"));
const { createMcpServer } = await import("../mcp/server.ts");
const handler = createMcpHandler(createMcpServer);
const client = new Client({ name: "test", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL("http://local/mcp"), { fetch: (url, init) => handler.fetch(new Request(url, init)) }));
async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { type: string; text?: string }[] };
  assert.ok(!result.isError, `${name}: ${result.content[0]?.text}`);
  assert.ok(result.content.some(c => c.type === "image"), `${name} returns an image`);
  return JSON.parse(result.content[0].text!);
}

test("create → view → edit → pdf", async () => {
  // A black heart on transparency.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="360"><path d="M200 340 L40 170 A90 90 0 0 1 200 70 A90 90 0 0 1 360 170 Z" fill="#111"/></svg>`;
  const image = "data:image/png;base64," + (await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64");
  const made = await call("create_filet_pattern", { image, title: "Heart", widthSquares: 30, border: { frame: 1, margin: 1 } });
  assert.equal(made.width, 34);
  assert.ok(made.blocks > 100 && made.spaces > 100);
  assert.match(made.grid, /^ *\d+ #{34}$/m); // solid frame row
  for (const f of [made.pattern, made.chart, made.crochetedLook, made.pdf, made.instructions]) assert.ok((await stat(f)).size > 100, f);
  assert.match(await readFile(made.instructions, "utf8"), /Foundation: Ch \d+\.\nRow 1 \(right to left\): dc in 4th ch from hook and next 2 ch \(first solid block made\)/);

  const viewed = await call("view_filet_pattern", { file: made.pattern, mode: "lace", area: { x: 1, row: 1, w: 5, h: 3 }, written: true });
  assert.equal(viewed.grid, "  3 #....\n  2 #....\n  1 #####");
  assert.equal(viewed.written[0], `Foundation: Ch ${3 * 34 + 3}.`);

  const edited = await call("edit_filet_pattern", { file: made.pattern, ops: [{ op: "set", value: 1, points: [[3, 3]] }, { op: "pair", kind: "lacet", points: [[3, 2]] }, { op: "pair", kind: "bar", points: [[3, 3]] }], terms: "UK", pdf: true });
  assert.notEqual(edited.pattern, made.pattern);
  assert.equal(edited.lacets, 1); assert.equal(edited.bars, 1);
  assert.match(edited.grid, /^ *2 #\.vv/m);
  assert.match(await readFile(edited.instructions, "utf8"), /tr in 4th ch/);

  const pdf = await call("create_filet_pdf", { file: edited.pattern, paper: "a4" });
  assert.ok((await readFile(pdf.pdf)).subarray(0, 4).toString() === "%PDF");
  // Customer package: the reference set (A4 + Letter PDFs, numbered chart) plus the crocheted look, zipped.
  assert.match(path.basename(pdf.pdfA4), /^heart-filet-a4\.pdf$/); assert.match(path.basename(pdf.pdfLetter), /^heart-filet-letter\.pdf$/);
  assert.match(path.basename(pdf.numberedChart), /^heart-filet-numbered-chart\.png$/);
  const { unzipFiles } = await import("../lib/zip.ts");
  assert.deepEqual((await unzipFiles(new Uint8Array(await readFile(pdf.zip)))).map(e => e.name).filter(n => !n.endsWith("/")), ["heart-filet-a4.pdf", "heart-filet-letter.pdf", "heart-filet-numbered-chart.png", "heart-filet-crocheted-look.png"]);
  // The original version is untouched (undo history).
  assert.equal(JSON.parse(await readFile(made.pattern, "utf8")).terms, "US");
});

test("several images → one pattern each", async () => {
  const square = async (size: number) => "data:image/png;base64," + (await sharp({ create: { width: size, height: 100, channels: 3, background: "#111" } }).png().toBuffer()).toString("base64");
  const wide = await square(200), tall = await square(50);
  const made = await call("create_filet_pattern", { images: [{ image: wide, title: "Wide" }, { image: "data:image/png;base64,AAAA", title: "Broken" }, { image: tall, title: "Tall" }], widthSquares: 20, crop: false, pdf: false });
  assert.deepEqual(made.patterns.map((p: { title: string }) => p.title), ["Wide", "Tall"]); // a broken image doesn't stop the rest
  assert.deepEqual(made.failed.map((f: { title: string }) => f.title), ["Broken"]);
  assert.ok(made.patterns[1].height > made.patterns[0].height);
  for (const p of made.patterns) assert.ok((await stat(p.pattern)).size > 100);
  const saved = await call("save_filet_preview", { files: [made.patterns[0].pattern, made.patterns[1].pattern, made.patterns[0].pattern], folder: process.env.STITCH_MCP_OUTPUT });
  assert.deepEqual(saved.previews.map((p: { preview: string }) => path.basename(p.preview)), ["wide-preview.png", "tall-preview.png", "wide-2-preview.png"]);
  for (const p of saved.previews) assert.ok((await stat(p.preview)).size > 100);
  const looks = await call("save_filet_preview", { files: [made.patterns[0].pattern], look: "crocheted", folder: process.env.STITCH_MCP_OUTPUT });
  assert.equal(path.basename(looks.previews[0].preview), "wide-crocheted-look.png");
  assert.deepEqual(await readFile(looks.previews[0].preview), await readFile(made.patterns[0].crochetedLook));
  const all = path.join(process.env.STITCH_MCP_OUTPUT!, "together"), same = made.patterns[0].pattern;
  const exported = await call("export_filet_listing", { files: [same, made.patterns[1].pattern, same], folder: all, seo: false, video: false });
  assert.deepEqual(exported.exports.map((e: { folder: string }) => path.relative(all, e.folder)), ["wide-export", "tall-export", "wide-2-export"]);
  const clash = await client.callTool({ name: "create_filet_pattern", arguments: { images: [{ image: wide, title: "Same" }, { image: tall, title: "Same" }] } }) as { isError?: boolean };
  assert.ok(clash.isError);
});
