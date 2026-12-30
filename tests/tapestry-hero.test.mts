import { test } from "node:test";
import assert from "node:assert/strict";
import "../mcp/node-env.ts";
import { createCanvas } from "@napi-rs/canvas";
import { subjectBox } from "../lib/tapestry-listing.ts";
import { meshBox } from "../lib/filet-listing.ts";

// A wall photo: panel (x 250-1000, y 230-1180) under a dowel (y 200-230), cord up to a nail, and a busy plant in the
// bottom-right corner. The hero must centre on the panel, not on the cord or the plant.
test("hero subject box: centred on dowel + panel, ignoring the cord and a corner plant", () => {
  const c = createCanvas(1254, 1254), ctx = c.getContext("2d");
  ctx.fillStyle = "#e8e0d6"; ctx.fillRect(0, 0, 1254, 1254);
  ctx.strokeStyle = "#111"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(260, 205); ctx.lineTo(627, 20); ctx.lineTo(990, 205); ctx.stroke();
  ctx.fillStyle = "#8a7a60"; ctx.fillRect(180, 200, 890, 30);
  ctx.fillStyle = "#111"; ctx.fillRect(250, 230, 750, 950);
  ctx.fillStyle = "#d8c8a8"; ctx.fillRect(290, 270, 670, 870);
  for (let i = 0; i < 400; i++) { ctx.fillStyle = i % 2 ? "#2f6b2a" : "#9bc45a"; ctx.fillRect(1030 + (i * 37) % 220, 820 + (i * 53) % 430, 18, 10); }
  const b = subjectBox(c as unknown as CanvasImageSource & { width: number; height: number });
  assert.ok(Math.abs(b.cx - 625) < 15, `cx ${b.cx}`);
  assert.ok(Math.abs(b.cy - 690) < 20, `cy ${b.cy}`);
});

// A filet piece hung beside a window: the white frame and curtain have longer, stronger edges than the lace itself.
test("filet hero: centred on the mesh, not on a window frame or a plain photo's edges", () => {
  const c = createCanvas(1254, 1254), ctx = c.getContext("2d"), photo = c as unknown as CanvasImageSource & { width: number; height: number };
  ctx.fillStyle = "#38506a"; ctx.fillRect(0, 0, 1254, 1254);
  ctx.fillStyle = "#cfe4f2"; ctx.fillRect(0, 0, 180, 900); ctx.fillStyle = "#ffffff"; ctx.fillRect(170, 0, 40, 1254); ctx.fillRect(0, 440, 200, 24);
  ctx.strokeStyle = "#efe6d2"; ctx.lineWidth = 4;
  for (let x = 480; x <= 1000; x += 10) { ctx.beginPath(); ctx.moveTo(x, 90); ctx.lineTo(x, 1090); ctx.stroke(); }
  for (let y = 90; y <= 1090; y += 11) { ctx.beginPath(); ctx.moveTo(480, y); ctx.lineTo(1000, y); ctx.stroke(); }
  ctx.fillStyle = "#efe6d2"; ctx.fillRect(660, 400, 160, 300);
  const b = meshBox(photo);
  assert.ok(Math.abs(b.cx - 740) < 25, `cx ${b.cx}`); assert.ok(Math.abs(b.cy - 590) < 25, `cy ${b.cy}`);
  ctx.fillStyle = "#e8e0d6"; ctx.fillRect(0, 0, 1254, 1254);
  assert.deepEqual(meshBox(photo), subjectBox(photo)); // no mesh: as before
});
