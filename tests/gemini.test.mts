import test from "node:test";
import assert from "node:assert/strict";
import "../mcp/node-env.ts";
const { cutBackdrop } = await import("../lib/pattern.ts");

test("Gemini backdrop cut removes white and painted checkerboards but keeps white inside the design", () => {
  const size = 12, data = new Uint8ClampedArray(size * size * 4);
  const set = (x: number, y: number, [r, g, b]: number[]) => data.set([r, g, b, 255], (y * size + x) * 4);
  // Checkerboard backdrop, a red ring (3..8) with a white hole in the middle.
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) set(x, y, (x + y) % 2 ? [204, 204, 204] : [255, 255, 255]);
  for (let y = 3; y <= 8; y++) for (let x = 3; x <= 8; x++) set(x, y, x === 3 || x === 8 || y === 3 || y === 8 ? [200, 20, 30] : [255, 255, 255]);
  cutBackdrop(data, size, size);
  const alpha = (x: number, y: number) => data[(y * size + x) * 4 + 3];
  assert.equal(alpha(0, 0), 0);
  assert.equal(alpha(1, 0), 0);
  assert.equal(alpha(3, 3), 255);
  assert.equal(alpha(5, 5), 255);
});
