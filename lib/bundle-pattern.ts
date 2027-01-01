// The cross stitch bundle page: its saved project, the finished sizes it offers and how buyer files are split into zips.
import { transaction, type KdpEditorDraft } from "./kdp-project";
import { EDITOR_SETTINGS, FINISHED_SIZES, FRAME_PRESETS, displayDesignInches, fitCanvas, type ConversionSettings, type Pattern, type PixelBuffer } from "./types";
import { photoImportSettings } from "./auto-refine";
import { DEFAULT_PDF_SETTINGS, type PickedDisplay } from "./pdf-settings";
import { safeFilename, trimPattern } from "./pattern";
import type { ZipEntry } from "./zip";

// `width` (stitches) replaces the size for matching sets, which arrive with their own small size.
export type BundleSettings = { size: string; colors: number; width?: number } & Pick<ConversionSettings, "sampling" | "colorDistance" | "dithering" | "blends" | "blendStrands">;
// What a new bundle and a new custom order start from, on the pages and in the MCP.
export const BUNDLE_DEFAULTS = { size: "hoop-5x5", colors: 16, sampling: "artwork" } satisfies BundleSettings;
export const ORDER_DEFAULTS = { size: "frame-5x7", colors: 24 } satisfies BundleSettings;
// `named`: the title was typed by the user or written by AI. Packaging names every other design (its title is a file name).
export type BundleDesign = {
  id: string; src: string; title: string; named: boolean; settings: BundleSettings; status: "queued" | "done" | "error";
  // Settings picked for this design alone (custom orders); the page's settings never replace them.
  own?: { size?: string; colors?: number };
  pattern?: Pattern; error?: string; edited?: boolean; editorSettings?: ConversionSettings; draft?: KdpEditorDraft;
};
// `autoNameFor`: set when AI wrote the name, to the design titles it was written from. A typed name has none and is kept.
// `coverText`: the cover's heading once edited. `coverCount`: the artworks AI counted in the cover photo, used while there are no designs.
export type BundleProject = { name: string; autoNameFor?: string; coverText?: string; coverCount?: number; defaults: BundleSettings; designs: BundleDesign[]; cover: string | null; photos: { id: string; src: string }[] };

// The first photo is always the 3:4 cover; the rest follow their own shape (photoRatio).
export const withCover = (p: BundleProject): BundleProject => p.cover || !p.photos.length ? p : { ...p, cover: p.photos[0].src, photos: p.photos.slice(1) };

// Height / width a listing photo is made in: tall photos (3:4, 4:5, 2:3) become 3:4, all others 1:1.
export const photoRatio = (width: number, height: number) => height / width >= 1.2 ? 4 / 3 : 1;

// Moves a photo to another place in the listing order. Place 0 is the cover, so whatever lands there becomes it.
export function movePhoto(p: BundleProject, from: number, to: number): BundleProject {
  if (!p.cover) return p;
  const list = [{ id: "", src: p.cover }, ...p.photos], last = list.length - 1;
  if (from === to || from < 0 || to < 0 || from > last || to > last) return p;
  list.splice(to, 0, ...list.splice(from, 1));
  return { ...p, cover: list[0].src, photos: list.slice(1).map(x => x.id ? x : { ...x, id: crypto.randomUUID() }) };
}

// The cover's text until it is edited: how many designs, the bundle's name and the chart size (the largest when they differ).
export function coverHeading(count: number, name: string, patterns: Pattern[]) {
  const sizes = patterns.map(p => p.canvas ?? trimPattern(p)), w = Math.max(...sizes.map(s => s.width)), h = Math.max(...sizes.map(s => s.height));
  const size = sizes.length ? `\n${sizes.every(s => s.width === w && s.height === h) ? "" : "Up to "}${w} x ${h} stitches` : "";
  return `${count ? `${count} ● ` : ""}${name.trim() || "Cross stitch patterns"}${size}`.toUpperCase();
}
// The number on the cover: the designs, or the artworks in the cover photo while there are none (0 = not known).
export const shownCount = (p: BundleProject) => p.designs.length || p.coverCount || 0;
// An edited cover text keeps counting the designs: its first number follows the count when it was the count until now (`was`),
// or stands before "●" and no count was known. Any other number (a typed one, "12 Days of Christmas") is left alone, and it never becomes 0.
export const countCover = (text: string, count: number, was: number) => !count ? text :
  text.replace(/^(\s*)(\d+)(?=(\s*●)?)/, (all, space, number, dot) => Number(number) === was || (dot && !was) ? `${space}${count}` : all);
// The typed heading as drawn: capitals, without blank lines (each line moves the photo down).
export const typedHeading = (text: string) => text.split("\n").map(l => l.trim()).filter(Boolean).join("\n").toUpperCase();

export type BundleKey = "cross-stitch-bundle" | "cross-stitch-custom-order";
export const loadBundle = (key: BundleKey) => transaction<BundleProject | undefined>("readonly", s => s.get(key));
export const saveBundle = (project: BundleProject, key: BundleKey) => transaction("readwrite", s => s.put(project, key));

export type BundleSize = { id: string; label: string; width: number; height: number; display?: PickedDisplay };
export const BUNDLE_SIZES: BundleSize[] = [
  ...Object.entries(FINISHED_SIZES).map(([id, [width, height]]) => ({ id, label: `${width} × ${height} in design`, width, height })),
  ...FRAME_PRESETS.map(f => ({
    id: `${f.kind}-${f.width}x${f.height}`, label: f.kind === "hoop" ? `Fits a ${f.width} in hoop` : `Fits a ${f.label} in frame`,
    ...displayDesignInches(f.kind, f.width, f.height), display: { kind: f.kind, width: f.width, height: f.height },
  })),
];

// A size typed in inches is stored as "custom-7x5" (width × height).
export const customSize = (width: number, height: number) => `custom-${width}x${height}`;
export function bundleSize(id: string): BundleSize {
  const m = /^custom-([\d.]+)x([\d.]+)$/.exec(id);
  if (m) return { id, label: `${m[1]} × ${m[2]} in design`, width: Number(m[1]), height: Number(m[2]) };
  return BUNDLE_SIZES.find(s => s.id === id) ?? BUNDLE_SIZES[0];
}

// How a design's artwork is converted with its settings, on the page and in the MCP.
export function bundleConversion(pixels: PixelBuffer, settings: BundleSettings): ConversionSettings {
  const size = bundleSize(settings.size), canvas = settings.width ? { width: settings.width } : fitCanvas(Math.floor(size.width * 14), Math.floor(size.height * 14));
  const { colors, sampling = "auto", colorDistance = "oklab", dithering = "none", blends, blendStrands } = settings;
  return { ...photoImportSettings(pixels, { ...EDITOR_SETTINGS, colors, sampling, colorDistance, dithering, blends, blendStrands }), autoColors: false, ...canvas };
}
// A design sized for a hoop or frame names it on its PDF cover.
export function withDisplay(pattern: Pattern, settings: BundleSettings): Pattern {
  const { display } = bundleSize(settings.size);
  return display && !settings.width ? { ...pattern, pdfSettings: { ...DEFAULT_PDF_SETTINGS, display } } : pattern;
}

export const DEFAULT_PATTERN_NAME = "Cross stitch pattern";
// File names for the designs' titles: two designs with the same name get "-2", so neither PDF replaces the other.
export function uniqueSlugs(titles: string[]): string[] {
  const used = new Set<string>();
  return titles.map(title => {
    const base = safeFilename(title);
    let slug = base;
    for (let i = 2; used.has(slug); i++) slug = `${base}-${i}`;
    used.add(slug);
    return slug;
  });
}

// Etsy takes files of up to 20 MB and 5 per listing. Kept a little under, so the zip's own headers never tip it over.
export const MAX_ZIP_BYTES = 19_500_000, ETSY_MAX_FILES = 5;
// Buyer files (one list per design) → the contents of each zip: at least two zips, more only when the size needs it, in
// design order and as even as possible. A design's PDFs stay together unless the pair alone is over the limit.
export function splitDeliverables(designs: ZipEntry[][], limit = MAX_ZIP_BYTES): ZipEntry[][] {
  const bytes = (files: ZipEntry[]) => files.reduce((sum, f) => sum + f.data.length, 0);
  const units = designs.some(d => bytes(d) > limit) ? designs.flat().map(f => [f]) : designs;
  const big = units.find(u => bytes(u) > limit);
  if (big) throw new Error(`${big[0].name} is over 20 MB on its own. Make that design smaller and package again.`);
  // Fills zips in order, starting a new one when the next unit would pass `cap`.
  const fill = (cap: number) => {
    const zips: ZipEntry[][] = [];
    for (const unit of units) {
      const last = zips.at(-1);
      if (last && bytes(last) + bytes(unit) <= cap) last.push(...unit); else zips.push([...unit]);
    }
    return zips;
  };
  // The smallest cap that still needs no more than `count` zips gives the most even split.
  const count = Math.max(2, fill(limit).length);
  let low = Math.max(0, ...units.map(bytes)), high = Math.max(low, limit);
  while (low < high) { const mid = Math.floor((low + high) / 2); if (fill(mid).length <= count) high = mid; else low = mid + 1; }
  return fill(low);
}
