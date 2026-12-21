import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_CONTRAST, rankFabrics } from "../lib/fabric-color";

test("pale skin + white design never gets cream; a contrasting pastel leads", () => {
  // Blue Hair Boy: navy/blue hair, light blue shirt, white, pale skin, pink, dark outline.
  const boy = ([[57, 60, 98, .2], [87, 108, 161, .2], [158, 183, 213, .12], [245, 245, 245, .1], [225, 211, 203, .18], [218, 147, 147, .06], [30, 30, 45, .12]] as const).map(([r, g, b, share]) => ({ rgb: [r, g, b] as [number, number, number], share }));
  const { broad, ranked } = rankFabrics(boy);
  assert.equal(broad, false);
  assert.ok(!["cream", "forest green", "navy"].includes(ranked[0].name), ranked[0].name);
  assert.ok(ranked.find(f => f.name === "cream")!.minDelta < MIN_CONTRAST, "cream blends with the pale skin threads");
});

test("broad palette gets a neutral (cream or oatmeal)", () => {
  const rainbow = ([[200, 30, 30], [240, 200, 40], [40, 160, 60], [40, 80, 200], [150, 60, 170], [30, 30, 30]] as const).map(([r, g, b]) => ({ rgb: [r, g, b] as [number, number, number], share: 0.16 }));
  const { broad, ranked } = rankFabrics(rainbow);
  assert.equal(broad, true);
  assert.ok(["cream", "oatmeal"].includes(ranked[0].name), ranked[0].name);
});

test("complementary pastel: blue design avoids blue, red/white design gets a pastel that is not pink", () => {
  const { ranked } = rankFabrics([{ rgb: [66, 95, 161], share: 0.3 }, { rgb: [35, 51, 113], share: 0.2 }, { rgb: [242, 238, 235], share: 0.3 }, { rgb: [37, 37, 54], share: 0.2 }]);
  assert.ok(!["baby blue", "forest green", "navy"].includes(ranked[0].name), ranked[0].name);
  const santa = rankFabrics([{ rgb: [238, 238, 237], share: 0.3 }, { rgb: [175, 35, 42], share: 0.2 }, { rgb: [192, 187, 184], share: 0.1 }, { rgb: [61, 36, 33], share: 0.1 }]).ranked;
  assert.ok(!["blush pink", "peach pink", "forest green", "navy"].includes(santa[0].name), santa[0].name);
});
