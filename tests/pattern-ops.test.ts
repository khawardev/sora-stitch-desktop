import { test } from "node:test";
import assert from "node:assert/strict";
import { applyOps } from "../mcp/pattern-ops";
import { DMC } from "../lib/pattern";
import type { Pattern } from "../lib/types";

const thread = (code: string) => DMC.find(t => t.code === code)!;
// 6 × 4 chart: left half DMC 310, right half blank.
const chart = (): Pattern => ({ version: 1, title: "t", width: 6, height: 4, cells: Array.from({ length: 24 }, (_, i) => (i % 6 < 3 ? 0 : -1)), palette: [thread("310")], fabricCount: 14, strands: 2, notes: "", testStitched: true });
const at = (p: Pattern, x: number, y: number) => { const c = p.cells[(y - 1) * p.width + x - 1]; return c < 0 ? null : p.palette[c].code; };

test("paint, brush and erase use 1-based coordinates and add new threads", () => {
  const p = applyOps(chart(), [{ op: "paint", thread: "666", points: [[6, 4]] }, { op: "paint", thread: null, points: [[2, 2]], brush: 3 }]);
  assert.equal(at(p, 6, 4), "666");
  for (const [x, y] of [[1, 1], [3, 3], [2, 2]]) assert.equal(at(p, x, y), null);
  assert.equal(at(p, 1, 4), "310");
  assert.equal(p.testStitched, false);
});

test("line, rect outline and flood fill", () => {
  const line = applyOps(chart(), [{ op: "line", thread: "666", from: [1, 1], to: [6, 4] }]);
  assert.equal(at(line, 1, 1), "666"); assert.equal(at(line, 6, 4), "666");
  const box = applyOps(chart(), [{ op: "rect", thread: "666", area: { x: 4, y: 1, w: 3, h: 4 }, outline: true }]);
  assert.equal(at(box, 4, 1), "666"); assert.equal(at(box, 5, 2), null);
  const fill = applyOps(chart(), [{ op: "fill", thread: "666", at: [5, 2] }]);
  assert.equal(fill.cells.filter(c => c >= 0 && fill.palette[c].code === "666").length, 12);
  assert.equal(at(fill, 1, 1), "310");
});

test("recolor inside an area, copy with flip and move, mirror", () => {
  const re = applyOps(chart(), [{ op: "recolor", from: "310", to: "666", area: { x: 1, y: 1, w: 2, h: 1 } }]);
  assert.deepEqual([at(re, 1, 1), at(re, 2, 1), at(re, 3, 1), at(re, 1, 2)], ["666", "666", "310", "310"]);
  const base = applyOps(chart(), [{ op: "paint", thread: "666", points: [[1, 1]] }]);
  const moved = applyOps(base, [{ op: "copy", area: { x: 1, y: 1, w: 3, h: 1 }, to: [4, 1], flip: "horizontal", move: true }]);
  assert.deepEqual([at(moved, 1, 1), at(moved, 4, 1), at(moved, 6, 1)], [null, "310", "666"]);
  const mirrored = applyOps(base, [{ op: "mirror", direction: "left-to-right" }]);
  assert.equal(at(mirrored, 6, 1), "666"); assert.equal(at(mirrored, 4, 4), "310");
});

test("rejects squares outside the chart and unknown threads", () => {
  assert.throws(() => applyOps(chart(), [{ op: "paint", thread: "310", points: [[7, 1]] }]), /outside the chart/);
  assert.throws(() => applyOps(chart(), [{ op: "paint", thread: "nope", points: [[1, 1]] }]), /Unknown DMC/);
  assert.throws(() => applyOps(chart(), [{ op: "recolor", from: "666", to: null }]), /not in this pattern/);
});

test("removeHalo erases a light ring outside a dark outline but keeps pale areas that have no outline", async () => {
  const { removeHalo } = await import("../mcp/pattern-ops");
  // Row: blank, white ring, black outline, yellow fill, black outline, white ring, blank | pale glass edge on row 2.
  const palette = [thread("B5200"), thread("310"), thread("3822"), thread("3841")];
  const p: Pattern = { ...chart(), width: 7, height: 2, palette, cells: [-1, 0, 1, 2, 1, 0, -1, -1, 3, 3, 3, 3, 3, -1] };
  const { pattern, removed } = removeHalo(p);
  assert.equal(removed, 2);
  assert.deepEqual(pattern.cells.slice(0, 7), [-1, -1, 1, 2, 1, -1, -1]);
  assert.deepEqual(pattern.cells.slice(7), p.cells.slice(7));
});

test("recolor merges several threads, smooth removes speckle but keeps protected threads, text draws pixel letters", () => {
  const merged = applyOps(chart(), [{ op: "paint", thread: "666", points: [[1, 1]] }, { op: "recolor", from: ["310", "666"], to: "647" }]);
  assert.equal(at(merged, 1, 1), "647"); assert.equal(at(merged, 3, 4), "647"); assert.equal(at(merged, 5, 1), null);
  const speck = (keep?: string[]) => applyOps(chart(), [{ op: "rect", thread: "310", area: { x: 1, y: 1, w: 6, h: 4 } }, { op: "paint", thread: "666", points: [[3, 2]] }, { op: "smooth", keep }]);
  assert.equal(at(speck(), 3, 2), "310");
  assert.equal(at(speck(["666"]), 3, 2), "666");
  assert.equal(at(applyOps(chart(), [{ op: "smooth" }]), 5, 2), null, "blank fabric is never filled");
  const wide: Pattern = { ...chart(), width: 20, height: 9, cells: Array(180).fill(-1) };
  const lit = applyOps(wide, [{ op: "text", text: "1", at: [10, 2], thread: "310", align: "center" }]);
  // 5x7 "1": middle column fully stitched, base row 01110.
  for (let y = 2; y <= 8; y++) assert.equal(at(lit, 10, y), "310");
  assert.deepEqual([9, 10, 11].map(x => at(lit, x, 8)), ["310", "310", "310"]);
  assert.throws(() => applyOps(wide, [{ op: "text", text: "WIDE TEXT", at: [1, 1], thread: "310" }]), /outside the chart/);
  assert.throws(() => applyOps(wide, [{ op: "text", text: "%", at: [1, 1], thread: "310", font: "3x5" }]), /no "%"/);
});

test("5x7 text keeps lowercase letters distinct from capitals", () => {
  const wide: Pattern = { ...chart(), width: 20, height: 9, cells: Array(180).fill(-1) };
  const draw = (text: string) => applyOps(wide, [{ op: "text", text, at: [1, 1], thread: "310" }]).cells.join();
  assert.notEqual(draw("u"), draw("U"));
});

test("resize scales an area around its centre, clears its old spot, and refuses to leave the chart", () => {
  const wide: Pattern = { ...chart(), width: 10, height: 10, cells: Array(100).fill(-1) };
  const area = { x: 4, y: 4, w: 4, h: 4 }, square = applyOps(wide, [{ op: "rect", thread: "310", area }]), count = (p: Pattern) => p.cells.filter(c => c >= 0).length;
  const small = applyOps(square, [{ op: "resize", area, scale: 0.5 }]);
  assert.equal(count(small), 4); assert.equal(at(small, 5, 5), "310"); assert.equal(at(small, 4, 4), null);
  const moved = applyOps(square, [{ op: "resize", area, scale: 2, to: [1, 1] }]);
  assert.equal(count(moved), 64); assert.equal(at(moved, 1, 1), "310");
  assert.throws(() => applyOps(square, [{ op: "resize", area, scale: 3 }]), /does not fit/);
});
