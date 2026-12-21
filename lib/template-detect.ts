import "server-only";
import sharp from "sharp";
import { structuredResponse, visionModel } from "./openai-server";
import { autoCrops, type Box, type Overlay, type TemplateKind } from "./template-mockup";

// Auto setup for a blank mockup background: where the blank fabric is (the pattern area), whether it is a round hoop
// or a rectangle, what no crop may cut, and crops for the usual ratios. A vision model looks at the photo first; the
// blank fabric is then traced in the pixels (a flood fill of the fabric's colour) so the area matches its real edges.
// Without an AI key, the pixel trace starts from the image centre.
export const AUTO_RATIOS = ["1:1", "4:3", "4:5", "2:3", "9:16"];
type Guess = { shape: "circle" | "rect"; subject: Box; fabric: Box; rotation: number };
const box = { type: "object", additionalProperties: false, required: ["x", "y", "width", "height"], properties: { x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" } } };
const SCHEMA = { type: "object", additionalProperties: false, required: ["shape", "subject", "fabric", "rotation"], properties: { shape: { type: "string", enum: ["circle", "rect"] }, subject: box, fabric: box, rotation: { type: "number" } } };
const PROMPT = `This is a blank mockup background for selling cross-stitch patterns: an embroidery hoop, a frame or a flat lay with blank fabric where a design will be placed.
Give boxes as top-left x, y, width, height, each a 0-1 share of the image width/height.
- fabric: only the blank fabric area where the design goes (inside the hoop ring, inside the frame opening or mat, or the fabric piece of a flat lay).
- subject: everything that must never be cropped out: the whole hoop with its ring and screw, or the whole frame with its moulding, or for a flat lay the fabric plus the props that belong in the shot.
- shape: "circle" for a round hoop, otherwise "rect".
- rotation: degrees the fabric rectangle is turned clockwise (0 for hoops and straight frames).`;
// Embroidery goes on hoops too, but mostly on blank products: the design area is a placement on the item, not the whole fabric.
const EMBROIDERY_PROMPT = `This is a blank mockup background for selling machine or hand embroidery designs: an embroidery hoop with blank fabric, or a blank product (t-shirt, sweatshirt, hoodie, tote bag, cap, towel, pillow, bib, jacket, onesie) where an embroidered design will be placed.
Give boxes as top-left x, y, width, height, each a 0-1 share of the image width/height.
- fabric: the design area where the embroidery goes: inside the hoop ring for a hoop; for a product, the usual placement for a design (centre chest of a shirt or sweatshirt, the front panel of a cap, the middle of a tote bag or pillow), a realistic print-area size, never the whole product.
- subject: everything that must never be cropped out: the whole hoop with its ring and screw, or the whole product.
- shape: "circle" only for a round hoop, otherwise "rect".
- rotation: degrees the design area is turned clockwise (0 unless the product is laid at an angle).`;

const clampBox = (b: Box): Box => { const x = Math.max(0, Math.min(1, b.x)), y = Math.max(0, Math.min(1, b.y)); return { x, y, width: Math.max(0.01, Math.min(1 - x, b.width)), height: Math.max(0.01, Math.min(1 - y, b.height)) }; };
const union = (a: Box, b: Box): Box => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y }; };
const grow = (b: Box, by: number): Box => clampBox({ x: b.x - b.width * by, y: b.y - b.height * by, width: b.width * (1 + 2 * by), height: b.height * (1 + 2 * by) });

async function visionGuess(jpeg: Buffer, kind: TemplateKind): Promise<Guess | null> {
  if (!process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY) return null;
  const input = [{ role: "user", content: [{ type: "input_image", image_url: `data:image/jpeg;base64,${jpeg.toString("base64")}`, detail: "high" }, { type: "input_text", text: "Find the fabric, subject and shape." }] }];
  const g = await structuredResponse(visionModel(), input, "mockup_regions", SCHEMA, kind === "embroidery" ? EMBROIDERY_PROMPT : PROMPT, 120000) as Guess;
  return { ...g, subject: clampBox(g.subject), fabric: clampBox(g.fabric) };
}

// The blank fabric around a seed point: pixels close to the seed's colour, reached without crossing an edge. Returns
// its bounding box and how much of that box it fills (≈0.785 for a circle, ≈1 for a rectangle), or null when the
// fill leaks into the backdrop or is too small to be the fabric.
export function traceFabric(px: { data: Uint8Array | Buffer; width: number; height: number }, seed?: Box) {
  const { data, width: w, height: h } = px;
  const cx = Math.round((seed ? seed.x + seed.width / 2 : 0.5) * (w - 1)), cy = Math.round((seed ? seed.y + seed.height / 2 : 0.5) * (h - 1));
  const limit = seed ? grow(seed, 0.25) : { x: 0, y: 0, width: 1, height: 1 };
  const lx = Math.floor(limit.x * w), ly = Math.floor(limit.y * h), rx = Math.ceil((limit.x + limit.width) * w) - 1, ry = Math.ceil((limit.y + limit.height) * h) - 1;
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) if (x >= 0 && y >= 0 && x < w && y < h) { const i = (y * w + x) * 3; sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; n++; }
  sr /= n; sg /= n; sb /= n;
  const seen = new Uint8Array(w * h), stack = [cy * w + cx];
  seen[stack[0]] = 1;
  let count = 0, minX = cx, maxX = cx, minY = cy, maxY = cy;
  while (stack.length) {
    const p = stack.pop()!, x = p % w, y = (p - x) / w, i = p * 3;
    count++; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (nx < lx || ny < ly || nx > rx || ny > ry) continue;
      const q = ny * w + nx, j = q * 3;
      if (seen[q]) continue;
      // Near the fabric's colour overall, and no sharp step from the neighbour (the hoop ring or frame edge).
      if (Math.hypot(data[j] - sr, data[j + 1] - sg, data[j + 2] - sb) > 44 || Math.hypot(data[j] - data[i], data[j + 1] - data[i + 1], data[j + 2] - data[i + 2]) > 14) continue;
      seen[q] = 1; stack.push(q);
    }
  }
  const bw = maxX - minX + 1, bh = maxY - minY + 1, edges = [minX === 0, minY === 0, maxX === w - 1, maxY === h - 1].filter(Boolean).length;
  // The blur eats about a pixel of the fabric's edge: give it back.
  const x0 = Math.max(0, minX - 1), y0 = Math.max(0, minY - 1), found = { x: x0 / w, y: y0 / h, width: (Math.min(w - 1, maxX + 1) - x0 + 1) / w, height: (Math.min(h - 1, maxY + 1) - y0 + 1) / h };
  if (count < w * h * 0.02 || edges >= 2 || (seed && found.width * found.height < seed.width * seed.height * 0.35)) return null;
  return { box: found, fill: count / (bw * bh) };
}

// Overlay, subject and crops for a background. `ratios` are the crops to set (those that would cut the subject are
// skipped and explained). Anything the caller already knows can be passed and is kept as given.
export async function detectTemplate(image: Buffer, { ratios = AUTO_RATIOS, vision = true, safeTop = 0.12, safeBottom = 0.12, kind = "cross-stitch" }: { ratios?: string[]; vision?: boolean; safeTop?: number; safeBottom?: number; kind?: TemplateKind } = {}) {
  const base = sharp(image).rotate(), meta = await base.metadata();
  const W = (meta.autoOrient?.width ?? meta.width)!, H = (meta.autoOrient?.height ?? meta.height)!;
  const notes: string[] = [];
  let guess: Guess | null = null;
  if (vision) {
    try { guess = await visionGuess(await base.clone().resize({ width: 1024, height: 1024, fit: "inside" }).jpeg({ quality: 85 }).toBuffer(), kind); }
    catch (e) { notes.push(`Vision model unavailable (${e instanceof Error ? e.message : e}); used image analysis only.`); }
  }
  // Slight blur hides the fabric weave so the trace follows the fabric, not its holes.
  const { data, info } = await base.clone().resize({ width: 480, height: 480, fit: "inside" }).blur(1.2).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  // An embroidery placement on a product is not bounded by an edge in the photo (the shirt goes on), so only hoops are traced.
  const placement = kind === "embroidery" && guess?.shape === "rect";
  const traced = placement ? null : traceFabric({ data, width: info.width, height: info.height }, guess?.fabric) ?? (guess ? null : traceFabric({ data, width: info.width, height: info.height }));
  const fabric = traced?.box ?? guess?.fabric;
  if (!fabric) throw new Error("Could not find the blank fabric in this background. Pass overlay and subjectBox yourself (see detect_template_areas' preview), or use a photo with a plain blank fabric area.");
  if (!traced && !placement) notes.push("The fabric edge could not be traced in the pixels; the vision model's box is used as-is. Check the preview.");
  const shape = guess?.shape ?? (traced && traced.fill < 0.88 ? "circle" : "rect");
  let overlay: Overlay;
  if (shape === "circle") {
    const d = Math.min(fabric.width * W, fabric.height * H);
    overlay = { shape, x: fabric.x + fabric.width / 2, y: fabric.y + fabric.height / 2, width: d / W, height: d / H, rotation: 0 };
  } else overlay = { shape, x: fabric.x + fabric.width / 2, y: fabric.y + fabric.height / 2, width: fabric.width, height: fabric.height, rotation: Math.abs(guess?.rotation ?? 0) > 1.5 ? Math.round(guess!.rotation) : 0 };
  if (overlay.rotation) {
    // The traced box of a turned rectangle is wider than the fabric; shrink it so the pattern stays on the fabric.
    const r = (Math.abs(overlay.rotation) * Math.PI) / 180, k = 1 / (Math.cos(r) + Math.sin(r));
    overlay = { ...overlay, width: overlay.width * k, height: overlay.height * k };
  }
  // The subject is the vision model's, or the fabric plus room for a hoop ring / frame moulding, always holding the fabric.
  const subjectBox = clampBox(union(guess?.subject ?? grow(fabric, 0.14), placement ? fabric : grow(fabric, 0.03)));
  const { crops, skipped } = autoCrops({ backgroundWidth: W, backgroundHeight: H, subjectBox, safeTop, safeBottom }, ratios);
  return { backgroundWidth: W, backgroundHeight: H, overlay, subjectBox, crops, skipped, method: guess ? (traced ? "vision + pixel trace" : "vision") : "pixel trace", notes };
}
