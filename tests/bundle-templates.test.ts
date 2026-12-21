import { test } from "node:test";
import assert from "node:assert/strict";
import { bundleImagePrompt, coverPerRow, planBundleImages } from "../lib/bundle-templates";

test("bundle photo set: cover with 2-4 frames per row, all designs, then groups with unseen designs first", () => {
  for (const n of [2, 5, 6, 10, 15, 20, 30]) {
    const plans = planBundleImages(n, 6, 42), k = coverPerRow(n);
    assert.equal(plans.length, 6);
    assert.deepEqual(plans.map(p => p.kind), ["cover", "gallery", "group", "group", "group", "group"]);
    assert.equal(plans[0].designs.length, Math.min(2 * k, n), `${n}: cover holds ${k} up and ${k} down`);
    assert.ok(k <= 4);
    assert.equal(plans[1].designs.length, n, "image 2 shows every design");
    for (const p of plans) {
      assert.equal(new Set(p.designs).size, p.designs.length, "no design twice in one photo");
      assert.equal(p.slots.length, p.designs.length);
      for (const s of p.slots) assert.ok(s.x >= 0 && s.y >= 0 && s.x + s.w <= 1 && s.y + s.h <= 1, "frames stay inside the photo");
      // Frames never overlap each other or the cover band.
      p.slots.forEach((a, i) => p.slots.slice(i + 1).forEach(b => assert.ok(a.x + a.w <= b.x + 1e-9 || b.x + b.w <= a.x + 1e-9 || a.y + a.h <= b.y + 1e-9 || b.y + b.h <= a.y + 1e-9)));
      if (p.band) for (const s of p.slots) assert.ok(s.y + s.h <= p.band.y + 1e-9 || s.y >= p.band.y + p.band.h - 1e-9);
      assert.ok(new Set(p.slots.map(s => s.w.toFixed(6))).size === 1, "identical frames in one photo");
    }
    // Groups show designs that missed the cover before repeating any.
    const groups = plans.slice(2).flatMap(p => p.designs), unseen = n - plans[0].designs.length;
    if (unseen) assert.ok(groups.slice(0, unseen).every(d => !plans[0].designs.includes(d)) || groups.length < unseen);
  }
  assert.deepEqual(planBundleImages(20, 6, 1).slice(2).map(p => [p.cols, p.rows]), [[4, 4], [3, 3], [2, 2], [3, 2]]);
  assert.deepEqual(planBundleImages(20, 6, 7), planBundleImages(20, 6, 7), "stable for the same bundle");
  assert.equal(planBundleImages(10, 3).length, 3);
});

test("cover prompt carries the count and name exactly; other photos carry no text", () => {
  const [cover, gallery, group] = planBundleImages(20, 6, 3);
  const p = bundleImagePrompt(cover, "Cozy Autumn Cross Stitch Patterns", 20);
  assert.match(p, /exactly "20 in 1"/);
  assert.match(p, /exactly "COZY AUTUMN CROSS STITCH PATTERNS"/);
  assert.match(p, /row of 4 identical portrait rectangle frames at the top/);
  assert.match(p, /sage green band/);
  assert.match(p, /Manrope Bold/);
  assert.match(p, /letter height about 30% of the band's height/);
  assert.match(p, /clear, clearly visible and look natural and real/);
  assert.match(bundleImagePrompt(gallery, "X", 20), /every one of the 20 designs/);
  assert.match(bundleImagePrompt(group, "X", 20), /16 identical square frames/);
  assert.match(bundleImagePrompt(group, "X", 20), /No text anywhere/);
});

test("the single-design listing photo prompt also demands clear, natural, real stitches", async () => {
  const { wallFramePrompt } = await import("../lib/ai-mockup-prompt");
  assert.match(wallFramePrompt({ title: "Fox", width: 140, height: 101, threads: [] } as never, false), /clear, clearly visible and look natural and real/);
});
