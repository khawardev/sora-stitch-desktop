import assert from "node:assert/strict";
import { test } from "node:test";
import { jsPDF, AcroFormTextField } from "jspdf";
import * as mupdf from "mupdf";
import { DEFAULT_PDF_OPTIONS, parsePdfOptions, type PdfEditOptions } from "../lib/pdf-editor-options";
import { editPdf, inspectPdf } from "../lib/pdf-editor-mupdf";

function fixture() {
  const pdf = new jsPDF({ unit: "pt", format: [400, 600] });
  pdf.setProperties({ title: "Private title", author: "Private author" });
  for (let index = 0; index < 3; index++) {
    if (index) pdf.addPage([400, 600]);
    pdf.setFontSize(16);
    pdf.text("KEEP DESIGN", 40, 70);
    pdf.text("SECRET FOOTER", 40, 550);
    pdf.textWithLink("Website", 40, 100, { url: "https://example.com/tracking" });
    pdf.setDrawColor(30, 100, 60); pdf.rect(30, 25, 250, 100);
    pdf.createAnnotation({ type: "text", title: "Private comment", contents: "A note", bounds: { x: 310, y: 50, w: 20, h: 20 }, open: false });
  }
  const document = new mupdf.PDFDocument(new Uint8Array(pdf.output("arraybuffer")));
  const root = document.getTrailer().get("Root");
  root.put("AA", { WC: { S: "URI", URI: document.newString("https://example.com/hidden") } });
  // Nested chained URI action behind a preserved internal navigation action.
  root.put("OpenAction", { S: "GoTo", D: document.newString("chapter"), Next: [{ S: "URI", URI: document.newString("https://example.com/chained") }] });
  root.put("Metadata", document.addStream("<xmp>private@example.com</xmp>", { Type: "Metadata", Subtype: "XML" }));
  const buffer = document.saveToBuffer("");
  const bytes = new Uint8Array(buffer.asUint8Array());
  buffer.destroy(); root.destroy(); document.destroy();
  return bytes;
}
const options = (patch: Partial<PdfEditOptions> = {}): PdfEditOptions => ({ ...DEFAULT_PDF_OPTIONS, ...patch });
function allText(bytes: Uint8Array) {
  const document = new mupdf.PDFDocument(bytes);
  try {
    return Array.from({ length: document.countPages() }, (_, index) => {
      const page = document.loadPage(index), text = page.toStructuredText();
      try { return text.asText(); } finally { text.destroy(); page.destroy(); }
    });
  } finally { document.destroy(); }
}

test("deep scan discovers page links, nested external actions and metadata", async () => {
  const scan = await inspectPdf(fixture());
  assert.equal(scan.pages, 3); assert.equal(scan.links, 3);
  assert.equal(scan.externalActions, 5); assert.equal(scan.hasMetadata, true);
  assert.ok(scan.annotations >= 3);
});

test("repeated text is removed from each page; surrounding vector content remains", async () => {
  const input = fixture();
  const output = await editPdf(input, options({ regions: [{ x: 0.08, y: 0.86, width: 0.65, height: 0.09 }] }));
  const texts = allText(output);
  assert.equal(texts.length, 3);
  for (const text of texts) { assert.ok(text.includes("KEEP DESIGN")); assert.ok(!text.includes("SECRET FOOTER")); }
  assert.ok(allText(input).every(text => text.includes("SECRET FOOTER")));
  const before = new mupdf.PDFDocument(input), after = new mupdf.PDFDocument(output);
  try {
    const p1 = before.loadPage(0), p2 = after.loadPage(0);
    const a = p1.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false, false);
    const b = p2.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false, false);
    // Compare the upper 450 rows exactly: no rasterization or layout shift.
    assert.deepEqual(a.getPixels().slice(0, 400 * 450 * 3), b.getPixels().slice(0, 400 * 450 * 3));
    a.destroy(); b.destroy(); p1.destroy(); p2.destroy();
  } finally { before.destroy(); after.destroy(); }
});

test("only selected page is redacted and link preservation is optional", async () => {
  const output = await editPdf(fixture(), options({ removeLinks: false, scope: "page", page: 2, regions: [{ x: 0, y: 0.86, width: 1, height: 0.1 }] }));
  const text = allText(output);
  assert.ok(text[0].includes("SECRET FOOTER")); assert.ok(!text[1].includes("SECRET FOOTER")); assert.ok(text[2].includes("SECRET FOOTER"));
  assert.equal((await inspectPdf(output)).links, 3);
});

test("hyperlink and metadata cleanup removes nested actions and properties", async () => {
  const output = await editPdf(fixture(), options({ cleanMetadata: true }));
  const scan = await inspectPdf(output);
  assert.equal(scan.links, 0); assert.equal(scan.externalActions, 0); assert.equal(scan.hasMetadata, false);
  assert.ok(scan.annotations >= 3);
  const document = new mupdf.PDFDocument(output);
  assert.equal(document.getMetaData("info:Author"), undefined);
  assert.equal(document.getMetaData("info:Title"), undefined);
  document.destroy();
});

test("comment filtering removes markup while preserving page text", async () => {
  const output = await editPdf(fixture(), options({ removeLinks: false, annotations: "comments" }));
  const scan = await inspectPdf(output);
  assert.equal(scan.annotations, 0); assert.equal(scan.links, 3);
  assert.ok(allText(output).every(text => text.includes("KEEP DESIGN")));
});

test("all annotation filtering also removes links without removing page design", async () => {
  const output = await editPdf(fixture(), options({ removeLinks: false, annotations: "all" }));
  const scan = await inspectPdf(output);
  assert.equal(scan.annotations, 0); assert.equal(scan.links, 0);
  assert.ok(allText(output)[0].includes("KEEP DESIGN"));
});

test("form flattening preserves the visible value and removes widget and AcroForm", async () => {
  const pdf = new jsPDF({ unit: "pt" });
  const field = new AcroFormTextField();
  field.fieldName = "person"; field.Rect = [40, 40, 200, 30]; field.value = "Filled value"; pdf.addField(field);
  const input = new Uint8Array(pdf.output("arraybuffer"));
  assert.equal((await inspectPdf(input)).fields, 1);
  const output = await editPdf(input, options({ flattenForms: true }));
  assert.equal((await inspectPdf(output)).fields, 0);
  assert.ok(allText(output)[0].includes("Filled value"));
  const document = new mupdf.PDFDocument(output);
  assert.equal(document.getTrailer().get("Root", "AcroForm").isNull(), true);
  document.destroy();
});

test("invalid regions, files, page indices and option types fail safely", async () => {
  await assert.rejects(() => inspectPdf(new Uint8Array([1, 2, 3])), /not a PDF/);
  await assert.rejects(() => editPdf(fixture(), options({ page: 100 })), /does not exist/);
  assert.throws(() => parsePdfOptions(options({ regions: [{ x: 0.9, y: 0, width: 0.2, height: 1 }] })), /fit inside/);
  assert.throws(() => parsePdfOptions({ ...DEFAULT_PDF_OPTIONS, removeLinks: "yes" }), /Invalid cleanup/);
  assert.throws(() => parsePdfOptions(options({ regions: [{ x: NaN, y: 0, width: 1, height: 1 }] })), /fit inside/);
});

test("rotated and cropped pages map removal boxes to the displayed page", async () => {
  const document = new mupdf.PDFDocument(fixture());
  const cropped = document.findPage(0); cropped.put("CropBox", [20, 20, 380, 580]); cropped.put("Rotate", 90); cropped.destroy();
  const page = document.loadPage(0), bounds = page.getBounds();
  const hits = page.search("SECRET FOOTER")[0];
  assert.ok(hits?.length);
  const coordinates = hits.flat();
  const xs = coordinates.filter((_, index) => index % 2 === 0), ys = coordinates.filter((_, index) => index % 2 === 1);
  const x0 = Math.min(...xs) - 2, y0 = Math.min(...ys) - 2, x1 = Math.max(...xs) + 2, y1 = Math.max(...ys) + 2;
  const region = { x: (x0 - bounds[0]) / (bounds[2] - bounds[0]), y: (y0 - bounds[1]) / (bounds[3] - bounds[1]), width: (x1 - x0) / (bounds[2] - bounds[0]), height: (y1 - y0) / (bounds[3] - bounds[1]) };
  page.destroy();
  const buffer = document.saveToBuffer("");
  const output = await editPdf(new Uint8Array(buffer.asUint8Array()), options({ scope: "page", page: 1, regions: [region] }));
  buffer.destroy(); document.destroy();
  assert.ok(!allText(output)[0].includes("SECRET FOOTER"));
  assert.ok(allText(output)[0].includes("KEEP DESIGN"));
  assert.equal((await inspectPdf(output)).mixedSizes, true);
});

test("existing pending redactions are never applied as a side effect", async () => {
  const document = new mupdf.PDFDocument(fixture()), page = document.loadPage(0);
  const annotation = page.createAnnotation("Redact"); annotation.setRect([0, 0, 300, 100]); annotation.update();
  const buffer = document.saveToBuffer("");
  await assert.rejects(() => editPdf(new Uint8Array(buffer.asUint8Array()), options({ regions: [{ x: 0, y: 0.8, width: 1, height: 0.1 }] })), /pending redactions/);
  buffer.destroy(); annotation.destroy(); page.destroy(); document.destroy();
});

test("scanned image pixels are removed only when requested", async () => {
  const document = new mupdf.PDFDocument();
  // An all-black 100px image, with no searchable text.
  const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 100, 100], false);
  pixmap.clear(0);
  const image = new mupdf.Image(pixmap), imageRef = document.addImage(image);
  const pageRef = document.addPage([0, 0, 100, 100], 0, { XObject: { Im: imageRef } }, "q 100 0 0 100 0 0 cm /Im Do Q");
  document.insertPage(-1, pageRef);
  const buffer = document.saveToBuffer("");
  const input = new Uint8Array(buffer.asUint8Array());
  const region = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
  async function center(redactImages: boolean) {
    const output = new mupdf.PDFDocument(await editPdf(input, options({ regions: [region], redactImages })));
    const page = output.loadPage(0), preview = page.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false);
    const pixel = preview.getPixels()[(50 * 100 + 50) * 3];
    const edge = preview.getPixels()[(10 * 100 + 10) * 3];
    preview.destroy(); page.destroy(); output.destroy();
    assert.equal(edge, 0);
    return pixel;
  }
  assert.equal(await center(false), 0); assert.equal(await center(true), 255);
  buffer.destroy(); pageRef.destroy(); imageRef.destroy(); image.destroy(); pixmap.destroy(); document.destroy();
});

test("redaction also removes flattened form values", async () => {
  const pdf = new jsPDF({ unit: "pt", format: [400, 600] });
  const field = new AcroFormTextField();
  field.fieldName = "secret"; field.Rect = [40, 500, 200, 40]; field.value = "Secret form value"; pdf.addField(field);
  const output = await editPdf(new Uint8Array(pdf.output("arraybuffer")), options({ flattenForms: true, regions: [{ x: 0, y: 0.8, width: 1, height: 0.2 }] }));
  assert.ok(!allText(output)[0].includes("Secret form value"));
  assert.equal((await inspectPdf(output)).fields, 0);
});
