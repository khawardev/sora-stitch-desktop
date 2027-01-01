import { FRAME_HOLES, HOOP_HOLES } from "./mockup-photo-grids";
import { createTintedStitchCanvas, getStitchStyle, PHOTO_STITCH_MAX } from "./stitch-texture";
import { facts, isListingGraphic, LISTING_GRAPHICS, renderListingGraphic, tracked } from "./listing-graphics";
import { loadCanvasFonts } from "./canvas-fonts";
import { hoopCrop } from "./pattern";
import type { Pattern } from "./types";
import { brand, brandLabel, themeFor, type Theme } from "./brand";
import { createGrid, GRID_WALL } from "./listing-grid";
import { HAND_CLEAN, HAND_COVERS, isHandClean, isHandCover, renderHandClean, renderHandCover } from "./hand-cover";

// Listing mockups: the pattern stitched with the real stitch (stitch-texture.ts) onto real Aida (photographed cells),
// either into photos of an empty oak frame and hoop (public/textures) or into scenes drawn in code. Every random
// detail comes from a seeded source, so the same pattern and scene always render identically.
// Listing cover templates: the chart stitched in a birch hoop with the shop's headings (see renderCover).
const COVER_SCENES = [
  { id: "cover-photo", label: "Cover: photo to pattern" },
  { id: "cover-made-from", label: "Cover: made from your photo" },
  { id: "cover-personalize", label: "Cover: personalize" },
] as const;
type CoverScene = (typeof COVER_SCENES)[number]["id"];
const isCover = (scene: string): scene is CoverScene => COVER_SCENES.some(s => s.id === scene);
const ALL_MOCKUP_SCENES = [
  { id: "frame-photo", label: "Oak frame on a wall" },
  { id: "frame-oatmeal", label: "Oak frame, oatmeal Aida" },
  { id: "flat-cream", label: "Flat on cream Aida, top-down" },
  { id: "hoop-photo", label: "Wooden hoop" },
  { id: "frame-christmas", label: "Christmas frame in hand" },
  { id: "hoop-christmas", label: "Christmas hoop in hand" },
  { id: "flat-linen", label: "Flat on linen, top-down" },
  { id: "painted-stripes", label: "Colour frame on stripes" },
  { id: "painted-gingham", label: "Colour frame on gingham" },
  ...COVER_SCENES,
  ...HAND_COVERS,
  ...HAND_CLEAN,
  ...LISTING_GRAPHICS,
] as const;
export type MockupSceneId = (typeof ALL_MOCKUP_SCENES)[number]["id"];
// Scenes not offered for now (the owner's choice); their drawing code stays so they can come back by deleting the id here.
const HIDDEN_SCENES: readonly MockupSceneId[] = ["frame-oatmeal", "flat-cream", "painted-stripes", "painted-gingham", "flat-linen"];
// The scenes the editor and the MCP offer.
export const MOCKUP_SCENES = ALL_MOCKUP_SCENES.filter(s => !HIDDEN_SCENES.includes(s.id));
// The picker's groups: mockups and infographics suit every listing; each listing type then has its own extras. The
// custom-portrait covers and the custom "how your order works" (photo upload, 48 hours) are for custom listings only.
export const MOCKUP_GROUPS: { label: string; ids: readonly MockupSceneId[] }[] = [
  { label: "Mockups · every listing", ids: ["frame-photo", "hoop-photo", "frame-christmas", "hoop-christmas"] },
  { label: "Hand-held covers · every listing", ids: HAND_COVERS.map(c => c.id) },
  { label: "Hand-held, clean · every listing", ids: HAND_CLEAN.map(c => c.id) },
  { label: "Infographics · every listing", ids: ["info-included", "info-sizes", "info-preview", "info-chart-styles"] },
  { label: "Single listing", ids: ["info-order-download"] },
  { label: "Bundle listing", ids: ["info-order-bundle"] },
  { label: "Custom listing", ids: ["cover-photo", "cover-made-from", "cover-personalize", "info-order"] },
];
// A listing's photos in Etsy slot order (eRank research, Nov 2026), by listing type. Single and bundle listings lead
// with an AI in-use hero made separately (slot 1), so these fill slots 2-8; a custom-from-photo listing leads with its
// covers, so its photos start at slot 1. The video follows.
export type ListingKind = "single" | "bundle" | "custom";
export const LISTING_KINDS: readonly ListingKind[] = ["single", "bundle", "custom"];
// shortcut: hoop-photo and frame-photo are left out of the downloads for now; put them back here to restore them.
export const LISTING_PHOTO_ORDER = {
  single: ["info-included", "info-sizes", "info-preview", "info-chart-styles", "info-order-download"],
  bundle: ["info-included", "info-sizes", "info-preview", "info-chart-styles", "info-order-bundle"],
  custom: ["cover-photo", "cover-made-from", "cover-personalize", "info-included", "info-sizes", "info-chart-styles", "info-order"],
} as const satisfies Record<ListingKind, readonly MockupSceneId[]>;
export const firstPhotoSlot = (kind: ListingKind) => (kind === "custom" ? 1 : 2);
// "02-hoop-photo.jpg": numbered by Etsy slot so file browsers list them in upload order.
export const listingPhotoName = (slot: number, label: string) => `${String(slot).padStart(2, "0")}-${label}`;
// The shop's own "No AI, all the patterns made by me" clip (2x speed), added to every cross stitch listing folder in the
// slot after the generated video.
export const CROSS_STITCH_MADE_BY_ME = "/videos/cross-stitch-made-by-me.mp4";
// Drawn-in-code oak frame and hoop: not listing mockups, but the AI photo's layout references (any frame shape) and
// the stand-ins for the photo scenes when their photos can't load.
type ReferenceScene = "frame-wall" | "hoop-light";
// Photo scenes: the photo (1254px square), its fabric area and hole grid in photo pixels, motif share. Stitches go on
// the photo's own fabric; `fabric` instead replaces it (oatmeal Aida in the same frame).
type PhotoArea = { x: number; y: number; w: number; h: number; round?: boolean };
const PHOTO_SCENES: Partial<Record<MockupSceneId, { file: string; area: PhotoArea; holes?: { xs: number[]; ys: number[] }; fabric?: Fabric; fill: number; fallback: ReferenceScene }>> = {
  "frame-photo": { file: "frame-oak.jpg", area: { x: 153, y: 151, w: 945, h: 941 }, holes: FRAME_HOLES, fill: 0.84, fallback: "frame-wall" },
  "frame-oatmeal": { file: "frame-oak.jpg", area: { x: 153, y: 151, w: 945, h: 941 }, holes: FRAME_HOLES, fabric: "oatmeal", fill: 0.84, fallback: "frame-wall" },
  // The hoop's inner rim, fitted to the solid wood edge in the photo (the old box sat 5px low and inside the rim, leaving a strip of the photo's own fabric).
  "hoop-photo": { file: "hoop-oak.jpg", area: { x: 124.4, y: 129.4, w: 984.2, h: 1016.5, round: true }, holes: HOOP_HOLES, fill: 0.8, fallback: "hoop-light" },
  // No hole grid measured for these two: the fabric is redrawn (stitchIntoPhoto).
  "frame-christmas": { file: "frame-christmas.jpg", area: { x: 257, y: 210, w: 729, h: 757 }, fill: 0.84, fallback: "frame-wall" },
  "hoop-christmas": { file: "hoop-christmas.jpg", area: { x: 205, y: 189, w: 815, h: 853, round: true }, fill: 0.8, fallback: "hoop-light" },
};
const PHOTO_SIZE = 1254;

type Rng = () => number;
type Rgb = [number, number, number];
const OAK: Rgb = [208, 170, 122], BIRCH: Rgb = [220, 186, 140];

function seeded(seed: number): Rng {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}
function tone(rgb: number[], scale: number, lift = 0, alpha = 1) {
  return `rgba(${rgb.map(v => Math.max(0, Math.min(255, Math.round(v * scale + lift)))).join(",")},${alpha})`;
}

// Smooth 1-D value noise in 0..1, summed over three octaves.
function noise1d(length: number, rng: Rng) {
  const octaves = [[length / 3, 0.55], [length / 11, 0.3], [length / 37, 0.15]].map(([period, weight]) => {
    const points = Array.from({ length: Math.ceil(length / Math.max(1, period)) + 2 }, rng);
    return { period: Math.max(1, period), weight, points };
  });
  return (t: number) => octaves.reduce((sum, { period, weight, points }) => {
    const p = t / period, i = Math.floor(p), f = p - i, s = f * f * (3 - 2 * f);
    return sum + weight * (points[i] * (1 - s) + points[i + 1] * s);
  }, 0);
}

function grainOverlay(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, strength: number, rng: Rng) {
  const tile = makeCanvas(128, 128), t = tile.getContext("2d")!, image = t.createImageData(128, 128);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = rng() * 255;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
    image.data[i + 3] = 255 * strength;
  }
  t.putImageData(image, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = "overlay";
  ctx.fillStyle = ctx.createPattern(tile, "repeat")!;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

// Straight-grain timber: tones vary across the board and stretch along it, with a gentle wander and pores.
function timber(width: number, height: number, base: number[], along: "x" | "y", rng: Rng) {
  const across = Math.ceil(along === "x" ? height : width), length = Math.ceil(along === "x" ? width : height), step = 6;
  const small = makeCanvas(along === "x" ? length / step : across, along === "x" ? across : length / step);
  const g = small.getContext("2d")!, image = g.createImageData(small.width, small.height);
  const rings = noise1d(across * 4, rng), wander = noise1d(length, rng), fine = noise1d(across * 4, rng);
  for (let a = 0; a < length / step; a++) {
    const drift = (wander(a * step) - 0.5) * across * 0.06;
    for (let c = 0; c < across; c++) {
      const r = rings((c + drift) * 3), band = Math.pow(Math.abs(Math.sin(r * Math.PI * 9)), 10), pore = fine((c + drift) * 4);
      const shade = 0.87 + r * 0.2 - band * 0.16 - (pore > 0.75 ? 0.05 : 0);
      const i = (along === "x" ? c * small.width + a : a * small.width + c) * 4;
      image.data[i] = base[0] * shade; image.data[i + 1] = base[1] * shade; image.data[i + 2] = base[2] * shade; image.data[i + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);
  const out = makeCanvas(width, height), o = out.getContext("2d")!;
  o.imageSmoothingEnabled = true;
  o.imageSmoothingQuality = "high";
  o.drawImage(small, 0, 0, out.width, out.height);
  grainOverlay(o, 0, 0, out.width, out.height, 0.06, rng);
  return out;
}

function wall(ctx: CanvasRenderingContext2D, size: number, rng: Rng) {
  const light = ctx.createLinearGradient(0, 0, size * 0.6, size);
  light.addColorStop(0, "#f2ebe1");
  light.addColorStop(1, "#e2d8ca");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, size, size);
  grainOverlay(ctx, 0, 0, size, size, 0.025, rng);
}

function background(ctx: CanvasRenderingContext2D, scene: MockupSceneId | ReferenceScene, size: number, rng: Rng) {
  if (scene === "frame-wall") wall(ctx, size, rng);
  if (scene === "hoop-light") {
    const sweep = ctx.createRadialGradient(size * 0.4, size * 0.3, size * 0.1, size / 2, size / 2, size * 0.85);
    sweep.addColorStop(0, "#f9f6f1");
    sweep.addColorStop(1, "#e6dfd4");
    ctx.fillStyle = sweep;
    ctx.fillRect(0, 0, size, size);
    grainOverlay(ctx, 0, 0, size, size, 0.025, rng);
  }
}

// Photographed fabrics (public/textures, built from real photos): per fabric, 256 real cells cut between its holes
// (16 × 16 atlas of 32px squares), plus the frame and hoop photos. Loaded once before rendering; without them (load
// failed, or a caller that didn't wait) the procedural fabric and the drawn frame and hoop are used.
const TEXTURE_CELL = 32, TEXTURE_COLS = 16;
// Which photo each fabric uses. "tint": a neutral photo brightened and coloured by FABRICS; otherwise its own colour.
const FABRIC_PHOTOS = {
  white: { file: "aida-cells.png", tint: true },
  ivory: { file: "aida-cells.png", tint: true },
  cream: { file: "aida-cells.png", tint: true },
  oatmeal: { file: "aida-oatmeal.png", tint: false },
  crisp: { file: "aida-crisp.png", tint: false },
  linen: { file: "aida-linen.png", tint: false },
  frameAida: { file: "aida-frame.png", tint: false },
  hoopAida: { file: "aida-cells.png", tint: true },
};
let textures: { images: Record<string, CanvasImageSource> } | null = null, texturesLoading: Promise<void> | null = null;
const browserTexture = (file: string) => new Promise<CanvasImageSource>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error("Mockup textures failed to load."));
  image.src = `/textures/${file}`;
});
export function loadMockupTextures(load: (file: string) => Promise<CanvasImageSource> = browserTexture) {
  const files = [...new Set([...Object.values(FABRIC_PHOTOS), ...Object.values(PHOTO_SCENES), ...HAND_COVERS].map(f => f.file))];
  // Fonts too: the infographic scenes set Cormorant headings and Manrope labels on the canvas.
  return texturesLoading ??= Promise.all([Promise.all(files.map(load)), loadCanvasFonts()]).then(([images]) => {
    textures = { images: Object.fromEntries(files.map((f, i) => [f, images[i]])) };
  }).catch(() => { texturesLoading = null; });
}

// Aida as it looks in shop photos: square blocks of tightly woven thread, each gently domed and lit from the top
// left, separated by shallow channels with a dark hole at every corner. Blocks are pre-drawn in a few tones and
// stamped, so even a large fabric stays cheap to draw.
// Fabric colours: bright white Aida, natural oatmeal Aida and soft ivory, as in shop photos; crisp (open-weave
// white Aida) and linen (fine white evenweave) exist as photos only, their colours are for the procedural fallback.
export const FABRICS = { white: [250, 248, 243], oatmeal: [232, 218, 194], ivory: [244, 238, 226], crisp: [252, 252, 252], linen: [236, 237, 238], cream: [240, 230, 210], frameAida: [238, 230, 220], hoopAida: [255, 244, 228] } satisfies Record<string, Rgb>;
export type Fabric = keyof typeof FABRICS;

function aidaBlock(base: number[], pitch: number, shade: number) {
  const size = Math.max(1, Math.ceil(pitch)), tile = makeCanvas(size, size), g = tile.getContext("2d")!;
  g.scale(size / pitch, size / pitch);
  const gap = pitch * 0.08, edge = pitch - gap;
  g.fillStyle = tone(base, shade);
  g.beginPath();
  g.roundRect(gap / 2, gap / 2, edge, edge, pitch * 0.3);
  g.fill();
  if (pitch < 6) return tile;
  g.globalCompositeOperation = "source-atop";
  // Weave: a 3 × 3 checker of warp and weft floats, each a small rounded bump running across or down the block.
  const n = 3, cell = edge / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = gap / 2 + i * cell, y = gap / 2 + j * cell, across = (i + j) % 2 === 0;
    const bump = across ? g.createLinearGradient(0, y, 0, y + cell) : g.createLinearGradient(x, 0, x + cell, 0);
    bump.addColorStop(0, "rgba(120,100,70,0.05)");
    bump.addColorStop(0.4, "rgba(255,255,255,0.14)");
    bump.addColorStop(1, "rgba(120,100,70,0.08)");
    g.fillStyle = bump;
    g.fillRect(x, y, cell, cell);
  }
  // Each block domes up a little: bright toward the light, shaded on the far side.
  const dome = g.createLinearGradient(0, 0, pitch, pitch);
  dome.addColorStop(0, "rgba(255,255,255,0.22)");
  dome.addColorStop(0.45, "rgba(255,255,255,0)");
  dome.addColorStop(1, "rgba(100,80,50,0.12)");
  g.fillStyle = dome;
  g.fillRect(0, 0, pitch, pitch);
  return tile;
}

function aida(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, pitch: number, originX: number, originY: number, rng: Rng, fabric: Fabric = "crisp") {
  const base = FABRICS[fabric];
  const startX = originX - Math.ceil((originX - x) / pitch) * pitch, startY = originY - Math.ceil((originY - y) / pitch) * pitch;
  const photo = FABRIC_PHOTOS[fabric], cells = textures?.images[photo.file];
  if (cells) {
    // Real cells, each landing exactly on one stitch square (rounded edges so neighbours meet with no hairline gap).
    for (let by = startY; by < y + h; by += pitch) for (let bx = startX; bx < x + w; bx += pitch) {
      const n = Math.floor(rng() * TEXTURE_COLS * TEXTURE_COLS), dx = Math.round(bx), dy = Math.round(by);
      ctx.drawImage(cells, (n % TEXTURE_COLS) * TEXTURE_CELL, Math.floor(n / TEXTURE_COLS) * TEXTURE_CELL, TEXTURE_CELL, TEXTURE_CELL, dx, dy, Math.round(bx + pitch) - dx, Math.round(by + pitch) - dy);
    }
    if (!photo.tint) return;
    // The photo is a touch grey; lift it to the bright, clean Aida of shop photos, then apply the fabric colour.
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.fillRect(x, y, w, h);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = tone(base, 1);
    ctx.fillRect(x, y, w, h);
    ctx.globalCompositeOperation = "source-over";
    return;
  }
  // The channels between blocks sit a little lower and catch less light.
  ctx.fillStyle = tone(base, 0.9);
  ctx.fillRect(x, y, w, h);
  // Natural fabrics vary more from block to block (slub and fleck in the yarn).
  const vary = fabric === "oatmeal" ? 0.04 : 0.014;
  const blocks = Array.from({ length: 5 }, (_, k) => aidaBlock(base, pitch, 0.995 - vary / 2 + (k / 4) * vary));
  for (let by = startY; by < y + h; by += pitch) for (let bx = startX; bx < x + w; bx += pitch) ctx.drawImage(blocks[Math.floor(rng() * blocks.length)], bx, by, pitch, pitch);
  // Holes where four blocks meet: soft dark wells rather than hard squares.
  const r = Math.max(0.8, pitch * 0.13), well = makeCanvas(r * 2, r * 2), d = well.getContext("2d")!, g = d.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, tone(base, 0.45, 0, 0.75));
  g.addColorStop(0.55, tone(base, 0.6, 0, 0.45));
  g.addColorStop(1, tone(base, 0.8, 0, 0));
  d.fillStyle = g;
  d.fillRect(0, 0, r * 2, r * 2);
  for (let by = startY; by <= y + h + pitch; by += pitch) for (let bx = startX; bx <= x + w + pitch; bx += pitch) ctx.drawImage(well, bx - r, by - r);
}

// One cross stitch as it looks in shop photos: two plump legs of two-strand floss, the "/" underneath and the "\"
// on top. Each leg swells in the middle and is pinched into the corner holes, so a finished stitch reads as a soft
// pillow lit from the top left with a satin sheen, and neighbouring stitches pack into a pebbled surface.
function stitchTile(rgb: number[], pitch: number, rng: Rng, halfStitch = false, dense = false) {
  // The same real stitch the editor's Stitches view draws, so mockups match what the seller sees on the canvas.
  if (pitch >= 4) {
    const pad = Math.ceil(pitch * 0.2), size = Math.ceil(pitch + pad * 2), tile = makeCanvas(size, size);
    // Each variant a slightly different shade (±5%, floss never lies perfectly even), so a flat area reads as a lively
    // stitched surface, not identical copies of one stitch.
    const shade = 1 + (rng() - 0.5) * 0.1, varied = rgb.map(v => Math.min(255, v * shade));
    // Drawn at 2× and scaled down smoothly: crisper than sampling straight at mockup size (8-14px), and still small
    // enough to use the listing-photo stitch (PHOTO_STITCH_MAX). Solid stitches always use the close-up one.
    const smallest = getStitchStyle() === "solid" ? PHOTO_STITCH_MAX + 1 : 1;
    const tc = tile.getContext("2d")!;
    tc.imageSmoothingEnabled = true;
    tc.imageSmoothingQuality = "high";
    tc.drawImage(createTintedStitchCanvas(varied, Math.max(smallest, pitch <= PHOTO_STITCH_MAX ? Math.min(PHOTO_STITCH_MAX, Math.ceil(pitch * 2)) : Math.ceil(pitch)), halfStitch, dense), pad, pad, pitch, pitch);
    return { tile, pad };
  }
  const pad = Math.ceil(pitch * 0.2), size = Math.ceil(pitch + pad * 2), tile = makeCanvas(size, size), ctx = tile.getContext("2d")!;
  const centre = pad + pitch / 2, jitter = () => (rng() - 0.5) * pitch * 0.05;
  // Pale floss keeps its brightness with gentle shading; dark floss is lifted so its sheen still reads.
  const luma = (0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2]) / 255, contrast = 1 - 0.78 * luma, dark = Math.max(...rgb) < 70 ? 1.5 : 1;
  const colour = (scale: number, lift = 0, alpha = 1) => tone(rgb, scale * dark, lift, alpha);
  const detail = pitch >= 8;
  // A leg's outline: a spindle from hole to hole, `half` wide at its fullest.
  const spindle = (length: number, half: number, offset = 0) => {
    const h = half / 0.75;
    ctx.beginPath();
    ctx.moveTo(-length / 2, offset);
    ctx.bezierCurveTo(-length * 0.36, offset - h, length * 0.36, offset - h, length / 2, offset);
    ctx.bezierCurveTo(length * 0.36, offset + h, -length * 0.36, offset + h, -length / 2, offset);
    ctx.closePath();
  };
  // A half stitch is only the bottom-left to top-right leg.
  for (const leg of halfStitch ? [0] : [0, 1]) {
    const angle = leg ? Math.PI / 4 : -Math.PI / 4, length = pitch * Math.SQRT2 * (0.97 + rng() * 0.04), half = pitch * (0.35 + rng() * 0.04);
    ctx.save();
    ctx.translate(centre + jitter(), centre + jitter());
    ctx.rotate(angle + (rng() - 0.5) * 0.06);
    // The top leg sits on the bottom one and casts a soft shadow onto it.
    if (leg) {
      ctx.shadowColor = `rgba(25,15,8,${0.3 + 0.15 * contrast})`;
      ctx.shadowBlur = Math.max(1, pitch * 0.14);
      ctx.shadowOffsetX = pitch * 0.03;
      ctx.shadowOffsetY = pitch * 0.05;
    }
    spindle(length, half);
    ctx.fillStyle = colour(1 - 0.12 * contrast);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.save();
    spindle(length, half);
    ctx.clip();
    // Rounded across its width: full colour on the crown, falling into shade at both edges.
    const round = ctx.createLinearGradient(0, -half, 0, half);
    round.addColorStop(0, colour(1 - 0.5 * contrast));
    round.addColorStop(0.3, colour(1 + 0.04 * contrast, 10 * contrast));
    round.addColorStop(0.5, colour(1 - 0.06 * contrast));
    round.addColorStop(0.7, colour(1 + 0.02 * contrast, 6 * contrast));
    round.addColorStop(1, colour(1 - 0.55 * contrast));
    ctx.fillStyle = round;
    ctx.fillRect(-length / 2, -half, length, half * 2);
    if (detail) {
      // Two strands lie side by side: a faint groove between them, softly twisted.
      const groove = jitter() * 0.6;
      ctx.lineCap = "round";
      ctx.strokeStyle = colour(0.6, 0, 0.18);
      ctx.lineWidth = pitch * 0.05;
      ctx.beginPath(); ctx.moveTo(-length * 0.4, groove); ctx.lineTo(length * 0.4, groove); ctx.stroke();
      ctx.lineWidth = Math.max(0.4, pitch * 0.03);
      ctx.strokeStyle = colour(0.65, 0, 0.07);
      for (let t = -length / 2; t < length / 2; t += pitch * 0.16) for (const side of [-1, 1]) {
        const y0 = groove + side * half * 0.1, y1 = groove + side * half * 0.85;
        ctx.beginPath(); ctx.moveTo(t, y0); ctx.lineTo(t + pitch * 0.07, y1); ctx.stroke();
      }
      // Fibre fuzz: tiny light and dark flecks, the slightly hairy surface of cotton floss.
      ctx.lineWidth = Math.max(0.3, pitch * 0.02);
      for (let k = 0; k < 10; k++) {
        const t = (rng() - 0.5) * length * 0.75, at = (rng() - 0.5) * half * 1.6;
        ctx.strokeStyle = rng() < 0.5 ? "rgba(255,255,255,0.13)" : colour(0.6, 0, 0.13);
        ctx.beginPath(); ctx.moveTo(t, at); ctx.lineTo(t + pitch * (0.06 + rng() * 0.1), at + (rng() - 0.5) * pitch * 0.05); ctx.stroke();
      }
    }
    // The thread dives into the fabric at both ends.
    const dive = ctx.createLinearGradient(-length / 2, 0, length / 2, 0);
    dive.addColorStop(0, "rgba(20,12,6,0.6)");
    dive.addColorStop(0.16, "rgba(20,12,6,0)");
    dive.addColorStop(0.84, "rgba(20,12,6,0)");
    dive.addColorStop(1, "rgba(20,12,6,0.6)");
    ctx.fillStyle = dive;
    ctx.fillRect(-length / 2, -half, length, half * 2);
    ctx.restore();
    ctx.restore();
  }
  // The finished stitch domes like a pillow: a satin highlight just up and left of centre, rolling into shade
  // toward its rim and more so on the side away from the light.
  ctx.globalCompositeOperation = "source-atop";
  const hx = centre - pitch * 0.1, hy = centre - pitch * 0.12;
  const glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, pitch * 0.42);
  glow.addColorStop(0, `rgba(255,255,255,${0.14 + 0.22 * contrast})`);
  glow.addColorStop(0.45, `rgba(255,255,255,${0.04 + 0.06 * contrast})`);
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  const rim = ctx.createRadialGradient(centre - pitch * 0.05, centre - pitch * 0.05, pitch * 0.22, centre, centre, pitch * 0.78);
  rim.addColorStop(0, "rgba(20,10,5,0)");
  rim.addColorStop(1, `rgba(20,10,5,${0.1 + 0.32 * contrast})`);
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, size, size);
  const fall = ctx.createLinearGradient(pad, pad, pad + pitch, pad + pitch);
  fall.addColorStop(0, "rgba(255,250,240,0.05)");
  fall.addColorStop(0.5, "rgba(0,0,0,0)");
  fall.addColorStop(1, `rgba(20,10,5,${0.08 + 0.1 * contrast})`);
  ctx.fillStyle = fall;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "source-over";
  return { tile, pad };
}

function occupiedBounds(p: Pattern) {
  let left = p.width, top = p.height, right = -1, bottom = -1;
  p.cells.forEach((c, i) => {
    if (c < 0) return;
    const x = i % p.width, y = Math.floor(i / p.width);
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  });
  if (right < 0) throw new Error("Add some stitches before creating a mockup.");
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

// Stitch size that zooms the motif until it spans 80% of the fabric (`boxWide` × `boxHigh`). Inside a hoop `radius`
// also caps it so the stitch farthest from the centre (`reach`, in stitches) stays within the circle.
export function mockupPitch(stitchesWide: number, stitchesHigh: number, boxWide: number, boxHigh = boxWide, radius = Infinity, reach = Math.hypot(stitchesWide, stitchesHigh) / 2) {
  return Math.max(2, Math.min(boxWide / stitchesWide, boxHigh / stitchesHigh, radius / reach));
}


function stitchLayer(p: Pattern, bounds: ReturnType<typeof occupiedBounds>, pitch: number, rng: Rng, dense = false) {
  const variants = p.palette.map(thread => Array.from({ length: 6 }, () => stitchTile(thread.rgb, pitch, rng, thread.half, dense)));
  // Photo and procedural (half) stitch tiles have different padding; each is offset by its own.
  const pad = Math.max(...variants.map(v => v[0].pad)), layer = makeCanvas(bounds.width * pitch + pad * 2, bounds.height * pitch + pad * 2), ctx = layer.getContext("2d")!;
  for (let y = 0; y < bounds.height; y++) for (let x = 0; x < bounds.width; x++) {
    const c = p.cells[(bounds.top + y) * p.width + bounds.left + x];
    if (c >= 0) { const v = variants[c][Math.floor(rng() * 6)]; ctx.drawImage(v.tile, x * pitch + pad - v.pad, y * pitch + pad - v.pad); }
  }
  // Where stitch corners meet, the thread is pulled down into a shared hole: a small soft dimple at each corner of
  // every stitch gives the quilted look of real cross stitch.
  if (pitch >= 5) {
    const r = pitch * 0.13, dimple = makeCanvas(r * 2, r * 2), d = dimple.getContext("2d")!, g = d.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, "rgba(30,16,8,0.72)");
    g.addColorStop(0.6, "rgba(30,16,8,0.26)");
    g.addColorStop(1, "rgba(40,22,12,0)");
    d.fillStyle = g;
    d.fillRect(0, 0, r * 2, r * 2);
    const seen = new Set<number>();
    for (let y = 0; y < bounds.height; y++) for (let x = 0; x < bounds.width; x++) {
      if (p.cells[(bounds.top + y) * p.width + bounds.left + x] < 0) continue;
      for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
        const key = cy * (bounds.width + 1) + cx;
        if (seen.has(key)) continue;
        seen.add(key);
        ctx.drawImage(dimple, pad + cx * pitch - r, pad + cy * pitch - r);
      }
    }
  }
  return { layer, pad };
}

// Fabric, stitches, daylight falloff and the inner shadow cast by the frame or hoop, all clipped to `shape`.
function stitchedFabric(ctx: CanvasRenderingContext2D, p: Pattern, shape: (ctx: CanvasRenderingContext2D) => void, x: number, y: number, w: number, h: number, boxWide: number, boxHigh: number, ellipse: [number, number] | null, rng: Rng, fabric: Fabric = "crisp", dense = true) {
  const bounds = occupiedBounds(p);
  // Inside a hoop or oval, the stitch farthest out (measured relative to the ellipse) must stay within 94% of it.
  let reach = 0;
  if (ellipse) p.cells.forEach((c, i) => {
    if (c < 0) return;
    const dx = Math.abs((i % p.width) - bounds.left + 0.5 - bounds.width / 2) + 0.5, dy = Math.abs(Math.floor(i / p.width) - bounds.top + 0.5 - bounds.height / 2) + 0.5;
    reach = Math.max(reach, Math.hypot(dx / ellipse[0], dy / ellipse[1]));
  });
  const pitch = mockupPitch(bounds.width, bounds.height, boxWide, boxHigh, ellipse ? 0.94 : Infinity, reach || 1);
  const left = Math.round(x + (w - bounds.width * pitch) / 2), top = Math.round(y + (h - bounds.height * pitch) / 2);
  ctx.save();
  ctx.beginPath();
  shape(ctx);
  ctx.clip();
  aida(ctx, x, y, w, h, pitch, left, top, rng, fabric);
  // Light and grain on the fabric only: laid over the stitches they wash the floss colours out.
  const light = ctx.createLinearGradient(x, y, x + w * 0.7, y + h);
  light.addColorStop(0, "rgba(255,252,245,0.1)");
  light.addColorStop(1, "rgba(90,70,45,0.07)");
  ctx.fillStyle = light;
  ctx.fillRect(x, y, w, h);
  grainOverlay(ctx, x, y, w, h, 0.03, rng);
  const { layer, pad } = stitchLayer(p, bounds, pitch, rng, dense);
  ctx.shadowColor = "rgba(60,40,20,0.35)";
  ctx.shadowBlur = Math.max(1, pitch * 0.25);
  ctx.shadowOffsetX = pitch * 0.06;
  ctx.shadowOffsetY = pitch * 0.12;
  ctx.drawImage(layer, left - pad, top - pad);
  ctx.shadowColor = "transparent";
  const inner = Math.min(w, h) * 0.022;
  ctx.shadowColor = "rgba(50,32,15,0.45)";
  ctx.shadowBlur = inner;
  ctx.shadowOffsetX = inner * 0.3;
  ctx.shadowOffsetY = inner * 0.5;
  ctx.beginPath();
  ctx.rect(x - w, y - h, w * 3, h * 3);
  shape(ctx);
  ctx.fillStyle = "#000";
  ctx.fill("evenodd");
  ctx.restore();
}

// Frame finishes: oak or painted moulding.
type FrameStyle = { paint?: Rgb; fabric?: Fabric };

function frame(ctx: CanvasRenderingContext2D, p: Pattern, X: number, Y: number, W: number, H: number, rng: Rng, style: FrameStyle = {}) {
  const { paint, fabric = "crisp" } = style, wood = OAK;
  const S = Math.min(W, H), b = S * 0.058, FW = W - 2 * b, FH = H - 2 * b;
  // Wide soft wall shadow plus a tight contact shadow.
  for (const [blur, offsetX, offsetY, alpha] of [[S * 0.06, S * 0.01, S * 0.035, 0.28], [S * 0.012, S * 0.003, S * 0.008, 0.3]]) {
    ctx.save();
    ctx.shadowColor = `rgba(70,48,25,${alpha})`;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = offsetX;
    ctx.shadowOffsetY = offsetY;
    ctx.fillStyle = tone(paint ?? wood, 1);
    ctx.fillRect(X, Y, W, H);
    ctx.restore();
  }
  // Four mitred rails, grain along each rail, lit from the top left.
  const rails: [number[][], "x" | "y", number, number, number][] = [
    [[[X, Y], [X + W, Y], [X + W - b, Y + b], [X + b, Y + b]], "x", 1.05, X, Y],
    [[[X + W, Y], [X + W, Y + H], [X + W - b, Y + H - b], [X + W - b, Y + b]], "y", 0.93, X + W - b, Y],
    [[[X, Y + H], [X + W, Y + H], [X + W - b, Y + H - b], [X + b, Y + H - b]], "x", 0.9, X, Y + H - b],
    [[[X, Y], [X, Y + H], [X + b, Y + H - b], [X + b, Y + b]], "y", 1.02, X, Y],
  ];
  for (const [points, along, light, railX, railY] of rails) {
    ctx.save();
    ctx.beginPath();
    points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.clip();
    if (paint) {
      ctx.fillStyle = tone(paint, light);
      ctx.fillRect(railX, railY, along === "x" ? W : b, along === "x" ? b : H);
      grainOverlay(ctx, railX, railY, along === "x" ? W : b, along === "x" ? b : H, 0.035, rng);
    } else ctx.drawImage(timber(along === "x" ? W : b, along === "x" ? b : H, wood.map(v => v * light), along, rng), railX, railY);
    // Moulding profile: the outer half catches the light, the face rolls into shade toward the fabric.
    // Painted frames are glossy, so they get a bright specular band along the rounded crown.
    const [ox, oy] = points[0], [ix, iy] = points[3], profile = along === "x" ? ctx.createLinearGradient(0, oy, 0, iy) : ctx.createLinearGradient(ox, 0, ix, 0);
    const stops: [number, string][] = paint
      ? [[0, "rgba(0,0,0,0.12)"], [0.12, "rgba(255,255,255,0.05)"], [0.32, "rgba(255,255,255,0.3)"], [0.5, "rgba(255,255,255,0.02)"], [1, "rgba(0,0,0,0.28)"]]
      : [[0, "rgba(255,248,235,0.14)"], [0.45, "rgba(255,248,235,0.04)"], [1, "rgba(80,50,20,0.16)"]];
    for (const [at, colour] of stops) profile.addColorStop(at, colour);
    ctx.fillStyle = profile;
    ctx.fillRect(X, Y, W, H);
    ctx.restore();
  }
  ctx.strokeStyle = "rgba(110,75,40,0.4)";
  ctx.lineWidth = Math.max(1, S * 0.0012);
  ctx.beginPath();
  for (const [ox, oy, ix, iy] of [[X, Y, X + b, Y + b], [X + W, Y, X + W - b, Y + b], [X, Y + H, X + b, Y + H - b], [X + W, Y + H, X + W - b, Y + H - b]]) {
    ctx.moveTo(ox, oy);
    ctx.lineTo(ix, iy);
  }
  ctx.stroke();
  // Crisp outer arris: highlight on the lit edges, shade on the far edges.
  const arris = Math.max(1, S * 0.0018);
  ctx.fillStyle = "rgba(255,246,228,0.55)";
  ctx.fillRect(X, Y, W, arris);
  ctx.fillRect(X, Y, arris, H);
  ctx.fillStyle = "rgba(90,60,30,0.4)";
  ctx.fillRect(X, Y + H - arris, W, arris);
  ctx.fillRect(X + W - arris, Y, arris, H);
  stitchedFabric(ctx, p, c => c.rect(X + b, Y + b, FW, FH), X + b, Y + b, FW, FH, FW * 0.8, FH * 0.8, null, rng, fabric);
  // Inner lip where the fabric meets the moulding.
  const lip = Math.max(1, b * 0.08);
  ctx.fillStyle = "rgba(95,62,30,0.45)";
  ctx.fillRect(X + b - lip, Y + b - lip, FW + lip * 2, lip);
  ctx.fillRect(X + b - lip, Y + b - lip, lip, FH + lip * 2);
  ctx.fillStyle = "rgba(255,244,224,0.45)";
  ctx.fillRect(X + b - lip, Y + b + FH, FW + lip * 2, lip);
  ctx.fillRect(X + b + FW, Y + b - lip, lip, FH + lip * 2);
}

function ring(ctx: CanvasRenderingContext2D, cx: number, cy: number, r0: number, r1: number, base: number[], rng: Rng) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r1, 0, Math.PI * 2);
  ctx.moveTo(cx + r0, cy);
  ctx.arc(cx, cy, r0, 0, Math.PI * 2, true);
  ctx.clip("evenodd");
  ctx.fillStyle = tone(base, 1);
  ctx.fillRect(cx - r1, cy - r1, r1 * 2, r1 * 2);
  for (let i = 0; i < 90; i++) {
    const start = rng() * Math.PI * 2;
    ctx.strokeStyle = tone(base, rng() < 0.7 ? 0.82 : 1.08, 0, 0.08 + rng() * 0.12);
    ctx.lineWidth = 0.5 + rng() * (r1 - r0) * 0.05;
    ctx.beginPath();
    ctx.arc(cx, cy, r0 + rng() * (r1 - r0), start, start + 0.3 + rng() * 1.4);
    ctx.stroke();
  }
  // Rounded hoop profile: bright crown, shaded edges, darker away from the light.
  const profile = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
  profile.addColorStop(0, "rgba(70,45,20,0.25)");
  profile.addColorStop(0.45, "rgba(255,248,232,0.2)");
  profile.addColorStop(1, "rgba(70,45,20,0.3)");
  ctx.fillStyle = profile;
  ctx.fillRect(cx - r1, cy - r1, r1 * 2, r1 * 2);
  const light = ctx.createLinearGradient(cx - r1, cy - r1, cx + r1, cy + r1);
  light.addColorStop(0, "rgba(255,245,225,0.25)");
  light.addColorStop(0.5, "rgba(255,245,225,0)");
  light.addColorStop(1, "rgba(60,35,10,0.25)");
  ctx.fillStyle = light;
  ctx.fillRect(cx - r1, cy - r1, r1 * 2, r1 * 2);
  ctx.restore();
}

function brass(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ridges: number) {
  const metal = ctx.createLinearGradient(0, y, 0, y + h);
  metal.addColorStop(0, "#6e501a");
  metal.addColorStop(0.3, "#f4dc96");
  metal.addColorStop(0.55, "#b8913f");
  metal.addColorStop(1, "#5a4114");
  ctx.fillStyle = metal;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgba(60,40,10,0.45)";
  ctx.lineWidth = Math.max(1, w / ridges / 3);
  ctx.beginPath();
  for (let i = 1; i < ridges; i++) {
    ctx.moveTo(x + (w * i) / ridges, y);
    ctx.lineTo(x + (w * i) / ridges, y + h);
  }
  ctx.stroke();
}

function hoop(ctx: CanvasRenderingContext2D, p: Pattern, cx: number, cy: number, R: number, rng: Rng) {
  const wood = BIRCH;
  const inner = R * 0.045, outer = R * 0.055, edge = R + inner + outer, top = cy - edge;
  for (const [blur, offsetX, offsetY, alpha] of [[R * 0.08, R * 0.02, R * 0.05, 0.3], [R * 0.015, R * 0.004, R * 0.01, 0.3]]) {
    ctx.save();
    ctx.shadowColor = `rgba(55,35,15,${alpha})`;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = offsetX;
    ctx.shadowOffsetY = offsetY;
    ctx.fillStyle = tone(wood, 1);
    ctx.beginPath();
    ctx.arc(cx, cy, edge, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - R * 0.1, top - R * 0.075, R * 0.2, R * 0.1);
    ctx.restore();
  }
  stitchedFabric(ctx, p, c => { c.moveTo(cx + R, cy); c.arc(cx, cy, R, 0, Math.PI * 2); }, cx - R, cy - R, R * 2, R * 2, R * 1.6, R * 1.6, [R, R], rng);
  ring(ctx, cx, cy, R, R + inner, wood.map(v => v * 1.03), rng);
  ring(ctx, cx, cy, R + inner, edge, wood, rng);
  ctx.lineWidth = Math.max(1, R * 0.003);
  ctx.strokeStyle = "rgba(90,58,25,0.45)";
  for (const r of [R, R + inner, edge]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Brass tension screw through two wooden lugs at the top of the outer ring.
  const lugW = R * 0.09, lugH = R * 0.095, gap = R * 0.014;
  for (const side of [-1, 1]) ctx.drawImage(timber(lugW, lugH, wood.map(v => v * 0.95), "y", rng), side < 0 ? cx - gap / 2 - lugW : cx + gap / 2, top - lugH * 0.75);
  ctx.fillStyle = "rgba(70,45,20,0.6)";
  ctx.fillRect(cx - gap / 2, top - lugH * 0.75, gap, lugH);
  const screwY = top - lugH * 0.45, screwH = R * 0.038;
  brass(ctx, cx - R * 0.18, screwY - screwH / 2, R * 0.32, screwH, 28);
  brass(ctx, cx + R * 0.14, screwY - screwH * 1.1, R * 0.07, screwH * 2.2, 12);
  brass(ctx, cx - R * 0.205, screwY - screwH * 0.8, R * 0.03, screwH * 1.6, 3);
}

// The cover templates' hoop: pale birch rings round a perfect circle, matte black screw hardware, the chart stitched
// on Aida at its own stitch size inside. `R`: outer radius; drawn on a 900-unit scale like the template artwork.
function birchHoop(ctx: CanvasRenderingContext2D, p: Pattern, cx: number, cy: number, R: number, rng: Rng) {
  const k = R / 900, rIn = 842 * k, top = cy - R, wood: Rgb = [232, 205, 168];
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.16)"; ctx.shadowBlur = 60 * k; ctx.shadowOffsetY = 40 * k;
  ctx.fillStyle = tone(wood, 1); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  const fab = rIn + 6 * k;
  stitchedFabric(ctx, p, c => { c.moveTo(cx + fab, cy); c.arc(cx, cy, fab, 0, Math.PI * 2); }, cx - fab, cy - fab, fab * 2, fab * 2, fab * 1.6, fab * 1.6, [fab, fab], rng, "hoopAida");
  ring(ctx, cx, cy, rIn - 7 * k, rIn + 6 * k, wood.map(v => v * 0.93), rng);
  ring(ctx, cx, cy, rIn + 4 * k, R, wood, rng);
  ctx.strokeStyle = "rgba(90,58,25,0.35)"; ctx.lineWidth = Math.max(1, 2 * k);
  for (const r of [rIn - 7 * k, rIn + 4 * k, R]) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
  // The split in the outer ring under the screw.
  ctx.fillStyle = "rgba(70,45,20,0.55)"; ctx.fillRect(cx - 2.5 * k, top, 5 * k, R - rIn);
  const metal = (x: number, y: number, w: number, h: number, r: number, vertical = false) => {
    const g = vertical ? ctx.createLinearGradient(x, 0, x + w, 0) : ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "#5a5955"); g.addColorStop(0.3, "#3a3936"); g.addColorStop(1, "#1c1b1a");
    ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  };
  const rodY = top - 70 * k;
  for (const side of [-46, 46]) metal(cx + (side - 15) * k, rodY - 20 * k, 30 * k, 102 * k, 8 * k, true);
  metal(cx - 120 * k, rodY - 10 * k, 210 * k, 20 * k, 6 * k);
  ctx.strokeStyle = "rgba(110,108,102,0.6)"; ctx.lineWidth = Math.max(1, 1.5 * k); ctx.beginPath();
  for (let x = -114; x < 84; x += 8) { ctx.moveTo(cx + x * k, rodY - 7 * k); ctx.lineTo(cx + (x + 4) * k, rodY + 7 * k); }
  ctx.stroke();
  metal(cx + 70 * k, rodY - 29 * k, 76 * k, 58 * k, 7 * k);
  ctx.strokeStyle = "rgba(15,15,14,0.7)"; ctx.beginPath();
  for (let x = 77; x < 141; x += 6) { ctx.moveTo(cx + x * k, rodY - 25 * k); ctx.lineTo(cx + x * k, rodY + 25 * k); }
  ctx.stroke();
  metal(cx - 132 * k, rodY - 14 * k, 16 * k, 28 * k, 5 * k);
}

// The design shown on display for the KDP A+ images: in a painted frame (a `size` square centred on cx, cy) or a birch
// hoop (`size` across), drawn straight onto the caller's canvas with no background.
export function drawDisplay(ctx: CanvasRenderingContext2D, p: Pattern, kind: "frame" | "hoop", cx: number, cy: number, size: number, paint: Rgb = [34, 34, 36]) {
  const rng = seeded(p.width * 31 + p.height + (kind === "hoop" ? 7 : 0));
  if (kind === "hoop") birchHoop(ctx, p, cx, cy, size / 2, rng);
  else frame(ctx, p, cx - size / 2, cy - size / 2, size, size, rng, { paint, fabric: "frameAida" });
}

const COVER_SERIF = '"Cormorant Garamond", Georgia, serif', COVER_SANS = "Manrope, sans-serif", COVER_INK = "#1d1d1b";

// Fable & Row's cover templates: the grid cover with the customer's photo and the hoop side by side.
function gridCover(p: Pattern, scene: CoverScene, grid: ReturnType<typeof createGrid>, look: Theme, rng: Rng, photo?: CanvasImageSource) {
  const [heading, tag] = scene === "cover-photo" ? [p.title.trim() || "Custom pattern", "Cross stitch from your photo"] : scene === "cover-made-from" ? ["Made from your photo", "Custom cross stitch"] : ["Personalize your pattern", "Add a name or date"];
  grid.cover([heading], tag, (c, b) => {
    c.fillStyle = GRID_WALL; c.fillRect(b.x, b.y, b.w, b.h);
    const pair = photo && scene !== "cover-personalize", cy = b.y + b.h / 2 + (pair ? 10 : 50), R = Math.min(pair ? 460 : 540, b.h * 0.42);
    birchHoop(c, p, pair ? 1370 : 1000, cy, R, rng);
    if (!pair) return;
    const iw = (photo as { width: number }).width, ih = (photo as { height: number }).height, s = Math.min(580 / iw, R * 1.7 / ih), w = iw * s, h = ih * s;
    c.fillStyle = "#ffffff"; c.fillRect(480 - w / 2 - 20, cy - h / 2 - 20, w + 40, h + 40); c.drawImage(photo, 480 - w / 2, cy - h / 2, w, h);
    c.fillStyle = look.ink; c.textAlign = "center"; c.textBaseline = "alphabetic"; c.font = `500 46px ${look.serif}`;
    c.fillText("Your photo", 480, b.y + b.h - 36); c.fillText("Your pattern", 1370, b.y + b.h - 36);
  }, [["Digital PDF", "cross stitch pattern"], ["Made to order", "from your details"], ["48 hours", "until it is ready"]]);
}

// Cover templates in the shop's infographic look, laid out on a 2000px grid and scaled: wordmark, heading, black bar,
// highlighted subline, the photo card and arrow into the hoop, and the facts line.
function renderCover(p: Pattern, scene: CoverScene, size: number, photo?: CanvasImageSource): HTMLCanvasElement {
  const canvas = makeCanvas(size, size), ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Mockups aren't supported by this browser.");
  const rng = seeded(p.width * 31 + p.height + scene.length);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  const shop = brand(p.pdfSettings).name, look = themeFor(shop);
  if (look.id === "fable") { gridCover(p, scene, createGrid(ctx, size, look, shop), look, rng, photo); return canvas; }
  ctx.scale(size / 2000, size / 2000);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 2000, 2000);
  ctx.fillStyle = "#f2f2f1"; ctx.fillRect(48, 48, 1904, 1904);
  ctx.textBaseline = "alphabetic"; ctx.fillStyle = COVER_INK;
  ctx.font = `500 40px ${COVER_SERIF}`; tracked(ctx, brandLabel(brand(p.pdfSettings).name), 1000, 176, 40 * 0.42);
  const heading = (text: string, max: number, y: number) => {
    let s = max; ctx.font = `500 ${s}px ${COVER_SERIF}`;
    while (ctx.measureText(text).width > 1760 && s > 60) { s -= 4; ctx.font = `500 ${s}px ${COVER_SERIF}`; }
    ctx.fillStyle = COVER_INK; ctx.textAlign = "center"; ctx.fillText(text, 1000, y);
  };
  const bar = (text: string, cx: number, y: number, font: number) => {
    ctx.font = `600 ${font}px ${COVER_SANS}`;
    const w = [...text].reduce((a, ch) => a + ctx.measureText(ch).width, 0) + font * 0.18 * (text.length - 1), h = font * 1.36 + 44;
    ctx.fillStyle = "#151515"; ctx.fillRect(cx - w / 2 - font * 1.1, y, w + font * 2.2, h);
    ctx.fillStyle = "#ffffff"; ctx.textBaseline = "middle"; tracked(ctx, text, cx, y + h / 2 + 2, font * 0.18); ctx.textBaseline = "alphabetic";
  };
  const highlight = (text: string, y: number, font: number, family: string, weight = 500) => {
    ctx.font = `${weight} ${font}px ${family}`; const w = ctx.measureText(text).width;
    ctx.fillStyle = "#f6e7b8"; ctx.fillRect(1000 - w / 2 - 14, y - font * 0.27, w + 28, font * 0.34);
    ctx.fillStyle = COVER_INK; ctx.textAlign = "center"; ctx.fillText(text, 1000, y);
  };
  const card = (x: number, y: number, w: number, imgH: number, caption?: string) => {
    if (!photo) return;
    const h = 28 + imgH + (caption ? 97 : 28);
    ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(-3 * Math.PI / 180); ctx.translate(-w / 2, -h / 2);
    // Flat white card with a hairline edge, like the listing infographics' cards: no drop shadow.
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "rgba(0,0,0,0.08)"; ctx.lineWidth = 2; ctx.strokeRect(0, 0, w, h);
    ctx.fillStyle = "#e9e5df"; ctx.fillRect(28, 28, w - 56, imgH);
    const iw = (photo as { width: number }).width, ih = (photo as { height: number }).height, s = Math.min((w - 108) / iw, (imgH - 52) / ih);
    ctx.drawImage(photo, 28 + (w - 56 - iw * s) / 2, 28 + (imgH - ih * s) / 2, iw * s, ih * s);
    if (caption) { ctx.fillStyle = COVER_INK; ctx.font = `600 30px ${COVER_SANS}`; tracked(ctx, caption, w / 2, 28 + imgH + 58, 30 * 0.18); }
    ctx.restore();
  };
  const arrow = (x: number, y: number) => {
    if (!photo) return;
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = COVER_INK; ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(20, 120); ctx.bezierCurveTo(90, 20, 200, 10, 270, 90); ctx.moveTo(226, 86); ctx.lineTo(272, 94); ctx.lineTo(262, 48); ctx.stroke(); ctx.restore();
  };
  // Without the customer's photo, the hoop moves to the centre on its own.
  const hoopAt = (cx: number, cy: number, R: number) => photo ? birchHoop(ctx, p, cx, cy, R, rng) : birchHoop(ctx, p, 1000, cy, R, rng);
  if (scene === "cover-photo") {
    heading(p.title.trim() || "Custom Pattern", 190, 396);
    bar("CROSS STITCH PATTERN", 1000, 468, 46);
    ctx.font = `500 84px ${COVER_SERIF}`; highlight("from your photo", 663, 84, COVER_SERIF);
    card(158, 878, 640, 760, "YOUR PHOTO");
    arrow(748, 748);
    hoopAt(1362, 1281, 498);
  } else if (scene === "cover-made-from") {
    heading("Made From Your Photo", 150, 374);
    ctx.fillStyle = "#55554f"; ctx.font = `400 50px ${COVER_SANS}`; ctx.textAlign = "center"; ctx.fillText("We turn your photo into a detailed", 1000, 503);
    highlight("cross stitch pattern", 573, 50, COVER_SANS, 600);
    card(158, 808, 640, 800);
    arrow(748, 688);
    hoopAt(1362, 1211, 498);
    if (photo) for (const [cx, t] of [[478, "YOUR PHOTO"], [1362, "CUSTOM PATTERN"]] as const) {
      ctx.font = `600 32px ${COVER_SANS}`;
      const w = [...t].reduce((a, ch) => a + ctx.measureText(ch).width, 0) + 32 * 0.18 * (t.length - 1);
      ctx.fillStyle = "#151515"; ctx.fillRect(cx - w / 2 - 43, 1712, w + 86, 84);
      ctx.fillStyle = "#ffffff"; ctx.textBaseline = "middle"; tracked(ctx, t, cx, 1756, 32 * 0.18); ctx.textBaseline = "alphabetic";
    }
  } else {
    heading("Personalize", 190, 396);
    bar("YOUR PATTERN", 1000, 468, 46);
    highlight("add a special touch", 663, 84, COVER_SERIF);
    birchHoop(ctx, p, 1000, 1219, 434, rng);
    ctx.textAlign = "center"; ctx.fillStyle = COVER_INK; ctx.font = `600 40px ${COVER_SANS}`; ctx.fillText("Add a name, a date or a short message.", 1000, 1729);
    ctx.fillStyle = "#55554f"; ctx.font = `400 40px ${COVER_SANS}`; ctx.fillText("Keep it simple and meaningful.", 1000, 1787);
  }
  facts(ctx, ["Digital PDF pattern", "Made to order", "Ready in 48 hours"], 1000, 1882, 30);
  return canvas;
}

// A frame shaped to the motif's proportions, as large as fits between `top` and `bottom` and within `maxW`.
function fittedFrame(p: Pattern, size: number, top: number, bottom: number, maxW: number) {
  const bounds = occupiedBounds(p), aspect = Math.min(1.45, Math.max(0.7, bounds.width / bounds.height));
  let H = bottom - top, W = H * aspect;
  if (W > maxW) { W = maxW; H = W / aspect; }
  return { X: (size - W) / 2, Y: top + (bottom - top - H) / 2, W, H, aspect };
}

function hslOf(rgb: number[]) {
  const [r, g, b] = rgb.map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0;
  if (d) h = ((max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60) % 360;
  return { h, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l };
}
const tint = (rgb: number[], white: number) => rgb.map(v => Math.round(v + (255 - v) * white)) as Rgb;

// Shop-style colours from the design itself: the strongest well-used accent paints the frame, and a clearly
// different hue (or a tint of the same one) styles the backdrop, so every photo matches its pattern.
export function shopColours(p: Pattern): { frame: Rgb; backdrop: Rgb } {
  const counts = p.palette.map(() => 0);
  p.cells.forEach(c => { if (c >= 0) counts[c]++; });
  const ranked = p.palette
    .map((thread, i) => ({ rgb: thread.rgb as Rgb, count: counts[i], ...hslOf(thread.rgb) }))
    .filter(t => t.count > 0 && t.l > 0.18 && t.l < 0.72)
    .sort((a, b) => b.s * Math.sqrt(b.count) - a.s * Math.sqrt(a.count));
  const frameColour: Rgb = ranked[0] && ranked[0].s > 0.25 ? ranked[0].rgb : [46, 66, 112];
  const hue = hslOf(frameColour).h, other = ranked.find(t => t.s > 0.2 && Math.min(Math.abs(t.h - hue), 360 - Math.abs(t.h - hue)) > 40);
  return { frame: frameColour, backdrop: other ? other.rgb : frameColour };
}

function patternedBackdrop(ctx: CanvasRenderingContext2D, size: number, colour: Rgb, kind: "stripes" | "gingham", rng: Rng) {
  if (kind === "stripes") {
    const band = size / 14;
    ctx.fillStyle = tone(tint(colour, 0.8), 1);
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = tone(tint(colour, 0.42), 1);
    for (let x = 0; x < size; x += band * 2) ctx.fillRect(x, 0, band, size);
  } else {
    const band = size / 22;
    ctx.fillStyle = "#fbf8f3";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = tone(tint(colour, 0.3), 1, 0, 0.42);
    for (let v = 0; v < size; v += band * 2) { ctx.fillRect(v, 0, band, size); ctx.fillRect(0, v, size, band); }
  }
  const light = ctx.createRadialGradient(size * 0.3, size * 0.2, 0, size * 0.5, size * 0.5, size * 0.8);
  light.addColorStop(0, "rgba(255,250,240,0.18)");
  light.addColorStop(1, "rgba(30,20,10,0.16)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, size, size);
  grainOverlay(ctx, 0, 0, size, size, 0.04, rng);
}

function shopScene(ctx: CanvasRenderingContext2D, p: Pattern, scene: "painted-stripes" | "painted-gingham", size: number, rng: Rng) {
  const { frame: paint, backdrop } = shopColours(p);
  patternedBackdrop(ctx, size, backdrop, scene === "painted-gingham" ? "gingham" : "stripes", rng);
  const { X, Y, W, H } = fittedFrame(p, size, size * 0.09, size * 0.91, size * 0.86);
  frame(ctx, p, X, Y, W, H, rng, { paint, fabric: "frameAida" });
}

// `closeUp` and `frameAspect` shape the drawn frame and hoop (the AI photo's layout references).
// `photo`: the customer's photo for the cover templates' "your photo" card (without it they show the hoop alone).
export function renderMockup(p: Pattern, scene: MockupSceneId | ReferenceScene, size = 2000, options: { closeUp?: boolean; frameAspect?: number; fabric?: Fabric; photo?: CanvasImageSource; bundle?: boolean } = {}): HTMLCanvasElement {
  // A design cut to a circle can fill more of the hoop: it has no corners to keep clear of the rim.
  const cut = scene === "hoop-photo" || scene === "hoop-christmas" ? hoopCrop(p) : p, circleFill = cut !== p ? 0.92 : undefined;
  p = cut;
  // Infographics (pattern preview, what's included, chart styles) are drawn from the chart itself, not stitched.
  if (isListingGraphic(scene)) return renderListingGraphic(p, scene, size, undefined, options.bundle);
  if (isCover(scene)) return renderCover(p, scene, size, options.photo);
  if (isHandCover(scene)) {
    const photo = textures?.images[HAND_COVERS.find(c => c.id === scene)!.file] as (CanvasImageSource & { width: number; height: number }) | undefined;
    if (!photo) throw new Error("The hand-held cover photos haven't loaded yet. Try again in a moment.");
    return renderHandCover(p, scene, size, photo);
  }
  if (isHandClean(scene)) {
    const photo = textures?.images[HAND_COVERS.find(c => `${c.id}-clean` === scene)!.file] as (CanvasImageSource & { width: number; height: number }) | undefined;
    if (!photo) throw new Error("The hand-held photos haven't loaded yet. Try again in a moment.");
    return renderHandClean(p, scene, size, photo, options.fabric);
  }
  const photoScene = PHOTO_SCENES[scene as MockupSceneId], photo = photoScene && textures?.images[photoScene.file];
  if (photoScene && photo) {
    const k = size / PHOTO_SIZE, { x, y, w, h, round } = photoScene.area, area = { x: x * k, y: y * k, w: w * k, h: h * k, round }, fabric = options.fabric ?? photoScene.fabric;
    // A circle-cut design is stitched at the size that fills the hoop, on redrawn Aida, rather than at the photo's weave.
    if (fabric || circleFill || !photoScene.holes) return stitchIntoPhoto(photo, size, size, p, area, { fill: circleFill ?? photoScene.fill, fabric: fabric ?? "hoopAida" });
    return stitchOnPhotoFabric(photo, size, size, p, area, { xs: photoScene.holes.xs.map(v => v * k), ys: photoScene.holes.ys.map(v => v * k) }, circleFill ?? photoScene.fill);
  }
  if (photoScene) scene = photoScene.fallback;
  const canvas = makeCanvas(size, size), ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Mockups aren't supported by this browser.");
  const rng = seeded(scene.length * 7919 + p.width * 31 + p.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  background(ctx, scene, size, rng);
  // Top-down on plain Aida filling the picture, the motif at about two thirds of the width, like a finished piece
  // photographed flat. The fabric shape overshoots the canvas so no frame shadow shows at the edges.
  if (scene === "flat-linen") stitchedFabric(ctx, p, c => c.rect(-size, -size, size * 3, size * 3), 0, 0, size, size, size * 0.66, size * 0.66, null, rng, options.fabric ?? "linen");
  // Packed stitches on cream Aida, the motif filling most of the picture, like a close shop photo of a finished piece.
  if (scene === "flat-cream") stitchedFabric(ctx, p, c => c.rect(-size, -size, size * 3, size * 3), 0, 0, size, size, size * 0.84, size * 0.84, null, rng, options.fabric ?? "cream", true);
  if (scene === "painted-stripes" || scene === "painted-gingham") shopScene(ctx, p, scene, size, rng);
  if (scene === "frame-wall") {
    const aspect = Math.max(2 / 3, Math.min(3 / 2, options.frameAspect ?? 1));
    const longest = size * (options.closeUp ? 0.93 : 0.89), W = longest * Math.min(1, aspect), H = longest / Math.max(1, aspect);
    frame(ctx, p, (size - W) / 2, options.closeUp ? (size - H) / 2 : size * 0.045, W, H, rng);
  }
  if (scene === "hoop-light") hoop(ctx, p, size / 2, size * (options.closeUp ? 0.515 : 0.535), size * (options.closeUp ? 0.415 : 0.4), rng);
  return canvas;
}

// A photo of an empty frame or hoop (a seller's own template) with the pattern stitched into its fabric `area`: the
// fabric there is redrawn from real Aida cells at the pattern's stitch size, so stitches sit on the holes, then the
// stitches and the frame's inner shadow go on top. `fill`: share of the area the motif spans.
// `round`: the fabric is the ellipse inside `area` (a hoop); the motif then stays clear of its edge.
export function stitchIntoPhoto(photo: CanvasImageSource, width: number, height: number, p: Pattern, area: { x: number; y: number; w: number; h: number; round?: boolean }, options: { fill?: number; fabric?: Fabric; dense?: boolean } = {}): HTMLCanvasElement {
  const canvas = makeCanvas(width, height), ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Mockups aren't supported by this browser.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, 0, 0, width, height);
  const { x, y, w, h } = area, fill = options.fill ?? 0.8;
  // In a hoop the new fabric reaches a little under the rim and the photo's own wood is laid back on top, so the fabric
  // meets the wood exactly: no strip of the photo's old fabric and no fabric over the wood.
  const under = area.round ? Math.max(2, w * 0.006) : 0;
  const ellipse = (c: CanvasRenderingContext2D, grow: number) => { c.moveTo(x + w + grow, y + h / 2); c.ellipse(x + w / 2, y + h / 2, w / 2 + grow, h / 2 + grow, 0, 0, Math.PI * 2); };
  const shape = area.round ? (c: CanvasRenderingContext2D) => ellipse(c, under) : (c: CanvasRenderingContext2D) => c.rect(x, y, w, h);
  stitchedFabric(ctx, p, shape, x, y, w, h, w * fill, h * fill, area.round ? [w / 2, h / 2] : null, seeded(p.width * 31 + p.height), options.fabric ?? "cream", options.dense);
  if (area.round) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ellipse(ctx, 0);
    ctx.clip("evenodd");
    ctx.drawImage(photo, 0, 0, width, height);
    ctx.restore();
  }
  return canvas;
}

// The photo's own fabric, untouched: each stitch fills the cell between its four real holes (`holes`: the photo's
// hole columns and rows), so stitches sit on the weave even where it is uneven. A design too big for the photo's weave
// at `fill` gets smaller stitches, so the fabric is redrawn at that stitch size (stitchIntoPhoto): stitches laid
// over the photo's own, coarser weave would land off its holes.
export function stitchOnPhotoFabric(photo: CanvasImageSource, width: number, height: number, p: Pattern, area: PhotoArea, holes: { xs: number[]; ys: number[] }, fill = 0.8): HTMLCanvasElement {
  const canvas = makeCanvas(width, height), ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Mockups aren't supported by this browser.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, 0, 0, width, height);
  const b = occupiedBounds(p), rng = seeded(p.width * 31 + p.height), cx = area.x + area.w / 2, cy = area.y + area.h / 2;
  const stitched = (i: number, j: number) => p.cells[(b.top + j) * p.width + b.left + i] >= 0;
  // Every stitched cell's corners inside the fabric (a hoop: within 97% of its ellipse).
  const fits = (xs: number[], ys: number[]) => {
    for (let j = 0; j < b.height; j++) for (let i = 0; i < b.width; i++) {
      if (!stitched(i, j)) continue;
      for (const [x, y] of [[xs[i], ys[j]], [xs[i + 1], ys[j]], [xs[i], ys[j + 1]], [xs[i + 1], ys[j + 1]]]) {
        if (area.round ? ((x - cx) / (area.w / 2)) ** 2 + ((y - cy) / (area.h / 2)) ** 2 > 0.97 ** 2 : x < area.x || y < area.y || x > area.x + area.w || y > area.y + area.h) return false;
      }
    }
    return true;
  };
  // The photo's own cells, the motif centred on the fabric.
  const nearest = (v: number[], at: number) => v.reduce((best, x, n) => (Math.abs(x - at) < Math.abs(v[best] - at) ? n : best), 0);
  const c0 = nearest(holes.xs, cx) - Math.round(b.width / 2), r0 = nearest(holes.ys, cy) - Math.round(b.height / 2);
  const xs = holes.xs.slice(c0, c0 + b.width + 1), ys = holes.ys.slice(r0, r0 + b.height + 1);
  if (c0 < 0 || r0 < 0 || xs.length < b.width + 1 || ys.length < b.height + 1 || b.width > (holes.xs.length - 1) * fill || b.height > (holes.ys.length - 1) * fill || !fits(xs, ys)) {
    return stitchIntoPhoto(photo, width, height, p, area, { fill, dense: true, fabric: "hoopAida" });
  }
  const pitch = (xs[b.width] - xs[0]) / b.width;
  const variants = p.palette.map(t => Array.from({ length: 4 }, () => stitchTile(t.rgb, pitch, rng, t.half, true)));
  const layer = makeCanvas(width, height), lc = layer.getContext("2d")!;
  for (let j = 0; j < b.height; j++) for (let i = 0; i < b.width; i++) {
    if (!stitched(i, j)) continue;
    const v = variants[p.cells[(b.top + j) * p.width + b.left + i]][Math.floor(rng() * 4)], sx = (xs[i + 1] - xs[i]) / pitch, sy = (ys[j + 1] - ys[j]) / pitch;
    lc.drawImage(v.tile, xs[i] - v.pad * sx, ys[j] - v.pad * sy, v.tile.width * sx, v.tile.height * sy);
  }
  // Thread pulled into each shared hole: a soft dimple at every stitched corner.
  const rad = Math.max(1, pitch * 0.13);
  for (let j = 0; j <= b.height; j++) for (let i = 0; i <= b.width; i++) {
    if (!((i > 0 && j > 0 && stitched(i - 1, j - 1)) || (i < b.width && j > 0 && stitched(i, j - 1)) || (i > 0 && j < b.height && stitched(i - 1, j)) || (i < b.width && j < b.height && stitched(i, j)))) continue;
    const g = lc.createRadialGradient(xs[i], ys[j], 0, xs[i], ys[j], rad);
    g.addColorStop(0, "rgba(30,16,8,0.72)");
    g.addColorStop(0.6, "rgba(30,16,8,0.26)");
    g.addColorStop(1, "rgba(40,22,12,0)");
    lc.fillStyle = g;
    lc.fillRect(xs[i] - rad, ys[j] - rad, rad * 2, rad * 2);
  }
  ctx.shadowColor = "rgba(60,40,20,0.35)";
  ctx.shadowBlur = Math.max(1, pitch * 0.25);
  ctx.shadowOffsetX = pitch * 0.06;
  ctx.shadowOffsetY = pitch * 0.12;
  ctx.drawImage(layer, 0, 0);
  return canvas;
}

// Listing photos ship as JPEG: the procedural fabric, thread and wood noise makes lossless PNGs 7-10 MB each.
// Each mockup is rendered once at 2000px (Etsy's recommended size), then encoded at the highest quality that fits
// the budget, so a full set of mockups stays a few megabytes.
export const MOCKUP_MAX_BYTES = 900_000;
const JPEG_QUALITIES = [0.9, 0.85, 0.8, 0.74, 0.68, 0.6, 0.5];

export async function encodeWithinBudget(encode: (quality: number) => Promise<Blob>, budget = MOCKUP_MAX_BYTES, qualities = JPEG_QUALITIES): Promise<Blob> {
  let smallest: Blob | null = null;
  for (const quality of qualities) {
    const blob = await encode(quality);
    if (blob.size <= budget) return blob;
    if (!smallest || blob.size < smallest.size) smallest = blob;
  }
  return smallest!;
}

export async function mockupJpeg(p: Pattern, scene: MockupSceneId, size = 2000, render: (size: number) => HTMLCanvasElement = s => renderMockup(p, scene, s)): Promise<Blob> {
  await loadMockupTextures();
  const canvas = render(size);
  return encodeWithinBudget(quality => new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("Could not create the mockup image."))), "image/jpeg", quality)));
}
