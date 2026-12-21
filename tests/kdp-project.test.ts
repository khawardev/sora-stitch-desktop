import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadKdpProject, saveKdpProject, parseKdpProject, serializeKdpProject, type KdpProject } from "../lib/kdp-project";
import { EDITOR_SETTINGS, type Pattern } from "../lib/types";
const pattern: Pattern = { version: 1, title: "Edited bird", width: 2, height: 2, cells: [0, -1, 0, 0], palette: [{ code: "310", name: "Black", hex: "#000000", rgb: [0, 0, 0], half: true }], fabricCount: 18, strands: 3, notes: "Keep these edits", testStitched: true, canvas: { left: 0, top: 0, width: 2, height: 2 } };
const src = "data:image/png;base64,aW1hZ2U=";
const project: KdpProject = {
  format: "sorastitch-kdp", version: 1,
  info: { title: "Birds | Cross Stitch", subtitle: "My collection", author: "Test Author", trim: "8x10", paper: "bw-cream" },
  defaults: { width: 35, colors: 8 }, coverMode: "upload", colour: "#fedcba", accent: "#abcdef", badge: "Vol. 3", seed: 27,
  front: { src, dpi: 312 }, back: { src, dpi: 299 }, guides: true,
  designs: [
    { id: "second", src, title: "Edited bird", settings: { width: 2, colors: 1 }, status: "done", pattern, edited: true, editorSettings: { ...EDITOR_SETTINGS, width: 2, colors: 1, dithering: "atkinson", lockedColors: ["310"] }, draft: { pattern: { ...pattern, notes: "Unsaved editor draft" }, source: src, settings: { ...EDITOR_SETTINGS, width: 2, colors: 1 }, past: [pattern], future: [pattern], selection: { x: 0, y: 0, w: 1, h: 2 }, floating: { clip: { w: 1, h: 2, cells: [0, -1] }, left: 1, top: 0 }, clipboard: { clip: { w: 1, h: 2, cells: [0, -1] }, source: { x: 0, y: 0, w: 1, h: 2 } }, unedited: false, originBase: pattern, threadSwaps: [["999", pattern.palette[0]]], background: "grey", sizeInches: { width: "5", height: "7" }, expanded: true, draftWidth: "48", draftColors: null, tool: "paint", activeColor: 0, brush: 3, mode: "symbols", grid: false } },
    { id: "first", src, title: "Still converting", settings: { width: 35, colors: 8 }, status: "working" },
    { id: "failed", src, title: "Retry later", settings: { width: 35, colors: 8 }, status: "error", error: "Conversion interrupted" },
  ],
  editing: "second", view: "cover", spread: 7,
};
test("complete KDP backup round-trips artwork, order, edits, editor history and every book/preview setting", () => {
  assert.deepEqual(parseKdpProject(JSON.parse(serializeKdpProject(project))), project);
});
test("IndexedDB restores the complete book and persists edits, removals and an empty workspace", async () => {
  assert.equal(await loadKdpProject(), null);
  await saveKdpProject(project);
  assert.deepEqual(await loadKdpProject(), project);
  const empty = { ...project, designs: [], editing: null, front: null, back: null };
  await saveKdpProject(empty);
  assert.deepEqual(await loadKdpProject(), empty);
});
test("invalid, incomplete and newer backups are rejected without overwriting the saved book", async () => {
  await saveKdpProject(project);
  for (const bad of [null, {}, { ...project, version: 2 }, { ...project, accent: "bad" }, { ...project, designs: [project.designs[0], project.designs[0]] }, { ...project, editing: "missing" }, { ...project, designs: [{ ...project.designs[0], src: "blob:expired" }] }, { ...project, designs: [{ ...project.designs[0], pattern: { ...pattern, cells: [42] } }] }]) {
    assert.throws(() => parseKdpProject(bad));
  }
  assert.deepEqual(await loadKdpProject(), project);
});
