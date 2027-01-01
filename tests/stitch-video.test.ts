import test from "node:test";
import assert from "node:assert/strict";
import { sewnAt, videoPicks, videoThreads } from "../lib/stitch-video";
import type { Pattern } from "../lib/types";

test("threads are stitched darkest first, each from the top down, without unused ones", () => {
  const thread = (code: string, v: number) => ({ code, name: code, hex: "", rgb: [v, v, v] });
  const p = { width: 2, height: 3, cells: [0, 1, -1, 1, 0, 1], palette: [thread("White", 250), thread("310", 0), thread("415", 120)] } as unknown as Pattern;
  assert.deepEqual(videoThreads(p).map(t => [t.code, t.cells]), [["DMC 310", [1, 3, 5]], ["DMC White", [0, 4]]]);
});
test("every stitch is in by the end, one thread after the other", () => {
  const counts = [300, 1, 40];
  assert.deepEqual(sewnAt(counts, 8600, -400), { sewn: [0, 0, 0], current: 0 });
  assert.deepEqual(sewnAt(counts, 8600, 8600), { sewn: counts, current: 2 });
  for (let ms = 0; ms <= 8600; ms += 50) { const { sewn, current } = sewnAt(counts, 8600, ms); sewn.forEach((n, i) => assert.ok(i < current ? n === counts[i] : i === current || n === 0)); }
});
test("a bundle stitches up to three designs, first to last", () => {
  assert.deepEqual([1, 2, 4, 16, 25].map(videoPicks), [[0], [0, 1], [0, 2, 3], [0, 8, 15], [0, 12, 24]]);
});
