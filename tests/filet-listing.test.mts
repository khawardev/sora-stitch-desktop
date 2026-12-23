import { test } from "node:test";
import assert from "node:assert/strict";
import "../mcp/node-env.ts";
import { writeFileSync } from "node:fs";
import type { Canvas } from "@napi-rs/canvas";
import { applyFiletOps, blankFilet, DEFAULT_GAUGE, filetStats } from "../lib/filet.ts";
import { FILET_LISTING, filetCleanPreview, renderFiletListing } from "../lib/filet-listing.ts";
import { enforceFiletSeo, filetDetails, filetSeoFacts, filetSeoProblems } from "../lib/filet-seo.ts";

// 86 x 126 like the reference Luna Moth set: a ring of blocks, a diamond and a lacet band.
const b = blankFilet(86, 126, "Luna Moth");
const p = applyFiletOps({ ...b, cells: b.cells.map((_, i) => { const x = i % 86 - 43, y = Math.floor(i / 86) - 63; return Math.abs(x) + Math.abs(y) < 30 ? 1 : 0; }) }, [{ op: "pair", kind: "lacet", rect: { x: 10, row: 20, w: 20, h: 2 } }, { op: "border", frame: 2, margin: 0 }]);

test("filet gauge matches the reference set: size 10, 18 meshes x 16 rows = 4in, foundation 3w+3", () => {
  assert.equal(DEFAULT_GAUGE.squaresPerInch * 4, 18);
  assert.equal(DEFAULT_GAUGE.rowsPerInch * 4, 16);
  const ref = blankFilet(86, 126, "Ref"), s = filetStats({ ...ref, cells: ref.cells.map(() => 1) });
  assert.equal(s.foundationChain, 86 * 3 + 3);
});

test("filet listing: clean preview at piece proportions, 5 square photos render", () => {
  const c = filetCleanPreview(p, 1000) as unknown as Canvas, s = filetStats(p);
  assert.ok(Math.abs(c.width / c.height - s.inches.width / s.inches.height) < 0.01);
  for (const shop of ["SoraStitch", "Fable and Row"]) for (const l of FILET_LISTING) {
    const img = renderFiletListing(p, l.id, 800, shop) as unknown as Canvas;
    assert.equal(img.width, 800);
    if (process.env.FILET_DUMP) writeFileSync(`${process.env.FILET_DUMP}/${shop[0]}-${l.id}.png`, img.toBuffer("image/png"));
  }
});

test("filet SEO: pipe title, code-owned details, core tags, bans", () => {
  const f = filetSeoFacts(p);
  const seo = enforceFiletSeo({
    title: "Luna Moth Filet Crochet Chart | Celestial Lace Wall Hanging | heirloom thread lace | witchy",
    description: "Inspired by moonlit gardens and vintage lace, this pattern brings quiet magic to your home. Whether hung in a window or framed as a gift, it's a lovely project for thread crocheters.\n\nDetails: 999 meshes",
    tags: ["moth crochet", "crochet thread", "steel hook", "crochet lace pattern", "crochet curtain", "lace wall decor", "moth lover", "witchy friend", "crescent moon", "farmhouse window", "housewarming gift", "handmade keepsake", "heirloom project", "reading nook"],
    keywordsUsed: [], newKeywords: [],
  }, f, "SoraStitch");
  assert.equal(seo.title, "Luna Moth Filet Crochet Pattern PDF | Celestial Lace Wall Hanging | heirloom thread lace | Instant Download | witchy");
  assert.deepEqual(seo.tags.slice(0, 2), ["filet crochet", "filet crochet chart"]);
  for (const t of ["crochet thread", "steel hook"]) assert.ok(!seo.tags.includes(t), t);
  assert.equal(seo.tags.length, 13);
  assert.ok(seo.description.includes(filetDetails(f)) && !seo.description.includes("999") && seo.description.includes(`Foundation chain: ${filetStats(p).foundationChain}`));
  assert.deepEqual(filetSeoProblems(seo, f, "SoraStitch"), []);
  assert.deepEqual(enforceFiletSeo(seo, f, "SoraStitch"), seo, "idempotent");
});

test("filet borders: every tapestry style frames the chart, keeps the design, swaps and removes cleanly", async () => {
  const { FRAME_STYLES } = await import("../lib/tapestry.ts");
  const { parseFilet, verifyFilet } = await import("../lib/filet.ts");
  const d = blankFilet(30, 40, "D"), base = applyFiletOps({ ...d, cells: d.cells.map((_, i) => (i % 30 > 10 && i % 30 < 20 && i > 300 && i < 900 ? 1 : 0)) }, [{ op: "pair", kind: "lacet", rect: { x: 3, row: 3, w: 4, h: 1 } }]);
  for (const f of FRAME_STYLES) {
    const p = applyFiletOps(base, [{ op: "frame", style: f.id, width: 2 }]), g = p.frame!.grow;
    assert.equal(p.width, 30 + 2 * g, f.id);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 30; x++) {
      const v = base.cells[y * 30 + x], w = p.cells[(y + g) * p.width + x + g];
      if (v !== 0) assert.equal(w, v, `${f.id}: design square changed`);
    }
    verifyFilet(p);
    assert.deepEqual(parseFilet(JSON.parse(JSON.stringify(p))).frame, p.frame, `${f.id}: survives save`);
    assert.deepEqual(applyFiletOps(p, [{ op: "unframe" }]).cells, base.cells, `${f.id}: unframe restores`);
  }
  const swapped = applyFiletOps(base, [{ op: "frame", style: "lace", width: 2 }, { op: "frame", style: "solid", width: 1 }]);
  assert.equal(swapped.width, 32, "second preset swaps the first");
  assert.equal(applyFiletOps(swapped, [{ op: "border", frame: 1, margin: 0 }]).frame, undefined, "plain border drops the preset");
});

test("scallop, linked and open-step borders: symmetric and reach all four edges at every format and band width", () => {
  for (const [W, H] of [[86, 127], [40, 107], [150, 44], [80, 71], [9, 12]]) for (const style of ["stepped-line", "scallop", "linked"] as const) for (const width of [1, 2, 4]) {
    const p = applyFiletOps(blankFilet(W, H), [{ op: "frame", style, width }]), w = p.width, h = p.height, at = (x: number, y: number) => p.cells[y * w + x], id = `${style} ${W}x${H} band ${width}`;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) assert.ok(at(x, y) === at(w - 1 - x, y) && at(x, y) === at(x, h - 1 - y), `${id}: mirrored`);
    assert.ok(p.cells.slice(0, w).includes(1) && p.cells.some((v, i) => v === 1 && i % w === 0), `${id}: touches the edges`);
    assert.deepEqual(applyFiletOps(p, [{ op: "unframe" }]).cells, blankFilet(W, H).cells, `${id}: comes off`);
  }
});

test("filet presets: whole picture fitted into the format's shape, never stretched", async () => {
  const { convertToFilet, FILET_PRESETS, filetPresetConvert } = await import("../lib/filet.ts");
  // A wide black bar on white, 400 x 100 px.
  const W = 400, H = 100, data = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 20; y < 80; y++) for (let x = 20; x < 380; x++) data.set([0, 0, 0, 255], (y * W + x) * 4);
  const wall = FILET_PRESETS.find(f => f.id === "wall-hanging")!;
  const p = convertToFilet({ width: W, height: H, data } as never, filetPresetConvert(wall, DEFAULT_GAUGE), { ...blankFilet(1, 1), preset: wall.id });
  assert.equal(p.width, 86); assert.equal(p.height, 127);
  const s = filetStats(p), rows: number[] = [];
  p.cells.forEach((v, i) => { if (v) rows.push(Math.floor(i / 86)); });
  const barRows = new Set(rows).size, barCols = new Set(p.cells.flatMap((v, i) => v ? [i % 86] : [])).size;
  // Finished bar keeps ~360:60 = 6:1 (cols / spi vs rows / rpi).
  assert.ok(Math.abs((barCols / DEFAULT_GAUGE.squaresPerInch) / (barRows / DEFAULT_GAUGE.rowsPerInch) - 6) < 0.6, `${barCols} x ${barRows}`);
  assert.ok(Math.abs(s.inches.width / s.inches.height - 3 / 5) < 0.02);
  assert.ok(barCols <= 86 - 2 * Math.round(86 * wall.margin) + 1, "margin kept");
});

test("filet skill level: plain chart beginner, busy chart advanced", async () => {
  const { filetComplexity } = await import("../lib/filet.ts");
  const plain = blankFilet(40, 40), busy = { ...plain, cells: plain.cells.map((_, i) => (i + Math.floor(i / 40)) % 2) };
  assert.equal(filetComplexity({ ...plain, cells: plain.cells.map((_, i) => (i % 40 < 20 ? 1 : 0)) }).level, "Beginner");
  assert.equal(filetComplexity(busy).level, "Advanced");
});

test("canvas edits: one painted lacet square becomes a pair, erase opens, broken pairs clear", async () => {
  const { completePairs } = await import("../lib/filet.ts");
  const before = new Array(12).fill(0); // 6 x 2
  assert.deepEqual(completePairs(before, [0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 6).slice(0, 6), [0, 2, 2, 0, 0, 0], "takes right neighbour");
  assert.deepEqual(completePairs(before, [0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0], 6).slice(0, 6), [0, 0, 0, 0, 3, 3], "last column pairs left");
  assert.deepEqual(completePairs([1, 1, 0, 0, 0, 0], [-1, 1, 0, 0, 0, 0], 6), [0, 1, 0, 0, 0, 0], "erase = space");
  assert.deepEqual(completePairs([2, 2, 0, 0, 0, 0], [2, 1, 0, 0, 0, 0], 6), [0, 1, 0, 0, 0, 0], "painting over half a pair clears the other half");
});
