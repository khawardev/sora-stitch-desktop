import "../mcp/node-env.ts";
import test from "node:test";
import assert from "node:assert/strict";
const { crochetVideo, filetPiece, tapestryPiece } = await import("../lib/crochet-video.ts");
const { blankTapestry } = await import("../lib/tapestry.ts");
const { blankFilet } = await import("../lib/filet.ts");

const base = blankTapestry(20, 20, "Test");
const tapestry = { ...base, palette: [{ ...base.palette[0], name: "Blue", hex: "#2040c0" }, { ...base.palette[0], name: "Red", hex: "#c02020" }], cells: Array.from({ length: 400 }, (_, i) => i < 200 ? 1 : 0) };
test("yarns are listed in the order they are first crocheted, from the bottom row up", () => {
  assert.deepEqual(tapestryPiece(tapestry).yarns, [{ rgb: [32, 64, 192], from: 0 }, { rgb: [192, 32, 32], from: 200 }]);
});
test("the piece grows from the bottom and is whole at the end, in both looks", () => {
  for (const shop of ["SoraStitch", "Fable & Row"]) for (const piece of [tapestryPiece(tapestry), filetPiece({ ...blankFilet(20, 20, "Test"), cells: Array(400).fill(1) })]) {
    const v = crochetVideo(piece, shop), ctx = v.canvas.getContext("2d")!, tone = (y: number) => { const d = ctx.getImageData(520, y, 40, 20).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] + d[i + 1] + d[i + 2]; return n / d.length * 4; };
    const mid = shop === "SoraStitch" ? 500 : 323, high = mid - 200, low = mid + 180;
    assert.equal(v.durationMs, 9000);
    v.frame(4200);
    assert.ok(tone(low) < 500, `${shop}: bottom rows are made first`); assert.ok(tone(high) > 700, `${shop}: top rows are still empty`);
    v.frame(8999);
    assert.ok(tone(high) < 500 && tone(low) < 500, `${shop}: finished`);
  }
});
