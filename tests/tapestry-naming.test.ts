import { test } from "node:test";
import assert from "node:assert/strict";
import { blankTapestry, parseTapestry, type TapestryPattern } from "../lib/tapestry";
import { nameTapestry, needsTapestryName } from "../lib/tapestry-naming";
import { tapestryFiles } from "../lib/tapestry-files";
import { tapestrySeoFacts } from "../lib/tapestry-seo";

test("export naming: arbitrary upload and older draft names are resolved once and survive reload", async () => {
  for (const titleSource of [undefined, "upload"] as const) {
    const uploaded: TapestryPattern = { ...blankTapestry(10, 10, "random export final v2"), titleSource };
    assert.equal(needsTapestryName(uploaded), true);
    const named = await nameTapestry(uploaded, async p => { assert.equal(p, uploaded); return "  Heraldic   Stag  "; });
    assert.equal(uploaded.title, "random export final v2", "does not mutate the export snapshot");
    const restored = parseTapestry(JSON.parse(JSON.stringify(named)));
    assert.equal(restored.title, "Heraldic Stag");
    assert.equal(restored.titleSource, "generated");
    assert.equal(needsTapestryName(restored), false);
    const again = await nameTapestry(restored, async () => { throw new Error("must not regenerate on every export"); });
    assert.equal(again.title, restored.title);
  }
});

test("export naming: manual titles are kept; empty titles and failed generation cannot leak into a package", async () => {
  const p: TapestryPattern = { ...blankTapestry(10, 10, "My Stag 2026"), titleSource: "manual" };
  const restored = parseTapestry(JSON.parse(JSON.stringify(p)));
  assert.equal(needsTapestryName(restored), false);
  assert.equal((await nameTapestry(restored, async () => { throw new Error("AI not needed"); })).title, p.title);
  assert.equal(needsTapestryName({ ...p, title: "  " }), true);
  await assert.rejects(nameTapestry({ ...p, titleSource: "upload" }, async () => "IMG 2041"), /descriptive design name/);
  await assert.rejects(nameTapestry({ ...p, titleSource: "upload" }, async () => { throw new Error("offline"); }), /offline/);
});

test("export naming: PDFs, chart filename and heading, and SEO facts all use the resolved name", async () => {
  const p = await nameTapestry({ ...blankTapestry(10, 10, "anything final"), titleSource: "upload" }, async () => "Heraldic Stag");
  const files = await tapestryFiles(p, spec => {
    assert.equal(spec.title, "Heraldic Stag");
    return new Uint8Array([1]);
  });
  assert.equal(files.length, 5);
  assert.ok(files.every(f => f.name.startsWith("heraldic-stag-")));
  for (const file of files.filter(f => f.name.endsWith(".pdf"))) {
    const pdf = new TextDecoder().decode(file.data);
    assert.ok(pdf.includes("Heraldic Stag"), file.name);
    assert.ok(!pdf.includes("anything final"), file.name);
  }
  assert.equal(tapestrySeoFacts(p).name, "Heraldic Stag");
});
