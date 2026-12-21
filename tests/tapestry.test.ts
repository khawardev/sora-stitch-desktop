import test from "node:test";
import assert from "node:assert/strict";
import { allRows, applyTapestryOps, complexity, hanging, turnText, blankTapestry, cleanupColours, getPreset, PRESET_PALETTE, presetArtworkPrompt, presetConv, presetConvert, presetDiffers, presetGauge, presetRows, convertToTapestry, foundationText, joins, parseTapestry, rowRuns, tapestryStats, textGrid, totals, verifyTapestry, writtenRows, yarnPreset, type TapestryPattern } from "../lib/tapestry";
import { createTapestryColorBlocksPdf, createTapestryGraphPagesPdf, createTapestryGraphPdf, createTapestryWrittenPdf } from "../lib/tapestry-pdf";
import { productSlug } from "../lib/craft-pdf";
import { closestTapestryPreset, TAPESTRY_PRESETS } from "../lib/tapestry";

// 4 wide × 2 tall (top row first): A A B B / B A A A   (A = Black, B = White)
const small = (): TapestryPattern => ({ ...blankTapestry(4, 2, "Test"), cells: [0, 0, 1, 1, 1, 0, 0, 0] });

test("rows: row 1 (RS) right to left, row 2 (WS) left to right; in the round every row RS right to left", () => {
  const p = small();
  assert.deepEqual(rowRuns(p, 1), { row: 1, direction: "rtl", side: "RS", runs: [{ colour: 0, count: 3 }, { colour: 1, count: 1 }] });
  assert.deepEqual(rowRuns(p, 2), { row: 2, direction: "ltr", side: "WS", runs: [{ colour: 0, count: 2 }, { colour: 1, count: 2 }] });
  assert.deepEqual(rowRuns({ ...p, worked: "round" }, 2), { row: 2, direction: "rtl", side: "RS", runs: [{ colour: 1, count: 2 }, { colour: 0, count: 2 }] });
  assert.deepEqual(writtenRows(p), [
    "Foundation: With Black, ch 5. Row 1 (RS): sc in the 2nd ch from the hook and in each ch across, changing colours as charted (4 sc). After Row 1: ch 1 (does not count as a stitch) and turn. After Row 2, fasten off without a turning chain.",
    "<- Row 1 [RS]: Join White at the start of this row and carry it to the end of the pattern. (Black) x 3, (White) x 1",
    "-> Row 2 [WS]: (Black) x 2, (White) x 2",
    "Total: (Black) x 5, (White) x 3",
  ]);
  assert.match(foundationText({ ...p, worked: "round" }), /ch 4 and join/);
  assert.deepEqual(totals(p), [5, 3]);
});

test("verify: instructions rebuild the chart; bad colours and duplicate names are refused", () => {
  let seed = 11; const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let n = 0; n < 40; n++) {
    const w = 1 + Math.floor(rand() * 40), h = 1 + Math.floor(rand() * 30), k = 2 + Math.floor(rand() * 5);
    const palette = Array.from({ length: k }, (_, i) => ({ name: `C${i}`, hex: "#000000", yarn: "" }));
    for (const worked of ["flat", "round"] as const) verifyTapestry({ ...blankTapestry(w, h), palette, worked, cells: Array.from({ length: w * h }, () => Math.floor(rand() * k)) });
  }
  assert.throws(() => verifyTapestry({ ...small(), cells: [0, 0, 1, 2, 1, 0, 0, 0] }), /not in the key/);
  assert.throws(() => verifyTapestry({ ...small(), palette: [{ name: "Black", hex: "#000000", yarn: "" }, { name: "black", hex: "#ffffff", yarn: "" }] }), /same name/);
});

test("conversion: two colours by darkness, several by majority vote, proportions follow the gauge", () => {
  // 40×20 image: left half black, right half transparent → white.
  const w = 40, h = 20, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (x < 20) data[i + 3] = 255; }
  const base = { ...blankTapestry(1, 1), gauge: { ...yarnPreset("dk"), rowsPerInch: 9 } };
  const p = convertToTapestry({ width: w, height: h, data }, { width: 10, colours: 2, crop: false }, base);
  assert.equal(p.height, 10); // 2:1 image, rows twice as dense as stitches
  assert.deepEqual(p.cells.slice(0, 10), [0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
  assert.deepEqual(p.palette.map(y => y.name), ["Black", "White"]);
  // Three flat colour stripes with an anti-aliased (grey) seam: no stitch takes an in-between colour.
  const d3 = new Uint8ClampedArray(30 * 10 * 4);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 30; x++) { const i = (y * 30 + x) * 4, c = x < 10 ? [200, 30, 30] : x === 10 ? [120, 120, 120] : x < 20 ? [30, 30, 200] : [240, 240, 240]; d3.set([...c, 255], i); }
  const q = convertToTapestry({ width: 30, height: 10, data: d3 }, { width: 3, height: 1, colours: 3, crop: false }, blankTapestry(1, 1));
  assert.equal(q.palette.length, 3);
  assert.deepEqual(q.cells, [q.palette.findIndex(y => y.name === "Red"), q.palette.findIndex(y => /Blue/.test(y.name)), q.palette.findIndex(y => y.name === "White")]);
  assert.deepEqual(cleanupColours([0, 0, 0, 0, 1, 0, 0, 0, 0], 3, 3), new Array(9).fill(0));
});

test("ops: set/replace by chart row, border, mirror, yarn names, unused colours dropped; file round trip", () => {
  let p = applyTapestryOps(small(), [{ op: "set", colour: 1, points: [[1, 1]] }]);
  assert.equal(p.cells[4], 1);
  p = applyTapestryOps(p, [{ op: "replace", from: 1, to: 0 }]);
  assert.equal(p.palette.length, 1); // White no longer used
  p = applyTapestryOps(small(), [{ op: "border", colour: 1, width: 1 }, { op: "yarn", colour: 0, name: "Navy", yarn: "DK cotton - Navy" }]);
  assert.equal(p.width, 6); assert.equal(p.palette[0].name, "Navy");
  assert.throws(() => applyTapestryOps(small(), [{ op: "set", colour: 5, points: [[1, 1]] }]), /does not exist/);
  assert.throws(() => applyTapestryOps(small(), [{ op: "yarn", colour: 1, name: "Black" }]), /same name/);
  assert.deepEqual(parseTapestry(JSON.parse(JSON.stringify(p))), p);
  assert.throws(() => parseTapestry({ format: "sorastitch-tapestry", width: 1, height: 1, palette: [{ name: "A", hex: "#000000" }], cells: [3] }));
  assert.equal(textGrid(small()), "  2 AABB\n  1 BAAA");
  // Invert swaps light and dark stitches, keeps the key; twice is the original.
  const inv = applyTapestryOps(small(), [{ op: "invert" }]);
  assert.deepEqual(inv.cells, [1, 1, 0, 0, 0, 1, 1, 1]); assert.deepEqual(inv.palette, small().palette);
  assert.deepEqual(applyTapestryOps(inv, [{ op: "invert" }]).cells, small().cells);
  const three = { ...blankTapestry(3, 1), palette: [{ name: "Mid", hex: "#888888", yarn: "" }, { name: "Light", hex: "#ffffff", yarn: "" }, { name: "Dark", hex: "#000000", yarn: "" }], cells: [0, 1, 2] };
  assert.deepEqual(applyTapestryOps(three, [{ op: "invert" }]).cells, [0, 2, 1]);
});

test("stats and yarn: carried colours add yarn; colour changes counted", () => {
  const s = tapestryStats(small());
  assert.equal(s.stitches, 8); assert.equal(s.colourChanges, 2);
  assert.ok(s.yarn.every(y => y.yards >= 1));
  const one = { ...blankTapestry(10, 10), palette: [{ name: "A", hex: "#000000", yarn: "" }, { name: "B", hex: "#ffffff", yarn: "" }], cells: new Array(100).fill(0).map((_, i) => i % 10 === 0 ? 1 : 0) };
  // B is worked 10 times but carried across 90 stitches.
  assert.ok(tapestryStats(one).yarn[1].yards >= 1);
  // A colour first used in the top row is joined there; one used in row 1 is carried through every row, so it needs more.
  const big = { ...one, ...blankTapestry(60, 60), palette: one.palette }, late = { ...big, cells: new Array(3600).fill(0).map((_, i) => i === 0 ? 1 : 0) }, early = { ...big, cells: new Array(3600).fill(0).map((_, i) => i === 3540 ? 1 : 0) };
  assert.deepEqual(joins(late)[59], ["B"]); assert.deepEqual(joins(early)[0], ["B"]);
  assert.ok(tapestryStats(early).yarn[1].yards > tapestryStats(late).yarn[1].yards);
});

test("PDFs: graph, graph on pages, colour blocks, written", () => {
  const p = { ...blankTapestry(120, 140, "Big Test Tapestry Crochet Pattern"), cells: Array.from({ length: 120 * 140 }, (_, i) => (i % 7 === 0 ? 1 : 0)) };
  for (const paper of ["a4", "letter"] as const) {
    assert.equal(createTapestryGraphPdf(p, { paper }).getNumberOfPages(), 5);
    assert.ok(createTapestryGraphPagesPdf(p, { paper }).getNumberOfPages() >= 4);
    assert.ok(createTapestryColorBlocksPdf(p, { paper }).getNumberOfPages() >= 4);
    assert.ok(createTapestryWrittenPdf(p, { paper }).getNumberOfPages() >= 3);
  }
  assert.throws(() => createTapestryWrittenPdf({ ...p, cells: [...p.cells.slice(1), 7] }), /not in the key/);
  assert.equal(productSlug("Big Test Tapestry Crochet Pattern", "x"), "big-test");
  assert.equal(productSlug("Luna Moth Celestial Filet Crochet Pattern", "x"), "luna-moth-celestial");
});

// ---------- project presets ----------
const presetCase = (id: string) => { const pr = getPreset(id)!; return { pr, base: { ...blankTapestry(1, 1, "P", presetGauge()), preset: pr.id, worked: "flat" as const } }; };
// size × size image: black square of `ink` px centred, transparent (or white) elsewhere.
const square = (size: number, ink: number, transparent = false) => {
  const data = new Uint8ClampedArray(size * size * 4), o = (size - ink) / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4, on = x >= o && x < o + ink && y >= o && y < o + ink; data.set(on ? [0, 0, 0, 255] : transparent ? [0, 0, 0, 0] : [255, 255, 255, 255], i); }
  return { width: size, height: size, data };
};

test("presets: uploads select the closest format from their proportions at any resolution", () => {
  assert.deepEqual(TAPESTRY_PRESETS.map(p => p.id), ["wall-hanging", "tall-banner", "square"]);
  for (const [width, height, id] of [
    [1200, 1600, "wall-hanging"], [300, 400, "wall-hanging"], [1200, 1590, "wall-hanging"],
    [1200, 1500, "wall-hanging"], [400, 500, "wall-hanging"], [1200, 1510, "wall-hanging"],
    [1000, 3000, "tall-banner"], [100, 300, "tall-banner"], [1000, 2900, "tall-banner"],
    [1000, 1000, "square"], [1600, 900, "square"], [1100, 1000, "square"],
  ] as const) {
    const pr = closestTapestryPreset({ width, height });
    assert.equal(pr.id, id, `${width} × ${height}`);
    const c = presetConvert(pr, presetConv(pr), presetGauge());
    assert.equal(c.width, pr.width);
    assert.equal(c.height, presetRows(pr.width, pr.ratio, presetGauge()));
    assert.equal(c.pad, true, "non-matching proportions are padded, not stretched");
    assert.equal(c.crop, false);
  }
});

test("presets: all formats configured; rows follow the gauge", () => {
  const wh = getPreset("wall-hanging")!, tb = getPreset("tall-banner")!;
  assert.deepEqual([wh.canvas, wh.ratio, wh.width], [{ width: 1200, height: 1600 }, { width: 3, height: 4 }, 80]);
  assert.deepEqual([tb.canvas, tb.ratio, tb.width], [{ width: 1000, height: 3000 }, { width: 1, height: 3 }, 60]);
  const compact = getPreset("compact-wall-hanging")!;
  assert.equal(compact.label, "Compact Wall Hanging");
  assert.deepEqual([compact.canvas, compact.ratio, compact.width], [{ width: 1200, height: 1500 }, { width: 4, height: 5 }, 80]);
  assert.equal(presetRows(compact.width, compact.ratio, presetGauge()), 108);
  assert.deepEqual(PRESET_PALETTE.map(y => [y.name, y.hex, y.yarn]), [["Black", "#000000", "Hobbii Friends Cotton 8/4 - 124 Black"], ["White", "#ffffff", "Hobbii Friends Cotton 8/4 - 01 White"]]);
  const g = presetGauge();
  assert.deepEqual([g.stitchesPerInch, g.rowsPerInch, g.yarn], [6.5, 7, "Hobbii Friends Cotton 8/4"]);
  assert.equal(g.hook, "2.5 mm"); // no exact US size for 2.5 mm, so none is printed
  assert.deepEqual(["fingering", "sport", "dk", "worsted"].map(id => yarnPreset(id).hook), ["2.5 mm", "3.0 mm", "3.5 mm (US E-4)", "5.0 mm (US H-8)"]);
  assert.equal(presetRows(80, wh.ratio, g), 115);
  assert.equal(presetRows(60, tb.ratio, g), 194);
  assert.equal(presetRows(80, wh.ratio, { stitchesPerInch: 5, rowsPerInch: 5 }), 107); // a different gauge changes the rows
  assert.equal(presetRows(60, tb.ratio, { stitchesPerInch: 4, rowsPerInch: 6 }), 270);
  assert.deepEqual(presetConv(wh), { width: 80, colours: 2, cleanup: true, crop: false, margins: false });
  const prompt = presetArtworkPrompt(tb);
  assert.match(prompt, /1000 x 3000 px/); assert.match(prompt, /#000000/); assert.match(prompt, /#FFFFFF/); assert.match(prompt, /up to three motifs/);
});

test("presets: picture padded with white to the finished panel, never stretched; exactly two colours", () => {
  for (const id of ["wall-hanging", "compact-wall-hanging", "tall-banner"]) {
    const { pr, base } = presetCase(id), c = { ...presetConv(pr), margins: false };
    for (const transparent of [false, true]) {
      const p = convertToTapestry(square(300, 300, transparent), presetConvert(pr, c, base.gauge), base);
      assert.equal(p.width, pr.width); assert.equal(p.height, presetRows(pr.width, pr.ratio, base.gauge));
      assert.deepEqual(p.palette, PRESET_PALETTE); assert.ok(p.cells.every(v => v === 0 || v === 1));
      // A square picture fills the width; its rows keep it square once worked (rows/in vs stitches/in).
      const rowsInk = Array.from({ length: p.height }, (_, y) => p.cells.slice(y * p.width, (y + 1) * p.width).some(v => v === 0)).filter(Boolean).length;
      assert.ok(Math.abs(rowsInk - pr.width / base.gauge.stitchesPerInch * base.gauge.rowsPerInch) <= 1, `${id}: ${rowsInk} rows of picture`);
      const top = p.cells.findIndex(v => v === 0) / p.width | 0, bottom = p.height - 1 - (p.cells.lastIndexOf(0) / p.width | 0);
      assert.ok(Math.abs(top - bottom) <= 1, "centred with even white margins");
      verifyTapestry(p);
      assert.equal(parseTapestry(JSON.parse(JSON.stringify(p))).preset, id);
    }
    // Transparent margins around a small square stay white, even with the white border.
    const t = convertToTapestry(square(300, 100, true), presetConvert(pr, c, base.gauge), base);
    assert.equal(t.cells[0], 1); assert.equal(t.palette.length, 2);
    // A grey gradient still becomes two colours, deterministically.
    const gw = 64, gd = new Uint8ClampedArray(gw * gw * 4); for (let i = 0; i < gw * gw; i++) { const v = (i % gw) * 4; gd.set([v, v, v, 255], i * 4); }
    const a = convertToTapestry({ width: gw, height: gw, data: gd }, presetConvert(pr, c, base.gauge), base), b = convertToTapestry({ width: gw, height: gw, data: gd }, presetConvert(pr, c, base.gauge), base);
    assert.deepEqual(a.cells, b.cells); assert.equal(new Set(a.cells).size, 2);
  }
});

test("presets: flat rows alternate direction, sum to the width; chart, totals and exports agree", () => {
  const { pr, base } = presetCase("tall-banner");
  const p = convertToTapestry(square(200, 120), presetConvert(pr, presetConv(pr), base.gauge), base), rows = allRows(p);
  rows.forEach(r => { assert.equal(r.runs.reduce((a, x) => a + x.count, 0), p.width); assert.equal(r.direction, r.row % 2 ? "rtl" : "ltr"); assert.equal(r.side, r.row % 2 ? "RS" : "WS"); });
  const s = tapestryStats(p), t = totals(p);
  assert.equal(t[0] + t[1], p.width * p.height); assert.deepEqual(s.totals, t);
  assert.equal(writtenRows(p).at(-1), `Total: (Black) x ${t[0]}, (White) x ${t[1]}`);
  assert.equal(s.colourChanges, rows.reduce((a, r) => a + r.runs.length - 1, 0));
  assert.ok(s.yarn.every(y => y.yards >= 1));
  assert.ok(Math.abs(s.inches.width - 60 / 6.5) < 1e-9); assert.ok(Math.abs(s.inches.height - p.height / 7) < 1e-9);
  assert.ok(createTapestryWrittenPdf(p).getNumberOfPages() >= 1); // runs verifyTapestry on the same chart
  assert.ok(createTapestryGraphPdf(p).getNumberOfPages() >= 1);
});

test("presets: format survives save/reload; edits and overrides show as custom", () => {
  const { pr, base } = presetCase("wall-hanging"), c = presetConv(pr);
  const p = convertToTapestry(square(120, 60), presetConvert(pr, c, base.gauge), base);
  const back = parseTapestry(JSON.parse(JSON.stringify(p)));
  assert.equal(back.preset, "wall-hanging"); assert.deepEqual(back, p);
  assert.equal(parseTapestry({ ...JSON.parse(JSON.stringify(p)), preset: "bogus" }).preset, undefined);
  assert.equal(presetDiffers(back, c), false);
  assert.equal(presetDiffers(back, { ...c, width: 90 }), true);
  assert.equal(presetDiffers(back, { ...c, crop: true }), true);
  assert.equal(presetDiffers({ ...back, gauge: yarnPreset("dk") }, c), true);
  assert.equal(presetDiffers(applyTapestryOps(back, [{ op: "addColour", name: "Red", hex: "#ff0000" }]), c), true);
  // Hand-painted stitches keep the format (only chart edits; the panel and yarns still match).
  assert.equal(presetDiffers(applyTapestryOps(back, [{ op: "set", colour: 0, points: [[1, 1]] }]), c), false);
});

test("presets: fit within margins keeps blank space on every side; final row, dowel and skill advisory", () => {
  for (const id of ["wall-hanging", "compact-wall-hanging", "tall-banner"]) {
    const { pr, base } = presetCase(id), g = base.gauge;
    // Design touching the right edge with a wide white area on the left (like the knight export).
    const w = 200, h = 400, data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 20; y < 380; y++) for (let x = 120; x < 200; x++) data.set([0, 0, 0, 255], (y * w + x) * 4);
    const p = convertToTapestry({ width: w, height: h, data }, presetConvert(pr, { ...presetConv(pr), margins: true }, g), base);
    assert.equal(p.width, pr.width); assert.equal(p.height, presetRows(pr.width, pr.ratio, g));
    const cols = new Set<number>(), rowsInk = new Set<number>();
    p.cells.forEach((v, i) => { if (v === 0) { cols.add(i % p.width); rowsInk.add(Math.floor(i / p.width)); } });
    const left = Math.min(...cols), right = p.width - 1 - Math.max(...cols), top = Math.min(...rowsInk), bottom = p.height - 1 - Math.max(...rowsInk);
    const side = pr.margin * p.width, vertical = side / g.stitchesPerInch * g.rowsPerInch;
    for (const m of [left, right]) assert.ok(m >= Math.floor(side) - 1, `${id}: side margin ${m} < ${side}`);
    for (const m of [top, bottom]) assert.ok(m >= Math.floor(vertical) - 1, `${id}: top/bottom margin ${m} < ${vertical}`);
    assert.ok(Math.abs(left - right) <= 1, "centred");
    verifyTapestry(p);
  }
  assert.equal(turnText({ height: 194 }), "After Rows 1-193: ch 1 (does not count as a stitch) and turn. After Row 194, fasten off without a turning chain.");
  assert.equal(turnText({ height: 1 }), "After Row 1, fasten off.");
  const banner = { ...blankTapestry(60, 194, "B", presetGauge()), cells: new Array(60 * 194).fill(1) };
  const hg = hanging(banner);
  assert.equal(hg.rod, 12); assert.ok(Math.abs(hg.overhang - 1.385) < 0.01); // 12" dowel, 9.23" panel → about 1.4" each side
  assert.equal(complexity(banner).level, "Beginner");
  const busy = { ...banner, cells: banner.cells.map((_, i) => (i % 2 ? 0 : 1)) };
  assert.equal(complexity(busy).level, "Advanced");
});

test("artworkColours: counts the artwork's real colours, ignoring anti-aliased edges", async () => {
  const { artworkColours } = await import("../lib/tapestry");
  const make = (cols: number[][], w = 120, h = 120) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { const x = i % w, c = cols[Math.floor(x / (w / cols.length))]; data.set([...c, 255], i * 4); }
    // a 1-pixel blended seam between every band, like anti-aliasing
    for (let y = 0; y < h; y++) for (let b = 1; b < cols.length; b++) { const x = Math.round(b * w / cols.length), m = cols[b - 1].map((v, k) => (v + cols[b][k]) / 2); data.set([...m, 255], (y * w + x) * 4); }
    return { width: w, height: h, data };
  };
  assert.equal(artworkColours(make([[0, 0, 0], [255, 255, 255]])), 2);
  assert.equal(artworkColours(make([[40, 45, 70], [217, 185, 155], [210, 120, 125], [120, 70, 100], [200, 80, 60]])), 5);
  assert.equal(artworkColours(make([[0, 0, 0]])), 2, "never below 2");
});

test("convert: the chart uses as many colours as asked when the art has them (soft edges don't eat clusters)", () => {
  // 6 flat bands 40 px wide with a 6 px blended edge between neighbours (anti-aliasing).
  const cols = [[20, 30, 60], [110, 30, 25], [70, 95, 140], [210, 100, 50], [100, 140, 180], [250, 195, 110]], w = 240, h = 60, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const b = Math.floor(x / 40), t = x % 40 >= 34 && b < 5 ? (x % 40 - 33) / 7 : 0;
    for (let c = 0; c < 3; c++) data[(y * w + x) * 4 + c] = cols[b][c] * (1 - t) + (cols[b + 1]?.[c] ?? 0) * t;
    data[(y * w + x) * 4 + 3] = 255;
  }
  for (const colours of [3, 4, 5, 6]) assert.equal(convertToTapestry({ width: w, height: h, data }, { width: 24, colours, crop: false }, blankTapestry(1, 1)).palette.length, colours);
});
