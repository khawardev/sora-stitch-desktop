import type { PDFDocumentProxy } from "pdfjs-dist";
import { bundleGrid } from "./ai-mockup-prompt";
import { resultBlob } from "./api-client";

// Browser side of the bundle page: opening pattern PDFs, rendering a page as the design's preview, reading the
// pattern text for SEO, and drawing the numbered contact sheet the models see.
export const MAX_PDF_BYTES = 15 * 1024 * 1024;
export async function openPdf(data: ArrayBuffer, maxBytes = MAX_PDF_BYTES): Promise<PDFDocumentProxy> {
  if (data.byteLength > maxBytes) throw new Error(`This PDF is over ${maxBytes / 1024 / 1024} MB.`);
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs.getDocument({ data: new Uint8Array(data) }).promise.catch(() => { throw new Error("This PDF could not be opened."); });
}
export async function renderPdfPage(pdf: PDFDocumentProxy, number: number, maxSide = 1400) {
  const page = await pdf.getPage(number), base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: maxSide / Math.max(base.width, base.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, viewport }).promise;
  page.cleanup();
  return canvas.toDataURL("image/jpeg", 0.9);
}
// The first pages usually hold the title, stitch count, finished size and thread list.
export async function pdfText(pdf: PDFDocumentProxy, pages = 3) {
  const parts: string[] = [];
  for (let n = 1; n <= Math.min(pages, pdf.numPages); n++) {
    const page = await pdf.getPage(n), content = await page.getTextContent();
    parts.push(content.items.map(item => ("str" in item ? item.str : "")).join(" "));
    page.cleanup();
  }
  return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 1500);
}

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("A design image could not be opened."));
    image.src = source;
  });
}
// Every design on one white sheet in bundle order, each with a small grey number, so the models can tell the designs
// apart and keep them all. No tiles, boxes or lines: anything drawn around a design tends to get stitched into it.
export async function contactSheet(sources: string[], size = 1536) {
  const { columns, rows } = bundleGrid(sources.length), cell = Math.floor(size / Math.max(columns, rows));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  const left = (size - cell * columns) / 2, top = (size - cell * rows) / 2;
  const images = await Promise.all(sources.map(loadImage));
  images.forEach((image, i) => {
    const x = left + (i % columns) * cell, y = top + Math.floor(i / columns) * cell;
    const scale = Math.min((cell * 0.86) / image.naturalWidth, (cell * 0.86) / image.naturalHeight);
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    ctx.drawImage(image, x + (cell - w) / 2, y + (cell - h) / 2, w, h);
    ctx.fillStyle = "#9aa39a";
    ctx.font = `600 ${Math.max(14, Math.round(cell * 0.05))}px Manrope, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(String(i + 1), x + cell * 0.02, y + cell * 0.02);
  });
  return canvas.toDataURL("image/jpeg", 0.9);
}

// A link to an image or a PDF, fetched by the server because most hosts block browser requests.
export async function fetchLink(url: string): Promise<{ name: string; blob: Blob; pdf: boolean }> {
  const response = await fetch("/api/image-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, pdf: true }) });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "could not be loaded");
  const parsed = new URL(url), name = decodeURIComponent(parsed.pathname.split("/").pop() || parsed.hostname);
  const blob = await resultBlob(response);
  return { name, blob, pdf: blob.type === "application/pdf" };
}
