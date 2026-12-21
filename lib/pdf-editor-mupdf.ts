import type * as mupdf from "mupdf";
import { PDF_EDITOR_MAX_BYTES, PDF_EDITOR_MAX_PAGES, type PdfEditOptions, type PdfScan } from "./pdf-editor-options";

const EXTERNAL_ACTIONS = new Set(["URI", "GoToR", "GoToE", "Launch", "SubmitForm", "ImportData", "JavaScript"]);
const COMMENTS = new Set(["Text", "Popup", "FreeText", "Highlight", "Underline", "Squiggly", "StrikeOut", "Caret", "Ink", "Stamp", "Line", "Square", "Circle", "Polygon", "PolyLine"]);

async function openPdf(bytes: Uint8Array) {
  const mupdf = await import("mupdf");
  if (!bytes.length || bytes.length > PDF_EDITOR_MAX_BYTES) throw new Error("Choose a PDF smaller than 200 MB.");
  if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes("%PDF-")) throw new Error("This file is not a PDF.");
  const document = new mupdf.PDFDocument(bytes);
  try {
    if (document.needsPassword()) throw new Error("This PDF is password protected. Upload an unlocked copy.");
    if (document.countPages() < 1 || document.countPages() > PDF_EDITOR_MAX_PAGES) throw new Error(`Choose a PDF with 1–${PDF_EDITOR_MAX_PAGES} pages.`);
    // Do not enable document JavaScript, even while generating widget appearances.
    return document;
  } catch (error) { document.destroy(); throw error; }
}

// Visit direct dictionaries AND indirect objects, including nested /AA, /Next,
// outlines, name trees and annotation appearances. Indirect cycles are common.
function walk(document: mupdf.PDFDocument, visit: (object: mupdf.PDFObject) => void) {
  const seen = new Set<number>();
  let nodes = 0;
  function descend(reference: mupdf.PDFObject, depth: number) {
    try {
      if (++nodes > 300000 || depth > 150) throw new Error("This PDF is too complex to clean safely.");
      if (reference.isNull()) return;
      if (reference.isIndirect()) {
        const id = reference.asIndirect();
        if (seen.has(id)) return;
        seen.add(id);
      }
      const object = reference.resolve();
      try {
        if (!object.isDictionary() && !object.isArray()) return;
        visit(object);
        const children: mupdf.PDFObject[] = [];
        object.forEach(value => children.push(value));
        // Each MuPDF handle owns memory. Release even if a descendant fails.
        let index = 0;
        try { for (; index < children.length; index++) descend(children[index], depth + 1); }
        finally { for (let i = index + 1; i < children.length; i++) children[i].destroy(); }
      } finally { object.destroy(); }
    } finally { reference.destroy(); }
  }
  descend(document.getTrailer(), 0);
}

function name(object: mupdf.PDFObject, key: string) {
  const value = object.get(key);
  try { return value.isName() ? value.asName() : ""; } finally { value.destroy(); }
}
function has(object: mupdf.PDFObject, key: string) {
  const value = object.get(key);
  try { return !value.isNull(); } finally { value.destroy(); }
}

function scanDocument(document: mupdf.PDFDocument): PdfScan {
  const result: PdfScan = { pages: document.countPages(), links: 0, annotations: 0, fields: 0, externalActions: 0, hasMetadata: false, mixedSizes: false };
  let firstSize = "";
  for (let n = 0; n < result.pages; n++) {
    const page = document.loadPage(n);
    try {
      const bounds = page.getBounds();
      const size = `${Math.round(bounds[2] - bounds[0])}:${Math.round(bounds[3] - bounds[1])}`;
      if (n === 0) firstSize = size;
      else if (size !== firstSize) result.mixedSizes = true;
      const object = page.getObject(), annotations = object.get("Annots");
      try {
        for (let i = 0; i < annotations.length; i++) {
          const annotation = annotations.get(i);
          try {
            const subtype = name(annotation, "Subtype");
            if (subtype === "Link") result.links++;
            else if (subtype === "Widget") result.fields++;
            else result.annotations++;
          } finally { annotation.destroy(); }
        }
      } finally { annotations.destroy(); object.destroy(); }
    } finally { page.destroy(); }
  }
  walk(document, object => {
    if (!object.isDictionary()) return;
    if (EXTERNAL_ACTIONS.has(name(object, "S"))) result.externalActions++;
    if (has(object, "Metadata") || has(object, "Info")) result.hasMetadata = true;
  });
  return result;
}

export async function inspectPdf(bytes: Uint8Array) {
  const document = await openPdf(bytes);
  try { return scanDocument(document); } finally { document.destroy(); }
}

export async function editPdf(bytes: Uint8Array, options: PdfEditOptions) {
  const mupdf = await import("mupdf");
  const document = await openPdf(bytes);
  try {
    if (options.page > document.countPages()) throw new Error("The selected page does not exist.");
    // Flatten first so text redaction also reaches text inside form appearances.
    if (options.flattenForms) {
      document.bake(false, true);
      const trailer = document.getTrailer(), root = trailer.get("Root");
      try { root.delete("AcroForm"); } finally { root.destroy(); trailer.destroy(); }
    }
    for (let n = 0; n < document.countPages(); n++) {
      const page = document.loadPage(n);
      const handles = new Set<mupdf.PDFAnnotation>();
      try {
        // Redaction annotations supplied by the source must never be silently applied.
        const existing = [...page.getAnnotations()];
        existing.forEach(annotation => handles.add(annotation));
        const existingRedactions = existing.filter(annotation => annotation.getType() === "Redact");
        if (options.regions.length && existingRedactions.length && (options.scope === "all" || n === options.page - 1)) {
          throw new Error("This PDF has pending redactions. Apply or remove them in the original editor before selecting new areas.");
        }
        for (const annotation of existing) {
          const type = annotation.getType();
          if (options.annotations === "all" || (options.annotations === "comments" && COMMENTS.has(type))) page.deleteAnnotation(annotation);
        }
        if (options.scope === "all" || n === options.page - 1) {
          const bounds = page.getBounds(), width = bounds[2] - bounds[0], height = bounds[3] - bounds[1];
          for (const region of options.regions) {
            const annotation = page.createAnnotation("Redact");
            handles.add(annotation);
            annotation.setRect([bounds[0] + region.x * width, bounds[1] + region.y * height, bounds[0] + (region.x + region.width) * width, bounds[1] + (region.y + region.height) * height]);
            annotation.update();
          }
          if (options.regions.length) page.applyRedactions(false, options.redactImages ? mupdf.PDFPage.REDACT_IMAGE_PIXELS : mupdf.PDFPage.REDACT_IMAGE_NONE, mupdf.PDFPage.REDACT_LINE_ART_NONE, mupdf.PDFPage.REDACT_TEXT_REMOVE);
        }
        // Raw /Annots also includes links, which getAnnotations() does not return.
        if (options.removeLinks || options.annotations === "all") {
          const object = page.getObject(), annotations = object.get("Annots");
          try {
            for (let i = annotations.length - 1; i >= 0; i--) {
              const annotation = annotations.get(i);
              try { if (name(annotation, "Subtype") === "Link") annotations.delete(i); }
              finally { annotation.destroy(); }
            }
          } finally { annotations.destroy(); object.destroy(); }
        }
      } finally { handles.forEach(annotation => annotation.destroy()); page.destroy(); }
    }
    walk(document, object => {
      if (!object.isDictionary()) return;
      if (options.removeLinks && EXTERNAL_ACTIONS.has(name(object, "S"))) {
        const keys: (string | number)[] = [];
        object.forEach((value, key) => { keys.push(key); value.destroy(); });
        for (const key of keys) object.delete(key);
      }
      if (options.removeLinks) { object.delete("URI"); object.delete("JS"); object.delete("JavaScript"); }
      if (options.cleanMetadata) { object.delete("Metadata"); object.delete("PieceInfo"); }
    });
    if (options.cleanMetadata) {
      const trailer = document.getTrailer();
      try { trailer.delete("Info"); trailer.delete("ID"); } finally { trailer.destroy(); }
    }
    // Full rewrite and garbage collection: incremental saves retain old content.
    const buffer = document.saveToBuffer("garbage=4,compress=yes");
    try { return new Uint8Array(buffer.asUint8Array()); } finally { buffer.destroy(); }
  } finally { document.destroy(); }
}
