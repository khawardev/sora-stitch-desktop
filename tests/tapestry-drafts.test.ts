import { test } from "node:test";
import assert from "node:assert/strict";
import { blankTapestry } from "../lib/tapestry";
import { MAX_DRAFTS, bundleIds, listDrafts, loadDraft, migrateLegacy, saveDraft, setBundleIds } from "../lib/tapestry-drafts";

// In-memory Storage with an optional size limit (in characters) to act like a full browser store.
function memory(limit = Infinity): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.get(k) ?? null, removeItem: k => void m.delete(k), clear: () => m.clear(),
    setItem(k, v) { const size = [...m].reduce((a, [key, val]) => a + (key === k ? 0 : val.length), 0) + v.length; if (size > limit) throw new Error("QuotaExceededError"); m.set(k, v); },
  };
}

test("drafts: two tabs on two patterns never overwrite each other", () => {
  const store = memory();
  saveDraft("tab-a", blankTapestry(40, 50, "Dragon"), store);
  saveDraft("tab-b", blankTapestry(90, 127, "Coffee Bowl"), store);
  saveDraft("tab-a", { ...blankTapestry(40, 50, "Dragon"), notes: "edited" }, store);
  assert.equal(loadDraft("tab-a", store)?.notes, "edited");
  assert.equal(loadDraft("tab-b", store)?.title, "Coffee Bowl");
  assert.deepEqual(listDrafts(store).map(d => d.title).sort(), ["Coffee Bowl", "Dragon"]);
});

test("drafts: old single autosave migrates; cap and full storage drop the oldest, never the current one", () => {
  const store = memory();
  store.setItem("sorastitch-tapestry", JSON.stringify(blankTapestry(20, 20, "Old One")));
  migrateLegacy(store);
  assert.equal(store.getItem("sorastitch-tapestry"), null);
  assert.equal(listDrafts(store)[0].title, "Old One");
  for (let i = 0; i < MAX_DRAFTS + 5; i++) saveDraft(`d${i}`, blankTapestry(10, 10, `P${i}`), store);
  assert.equal(listDrafts(store).length, MAX_DRAFTS);
  const small = memory(9000), big = blankTapestry(60, 60, "Big");
  for (let i = 0; i < 5; i++) saveDraft(`s${i}`, blankTapestry(30, 30, `S${i}`), small);
  saveDraft("current", big, small);
  assert.equal(loadDraft("current", small)?.title, "Big");
});

test("drafts: patterns in the bundle are never dropped by the cap", () => {
  const store = memory();
  saveDraft("keep-1", blankTapestry(10, 10, "Moth"), store); saveDraft("keep-2", blankTapestry(10, 10, "Knight"), store);
  setBundleIds(["keep-1", "keep-2"], store);
  for (let i = 0; i < MAX_DRAFTS + 5; i++) saveDraft(`d${i}`, blankTapestry(10, 10, `D${i}`), store);
  assert.deepEqual(bundleIds(store), ["keep-1", "keep-2"]);
  assert.equal(loadDraft("keep-1", store)?.title, "Moth"); assert.equal(loadDraft("keep-2", store)?.title, "Knight");
  assert.ok(listDrafts(store).length <= MAX_DRAFTS);
});

test("drafts: a tab can tell when another open tab already has a draft (duplicated tab)", async () => {
  const { answerDraftQueries, draftInUse } = await import("../lib/tapestry-drafts");
  let open = "draft-a";
  const stop = answerDraftQueries(() => open);
  try {
    assert.equal(await draftInUse("draft-a"), true);
    assert.equal(await draftInUse("draft-b", 100), false);
    open = "draft-b";
    assert.equal(await draftInUse("draft-a", 100), false, "after the other tab moved on");
  } finally { stop(); }
});
