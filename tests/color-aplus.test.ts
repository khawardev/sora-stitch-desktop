import assert from "node:assert/strict";
import test from "node:test";
import { pickEven } from "../lib/color-aplus";

test("A+ gallery picks spread over the whole book without repeats", () => {
  const book = Array.from({ length: 101 }, (_, i) => i), ten = pickEven(book, 10);
  assert.equal(new Set(ten).size, 10);
  assert.ok(ten[9] > 85);
  assert.deepEqual(pickEven([1, 2, 3], 10), [1, 2, 3]);
});
