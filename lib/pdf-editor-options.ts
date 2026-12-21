export const PDF_EDITOR_MAX_BYTES = 200 * 1024 * 1024;
export const PDF_EDITOR_MAX_PAGES = 300;

// Fractions of the visible, rotated CropBox, measured from its top left.
export type PdfRegion = { x: number; y: number; width: number; height: number };
export type PdfEditOptions = {
  regions: PdfRegion[];
  scope: "all" | "page";
  page: number;
  removeLinks: boolean;
  annotations: "keep" | "comments" | "all";
  cleanMetadata: boolean;
  flattenForms: boolean;
  redactImages: boolean;
};
export type PdfScan = { pages: number; links: number; annotations: number; fields: number; externalActions: number; hasMetadata: boolean; mixedSizes: boolean };
export const DEFAULT_PDF_OPTIONS: PdfEditOptions = {
  regions: [], scope: "all", page: 1, removeLinks: true, annotations: "keep",
  cleanMetadata: false, flattenForms: false, redactImages: false,
};

export function parsePdfOptions(value: unknown): PdfEditOptions {
  if (!value || typeof value !== "object") throw new Error("Invalid editing options.");
  const input = value as Record<string, unknown>;
  if (!Array.isArray(input.regions) || input.regions.length > 50) throw new Error("Select up to 50 removal areas.");
  for (const region of input.regions) {
    if (!region || typeof region !== "object") throw new Error("Invalid removal area.");
    const { x, y, width, height } = region as PdfRegion;
    if (![x, y, width, height].every(n => typeof n === "number" && Number.isFinite(n)) || x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 1.000001 || y + height > 1.000001) throw new Error("Removal areas must fit inside the page.");
  }
  if (input.scope !== "all" && input.scope !== "page") throw new Error("Invalid page selection.");
  if (!Number.isInteger(input.page) || Number(input.page) < 1) throw new Error("Invalid page number.");
  if (!["keep", "comments", "all"].includes(String(input.annotations))) throw new Error("Invalid annotation filter.");
  for (const key of ["removeLinks", "cleanMetadata", "flattenForms", "redactImages"]) {
    if (typeof input[key] !== "boolean") throw new Error("Invalid cleanup options.");
  }
  return input as unknown as PdfEditOptions;
}
