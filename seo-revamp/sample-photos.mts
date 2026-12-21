// Renders the zip's free listing photos (slots 02-09) for a sample pattern with the app's own mockup code, so the
// revamp page can show real examples. Run: node --import tsx seo-revamp/sample-photos.mts [pattern.stitch.json]
import "../mcp/node-env.ts";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadImage, type Canvas } from "@napi-rs/canvas";
import { LISTING_PHOTO_ORDER, listingPhotoName, loadMockupTextures, renderMockup } from "../lib/mockup.ts";
import { trimPattern, validatePattern } from "../lib/pattern.ts";

const file = process.argv[2] || "examples/christmas-goose.stitch.json", out = "seo-revamp/sample-photos";
const p = trimPattern(validatePattern(JSON.parse(await readFile(file, "utf8"))));
await loadMockupTextures(f => loadImage(path.join("public/textures", f)) as unknown as Promise<CanvasImageSource>);
await mkdir(out, { recursive: true });
const write = async (name: string, pattern: typeof p, scene: Parameters<typeof renderMockup>[1]) => {
  await writeFile(path.join(out, name), await (renderMockup(pattern, scene, 640) as unknown as Canvas).encode("jpeg", 78));
  console.error("rendered", name);
};
for (const [i, scene] of LISTING_PHOTO_ORDER.single.entries()) await write(`${listingPhotoName(i + 2, scene)}.jpg`, p, scene);
// The other listing types' "how your order works", and the hoop cut to a circle for a full-photo design.
await write("x-bundle-info-order-bundle.jpg", p, "info-order-bundle");
await write("x-custom-info-order.jpg", p, "info-order");
const portrait = process.argv[3];
if (portrait) {
  // Background filled in, so it is a full rectangle like a photo portrait: the hoop shows it cut to a circle.
  const cat = trimPattern(validatePattern(JSON.parse(await readFile(portrait, "utf8"))));
  const bg = cat.palette.reduce((best, t, i) => (t.rgb[0] + t.rgb[1] + t.rgb[2] > cat.palette[best].rgb[0] + cat.palette[best].rgb[1] + cat.palette[best].rgb[2] ? i : best), 0);
  await write("x-hoop-photo-portrait.jpg", { ...cat, cells: cat.cells.map(c => (c < 0 ? bg : c)) }, "hoop-photo");
}

// The exact prompts an MCP agent gets for photos 01 (hero) and 02 (detail) of this pattern, for the revamp page.
const { aiMockupPrompt, detailPrompt, genericScene, referenceFor } = await import("../lib/ai-mockup-prompt.ts");
const brief = { title: p.title, width: p.width, height: p.height, threads: [] };
const scene = genericScene(brief, "scene"), ornament = genericScene(brief, "ornament");
await writeFile(path.join(out, "agent-prompts.json"), JSON.stringify({
  title: p.title,
  hero: aiMockupPrompt(brief, scene, false, referenceFor(scene.presentation), "scene"),
  ornament: aiMockupPrompt(brief, ornament, false, "hoop", "ornament"),
  detail: detailPrompt(brief),
}, null, 1));
