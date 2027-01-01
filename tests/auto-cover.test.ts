import assert from "node:assert/strict";
import test from "node:test";
import { closeLayout, coverLayout, evenLayout } from "../lib/auto-cover";

const box = { x: 100, y: 50, w: 1600, h: 1800 }, gap = 56;
const shapes = (n: number, width: number, height: number) => Array.from({ length: n }, () => ({ width, height }));

test("cover designs of any number and shape stay in the box and never overlap", () => {
  const mixed = [...shapes(4, 56, 56), ...shapes(2, 40, 210), ...shapes(1, 300, 99)];
  for (const list of [...Array.from({ length: 30 }, (_, i) => shapes(i + 1, 56, 50)), shapes(5, 40, 210), shapes(4, 300, 99), mixed]) {
    const slots = coverLayout(list, box, gap);
    assert.equal(slots.length, list.length);
    for (const [i, a] of slots.entries()) {
      assert.ok(a.w > 0 && a.h > 0 && a.x >= box.x - 0.01 && a.y >= box.y - 0.01 && a.x + a.w <= box.x + box.w + 0.01 && a.y + a.h <= box.y + box.h + 0.01, `${list.length}: slot ${i} is in the box`);
      for (const b of slots.slice(i + 1)) assert.ok(a.x + a.w <= b.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.x + b.w <= a.x + 0.01 || b.y + b.h <= a.y + 0.01, `${list.length}: slots do not overlap`);
    }
  }
});

test("bookmarks stand side by side and banners stack", () => {
  assert.equal(new Set(coverLayout(shapes(5, 40, 210), box, gap).map(s => s.y)).size, 1);
  assert.equal(new Set(coverLayout(shapes(4, 300, 80), box, gap).map(s => s.x)).size, 1);
});

test("designs get equal places and about the same size, inside the box", () => {
  for (const n of [1, 2, 7, 13, 16, 30]) {
    const list = Array.from({ length: n }, (_, i) => i % 3 ? { width: 40, height: 50 } : { width: 52, height: 36 });
    for (const slots of [evenLayout(list, box).map(s => s.design), closeLayout(list, box)]) {
      const areas = slots.map(s => s.w * s.h);
      assert.equal(slots.length, n);
      for (const [i, a] of slots.entries()) {
        assert.ok(a.x >= box.x && a.y >= box.y && a.x + a.w <= box.x + box.w && a.y + a.h <= box.y + box.h, `${n}: slot ${i} is in the box`);
        for (const b of slots.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${n}: slots do not overlap`);
      }
      assert.ok(Math.max(...areas) < Math.min(...areas) * 1.6, `${n}: sizes are alike`);
    }
  }
});
