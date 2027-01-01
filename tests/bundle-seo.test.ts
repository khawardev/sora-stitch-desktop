import { test } from "node:test";
import assert from "node:assert/strict";
import { bundleDescription, bundleFactsFor, bundleParts, bundleSeoProblems, bundleTags, bundleTitle, parseBundleFacts } from "../lib/bundle-seo";
import { AI_DISCLOSURE, AI_MOCKUP_LINE } from "../lib/seo";
import type { Pattern } from "../lib/types";

const thread = (code: string) => ({ code, name: code, hex: "#000000", rgb: [0, 0, 0] });
const pattern = (title: string, width: number, codes: string[]): Pattern => ({ version: 1, title, width, height: 2, cells: Array.from({ length: width * 2 }, (_, i) => i ? i % codes.length : -1), palette: codes.map(thread), fabricCount: 14, strands: 2, notes: "", testStitched: false });
const parts = bundleParts({ theme: "Floral Birds Cross Stitch", style: "Botanical", highlights: "Robin, Wren, Hummingbird", gift: "Bird Lover Gift", collection: "Botanical Bird Collection", opening: "Bring garden colour home with these cross stitch patterns.", uses: "Stitch one.", motifs: "The collection includes a robin and a wren.", fabric: "White fabric suits them.", closingTitle: "A little garden", closing: "Frame one." });

test("bundle title follows the shop's bundle formula and always fits Etsy", () => {
  assert.equal(bundleTitle(parts, 12), "Floral Birds Cross Stitch Pattern Bundle, Set of 12 Botanical Charts, Robin, Wren, Hummingbird, Bird Lover Gift, PDF Download");
  assert.ok(bundleTitle({ ...parts, theme: "word ".repeat(30), style: "x".repeat(60) }, 25).length <= 140);
  const long = bundleTitle({ ...parts, highlights: "Robin, ".repeat(30) }, 12);
  assert.ok(long.length <= 140 && long.endsWith("Robin, Bird Lover Gift, PDF Download"), "motifs are dropped before the gift and format");
});
test("bundle description takes its numbers from the patterns", () => {
  const facts = parseBundleFacts(JSON.parse(JSON.stringify(bundleFactsFor([pattern("Robin", 28, ["310", "321"]), pattern("Wren", 28, ["310", "BLANC"])]))), 2)!;
  assert.equal(facts.colors, 3);
  const d = bundleDescription(parts, ["Robin", "Wren"], facts, true);
  for (const s of ["110 stitches across the collection", "3 DMC colors in total", "4 PDF files", "Each chart: 28 × 2 stitches", "Aida 14: 2.00 × 0.14 in / 5.08 × 0.36 cm", "2. Wren: 55 stitches", "no combined chart", "garden color", AI_MOCKUP_LINE]) assert.ok(d.includes(s), s);
  assert.ok(d.endsWith(AI_DISCLOSURE));
  const mixed = bundleDescription(parts, ["Robin", "Wren"], bundleFactsFor([pattern("Robin", 28, ["310"]), pattern("Wren", 14, ["310"])]));
  assert.match(mixed, /2\. Wren: 1\.00 × 0\.14 in/); assert.ok(!mixed.includes("Each chart:"));
});
test("without usable pattern facts no numbers are claimed", () => {
  assert.equal(parseBundleFacts({ designs: [{ name: "Robin" }], colors: 3 }, 1), undefined);
  assert.equal(parseBundleFacts(undefined, 2), undefined);
  assert.ok(!/DMC colors|black and white chart|FINISHED SIZE/.test(bundleDescription(parts, ["Robin", "Wren"])));
});
test("tags the patterns rule out are dropped, and gaps are reported", () => {
  const facts = bundleFactsFor([pattern("Big", 120, ["310"]), pattern("Small", 20, ["310"])]);
  assert.deepEqual(bundleTags(["Christmas Ornament", "easy cross stitch", "digital download", "bird lover gift"], facts), ["cross stitch pattern", "easy cross stitch", "bird lover gift"]);
  assert.match(bundleSeoProblems({ ...parts, uses: "" }, { title: bundleTitle(parts, 2), tags: ["cross stitch pattern"] }).join(), /uses missing.*1 usable tags/);
});
