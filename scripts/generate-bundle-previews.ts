// Generates the example image for each bundle layout (public/bundle-layouts) through the app's own bundle prompt, so
// the picker shows what each layout really produces. Four of the style previews stand in for a customer's bundle.
// Run: node --import tsx scripts/generate-bundle-previews.ts [layout ...]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { BUNDLE_LAYOUTS, bundleImagePrompt, validateBundleBrief, type BundleLayout, type BundleShot } from "../lib/bundle-prompt";

const OUT = path.join(process.cwd(), "public", "bundle-layouts");
const DESIGNS = [
  { file: "garden-birds", name: "Robin on a Twig" },
  { file: "farmhouse", name: "Spring Hen" },
  { file: "botanical", name: "Cornflower Bouquet" },
  { file: "nature", name: "Woodland Mushrooms" },
];
const SHOTS: Record<BundleLayout, Omit<BundleShot, "layout">> = {
  sampler: { arrangement: "A 2 × 2 grid, designs in the listed order, even spacing on plain cream Aida.", setting: "A deep green ornate carved wooden frame, cream Aida, an old wooden desk against a warm dark wall.", props: "A brass candle holder with a lit candle, an old leather book, a fern frond.", lighting: "Warm candlelight from the upper left, cosy and moody.", text: "none" },
  hoops: { arrangement: "A 2 × 2 grid of four equal hoops, designs in the listed order.", setting: "Natural light wooden hoops, cream Aida, a warm oak table top.", props: "Small sprigs of spring blossom and a spool of twine in the corners.", lighting: "Soft daylight from above, gentle shadows.", text: "none" },
  minimal: { arrangement: "A 2 × 2 grid with generous white space between the designs.", setting: "A plain sage green painted frame, white Aida, soft pale blue and white striped wallpaper.", props: "none", lighting: "Bright, even, soft daylight.", text: "none" },
  fabric: { arrangement: "One straight row of the four designs, in the listed order, evenly spaced.", setting: "Unframed natural oatmeal linen laid on a table with a sage gingham cloth.", props: "A sprig of baby's breath, a grey feather, a twine spool, a speckled egg in a small nest.", lighting: "Soft natural daylight from the upper left.", text: "none" },
  frames: { arrangement: "A tight 2 × 2 gallery grid of four matching frames.", setting: "Natural oak frames, cream Aida, a warm white plaster wall.", props: "A trailing plant leaf at one edge.", lighting: "Soft window light from the left.", text: "none" },
  collage: { arrangement: "A 2 × 2 grid of square tiles below a banner.", setting: "A soft warm beige background, cream Aida in each tile.", props: "none", lighting: "Even studio light.", text: "4 Cross Stitch Patterns" },
};

async function loadKey() {
  if (!process.env.OPENAI_API_KEY) {
    const env = await readFile(path.join(process.cwd(), ".env.local"), "utf8");
    for (const line of env.split("\n")) {
      const [key, ...rest] = line.split("=");
      if (key.trim() && !process.env[key.trim()]) process.env[key.trim()] = rest.join("=").trim();
    }
  }
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY missing");
  return process.env.OPENAI_API_KEY;
}

// The same white contact sheet the page builds: designs in a grid with small grey numbers.
async function contactSheet() {
  const size = 1024, cell = size / 2;
  const tiles = await Promise.all(DESIGNS.map(async (d, i) => {
    const art = await sharp(path.join(process.cwd(), "public", "styles", `${d.file}.png`)).resize(Math.round(cell * 0.86), Math.round(cell * 0.86), { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer();
    const number = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><text x="4" y="22" font-family="sans-serif" font-size="22" font-weight="600" fill="#9aa39a">${i + 1}</text></svg>`);
    const x = (i % 2) * cell, y = Math.floor(i / 2) * cell, pad = Math.round(cell * 0.07);
    return [{ input: art, left: x + pad, top: y + pad }, { input: number, left: x + 6, top: y + 6 }];
  }));
  return sharp({ create: { width: size, height: size, channels: 3, background: "#ffffff" } }).composite(tiles.flat()).jpeg({ quality: 90 }).toBuffer();
}

async function generate(key: string, sheet: Buffer, id: BundleLayout) {
  const layout = BUNDLE_LAYOUTS.find(l => l.id === id)!;
  const brief = validateBundleBrief({ title: "Spring Countryside Minis", designs: DESIGNS.map(d => ({ name: d.name })), count: 1, layouts: [id] });
  const form = new FormData();
  form.append("model", process.env.OPENAI_MOCKUP_IMAGE_MODEL || "gpt-image-2");
  form.append("image[]", new Blob([new Uint8Array(sheet)], { type: "image/jpeg" }), "designs.jpg");
  form.append("prompt", bundleImagePrompt(brief, { layout: `${layout.label}: ${layout.direction}.`, ...SHOTS[id] }, 0));
  form.append("output_format", "png");
  form.append("quality", "medium");
  form.append("size", "1024x1024");
  form.append("n", "1");
  const response = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
  if (!response.ok) throw new Error(`${id}: ${response.status} ${await response.text()}`);
  const data = (await response.json()).data?.[0]?.b64_json;
  if (!data) throw new Error(`${id}: no image`);
  await writeFile(path.join(OUT, `${id}.jpg`), await sharp(Buffer.from(data, "base64")).resize(480, 480).jpeg({ quality: 82, mozjpeg: true }).toBuffer());
  console.log(`saved ${id}`);
}

async function main() {
  const key = await loadKey();
  await mkdir(OUT, { recursive: true });
  const sheet = await contactSheet();
  const only = process.argv.slice(2);
  const failures: string[] = [];
  await Promise.all(BUNDLE_LAYOUTS.map(l => l.id).filter(id => !only.length || only.includes(id)).map(id => generate(key, sheet, id).catch(error => { failures.push(id); console.error(String(error)); })));
  if (failures.length) { console.error(`failed: ${failures.join(" ")}`); process.exitCode = 1; }
}
void main();
