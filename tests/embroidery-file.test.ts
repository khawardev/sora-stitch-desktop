import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import "../mcp/node-env.ts";
import { designSize, embroideryCutout, embroideryVideo, parseJef, stitchesAt } from "../lib/embroidery-file.ts";

// A tiny .jef: two threads (Janome index 1 black, 42 cardinal red), two black stitches (dy is y-up in the file), a
// colour change, a jump, one red stitch, then the end code.
function jef() {
  const body = [10, 0, 0, -10, 0x80, 0x01, 0, 0, 0x80, 0x02, 50, 0, 5, 5, 0x80, 0x10].map(v => v & 255);
  const bytes = new Uint8Array(132 + body.length), view = new DataView(bytes.buffer);
  view.setInt32(0, 132, true); view.setInt32(24, 2, true); view.setInt32(116, 1, true); view.setInt32(120, 42, true);
  bytes.set(body, 132);
  return bytes;
}

test("reads a .jef: threads, stitches in 0.1 mm, jumps, colour changes and the size", () => {
  const d = parseJef(jef());
  assert.deepEqual(d.threads.map(t => [t.code, t.name]), [["002", "Black"], ["244", "Cardinal Red"]]);
  assert.deepEqual(d.stitches.map(s => [s.x, s.y, s.color, s.jump]), [[10, 0, 0, false], [10, 10, 0, false], [60, 10, 1, true], [65, 5, 1, false]]);
  assert.equal(d.stitchCount, 3);
  assert.deepEqual(designSize(d), { widthMm: 5.5, heightMm: 1, widthIn: 55 / 254, heightIn: 10 / 254 });
  assert.throws(() => parseJef(new Uint8Array(50)), /not a \.jef/);
});

test("the stitch-out sews in order then holds, and frames draw only what is sewn so far", () => {
  const d = parseJef(jef()), v = embroideryVideo(d);
  assert.equal(stitchesAt(d, 0), 0);
  assert.equal(stitchesAt(d, 9000), d.stitches.length);
  assert.equal(stitchesAt(d, 11000), d.stitches.length);
  assert.equal(v.durationMs, 11500);
  const dark = () => { const px = v.canvas.getContext("2d")!.getImageData(0, 0, v.width, v.height).data; let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] < 120) n++; return n; };
  v.frame(0); const empty = dark();
  v.frame(9000); assert.ok(dark() > empty + 100);
  const cut = embroideryCutout(d, 400) as unknown as ReturnType<typeof createCanvas>;
  assert.equal(cut.getContext("2d").getImageData(0, 0, 1, 1).data[3], 0);
});
