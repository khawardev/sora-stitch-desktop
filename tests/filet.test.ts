import test from "node:test";
import assert from "node:assert/strict";
import { applyFiletOps, gaugeText, blankFilet, cellsFromRuns, cleanupCells, verifyFilet, convertToFilet, DEFAULT_GAUGE, filetStats, foundationChain, laceGeometry, normalizeCells, otsu, pairRoles, parseFilet, rowRuns, textGrid, writtenRows, type FiletPattern } from "../lib/filet";
import { createFiletPdf, planFiletPages } from "../lib/filet-pdf";

// 3 wide × 2 tall chart (top row first): # . #  /  # # .
const small = (): FiletPattern => ({ ...blankFilet(3, 2), cells: [1, 0, 1, 1, 1, 0] });

test("rows read from the bottom, odd right to left, even left to right", () => {
  const p = small();
  assert.deepEqual(rowRuns(p, 1), { direction: "rtl", runs: [{ stitch: "space", count: 1 }, { stitch: "block", count: 2 }] });
  assert.deepEqual(rowRuns(p, 2), { direction: "ltr", runs: [{ stitch: "block", count: 1 }, { stitch: "space", count: 1 }, { stitch: "block", count: 1 }] });
});

test("foundation chain: 3 per square + 5 for an open start, + 3 for a block start", () => {
  assert.equal(foundationChain(small()), 14); // row 1 starts (right) with a space
  assert.equal(foundationChain({ ...small(), cells: [1, 0, 1, 0, 1, 1] }), 12);
  const rows = writtenRows(small());
  assert.equal(rows[0], "Foundation: Ch 14.");
  // The start makes the whole first square; "Then" lists only what follows, so nothing is counted twice.
  assert.equal(rows[1], "Row 1 (right to left): dc in 8th ch from hook (first open mesh made). Then: 2 solid blocks. Turn.");
  assert.equal(rows[2], "Row 2 (left to right): ch 3 (counts as first dc), dc in next 3 sts (first solid block made). Then: 1 open mesh, 1 solid block. Fasten off.");
  assert.equal(writtenRows({ ...small(), cells: [1, 1, 1, 0, 1, 1] })[1], "Row 1 (right to left): dc in 4th ch from hook and next 2 ch (first solid block made). Then: 1 solid block, 1 open mesh. Turn.");
  assert.equal(gaugeText(DEFAULT_GAUGE), "18 meshes and 16 rows = 4\" (10.2 cm)");
  assert.equal(gaugeText({ squaresPerInch: 1.2, rowsPerInch: 1.1 }), "12 meshes and 11 rows = 10\" (25.4 cm)");
  assert.match(writtenRows({ ...small(), terms: "UK" })[1], /tr in 8th ch/);
});

test("conversion: dark becomes blocks, transparent stays open, proportions follow the gauge", () => {
  // 20×10 image: left half black, right half transparent.
  const w = 20, h = 10, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (x < 10) { data[i + 3] = 255; } }
  const p = convertToFilet({ width: w, height: h, data }, { width: 10, crop: false }, { ...blankFilet(1, 1), gauge: { ...DEFAULT_GAUGE, rowsPerInch: 2 * DEFAULT_GAUGE.squaresPerInch } });
  assert.equal(p.width, 10); assert.equal(p.height, 10); // 2:1 image, rows twice as dense
  assert.deepEqual(p.cells.slice(0, 10), [1, 1, 1, 1, 1, 0, 0, 0, 0, 0]);
  assert.ok(otsu([10, 12, 240, 250]) > 12 && otsu([10, 12, 240, 250]) < 240);
});

test("cleanup flips lone squares only", () => {
  assert.deepEqual(cleanupCells([0, 0, 0, 0, 1, 0, 0, 0, 0], 3, 3), new Array(9).fill(0));
  assert.deepEqual(cleanupCells([1, 1, 0, 1, 1, 0, 0, 0, 0], 3, 3), [1, 1, 0, 1, 1, 0, 0, 0, 0]);
});

test("ops: set by chart row (1 = bottom), invert, mirror, border, trim; file round trip", () => {
  let p = applyFiletOps(blankFilet(4, 3), [{ op: "set", value: 1, points: [[1, 1]] }]);
  assert.equal(p.cells[8], 1); // bottom-left
  p = applyFiletOps(p, [{ op: "mirror", direction: "left-to-right" }]);
  assert.equal(p.cells[11], 1);
  p = applyFiletOps(p, [{ op: "border", frame: 1, margin: 1 }]);
  assert.equal(p.width, 8); assert.equal(p.cells[0], 1); assert.equal(p.cells[9], 0);
  assert.equal(applyFiletOps(p, [{ op: "invert" }]).cells[0], 0);
  assert.equal(applyFiletOps(blankFilet(5, 5), [{ op: "set", value: 1, rect: { x: 2, row: 2, w: 2, h: 1 } }, { op: "trim" }]).width, 2);
  assert.throws(() => applyFiletOps(blankFilet(2, 2), [{ op: "set", value: 1, points: [[3, 1]] }]));
  assert.deepEqual(parseFilet(JSON.parse(JSON.stringify(p))), p);
  assert.throws(() => parseFilet({ format: "sorastitch-filet", width: 2, height: 2, cells: [0, 5, 0, 0] }));
  assert.equal(textGrid(small()), "  2 #.#\n  1 ##.");
});

test("lacets and bars: pairs of 2 squares, starts, counts, instructions", () => {
  // Row of 6: lacet on squares 1-2, bar on 3-4, then 2 spaces.
  let p = applyFiletOps(blankFilet(6, 2), [{ op: "pair", kind: "lacet", points: [[1, 1]] }, { op: "pair", kind: "bar", points: [[3, 1]] }]);
  assert.deepEqual(p.cells.slice(6), [2, 2, 3, 3, 0, 0]);
  assert.deepEqual([...pairRoles(p.cells, 6)].slice(6), [1, 2, 1, 2, 0, 0]);
  assert.deepEqual(rowRuns(p, 1).runs, [{ stitch: "space", count: 2 }, { stitch: "bar", count: 1 }, { stitch: "lacet", count: 1 }]);
  const s = filetStats(p);
  assert.equal(s.lacets, 1); assert.equal(s.bars, 1); assert.equal(s.spaces, 8);
  assert.equal(textGrid(p).split("\n")[1], "  1 vv==..");
  // Row 1 starting (on the right) with a lacet: 3 per square + 6; with a bar: + 8.
  assert.equal(foundationChain(applyFiletOps(blankFilet(4, 1), [{ op: "pair", kind: "lacet", points: [[3, 1]] }])), 18);
  assert.equal(foundationChain(applyFiletOps(blankFilet(4, 1), [{ op: "pair", kind: "bar", points: [[3, 1]] }])), 20);
  assert.match(writtenRows(applyFiletOps(blankFilet(4, 1), [{ op: "pair", kind: "lacet", points: [[3, 1]] }]))[1], /sc in 9th ch from hook, ch 3, sk 2 ch, dc in next ch \(first lacet made\). Then: 2 open meshes\./);
  // Painting one half of a pair clears the other; a new pair overlapping an old one replaces it.
  p = applyFiletOps(p, [{ op: "set", value: 1, points: [[2, 1]] }]);
  assert.deepEqual(p.cells.slice(6), [0, 1, 3, 3, 0, 0]);
  p = applyFiletOps(p, [{ op: "pair", kind: "lacet", points: [[4, 1]] }]);
  assert.deepEqual(p.cells.slice(6), [0, 1, 0, 2, 2, 0]);
  assert.throws(() => applyFiletOps(p, [{ op: "pair", kind: "bar", points: [[6, 1]] }]), /2 squares/);
  assert.deepEqual(normalizeCells([2, 2, 2, 0], 4), [2, 2, 0, 0]);
  assert.deepEqual(applyFiletOps(blankFilet(6, 1), [{ op: "pair", kind: "lacet", rect: { x: 1, row: 1, w: 5, h: 1 } }]).cells, [2, 2, 2, 2, 0, 0]);
  // Invert leaves pairs alone; files keep them.
  assert.deepEqual(applyFiletOps(p, [{ op: "invert" }]).cells.slice(6), [1, 0, 1, 2, 2, 1]);
  assert.deepEqual(parseFilet(JSON.parse(JSON.stringify(p))).cells, p.cells);
  // Lace: no post between a pair's squares, a V for the lacet.
  const g = laceGeometry({ width: 2, height: 1, cells: [2, 2] });
  assert.equal(g.lines.length, 2);
  assert.ok(!g.rects.some(([x, , w]) => Math.abs(x + w / 2 - 1) < 1e-9 && w < 0.5));
});

test("PDF: cover, glance, technique, preview, complete chart, sections, quick-read, written, finishing", () => {
  // Small chart: 8 fixed pages + 1 section + 1 quick-read + 1 written page.
  const doc = createFiletPdf(applyFiletOps(small(), [{ op: "pair", kind: "lacet", points: [[1, 1]] }]));
  assert.equal(doc.getNumberOfPages(), 9);
  for (const paper of ["a4", "letter"] as const) {
    const big = blankFilet(150, 120), plan = planFiletPages(big, paper);
    assert.ok(plan.tiles.length > 1 && plan.cell >= 4.2);
    // Sections cover every square exactly once; section 1 holds row 1's start (bottom right).
    assert.equal(plan.tiles.reduce((s, t) => s + t.w * t.h, 0), 150 * 120);
    assert.equal(plan.tiles[0].row, 1); assert.equal(plan.tiles[0].x + plan.tiles[0].w - 1, 150);
    assert.ok(createFiletPdf(big, { paper }).getNumberOfPages() >= 6 + plan.tiles.length + 2);
  }
});

test("written rows always rebuild the chart exactly (random charts with lacets and bars)", () => {
  let seed = 7; const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let n = 0; n < 40; n++) {
    const w = 3 + Math.floor(rand() * 30), h = 1 + Math.floor(rand() * 20);
    let p: FiletPattern = { ...blankFilet(w, h), cells: Array.from({ length: w * h }, () => rand() < 0.5 ? 1 : 0) };
    for (let k = 0; k < 5; k++) p = applyFiletOps(p, [{ op: "pair", kind: rand() < 0.5 ? "lacet" : "bar", points: [[1 + Math.floor(rand() * (w - 1)), 1 + Math.floor(rand() * h)]] }]);
    verifyFilet(p);
    for (let row = 1; row <= h; row++) { const r = rowRuns(p, row), cells = cellsFromRuns(r.direction, r.runs); assert.equal(cells.length, w); }
  }
  assert.throws(() => verifyFilet({ width: 2, height: 1, cells: [0, 9] }), /do not match/);
});

// Shapes drawn at 4x and averaged down, so edges fall between pixels as in real artwork. Returns the chart's rows.
function drawn(W: number, H: number, ink: (x: number, y: number) => boolean, width: number, height: number) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...new Array(3).fill(ink(x + 0.5, y + 0.5) ? 0 : 255), 255], (y * W + x) * 4);
  const p = convertToFilet({ width: W, height: H, data }, { width, height, crop: false, cleanup: false }, blankFilet(5, 5));
  return Array.from({ length: height }, (_, y) => p.cells.slice(y * width, (y + 1) * width).join(""));
}
test("conversion: copies of a motif get the same squares, and a mirrored picture stays mirrored", () => {
  // A ring with a thin bar under it, four times, at a spacing that never lands on whole rows.
  const motif = (x: number, y: number) => { const d = Math.hypot(x - 203, y - 70); return (d < 60 && d > 33) || (Math.abs(x - 203) < 70 && y > 142 && y < 158); };
  const step = 213, rows = drawn(400, 4 * step, (x, y) => motif(x, (y % step)), 40, 85);
  const text = rows.join("\n").split(/(?:^0+$\n?)+/m).filter(Boolean).map(t => t.trim());
  assert.equal(text.length % 4, 0); // ring and bar, or both together, per copy
  const per = text.length / 4;
  for (let k = 1; k < 4; k++) assert.deepEqual(text.slice(k * per, (k + 1) * per), text.slice(0, per), `copy ${k + 1}`);
  const strip = rows.map(r => r.replace(/^0+|0+$/g, ""));
  for (const r of strip) assert.equal(r, [...r].reverse().join(""));
});
test("conversion: a difference between two mirrored halves is kept, also on a black background", () => {
  const face = (x: number, y: number) => Math.hypot(x - 200, y - 200) < 150 && !(Math.hypot(x - 140, y - 160) < 22);
  for (const flip of [false, true]) {
    const rows = drawn(400, 400, (x, y) => face(x, y) !== flip, 40, 40), eye = flip ? "1" : "0";
    assert.equal(rows[16][14], eye); assert.notEqual(rows[16][25], eye);
  }
});
test("conversion: a gap thinner than a square stays open", () => {
  const rows = drawn(400, 400, (x, y) => Math.abs(x - 200) < 150 && Math.abs(y - 200) < 150 && !(y > 203 && y < 210), 40, 40);
  assert.ok(rows.some((r, i) => i > 10 && i < 30 && /^0+$/.test(r)));
});
test("conversion: a plain square stays a plain square wherever it sits on the grid", () => {
  for (const w of [60, 120, 200]) for (const at of [40, 50, 53, 57]) {
    const rows = drawn(300, 300, (x, y) => x > at && x < at + w && y > at && y < at + w, 60, 53), filled = rows.filter(r => r.includes("1"));
    assert.equal(new Set(filled).size, 1, `${w} at ${at}`); assert.match(filled[0], /^0+1+0+$/);
    assert.ok(Math.abs(filled[0].replaceAll("0", "").length - w / 5) <= 1 && Math.abs(filled.length - w * 53 / 300) <= 1.01, `${w} at ${at}: size`);
  }
});
