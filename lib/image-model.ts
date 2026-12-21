// The image model and quality used for every generated image (artwork, listing photos, AI templates and bundles).
// The choice is global: it is kept in this browser and sent with each request; the server checks it against this
// list and falls back to its own environment setting when nothing is chosen.
export const IMAGE_MODELS = [
  { id: "gpt-image-2.5-sunburst", label: "GPT Image 2.5 Sunburst", note: "Finest detail, transparent artwork" },
  { id: "gpt-image-2.5-flare", label: "GPT Image 2.5 Flare", note: "Fast, transparent artwork" },
  { id: "gpt-image-2", label: "GPT Image 2", note: "Best detail, highest cost" },
  { id: "gpt-image-1.5", label: "GPT Image 1.5", note: "Great quality" },
  { id: "gpt-image-1", label: "GPT Image 1", note: "Good quality" },
  { id: "gpt-image-1-mini", label: "GPT Image 1 mini", note: "Cheapest, fastest" },
] as const;
export const IMAGE_QUALITIES = [
  { id: "high", label: "High" },
  { id: "medium", label: "Medium" },
  { id: "low", label: "Low (draft)" },
] as const;
export type ImageModel = (typeof IMAGE_MODELS)[number]["id"];
export type ImageQuality = (typeof IMAGE_QUALITIES)[number]["id"];
// An empty model means "the server's default for that feature".
export type ImageModelSettings = { model: ImageModel | ""; quality: ImageQuality };
export const DEFAULT_IMAGE_SETTINGS: ImageModelSettings = { model: "", quality: "high" };

export function parseImageSettings(value: unknown): ImageModelSettings {
  const v = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const model = IMAGE_MODELS.find(m => m.id === v.model)?.id ?? "";
  const quality = IMAGE_QUALITIES.find(q => q.id === v.quality)?.id ?? "high";
  return { model, quality };
}

// Browser side: the saved choice, shared by every page through useSyncExternalStore.
const KEY = "sorastitch-image-model-v1";
const listeners = new Set<() => void>();
let cached: ImageModelSettings | null = null;
export function imageSettings(): ImageModelSettings {
  if (cached) return cached;
  if (typeof localStorage === "undefined") return DEFAULT_IMAGE_SETTINGS;
  try { cached = parseImageSettings(JSON.parse(localStorage.getItem(KEY) || "{}")); }
  catch { cached = DEFAULT_IMAGE_SETTINGS; }
  return cached;
}
export const serverImageSettings = () => DEFAULT_IMAGE_SETTINGS;
export function saveImageSettings(next: ImageModelSettings) {
  cached = parseImageSettings(next);
  try { localStorage.setItem(KEY, JSON.stringify(cached)); } catch { /* the choice still applies until the page closes */ }
  listeners.forEach(listener => listener());
}
export function subscribeImageSettings(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
