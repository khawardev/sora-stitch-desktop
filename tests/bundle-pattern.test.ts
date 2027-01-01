import { test } from "node:test";
import assert from "node:assert/strict";
import { ORDER_DEFAULTS, bundleSize, countCover, coverHeading, customSize, movePhoto, photoRatio, splitDeliverables, typedHeading, uniqueSlugs, withCover, type BundleProject } from "../lib/bundle-pattern";
import { zipFiles } from "../lib/zip";
import type { Pattern } from "../lib/types";

const design = (n: number, colour: number, bw = colour) => [{ name: `${n}-color.pdf`, data: new Uint8Array(colour) }, { name: `${n}-black-and-white.pdf`, data: new Uint8Array(bw) }];
const bytes = (zip: { data: Uint8Array }[]) => zip.reduce((sum, f) => sum + f.data.length, 0);

test("six equal designs become two zips of six PDFs, in order", () => {
  const zips = splitDeliverables(Array.from({ length: 6 }, (_, i) => design(i + 1, 10)), 1000);
  assert.deepEqual(zips.map(z => z.length), [6, 6]);
  assert.equal(zips.flat().map(f => f.name[0]).join(""), "112233445566");
});
test("more zips only when the size needs them, each under the limit, pairs kept together", () => {
  const sizes = [30, 5, 5, 40, 10, 45, 20], zips = splitDeliverables(sizes.map((s, i) => design(i + 1, s)), 100);
  assert.equal(zips.flat().length, 14);
  assert.equal(zips.length, 4);
  for (const zip of zips) { assert.ok(bytes(zip) <= 100); assert.equal(zip.length % 2, 0); }
});
test("a pair over the limit is split; a single PDF over it is refused by name", () => {
  const zips = splitDeliverables([design(1, 80, 70), design(2, 10)], 100);
  assert.ok(zips.every(z => bytes(z) <= 100)); assert.equal(zips.flat().length, 4);
  assert.throws(() => splitDeliverables([design(1, 120, 5), design(2, 10)], 100), /1-color\.pdf/);
});
test("a full zip of 25 designs' PDFs stays under 20 MB with its headers", () => {
  const zips = splitDeliverables(Array.from({ length: 25 }, (_, i) => design(i + 1, 390_000)));
  assert.ok(zips.every(z => zipFiles(z).size < 20_000_000));
});
test("the first photo is the cover; a chosen cover stays", () => {
  const p: BundleProject = { name: "", defaults: { size: "10x14", colors: 32 }, designs: [], cover: null, photos: [{ id: "a", src: "A" }, { id: "b", src: "B" }] };
  const next = withCover(p);
  assert.equal(next.cover, "A"); assert.deepEqual(next.photos.map(x => x.src), ["B"]);
  assert.equal(withCover(next), next); assert.equal(withCover({ ...p, photos: [] }).cover, null);
});
test("photos move to any place, and the first place is always the cover", () => {
  const p: BundleProject = { name: "", defaults: { size: "10x14", colors: 32 }, designs: [], cover: "A", photos: [{ id: "b", src: "B" }, { id: "c", src: "C" }] };
  const order = (x: BundleProject) => [x.cover, ...x.photos.map(f => f.src)].join("");
  assert.equal(order(movePhoto(p, 1, 2)), "ACB"); assert.equal(order(movePhoto(p, 2, 0)), "CAB"); assert.equal(order(movePhoto(p, 0, 2)), "BCA");
  assert.ok(movePhoto(p, 0, 2).photos.every(f => f.id));
  assert.equal(movePhoto(p, 0, -1), p); assert.equal(movePhoto(p, 2, 3), p);
});
test("tall photos stay 3:4, the rest are square", () => {
  assert.deepEqual([[1536, 2048], [1024, 1536], [1024, 1024], [1536, 1024]].map(([w, h]) => photoRatio(w, h)), [4 / 3, 4 / 3, 1, 1]);
});
test("the cover text: the default, and typed lines in capitals without blank lines", () => {
  const chart = (width: number, height: number, canvas?: Pattern["canvas"]) => ({ width, height, canvas, palette: [], cells: Array(width * height).fill(0) }) as unknown as Pattern;
  const p = chart(50, 40, { left: 0, top: 0, width: 56, height: 56 });
  assert.equal(coverHeading(16, "Christmas Ornaments", [p, p]), "16 ● CHRISTMAS ORNAMENTS\n56 X 56 STITCHES");
  assert.equal(coverHeading(2, "Set", [p, chart(84, 40)]), "2 ● SET\nUP TO 84 X 56 STITCHES");
  assert.equal(coverHeading(3, " ", []), "3 ● CROSS STITCH PATTERNS");
  assert.equal(coverHeading(0, "Set", []), "SET");
  assert.equal(typedHeading(" 16 Cozy \n\nPatterns\n"), "16 COZY\nPATTERNS");
});
test("an edited cover text keeps the number of designs", () => {
  assert.equal(countCover("16 ● Winter", 12, 0), "12 ● Winter");
  assert.equal(countCover("16 Winter\nPatterns", 17, 16), "17 Winter\nPatterns");
  assert.equal(countCover("12 Days of Christmas", 17, 16), "12 Days of Christmas");
  assert.equal(countCover("Winter 16", 17, 16), "Winter 16");
  assert.equal(countCover("16 ● Winter", 0, 16), "16 ● Winter");
  assert.equal(countCover("0 ● Winter", 16, 0), "16 ● Winter");
  assert.equal(countCover("20 ● Winter", 17, 16), "20 ● Winter");
});
test("same names never share a file name, and typed sizes read back", () => {
  assert.deepEqual(uniqueSlugs(["Rose", "rose!", "Rose 2", "Rose", "\u0642\u0637\u0629"]), ["rose", "rose-2", "rose-2-2", "rose-3", "cross-stitch-pattern"]);
  const size = bundleSize(customSize(7.5, 5));
  assert.deepEqual([size.width, size.height, size.display], [7.5, 5, undefined]);
  assert.equal(bundleSize("8x10").width, 8);
});
test("a custom order starts on a 5x7 frame with 24 colours", () => {
  assert.equal(bundleSize(ORDER_DEFAULTS.size).label, "Fits a 5×7 in frame");
  assert.equal(ORDER_DEFAULTS.colors, 24);
});
