import { test } from "node:test";
import assert from "node:assert/strict";
import { cellAt, cellCentre, eachCell, isSpare, neighbours, removeStrays, COLOR_DEFAULTS, COLORS, colorStats, gridSpan, HALF, imageToColor, reach, reshape, SHAPES } from "../lib/color-mosaic";
import { colorBookChecks, colorPageCount, printCost, interiorPageSize, liveBox } from "../lib/kdp-color";
import type { BookInfo } from "../lib/kdp";
import { COLOR_SIZES } from "../lib/color-mosaic";

const flat = (rgb: number[][]) => { // vertical stripes
  const w = 380, h = 520, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = rgb[Math.floor(x / w * rgb.length)], i = (y * w + x) * 4; data.set([...c, 255], i); }
  return { width: w, height: h, data };
};
const plainSettings = { ...COLOR_DEFAULTS, contrast: 1, saturation: 1 };

test("codes are unique and avoid I and O", () => {
  assert.equal(new Set(COLORS.map(c => c.code)).size, COLORS.length);
  assert.ok(!COLORS.some(c => /[IO]/.test(c.code)));
});
test("stripes keep their colours in every shape; white is blank", () => {
  for (const shape of SHAPES) {
    const g = imageToColor(flat([[0, 0, 0], [220, 30, 38], [22, 66, 150], [255, 255, 255]]), shape, plainSettings), mid = Math.floor(g.rows / 2) * g.cols;
    assert.equal(g.cells.length, g.cols * g.rows);
    const at = (f: number) => g.cells[mid + Math.floor(g.cols * f)];
    assert.deepEqual([at(.1), at(.37), at(.62), at(.88)].map(v => v < 0 ? "blank" : COLORS[v].name), ["Black", "Red", "Dark Blue", "blank"], shape);
  }
});
test("the colour limit holds", () => {
  const g = imageToColor(flat(COLORS.map(c => c.rgb)), "square", { ...plainSettings, maxColors: 6 });
  assert.ok(colorStats(g).used.length <= 6);
});
test("neighbouring cells never touch", () => {
  for (const shape of SHAPES) {
    const g = { shape, cols: 6, rows: 6 }, pts = Array.from({ length: 36 }, (_, i) => i).filter(i => !isSpare(g, i)).map(i => cellCentre(g, i)), span = gridSpan(g);
    pts.forEach((a, i) => {
      assert.ok(a.x + HALF <= span.w && a.y + HALF <= span.h);
      pts.slice(i + 1).forEach(b => assert.ok(reach(shape, a.x - b.x, a.y - b.y) > HALF * 2, shape));
    });
  }
});
test("KDP geometry: bleed page, margins, page count", () => {
  assert.deepEqual(interiorPageSize("8.5x11"), [8.625, 11.25]);
  assert.equal(colorPageCount(100), 211);
  const odd = liveBox("8.5x11", 210, 5), even = liveBox("8.5x11", 210, 4);
  assert.ok(odd.x >= .5 && 8.5 - (odd.x + odd.w) >= .375 - 1e-9); // gutter left, trim edge at 8.5
  assert.ok(even.x - .125 >= .375 && 8.625 - (even.x + even.w) >= .5 - 1e-9); // trim starts at 0.125
  assert.ok(odd.y - .125 >= .375);
  // Centred between the lines of Amazon's previewer: .5" at the spine, .25" outside.
  assert.ok(Math.abs((odd.x - .5) - (8.25 - odd.x - odd.w)) < .001 && Math.abs((even.x - .375) - (8.125 - even.x - even.w)) < .001);
});
test("checks catch short books, repeats and bad ISBNs", () => {
  const info: BookInfo = { title: "A | B", subtitle: "", author: "X", trim: "8.5x11", paper: "bw-white", isbn: "9798307431727" };
  const p = { title: "t", src: "same", grid: imageToColor(flat(COLORS.slice(0, 6).map(c => c.rgb)), "diamond") };
  const errors = (n: number, i = info) => colorBookChecks(Array(n).fill(p), i).filter(c => c.level === "error").map(c => c.text).join("|");
  assert.match(errors(2), /pages.*ISBN.*repeated/);
  assert.equal(colorBookChecks(Array.from({ length: 9 }, (_, i) => ({ ...p, src: String(i) })), { ...info, isbn: "9798307431726" }).filter(c => c.level === "error").length, 0);
});
test("every shape and size fills the printed page alike", () => {
  const live = liveBox("8.5x11", 210, 5);
  for (const size of Object.values(COLOR_SIZES)) for (const shape of SHAPES) {
    const [cols, rows] = size[shape], s = gridSpan({ shape, cols, rows }), pitch = Math.min(live.w / s.w, live.h / s.h);
    assert.ok(s.w * pitch / live.w > .97 && s.h * pitch / live.h > .97 && (shape === "square" || rows % 2 === 1), `${shape} ${cols}x${rows}`);
  }
});
test("by default a pencil colour in the artwork stays that colour", () => {
  COLORS.forEach((c, k) => { if (k) assert.ok(colorStats(imageToColor(flat([[0, 0, 0], c.rgb, [255, 255, 255]]), "square")).used.includes(k), c.name); });
  // Sunlit skin and stone: peach and cream, never yellow or orange.
  const skin = colorStats(imageToColor(flat([[0, 0, 0], [252, 188, 130], [253, 220, 155], [255, 255, 255]]), "hexagon")).used.map(k => COLORS[k].name);
  assert.deepEqual(skin, ["Black", "Cream", "Peach"]);
});
test("a painted picture keeps its colours in another cell shape", () => {
  const left = (g: { shape: (typeof SHAPES)[number]; cols: number; rows: number }) => { const cells = Array<number>(g.cols * g.rows).fill(-1); eachCell(g, (i, x) => { cells[i] = x < g.cols / 2 ? 7 : 13; }); return { ...g, cells }; };
  for (const a of SHAPES) for (const b of SHAPES) {
    const [cols, rows] = COLOR_SIZES.large[a], g = left({ shape: a, cols, rows }), out = reshape(g, b, COLOR_SIZES.large[b]);
    if (a === b) { assert.deepEqual(out, g); continue; }
    let wrong = 0;
    eachCell(out, (i, x) => { if (Math.abs(x / out.cols - .5) > .04 && out.cells[i] !== (x < out.cols / 2 ? 7 : 13)) wrong++; });
    assert.equal(wrong, 0, `${a} to ${b}`);
    assert.ok(out.cells.every((v, i) => !isSpare(out, i) || v === -1));
  }
});
test("a click finds the cell drawn there", () => {
  for (const shape of SHAPES) {
    const g = { shape, cols: 5, rows: 7 };
    for (let i = 0; i < 35; i++) { if (isSpare(g, i)) continue; const c = cellCentre(g, i); assert.equal(cellAt(g, c.x + .2, c.y - .2), i, shape); }
    assert.equal(cellAt(g, -1, 0), -1);
  }
});
test("two flat colours meeting on a slant give no third colour", () => {
  // Every cell on the outline mixes both; averaging used to print purple and red there.
  const w = 300, h = 400, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...(x + y * .6 < 270 ? COLORS[22].rgb : COLORS[13].rgb), 255], (y * w + x) * 4);
  for (const shape of SHAPES) assert.deepEqual(colorStats(imageToColor({ width: w, height: h, data }, shape)).used, [13, 22], shape);
});
test("stray edge cells go, details stay", () => {
  for (const shape of SHAPES) {
    const cols = 9, rows = 21, g = { shape, cols, rows, cells: Array(cols * rows).fill(0) as number[] };
    eachCell(g, (i, x) => { g.cells[i] = x < 5 ? 13 : 22; });
    const around = neighbours(g), inner = around.findIndex((n, i) => g.cells[i] === 13 && n.length === Math.max(...around.map(a => a.length)) && n.every(j => g.cells[j] === 13));
    const rim = around.findIndex((n, i) => g.cells[i] === 13 && n.length > 3 && n.filter(j => g.cells[j] === 22).length > n.length * .25 && n.every(j => j !== inner));
    g.cells[inner] = 0; g.cells[rim] = 7; // a black eye inside the green; a red cell where green meets pink
    const out = removeStrays(g).cells;
    assert.equal(out[inner], 0, shape); assert.notEqual(out[rim], 7, shape);
  }
});
test("colour ink: minimum pages and cost", () => {
  const info: BookInfo = { title: "A", subtitle: "", author: "X", trim: "8.5x11", paper: "standard-color" };
  assert.match(colorBookChecks([], info)[0].text, /needs 72/);
  assert.equal(printCost("bw-white", 212).toFixed(2), "4.60");
});
test("a number in the title must match the pictures", () => {
  const info: BookInfo = { title: "101 Color by Number | Mysteries", subtitle: "", author: "X", trim: "8.5x11", paper: "bw-white" }, grid = imageToColor(flat(COLORS.slice(0, 6).map(c => c.rgb)), "square");
  const said = (n: number) => colorBookChecks(Array.from({ length: n }, (_, i) => ({ title: "t", src: String(i), grid })), info).filter(c => c.level === "error").map(c => c.text).join("|");
  assert.match(said(100), /says 101 pictures, the book has 100/); assert.equal(said(101), "");
});
