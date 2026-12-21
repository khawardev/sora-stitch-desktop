// Etsy listing SEO for tapestry crochet patterns: the shop's pipe title, ✦ section layout (code-owned facts and fixed
// text, AI writes only the headline's intro), 13 tags that add new words, rule check.
import { complexity, getPreset, tapestryStats, type TapestryPattern } from "./tapestry";
import { brand } from "./brand";
import { AI_DISCLOSURE, GENERIC_TAGS, MAX_GENERIC_TAGS, MIN_NEW_TAG_WORDS, finalizeTags, isBannedTag, newTagWords, normalizeKeyword, type SeoResult } from "./seo";

// shortcut: seed list from crochet-niche knowledge, not an eRank export like the cross stitch pool; replace with eRank data when researched.
export const TAPESTRY_KEYWORD_BUCKETS = {
  anchors: ["tapestry crochet", "tapestry crochet pattern", "crochet tapestry", "crochet tapestry pattern", "medieval wall hanging", "crochet pattern", "crochet chart", "crochet graph", "crochet wall hanging",
    "wall hanging pattern", "crochet tapestry", "graphgan pattern", "colorwork chart", "single crochet chart", "crochet banner"],
  descriptors: ["medieval", "medieval decor", "victorian", "renaissance", "whimsical decor", "fairytale", "modern crochet", "boho crochet", "minimalist", "black and white", "celestial", "cottagecore", "witchy", "retro",
    "dark academia", "folk art", "botanical", "kawaii", "gothic", "beginner crochet", "easy crochet"],
  who: ["crochet lover", "plant lover gift", "cat mom", "boho mom", "witchy friend", "teen girl", "book lover gift"],
  what: ["crochet project", "colorwork crochet", "yarn craft", "diy wall decor"],
  where: ["dorm room", "nursery decor", "reading nook", "boho bedroom", "living room", "plant corner", "cabin decor"],
  when: ["christmas gift", "halloween gift", "birthday gift", "winter project", "summer project"],
  why: ["housewarming gift", "relaxing hobby", "handmade keepsake", "mindful craft"],
};
export const DEFAULT_TAPESTRY_KEYWORDS = Object.values(TAPESTRY_KEYWORD_BUCKETS).flat();
export const TAPESTRY_CORE_TAG = "tapestry crochet";
// Buyers search both word orders ("crochet tapestry pattern" is the top sellers' title anchor): always tag 2.
export const TAPESTRY_ORDER_TAG = "crochet tapestry";

// Cross stitch bans (dmc, kit, supplies, digital/instant...) plus yarn/hook supply tags and finished-product decor tags.
const TAPESTRY_BANNED = new Set(["wall hanging", "wall tapestry", "tapestry", "boho wall hanging", "gift for crocheter", "crochet supplies", "crochet hook", "crochet yarn", "cotton yarn"]);
export const isBannedTapestryTag = (tag: string) => { const t = normalizeKeyword(tag); return isBannedTag(t) || TAPESTRY_BANNED.has(t) || /\byarn\b(?! craft)|\bhooks?\b/.test(t); };
const EASY = /^(easy|beginner) crochet/;

export type TapestrySeoFacts = {
  name: string; width: number; height: number; rowWord: "row" | "round"; colors: string[]; yarn: string; hook: string;
  stitchesPerInch: number; rowsPerInch: number; inches: { width: number; height: number }; cm: { width: number; height: number };
  yards: number[]; level: string; format?: string;
};
export function tapestrySeoFacts(p: TapestryPattern): TapestrySeoFacts {
  const s = tapestryStats(p);
  return {
    name: p.title, width: p.width, height: p.height, rowWord: p.worked === "round" ? "round" : "row", colors: p.palette.map(y => y.name),
    yarn: p.gauge.yarn, hook: p.gauge.hook, stitchesPerInch: p.gauge.stitchesPerInch, rowsPerInch: p.gauge.rowsPerInch,
    inches: s.inches, cm: s.cm, yards: s.yarn.map(y => y.yards), level: complexity(p).level, format: getPreset(p.preset)?.label,
  };
}

const size = (f: TapestrySeoFacts) => `approximately ${f.cm.width.toFixed(0)} × ${f.cm.height.toFixed(0)} cm (${f.inches.width.toFixed(0)} × ${f.inches.height.toFixed(0)} in)*`;
const VARY = "*The finished size may vary depending on the yarn, hook size and your personal tension.";

// The "✦ PATTERN DETAILS ✦" body, written by the code from the pattern (the AI never writes these numbers).
export function tapestryDetails(f: TapestrySeoFacts) {
  return [
    `Size: ${f.width} × ${f.height} stitches`,
    `Finished size: ${size(f)}`,
    "",
    VARY,
    `The sample shown in the listing was made using ${f.yarn} and a ${f.hook} crochet hook.`,
  ].join("\n");
}

// Bundle: every design's size, then the shared yarn line.
export function tapestryBundleDetails(fs: TapestrySeoFacts[]) {
  const f = fs[0], same = fs.every(x => x.yarn === f.yarn && x.hook === f.hook);
  return [
    `Designs in this bundle: ${fs.length}`,
    "",
    ...fs.map((d, i) => `${i + 1}) ${d.name}: ${d.width} × ${d.height} stitches, ${size(d)}`),
    "",
    VARY,
    same ? `The samples shown in the listing were made using ${f.yarn} and a ${f.hook} crochet hook.` : "The yarn and hook for each design are listed in its pattern.",
  ].join("\n");
}
// The design that gates "easy/beginner" tags in a bundle: any one that is not beginner level.
export const bundleGateFacts = (fs: TapestrySeoFacts[]) => fs.find(f => f.level !== "Beginner") ?? fs[0];

// The shop's listing layout (Dec 2026): headline + intro by the AI, everything below it fixed here.
const RULE = "⸻⸻⸻⸻";
const INCLUDES = `1) Color grid chart (Pattern Graph)
2) Color grid chart on several pages
3) Color block instructions
4) Written row-by-row instructions

If you would like the pattern arranged across multiple pages for easier printing or if you need a left-handed version, feel free to send me a message. I'll be happy to help whenever possible.`;
export const TAPESTRY_NOTES = `* This listing is for a digital PDF pattern only. No physical item will be shipped.
* This pattern does not include tutorials or instructions for basic crochet techniques. It is intended for crocheters who are already familiar with tapestry crochet, reading charts, single crochet (US terminology / double crochet UK terminology) and changing colors.
* You are welcome to use any yarn and hook size you prefer.
* This pattern is for personal use only.
* ${AI_DISCLOSURE}`;
export const tapestryThanks = (shop: string) => `Thank you for visiting ${shop}. May your hook be steady, your stitches true, and your finished tapestry be one you'll proudly display!`;
const isBundle = (block: string) => block.startsWith("Designs in this bundle:");
function layout(headline: string, intro: string, block: string, shop: string) {
  return [`${headline}\n${intro}`, "✦ PATTERN DETAILS ✦", block, RULE, "✦ PATTERN INCLUDES ✦", `Your digital download contains${isBundle(block) ? ", for every design" : ""}:`, INCLUDES, RULE, "✦ PLEASE NOTE ✦", TAPESTRY_NOTES, RULE, tapestryThanks(shop)].join("\n\n");
}

const PROPER = ["Christmas", "Halloween", "Easter", "Thanksgiving", "Valentine"];
const properFix = (t: string) => PROPER.reduce((s, w) => s.replace(new RegExp(`\\b${w}\\b`, "gi"), w), t);
const usSpelling = (t: string) => t.replace(/\b([Cc])olour/g, "$1olor").replace(/\b([Cc])entre/g, "$1enter").replace(/\b([Ff])avourite/g, "$1avorite").replace(/\b([Cc])osy\b/g, "$1ozy");

// Title = "<Subject> Crochet Tapestry Pattern PDF | <Style> Wall Hanging | <descriptor> | Instant Download | <season/theme>".
// The code fixes the first segment's ending and the Instant Download slot; over 140 characters, the middle segments go first.
export const HEADLINE_END = "Crochet Tapestry Pattern PDF";
export function tapestryTitle(title: string) {
  const parts = title.split(/\s*[|,]\s*/).map(x => x.trim()).filter(x => x && !/^instant download$/i.test(x));
  const subject = (parts.shift() ?? "").replace(/(\s+(crochet|tapestry|pattern|pdf))+$/i, "").trim();
  const rest = parts.filter(x => !/\bpdf\b/i.test(x));
  const at = Math.min(2, rest.length);
  const out = [`${subject} ${HEADLINE_END}`.trim(), ...rest.slice(0, at), "Instant Download", ...rest.slice(at)];
  while (out.join(" | ").length > 140 && out.length > 3) out.splice(out.indexOf("Instant Download") - 1, 1);
  return out.join(" | ");
}

// The AI's opening paragraph: the first paragraph, without a repeated headline or any section it wrote anyway.
function introOf(description: string, headline: string) {
  const d = description.trim().replace(new RegExp(`^${headline.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\n`, "i"), "");
  return d.split(/\n\s*\n|✦/)[0].trim().replace(/^[a-z]/, c => c.toUpperCase());
}

// Every rule the code can enforce, whatever the AI wrote: title shape, the fixed layout and facts, tag bans and the easy gate.
export function enforceTapestrySeo(seo: SeoResult, f: TapestrySeoFacts, block = tapestryDetails(f), shop = brand().name): SeoResult {
  const title = tapestryTitle(properFix(usSpelling(seo.title))), headline = title.split(" | ")[0];
  const tags = finalizeTags([TAPESTRY_ORDER_TAG, ...seo.tags].filter(t => !isBannedTapestryTag(t) && !(EASY.test(t) && f.level !== "Beginner")), TAPESTRY_CORE_TAG, isBannedTapestryTag);
  return { ...seo, title, description: layout(headline, properFix(usSpelling(introOf(seo.description, headline))), block, shop), tags };
}

// Problems left after enforceTapestrySeo (empty = pass); the route retries once on any.
export function tapestrySeoProblems(seo: SeoResult, f: TapestrySeoFacts, block = tapestryDetails(f), shop = brand().name) {
  const p: string[] = [], parts = seo.title.split(" | "), headline = parts[0];
  if (seo.title.length < 100) p.push(`title under 100 characters (${seo.title.length})`);
  if (parts.length < 4) p.push(`title has ${parts.length} segments (need 5, split by " | ")`);
  if (!headline.endsWith(` ${HEADLINE_END}`)) p.push(`title does not open with "<subject> ${HEADLINE_END}"`);
  if (!parts.includes("Instant Download")) p.push('title has no "Instant Download" segment');
  const fresh = newTagWords(seo).length;
  if (fresh < MIN_NEW_TAG_WORDS) p.push(`tags add only ${fresh} words not in the title (need ${MIN_NEW_TAG_WORDS})`);
  if (seo.tags.filter(t => GENERIC_TAGS.has(t)).length > MAX_GENERIC_TAGS) p.push("too many generic tags");
  if (seo.tags.length !== 13) p.push(`${seo.tags.length} tags (need 13)`);
  const intro = introOf(seo.description, headline);
  if ((intro.match(/[.!?](\s|$)/g)?.length ?? 0) < 2) p.push("opening paragraph is under 2 sentences");
  if (seo.description !== layout(headline, intro, block, shop)) p.push("description does not follow the shop layout");
  if (seo.tags.some(t => EASY.test(t)) && f.level !== "Beginner") p.push("easy/beginner tag on a chart that is not beginner level");
  for (const t of seo.tags) if (isBannedTapestryTag(t) || t.length > 20) p.push(`bad tag "${t}"`);
  if (/\b(colour|centre|favourite)\b/i.test(`${seo.title}\n${seo.description}`)) p.push("UK spelling");
  return p;
}

// Titles that are an uploaded file's name or the blank default, not a design name: hex/uuid chunks, camera/screenshot
// names, mostly digits. Downloads name these from the chart first.
export function needsName(title: string) {
  const t = title.trim();
  return !t || /^crochet tapestry pattern$/i.test(t) || /\b(?=[0-9a-f]*\d)[0-9a-f]{6,}\b|\b(img|dsc|pxl|image|screenshot|photo|untitled|download|chatgpt|gemini|dall ?e)\b/i.test(t) || (t.match(/\d/g)?.length ?? 0) > t.length / 3;
}
