import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import "../mcp/node-env.ts";
import { autoCrops, chooseTemplates, cropFor, cropProblems, deriveCrop, kindOf, outputSize, overlayInCrop, parseRatio, renderTemplateMockup, resolveRatios, validateTemplate, type MockupTemplate } from "../lib/template-mockup.ts";
import { detectTemplate } from "../lib/template-detect.ts";

const hoop: MockupTemplate = {
  id: "hoop", name: "Hoop", backgroundImage: "", backgroundWidth: 2000, backgroundHeight: 2000,
  overlay: { shape: "circle", x: 0.5, y: 0.5, width: 0.5, height: 0.5, rotation: 0 },
  subjectBox: { x: 0.225, y: 0.21, width: 0.55, height: 0.565 },
  crops: { "1:1": { x: 0, y: 0, width: 1, height: 1 }, "9:16": { x: 0.21875, y: 0, width: 0.5625, height: 1 } },
  safeTop: 0.12, safeBottom: 0.12, createdAt: "",
};

test("accepts exact crops and names the side and amount a bad crop cuts", () => {
  validateTemplate(hoop);
  assert.deepEqual(cropProblems(hoop, "4:3", { x: 0, y: 0.125, width: 1, height: 0.75 }), []);
  assert.match(cropProblems(hoop, "4:3", { x: 0, y: 0, width: 1, height: 1 })[0], /not 1\.333/);
  assert.match(cropProblems(hoop, "9:16", { x: 0.4, y: 0, width: 0.5625, height: 1 })[0], /left by 17\.5%/);
  assert.throws(() => validateTemplate({ ...hoop, crops: { "9:16": hoop.crops["9:16"] } }), /must include "1:1"/);
  assert.throws(() => validateTemplate({ ...hoop, overlay: { ...hoop.overlay, height: 0.4 } }), /round in pixels/);
});

test("stored crops are read as-is, missing ones are derived around the subject and flagged", () => {
  assert.deepEqual(cropFor(hoop, "9:16"), { crop: hoop.crops["9:16"], derived: false });
  const { crop, derived } = cropFor(hoop, "4:5");
  assert.ok(derived);
  assert.deepEqual(cropProblems(hoop, "4:5", crop), []);
  // Tight framing: the subject plus a 6% margin, centred on it.
  const square = deriveCrop(hoop, "1:1");
  assert.ok(Math.abs(square.height - 0.565 * 1.12) < 1e-9 && Math.abs(square.y + square.height / 2 - (0.21 + 0.565 / 2)) < 1e-9);
  // 9:16 keeps the subject out of the 12% top/bottom zones when the background allows it.
  const tall = deriveCrop({ ...hoop, backgroundWidth: 1080, backgroundHeight: 1920, subjectBox: { x: 0.1, y: 0.35, width: 0.8, height: 0.3 } }, "9:16");
  assert.ok(0.35 - tall.y >= tall.height * 0.12 - 1e-9);
});

test("any W:H ratio works; auto crops skip ratios that would cut the subject and say why", () => {
  assert.equal(parseRatio("7:5"), 1.4);
  assert.equal(parseRatio("10:1"), null);
  assert.deepEqual(outputSize(hoop, "7:5"), { width: 2000, height: 1429 });
  assert.deepEqual(cropProblems(hoop, "7:5", deriveCrop(hoop, "7:5")), []);
  const tallSubject = { ...hoop, backgroundWidth: 1080, backgroundHeight: 1920, subjectBox: { x: 0, y: 0, width: 1, height: 1 } };
  const { crops, skipped } = autoCrops(tallSubject, ["9:16", "1:1", "4:3"]);
  assert.deepEqual(Object.keys(crops), ["9:16"]);
  assert.match(skipped["4:3"], /cuts the subject.*top by .*bottom by/);
});

test("random templates never repeat within the last 10 picks while another is free", () => {
  const pool = Array.from({ length: 14 }, (_, i) => `t${i}`);
  const all: string[] = [];
  let recent: string[] = [];
  for (let run = 0; run < 6; run++) { const r = chooseTemplates(pool, recent, 7); recent = r.history; all.push(...r.picks); }
  for (let i = 0; i < all.length; i++) assert.ok(!all.slice(Math.max(0, i - 10), i).includes(all[i]), `repeat at ${i}`);
  // Fewer templates than designs: every template is used before any repeats.
  const small = chooseTemplates(["a", "b", "c"], [], 7).picks;
  assert.deepEqual(new Set(small.slice(0, 3)).size, 3);
  assert.deepEqual(small.slice(3, 6), small.slice(0, 3));
});

test("auto setup traces the blank fabric of a hoop and a frame without the vision model", async () => {
  const photo = (draw: (c: ReturnType<ReturnType<typeof createCanvas>["getContext"]>) => void, w = 1600, h = 1200) => { const k = createCanvas(w, h), c = k.getContext("2d"); c.fillStyle = "#cbb89a"; c.fillRect(0, 0, w, h); draw(c); return k.toBuffer("image/jpeg"); };
  const hoopImg = photo(c => { c.fillStyle = "#7a5530"; c.beginPath(); c.arc(800, 600, 420, 0, 7); c.fill(); c.fillStyle = "#f7f2e8"; c.beginPath(); c.arc(800, 600, 385, 0, 7); c.fill(); });
  const h = await detectTemplate(hoopImg, { vision: false });
  assert.equal(h.overlay.shape, "circle");
  assert.ok(Math.abs(h.overlay.x - 0.5) < 0.01 && Math.abs(h.overlay.width * 1600 - 770) < 16, JSON.stringify(h.overlay));
  assert.ok(h.crops["1:1"] && h.crops["4:3"]);
  const frameImg = photo(c => { c.fillStyle = "#2d2016"; c.fillRect(500, 250, 600, 700); c.fillStyle = "#f4efe4"; c.fillRect(560, 310, 480, 580); });
  const f = await detectTemplate(frameImg, { vision: false });
  assert.equal(f.overlay.shape, "rect");
  assert.ok(Math.abs(f.overlay.width * 1600 - 480) < 12 && Math.abs(f.overlay.height * 1200 - 580) < 12, JSON.stringify(f.overlay));
  validateTemplate(f);
});

test("overlay moves into crop space and a circle stays round on the output canvas", () => {
  const crop = hoop.crops["9:16"], o = overlayInCrop(hoop.overlay, crop), size = outputSize(hoop, "9:16");
  assert.deepEqual(size, { width: 1080, height: 1920 });
  assert.ok(Math.abs(o.width * size.width - o.height * size.height) < 1);
  assert.deepEqual(outputSize(hoop, "1:1", 800), { width: 800, height: 800 });
});

test("platforms union with ratios; neither means 1:1", () => {
  assert.deepEqual(resolveRatios([], []).map(r => r.ratio), ["1:1"]);
  assert.deepEqual(resolveRatios(["4:3"], ["etsy", "tiktok", "pinterest"]).map(r => r.ratio), ["4:3", "1:1", "9:16", "2:3"]);
  assert.throws(() => resolveRatios(["7:x"]), /Unknown ratio/);
  assert.deepEqual(resolveRatios([], ["etsy", "instagram", "pinterest"], true).map(r => r.ratio), ["1:1", "4:5", "2:3"]);
});

test("embroidery templates are their own kind and lay a thread shadow beside the design", () => {
  assert.equal(kindOf(hoop), "cross-stitch");
  const background = createCanvas(200, 200), bg = background.getContext("2d");
  bg.fillStyle = "#ffffff"; bg.fillRect(0, 0, 200, 200);
  const art = createCanvas(100, 100), a = art.getContext("2d");
  a.fillStyle = "#c00000"; a.fillRect(30, 30, 40, 40);
  const row = (t: MockupTemplate) => [...(renderTemplateMockup(background as never, art as never, t, { x: 0, y: 0, width: 1, height: 1 }, 200, 200) as unknown as ReturnType<typeof createCanvas>).getContext("2d").getImageData(0, 100, 200, 1).data].filter((_, i) => i % 4 === 1);
  // The first white pixel right of the red square: plain fabric for cross-stitch, shaded for embroidery.
  const plain = row(hoop), edge = plain.findIndex((g, x) => x > 100 && g === 255);
  assert.ok(edge > 100 && edge < 150);
  assert.ok(row({ ...hoop, kind: "embroidery" })[edge] < 245);
});
