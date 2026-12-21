import test from "node:test";
import assert from "node:assert/strict";
import { zipChunks, zipFiles } from "../lib/zip.ts";

test("zipChunks streams the same archive as zipFiles", async () => {
  const files = [{ name: "a/b/one.pdf", data: new Uint8Array([1, 2, 3]) }, { name: "two.txt", data: new TextEncoder().encode("hi") }];
  const chunks: Uint8Array[] = [];
  for await (const c of zipChunks(files.map(f => ({ name: f.name, read: async () => f.data })))) chunks.push(c);
  assert.deepEqual(Buffer.concat(chunks), Buffer.from(await zipFiles(files).arrayBuffer()));
});
