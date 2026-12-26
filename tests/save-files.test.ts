import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import saver from "../electron/save-files.js";

test("a download folder keeps its subfolders, never overwrites and never writes outside itself", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "sora-save-")), day = path.join(root, "day"), data = new Uint8Array([1, 2]);
  try {
    const files = [{ name: "a.txt", data }, { name: "a.txt", data }, { name: "listing/deep/b.jpg", data }, { name: "../../out.txt", data }];
    assert.equal(await saver.saveFiles(day, "Set", files), "Set");
    assert.equal(await saver.saveFiles(day, "Set", files), "Set (2)");
    assert.deepEqual(readdirSync(path.join(day, "Set")).sort(), ["a (2).txt", "a.txt", "listing", "out.txt"]);
    assert.deepEqual([...readFileSync(path.join(day, "Set/listing/deep/b.jpg"))], [1, 2]);
    assert.ok(!existsSync(path.join(root, "out.txt")));
  } finally { rmSync(root, { recursive: true, force: true }); }
});
