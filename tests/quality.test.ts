import { test } from "node:test";
import assert from "node:assert/strict";
import { DMC, snapGrid, convertPixels, pixelBlockSize } from "../lib/pattern";
import { cleanConfetti, confettiShare, stitchScore } from "../lib/quality";
import type { Pattern, PixelBuffer } from "../lib/types";

const thread = (code: string) => DMC.find(t => t.code === code)!;
const pattern = (rows: string[], palette: string[]): Pattern => {
  const width = rows[0].length, height = rows.length;
  return { version: 1, title: "t", width, height, cells: rows.join("").split("").map(ch => (ch === "." ? -1 : Number(ch))), palette: palette.map(thread), fabricCount: 14, strands: 2, notes: "", testStitched: false } as Pattern;
};

test("clean up merges near-shade confetti but keeps a high-contrast detail", () => {
  // 0 = 3865 winter white, 1 = 3866 (near shade), 2 = 310 black.
  const p = pattern(["00000", "01000", "00000", "00020", "00000"], ["3865", "3866", "310"]);
  assert.ok(confettiShare(p) > 0);
  assert.deepEqual(cleanConfetti(p, 0).join(), p.cells.join());
  const cleaned = cleanConfetti(p, 1);
  assert.equal(cleaned[6], 0, "near shade merges");
  assert.equal(cleaned[18], 2, "black dot (an eye) stays");
  assert.ok(!cleaned.some((c, i) => (c < 0) !== (p.cells[i] < 0)), "nothing stitched or unstitched");
});

test("stitch score rewards a clean chart over a confetti one", () => {
  const clean = pattern(Array(10).fill("0000011111"), ["3865", "310"]);
  const busy = pattern(Array.from({ length: 10 }, (_, y) => Array.from({ length: 10 }, (_, x) => String((x + y) % 2 ? 0 : (x * 3 + y) % 4)).join("")), ["3865", "310", "321", "699"]);
  const a = stitchScore(clean), b = stitchScore(busy);
  assert.ok(a.score > b.score, `${a.score} > ${b.score}`);
  assert.equal(a.confetti.grade, "good");
  assert.ok(a.score >= 0 && a.score <= 100 && b.score >= 0);
});

test("pixel art with uneven blocks: square edges snap onto the block edges", () => {
  // AI pixel art: 12 blocks per side, 22–26 px each, so an even 24 px grid drifts up to a quarter block off.
  const sizes = [22, 22, 22, 26, 26, 22, 26, 26, 24, 24, 24, 24], edges = sizes.reduce((e, s) => [...e, e[e.length - 1] + s], [0]);
  const n = edges[12], data = new Uint8ClampedArray(n * n * 4), block = (v: number) => edges.findIndex(e => e > v) - 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const bx = block(x), by = block(y), eye = (bx === 3 || bx === 4) && (by === 3 || by === 4) || (bx === 6 && by === 6);
    data.set(eye ? [60, 30, 20, 255] : (bx + by) % 2 ? [240, 180, 150, 255] : [200, 140, 110, 255], (y * n + x) * 4);
  }
  const px: PixelBuffer = { width: n, height: n, data };
  assert.deepEqual(snapGrid(px, 0, n, 12, "x"), edges);
  // Converted at the native size, each block is one stitch: the 2×2 eye is exactly four dark stitches.
  const p = convertPixels(px, { width: 12, height: 12, colors: 3, coverage: .08, crop: false, removeBackground: false, fit: "stretch" } as never);
  const dark = p.palette.findIndex(t => t.rgb[0] < 120);
  assert.equal(p.cells.filter(c => c === dark).length, 5);
  // Fine artwork (thin lines, short runs) keeps the even grid.
  const fine = new Uint8ClampedArray(240 * 24 * 4);
  for (let y = 0; y < 24; y++) for (const x of [52, 53]) fine.set([20, 20, 20, 255], (y * 240 + x) * 4);
  assert.deepEqual(snapGrid({ width: 240, height: 24, data: fine }, 0, 240, 24, "x"), Array.from({ length: 25 }, (_, i) => i * 10));
});

test("pixel art: chart content snaps to the native block count so 1-block gaps survive", () => {
  // 30×30 blocks of 10 px in a checkerboard: 1-block strokes and 1-block gaps (like pixel-font lettering).
  const n = 300, data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data.set((Math.floor(x / 10) + Math.floor(y / 10)) % 2 ? [20, 20, 20, 255] : [240, 240, 240, 255], (y * n + x) * 4);
  const px: PixelBuffer = { width: n, height: n, data };
  assert.ok(Math.abs(pixelBlockSize(px, { left: 0, top: 0, width: n, height: n }) - 10) < .5);
  // 40×40 chart: artwork placed at 30×30 (one stitch per block), centred, every block intact.
  const p = convertPixels(px, { width: 40, height: 40, colors: 2, coverage: .22, crop: false, removeBackground: false, fit: "fit" } as never);
  assert.equal(p.width, 40);
  const row = p.cells.slice(20 * 40 + 5, 20 * 40 + 35).map(c => p.palette[c].rgb[0] < 120 ? 1 : 0);
  assert.deepEqual(row, Array.from({ length: 30 }, (_, i) => (i + 1) % 2));
});
