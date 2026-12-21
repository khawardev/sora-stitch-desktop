// Custom mockup templates: one blank background (hoop, frame, flat lay), where the pattern goes in it (overlay), the
// part that must never be cropped out (subjectBox) and one stored crop per output ratio. All boxes are 0-1 shares of
// the original background. Shared by the MCP server and the browser, so both render the same image.
import { z } from "zod";

const share = z.number().min(0).max(1);
export const boxSchema = z.object({ x: share, y: share, width: share.positive(), height: share.positive() }).describe("Top-left x, y, width, height as 0-1 shares of the original background.");
export const overlaySchema = z.object({
  shape: z.enum(["circle", "rect"]), x: share.describe("Centre, share of background width."), y: share.describe("Centre, share of background height."),
  width: share.positive(), height: share.positive().describe("A circle must be round in pixels: height = width × backgroundWidth ÷ backgroundHeight."),
  rotation: z.number().min(-360).max(360).default(0).describe("Degrees."),
}).describe("Where the pattern goes: centre + size, 0-1 shares of the background.");
export const cropsSchema = z.record(z.string(), boxSchema).describe('Ratio ("W:H", any, e.g. "1:1", "9:16", "7:5") → crop box (top-left, 0-1 of the original background). Each crop\'s pixel shape must equal its ratio and keep ≥95% of subjectBox.');
export const ratioSchema = z.string().refine(r => r === "original" || parseRatio(r) !== null, 'A ratio is "W:H" (e.g. "1:1", "4:5", "9:16", "7:5") or "original".');
export const paddingSchema = z.number().min(0).max(0.4).describe("Empty space kept between the design and the overlay's edge, as a share of the overlay (default 0.06).");
export type Box = z.infer<typeof boxSchema>;
export type Overlay = z.infer<typeof overlaySchema>;
// Cross-stitch and embroidery templates are separate catalogs (own lists, own random history). Older templates have no
// kind and are cross-stitch.
export const TEMPLATE_KINDS = ["cross-stitch", "embroidery"] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];
export const kindOf = (t: { kind?: TemplateKind }): TemplateKind => t.kind ?? "cross-stitch";
export type MockupTemplate = {
  id: string; kind?: TemplateKind; name: string; backgroundImage: string; backgroundWidth: number; backgroundHeight: number;
  overlay: Overlay; subjectBox: Box; crops: Record<string, Box>; safeTop: number; safeBottom: number; padding?: number; createdAt: string;
};

// Ratio presets (sizes for the common ones). Any other "W:H" works too: it renders at `size` (default 2000) long edge.
export const TEMPLATE_RATIOS: Record<string, { label: string; width: number; height: number }> = {
  "1:1": { label: "Etsy listing", width: 2000, height: 2000 },
  "4:3": { label: "Instagram", width: 1600, height: 1200 },
  "4:5": { label: "Instagram portrait", width: 1600, height: 2000 },
  "9:16": { label: "TikTok, Reels, Pinterest vertical", width: 1080, height: 1920 },
  "2:3": { label: "Pinterest", width: 1000, height: 1500 },
  "3:2": { label: "Landscape", width: 1500, height: 1000 },
  "5:4": { label: "Landscape print", width: 2000, height: 1600 },
  original: { label: "Background's own shape", width: 0, height: 0 },
};
export type TemplateRatio = string;
export const TEMPLATE_PLATFORMS: Record<string, string[]> = { etsy: ["1:1"], instagram: ["4:3", "4:5", "1:1"], tiktok: ["9:16"], pinterest: ["9:16", "2:3"] };
// One image per platform (batch mockups): each platform's main ratio.
export const PLATFORM_MAIN_RATIO: Record<string, string> = { etsy: "1:1", instagram: "4:5", tiktok: "9:16", pinterest: "2:3" };
export const DEFAULT_PADDING = 0.06;
// The editor's starting ratios.
export const EDITOR_RATIOS = ["1:1", "4:3", "2:3", "9:16"] as const;
const SUBJECT_MIN = 0.95;

// "W:H" → W/H, or null. Between 1:5 and 5:1 so crops and canvases stay sensible.
export function parseRatio(ratio: string) {
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(ratio.trim());
  const value = m ? Number(m[1]) / Number(m[2]) : NaN;
  return value >= 0.2 && value <= 5 ? value : null;
}
const ratioValue = (ratio: string) => parseRatio(ratio) ?? 1;

// Requested ratios and platforms, unioned and in order, each with the platforms that asked for it; default 1:1.
// `main` takes one ratio per platform (its main one) instead of all of them.
export function resolveRatios(ratios: string[] = [], platforms: string[] = [], main = false) {
  const out = new Map<string, string[]>();
  for (const raw of ratios) {
    const r = raw.trim();
    if (r !== "original" && parseRatio(r) === null) throw new Error(`Unknown ratio "${r}". Use "W:H" such as 1:1, 4:5, 9:16 or 7:5, or "original".`);
    out.set(r, out.get(r) ?? []);
  }
  for (const p of platforms) {
    const list = main ? (PLATFORM_MAIN_RATIO[p] ? [PLATFORM_MAIN_RATIO[p]] : undefined) : TEMPLATE_PLATFORMS[p];
    if (!list) throw new Error(`Unknown platform "${p}". Use ${Object.keys(TEMPLATE_PLATFORMS).join(", ")}.`);
    for (const r of list) out.set(r, [...(out.get(r) ?? []), p]);
  }
  if (!out.size) out.set("1:1", []);
  return [...out].map(([ratio, from]) => ({ ratio, platform: from.join(", ") || undefined }));
}

// Output canvas for a ratio; `size` sets the long edge (presets keep their own size unless `size` is given).
export function outputSize(t: Pick<MockupTemplate, "backgroundWidth" | "backgroundHeight">, ratio: TemplateRatio, size?: number) {
  const preset = TEMPLATE_RATIOS[ratio], value = ratio === "original" ? t.backgroundWidth / t.backgroundHeight : ratioValue(ratio);
  const [w, h] = preset && ratio !== "original" ? [preset.width, preset.height] : value >= 1 ? [2000, 2000 / value] : [2000 * value, 2000];
  const scale = (size ?? Math.max(w, h)) / Math.max(w, h);
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

const inUnit = (b: Box, slack = 0.001) => b.width > 0 && b.height > 0 && b.x >= -slack && b.y >= -slack && b.x + b.width <= 1 + slack && b.y + b.height <= 1 + slack;
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

// How much of the subject a crop keeps, and how far each side cuts into it (shares of the background).
export function subjectCoverage(crop: Box, subject: Box) {
  const w = Math.max(0, Math.min(crop.x + crop.width, subject.x + subject.width) - Math.max(crop.x, subject.x));
  const h = Math.max(0, Math.min(crop.y + crop.height, subject.y + subject.height) - Math.max(crop.y, subject.y));
  const cut = {
    left: Math.max(0, crop.x - subject.x), right: Math.max(0, subject.x + subject.width - crop.x - crop.width),
    top: Math.max(0, crop.y - subject.y), bottom: Math.max(0, subject.y + subject.height - crop.y - crop.height),
  };
  return { share: (w * h) / (subject.width * subject.height), cut };
}

// Every problem with one ratio's crop, as messages; empty = it can be saved.
export function cropProblems(t: Pick<MockupTemplate, "backgroundWidth" | "backgroundHeight" | "subjectBox">, ratio: string, crop: Box) {
  const problems: string[] = [], want = parseRatio(ratio);
  if (want === null) return [`"${ratio}" is not a crop ratio. Use "W:H", e.g. 1:1, 4:5, 9:16.`];
  if (!inUnit(crop)) problems.push(`${ratio} crop must lie inside the background (x, y, width, height between 0 and 1).`);
  const aspect = (crop.width * t.backgroundWidth) / (crop.height * t.backgroundHeight);
  // 1% allows for whole-pixel rounding in the editor.
  if (Math.abs(aspect / want - 1) > 0.01) problems.push(`${ratio} crop is ${aspect.toFixed(3)}:1 in pixels, not ${want.toFixed(3)}:1. Height should be ${((crop.width * t.backgroundWidth) / want / t.backgroundHeight).toFixed(4)} for width ${crop.width}.`);
  const { share, cut } = subjectCoverage(crop, t.subjectBox);
  if (share < SUBJECT_MIN) {
    const sides = Object.entries(cut).filter(([, v]) => v > 0.0005).map(([side, v]) => `${side} by ${pct(v)} of the background`);
    problems.push(`${ratio} crop cuts the subject (keeps ${pct(share)}, needs ${pct(SUBJECT_MIN)}): ${sides.join(", ")}.`);
  }
  return problems;
}

// Throws one message listing everything wrong with a template's boxes.
export function validateTemplate(t: Pick<MockupTemplate, "backgroundWidth" | "backgroundHeight" | "overlay" | "subjectBox" | "crops">) {
  const problems: string[] = [], o = t.overlay;
  if (!(o.width > 0 && o.height > 0 && o.x - o.width / 2 >= -0.001 && o.y - o.height / 2 >= -0.001 && o.x + o.width / 2 <= 1.001 && o.y + o.height / 2 <= 1.001)) problems.push("overlay must lie inside the background: x/y are its centre, width/height > 0, all 0-1.");
  if (o.shape === "circle" && Math.abs((o.width * t.backgroundWidth) / (o.height * t.backgroundHeight) - 1) > 0.02) problems.push(`circle overlay must be round in pixels: height should be ${((o.width * t.backgroundWidth) / t.backgroundHeight).toFixed(4)} for width ${o.width}.`);
  if (!inUnit(t.subjectBox)) problems.push("subjectBox must lie inside the background (top-left x, y, width, height, 0-1).");
  if (!t.crops["1:1"]) problems.push('crops must include "1:1".');
  for (const [ratio, crop] of Object.entries(t.crops)) problems.push(...cropProblems(t, ratio, crop));
  if (problems.length) throw new Error(problems.join("\n"));
}

// A well-framed crop for a ratio: the subject plus a 6% margin (for 9:16, kept clear of the top/bottom safe zones),
// centred on the subject, as large as needed but never past the background. Used for auto crops and missing ratios.
export function deriveCrop(t: Pick<MockupTemplate, "backgroundWidth" | "backgroundHeight" | "subjectBox"> & { safeTop?: number; safeBottom?: number }, ratio: TemplateRatio, margin = 0.06): Box {
  if (ratio === "original") return { x: 0, y: 0, width: 1, height: 1 };
  const W = t.backgroundWidth, H = t.backgroundHeight, s = t.subjectBox, want = ratioValue(ratio);
  const safe = ratio === "9:16" ? Math.min(0.8, (t.safeTop ?? 0.12) + (t.safeBottom ?? 0.12)) : 0;
  // Pixel size of the smallest crop that holds the subject with its margin, then capped to the background.
  const needW = s.width * W * (1 + 2 * margin), needH = Math.max(s.height * H * (1 + 2 * margin), safe ? (s.height * H) / (1 - safe) : 0);
  let pw = Math.max(needW, needH * want), ph = pw / want;
  if (pw > W) { pw = W; ph = pw / want; }
  if (ph > H) { ph = H; pw = ph * want; }
  const width = pw / W, height = ph / H, clamp = (v: number, size: number) => Math.min(1 - size, Math.max(0, v));
  return { x: clamp(s.x + s.width / 2 - width / 2, width), y: clamp(s.y + s.height / 2 - height / 2, height), width, height };
}

// Crops for several ratios at once (auto setup): the ones that keep the subject, and why the others cannot.
export function autoCrops(t: Pick<MockupTemplate, "backgroundWidth" | "backgroundHeight" | "subjectBox"> & { safeTop?: number; safeBottom?: number }, ratios: string[]) {
  const crops: Record<string, Box> = {}, skipped: Record<string, string> = {};
  for (const r of ratios) {
    const crop = deriveCrop(t, r), problems = cropProblems(t, r, crop);
    if (problems.length) skipped[r] = problems.join(" "); else crops[r] = crop;
  }
  return { crops, skipped };
}

// The crop a render uses: the stored one, or a derived one flagged as such.
export function cropFor(t: MockupTemplate, ratio: TemplateRatio) {
  if (ratio === "original") return { crop: { x: 0, y: 0, width: 1, height: 1 }, derived: false };
  return t.crops[ratio] ? { crop: t.crops[ratio], derived: false } : { crop: deriveCrop(t, ratio), derived: true };
}

// Where the overlay lands inside a crop, as shares of the crop (centre + size).
export function overlayInCrop(o: Overlay, crop: Box) {
  return { x: (o.x - crop.x) / crop.width, y: (o.y - crop.y) / crop.height, width: o.width / crop.width, height: o.height / crop.height };
}

// Warnings for a vertical output whose subject or pattern sits in the top/bottom UI zones.
export function safeZoneWarnings(t: MockupTemplate, ratio: TemplateRatio, crop: Box) {
  if (ratio !== "9:16") return [];
  const warnings: string[] = [], o = overlayInCrop(t.overlay, crop);
  const subjectTop = (t.subjectBox.y - crop.y) / crop.height, subjectBottom = (t.subjectBox.y + t.subjectBox.height - crop.y) / crop.height;
  if (o.y - o.height / 2 < t.safeTop || o.y + o.height / 2 > 1 - t.safeBottom) warnings.push(`The pattern reaches into the ${pct(t.safeTop)} top / ${pct(t.safeBottom)} bottom safe zones of this 9:16 crop.`);
  else if (subjectTop < t.safeTop || subjectBottom > 1 - t.safeBottom) warnings.push(`The subject reaches into the ${pct(t.safeTop)} top / ${pct(t.safeBottom)} bottom safe zones of this 9:16 crop (the pattern itself is clear).`);
  return warnings;
}

// Templates for `count` designs, at random, never one used in the last `window` picks while another is free; when
// every template was used recently, the one used longest ago goes first. Returns the picks and the new history.
export function chooseTemplates(pool: string[], recent: string[], count: number, window = 10, random = Math.random) {
  const picks: string[] = [];
  let history = recent.filter(id => pool.includes(id));
  for (let i = 0; i < count && pool.length; i++) {
    const fresh = pool.filter(id => !history.includes(id));
    const pick = fresh.length ? fresh[Math.floor(random() * fresh.length)] : history[0];
    picks.push(pick);
    history = [...history.filter(id => id !== pick), pick].slice(-window);
  }
  return { picks, history };
}

type Drawable = CanvasImageSource & { width: number; height: number };
// How far the design's stitches reach from its centre, in its own pixels, so a round overlay can hold the whole
// design as large as possible (corners of a transparent preview are often empty). Falls back to half the diagonal.
export function designRadius(art: Drawable) {
  try {
    const scale = Math.min(1, 400 / Math.max(art.width, art.height)), w = Math.max(1, Math.round(art.width * scale)), h = Math.max(1, Math.round(art.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(art, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    let max = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 24) max = Math.max(max, Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2));
    return max ? (max + 1) / scale : Math.hypot(art.width, art.height) / 2;
  } catch { return Math.hypot(art.width, art.height) / 2; }
}

// Crops the background to `crop`, scales it to the output canvas, then places `art` (the stitched preview) inside the
// transformed overlay: fitted without stretching (a circle holds the whole design by its stitched radius), with the
// template's padding, centred, rotated and clipped to the shape. Because the crop has the output's shape, a circle
// stays a circle. Pass `radius` (designRadius) when rendering many images of one design.
export function renderTemplateMockup(background: Drawable, art: Drawable, t: MockupTemplate, crop: Box, width: number, height: number, radius = designRadius(art)): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d")!, bw = background.width, bh = background.height;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(background, crop.x * bw, crop.y * bh, crop.width * bw, crop.height * bh, 0, 0, width, height);
  const o = overlayInCrop(t.overlay, crop), ow = o.width * width, oh = o.height * height, room = 1 - 2 * (t.padding ?? DEFAULT_PADDING);
  ctx.save();
  ctx.translate(o.x * width, o.y * height);
  ctx.rotate((t.overlay.rotation * Math.PI) / 180);
  ctx.beginPath();
  if (t.overlay.shape === "circle") ctx.arc(0, 0, Math.min(ow, oh) / 2, 0, Math.PI * 2);
  else ctx.rect(-ow / 2, -oh / 2, ow, oh);
  ctx.clip();
  const scale = room * (t.overlay.shape === "circle" ? Math.min(ow, oh) / 2 / radius : Math.min(ow / art.width, oh / art.height));
  // Embroidery thread sits on top of the fabric: a soft shadow under the design reads as raised stitching.
  if (kindOf(t) === "embroidery") { const s = Math.max(1, Math.min(ow, oh) / 300); ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 2 * s; ctx.shadowOffsetX = s; ctx.shadowOffsetY = 1.5 * s; }
  ctx.drawImage(art, -art.width * scale / 2, -art.height * scale / 2, art.width * scale, art.height * scale);
  ctx.restore();
  return canvas;
}
