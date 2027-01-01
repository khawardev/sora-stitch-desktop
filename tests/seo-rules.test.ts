import { test } from "node:test";
import assert from "node:assert/strict";
import { fitLine, AI_DISCLOSURE, COPYRIGHT_LINE, DIGITAL_LINE, DEFAULT_SEO_KEYWORDS, enforceSeo, keywordPool, newTagWords, pdfTitle, seoSubject, sizeLabel, REFUND_LINE, frameFitLine, HELP_LINE, parseSeoFacts, seoFactsFor, seoProblems, type SeoFacts, type SeoResult } from "../lib/seo";
import type { Pattern } from "../lib/types";

// Two listings in the new title/5W tag style that still carry the old generator's mistakes (hoop art, hoop math,
// lowercase holidays, easy cross stitch on 32 colors, missing ornament) for the code to fix.
const bigfoot: SeoResult = {
  title: "Funny Bigfoot Cross Stitch Pattern, Sasquatch Carrying Christmas Tree Embroidery Chart, Snowy Woodland Needlepoint Chart, Cryptid Lover Gift",
  description: `Christmas Bigfoot Cross Stitch Pattern features a cheerful sasquatch carrying a Christmas tree through the snow.

This funny cross stitch design has a cozy winter forest mood. It fits a 12-inch hoop or an 8x10 frame on 14 ct Aida. It is a christmas cross stitch for Bigfoot fans.

What you receive:
- This is a digital cross stitch pattern only. Nothing physical is shipped.
- You will receive two PDFs: one color PDF and one black and white PDF.
- A digital embroidery pattern for personal use.

Pattern details:
- Design name: Christmas Bigfoot Tree
- Design size: 100 stitches wide x 125 stitches high
- On 14 ct fabric, the design fits a 12-inch hoop or an 8x10 frame.

Ideal for:
- Funny Christmas hoop art
- Cryptid lover gift

Please note:
- This is not a kit.
- Digital downloads are not returnable.`,
  tags: ["cross stitch pattern", "bigfoot cross stitch", "counted cross stitch", "funny cross stitch", "hoop art", "outdoorsy dad", "hand embroidery", "slow stitching", "cabin decor", "christmas eve", "stocking stuffer", "camping trip", "easy cross stitch"],
  keywordsUsed: [], newKeywords: [],
};
const bigfootFacts: SeoFacts = { name: "Christmas Bigfoot Tree", width: 100, height: 125, stitches: 8002, colors: 11, fullOnly: true, patternKeeper: true };

const santa: SeoResult = {
  title: "Santa Cross Stitch Pattern, Santa Holding Sleepy Kitten Embroidery Chart, Vintage Christmas Cat Needlepoint, Cozy Cat Lover Gift",
  description: `Santa Cross Stitch Pattern is a cozy vintage Christmas design with santa cradling a sleepy kitten.

Pattern details:
- Design name: Santa Cradling a Sleepy Kitten.
- Number of DMC colors: 32.

Ideal for:
- Christmas cat cross stitch projects.

Please note:
- This is not a kit.`,
  tags: ["cross stitch pattern", "santa cross stitch", "counted cross stitch", "christmas ornament", "cat mom", "grandma gift", "christmas tree", "stocking stuffer", "family keepsake", "advent stitching", "hand embroidery", "winter evening", "easy cross stitch"],
  keywordsUsed: [], newKeywords: [],
};
const santaFacts: SeoFacts = { name: "Santa Cradling a Sleepy Kitten", width: 84, height: 84, stitches: 5494, colors: 32, fullOnly: true, patternKeeper: true };

test("the old listings fail the check", () => {
  const b = seoProblems(bigfoot, bigfootFacts).join("\n"), s = seoProblems(santa, santaFacts).join("\n");
  assert.match(b, /banned tag "hoop art"/); assert.match(b, /Fits an 8x10 frame on 14 ct Aida/); assert.match(b, /lowercase "christmas"/); assert.match(b, /hoop diagonal/);
  assert.match(s, /easy cross stitch/); assert.match(s, /28\/32-count over 2/); assert.match(s, /lowercase "santa"/);
});

test("Christmas Bigfoot (100x125): 8x10 frame line, no hoop art, passes after enforcement", () => {
  const out = enforceSeo(bigfoot, bigfootFacts);
  assert.deepEqual(seoProblems(out, bigfootFacts), []);
  assert.ok(out.description.includes("- Fits an 8x10 frame on 14 ct Aida."));
  assert.ok(!out.tags.includes("hoop art") && /Ideal for:/.test(out.description) && !/12-inch hoop/.test(out.description));
  assert.ok(out.tags.includes("easy cross stitch"), "11 colors, full stitches: easy stays");
  assert.ok(out.tags.includes("cryptid cross stitch") || out.tags.includes("funny cross stitch"));
  assert.ok(!/ornament/i.test(out.title), "125 stitches high is not ornament size");
  for (const line of ["- DMC colors: 11", "- 14-count Aida: 7.1\" x 8.9\" (18.1 x 22.7 cm)", "- 28-count over 2 threads is the same size as 14-count", "- 14-count: 14\" x 15\" (34 x 38 cm)", "- Works in Pattern Keeper", "- Blank squares stay unstitched"]) assert.ok(out.description.includes(line), line);
  assert.ok(!out.description.includes("A digital embroidery pattern for personal use"));
  assert.ok(out.description.endsWith(`${COPYRIGHT_LINE}\n\n${REFUND_LINE}\n\n${HELP_LINE}\n\n${AI_DISCLOSURE}`));
  assert.equal(out.description.split("\n\n")[2], DIGITAL_LINE, "digital notice right after the intro");
  assert.ok(!/What you receive:|This is not a kit/.test(out.description), "AI-written fact sections are replaced by the shop's");
  assert.ok(out.description.includes("forest mood. It is a Christmas"), "removing hoop math keeps the space between sentences");
  const again = enforceSeo(out, bigfootFacts).description;
  for (const line of [AI_DISCLOSURE, DIGITAL_LINE, COPYRIGHT_LINE, REFUND_LINE, HELP_LINE]) assert.equal(again.split(line).length, 2, `not duplicated: ${line}`);
  assert.equal(again, out.description, "running it twice changes nothing");
  assert.ok(out.tags.length <= 13 && out.tags.every(t => t.length <= 20) && new Set(out.tags).size === out.tags.length);
});

test("Santa Cradling a Sleepy Kitten (32 colors, 84x84): no easy cross stitch, ornament title, passes", () => {
  const out = enforceSeo(santa, santaFacts);
  assert.deepEqual(seoProblems(out, santaFacts), []);
  assert.ok(!out.tags.includes("easy cross stitch"));
  assert.ok(out.tags.includes("christmas ornament"), "84x84 Christmas design is ornament size");
  assert.match(out.title, /^Santa Ornament Cross Stitch Pattern/);
  assert.ok(out.description.includes("- Fits an 8x8 frame or 8\" hoop on 14 ct Aida.") && out.description.includes("Santa cradling"));
});

test("short titles and tags that repeat the title fail", () => {
  const old: SeoResult = { ...bigfoot, title: "Christmas Bigfoot Cross Stitch Pattern, Funny Cryptid Lover Gift, PDF",
    tags: ["cross stitch pattern", "bigfoot cross stitch", "counted cross stitch", "modern cross stitch", "bigfoot embroidery", "funny cross stitch", "christmas cross stitch", "cryptid lover gift", "christmas gift", "needlepoint chart", "christmas embroidery", "winter cross stitch", "easy cross stitch"] };
  const p = seoProblems(old).join("\n");
  assert.match(p, /title under 120 characters/); assert.match(p, /tags add only \d+ words not in the title/);
  assert.match(seoProblems({ ...bigfoot, tags: ["slow stitching", "relaxing hobby", "mindful craft"] }).join(), /3 generic tags/);
  assert.ok(newTagWords(bigfoot).length >= 12, newTagWords(bigfoot).join(" "));
  assert.ok(!newTagWords({ title: "Cats Gift", tags: ["cat mom", "gift idea"] }).includes("cat"), "plural matches singular");
});

test("keyword pool groups seeds by role, user keywords go to other", () => {
  const pool = keywordPool([...DEFAULT_SEO_KEYWORDS, "my own phrase"]);
  assert.ok(pool.anchors.includes("cross stitch pattern") && pool.who.includes("cat mom") && pool.why.includes("relaxing hobby"));
  assert.deepEqual(pool.other, ["my own phrase"]);
  assert.equal(Object.values(pool).flat().length, DEFAULT_SEO_KEYWORDS.length + 1);
});

test("frame fit uses the shop table only", () => {
  assert.equal(frameFitLine(50, 50), "Fits a 4\" hoop on 14 ct Aida.");
  assert.equal(frameFitLine(75, 75), "Fits a 6\" hoop on 14 ct Aida.");
  assert.equal(frameFitLine(60, 90), "Fits a 5x7 frame on 14 ct Aida.");
  assert.equal(frameFitLine(90, 60), "Fits a 7x5 frame on 14 ct Aida.");
  assert.equal(frameFitLine(100, 100), "Fits an 8x8 frame or 8\" hoop on 14 ct Aida.");
  assert.equal(frameFitLine(100, 125), "Fits an 8x10 frame on 14 ct Aida.");
  assert.equal(frameFitLine(140, 140), undefined);
});

test("fit line uses the frame picked in the editor", () => {
  const blueHair: SeoFacts = { name: "Blue Hair Boy - 5x7", width: 63, height: 91, stitches: 4000, colors: 12, fullOnly: true, display: { kind: "frame", width: 5, height: 7, count: 14 } };
  assert.equal(fitLine(blueHair), "Fits a 5x7 frame on 14 ct Aida.");
  assert.equal(fitLine({ ...blueHair, display: undefined }), "Fits an 8x8 frame or 8\" hoop on 14 ct Aida.", "table fallback");
  assert.equal(fitLine({ ...blueHair, display: { kind: "hoop", width: 8, height: 8, count: 16 } }), "Fits an 8\" hoop on 16 ct Aida.");
  assert.equal(fitLine({ ...blueHair, display: { kind: "qsnap", width: 11, height: 11, count: 14 } }), "Fits an 11x11 Q-Snap on 14 ct Aida.");
  const out = enforceSeo({ ...santa, title: "Blue Hair Boy Cross Stitch Pattern, Anime Boy Adjusting Glasses Embroidery Pattern, Modern Pixel Portrait Needlepoint Chart, Anime Fan Gift" }, blueHair);
  assert.ok(out.description.includes("- Fits a 5x7 frame on 14 ct Aida.") && !out.description.includes("8x8"));
  assert.ok(!seoProblems(out, blueHair).some(p => p.includes("frame fit")));
  assert.deepEqual(parseSeoFacts({ ...blueHair })?.display, blueHair.display, "display survives the route");
  assert.equal(parseSeoFacts({ ...blueHair, display: { kind: "box", width: 5, height: 7, count: 14 } })?.display, undefined);
});

test("facts come from the pattern and are validated at the route", () => {
  const p: Pattern = { version: 1, title: "X", width: 4, height: 2, cells: [0, 1, -1, 0, -1, -1, -1, 1], palette: [{ code: "310", name: "Black", hex: "#000000", rgb: [0, 0, 0] }, { code: "321", name: "Red", hex: "#c00", rgb: [200, 0, 0], half: true }], fabricCount: 14, strands: 2, notes: "", testStitched: false };
  assert.deepEqual(seoFactsFor(p), { name: "X", width: 4, height: 2, stitches: 4, colors: 2, fullOnly: false, backstitch: false });
  assert.equal(parseSeoFacts({ name: "X", width: -1, height: 2, stitches: 1, colors: 1 }), undefined);
  assert.equal(parseSeoFacts("nope"), undefined);
  assert.equal(parseSeoFacts({ name: "X", width: 4, height: 2, stitches: 4, colors: 2, patternKeeper: "yes" })?.patternKeeper, false);
});

test("fact sections: fabric sentence kept, backstitch and coverage only claimed from the facts", () => {
  const f: SeoFacts = { name: "Koi", width: 130, height: 130, stitches: 16900, colors: 9, fullOnly: true };
  const koi: SeoResult = { ...bigfoot, description: "Two koi circle each other.\n\nA calm cross stitch piece.\n\nFabric recommendation:\nWhite or sage suit it.\nUse 6 strands.\n\nIdeal for:\n\n- A koi keeper" };
  const full = enforceSeo(koi, { ...f, backstitch: false }).description;
  for (const s of ["no backstitch", "background included", "Any color of Aida works", "- 11-count Aida: 11.8\" x 11.8\" (30.0 x 30.0 cm)", "Ideal for:\n- A koi keeper"]) assert.ok(full.includes(s), s);
  const open = enforceSeo(koi, { ...f, stitches: 9000 }).description;
  assert.ok(open.includes("White or sage suit it.") && !/6 strands|backstitch|Any color/.test(open));
  assert.match(enforceSeo(koi, { ...f, backstitch: true }).description, /- Full cross stitch, with backstitch outlines\n/);
  assert.equal(parseSeoFacts({ ...f, backstitch: true })?.backstitch, true);
  const set = enforceSeo({ ...koi, description: `${koi.description}\n\nPattern details:\n- Koi: 130 x 130` }).description;
  assert.ok(set.includes("Pattern details:\n- Koi: 130 x 130"), "without facts the AI's own details stay");
});

test("pdf title: short subject plus the frame/hoop size", () => {
  assert.equal(seoSubject("Blue Hair Boy Cross Stitch Pattern, Anime Boy Adjusting Glasses Embroidery Pattern, Anime Fan Gift"), "Blue Hair Boy");
  assert.equal(pdfTitle("Blue Hair Boy", 60, 90), "Blue Hair Boy - 5x7");
  assert.equal(pdfTitle("Blue Hair Boy - 5x7", 90, 60), "Blue Hair Boy - 7x5", "re-fixing replaces the old size");
  assert.equal(pdfTitle("Owl - 6\" Hoop", 50, 50), "Owl - 4\" Hoop");
  assert.equal(sizeLabel(100, 100), "8x8");
  assert.equal(sizeLabel(140, 150), "10x11");
  assert.equal(pdfTitle("Cross Stitch Pattern", 60, 90), "");
  // 5x7 frame picked in the editor: chart 63x91 is past the table's 60x90 but must still read 5x7.
  assert.equal(pdfTitle("Blue Hair Boy - 8x8", 63, 91, { kind: "frame", width: 5, height: 7 }), "Blue Hair Boy - 5x7");
  const cm30 = { kind: "frame" as const, width: 30 / 2.54, height: 30 / 2.54 };
  assert.equal(pdfTitle("Owl - 30x30 cm", 158, 158, cm30, "cm"), "Owl - 30x30 cm");
  const facts = parseSeoFacts({ name: "Owl", width: 158, height: 158, stitches: 100, colors: 3, display: { ...cm30, count: 14, units: "cm" } })!;
  assert.equal(fitLine(facts), "Fits a 30x30 cm frame on 14 ct Aida.");
  assert.equal(pdfTitle("Owl", 98, 98, { kind: "hoop", width: 8, height: 8 }), "Owl - 8\" Hoop");
  assert.equal(pdfTitle("Owl - 8\" Hoop", 98, 98, { kind: "qsnap", width: 8, height: 8 }), "Owl - 8x8 Q-Snap");
});
