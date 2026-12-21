// Builds the SEO revamp page: current listings + improved SEO + eRank report + plan, all in one HTML file.
// Run from the project root: node seo-revamp/build.mjs
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
const listings = JSON.parse(read("SoraStitch_listings.json")).listings.map(({ listing_id, url, title, description, price, image_urls }) => ({ listing_id, url, title, description, price, image_urls: image_urls.slice(0, 10) }));
// The live improved listings: AI rewrite + rule-based fixes (scripts/fix-listings-v2.mts).
const improvedFile = new URL("seo-revamp/improved-listings-v2.json", root);
assert.ok(existsSync(improvedFile), "seo-revamp/improved-listings-v2.json is missing");
const improved = Object.fromEntries(JSON.parse(readFileSync(improvedFile, "utf8")).map(r => [r.listing_id, r]));

const AI_HERO = "AI photo in the app: choose the in-use display";
const blueprints = [
  {
    id: "mini", label: "Mini set (8–16 motifs)", when: "Your main new format: 40% of new listings. Small motifs (15–45 stitches) sold together as ornaments or minis. Launch 6–8 weeks before each holiday.",
    title: "[Theme] Ornament Cross Stitch Pattern Set of [N], Mini [Motifs] Cross Stitch, [Aesthetic] [Season] Decor, [Buyer] Gift, PDF",
    example: "Christmas Bird Ornament Cross Stitch Pattern Set of 12, Mini Cardinal Robin Owl, Folk Art Christmas Decor, Bird Lover Gift, PDF",
    tags: ["cross stitch pattern", "mini cross stitch", "christmas ornament", "counted cross stitch", "bird cross stitch", "christmas embroidery", "folk art christmas", "vintage christmas", "cross stitch bundle", "bird lover gift", "christmas gift", "needlepoint chart", "easy cross stitch"],
    description: ["Opening: repeat the main phrase in plain words, then say how many motifs and what they are for (ornaments, cards, gift tags)", "Digital only: one colour PDF and one black and white PDF per set; nothing is shipped", "What's included: every motif by name with its stitch size", "Finished size per motif at 14, 16 and 18 count", "Ideal for: quick evening stitching, tree ornaments, gifts", "Please note: not a kit, own supplies, not returnable"],
    photos: [["Hoops hanging on a lit tree, or a flat lay of all minis", "ai", "Bundle AI photo (flat lay, zip 01 automatically) or \"Hoop ornament on a Christmas tree\""], ["Second scene: 3–4 minis close up", "ai", "\"Styled lifestyle scene\" on one motif"], ["What's included: N motifs, colours, pages", "app", "Infographic: what's included"], ["Labelled grid of every motif", "app", "Infographic: pattern preview (a named grid is not built yet)"], ["Finished size by fabric", "app", "Infographic: finished size by fabric"], ["Two chart styles", "app", "Infographic: two chart styles"], ["One motif framed or flat on Aida", "app", "Mockup: Flat on cream Aida"], ["Flat close-up", "app", "Zip 08 flat-linen"], ["Series cross-sell (\"also in the 36-design bundle\")", "you", "Make once per series in the bundle studio"], ["5–10 s stitch-in video", "vid", "Pattern video"]],
    price: "$2.50–3.50 the buyer pays (after any sale)",
  },
  {
    id: "single", label: "Single design", when: "One cozy, seasonal or niche scene, 60–100 stitches. Keep these smaller than your current 140–150 stitch designs: quicker projects sell faster as gifts.",
    title: "[Subject] Cross Stitch Pattern, [what's in the picture], [use or room] Decor, [aesthetic or season], [Buyer] Gift, PDF",
    example: "Orange Cat Cross Stitch Pattern, Ginger Tabby Cat Embroidery, Cozy Home Decor, Modern Cat Lover Gift, Easy Counted Chart PDF",
    tags: ["cross stitch pattern", "cat cross stitch", "counted cross stitch", "modern cross stitch", "cat embroidery", "ginger cat", "hoop art", "cottagecore", "cat lover gift", "christmas gift", "needlepoint chart", "cat pattern", "easy cross stitch"],
    description: ["Opening: main phrase in natural words, then what the picture shows and its mood", "Who it's for and what to make (hoop art, framed gift, nursery)", "Digital only: colour PDF + black and white PDF", "Details: design size in stitches, total stitches, DMC colours, full stitches only", "Finished size at 11, 14, 16, 18 count and up", "Ideal for / Please note bullets"],
    photos: [["In-use hero: styled scene that tells the design's story", "ai", "AI photo panel, style \"Styled lifestyle scene\" → zip 01"], ["Second angle in a hoop", "app", "Zip 02 hoop-photo (or a 2nd AI photo)"], ["What's included", "app", "Zip 03 info-included"], ["Finished size by fabric", "app", "Zip 04 info-sizes"], ["Pattern preview", "app", "Zip 05 info-preview"], ["Two chart styles", "app", "Zip 06 info-chart-styles"], ["Clean oak frame on a wall", "app", "Zip 07 frame-photo (your old hero, moved down)"], ["Flat close-up of the stitches", "app", "Zip 08 flat-linen"], ["Series cross-sell or a 2nd AI photo", "you", "Slot 09 is left free in the zip"], ["5–10 s stitch-in video", "vid", "Zip 10 video"]],
    price: "$1.80–2.50",
  },
  {
    id: "bundle", label: "Series bundle", when: "All listings of one series in one purchase (\"All 12 Christmas Birds\"). Make one per series and connect it with an Etsy bundle offer. About 5% of listings.",
    title: "[Theme] Cross Stitch Pattern Bundle, Set of [N] [Motif] Designs, [use], [aesthetic], [Buyer] Gift, PDF",
    example: "Christmas Ornament Cross Stitch Pattern Bundle, Set of 36 Mini Birds Gnomes Dogs, Folk Art Xmas Decor, Christmas Gift, PDF",
    tags: ["cross stitch pattern", "cross stitch bundle", "pattern bundle", "christmas ornament", "mini cross stitch", "counted cross stitch", "christmas embroidery", "xmas cross stitch", "folk art christmas", "nordic christmas", "christmas gift", "needlepoint chart", "easy cross stitch"],
    description: ["Opening: main phrase + number of designs + the saving vs buying singly", "What's included: every design by name, one bullet each, with stitch size", "Digital only: a colour PDF for every design", "Ideal for / Please note bullets"],
    photos: [["Flat lay of many hoops", "ai", "Bundle AI photo → zip 01"], ["Grid of all designs with the count", "app", "Bundle studio grid image"], ["\"N patterns for the price of …\" value graphic", "you", "Bundle studio headline layout"], ["What's included", "app", "Infographic: what's included"], ["Finished sizes", "app", "Infographic: finished size by fabric"], ["Two chart styles", "app", "Infographic: two chart styles"], ["2–3 favourite designs on a tree", "ai", "\"Hoop ornament on a Christmas tree\""], ["Flat close-up", "app", "Zip 08 flat-linen"], ["Each sub-set (birds / gnomes / dogs)", "app", "Bundle studio grid per set"], ["Video flipping through designs", "vid", "Pattern video"]],
    price: "$5–8",
  },
  {
    id: "bookmark", label: "Bookmark set (3–6)", when: "Tall, narrow designs, about 30 × 100 stitches, sold in sets. \"book lover gift\" gets 7.4K searches a month. About 15% of listings.",
    title: "[Theme] Bookmark Cross Stitch Pattern Set of [N], [motifs], Bookish [aesthetic], Book Lover Gift, PDF",
    example: "Celestial Bookmark Cross Stitch Pattern Set of 5, Moon Stars Mushrooms, Bookish Dark Academia, Book Lover Gift, PDF",
    tags: ["cross stitch pattern", "bookmark pattern", "bookish cross stitch", "book lover gift", "bookish", "dark academia", "celestial", "mini cross stitch", "counted cross stitch", "gift for reader", "cottagecore", "needlepoint chart", "easy cross stitch"],
    description: ["Opening: main phrase, the set size and the theme", "Digital only: colour + black and white PDFs", "What's included: each bookmark by name with stitch size", "Finishing tip: felt backing or ribbon tassel", "Ideal for / Please note bullets"],
    photos: [["Bookmark in an open book", "ai", "AI photo, \"Styled lifestyle scene\" (a dedicated bookmark scene is not built yet)"], ["All bookmarks side by side", "app", "Bundle studio grid"], ["What's included", "app", "Infographic: what's included"], ["Finished size", "app", "Infographic: finished size by fabric"], ["Pattern preview", "app", "Infographic: pattern preview"], ["Two chart styles", "app", "Infographic: two chart styles"], ["Close-up of one bookmark", "app", "Mockup: Flat on linen"], ["Flat close-up", "app", "Zip 08 flat-linen"], ["Other bookmark sets", "you", "Cross-sell image"], ["Video", "vid", "Pattern video"]],
    price: "$2–3",
  },
  {
    id: "personalized", label: "Personalized template", when: "A design + a name alphabet the buyer stitches in (baby name sampler, pet name paw prints, birth flowers with names). It brings in the 35.6K-a-month \"personalized gift\" searches without custom work. About 10% of listings.",
    title: "Personalized [Subject] Cross Stitch Pattern, [Name / Date] Alphabet Included, [use] Decor, [occasion] Gift, PDF",
    example: "Birth Announcement Cross Stitch Pattern, Baby Name Sampler with Alphabet, Nursery Wall Art, Baby Shower Gift, PDF",
    tags: ["cross stitch pattern", "birth announcement", "baby cross stitch", "nursery decor", "nursery wall art", "baby shower gift", "push present", "baby name sign", "new baby gift", "personalized gift", "cross stitch letters", "counted cross stitch", "birth flower"],
    description: ["Opening: main phrase + \"add any name and date with the included alphabet\"", "How to personalise: alphabet, number chart, spacing guide", "Digital only: colour + black and white PDFs", "Sizes at 14/16/18 count for a typical name length", "Ideal for / Please note bullets"],
    photos: [["Framed in a nursery with a sample name", "ai", "AI photo panel, style \"Styled lifestyle scene\" → zip 01"], ["Second angle in a hoop", "app", "Zip 02 hoop-photo"], ["What's included", "app", "Zip 03 info-included"], ["Finished size by fabric", "app", "Zip 04 info-sizes"], ["Pattern preview", "app", "Zip 05 info-preview"], ["Two chart styles", "app", "Zip 06 info-chart-styles"], ["Clean oak frame on a wall", "app", "Zip 07 frame-photo"], ["Close-up of the lettering", "app", "Zip 08 flat-linen"], ["Series cross-sell or a 2nd AI photo", "you", "Slot 09 is left free in the zip"], ["5–10 s stitch-in video", "vid", "Zip 10 video"]],
    price: "$3–4",
  },
  {
    id: "quote", label: "Funny / snarky quote", when: "Evergreen and easy to rank: \"snarky cross stitch\" has the lowest difficulty found (KD 57). One quote, 60–120 stitches wide. About 15% of listings.",
    title: "Funny Cross Stitch Pattern, \"[Quote]\" Snarky Sampler, [room] Decor, [Buyer] Gift, Modern Counted Chart PDF",
    example: "Funny Cross Stitch Pattern, Snarky Coffee Quote Sampler, Office Desk Decor, Coworker Gift, Modern Subversive Chart PDF",
    tags: ["cross stitch pattern", "snarky cross stitch", "funny cross stitch", "subversive stitch", "sarcastic gift", "quote cross stitch", "modern cross stitch", "counted cross stitch", "office decor", "coworker gift", "kitchen decor", "needlepoint chart", "gift for her"],
    description: ["Opening: main phrase + the quote in words + who will laugh at it", "Digital only: colour + black and white PDFs", "Details and sizes", "Ideal for / Please note bullets"],
    photos: [["Framed on a desk or kitchen shelf", "ai", "AI photo panel, style \"Styled lifestyle scene\" → zip 01"], ["Second angle in a hoop", "app", "Zip 02 hoop-photo"], ["What's included", "app", "Zip 03 info-included"], ["Finished size by fabric", "app", "Zip 04 info-sizes"], ["Pattern preview", "app", "Zip 05 info-preview"], ["Two chart styles", "app", "Zip 06 info-chart-styles"], ["Clean oak frame on a wall", "app", "Zip 07 frame-photo"], ["Close-up of the lettering", "app", "Zip 08 flat-linen"], ["Series cross-sell or a 2nd AI photo", "you", "Slot 09 is left free in the zip"], ["5–10 s stitch-in video", "vid", "Zip 10 video"]],
    price: "$1.50–2.50",
  },
  {
    id: "custom", label: "Custom from photo", when: "Your top 3 listings by views. Keep them and add 1–2 a month with new angles (Christmas family, pet memorial, house portrait).",
    title: "Custom [Pet / Family / House] Portrait Cross Stitch Pattern From Photo, Personalized [occasion] Gift, [angle], PDF",
    example: "Custom Pet Portrait Cross Stitch Pattern From Photo, Dog Memorial Gift, Personalized Christmas Gift, Cat Dog PDF",
    tags: ["custom cross stitch", "pet portrait", "custom pet portrait", "dog memorial gift", "cat memorial gift", "pet loss gift", "personalized gift", "custom photo", "dog lover gift", "cat lover gift", "cross stitch pattern", "family portrait", "christmas gift"],
    description: ["Keep your current descriptions; they work", "Add the order deadline for Christmas", "Show the 3 detail levels and the turnaround time"],
    photos: [["Banner: photo to pattern (keep)", "app", "Cover: photo to pattern"], ["Made from your photo", "app", "Cover: made from your photo"], ["Personalize", "app", "Cover: personalize"], ["Real before/after examples", "you", "From past orders, with permission"], ["Finished stitched example", "ai", "AI photo of a finished custom"], ["Detail levels", "app", "Infographic"], ["Sizes", "app", "Infographic: finished size by fabric"], ["How your order works", "app", "Infographic: how your order works"], ["Reviews screenshot", "you", "Screenshot"], ["Video", "vid", "Pattern video"]],
    price: "$7.98 (keep)",
  },
];
// Images dropped from the system (owner's choice): linen / flat close-ups, single framed motifs, series cross-sells.
// Every non-custom type ends with its own "how your order works" (instant download, or one zip for sets).
const DROP = /^(close-up of|one motif framed|series cross-sell|matching designs|other bookmark|other quotes|each sub-set|flat close-up|how your order works)/i;
for (const b of blueprints) {
  if (b.id === "custom") { b.photos = b.photos.map(r => /how your order works/i.test(r[0]) ? ["How your order works (custom: photo, 48 hours)", "app", "Custom listing: info-order"] : r).filter(r => !/linen|flat on/i.test(r.join(" "))); continue; }
  b.photos = b.photos.filter(r => !DROP.test(r[0]));
  b.photos.push(["mini", "bundle"].includes(b.id) ? ["How your order works: one zip with every design", "app", "Zip 08 info-order-bundle"] : ["How your order works: instant download", "app", "Zip 08 info-order-download"]);
  const video = b.photos.findIndex(r => r[1] === "vid");
  if (video >= 0) b.photos.push(b.photos.splice(video, 1)[0]);
}
for (const b of blueprints) {
  assert.equal(b.tags.length, 13, b.id);
  for (const t of b.tags) assert.ok(t.length <= 20, `${b.id}: "${t}" is ${t.length} chars`);
  assert.equal(new Set(b.tags).size, 13, `${b.id} repeats a tag`);
  assert.ok(b.example.length <= 140, `${b.id} example is ${b.example.length} chars`);
  assert.ok(b.photos.length <= 10, b.id);
}

// The SEO instructions shown on the page come straight from the app code, so the page never drifts from what runs.
const grab = (src, name) => src.match(new RegExp(`export const ${name} = \`([\\s\\S]*?)\`;`))?.[1] ?? "";
const strings = (src, start) => [...(src.match(new RegExp(`${start}([\\s\\S]*?)\\]`))?.[1] ?? "").matchAll(/"([^"]+)"/g)].map(m => m[1]);
const promptSrc = read("lib/seo-prompt.ts"), seoSrc = read("lib/seo.ts");
// The brief before the revamp (first commit that had it), for the before/after comparison.
const git = path => { try { return execSync(`git show 203c81f:${path}`, { cwd: new URL(".", root), encoding: "utf8" }) } catch { return "" } };
const oldPrompt = git("lib/seo-prompt.ts"), oldSeo = git("lib/seo.ts");
const instructions = {
  brief: grab(promptSrc, "SEO_INSTRUCTIONS"), bundle: grab(promptSrc, "BUNDLE_SEO_RULES").trim(), revamp: grab(promptSrc, "REVAMP_SEO_RULES").trim(),
  keywords: strings(seoSrc, "DEFAULT_SEO_KEYWORDS = \\["), banned: strings(seoSrc, "BANNED_TAGS = new Set\\(\\["),
  oldBrief: grab(oldPrompt, "SEO_INSTRUCTIONS"), oldKeywords: strings(oldSeo, "DEFAULT_SEO_KEYWORDS = \\["),
};
assert.ok(instructions.brief && instructions.keywords.length > 30 && instructions.banned.length > 20 && instructions.oldBrief, "could not read the SEO instructions from the app code");

// Real zip images rendered by the app for the sample pattern (seo-revamp/sample-photos.mts), embedded so the page is one file.
const sampleDir = new URL("seo-revamp/sample-photos/", root);
const agentPrompts = existsSync(new URL("agent-prompts.json", sampleDir)) ? JSON.parse(readFileSync(new URL("agent-prompts.json", sampleDir), "utf8")) : null;
const realStitch = read("lib/ai-mockup-prompt.ts").match(/export const REAL_STITCH = "([^"]+)"/)?.[1] ?? "";
assert.ok(realStitch, "REAL_STITCH not found");
const samples = existsSync(sampleDir) ? readdirSync(sampleDir).filter(f => f.endsWith(".jpg")).sort().map(f => ({ name: f, src: `data:image/jpeg;base64,${readFileSync(new URL(f, sampleDir)).toString("base64")}` })) : [];

// Each listing's first photo, embedded so "Copy prompt" can put it on the clipboard: Etsy's CDN sends no CORS header,
// so the page cannot read the live image. Downloaded once into hero-cache/ (gitignored), 448 px JPEG (~25 KB each).
const { default: sharp } = await import("sharp");
const { mkdirSync } = await import("node:fs");
const heroDir = new URL("seo-revamp/hero-cache/", root);
mkdirSync(heroDir, { recursive: true });
const heroes = {};
const queue = listings.filter(l => l.image_urls?.[0]);
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let l; (l = queue.shift());) {
    const file = new URL(`${l.listing_id}.jpg`, heroDir);
    try {
      if (!existsSync(file)) {
        const res = await fetch(l.image_urls[0].replace("il_fullxfull", "il_794xN"));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        writeFileSync(file, await sharp(Buffer.from(await res.arrayBuffer())).resize(448, 448, { fit: "inside" }).jpeg({ quality: 72, mozjpeg: true }).toBuffer());
      }
      heroes[l.listing_id] = `data:image/jpeg;base64,${readFileSync(file).toString("base64")}`;
    } catch (e) { console.warn(`hero photo skipped ${l.listing_id}: ${e.message}`) }
  }
}));

// JSON and Markdown go inside <script> blocks, so a "</" in the text must not close them early.
const safe = s => s.replace(/<\//g, "<\\/");
const html = read("seo-revamp/template.html")
  .replace("__DATA__", () => safe(JSON.stringify({ listings, improved, blueprints, instructions, samples, agentPrompts, realStitch, heroes })))
  .replace("__REPORT__", () => safe(read("SoraStitch vs Competitors eRank Deep Analysis & SEO Plan.md")));
writeFileSync(new URL("seo-revamp/SoraStitch-SEO-Revamp.html", root), html);
console.log(`built: ${listings.length} listings, ${Object.keys(improved).length} improved, ${(html.length / 1e6).toFixed(2)} MB`);
