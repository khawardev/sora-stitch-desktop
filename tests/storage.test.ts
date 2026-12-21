import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
// The data folder is fixed when lib/local-data loads, so point it at a temp folder before importing storage.
Object.assign(process.env, { SORA_DATA_DIR: mkdtempSync(path.join(tmpdir(), "sora-storage-")), SORA_ORIGIN: "http://127.0.0.1:47321" });
const storage = import("../lib/storage");

test("stored file URLs and pathnames round-trip; outside URLs and paths are refused", async () => {
  const { filePath, pathOf, urlOf } = await storage;
  const key = "sorastitch/My Design/preview-ab12.png";
  assert.equal(urlOf(key), "http://127.0.0.1:47321/api/files/sorastitch/My%20Design/preview-ab12.png");
  assert.equal(pathOf(urlOf(key)), key);
  assert.equal(pathOf(key), key);
  assert.throws(() => pathOf("https://evil.example.com/x.png"));
  assert.throws(() => pathOf("sorastitch/../x"));
  assert.throws(() => filePath("..\\x"));
});

test("put, list and delete files on disk", async () => {
  const { del, listAll, put } = await storage;
  const a = await put("app/templates/local/t1/meta.json", "{}");
  const b = await put("temp/out.png", Buffer.from([1, 2, 3]));
  assert.match(a.pathname, /^app\/templates\/local\/t1\/meta-[0-9a-f-]{12}\.json$/);
  assert.deepEqual((await listAll("app/")).map(f => f.pathname), [a.pathname]);
  assert.equal((await listAll()).length, 2);
  await del([a.url, b.pathname]);
  assert.equal((await listAll()).length, 0);
});
