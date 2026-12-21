import { test } from "node:test";
import assert from "node:assert/strict";
import { createPatternPdf, pdfFilename } from "../lib/pdf";
import { DEFAULT_PDF_SETTINGS } from "../lib/pdf-settings";
import { artworkPrompt, brief, validateIdeaSettings } from "../lib/idea-catalog";
import { cleanDescription, cleanTitle, finalizeTags, isBannedTag, mergeKeywords, seoText, validTag } from "../lib/seo";
import type { Pattern } from "../lib/types";

const design = (title: string, width = 20, height = 24): Pattern => ({ version: 1, title, width, height, cells: Array.from({ length: width * height }, (_, i) => (i % 7 ? -1 : 0)), palette: [{ code: "310", name: "Black", hex: "#000000", rgb: [0, 0, 0] }], fabricCount: 14, strands: 2, notes: "", testStitched: false });
const pageText = (doc: ReturnType<typeof createPatternPdf>) => (doc.internal.pages as unknown as string[][]).slice(1).map(page => page.join("\n"));

test("a listing PDF holds every design's full section in order", () => {
  const settings = { ...DEFAULT_PDF_SETTINGS, chartMode: "colour" as const };
  const single = createPatternPdf(design("Fox"), settings).getNumberOfPages();
  const doc = createPatternPdf([design("Fox"), design("Owl"), design("Hare")], settings, { title: "Woodland trio" });
  assert.equal(doc.getNumberOfPages(), single * 3);
  const pages = pageText(doc);
  for (const [index, name] of ["Fox", "Owl", "Hare"].entries()) {
    const cover = pages[index * single];
    assert.match(cover, new RegExp(name));
    assert.match(cover, new RegExp(`Design ${index + 1} of 3 - Cross Stitch Pattern`));
  }
  assert.match(pages.at(-1)!, /Page 15 of 15|Complete chart/);
  assert.equal(pdfFilename({ title: "Woodland trio" }, "bw"), "woodland-trio-black-and-white.pdf");
});

test("PDFs have no circular hoop page, with or without a picked hoop / frame", () => {
  const custom = { ...DEFAULT_PDF_SETTINGS, chartMode: "colour" as const }, framed = { ...custom, display: { kind: "hoop" as const, width: 8, height: 8 } };
  const full: Pattern = { ...design("Portrait"), cells: Array(20 * 24).fill(0) };
  for (const p of [full, design("Fox")]) for (const settings of [custom, framed]) {
    const pages = pageText(createPatternPdf({ ...p, pdfSettings: settings }, settings));
    assert.ok(!pages.some(t => /Circular hoop version/.test(t)));
    assert.match(pages.at(-1)!, /Complete chart/);
  }
});

test("summary PDFs stop after each design's floss palette", () => {
  const doc = createPatternPdf([design("Fox"), design("Owl")], { ...DEFAULT_PDF_SETTINGS, chartMode: "colour" }, { summary: true });
  assert.equal(doc.getNumberOfPages(), 4);
  assert.doesNotMatch(pageText(doc).join("\n"), /Pattern map|Complete chart/);
});

test("custom inspiration styles are validated and drive the prompts", () => {
  const base = { theme: "Christmas", niche: "", count: 4, width: 40, colors: 6 };
  const customStyle = { label: "Tiny tile florals", guidance: "Small square floral tiles with folk borders.", style: "Flat folk illustration in square tiles.", rules: "No lettering. Each design sits in its own square tile." };
  const settings = validateIdeaSettings({ ...base, inspiration: "custom-tiny-tile-florals-abc", customStyle });
  assert.match(brief(settings), /Tiny tile florals/);
  assert.match(brief(settings), /own square tile/);
  assert.match(artworkPrompt(settings, "a tulip tile"), /Flat folk illustration in square tiles/);
  assert.throws(() => validateIdeaSettings({ ...base, inspiration: "custom-missing" }), /custom style/);
  assert.throws(() => validateIdeaSettings({ ...base, inspiration: "custom-x", customStyle: { ...customStyle, guidance: "x".repeat(2001) } }));
  assert.throws(() => validateIdeaSettings({ ...base, inspiration: "not-a-style" }));
  assert.equal(validateIdeaSettings({ ...base, inspiration: "gothic", customStyle }).customStyle, undefined);
});

test("SEO text has one title, the description and comma-separated tags", () => {
  assert.deepEqual(mergeKeywords(["Cat Cross Stitch", "cat cross stitch", "  fall   decor "]), ["cat cross stitch", "fall decor"]);
  assert.ok(validTag("snowman cross stitch") && !validTag("cross") && !validTag("christmas ornament cross stitch"));
  const text = seoText({ title: "Fox Cross Stitch Pattern", description: "A cosy fox.", tags: ["fox cross stitch", "woodland decor"], keywordsUsed: [], newKeywords: [] });
  assert.equal(text, "Title:\nFox Cross Stitch Pattern\n\nDescription:\nA cosy fox.\n\nTags:\nfox cross stitch, woodland decor\n");
});

test("SEO guards drop supply and format tags, keep the core tag and clean titles", () => {
  assert.ok(isBannedTag("DMC floss") && isBannedTag("digital download") && isBannedTag("beginner cross stitch kit") && !isBannedTag("cat lover gift"));
  const tags = finalizeTags(["dmc floss", "cat cross stitch", "cross stitch pdf", "pdf pattern", "aida fabric", "cat lover gift"]);
  assert.deepEqual(tags, ["cross stitch pattern", "cat cross stitch", "cross stitch pdf", "cat lover gift"]);
  assert.equal(finalizeTags(Array.from({ length: 20 }, (_, i) => `cat tag ${i}`)).length, 13);
  assert.equal(cleanTitle("Highland cow Cross Stitch Pattern: 140x140 Stitches, 18 DMC Colors (Digital Download)"), "Highland cow Cross Stitch Pattern");
  assert.equal(cleanTitle("Digital Cross Stitch Pattern: Moonlit Observatory (PDF Chart)"), "Digital Cross Stitch Pattern: Moonlit Observatory");
  assert.ok(cleanTitle(`Cat Cross Stitch Pattern, ${"Cozy Cat Gift, ".repeat(12)}PDF`).length <= 140);
});

test("SEO description cleanup fixes plain-text formatting", () => {
  assert.equal(cleanDescription("Nice look.10 DESIGNS INCLUDED• Owl• Fox\n\nWHAT YOU WILL RECEIVEYour colour PDF.\n- 14 ct: 5\" x 7\"Recommended fabric"),
    "Nice look.\n\n10 DESIGNS INCLUDED\n- Owl\n- Fox\n\nWHAT YOU WILL RECEIVE\nYour color PDF.\n- 14 ct: 5\" x 7\"\nRecommended fabric");
  assert.equal(cleanDescription("HOW TO USE1. Buy it.2. Download."), "HOW TO USE\n1. Buy it.\n2. Download.");
});

test("same-style prompts follow the inspiration's format, stay clean and fit the stitch budget", async () => {
  const { matchingArtworkPrompt, pieceCanvas, clampFormat, validatePieceFormat, STITCH_BUDGET } = await import("../lib/idea-catalog");
  const format = validatePieceFormat({ piece: "A tall narrow bookmark panel filled with an autumn scene.", style: "Russet and gold, cosy.", aspect: 0.28, stitchWidth: 45, colors: 27, filled: true, lettering: false });
  // A filled bookmark is capped so its whole panel stays within the budget.
  assert.equal(format.stitchWidth, 28);
  assert.equal(format.colors, 12);
  assert.ok(format.stitchWidth * Math.round(format.stitchWidth / format.aspect) <= STITCH_BUDGET);
  const prompt = matchingArtworkPrompt(format, "A fox curled on a stack of books under falling leaves");
  assert.match(prompt, /Clean flat vector illustration/);
  assert.match(prompt, /bookmark panel/);
  assert.match(prompt, /only 28 × 100 stitches with 12 thread colours/);
  assert.match(prompt, /no words or lettering/);
  assert.match(prompt, /outside the piece's outer edge/);
  assert.equal(pieceCanvas(0.28), "1024x1536");
  assert.equal(pieceCanvas(1), "1024x1024");
  assert.equal(pieceCanvas(2), "1536x1024");
  // A free-standing square motif only stitches part of its area, so it may be wider.
  assert.equal(clampFormat({ ...format, aspect: 1, stitchWidth: 200, filled: false }).stitchWidth, 70);
  assert.throws(() => validatePieceFormat({ ...format, lettering: "no" }));
});

test("hoop mockup cuts a full-rectangle design to a circle and leaves outlined designs alone", async () => {
  const { hoopCrop } = await import("../lib/pattern");
  const base = { version: 1 as const, title: "t", palette: [], fabricCount: 14, strands: 2, notes: "", testStitched: false };
  const full = hoopCrop({ ...base, width: 24, height: 20, cells: Array(480).fill(0) });
  assert.equal(full.width, 20); assert.equal(full.height, 20);
  assert.equal(full.cells[0], -1); assert.equal(full.cells[10 * 20 + 10], 0);
  const tiny = { ...base, width: 12, height: 10, cells: Array(120).fill(0) };
  assert.equal(hoopCrop(tiny), tiny);
  const outlined = { ...base, width: 10, height: 10, cells: Array.from({ length: 100 }, (_, i) => (i % 3 ? -1 : 0)) };
  assert.equal(hoopCrop(outlined), outlined);
});

test("SEO description cleanup splits camel-glued headings and colons", () => {
  assert.equal(cleanDescription("for framingDMC colors used:\n- 310"), "for framing\n\nDMC colors used:\n- 310");
  assert.equal(cleanDescription("1. CHRISTMAS GNOMEA bearded gnome."), "1. CHRISTMAS GNOME\nA bearded gnome.");
  assert.equal(cleanDescription("HOW IT WORKS:After purchase, $8.99. Then"), "HOW IT WORKS:\nAfter purchase, $8.99. Then");
  assert.equal(cleanDescription("Shop SoraStitch at eRank"), "Shop SoraStitch at eRank");
});

test("SEO description cleanup keeps numbered design headings with their number", () => {
  assert.equal(cleanDescription("- Size: 5 inches3. CHRISTMAS GIFT STACKThree presents."), "- Size: 5 inches\n3. CHRISTMAS GIFT STACK\nThree presents.");
  assert.equal(cleanDescription("MEET YOUR FOUR DESIGNSARMORED ANKYLOSAURUSA friendly dino."), "MEET YOUR FOUR DESIGNS\nARMORED ANKYLOSAURUS\nA friendly dino.");
});

test("SEO description cleanup splits text glued to PDF", () => {
  assert.equal(cleanDescription("- one black and white PDFFinished size:\n- 11 ct"), "- one black and white PDF\n\nFinished size:\n- 11 ct");
});
