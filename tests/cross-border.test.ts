import test from "node:test";
import assert from "node:assert/strict";
import { addBorder, hasBorder, removeBorder } from "../lib/cross-border";
import { CROSS_STYLES } from "../lib/cross-border";
import { withEditMargin } from "../lib/pattern";
import type { Pattern, Thread } from "../lib/types";

const red: Thread = { code: "321", name: "Red", hex: "#c72b3b", rgb: [199, 43, 59], symbol: "X" } as Thread;
const black: Thread = { code: "310", name: "Black", hex: "#000000", rgb: [0, 0, 0], symbol: "O" } as Thread;
// 6×4 design with blank corners.
const cells = [-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1];
const p: Pattern = { version: 1, title: "t", width: 6, height: 4, cells, palette: [red], fabricCount: 14, strands: 2, notes: "", testStitched: false };

test("every border style wraps the design untouched and comes off cleanly, even inside the edit margin", () => {
  for (const { id } of CROSS_STYLES) {
    const { pattern, border } = addBorder(p, id, 2, black);
    const g = border.grow;
    assert.equal(pattern.width, 6 + 2 * g);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) if (cells[y * 6 + x] >= 0) assert.equal(pattern.cells[(y + g) * pattern.width + x + g], cells[y * 6 + x], id);
    if (id !== "sawtooth-out" && id !== "scallop" && !id.startsWith("stamp")) assert.equal(pattern.cells[0], pattern.palette.findIndex(t => t.code === "310"), `${id}: outer corner is the border thread`);
    const shown = withEditMargin(pattern);
    assert.ok(hasBorder(shown, border));
    assert.deepEqual(removeBorder(shown, border).cells, cells, id);
    assert.ok(!hasBorder(p, border));
  }
});

test("no padding: the border sits right against an edge-to-edge design; sawtooth-out teeth point outward", () => {
  const full: Pattern = { ...p, cells: cells.map(() => 0) };
  const padded = addBorder(full, "solid", 1, black), tight = addBorder(full, "solid", 1, black, false);
  assert.ok(padded.border.grow > 1);
  assert.equal(tight.border.grow, 1);
  const { pattern } = addBorder(full, "sawtooth-out", 1, black, false), b = pattern.palette.findIndex(t => t.code === "310");
  const row = (y: number) => pattern.cells.slice(y * pattern.width, (y + 1) * pattern.width);
  assert.ok(row(0).filter(c => c === b).length < row(2).filter(c => c === b).length, "outer tooth row narrower");
  assert.ok(row(3).every(c => c === b), "band row solid");
});

test("no padding: styles with a built-in gap ring touch the design (no blank row between)", () => {
  const full: Pattern = { ...p, cells: cells.map(() => 0) };
  for (const id of ["sawtooth", "sawtooth-out", "dotted", "diamonds", "rope", "solid", "double", "lace"] as const) {
    const { pattern, border } = addBorder(full, id, 1, black, false), g = border.grow, w = pattern.width;
    const ring = Array.from({ length: 6 }, (_, x) => pattern.cells[(g - 1) * w + g + x]);
    assert.ok(ring.some(c => c >= 0), `${id}: something stitched right above the design`);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) assert.equal(pattern.cells[(y + g) * w + x + g], 0, `${id}: design intact`);
  }
});

test("the border is locked: painting, erasing or swapping its thread never changes it", async () => {
  const { lockBorder } = await import("../lib/cross-border");
  for (const pad of [true, false]) for (const id of ["sawtooth-out", "corner-flowers", "solid"] as const) {
    const { pattern, border } = addBorder(p, id, 2, black, pad);
    const scribble = { ...pattern, cells: pattern.cells.map((c, i) => (i % 3 ? -1 : 0)) };
    const back = lockBorder(scribble, border);
    for (const [i] of border.locked) assert.equal(back.cells[i], pattern.cells[i], `${id} square ${i}`);
    const swapped = lockBorder({ ...pattern, palette: pattern.palette.map(t => (t.code === "310" ? red : t)) }, border);
    for (const [i, on] of border.locked) if (on === 1) assert.equal(swapped.palette[swapped.cells[i]].code, "310", `${id}: border keeps its thread`);
  }
});

test("stamp: one colour, perforated outer row with cut corners; caption strip below stays editable", async () => {
  const { lockBorder } = await import("../lib/cross-border");
  for (const th of [black, red]) {
    const { pattern, border } = addBorder(p, "stamp", 1, th), w = pattern.width, h = pattern.height;
    const at = (x: number, y: number) => pattern.cells[y * w + x], codes = new Set(pattern.cells.filter((c, i) => c >= 0 && border.locked.some(([j]) => j === i)).map(c => pattern.palette[c].code));
    assert.deepEqual([...codes], [th.code], "the whole border in the chosen colour");
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) assert.equal(at(x, y), -1, "corners cut");
    assert.deepEqual([2, 3, 4, 5, 6].map(x => at(x, 0) >= 0), [true, false, false, false, true], "tooth tips every 4 stitches");
    assert.deepEqual([3, 4, 5].map(x => at(x, 1) >= 0), [true, false, true], "tooth bases 3 wide");
    assert.ok(Array.from({ length: w - 4 }, (_, x) => at(x + 2, 2)).every(c => c >= 0), "solid band inside the teeth");
  }
  const plain = addBorder(p, "stamp", 1, black).pattern, cap = addBorder(p, "stamp-caption", 1, black);
  assert.ok(cap.pattern.height - plain.height >= 9, "caption strip");
  const g = cap.border.grow, w = cap.pattern.width, i = (g + 4 + 3) * w + g + 2;
  assert.ok(!cap.border.locked.some(([j]) => j === i), "caption square is editable");
  const written = lockBorder({ ...cap.pattern, cells: cap.pattern.cells.map((c, j) => (j === i ? 0 : c)) }, cap.border);
  assert.equal(written.cells[i], 0, "text in the caption survives the lock");
  assert.deepEqual(removeBorder(cap.pattern, cap.border).cells, cells);
});
