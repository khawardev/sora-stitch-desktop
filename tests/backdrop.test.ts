import { test } from "node:test";
import assert from "node:assert/strict";
import { convertPixels, rgbToLab, unmixBackground } from "../lib/pattern";
import type { PixelBuffer } from "../lib/types";

test("unmixBackground turns a background blend into partial alpha of the design colour", () => {
  // removed backdrop | 2/3 white + 1/3 black blend | black
  const data = new Uint8ClampedArray([255, 255, 255, 0, 170, 170, 170, 255, 0, 0, 0, 255]);
  unmixBackground(data, 3, 1, [255, 255, 255]);
  assert.ok(Math.abs(data[7] - 85) <= 1, `alpha ${data[7]}`);
  assert.ok(data[4] <= 2, `colour ${data[4]}`);
  assert.deepEqual([...data.slice(8)], [0, 0, 0, 255]);
});

test("a dark-outlined design on white converts without a light ring of stitches around it", () => {
  // 120 × 120 white image: yellow square with a 6px black outline and a 3px antialiased grey blend outside it.
  const size = 120, data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.max(Math.abs(x - 59.5), Math.abs(y - 59.5)), k = (y * size + x) * 4;
    const rgb = d < 34 ? [250, 225, 150] : d < 40 ? [20, 20, 20] : d < 43 ? [175, 175, 175] : null;
    if (rgb) data.set(rgb, k);
  }
  const input: PixelBuffer = { width: size, height: size, data };
  const p = convertPixels(input, { width: 40, colors: 4, crop: false, removeBackground: true, coverage: 0.08, autoColors: false });
  const light = (c: number) => rgbToLab(p.palette[c].rgb)[0] > 70;
  for (let i = 0; i < p.cells.length; i++) {
    const x = i % p.width, c = p.cells[i];
    if (c < 0 || !light(c)) continue;
    const blankBeside = [x > 0 ? i - 1 : -1, x + 1 < p.width ? i + 1 : -1, i - p.width, i + p.width].some(j => j < 0 || j >= p.cells.length || p.cells[j] < 0);
    assert.ok(!blankBeside, `light stitch on the outer edge at column ${x + 1}, row ${Math.floor(i / p.width) + 1}`);
  }
});
