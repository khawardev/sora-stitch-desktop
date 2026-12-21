import { bundleGrid, listingFrameAspect, type ListingDisplay } from "./ai-mockup-prompt";
import { analyzeArtwork, convertWithinBudget, refinedSettings } from "./auto-refine";
import { jpegDataUrl, loadImage } from "./image";
import { imageSettings } from "./image-model";
import { renderMockup } from "./mockup";
import { convertPixels } from "./pattern";
import { DEFAULT_SETTINGS, type Pattern } from "./types";
import { jsonBody, resultBlob } from "@/lib/api-client";

// Client side of the AI listing photo. Patterns are replaced, never mutated, so a photo is cached per pattern object:
// one made from the mockup panel is reused by "download everything" instead of paying for a second generation.
const cache = new WeakMap<Pattern, Promise<Blob>>();

// The design as flat colour squares on white with a fine stitch grid, so the image models read every square as one
// stitch and can copy the design exactly.
function chartCanvas(p: Pattern, maxSide = 1536) {
  const cell = Math.max(1, Math.floor(maxSide / Math.max(p.width, p.height)));
  const canvas = document.createElement("canvas");
  canvas.width = p.width * cell;
  canvas.height = p.height * cell;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  p.cells.forEach((c, i) => {
    if (c < 0) return;
    ctx.fillStyle = `rgb(${p.palette[c].rgb.join(",")})`;
    ctx.fillRect((i % p.width) * cell, Math.floor(i / p.width) * cell, cell, cell);
  });
  if (cell >= 6) {
    ctx.fillStyle = "rgba(0,0,0,0.14)";
    for (let x = 0; x <= p.width; x++) ctx.fillRect(x * cell, 0, 1, canvas.height);
    for (let y = 0; y <= p.height; y++) ctx.fillRect(0, y * cell, canvas.width, 1);
  }
  return canvas;
}
const flatChart = (p: Pattern) => chartCanvas(p).toDataURL("image/png");

// A procedural mockup on a plain backdrop, filling most of the picture, that shows the image model how large the
// stitches are. Both a framed and a hooped one are sent; the server uses the one the chosen presentation calls for.
function layoutReference(p: Pattern, scene: "frame-wall" | "hoop-light" = "frame-wall", size = 1024, scale = 1, display: ListingDisplay = "auto") {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!, inner = Math.round(size * scale), offset = Math.round((size - inner) / 2);
  ctx.fillStyle = "#ece6dc";
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(renderMockup(p, scene, inner, { closeUp: true, frameAspect: listingFrameAspect(p, display) }), offset, offset);
  return canvas.toDataURL("image/jpeg", 0.9);
}

// Thread colours by how much of the design they cover, so the prompt names the palette that matters most.
function threadList(p: Pattern) {
  const counts = p.palette.map(() => 0);
  p.cells.forEach(c => { if (c >= 0) counts[c]++; });
  return p.palette.map((t, i) => ({ label: `${t.name} ${t.hex}`.trim(), count: counts[i] })).filter(t => t.count).sort((a, b) => b.count - a.count).slice(0, 12).map(t => t.label);
}

// `artwork` is the original uploaded image (a JPEG data URL), sent so the photo keeps the uploaded subject even where
// converting it to stitches lost detail.
// `signal` cancels the generation (the server drops its OpenAI call too).
export async function generate(p: Pattern, artwork?: string, signal?: AbortSignal, display: ListingDisplay = "auto"): Promise<Blob> {
  const response = await fetch("/api/mockup", {
    signal,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: await jsonBody({
      title: p.title || "Cross stitch pattern",
      width: p.width,
      height: p.height,
      threads: threadList(p),
      reference: layoutReference(p, "frame-wall", 1024, 1, display),
      display,
      hoopReference: layoutReference(p, "hoop-light"),
      chart: flatChart(p),
      artwork,
      image: imageSettings(),
    }),
  });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "The AI photo could not be created. Please retry.");
  return resultBlob(response);
}

// Generation state lives here rather than in a component, so a photo keeps generating and stays on screen whatever
// the user does meanwhile: editing the chart, switching designs or remounting the mockup panel. Photos made by the
// zip export show up in the panel too.
// `artwork` is set on a photo made from an uploaded image rather than the chart being edited.
export type AiPhoto = { pattern: Pattern; blob: Blob; url: string; artwork?: string };
export type BundlePhoto = { designs: Pattern[]; blob: Blob; url: string };
type AiState = { generating: number; photo: AiPhoto | null; bundle: BundlePhoto | null };
let state: AiState = { generating: 0, photo: null, bundle: null };
const listeners = new Set<() => void>();
function update(next: Partial<AiState>) {
  state = { ...state, ...next };
  listeners.forEach(listener => listener());
}
export function subscribeAiMockup(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const aiMockupState = () => state;
// Stop cancels every AI photo and bundle photo in progress; a fresh controller serves the next request.
let controller = new AbortController();
export function stopAiMockups() {
  controller.abort();
  controller = new AbortController();
}
// A generation cut short by Stop, which is not an error to show.
export const isStopped = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

// `fresh` asks for a new photo (the panel's "Generate again"); the new one replaces the cached photo.
export function aiMockupJpeg(p: Pattern, { fresh = false, artwork, display = "auto" }: { fresh?: boolean; artwork?: string; display?: ListingDisplay } = {}): Promise<Blob> {
  let pending = fresh ? undefined : cache.get(p);
  if (!pending) {
    update({ generating: state.generating + 1 });
    const attempt: Promise<Blob> = generate(p, artwork, controller.signal, display).then(blob => {
      if (state.photo) URL.revokeObjectURL(state.photo.url);
      update({ photo: { pattern: p, blob, url: URL.createObjectURL(blob), artwork } });
      return blob;
    });
    pending = attempt;
    cache.set(p, attempt);
    // A failed attempt is forgotten so the next click or export tries again.
    attempt.catch(() => { if (cache.get(p) === attempt) cache.delete(p); }).finally(() => update({ generating: state.generating - 1 }));
  }
  return pending;
}

// Turns an uploaded image (a data URL) into stitches for an AI template: background removed, colours chosen
// automatically, 80 stitches wide, or auto-refined when it is lettering. Also returns the JPEG artwork the AI uses to
// keep the uploaded subject.
const UPLOAD_SETTINGS = { ...DEFAULT_SETTINGS, width: 80, colors: 20, autoColors: true, crop: true, removeBackground: true };
export async function patternFromImage(source: string, name: string) {
  const pixels = await loadImage(source), title = name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || "Cross stitch design";
  const analysis = analyzeArtwork(pixels);
  const design = analysis.text
    ? (await convertWithinBudget(pixels, refinedSettings(analysis, UPLOAD_SETTINGS), title, async (p, s, t) => convertPixels(p, s, t))).pattern
    : convertPixels(pixels, UPLOAD_SETTINGS, title);
  if (!design.cells.some(c => c >= 0)) throw new Error("No design was found in this image. Try one with a clear subject.");
  return { design, artwork: await jpegDataUrl(source, 1536, 0.92) };
}

// Bundle photo: every design of a multi-design listing in its own small hoop, in a grid, photographed as one flat lay.
// The reference is that grid drawn with the procedural hoop mockup; the chart is the same grid of flat charts.
function gridImage(designs: Pattern[], tile: (p: Pattern, size: number) => HTMLCanvasElement, background: string, size = 1536) {
  const { columns, rows } = bundleGrid(designs.length), cell = Math.floor(size / Math.max(columns, rows));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!, left = (size - cell * columns) / 2, top = (size - cell * rows) / 2;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, size, size);
  designs.forEach((p, i) => {
    const image = tile(p, cell), scale = Math.min((cell * 0.92) / image.width, (cell * 0.92) / image.height);
    const w = image.width * scale, h = image.height * scale;
    ctx.drawImage(image, left + (i % columns) * cell + (cell - w) / 2, top + Math.floor(i / columns) * cell + (cell - h) / 2, w, h);
  });
  return canvas;
}
const sameDesigns = (a: Pattern[], b: Pattern[]) => a.length === b.length && a.every((p, i) => p === b[i]);
let bundlePending: { designs: Pattern[]; promise: Promise<Blob> } | null = null;
// Reuses the photo (or the generation in flight) for the same designs unless `fresh` asks for a new one.
export function aiBundleJpeg(designs: Pattern[], { fresh = false } = {}): Promise<Blob> {
  if (!fresh && state.bundle && sameDesigns(state.bundle.designs, designs)) return Promise.resolve(state.bundle.blob);
  if (!fresh && bundlePending && sameDesigns(bundlePending.designs, designs)) return bundlePending.promise;
  update({ generating: state.generating + 1 });
  const counts = new Map<string, number>();
  for (const p of designs) for (const t of threadList(p)) counts.set(t, (counts.get(t) ?? 0) + 1);
  const promise = (async () => fetch("/api/mockup", {
    signal: controller.signal,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: await jsonBody({
      title: designs[0].title || "Cross stitch bundle",
      width: Math.max(...designs.map(p => p.width)),
      height: Math.max(...designs.map(p => p.height)),
      threads: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16).map(([t]) => t),
      bundle: designs.length,
      reference: gridImage(designs, (p, size) => renderMockup(p, "hoop-light", size), "#e9dfcf", 1024).toDataURL("image/jpeg", 0.9),
      chart: gridImage(designs, p => chartCanvas(p, 512), "#ffffff").toDataURL("image/png"),
      image: imageSettings(),
    }),
  }))().then(async response => {
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "The bundle photo could not be created. Please retry.");
    const blob = await resultBlob(response);
    if (state.bundle) URL.revokeObjectURL(state.bundle.url);
    update({ bundle: { designs, blob, url: URL.createObjectURL(blob) } });
    return blob;
  });
  bundlePending = { designs, promise };
  promise.catch(() => {}).finally(() => { if (bundlePending?.promise === promise) bundlePending = null; update({ generating: state.generating - 1 }); });
  return promise;
}
