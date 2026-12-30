// add_backstitch through a real MCP client: traces a pen stroke as lines, eraseCrosses leaves backstitch only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import "../mcp/node-env.ts";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";

process.env.STITCH_MCP_OUTPUT = await mkdtemp(path.join(tmpdir(), "backstitch-mcp-"));
const { createMcpServer } = await import("../mcp/server.ts");
const handler = createMcpHandler(createMcpServer);
const client = new Client({ name: "test", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL("http://local/mcp"), { fetch: (url, init) => handler.fetch(new Request(url, init)) }));
async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { type: string; text?: string }[] };
  assert.ok(!result.isError, `${name}: ${result.content[0]?.text}`);
  return JSON.parse(result.content[0].text!);
}

test("add_backstitch traces lines and can erase crosses", async () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#fff"/><path d="M20 150 C120 20 220 180 380 40" stroke="#111" stroke-width="10" fill="none"/></svg>`;
  const image = "data:image/png;base64," + (await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64");
  const made = await call("create_pattern", { image, widthStitches: 40, colors: 1, autoRefine: false });
  const bs = await call("add_backstitch", { pattern: made.file, image, settings: made.settingsUsed, eraseCrosses: true });
  assert.ok(bs.backstitchLines >= 1 && bs.backstitchStitches > 10);
  const p = JSON.parse(await readFile(bs.file, "utf8"));
  assert.ok(p.cells.every((c: number) => c === -1));
  assert.equal(p.backstitch.thread.code, "3371");
});

test("PDF cover draws backstitch on its own squares, on charts too big for full-size tiles", async () => {
  const { createPatternPdf } = await import("../lib/pdf.ts"), { jsPDF } = await import("jspdf"), { DMC } = await import("../lib/pattern.ts"), { BACKSTITCH_DEFAULTS } = await import("../lib/backstitch.ts");
  const images: string[] = [], events = (jsPDF as unknown as { API: { events: unknown[] } }).API.events;
  const hook = ["initialized", function (this: Record<string, (...a: unknown[]) => unknown>) { const add = this.addImage; this.addImage = (...a) => { images.push(String(a[0])); return add.apply(this, a); }; }];
  events.push(hook);
  const width = 200, height = 250, cells = new Array(width * height).fill(-1); cells[0] = 0;
  // One line down the middle of the chart: it must be down the middle of the cover picture too.
  createPatternPdf({ version: 1, title: "Big", width, height, cells, palette: [DMC[0]], fabricCount: 14, strands: 2, notes: "", testStitched: false,
    backstitch: { paths: [[100, 50, 100, 200]], thread: DMC.find(t => t.code === "310")!, strands: 2, settings: BACKSTITCH_DEFAULTS } });
  events.splice(events.indexOf(hook), 1);
  let covers = 0;
  for (const image of images.filter(i => i.startsWith("data:image/jpeg"))) {
    const { data, info } = await sharp(Buffer.from(image.split(",")[1], "base64")).greyscale().raw().toBuffer({ resolveWithObject: true });
    if (Math.abs(info.width / info.height - width / height) > .01) continue;
    const row = Math.floor(info.height / 2), dark = [...Array(info.width).keys()].filter(x => data[(row * info.width + x) * info.channels] < 128);
    assert.ok(dark.length && dark.every(x => Math.abs(x / info.width - .5) < .01), `line at ${dark.map(x => (x / info.width).toFixed(2))}`); covers++;
  }
  assert.ok(covers > 0, "cover picture found");
});
