import { test } from "node:test";
import assert from "node:assert/strict";
import { blankTapestry, PRESET_PALETTE } from "../lib/tapestry";
import { TAPESTRY_NOTES, bundleGateFacts, enforceTapestrySeo, tapestryBundleDetails, tapestryDetails, tapestrySeoFacts, tapestrySeoProblems, needsName } from "../lib/tapestry-seo";

test("tapestry SEO: shop layout, pipe title, code-owned facts and tag guards", () => {
  const b = blankTapestry(40, 50, "Christmas Swallow");
  const p = { ...b, palette: PRESET_PALETTE.map(y => ({ ...y })), cells: b.cells.map((_, i) => (i % 2 ? 0 : 1)) }; // checkerboard = not beginner
  const f = tapestrySeoFacts(p);
  assert.notEqual(f.level, "Beginner");
  const seo = enforceTapestrySeo({
    title: "Christmas Swallow Tapestry Crochet Pattern | Victorian Wall Hanging | whimsical decor | winter",
    description: "Inspired by quiet winter nights and timeless vintage charm, this pattern brings a classic feel. Whether displayed as wall decor or given as a seasonal gift, it's a wonderful project.\n\nPattern details:\n- Chart size: 999 stitches\n\nPlease note:\n- Colour may vary.",
    tags: ["swallow crochet", "cotton yarn", "wall hanging", "easy crochet", "crochet chart", "bird lover gift", "reading nook", "dorm room", "holly berries", "housewarming gift", "barn swallow", "entryway art", "colorwork project", "winter project", "heirloom project"],
    keywordsUsed: [], newKeywords: [],
  }, f, undefined, "Fable and Row");
  assert.equal(seo.title, "Christmas Swallow Crochet Tapestry Pattern PDF | Victorian Wall Hanging | whimsical decor | Instant Download | winter");
  assert.deepEqual(seo.tags.slice(0, 2), ["tapestry crochet", "crochet tapestry"]);
  for (const t of ["cotton yarn", "wall hanging", "easy crochet"]) assert.ok(!seo.tags.includes(t), t);
  assert.equal(seo.tags.length, 13);
  const d = seo.description;
  assert.ok(d.startsWith("Christmas Swallow Crochet Tapestry Pattern PDF\nInspired by quiet winter nights"));
  assert.ok(d.includes(`✦ PATTERN DETAILS ✦\n\nSize: 40 × 50 stitches\nFinished size: approximately`));
  assert.ok(d.includes(tapestryDetails(f)) && !d.includes("999 stitches") && !d.includes("Colour"));
  assert.ok(d.includes("✦ PATTERN INCLUDES ✦") && d.includes("4) Written row-by-row instructions") && d.includes(TAPESTRY_NOTES));
  assert.ok(d.endsWith("Thank you for visiting Fable and Row. May your hook be steady, your stitches true, and your finished tapestry be one you'll proudly display!"));
  assert.deepEqual(tapestrySeoProblems(seo, f, undefined, "Fable and Row"), []);
  assert.deepEqual(enforceTapestrySeo(seo, f, undefined, "Fable and Row"), seo, "idempotent on re-run");
  assert.ok(tapestrySeoProblems({ ...seo, title: "Moth Pattern" }, f, undefined, "Fable and Row").length >= 2);
});

test("needsName: uploaded file names get a design name, typed titles are kept", () => {
  for (const t of ["fe2b21cb 5b26 4e40 a0a2 7a47b7737c5e", "IMG 2041", "Screenshot 2026 12 11 at 10 02", "ChatGPT Image Dec 3", "Crochet tapestry pattern", "", "20261211 1"]) assert.ok(needsName(t), t);
  for (const t of ["Black Dragon", "Luna Moth Wall Hanging", "Coffee Cafe 2"]) assert.ok(!needsName(t), t);
});

test("border presets: every style, any size, chart grows and the design is untouched", async () => {
  const { applyTapestryOps, FRAME_STYLES, backgroundColour } = await import("../lib/tapestry");
  for (const [W, H] of [[60, 194], [80, 115], [120, 40], [8, 8]]) {
    const b = blankTapestry(W, H, "T"), base = { ...b, palette: PRESET_PALETTE.map(y => ({ ...y })), cells: b.cells.map((_, i) => { const x = i % W, y = Math.floor(i / W); return Math.abs(x - W / 2) < W / 6 && Math.abs(y - H / 2) < H / 6 ? 0 : 1; }) };
    for (const { id } of FRAME_STYLES) {
      const p = applyTapestryOps(base, [{ op: "frame", style: id, colour: 0, width: 3 }]), g = (p.width - W) / 2;
      assert.equal(p.width - W, p.height - H, `${id} ${W}x${H} grows evenly`);
      assert.ok(g >= 3);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (base.cells[y * W + x] === 0) assert.equal(p.cells[(y + g) * p.width + x + g], 0, "design stitch kept");
      if (!["sawtooth-out", "scallop", "linked"].includes(id)) for (let x = 0; x < p.width; x++) assert.equal(p.cells[x], 0, `${id}: outer band is the border colour`); // these have open squares on the outside
      if (W >= 40) assert.equal(backgroundColour(p), 1, `${id} ${W}x${H}: background stays the commonest colour`);
    }
  }
  assert.throws(() => applyTapestryOps(blankTapestry(398, 10), [{ op: "frame", style: "solid", colour: 0, width: 3 }]), /at most/);
});

test("border presets: an edge-to-edge design gets a contrasting inner strip and is never painted over", async () => {
  const { applyTapestryOps, FRAME_STYLES } = await import("../lib/tapestry");
  const W = 30, H = 44, b = blankTapestry(W, H, "Full");
  const palette = [{ name: "Navy", hex: "#2a2f45", yarn: "" }, { name: "Tan", hex: "#d9b99b", yarn: "" }, { name: "Pink", hex: "#d27a7e", yarn: "" }, { name: "Plum", hex: "#7a4566", yarn: "" }];
  const base = { ...b, palette, cells: b.cells.map((_, i) => ((i % W) + Math.floor(i / W)) % 9 < 4 ? 2 : 3) };
  for (const { id } of FRAME_STYLES) {
    const p = applyTapestryOps(base, [{ op: "frame", style: id, colour: 0, width: 3 }]), g = p.frame!.grow;
    assert.equal(p.cells[(g - 1) * p.width + g + 5], 1, `${id}: strip next to the design is the colour that contrasts with navy (tan)`);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) assert.equal(p.cells[(y + g) * p.width + x + g], base.cells[y * W + x], `${id}: design untouched`);
    const back = applyTapestryOps(p, [{ op: "unframe" }]); // unused colours get dropped, so compare by colour
    assert.deepEqual(back.cells.map(c => back.palette[c].hex), base.cells.map(c => palette[c].hex), `${id}: remove restores it`);
  }
});

test("border presets: remove and swap work any time, including after a save/reload", async () => {
  const { applyTapestryOps, FRAME_STYLES, parseTapestry } = await import("../lib/tapestry");
  const W = 70, H = 100, b = blankTapestry(W, H, "Knight");
  const base = { ...b, palette: PRESET_PALETTE.map(y => ({ ...y })), cells: b.cells.map((_, i) => { const x = i % W, y = Math.floor(i / W); return Math.abs(x - 35) < 12 && Math.abs(y - 50) < 30 ? 0 : 1; }) };
  for (const { id } of FRAME_STYLES) {
    const framed = applyTapestryOps(base, [{ op: "frame", style: id, colour: 0, width: 2 }]);
    assert.equal(framed.frame?.style, id);
    const reloaded = parseTapestry(JSON.parse(JSON.stringify(framed)));
    assert.deepEqual(reloaded.frame, framed.frame, `${id}: border info survives save/reload`);
    const removed = applyTapestryOps(reloaded, [{ op: "unframe" }]);
    assert.deepEqual([removed.width, removed.height, removed.cells], [W, H, base.cells], `${id}: remove restores the chart exactly`);
    assert.equal(removed.frame, undefined);
  }
  // A saved chart with a style that no longer exists keeps its look, and the border still comes off.
  const old = applyTapestryOps(base, [{ op: "frame", style: "stepped", colour: 0, width: 2 }]);
  const opened = parseTapestry({ ...old, frame: { ...old.frame, style: "corners" } });
  assert.deepEqual(opened.cells, old.cells); assert.deepEqual(applyTapestryOps(opened, [{ op: "unframe" }]).cells, base.cells);
  // Swap: a second preset replaces the first (same size as one border, not two).
  const once = applyTapestryOps(base, [{ op: "frame", style: "stepped", colour: 0, width: 2 }]);
  const swapped = applyTapestryOps(once, [{ op: "frame", style: "corner-dots", colour: 0, width: 2 }]);
  assert.equal(swapped.width, once.width);
  assert.equal(swapped.frame?.style, "corner-dots");
  // A hand edit made after the border is kept when it is removed.
  const g = once.frame!.grow, edited = applyTapestryOps(once, [{ op: "set", colour: 0, points: [[g + 35, g + 10]] }]);
  const back = applyTapestryOps(edited, [{ op: "unframe" }]);
  assert.equal(back.cells[(H - 10) * W + 34], 0);
  assert.throws(() => applyTapestryOps(base, [{ op: "unframe" }]), /no border/);
});

test("tapestry bundle SEO: one details block lists every design; easy tags gated by the hardest one", () => {
  const a = blankTapestry(40, 50, "Luna Moth"), k = blankTapestry(60, 194, "Knight Banner");
  const moth = { ...a, palette: PRESET_PALETTE.map(y => ({ ...y })), cells: a.cells.map((_, i) => (i % 2 ? 0 : 1)) };
  const knight = { ...k, palette: PRESET_PALETTE.map(y => ({ ...y })), cells: k.cells.map(() => 1) };
  const fs = [tapestrySeoFacts(moth), tapestrySeoFacts(knight)], block = tapestryBundleDetails(fs), gate = bundleGateFacts(fs);
  assert.match(block, /Designs in this bundle: 2/);
  assert.match(block, /1\) Luna Moth: 40 × 50 stitches/);
  assert.match(block, /2\) Knight Banner: 60 × 194 stitches/);
  assert.notEqual(gate.level, "Beginner");
  const seo = enforceTapestrySeo({
    title: "Gothic Set of 2 Crochet Tapestry Pattern PDF | Medieval Wall Hanging | dark academia | Instant Download | halloween",
    description: "Inspired by moonlit castles and old legends, this set brings a moody feel. You get the full pattern for both designs at a better price.",
    tags: ["crochet bundle", "easy crochet", "moth crochet", "knight banner", "medieval decor", "gothic decor", "witchy gift", "dorm room", "reading nook", "halloween gift", "night sky", "insect lover", "castle decor"],
    keywordsUsed: [], newKeywords: [],
  }, gate, block, "SoraStitch");
  assert.ok(seo.description.includes(block) && seo.description.includes("Your digital download contains, for every design:"));
  assert.ok(!seo.tags.includes("easy crochet"));
  assert.deepEqual(tapestrySeoProblems(seo, gate, block, "SoraStitch").filter(x => !/tags add only/.test(x)), []);
});

test("tapestry titles: subject + Crochet Tapestry Pattern PDF first, Instant Download 4th, within 140 characters", async () => {
  const { tapestryTitle } = await import("../lib/tapestry-seo");
  assert.equal(tapestryTitle("Luna Moth Crochet Pattern PDF | Gothic Wall Hanging | witchy decor | Instant Download | halloween"), "Luna Moth Crochet Tapestry Pattern PDF | Gothic Wall Hanging | witchy decor | Instant Download | halloween");
  assert.equal(tapestryTitle("Koi Fish | Japanese Wall Hanging | zen decor | summer"), "Koi Fish Crochet Tapestry Pattern PDF | Japanese Wall Hanging | zen decor | Instant Download | summer");
  const t = tapestryTitle(`${"A".repeat(60)} | ${"B".repeat(30)} Wall Hanging | ${"c".repeat(30)} | winter`);
  assert.ok(t.length <= 140 && t.includes("Instant Download") && !t.includes("ccc"), t);
});
