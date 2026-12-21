import { test } from "node:test";
import assert from "node:assert/strict";
import { clearRect, copyRect, flipClip, mirrorHalf, normalizeRect, pasteClip, scaleClip } from "../lib/selection";

// 4 x 3 chart:
// 0 1 2 3
// 4 5 6 7
// 8 9 . .
const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1, -1];

test("a selection drag in any direction gives the same rectangle", () => {
  assert.deepEqual(normalizeRect(2, 2, 0, 1), { x: 0, y: 1, w: 3, h: 2 });
});

test("copy, flip and paste keep every square, empty ones included", () => {
  const clip = copyRect(cells, 4, { x: 1, y: 1, w: 2, h: 2 });
  assert.deepEqual(clip, { w: 2, h: 2, cells: [5, 6, 9, -1] });
  assert.deepEqual(flipClip(clip, "horizontal").cells, [6, 5, -1, 9]);
  assert.deepEqual(flipClip(clip, "vertical").cells, [9, -1, 5, 6]);
  assert.deepEqual(pasteClip(cells, 4, 3, clip, 0, 0), [5, 6, 2, 3, 9, -1, 6, 7, 8, 9, -1, -1]);
});

test("pasting off the edge drops the squares outside the chart", () => {
  const out = pasteClip(cells, 4, 3, { w: 2, h: 2, cells: [7, 7, 7, 7] }, 3, 2);
  assert.deepEqual(out, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1, 7]);
});

test("mirroring copies one half onto the other and keeps the middle column", () => {
  const row = [1, 2, 3, 4, 5];
  assert.deepEqual(mirrorHalf(row, 5, { x: 0, y: 0, w: 5, h: 1 }, "left-to-right"), [1, 2, 3, 2, 1]);
  assert.deepEqual(mirrorHalf(row, 5, { x: 0, y: 0, w: 5, h: 1 }, "right-to-left"), [5, 4, 3, 4, 5]);
  assert.deepEqual(mirrorHalf(cells, 4, { x: 0, y: 0, w: 4, h: 3 }, "top-to-bottom"), [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3]);
  assert.deepEqual(mirrorHalf(cells, 4, { x: 0, y: 0, w: 2, h: 2 }, "left-to-right"), [0, 0, 2, 3, 4, 4, 6, 7, 8, 9, -1, -1]);
});

test("a flipped copy lands beside its selection, or on the other side at the edge", async () => {
  const { besideSelection } = await import("../lib/selection");
  assert.deepEqual(besideSelection({ x: 2, y: 3, w: 4, h: 2 }, "horizontal", 20, 20), { left: 6, top: 3 });
  assert.deepEqual(besideSelection({ x: 14, y: 3, w: 4, h: 2 }, "horizontal", 20, 20), { left: 10, top: 3 });
  assert.deepEqual(besideSelection({ x: 2, y: 3, w: 4, h: 2 }, "vertical", 20, 20), { left: 2, top: 5 });
});

test("overlay paste (placed text) keeps the chart under empty squares",()=>{
  const cells=[0,0,0,0];
  assert.deepEqual(pasteClip(cells,2,2,{w:2,h:1,cells:[1,-1]},0,0,true),[1,0,0,0]);
  assert.deepEqual(pasteClip(cells,2,2,{w:2,h:1,cells:[1,-1]},0,0),[1,-1,0,0]);
});

test("scaleClip halves a clip by majority and clearRect blanks an area", () => {
  const clip = { w: 4, h: 2, cells: [1, 1, -1, -1, 1, 1, -1, 2] };
  assert.deepEqual(scaleClip(clip, 0.5), { w: 2, h: 1, cells: [1, -1] });
  assert.deepEqual(scaleClip({ w: 1, h: 1, cells: [3] }, 2).cells, [3, 3, 3, 3]);
  assert.deepEqual(clearRect([1, 2, 3, 4], 2, { x: 1, y: 0, w: 1, h: 2 }), [1, -1, 3, -1]);
});
