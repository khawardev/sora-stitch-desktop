import { REAL_STITCH } from "./ai-mockup-prompt";
import { brand, themeFor } from "./brand";

// The MCP bundle listing set (layouts chosen by the shop owner): six square photos the calling agent generates.
// 1 cover: k identical portrait oak frames above and k below a sage band reading "N in 1" and the bundle name;
// 2 every design in an even gallery wall of identical portrait frames;
// 3-6 groups in identical square oak frames (4×4, 3×3, 2×2, 3×2…), designs not shown yet first.
// Geometry is in fractions of the photo, shared by the layout reference the server draws and the prompt.
export type Slot = { x: number; y: number; w: number; h: number; design: number };
export type BundleImage = { kind: "cover" | "gallery" | "group"; designs: number[]; cols: number; rows: number; slots: Slot[]; band?: { y: number; h: number } };
// The cover band per shop: SoraStitch's sage with Manrope, every other shop's navy with Inter Tight.
export const coverBand = () => {
  const look = themeFor(brand().name);
  return look.id === "fable" ? { hex: look.bar.toUpperCase(), name: "navy", color: "navy blue", font: "Inter Tight", family: '"Inter Tight Heading"' } : { hex: "#8FA58C", name: "sage", color: "sage green", font: "Manrope", family: "Manrope" };
};
export const WALL = "#EFE9DF";
// Cover band lettering (bold, white), as fractions of the band height: font size and line centre. The layout
// reference draws it with these numbers and the prompt describes the same ones.
export const COVER_TEXT = { count: { size: 0.42, at: 0.4 }, title: { size: 0.11, at: 0.78 } };
const PORTRAIT = 0.8;

// Frames per cover row: 2 up and 2 down for 4-5 designs, 3 + 3 for 6-7, 4 + 4 for 8 or more.
export const coverPerRow = (n: number) => n >= 8 ? 4 : n >= 6 ? 3 : n >= 4 ? 2 : 1;
function groupSizes(n: number) {
  const sizes = n >= 16 ? [16, 9, 4, 6] : n >= 9 ? [9, 4, 6, 4] : n >= 7 ? [4, 6, 4, 3] : [4, 4, 3, 2];
  return sizes.map(k => Math.min(k, n));
}
const groupShape = (k: number): [number, number] => k === 2 ? [2, 1] : k === 3 ? [3, 1] : k === 6 ? [3, 2] : [Math.ceil(Math.sqrt(k)), Math.ceil(k / Math.ceil(Math.sqrt(k)))];

// Rows of frames centred in a box; a shorter last row is centred too.
function rowsOfFrames(designs: number[], cols: number, fw: number, fh: number, gx: number, gy: number, box: { x: number; y: number; w: number; h: number }) {
  const rows = Math.ceil(designs.length / cols), top = box.y + (box.h - (rows * fh + (rows - 1) * gy)) / 2;
  return designs.map((design, k) => {
    const row = Math.floor(k / cols), inRow = Math.min(cols, designs.length - row * cols), left = box.x + (box.w - (inRow * fw + (inRow - 1) * gx)) / 2;
    return { x: left + (k % cols) * (fw + gx), y: top + row * (fh + gy), w: fw, h: fh, design };
  });
}
// The column count that gives the biggest identical frames.
function bestColumns(n: number, aspect: number, bw: number, bh: number, gap: number) {
  let best = { cols: 1, fw: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols), fw = Math.min(bw / (cols + (cols - 1) * gap), bh / (rows + (rows - 1) * gap) * aspect);
    if (fw > best.fw) best = { cols, fw };
  }
  return best;
}

function seeded(seed: number) {
  return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const shuffled = (list: number[], random: () => number) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// `n` designs numbered 1..n; `count` photos (1-6); `seed` keeps one bundle's group combinations stable.
export function planBundleImages(n: number, count = 6, seed = n): BundleImage[] {
  const all = Array.from({ length: n }, (_, i) => i + 1), k = coverPerRow(n), cover = all.slice(0, 2 * k);
  const fw = Math.min((0.86 - (k - 1) * 0.035) / k, 0.27 * PORTRAIT), fh = fw / PORTRAIT, gap = 0.035, band = 0.26;
  const coverTop = (1 - (2 * fh + band + 2 * gap)) / 2, rowW = k * fw + (k - 1) * gap, left = (1 - rowW) / 2;
  const plans: BundleImage[] = [{
    kind: "cover", designs: cover, cols: k, rows: 2, band: { y: coverTop + fh + gap, h: band },
    slots: cover.map((design, i) => ({ x: left + (i % k) * (fw + gap), y: i < k ? coverTop : coverTop + fh + band + 2 * gap, w: fw, h: fh, design })),
  }];
  const g = bestColumns(n, PORTRAIT, 0.88, 0.88, 0.18), gw = g.fw, gh = gw / PORTRAIT;
  plans.push({ kind: "gallery", designs: all, cols: g.cols, rows: Math.ceil(n / g.cols), slots: rowsOfFrames(all, g.cols, gw, gh, gw * 0.18, gh * 0.18, { x: 0.06, y: 0.06, w: 0.88, h: 0.88 }) });
  // Groups: designs not on the cover first, then everything again in a new order; never twice in one photo.
  const random = seeded(seed), deck = [...shuffled(all.filter(d => !cover.includes(d)), random), ...shuffled(cover, random)];
  let pos = 0;
  for (const size of groupSizes(n)) {
    const designs: number[] = [];
    while (designs.length < size) { const d = deck[pos++ % deck.length]; if (!designs.includes(d)) designs.push(d); }
    const [cols, rows] = groupShape(size), cell = 0.84 / Math.max(cols, rows), f = cell * 0.8;
    plans.push({ kind: "group", designs, cols, rows, slots: rowsOfFrames(designs, cols, f, f, cell - f, cell - f, { x: 0.08, y: 0.08, w: 0.84, h: 0.84 }) });
  }
  return plans.slice(0, count);
}

const FRAMES = "Every frame is identical: light natural oak with visible fine wood grain and a slim flat moulding, no mat, no glass, no glare, the same size and finish as every other frame. Inside each frame bright white 14-count Aida is stretched perfectly flat with the design centred, filling about 80% of the fabric opening, with a small even margin of plain Aida.";
const PHOTO = "SETTING AND PHOTOGRAPHY: a plain, smooth, matte wall in a soft warm off-white, nothing else in the photo: no props, plants, furniture, people, logos or watermarks. Straight-on front view, camera centred and level, every frame upright and square to the camera with no perspective tilt, all frames fully visible. Soft, even, diffused daylight from the front-left with a soft subtle shadow under each frame, accurate neutral white balance so the Aida stays white and the thread colours are true. Square photo; clean, calm, premium Etsy product photography.";

// The prompt for one photo of the set. Image 1 is the layout reference the server draws, image 2 the designs in order.
export function bundleImagePrompt(plan: BundleImage, title: string, total: number) {
  const count = plan.designs.length, band = coverBand();
  const fidelity = `DESIGN FIDELITY (most important): image 2 shows the ${count} designs in reading order (left to right, top to bottom), and image 1 shows which frame holds which. Each frame holds exactly its design from image 2 with the same subject, shapes, outlines, colours and every letter of any text. Do not swap, merge, redraw, simplify or invent designs, and add nothing else inside the frames.`;
  if (plan.kind === "cover") return [
    `A clean, bright, professional Etsy main listing photo (the cover) for a bundle of ${total} cross stitch patterns titled "${title}".`,
    "Image 1 is the exact layout to follow: frame positions, sizes, spacing and the text band. Recreate it as a real photograph.",
    `COMPOSITION: on a plain wall, a row of ${plan.cols} identical portrait rectangle frames at the top and a row of ${plan.cols} identical portrait rectangle frames at the bottom, evenly spaced and perfectly aligned. Across the middle, between the two rows, a full-width flat ${band.color} band (${band.hex}) runs edge to edge across the wall.`,
    `TEXT on the ${band.name} band, copied exactly from image 1 (same font, weight, size, colour and position): the ${band.font} typeface (a clean geometric sans-serif) in ${band.font} Bold, pure white (#FFFFFF), flat with no outline, shadow, glow or texture, both lines centred horizontally on the photo. Line 1, exactly "${total} in 1", with its letter height about ${Math.round(COVER_TEXT.count.size * 72)}% of the band's height (the band itself is about 26% of the photo height), centred at ${COVER_TEXT.count.at * 100}% of the band's height from its top. Line 2, exactly "${title.toUpperCase()}", all capitals with normal letter spacing, letter height about ${Math.round(COVER_TEXT.title.size * 72)}% of the band's height, centred at ${COVER_TEXT.title.at * 100}% of the band's height, never wider than 90% of the photo. Spell both lines exactly as given, keep the lettering perfectly crisp, straight and legible, and add no other text anywhere.`,
    fidelity, FRAMES, REAL_STITCH, PHOTO,
  ].join("\n\n");
  const arrangement = plan.kind === "gallery"
    ? `every one of the ${total} designs of the bundle in identical portrait rectangle frames, hung as an even gallery wall of ${plan.rows} rows with up to ${plan.cols} frames each (a shorter last row centred), even gaps between all frames`
    : `${count} identical square frames hung in an even grid of ${plan.rows} ${plan.rows === 1 ? "row" : "rows"} × ${plan.cols} columns with even gaps`;
  return [
    `A clean, bright, professional Etsy listing photo for a bundle of ${total} cross stitch patterns titled "${title}": ${arrangement}.`,
    "Image 1 is the exact layout to follow: frame positions, sizes and spacing. Recreate it as a real photograph.",
    fidelity, FRAMES, REAL_STITCH, PHOTO, "No text anywhere in the photo.",
  ].join("\n\n");
}
