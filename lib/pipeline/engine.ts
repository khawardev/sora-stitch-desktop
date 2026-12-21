// Runs the five steps with one cached result per step, so a settings change only recomputes what it affects:
// source / background removal → 1+2 · size, fit, filter → 3 · colour count, catalogue, locked → 4 · anything → 5.
import { removeEdgeBackground } from "../pattern";
import { MAX_HEIGHT, MAX_WIDTH, type ConversionSettings, type Pattern, type PixelBuffer, type Thread } from "../types";
import { DMC_STANDARD, findUsedThreads, initializeImage, mapToPalette, reducePalette, resizeToGrid, type DmcThread } from "./steps";

function memo<T>() {
  let key: string | null = null, value: T;
  return (k: string, compute: () => T): T => { if (k !== key) { value = compute(); key = k; } return value; };
}

// Where the resized image sits on the width × height canvas: the whole canvas (auto height, "stretch"), centred inside
// it ("fit", the rest unstitched) or covering it, cropped at cropX/cropY ("fill").
export function contentBox(w: number, h: number, s: Pick<ConversionSettings, "width" | "height" | "fit" | "cropX" | "cropY">) {
  const width = s.width, height = s.height ?? Math.max(1, Math.round(width * h / w));
  if (s.height === undefined || s.fit === "stretch") return { width, height, box: { x: 0, y: 0, width, height } };
  const fill = s.fit === "fill", k = fill ? Math.max(width / w, height / h) : Math.min(width / w, height / h);
  const bw = Math.max(1, Math.round(w * k)), bh = Math.max(1, Math.round(h * k));
  const fx = fill ? Math.max(0, Math.min(1, s.cropX ?? 0.5)) : 0.5, fy = fill ? Math.max(0, Math.min(1, s.cropY ?? 0.5)) : 0.5;
  return { width, height, box: { x: Math.round((width - bw) * fx), y: Math.round((height - bh) * fy), width: bw, height: bh } };
}

export function createPipeline() {
  const step1 = memo<PixelBuffer>(), step2 = memo<ReturnType<typeof findUsedThreads>>(), step3 = memo<PixelBuffer>(), step4 = memo<DmcThread[]>(), step5 = memo<Int32Array>();
  // `source` identifies the pixels (same value = same image), so the caller decides when an upload or crop is new.
  return function convert(pixels: PixelBuffer, source: string, settings: ConversionSettings, title = "Untitled pattern", progress?: (stage: string) => void): Pattern {
    if (!Number.isInteger(settings.width) || settings.width < 12 || settings.width > MAX_WIDTH) throw new Error(`Choose a width between 12 and ${MAX_WIDTH} stitches.`);
    if (settings.height !== undefined && (!Number.isInteger(settings.height) || settings.height < 12 || settings.height > MAX_HEIGHT)) throw new Error(`Choose a height between 12 and ${MAX_HEIGHT} stitches.`);
    if (!Number.isInteger(settings.colors) || settings.colors < 1 || settings.colors > 150) throw new Error("Choose between 1 and 150 thread colours.");
    const k1 = `${source}|${Boolean(settings.removeBackground)}`;
    const excluded = new Set(settings.excludedColors ?? []), inventory = settings.inventory?.length ? new Set(settings.inventory) : null;
    const catalog = DMC_STANDARD.filter(t => !excluded.has(t.code) && (!inventory || inventory.has(t.code)));
    if (!catalog.length) throw new Error("No threads are available. Allow more threads or clear the excluded colours.");
    const k2 = `${k1}|${catalog.map(t => t.code).join(",")}`;
    progress?.("Cleaning image");
    const initialized = step1(k1, () => initializeImage(settings.removeBackground ? removeEdgeBackground(pixels) : pixels));
    if (!initialized.width || !initialized.data.some((v, i) => i % 4 === 3 && v >= 128)) throw new Error("This image is empty or fully transparent. Choose an image with visible artwork.");
    progress?.("Finding threads");
    const used = step2(k2, () => findUsedThreads(initialized, catalog));
    const { width, height, box } = contentBox(initialized.width, initialized.height, settings);
    if (height > MAX_HEIGHT) throw new Error(`This image is very tall. Reduce stitch width or crop it before importing (maximum height: ${MAX_HEIGHT} stitches).`);
    const filter = settings.resizeFilter ?? "Lanczos", k3 = `${k1}|${box.width}x${box.height}|${filter}`;
    progress?.("Resizing");
    const resized = step3(k3, () => resizeToGrid(initialized, box.width, box.height, filter));
    const k4 = `${k2}|${settings.colors}|${(settings.lockedColors ?? []).join(",")}`;
    progress?.("Choosing threads");
    const palette = step4(k4, () => {
      const chosen = reducePalette(initialized, used, catalog, settings.colors);
      // Locked threads are always in the key, on top of the requested count (as in the classic engine).
      for (const code of settings.lockedColors ?? []) { const t = catalog.find(t => t.code === code); if (t && !chosen.includes(t)) chosen.push(t); }
      return chosen;
    });
    if (!palette.length) throw new Error("No stitches survived conversion. Choose an image with visible artwork.");
    const distance = settings.paletteDistance ?? "euclidean-bt709", dithering = settings.ditherAlgorithm ?? "floyd-steinberg";
    progress?.("Matching stitches");
    const mapped = step5(`${k3}|${k4}|${distance}|${dithering}`, () => mapToPalette(resized, palette, distance, dithering));
    // Place the resized grid on the canvas (fit pads with unstitched squares, fill crops).
    let cells: number[] = new Array(width * height).fill(-1);
    for (let y = 0; y < box.height; y++) for (let x = 0; x < box.width; x++) {
      const cx = x + box.x, cy = y + box.y;
      if (cx >= 0 && cy >= 0 && cx < width && cy < height) cells[cy * width + cx] = mapped[y * box.width + x];
    }
    const threads: Thread[] = palette.map(({ lab: _lab, ...t }) => t);
    // Key: threads with stitches, plus locked ones even when no stitch landed on them.
    const usedIdx = new Set(cells.filter(c => c >= 0));
    const keep = threads.map((_, i) => i).filter(i => usedIdx.has(i) || settings.lockedColors?.includes(threads[i].code)), index = new Map(keep.map((old, i) => [old, i]));
    return { version: 1, title, width, height, cells: cells.map(c => (c < 0 ? -1 : index.get(c)!)), palette: keep.map(i => threads[i]), fabricCount: 14, strands: 2, notes: "", testStitched: false, canvas: { left: 0, top: 0, width, height } };
  };
}
