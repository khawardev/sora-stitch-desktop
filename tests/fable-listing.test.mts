// Fable & Row's grid look: every cross-stitch infographic renders, the page count on the image is the PDF's real one,
// and SoraStitch keeps its own look.
import { test } from "node:test";
import assert from "node:assert/strict";
import "../mcp/node-env.ts";
import type { Canvas } from "@napi-rs/canvas";
import { LISTING_GRAPHICS, renderListingGraphic } from "../lib/listing-graphics.ts";
import { createPatternPdf, pdfPageCount } from "../lib/pdf.ts";
import { DEFAULT_PDF_SETTINGS } from "../lib/pdf-settings.ts";
import { DMC } from "../lib/pattern.ts";
import type { Pattern } from "../lib/types.ts";
import { brand, setBrandSource, writesSeo } from "../lib/brand.ts";
import { renderMockup } from "../lib/mockup.ts";
import { HERO_TALL, renderTapestryHero } from "../lib/tapestry-listing.ts";
import { createKit } from "../lib/craft-pdf.ts";
import { bundleImagePrompt, planBundleImages } from "../lib/bundle-templates.ts";

const make = (width: number, height: number, colours: number, shopName: string): Pattern => ({
  version: 1, title: "A Very Long Pattern Name With Many Words For The Heading", width, height, fabricCount: 14, strands: 2, notes: "", testStitched: false,
  cells: Array.from({ length: width * height }, (_, i) => i % colours), palette: DMC.slice(0, colours), pdfSettings: { ...DEFAULT_PDF_SETTINGS, shopName },
}) as Pattern;

test("Fable & Row infographics render in the grid look", () => {
  const p = make(60, 90, 5, "Fable and Row"), sora = make(60, 90, 5, "SoraStitch");
  for (const g of LISTING_GRAPHICS) {
    const img = renderListingGraphic(p, g.id, 500) as unknown as Canvas, other = renderListingGraphic(sora, g.id, 500) as unknown as Canvas;
    assert.equal(img.width, 500);
    assert.ok(!img.toBuffer("image/png").equals(other.toBuffer("image/png")), `${g.id} differs per shop`);
  }
});

test("the page count on the image is the PDF's real page count", () => {
  for (const p of [make(40, 40, 3, "Fable and Row"), make(150, 150, 9, "Fable and Row"), make(120, 90, 40, "Fable and Row")])
    assert.equal(pdfPageCount(p), createPatternPdf(p).getNumberOfPages());
});

test("a shop picked by name brings its own link, never the other shop's", () => {
  const fable = { name: "Fable & Row", url: "fableandrow.etsy.com" }, sora = { name: "SoraStitch", url: "sorastitch.etsy.com" };
  try {
    for (const name of ["Fable & Row", "fable and row", "FableAndRow"]) assert.deepEqual(brand({ shopName: name }), fable);
    setBrandSource(() => ({ name: "Fable and Row", url: "" }));
    assert.deepEqual(brand(), fable);
    setBrandSource(() => fable);
    assert.deepEqual(brand({ shopName: "SoraStitch" }), sora);
    setBrandSource(() => ({ name: "", url: "my.site" }));
    assert.equal(brand().url, "my.site");
    assert.deepEqual(brand({ shopName: "Fable & Row" }), fable);
    setBrandSource(() => ({ name: "MoonThread", url: "moonthread.etsy.com" }));
    assert.equal(brand().url, "moonthread.etsy.com");
    assert.equal(brand({ shopName: "Fable & Row", shopUrl: "x.com" }).url, "x.com");
  } finally { setBrandSource(() => undefined); }
});

test("a crochet PDF made for Fable & Row links Fable & Row", async () => {
  const k = createKit({ paper: "a4", title: "T", subject: "S", studio: "Fable & Row" }), mupdf = await import("mupdf");
  k.page(); k.footers();
  const text = mupdf.Document.openDocument(new Uint8Array(k.doc.output("arraybuffer")), "application/pdf").loadPage(0).toStructuredText("").asText();
  assert.match(text, /© Fable & Row - .*fableandrow\.etsy\.com/);
  assert.doesNotMatch(text, /sorastitch/i);
});

test("covers differ per shop", () => {
  const photo = renderListingGraphic(make(40, 60, 4, ""), "info-preview", 400) as unknown as HTMLCanvasElement;
  for (const id of ["cover-photo", "cover-made-from", "cover-personalize"] as const) {
    const [a, b] = ["Fable & Row", "SoraStitch"].map(s => (renderMockup(make(40, 60, 4, s), id, 500, { photo }) as unknown as Canvas).toBuffer("image/png"));
    assert.ok(!a.equals(b), id);
  }
  const hero = renderTapestryHero(null, photo, 500, false, "Fable & Row") as unknown as Canvas;
  assert.deepEqual([hero.width, hero.height], [500, 625]);
  for (const shop of ["Fable & Row", "SoraStitch"]) {
    const tall = renderTapestryHero(null, photo, 600, false, shop, undefined, HERO_TALL) as unknown as Canvas;
    assert.deepEqual([tall.width, tall.height], [600, 800], `${shop} 3:4 cover`);
  }
});

test("the bundle cover band follows the shop", () => {
  const [cover] = planBundleImages(8, 1);
  assert.match(bundleImagePrompt(cover, "X", 8), /sage green band/);
  try {
    setBrandSource(() => ({ name: "Fable & Row" }));
    assert.match(bundleImagePrompt(cover, "X", 8), /navy blue band \(#14264A\)[^]*Inter Tight Bold/);
    assert.doesNotMatch(bundleImagePrompt(cover, "X", 8), /sage|Manrope/i);
  } finally { setBrandSource(() => undefined); }
});

test("Fable & Row gets no Etsy SEO; other shops do", () => {
  for (const name of ["Fable & Row", "fable and row", "FableAndRow"]) assert.equal(writesSeo(name), false);
  for (const name of ["SoraStitch", "MoonThread"]) assert.equal(writesSeo(name), true);
});
