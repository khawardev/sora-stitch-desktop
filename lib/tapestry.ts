import type { PixelBuffer } from "./types";
import { deltaE00, rgbToLab, type Lab } from "./pattern";
import { otsu } from "./filet";
import { weightedKMeans } from "./quantize";

// Tapestry crochet: single crochet worked with several colours, carrying the unused colours inside the stitches.
// The chart is a colour grid; every square is one sc. Worked flat (default, as in the reference patterns): Row 1 is a
// right-side row read right to left, Row 2 a wrong-side row read left to right, and so on. Worked in the round: every
// round is a right-side round read right to left.
export type Yarn = { name: string; hex: string; yarn: string };
export type TapestryGauge = { yarn: string; hook: string; stitchesPerInch: number; rowsPerInch: number };
export type Worked = "flat" | "round";
// cells: palette indices, row-major from the TOP of the chart.
export type TapestryPattern = { format: "sorastitch-tapestry"; version: 1; title: string; width: number; height: number; cells: number[]; palette: Yarn[]; gauge: TapestryGauge; worked: Worked; notes: string; preset?: TapestryPresetId;
  titleSource?: "upload" | "manual" | "generated";
  // The border preset on the chart: rows/columns it added per side and the background stitches it painted inside the
  // design area (indices in the unbordered chart), so it can be removed or swapped at any time, even after a reload.
  frame?: { style: FrameStyle; grow: number; painted: number[] } };
export const MAX_STITCHES = 400, MAX_COLOURS = 12;

// Single-crochet tapestry gauges (approximate; the pattern tells the maker to swatch). Stitches are a little wider
// than tall, so there are more rows than stitches per inch. Hooks carry a US size only where the standard table has an
// exact match (3.5 mm = E-4, 5.0 mm = H-8); 2.5 mm and 3.0 mm have none.
export const YARNS = [
  { id: "fingering", yarn: "Fingering / 8-4 cotton", hook: "2.5 mm", stitchesPerInch: 6.5, rowsPerInch: 7 },
  { id: "sport", yarn: "Sport / 8-6 cotton", hook: "3.0 mm", stitchesPerInch: 5.5, rowsPerInch: 6 },
  { id: "dk", yarn: "DK cotton", hook: "3.5 mm (US E-4)", stitchesPerInch: 4.5, rowsPerInch: 5 },
  { id: "worsted", yarn: "Worsted / aran yarn", hook: "5.0 mm (US H-8)", stitchesPerInch: 3.5, rowsPerInch: 4 },
] as const;
export const yarnPreset = (id: string): TapestryGauge => { const y = YARNS.find(y => y.id === id) ?? YARNS[0]; return { yarn: y.yarn, hook: y.hook, stitchesPerInch: y.stitchesPerInch, rowsPerInch: y.rowsPerInch }; };
export const DEFAULT_TAPESTRY_GAUGE = yarnPreset("fingering");

// ---------- project presets ----------
// A format sets the panel shape, chart width, two-colour palette and conversion settings together. Rows come from the
// gauge so the FINISHED panel (not the chart grid) has the target proportions.
export type TapestryPresetId = "wall-hanging" | "compact-wall-hanging" | "tall-banner" | "square";
// margin: blank space on every side when "Fit artwork within margins" is on, as a fraction of the panel width.
export type TapestryPreset = { id: TapestryPresetId; label: string; blurb: string; canvas: { width: number; height: number }; ratio: { width: number; height: number }; width: number; margin: number; composition: string };
export const TAPESTRY_PRESETS: TapestryPreset[] = [
  { id: "wall-hanging", label: "Wall Hanging", blurb: "Compact rectangular panel with a large central design.", canvas: { width: 1200, height: 1600 }, ratio: { width: 3, height: 4 }, width: 80, margin: 0.1, composition: "One large, compact subject centred in the panel, filling most of it, with an even white margin all round." },
  { id: "tall-banner", label: "Tall Banner", blurb: "Long, narrow panel with a vertical design.", canvas: { width: 1000, height: 3000 }, ratio: { width: 1, height: 3 }, width: 60, margin: 0.1, composition: "One elongated vertical subject, or up to three motifs stacked top to bottom, running down the centre of the panel with an even white margin all round." },
  { id: "square", label: "Square", blurb: "Square panel with a large central design.", canvas: { width: 1600, height: 1600 }, ratio: { width: 1, height: 1 }, width: 80, margin: 0.1, composition: "One large, compact subject centred in the square panel, filling most of it, with an even white margin all round." },
];
// Kept only to reopen existing 4:5 drafts; new uploads and format choices use the presets above.
const LEGACY_COMPACT_PRESET: TapestryPreset = { id: "compact-wall-hanging", label: "Compact Wall Hanging", blurb: "Shorter rectangular panel with a large central design.", canvas: { width: 1200, height: 1500 }, ratio: { width: 4, height: 5 }, width: 80, margin: 0.1, composition: "One large, compact subject centred in the panel, filling most of it, with an even white margin all round." };
export const getPreset = (id: unknown) => TAPESTRY_PRESETS.find(p => p.id === id) ?? (id === LEGACY_COMPACT_PRESET.id ? LEGACY_COMPACT_PRESET : undefined);
// Compare proportions rather than pixel counts, so resized artwork selects the same format.
export function closestTapestryPreset(image: Pick<PixelBuffer, "width" | "height">): TapestryPreset {
  const aspect = image.width / image.height;
  const distance = (p: TapestryPreset) => Math.abs(Math.log(aspect / (p.ratio.width / p.ratio.height)));
  return TAPESTRY_PRESETS.reduce((best, p) => distance(p) < distance(best) ? p : best);
}
export const PRESET_YARN = "Hobbii Friends Cotton 8/4";
// Index 0 = dark foreground, 1 = light background (the two-colour conversion's order).
export const PRESET_PALETTE: Yarn[] = [{ name: "Black", hex: "#000000", yarn: `${PRESET_YARN} - 124 Black` }, { name: "White", hex: "#ffffff", yarn: `${PRESET_YARN} - 01 White` }];
// shortcut: planning gauge is the existing fingering / 8-4 cotton estimate, not a swatch of this yarn; swatch to confirm.
export const presetGauge = (): TapestryGauge => ({ ...yarnPreset("fingering"), yarn: PRESET_YARN, hook: "2.5 mm" });
export const presetRows = (width: number, ratio: TapestryPreset["ratio"], g: Pick<TapestryGauge, "stitchesPerInch" | "rowsPerInch">) => clamp(width * ratio.height / ratio.width * g.rowsPerInch / g.stitchesPerInch);
// margins: fit the design (trimmed to its own edges) inside the preset's blank margin; off = the picture as drawn.
export type PresetConv = { width: number; colours: number; cleanup: boolean; crop: boolean; margins: boolean };
export const presetConv = (pr: TapestryPreset): PresetConv => ({ width: pr.width, colours: 2, cleanup: true, crop: false, margins: false });
// How many distinct colours the artwork really uses (2 to MAX_COLOURS): opaque pixels binned, then bins grouped greedily
// (most used first) into colours at least ~48 RGB apart; a colour counts when it covers at least 2% of the picture, so
// anti-aliased edges and noise are ignored. Photos simply hit the cap.
export function artworkColours(px: PixelBuffer): number {
  const bins = new Map<number, number>(), step = Math.max(1, Math.floor(px.width * px.height / 40000));
  let total = 0;
  for (let i = 0; i < px.width * px.height; i += step) {
    const o = i * 4; if (px.data[o + 3] < 128) continue;
    const key = (px.data[o] >> 3) << 10 | (px.data[o + 1] >> 3) << 5 | px.data[o + 2] >> 3;
    bins.set(key, (bins.get(key) ?? 0) + 1); total++;
  }
  const centres: { rgb: number[]; n: number }[] = [];
  for (const [key, n] of [...bins].sort((a, b) => b[1] - a[1])) {
    const rgb = [key >> 10 & 31, key >> 5 & 31, key & 31].map(v => v * 8 + 4);
    const near = centres.find(c => Math.hypot(c.rgb[0] - rgb[0], c.rgb[1] - rgb[1], c.rgb[2] - rgb[2]) < 48);
    if (near) near.n += n; else centres.push({ rgb, n });
  }
  return Math.max(2, Math.min(MAX_COLOURS, centres.filter(c => c.n >= total * 0.02).length));
}
// Conversion options for a chart in this format: fixed rows from the gauge, picture padded (never stretched or cropped).
export function presetConvert(pr: TapestryPreset, c: PresetConv, g: TapestryGauge): TapestryConvert {
  return { width: c.width, height: presetRows(c.width, pr.ratio, g), colours: c.colours, cleanup: c.cleanup, crop: c.crop || c.margins, pad: true, margin: c.margins ? pr.margin : 0, palette: c.colours === 2 ? PRESET_PALETTE : undefined };
}
// True when the chart or its settings no longer match the preset (shown as "Custom").
export function presetDiffers(p: TapestryPattern, c: PresetConv): boolean {
  const pr = getPreset(p.preset), g = presetGauge();
  if (!pr) return false;
  const d = presetConv(pr);
  return c.width !== d.width || c.colours !== d.colours || c.cleanup !== d.cleanup || c.crop !== d.crop || c.margins !== d.margins || p.worked !== "flat"
    || p.width !== pr.width || p.height !== presetRows(pr.width, pr.ratio, g) || p.gauge.stitchesPerInch !== g.stitchesPerInch || p.gauge.rowsPerInch !== g.rowsPerInch
    || p.palette.length !== 2 || p.palette.some((y, i) => y.hex.toLowerCase() !== PRESET_PALETTE[i].hex);
}
// Prompt for an outside image generator (the studio has no built-in one).
export function presetArtworkPrompt(pr: TapestryPreset, subject = "[describe your subject]") {
  const px = Math.round(pr.canvas.width / pr.width);
  return [
    `Artwork for a ${pr.label.toLowerCase()} tapestry crochet panel. Subject: ${subject}.`,
    `Canvas ${pr.canvas.width} x ${pr.canvas.height} px (${pr.ratio.width}:${pr.ratio.height}), portrait.`,
    pr.composition,
    "Exactly two flat colours: solid black #000000 shapes on a pure white #FFFFFF background. No grey, gradients, shading, texture, outlines in other colours or anti-aliased soft edges.",
    `Bold, simple silhouette shapes: the chart is ${pr.width} stitches wide, so 1 stitch is about ${px} px. Keep every line, gap and detail at least ${px * 2} px wide; avoid hairlines, tiny dots and fine text.`,
    "Keep a clear white margin on every side. Straight rectangular panel: no frame, border, fringe, tassels or pointed or shaped bottom.",
  ].join("\n");
}

export function blankTapestry(width: number, height: number, title = "Crochet tapestry pattern", gauge = DEFAULT_TAPESTRY_GAUGE): TapestryPattern {
  const w = clamp(width), h = clamp(height);
  return { format: "sorastitch-tapestry", version: 1, title, width: w, height: h, cells: new Array(w * h).fill(0), palette: [{ name: "Black", hex: "#1b1b1b", yarn: "" }, { name: "White", hex: "#f4f2ec", yarn: "" }], gauge: { ...gauge }, worked: "flat", notes: "" };
}
const clamp = (n: number) => Math.max(1, Math.min(MAX_STITCHES, Math.round(n) || 1));

// ---------- colour names ----------
const NAMED: [string, string][] = [
  ["Black", "#111111"], ["Charcoal", "#3c3c3c"], ["Grey", "#8a8a8a"], ["Light Grey", "#c8c8c8"], ["White", "#f7f7f5"], ["Cream", "#f1e8cf"], ["Beige", "#d9c6a3"], ["Tan", "#b8936a"],
  ["Brown", "#6b4428"], ["Dark Brown", "#3d2617"], ["Rust", "#a3471f"], ["Orange", "#e57a2b"], ["Mustard", "#d1a12a"], ["Yellow", "#f2d43a"], ["Gold", "#b8902d"],
  ["Olive", "#6f7333"], ["Sage", "#9fae8a"], ["Green", "#3f8f4a"], ["Forest Green", "#234d2f"], ["Mint", "#a8dcc2"], ["Teal", "#1f7a7a"],
  ["Sky Blue", "#8cc3e8"], ["Blue", "#2f63b8"], ["Royal Blue", "#2b3cc4"], ["Navy", "#1c2b54"], ["Lavender", "#b9a7d8"], ["Purple", "#6a3d8f"], ["Plum", "#5a2448"],
  ["Pink", "#f1a7bf"], ["Rose", "#c9677f"], ["Red", "#c8282d"], ["Burgundy", "#6e1a26"], ["Coral", "#ef7d6a"], ["Peach", "#f5c3a0"],
];
const NAMED_LAB = NAMED.map(([, h]) => rgbToLab(hexToRgb(h)));
export function hexToRgb(h: string) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) || 0); }
const toHex = (rgb: number[]) => "#" + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const sq = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
export function colourName(hex: string) {
  const lab = rgbToLab(hexToRgb(hex)); let best = 0;
  NAMED_LAB.forEach((l, i) => { if (deltaE00(lab, l) < deltaE00(lab, NAMED_LAB[best])) best = i; });
  return NAMED[best][0];
}
// Unique names: a repeated name gets "Light"/"Dark" by lightness, then numbers.
function nameAll(hexes: string[]): string[] {
  const names = hexes.map(colourName), out = [...names];
  for (const n of new Set(names)) {
    const idx = names.map((v, i) => v === n ? i : -1).filter(i => i >= 0);
    if (idx.length < 2) continue;
    idx.sort((a, b) => rgbToLab(hexToRgb(hexes[a]))[0] - rgbToLab(hexToRgb(hexes[b]))[0]);
    idx.forEach((i, k) => { out[i] = idx.length === 2 ? `${k ? "Light" : "Dark"} ${n}` : `${n} ${k + 1}`; });
  }
  return out;
}

// ---------- image → chart ----------
// pad: fit the whole picture inside the width × height panel (at the gauge's stitch shape) with background margins.
// palette (two colours only): fixed key, index 0 for dark stitches, 1 for light; no colours are derived or dropped.
// margin (with pad): blank space on every side, as a fraction of the panel width.
export type TapestryConvert = { width: number; height?: number; colours: number; cleanup?: boolean; crop?: boolean; background?: string; pad?: boolean; margin?: number; palette?: Yarn[] };
// Height that keeps the picture's proportions with this gauge's stitch shape.
export const autoRows = (width: number, aspect: number, g: TapestryGauge) => clamp(width / aspect * g.rowsPerInch / g.stitchesPerInch);
// A new chart from a picture starts without the old chart's border preset.
const noFrame = <T extends object>(b: T) => { const r = { ...b } as T & { frame?: unknown }; delete r.frame; return r; };
export function convertToTapestry(px: PixelBuffer, o: TapestryConvert, base: Omit<TapestryPattern, "width" | "height" | "cells" | "palette">): TapestryPattern {
  const bg = hexToRgb(o.background ?? "#ffffff"), n = px.width * px.height;
  let rgb = new Float32Array(n * 3), bw = px.width;
  // Composite on the background (transparent = background colour).
  for (let i = 0; i < n; i++) { const a = px.data[i * 4 + 3] / 255; for (let k = 0; k < 3; k++) rgb[i * 3 + k] = px.data[i * 4 + k] * a + bg[k] * (1 - a); }
  let x0 = 0, y0 = 0, x1 = px.width, y1 = px.height;
  if (o.crop !== false) {
    let minX = px.width, minY = px.height, maxX = -1, maxY = -1;
    for (let y = 0; y < px.height; y++) for (let x = 0; x < px.width; x++) { const i = (y * px.width + x) * 3; if (Math.abs(rgb[i] - bg[0]) + Math.abs(rgb[i + 1] - bg[1]) + Math.abs(rgb[i + 2] - bg[2]) > 40) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); } }
    if (maxX >= 0) { x0 = minX; y0 = minY; x1 = maxX + 1; y1 = maxY + 1; }
  }
  let sw = x1 - x0, sh = y1 - y0;
  const width = clamp(o.width), height = o.height ? clamp(o.height) : autoRows(width, sw / sh, base.gauge);
  if (o.pad) {
    // Centre the picture on a background canvas with the finished panel's proportions (once, at source resolution).
    // Panel W × H (W/H = aspect) with a margin d = m·W on every side: the picture must fit W - 2d by H - 2d.
    const aspect = (width / base.gauge.stitchesPerInch) / (height / base.gauge.rowsPerInch), m = Math.max(0, Math.min(0.4, o.margin ?? 0));
    const pw = Math.round(1 / aspect - 2 * m > 0 ? Math.max(sw / (1 - 2 * m), sh / (1 / aspect - 2 * m)) : sw / (1 - 2 * m)), ph = Math.max(sh, Math.round(pw / aspect));
    const ox = Math.floor((pw - sw) / 2), oy = Math.floor((ph - sh) / 2), out = new Float32Array(pw * ph * 3);
    for (let i = 0; i < pw * ph; i++) out.set(bg, i * 3);
    for (let y = 0; y < sh; y++) out.set(rgb.subarray(((y0 + y) * bw + x0) * 3, ((y0 + y) * bw + x1) * 3), ((oy + y) * pw + ox) * 3);
    rgb = out; bw = pw; x0 = 0; y0 = 0; x1 = pw; y1 = ph; sw = pw; sh = ph;
  }
  const k = Math.max(2, Math.min(MAX_COLOURS, Math.round(o.colours)));
  // Source pixels of each stitch.
  const cellPixels = (cx: number, cy: number, f: (i: number) => void) => {
    const ya = y0 + Math.floor(cy * sh / height), yb = Math.max(ya + 1, y0 + Math.floor((cy + 1) * sh / height)), xa = x0 + Math.floor(cx * sw / width), xb = Math.max(xa + 1, x0 + Math.floor((cx + 1) * sw / width));
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) f(y * bw + x);
  };
  const avg: number[][] = [];
  for (let cy = 0; cy < height; cy++) for (let cx = 0; cx < width; cx++) { const s = [0, 0, 0, 0]; cellPixels(cx, cy, i => { s[0] += rgb[i * 3]; s[1] += rgb[i * 3 + 1]; s[2] += rgb[i * 3 + 2]; s[3]++; }); avg.push([s[0] / s[3], s[1] / s[3], s[2] / s[3]]); }
  let assign: number[];
  if (k === 2) {
    // Two colours: a darkness cut-off is the most faithful split for silhouettes.
    const lum = avg.map(c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), t = otsu(lum);
    assign = lum.map(v => v < t ? 0 : 1);
  } else {
    // More colours: cluster the source pixels (a fixed-stride sample), then each stitch takes the colour most of its
    // pixels belong to. Averaging first would turn anti-aliased edges into in-between shades that snap to a wrong
    // colour (a green stitch on the edge of a white moon on black).
    const stride = Math.max(1, Math.floor(Math.sqrt(sw * sh / 40000))), sample: Lab[] = [];
    for (let y = y0; y < y1; y += stride) for (let x = x0; x < x1; x += stride) { const i = (y * bw + x) * 3; sample.push(rgbToLab([rgb[i], rgb[i + 1], rgb[i + 2]])); }
    const quantize = (kk: number) => {
      const centres = weightedKMeans(sample, sample.map(() => 1), kk, 24), nearest = (l: Lab) => { let b = 0; for (let c = 1; c < centres.length; c++) if (sq(l, centres[c]) < sq(l, centres[b])) b = c; return b; };
      const cache = new Map<number, number>(), votes = new Array(centres.length).fill(0), out: number[] = [];
      for (let cy = 0; cy < height; cy++) for (let cx = 0; cx < width; cx++) {
        votes.fill(0);
        cellPixels(cx, cy, i => { const key = (Math.round(rgb[i * 3]) << 16) | (Math.round(rgb[i * 3 + 1]) << 8) | Math.round(rgb[i * 3 + 2]); let c = cache.get(key); if (c === undefined) { c = nearest(rgbToLab([rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]])); cache.set(key, c); } votes[c]++; });
        out.push(votes.indexOf(Math.max(...votes)));
      }
      return { centres, assign: o.cleanup !== false ? cleanupColours(out, width, height) : out };
    };
    // Clusters that only hold anti-aliased edge pixels win no stitch and get dropped, leaving fewer colours than asked:
    // add clusters until k are really used (or the artwork has no more), then merge the rarest extras into their nearest.
    let q = quantize(k);
    for (let kk = k + 1; new Set(q.assign).size < k && kk <= 2 * k; kk++) q = quantize(kk);
    assign = q.assign;
    for (;;) {
      const count = new Map<number, number>(); assign.forEach(a => count.set(a, (count.get(a) ?? 0) + 1));
      if (count.size <= k) break;
      const rare = [...count].sort((a, b) => a[1] - b[1])[0][0], keep = [...count.keys()].filter(c => c !== rare);
      const to = keep.reduce((b, c) => sq(q.centres[c], q.centres[rare]) < sq(q.centres[b], q.centres[rare]) ? c : b);
      assign = assign.map(a => a === rare ? to : a);
    }
  }
  if (k === 2 && o.cleanup !== false) assign = cleanupColours(assign, width, height);
  if (k === 2 && o.palette?.length === 2) return { ...noFrame(base), width, height, cells: assign, palette: o.palette.map(y => ({ ...y })) };
  // Palette = mean colour of each cluster, darkest first, unused dropped.
  const sums = new Map<number, number[]>();
  assign.forEach((a, i) => { const s = sums.get(a) ?? [0, 0, 0, 0]; s[0] += avg[i][0]; s[1] += avg[i][1]; s[2] += avg[i][2]; s[3]++; sums.set(a, s); });
  const order = [...sums.keys()].sort((a, b) => { const la = sums.get(a)!, lb = sums.get(b)!; return rgbToLab(la.slice(0, 3).map(v => v / la[3]))[0] - rgbToLab(lb.slice(0, 3).map(v => v / lb[3]))[0]; });
  const remap = new Map(order.map((a, i) => [a, i])), hexes = order.map(a => { const s = sums.get(a)!; return toHex(s.slice(0, 3).map(v => v / s[3])); }), names = nameAll(hexes);
  return { ...noFrame(base), width, height, cells: assign.map(a => remap.get(a)!), palette: hexes.map((hex, i) => ({ name: names[i], hex, yarn: "" })) };
}
// A stitch whose 4 neighbours all share one other colour becomes that colour (single stray stitches are fiddly
// colour changes that read as mistakes).
export function cleanupColours(cells: number[], width: number, height: number): number[] {
  return cells.map((v, i) => {
    const x = i % width, y = (i - x) / width, n = [x > 0 ? cells[i - 1] : -1, x < width - 1 ? cells[i + 1] : -1, y > 0 ? cells[i - width] : -1, y < height - 1 ? cells[i + width] : -1].filter(c => c >= 0);
    return n.length >= 2 && n.every(c => c === n[0]) && n[0] !== v ? n[0] : v;
  });
}

// ---------- edits ----------
// Chart coordinates as printed: column 1 = LEFT, row 1 = BOTTOM.
export type Rect = { x: number; row: number; w: number; h: number };
export type TapestryOp =
  | { op: "set"; colour: number; points?: [number, number][]; rect?: Rect }
  | { op: "replace"; from: number; to: number; rect?: Rect }
  | { op: "mirror"; direction: "left-to-right" | "right-to-left" | "bottom-to-top" | "top-to-bottom" }
  | { op: "flip"; axis: "horizontal" | "vertical" }
  | { op: "border"; colour: number; width: number }
  | { op: "frame"; style: FrameStyle; colour: number; width: number }
  | { op: "unframe" }
  | { op: "cleanup" }
  | { op: "invert" }
  | { op: "yarn"; colour: number; name?: string; hex?: string; yarn?: string }
  | { op: "addColour"; name: string; hex: string; yarn?: string };
// Border presets (the finished-piece look of framed tapestry wall hangings). Each grows the chart, so the design is never
// cut; corner decorations only paint over the background colour, so they never cover the design either. A design that
// fills the chart edge to edge (no plain background) gets an inner strip in a contrasting colour to hold them instead.
export const FRAME_STYLES = [
  { id: "solid", label: "Solid", blurb: "Plain band" },
  { id: "corners", label: "Corner triangles", blurb: "Band with filled corners" },
  { id: "corner-stripe", label: "Striped corners", blurb: "Filled corners with a light stripe" },
  { id: "stepped", label: "Stepped corners", blurb: "Art deco staircase corners" },
  { id: "double", label: "Double line", blurb: "Band, gap and a fine inner line" },
  { id: "dotted", label: "Dotted", blurb: "Band with a row of dots inside" },
  { id: "checker", label: "Checkered", blurb: "Band with a checkerboard trim" },
  { id: "sawtooth", label: "Sawtooth", blurb: "Band with triangle teeth pointing in" },
  { id: "sawtooth-out", label: "Sawtooth out", blurb: "Band with triangle teeth pointing out" },
  { id: "diamonds", label: "Diamond chain", blurb: "Band with a row of small diamonds" },
  { id: "rope", label: "Rope", blurb: "Band with a twisted cord trim" },
  { id: "rings", label: "Ring chain", blurb: "Band with a row of open rings and an inner line" },
  { id: "lace", label: "Folk lace", blurb: "Wide lace band of diamonds and crosses between two lines" },
  { id: "speckled", label: "Speckled lace", blurb: "Band of scattered filet blocks and an inner line" },
  { id: "corner-flowers", label: "Corner flowers", blurb: "Thin band with a four-petal flower in each corner" },
  { id: "corner-dots", label: "Corner blocks", blurb: "Thin band with three small blocks in each corner" },
  { id: "corner-fan", label: "Art deco fans", blurb: "Thin band with quarter-circle fans in the corners" },
  { id: "stepped-line", label: "Open steps", blurb: "Band with a hollow staircase line across each corner" },
  { id: "scallop", label: "Scallops", blurb: "Scalloped outline with rounded corners" },
  { id: "linked", label: "Linked corners", blurb: "Double line with two interlocking squares in each corner" },
] as const;
export type FrameStyle = typeof FRAME_STYLES[number]["id"];
// The most used colour: the background of a tapestry chart (blank fabric of the panel).
export const backgroundColour = (p: Pick<TapestryPattern, "cells" | "palette">) => { const t = totals(p); return t.indexOf(Math.max(...t)); };
// The background before framing: the commonest colour on the chart's outer ring (falls back to the commonest overall).
function edgeColour(p: TapestryPattern, not: number) {
  const n = p.palette.map(() => 0), { width: W, height: H } = p;
  for (let i = 0; i < p.cells.length; i++) { const x = i % W, y = (i - x) / W; if (x === 0 || y === 0 || x === W - 1 || y === H - 1) n[p.cells[i]]++; }
  n[not] = -1; const best = n.indexOf(Math.max(...n));
  return n[best] > 0 ? best : p.palette.findIndex((_, i) => i !== not);
}
const luma = (hex: string) => { const [r, g, b] = hexToRgb(hex); return 0.3 * r + 0.59 * g + 0.11 * b; };
// `bg`: a fixed background colour (cross stitch: blank fabric), else guessed from the chart's edge. `pad` false: no
// inner strip for edge-to-edge designs, so the border sits right against the design.
function frame(p: TapestryPattern, style: FrameStyle, f: number, width: number, max = MAX_STITCHES, bg?: number, pad = true): TapestryPattern {
  const n = Math.max(1, Math.round(width)), { width: W, height: H } = p;
  let b = bg ?? edgeColour(p, f), outer = 0;
  for (let i = 0; i < p.cells.length; i++) { const x = i % W, y = (i - x) / W; if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && p.cells[i] === b) outer++; }
  // Edge to edge design: the strip takes the palette colour that stands out most against the band.
  const bleed = outer < (2 * (W + H) - 4) * 0.6;
  if (bleed && bg === undefined) b = p.palette.map((y, i) => [i, Math.abs(luma(y.hex) - luma(p.palette[f].hex))]).filter(([i]) => i !== f).sort((a, c) => c[1] - a[1])[0][0];
  // Rows/columns added on each side: the band, plus the gap and trim rows, plus the inner strip for edge-to-edge designs.
  const trim = { double: Math.max(1, Math.round(n / 2)) + 1, dotted: 3, checker: 3, sawtooth: 4, "sawtooth-out": 4, diamonds: 7, rope: 4, rings: 8, lace: 10, speckled: 5, scallop: 3, linked: 2 * n + 1 }[style as string] ?? 0;
  // No padding: styles whose last trim ring is an empty gap overlap it with the design, so the border touches the stitches.
  const tail = pad ? 0 : ({ dotted: 1, sawtooth: 1, "sawtooth-out": 1, diamonds: 1, rope: 1 } as Record<string, number>)[style] ?? 0;
  const mat = bleed && pad ? Math.max(2, n) : 0, g = n + trim + mat - tail, w = W + 2 * g, h = H + 2 * g;
  if (w > max || h > max) throw new Error(`A chart can be at most ${max} stitches on a side: use a narrower border.`);
  const cells: number[] = new Array(w * h).fill(b);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) cells[(y + g) * w + x + g] = p.cells[y * W + x];
  // ring(x, y) = distance in stitches from the outer edge; corner(x, y) = [dx, dy] from the nearest inner corner of the band.
  const ring = (x: number, y: number) => Math.min(x, y, w - 1 - x, h - 1 - y);
  const iw = w - 2 * n, ih = h - 2 * n, t = bleed ? 3 * (trim + mat) : Math.max(3, Math.round(Math.min(iw, ih) * 0.12));
  const painted: number[] = [];
  // Scallops: outside(x, y) = open mesh beyond the curve. Notches 3 deep about every 10 stitches, mirrored; round corners.
  const notch = (v: number, len: number) => {
    const e = Math.min(v, len - 1 - v), m = Math.max(1, Math.round(len / 10));
    let d = 0; for (let j = 1; j <= m / 2; j++) d = Math.max(d, 3 - Math.abs(e - Math.floor(j * len / m - 0.5)));
    return d;
  };
  const outside = (x: number, y: number) => ring(x, y) < 0 || y < notch(x, w) || h - 1 - y < notch(x, w) || x < notch(y, h) || w - 1 - x < notch(y, h)
    || Math.min(x, w - 1 - x) < ([4, 2, 1, 1][Math.min(y, h - 1 - y)] ?? 0);
  // Linked corners, from the outer corner: lines at 0 (outer), q (inner) and 2q (far side of the inner square), each n wide.
  const q = 2 * n + 1, on = (v: number, k: number) => v >= k * q && v < k * q + n;
  const linked = (ax: number, ay: number) => {
    const lo = Math.min(ax, ay), hi = Math.max(ax, ay);
    return on(lo, 1) || (on(lo, 0) && (hi < q + n || hi >= 2 * q)) || (on(hi, 1) && lo < q) || (on(hi, 2) && lo < 2 * q + n);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, r = ring(x, y);
    if (style === "scallop" && r < n + trim) {
      if (!outside(x, y)) for (let k = 1; k <= n; k++) if (outside(x - k, y) || outside(x + k, y) || outside(x, y - k) || outside(x, y + k)) cells[i] = f;
      continue;
    }
    if (style === "linked" && r < n + trim) { if (linked(Math.min(x, w - 1 - x), Math.min(y, h - 1 - y))) cells[i] = f; continue; }
    // Position along the edge, mirrored about its middle so trims come out symmetric.
    const horiz = r === y || r === h - 1 - y, a = Math.floor(horiz ? Math.abs(x - (w - 1) / 2) : Math.abs(y - (h - 1) / 2));
    // Outward teeth: 3 rows of triangles on the outside (narrowing outward), the band, then a blank gap row.
    if (style === "sawtooth-out" && r < n + trim) { if (r < 3 ? Math.abs((a % 6) - 2.5) < 1 + r : r < n + 3) cells[i] = f; continue; }
    if (r < n) { cells[i] = f; continue; }
    if (style === "double" && r === n + trim - 1) { cells[i] = f; continue; }
    if (style === "dotted" && r === n + 1) { const along = x === n + 1 || x === w - n - 2 ? y : x; if ((along - n - 1) % 2 === 0) cells[i] = f; continue; }
    if (style === "checker" && r > n && r < n + trim) { cells[i] = (x + y) % 2 === 0 ? f : b; continue; }
    if (style === "sawtooth" && r < n + trim - 1) { if (Math.abs((a % 6) - 2.5) < 3 - (r - n)) cells[i] = f; continue; }
    if (style === "diamonds" && r > n && r < n + trim - 1) { if (Math.abs((a % 6) - 2.5) + Math.abs(r - n - 3) <= 2.5) cells[i] = f; continue; }
    if (style === "rope" && r > n && r < n + trim - 1) { if ((a + r) % 4 < 2) cells[i] = f; continue; }
    // Line on the inside of the wide filet bands.
    if ((style === "rings" || style === "lace" || style === "speckled") && r === n + trim - 1) { cells[i] = f; continue; }
    if (style === "rings" && r > n && r < n + 6) { const u = a % 6, v = r - n - 1, e = u === 0 || u === 4, s = v === 0 || v === 4; if (u < 5 && (e || s) && !(e && s)) cells[i] = f; continue; }
    if (style === "lace" && r > n && r < n + 8) {
      const u = Math.abs((a % 8) - 3), v = Math.abs(r - n - 4), cross = Math.floor(a / 8) % 2 === 1;
      if ((a % 8) < 7 && (cross ? (u === 0 && v <= 2) || (v === 0 && u <= 2) || (u === 2 && v === 2) : u + v === 3 || u + v === 0)) cells[i] = f; continue;
    }
    if (style === "speckled" && r > n && r < n + 4) { if (((a * 7 + (r - n) * 13) ^ (a >> 1)) % 5 < 2) cells[i] = f; continue; }
    if (cells[i] !== b || (bleed && x >= g && y >= g && x < g + W && y < g + H)) continue;
    const dx = Math.min(x - n, w - n - 1 - x), dy = Math.min(y - n, h - n - 1 - y), k = Math.max(1, Math.round(t / 4));
    if ((style === "corners" || style === "corner-stripe") && dx + dy < t) cells[i] = style === "corner-stripe" && dx + dy === Math.round(t * 0.55) ? b : f;
    else if (style === "stepped" && Math.floor(dx / k) + Math.floor(dy / k) < 4) cells[i] = f;
    else if (style === "stepped-line") {
      // The outline (l thick) of a three-step staircase; full bleed: a small one that fits the inner strip.
      const l = bleed ? 1 : Math.min(n, Math.max(1, Math.floor(t / 4))), s = bleed ? 1 : Math.round(l * 1.5);
      const inside = (u: number, v: number) => Math.floor(u / s) + Math.floor(v / s) < 3;
      if (inside(dx, dy) && !inside(dx + l, dy + l)) cells[i] = f;
    }
    else if (style === "linked" && linked(dx + n, dy + n)) cells[i] = f;
    else if (style === "corner-dots") { const q = Math.max(2, Math.round(t / 4)), bx = Math.floor(dx / q), by = Math.floor(dy / q); if ((bx === 1 && (by === 1 || by === 3)) || (bx === 3 && by === 1)) cells[i] = f; }
    else if (style === "corner-fan") { const d = Math.hypot(dx, dy); if (d < t * 0.63 || Math.abs(d - t * 1.05) < 0.75 || Math.abs(d - t * 1.45) < 0.75) cells[i] = f; }
    else if (style === "corner-flowers") {
      // Petals around a hollow centre on the corner diagonal, with a stem back to the corner.
      const R = bleed ? 1 : Math.max(3, Math.round(t * 0.75)), c = bleed ? 1 : R + 1, // full bleed: a small flower that fits the inner strip
        ux = dx - c, uy = dy - c, o = R * 0.58, pr = R * 0.42;
      const petal = [[o, 0], [-o, 0], [0, o], [0, -o]].some(([px, py]) => (ux - px) ** 2 + (uy - py) ** 2 <= pr * pr + 0.3);
      if (petal || (ux === 0 && uy === 0) || (dx === dy && dx < c - R)) cells[i] = f;
    }
    if (cells[i] !== b && x >= g && y >= g && x < g + W && y < g + H) painted.push((y - g) * W + x - g);
  }
  return { ...p, width: w, height: h, cells, frame: { style, grow: g, painted } };
}
// Filet reuses the border presets on its block/mesh chart (lib/filet.ts).
export { frame as framePanel };
// Takes the border preset off: crops the added rows/columns and gives the painted corner stitches back to the
// background (the commonest colour left). Hand edits elsewhere in the design are kept.
function unframe(p: TapestryPattern): TapestryPattern {
  const { frame: fr, ...rest } = p;
  if (!fr) throw new Error("There is no border preset to remove.");
  const g = fr.grow, W = p.width - 2 * g, H = p.height - 2 * g, cells: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) cells.push(p.cells[(y + g) * p.width + x + g]);
  const bg = backgroundColour({ cells, palette: p.palette });
  for (const i of fr.painted) cells[i] = bg;
  return { ...rest, width: W, height: H, cells };
}
export const indexOf = (p: Pick<TapestryPattern, "width" | "height">, x: number, row: number) => (p.height - row) * p.width + (x - 1);
function rectCells(p: TapestryPattern, r: Rect) {
  const out: number[] = [];
  for (let row = Math.max(1, r.row); row < Math.min(p.height + 1, r.row + r.h); row++) for (let x = Math.max(1, r.x); x < Math.min(p.width + 1, r.x + r.w); x++) out.push(indexOf(p, x, row));
  return out;
}
// Drops palette entries no stitch uses (keeps order), so the key and totals list only real yarns.
export function compactPalette(p: TapestryPattern): TapestryPattern {
  const used = [...new Set(p.cells)].sort((a, b) => a - b);
  if (used.length === p.palette.length) return p;
  const map = new Map(used.map((c, i) => [c, i]));
  return { ...p, palette: used.map(c => p.palette[c]), cells: p.cells.map(c => map.get(c)!) };
}
export function applyTapestryOps(input: TapestryPattern, ops: TapestryOp[]): TapestryPattern {
  let p: TapestryPattern = { ...input, cells: [...input.cells], palette: input.palette.map(y => ({ ...y })) };
  const colourOk = (c: number) => { if (!Number.isInteger(c) || c < 0 || c >= p.palette.length) throw new Error(`Colour ${c} does not exist: the key has colours 0–${p.palette.length - 1}.`); return c; };
  const at = ([x, row]: [number, number]) => { if (x < 1 || x > p.width || row < 1 || row > p.height) throw new Error(`Stitch (${x}, ${row}) is outside the ${p.width} × ${p.height} chart.`); return indexOf(p, x, row); };
  for (const o of ops) {
    const { width: W, height: H } = p;
    if (o.op === "set") { colourOk(o.colour); for (const i of [...(o.points ?? []).map(at), ...(o.rect ? rectCells(p, o.rect) : [])]) p.cells[i] = o.colour; }
    else if (o.op === "replace") { colourOk(o.from); colourOk(o.to); for (const i of o.rect ? rectCells(p, o.rect) : p.cells.keys()) if (p.cells[i] === o.from) p.cells[i] = o.to; }
    else if (o.op === "flip") p.cells = p.cells.map((_, i) => { const x = i % W, y = (i - x) / W; return o.axis === "horizontal" ? p.cells[y * W + (W - 1 - x)] : p.cells[(H - 1 - y) * W + x]; });
    else if (o.op === "mirror") {
      const src = [...p.cells];
      p.cells = src.map((v, i) => {
        const x = i % W, y = (i - x) / W, mx = W - 1 - x, my = H - 1 - y;
        if (o.direction === "left-to-right") return x > mx ? src[y * W + mx] : v;
        if (o.direction === "right-to-left") return x < mx ? src[y * W + mx] : v;
        if (o.direction === "top-to-bottom") return y > my ? src[my * W + x] : v;
        return y < my ? src[my * W + x] : v;
      });
    } else if (o.op === "border") {
      colourOk(o.colour); const n = Math.max(0, Math.round(o.width)), w = W + 2 * n, h = H + 2 * n;
      if (w > MAX_STITCHES || h > MAX_STITCHES) throw new Error(`A tapestry chart can be at most ${MAX_STITCHES} stitches on a side.`);
      const cells: number[] = new Array(w * h).fill(o.colour);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) cells[(y + n) * w + x + n] = p.cells[y * W + x];
      const { frame: _gone, ...rest } = p; void _gone; // a plain band outside the preset: the preset can no longer be cropped off
      p = { ...rest, width: w, height: h, cells };
    } else if (o.op === "frame") {
      colourOk(o.colour); if (!FRAME_STYLES.some(s => s.id === o.style)) throw new Error(`Unknown border style "${o.style}".`);
      if (p.palette.length < 2) throw new Error("A border needs at least two colours.");
      // A second preset swaps the first instead of stacking on it.
      p = frame(p.frame ? unframe(p) : p, o.style, o.colour, o.width);
    } else if (o.op === "unframe") { p = unframe(p);
    } else if (o.op === "cleanup") p.cells = cleanupColours(p.cells, W, H);
    else if (o.op === "invert") {
      // Lightest colour swaps with the darkest, and so on; the key (yarns) stays as it is.
      const byLight = p.palette.map((y, i) => [rgbToLab(hexToRgb(y.hex))[0], i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i), swap: number[] = [];
      byLight.forEach((c, k) => { swap[c] = byLight[byLight.length - 1 - k]; });
      p.cells = p.cells.map(c => swap[c]);
    }
    else if (o.op === "yarn") { colourOk(o.colour); const y = p.palette[o.colour]; if (o.name) y.name = o.name.slice(0, 40); if (o.hex) y.hex = o.hex.toLowerCase(); if (o.yarn !== undefined) y.yarn = o.yarn.slice(0, 80); }
    else if (o.op === "addColour") { if (p.palette.length >= MAX_COLOURS) throw new Error(`At most ${MAX_COLOURS} colours.`); p.palette.push({ name: o.name.slice(0, 40), hex: o.hex.toLowerCase(), yarn: (o.yarn ?? "").slice(0, 80) }); }
  }
  // New colours stay in the key until used once; everything else unused is dropped.
  const added = ops.filter(o => o.op === "addColour").length;
  if (!added) p = compactPalette(p);
  if (new Set(p.palette.map(y => y.name.toLowerCase())).size !== p.palette.length) throw new Error("Two colours in the key have the same name: rename one (op \"yarn\").");
  return p;
}

// ---------- rows, instructions, totals ----------
export type ColourRun = { colour: number; count: number };
export type RowInfo = { row: number; direction: "rtl" | "ltr"; side: "RS" | "WS"; runs: ColourRun[] };
export function rowRuns(p: Pick<TapestryPattern, "width" | "height" | "cells" | "worked">, row: number): RowInfo {
  const rs = p.worked === "round" || row % 2 === 1, direction = rs ? "rtl" : "ltr", y = p.height - row, runs: ColourRun[] = [];
  for (let k = 0; k < p.width; k++) {
    const c = p.cells[y * p.width + (direction === "rtl" ? p.width - 1 - k : k)], last = runs[runs.length - 1];
    if (last && last.colour === c) last.count++; else runs.push({ colour: c, count: 1 });
  }
  return { row, direction, side: rs ? "RS" : "WS", runs };
}
export const allRows = (p: TapestryPattern) => Array.from({ length: p.height }, (_, i) => rowRuns(p, i + 1));
export const runsText = (p: Pick<TapestryPattern, "palette">, runs: ColourRun[]) => runs.map(r => `(${p.palette[r.colour].name}) x ${r.count}`).join(", ");
export const rowWord = (p: Pick<TapestryPattern, "worked">) => p.worked === "round" ? "Round" : "Row";
export function totals(p: Pick<TapestryPattern, "cells" | "palette">) {
  const n = p.palette.map(() => 0); for (const c of p.cells) n[c]++; return n;
}
// Rebuilds every row from its runs and checks totals: the guarantee that the written instructions, colour blocks and
// chart all describe exactly the same stitches.
export function verifyTapestry(p: TapestryPattern) {
  if (p.cells.length !== p.width * p.height) throw new Error("The chart is damaged.");
  if (p.cells.some(c => !Number.isInteger(c) || c < 0 || c >= p.palette.length)) throw new Error("A stitch uses a colour that is not in the key.");
  const names = p.palette.map(y => y.name.trim().toLowerCase());
  if (names.some(n => !n)) throw new Error("Every colour needs a name: it is printed in the instructions.");
  if (new Set(names).size !== names.length) throw new Error("Two colours have the same name, so the instructions would be ambiguous: rename one.");
  const sum = p.palette.map(() => 0);
  for (const r of allRows(p)) {
    const got: number[] = []; for (const run of r.runs) { if (run.count < 1) throw new Error(`Row ${r.row}: empty run.`); for (let k = 0; k < run.count; k++) got.push(run.colour); sum[run.colour] += run.count; }
    if (r.direction === "rtl") got.reverse();
    const y = p.height - r.row;
    if (got.length !== p.width || got.some((c, x) => c !== p.cells[y * p.width + x])) throw new Error(`Row ${r.row}: the instructions do not match the chart.`);
    for (let k = 1; k < r.runs.length; k++) if (r.runs[k].colour === r.runs[k - 1].colour) throw new Error(`Row ${r.row}: repeated colour run.`);
  }
  const t = totals(p);
  if (t.some((v, i) => v !== sum[i])) throw new Error("Colour totals do not add up.");
}
// Turning chains go only between rows; the last row is fastened off.
export const turnText = (p: Pick<TapestryPattern, "height">) => p.height < 2 ? "After Row 1, fasten off." : `After ${p.height === 2 ? "Row 1" : `Rows 1-${p.height - 1}`}: ch 1 (does not count as a stitch) and turn. After Row ${p.height}, fasten off without a turning chain.`;
export function foundationText(p: TapestryPattern) {
  const first = p.palette[rowRuns(p, 1).runs[0].colour].name;
  return p.worked === "round"
    ? `With ${first}, ch ${p.width} and join with a sl st into a ring, taking care not to twist the chain. Round 1: ch 1 (does not count as a stitch), sc in each ch around, changing colours as charted (${p.width} sc). Join each round with a sl st to the first sc, ch 1; do not turn.`
    : `With ${first}, ch ${p.width + 1}. Row 1 (RS): sc in the 2nd ch from the hook and in each ch across, changing colours as charted (${p.width} sc). ${turnText(p)}`;
}
// Each colour is joined at the start of the first row it appears in and carried through every row after that.
// Returns that first row per colour (Infinity when unused); the foundation colour starts with the foundation chain.
export function firstRows(p: TapestryPattern) {
  const first = p.palette.map(() => Infinity);
  for (const r of allRows(p)) for (const run of r.runs) first[run.colour] = Math.min(first[run.colour], r.row);
  return first;
}
const foundationColour = (p: TapestryPattern) => rowRuns(p, 1).runs[0].colour;
// Colours to join at the start of each row, indexed by row - 1 (the foundation colour is already on the hook).
export function joins(p: TapestryPattern) {
  const out: string[][] = Array.from({ length: p.height }, () => []), start = foundationColour(p);
  firstRows(p).forEach((r, i) => { if (r < Infinity && i !== start) out[r - 1].push(p.palette[i].name); });
  return out;
}
export const joinText = (names: string[]) => names.length ? `Join ${names.join(" and ")} at the start of this row and carry ${names.length > 1 ? "them" : "it"} to the end of the pattern. ` : "";
// The wall hanging: a dowel along the top edge, whipstitched on with the colour that fills most of the last row.
export function hanging(p: TapestryPattern) {
  const last = rowRuns(p, p.height).runs, colour = last.reduce((a, b) => b.count > a.count ? b : a).colour;
  const width = p.width / p.gauge.stitchesPerInch, rod = Math.ceil(width) + 2;
  return { colour, rod, overhang: (rod - width) / 2, cord: rod + 12, yards: Math.ceil((p.width * 1.5 + 12) / 36) };
}
export const YARN_NOTE = "Estimate includes the carried strands (each colour carried from the row where it is joined to the end), foundation and turning chains, 6\" tails, yarn for attaching the hanging rod, and 15% extra. Tension varies: buy an extra skein.";
// Yarn per colour: each sc uses about 5 stitch-widths of yarn; a carried strand runs about 1.1 stitch-widths per stitch
// it travels inside, through every row from the one where it is joined. Chains use about 3 stitch-widths each.
export function yarnEstimate(p: TapestryPattern) {
  const w = 1 / p.gauge.stitchesPerInch, worked = totals(p), first = firstRows(p), carried = p.palette.map(() => 0), extra = p.palette.map(() => 0);
  for (const r of allRows(p)) { const n = p.palette.map(() => 0); for (const x of r.runs) n[x.colour] += x.count; p.palette.forEach((_, c) => { if (r.row >= first[c]) carried[c] += p.width - n[c]; }); }
  extra[foundationColour(p)] += (p.worked === "round" ? p.width : p.width + 1) * 3 * w + p.height * 3 * w;
  if (p.worked === "flat") { const h = hanging(p); extra[h.colour] += h.yards * 36; }
  return p.palette.map((_, i) => { const tails = first[i] < Infinity ? 12 : 0, yards = Math.ceil(((worked[i] * 5 * w + carried[i] * 1.1 * w + extra[i]) * 1.15 + tails) / 36); return { yards: Math.max(1, yards), meters: Math.max(1, Math.ceil(yards * 0.9144)) }; });
}
export function tapestryStats(p: TapestryPattern) {
  const inches = { width: p.width / p.gauge.stitchesPerInch, height: p.height / p.gauge.rowsPerInch }, yarn = yarnEstimate(p);
  return { stitches: p.width * p.height, totals: totals(p), inches, cm: { width: inches.width * 2.54, height: inches.height * 2.54 }, yarn, colourChanges: allRows(p).reduce((a, r) => a + r.runs.length - 1, 0) };
}
// Skill advisory from the chart itself: colour changes per row and single-stitch details (runs of one stitch), not
// the colour count. Thresholds are a judgement for planning, not a tested rating.
export function complexity(p: TapestryPattern) {
  const rows = allRows(p), changes = rows.reduce((a, r) => a + r.runs.length - 1, 0), singles = rows.reduce((a, r) => a + r.runs.filter(x => x.count === 1).length, 0);
  const perRow = changes / p.height, singlesPerRow = singles / p.height;
  const level = perRow <= 4 && singlesPerRow <= 0.5 ? "Beginner" : perRow <= 10 && singlesPerRow <= 2 ? "Intermediate" : "Advanced";
  return { level, changes, perRow, singles, text: `${level}: ${changes.toLocaleString("en-US")} colour changes (about ${perRow.toFixed(1)} per ${rowWord(p).toLowerCase()}) and ${singles.toLocaleString("en-US")} single-stitch details` };
}
export function writtenRows(p: TapestryPattern): string[] {
  const t = totals(p), word = rowWord(p), j = joins(p);
  return [`Foundation: ${foundationText(p)}`, ...allRows(p).map(r => `${r.direction === "rtl" ? "<-" : "->"} ${word} ${r.row} [${r.side}]: ${joinText(j[r.row - 1])}${runsText(p, r.runs)}`), `Total: ${p.palette.map((y, i) => `(${y.name}) x ${t[i]}`).join(", ")}`];
}

// ---------- files ----------
export const tapestryFilename = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "tapestry-crochet-pattern";
export function parseTapestry(value: unknown): TapestryPattern {
  const v = value as Partial<TapestryPattern> | null;
  if (!v || v.format !== "sorastitch-tapestry") throw new Error("This is not a SoraStitch tapestry crochet file (.tapestry.json).");
  const width = Number(v.width), height = Number(v.height);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > MAX_STITCHES || height > MAX_STITCHES) throw new Error(`The chart size must be 1–${MAX_STITCHES} stitches on a side.`);
  if (!Array.isArray(v.palette) || !v.palette.length || v.palette.length > MAX_COLOURS) throw new Error("The colour key is damaged.");
  const palette = v.palette.map(y => ({ name: String(y?.name || "Colour").slice(0, 40), hex: /^#[0-9a-f]{6}$/i.test(String(y?.hex)) ? String(y.hex).toLowerCase() : "#888888", yarn: String(y?.yarn ?? "").slice(0, 80) }));
  if (!Array.isArray(v.cells) || v.cells.length !== width * height || v.cells.some(c => !Number.isInteger(c) || c < 0 || c >= palette.length)) throw new Error("The chart stitches are damaged.");
  const g = v.gauge, base = blankTapestry(width, height);
  const gauge = g && Number(g.stitchesPerInch) > 0 && Number(g.rowsPerInch) > 0 ? { yarn: String(g.yarn ?? ""), hook: String(g.hook ?? ""), stitchesPerInch: Number(g.stitchesPerInch), rowsPerInch: Number(g.rowsPerInch) } : base.gauge;
  const preset = getPreset(v.preset)?.id, f = v.frame, fg = Number(f?.grow);
  const frame = f && FRAME_STYLES.some(s => s.id === f.style) && Number.isInteger(fg) && fg >= 1 && 2 * fg < width && 2 * fg < height && Array.isArray(f.painted)
    && f.painted.every(i => Number.isInteger(i) && i >= 0 && i < (width - 2 * fg) * (height - 2 * fg)) ? { style: f.style, grow: fg, painted: [...f.painted] } : undefined;
  const titleSource = v.titleSource === "upload" || v.titleSource === "manual" || v.titleSource === "generated" ? v.titleSource : undefined;
  return { ...(frame ? { frame } : {}), ...base, title: String(v.title || base.title).slice(0, 120), ...(titleSource ? { titleSource } : {}), cells: [...v.cells], palette, gauge, worked: v.worked === "round" ? "round" : "flat", notes: String(v.notes ?? "").slice(0, 4000), ...(preset ? { preset } : {}) };
}
// Text grid for agents: one letter per colour (A = colour 0), rows numbered from the bottom.
export const LETTERS = "ABCDEFGHIJKL";
export function textGrid(p: TapestryPattern, r: Rect = { x: 1, row: 1, w: p.width, h: p.height }): string {
  const lines: string[] = [];
  for (let row = Math.min(p.height, r.row + r.h - 1); row >= Math.max(1, r.row); row--) {
    let s = ""; for (let x = Math.max(1, r.x); x <= Math.min(p.width, r.x + r.w - 1); x++) s += LETTERS[p.cells[indexOf(p, x, row)]];
    lines.push(`${String(row).padStart(3)} ${s}`);
  }
  return lines.join("\n");
}
// Chart drawing for the app canvas (no numbers; the PDFs and the numbered PNG have their own).
export function drawTapestry(ctx: CanvasRenderingContext2D, p: TapestryPattern, cell: number, grid = true) {
  for (let i = 0; i < p.cells.length; i++) { ctx.fillStyle = p.palette[p.cells[i]].hex; ctx.fillRect((i % p.width) * cell, Math.floor(i / p.width) * cell, cell, cell); }
  if (!grid || cell < 5) return;
  for (const heavy of [false, true]) {
    ctx.strokeStyle = heavy ? "rgba(0,0,0,0.65)" : "rgba(0,0,0,0.18)"; ctx.lineWidth = heavy ? 1.5 : 1; ctx.beginPath();
    for (let x = 0; x <= p.width; x++) if ((x % 10 === 0) === heavy) { ctx.moveTo(x * cell + 0.5, 0); ctx.lineTo(x * cell + 0.5, p.height * cell); }
    for (let y = 0; y <= p.height; y++) if (((p.height - y) % 10 === 0) === heavy) { ctx.moveTo(0, y * cell + 0.5); ctx.lineTo(p.width * cell, y * cell + 0.5); }
    ctx.stroke();
  }
}
