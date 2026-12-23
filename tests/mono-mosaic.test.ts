import { test } from "node:test";
import assert from "node:assert/strict";
import { imageToMono, levelFor, monoStats, tidy, MONO_DEFAULTS } from "../lib/mono-mosaic";
import { monoPageCount, practiceGrid } from "../lib/kdp-mono";

// A white image with a horizontal grey ramp (black → light) in its middle band.
function ramp(w: number, h: number) {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = h / 4; y < h * 3 / 4; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, v = Math.round(x / (w - 1) * 220); data[i] = data[i + 1] = data[i + 2] = v; }
  return { width: w, height: h, data };
}

test("darkness maps to marks in order, light stays blank", () => {
  assert.equal(levelFor(0), -1);
  assert.equal(levelFor(.05), -1);
  assert.equal(levelFor(.15), 0);
  assert.equal(levelFor(.9), 5);
  for (let d = 0, last = -1; d <= 1; d += .01) { const l = levelFor(d); assert.ok(l >= last); last = l; }
});

test("a ramp uses every mark, dark on the left, and keeps the white border blank", () => {
  const g = imageToMono(ramp(200, 200), { ...MONO_DEFAULTS, cols: 40, rows: 40 });
  assert.equal(g.cells.length, 1600);
  const mid = g.cells.slice(20 * 40, 21 * 40);
  assert.equal(mid[0], 5);
  assert.ok(mid[39] <= 0);
  assert.deepEqual([...new Set(mid.filter(v => v >= 0))].sort(), [0, 1, 2, 3, 4, 5]);
  assert.equal(g.cells[0], -1);
  const s = monoStats(g);
  assert.ok(Math.abs(s.share.reduce((a, b) => a + b, 0) - 1) < 1e-9);
});

test("a lone speck takes its neighbours' code", () => {
  const cells = Array(9).fill(3); cells[4] = 5;
  assert.equal(tidy(cells, 3, 3)[4], 3);
});

test("page count: 8 front pages, 2 per puzzle, solutions, thank you", () => {
  assert.equal(monoPageCount(50), 8 + 100 + 3 + 1);
  assert.equal(monoPageCount(20), 8 + 40 + 1 + 1);
  const p = practiceGrid({ cols: 44, rows: 58, cells: Array(44 * 58).fill(4) });
  assert.deepEqual([p.cols, p.rows], [15, 20]);
  assert.ok(p.cells.every(v => v === 4));
});
