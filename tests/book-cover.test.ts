import { test } from "node:test";
import assert from "node:assert/strict";
import { coverTitle } from "../lib/book-cover";

test("cover title lines from the book title", () => {
  assert.deepEqual(coverTitle("Christmas Cross Stitch 2027: 60 Mini Winter Festive Patterns", ""), { title1: "Christmas", title2: "Cross Stitch 2027", subtitle: "60 Mini Winter Festive Patterns" });
  assert.deepEqual(coverTitle("Christmas Cross | Stitch: x", "Own line"), { title1: "Christmas Cross", title2: "Stitch", subtitle: "Own line" });
  assert.deepEqual(coverTitle("Mini Patterns", ""), { title1: "Mini Patterns", title2: "", subtitle: "" });
});
