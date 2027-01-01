// Etsy listing SEO shared by the editor and the /api/seo route.
import { measurementNumber, type MeasurementUnit } from "./measurement";
import { sizeArticle } from "./pdf-settings";
import type { Pattern } from "./types";
// Seed keyword pool from the eRank research (Nov 2026, US Etsy), grouped by role: anchors (what the item is) and
// descriptors build the title; the 5 W groups (who/what/where/when/why) fill the tags. Keywords the user adds are kept
// in this browser, sent with every request and land in "other"; the model picks the relevant ones.
export const SEO_KEYWORD_BUCKETS = {
  anchors: ["cross stitch pattern", "counted cross stitch", "mini cross stitch pattern", "cat cross stitch pattern", "needlepoint chart",
    "embroidery pattern", "cross stitch sampler", "cross stitch bundle", "pattern bundle", "bookmark pattern", "christmas ornament",
    "christmas ornament cross stitch", "cat ornament", "dog ornament", "birth announcement", "baby name sign", "pet portrait", "custom cross stitch"],
  descriptors: ["mini cross stitch", "small cross stitch", "modern cross stitch", "funny cross stitch", "snarky cross stitch", "subversive stitch",
    "cat cross stitch", "christmas cross stitch", "christmas embroidery", "vintage christmas", "retro christmas", "nordic christmas",
    "folk art christmas", "xmas cross stitch", "winter cross stitch", "gnome cross stitch", "witchy cross stitch", "easter cross stitch",
    "valentine cross stitch", "easy cross stitch", "beginner cross stitch", "bookish cross stitch", "kawaii cross stitch", "bookish",
    "cottagecore", "dark academia", "celestial", "celestial decor", "folk art", "greek mythology", "birth flower", "tuxedo cat", "reindeer"],
  who: ["cat lover gift", "dog lover gift", "book lover gift", "cat mom", "dog mom", "grandma gift", "gift for her", "new mom", "teen girl"],
  what: ["hand embroidery", "slow stitching", "diy gift", "needlework project"],
  where: ["nursery decor", "nursery wall art", "reading nook", "christmas tree", "kitchen sign", "cabin decor", "farmhouse"],
  when: ["christmas gift", "mothers day gift", "baby shower gift", "push present", "christmas eve", "first christmas", "autumn evening"],
  why: ["personalized gift", "relaxing hobby", "mindful craft", "birthday gift", "family keepsake", "stocking stuffer"],
};
export const DEFAULT_SEO_KEYWORDS = Object.values(SEO_KEYWORD_BUCKETS).flat();
// The library grouped for the prompt; keywords outside the seed buckets (the user's own) go to "other".
export function keywordPool(library: string[], buckets: Record<string, string[]> = SEO_KEYWORD_BUCKETS) {
  const pool: Record<string, string[]> = Object.fromEntries([...Object.keys(buckets), "other"].map(k => [k, []]));
  const bucketOf = new Map(Object.entries(buckets).flatMap(([k, words]) => words.map(w => [w, k])));
  for (const keyword of library) pool[bucketOf.get(keyword) ?? "other"].push(keyword);
  return pool;
}

// Tags that pull supply or format shoppers, or that nobody searches (eRank): never use them on a pattern listing.
const BANNED_TAGS = new Set([
  "dmc floss", "aida fabric", "dmc floss chart", "dmc color chart", "dmc colors", "dmc cross stitch", "digital download",
  "instant download", "digital pdf", "instant pdf", "printable pdf chart", "full cross stitch", "full stitches",
  "counted cross", "festive design", "festive pattern", "cozy design", "quick stitch pdf", "holiday decor",
  "christmas decor", "handmade gift", "gift for crafter", "14 count aida", "craft supplies", "cross stitch supplies",
  "gift for stitcher", "fall decor", "fall home decor", "halloween decor", "halloween home decor",
  // Broad tags that match physical decor products, not patterns.
  "hoop art", "wall art", "home decor",
]);
export function isBannedTag(tag: string) {
  const t = normalizeKeyword(tag);
  return BANNED_TAGS.has(t) || /\b(dmc|aida|floss|kit|kits|supplies)\b/.test(t) || /^(digital|instant|printable)\b/.test(t);
}
export const CORE_TAG = "cross stitch pattern";

// The final 13: valid, not banned, at most one "pdf" phrase, and always the core tag first.
export function finalizeTags(tags: string[], core = CORE_TAG, banned = isBannedTag) {
  let pdf = false;
  const kept = mergeKeywords([core], tags).filter(t => {
    if (!validTag(t) || banned(t)) return false;
    if (/\bpdf\b/.test(t)) { if (pdf) return false; pdf = true; }
    return true;
  });
  return kept.slice(0, 13);
}

// Titles carry search phrases only: stitch counts, colour counts and "(Digital Download)" move to the description.
export function cleanTitle(title: string) {
  const t = title
    .replace(/\([^)]*\b(digital|download|pdf|instant|printable|chart)\b[^)]*\)/gi, "")
    .replace(/\b\d+\s*[x×]\s*\d+(\s*stitch(es)?)?\b/gi, "")
    .replace(/\b\d+\s+(dmc\s+)?colou?rs?\b/gi, "")
    .replace(/\b(instant\s+)?digital download\b/gi, "")
    .replace(/\s*([,:])\s*(?=[,:]|$)/g, "").replace(/\s+([,:])/g, "$1").replace(/\s{2,}/g, " ").replace(/^[\s,:-]+|[\s,:-]+$/g, "");
  if (t.length <= 140) return t;
  const cut = t.slice(0, 140), comma = cut.lastIndexOf(",");
  return (comma > 60 ? cut.slice(0, comma) : cut.slice(0, cut.lastIndexOf(" "))).trim();
}

// Etsy shows descriptions as plain text: fix headings glued to the next line ("WHAT YOU RECEIVEYour"), "•" bullets run
// together, numbered steps on one line, missing breaks after sizes ('3.06"Recommended'), and use US "color" spelling.
export function cleanDescription(text: string) {
  return text
    .replace(/After purchase buyer get two pdf one is colou?r and one is black-and-white with DMC colou?r/gi, "After purchase you get two PDFs: one color and one black-and-white, both with DMC colors.")
    .replace(/\s*•\s*/g, "\n- ")
    .replace(/\bPDF(?=[A-Z][a-z])/g, "PDF\n\n")
    .replace(/([^\s\d.]|(?<=[a-z)])\.)(?=\d{1,2}\. [A-Z])/g, "$1\n")
    .replace(/(DESIGNS|INCLUDED|DETAILS|RECEIVE)(?=[A-Z]{3,})/g, "$1\n")
    .replace(/(?<!\d\. |[A-Z&'-]|[A-Z] )([A-Z][A-Z&'-]+(?: [A-Z&'-]+)*[A-Z])(?=[A-Z][a-z]|\d+\. )/g, "\n\n$1\n")
    .replace(/(?<=\d\. )([A-Z][A-Z&'-]+(?: [A-Z&'-]+)*[A-Z])(?=[A-Z][a-z])/g, "$1\n")
    .replace(/([A-Z][A-Z,&' ]*[A-Z]{2,})(A) (?=[a-z])/g, "$1\n$2 ")
    .replace(/([a-z])(?=[A-Z]{2,})/g, "$1\n\n")
    .replace(/([A-Za-z]):(?=[A-Z][a-z])/g, "$1:\n")
    .replace(/(\d")(?=[A-Z])/g, "$1\n")
    .replace(/([a-z)])([.!?])(?=[A-Z]|\d(?!\. ))/g, "$1$2\n\n")
    .replace(/\b([Cc])olour/g, "$1olor")
    .replace(/[ \t]+\n/g, "\n").replace(/\n- \n/g, "\n").replace(/:\n\n- /g, ":\n- ").replace(/\n{3,}/g, "\n\n").trim();
}

export type SeoResult = {
  title: string;
  description: string;
  tags: string[];
  // Keywords from the supplied library that the listing uses.
  keywordsUsed: string[];
  // Extra relevant keywords the model added beyond the library.
  newKeywords: string[];
};

export const SEO_KEYWORDS_KEY = "sorastitch-seo-keywords-v1";
export const MAX_KEYWORDS = 300;

export function normalizeKeyword(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9' &-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

export function mergeKeywords(...lists: string[][]) {
  const seen = new Set<string>(), merged: string[] = [];
  for (const keyword of lists.flat().map(normalizeKeyword)) {
    if (keyword && !seen.has(keyword)) { seen.add(keyword); merged.push(keyword); }
  }
  return merged.slice(0, MAX_KEYWORDS);
}

// The text file holds exactly one title, the description and the 13 tags on one comma-separated line.
export function seoText(seo: SeoResult) {
  return `Title:\n${seo.title}\n\nDescription:\n${seo.description}\n\nTags:\n${seo.tags.join(", ")}\n`;
}

// Etsy's rules: 13 tags, each a multi-word phrase of at most 20 characters.
export function validTag(tag: string) {
  return tag.length > 0 && tag.length <= 20 && tag.trim().includes(" ");
}

// ---- Listing facts the code owns (the AI never writes these numbers) and the checks that run after the AI. ----
export type SeoFacts = {
  name: string; width: number; height: number; stitches: number; colors: number;
  // No half stitches in the key.
  fullOnly: boolean;
  // Left out when unknown, so "no backstitch" is only claimed when it was checked.
  backstitch?: boolean;
  // Only true when the pre-publish Pattern Keeper text-extraction check passed.
  patternKeeper?: boolean;
  // Only true when the listing photos include AI-generated mockups.
  aiMockups?: boolean;
  // The frame/hoop/Q-Snap picked in the editor (inches) and the fabric count it was sized on; wins over the table.
  display?: { kind: "frame" | "hoop" | "qsnap"; width: number; height: number; count: number; units?: MeasurementUnit };
};
export function seoFactsFor(p: Pattern, extra: Pick<SeoFacts, "patternKeeper" | "aiMockups"> = {}): SeoFacts {
  const used = new Set(p.cells.filter(c => c >= 0));
  const d = p.pdfSettings?.display;
  return { name: p.title, width: p.canvas?.width ?? p.width, height: p.canvas?.height ?? p.height, stitches: p.cells.filter(c => c >= 0).length, colors: used.size, fullOnly: ![...used].some(i => p.palette[i]?.half), backstitch: Boolean(p.backstitch?.paths.length), ...(d ? { display: { ...d, count: p.fabricCount, ...(p.pdfSettings?.units ? { units: p.pdfSettings.units } : {}) } } : {}), ...extra };
}

// Etsy combines title and tag words, so short titles and tags that only repeat title words lose searches.
export const MIN_TITLE = 120, MIN_NEW_TAG_WORDS = 12, MAX_GENERIC_TAGS = 2;
// 5W tags that fit any pattern; more than two means the model filled slots instead of describing this design.
export const GENERIC_TAGS = new Set(["slow stitching", "relaxing hobby", "mindful craft", "needlework project", "hand embroidery", "diy gift"]);
const words = (text: string) => text.toLowerCase().match(/[a-z']+/g)?.map(w => w.length > 3 ? w.replace(/s$/, "") : w) ?? [];
// Distinct tag words the title does not already contain.
export function newTagWords(seo: Pick<SeoResult, "title" | "tags">) {
  const title = new Set(words(seo.title));
  return [...new Set(words(seo.tags.join(" ")))].filter(w => !title.has(w));
}

export const ORNAMENT_MAX = 110;
const isOrnamentSize = (f: SeoFacts) => f.width <= ORNAMENT_MAX && f.height <= ORNAMENT_MAX;
const CHRISTMAS = /\b(christmas|xmas|santa)\b/i;
// The shop's own size table (smallest first); a landscape design reads the frame turned ("7x5 frame").
const FIT_TABLE: [number, number, string, string?][] = [[50, 50, "4\" hoop"], [60, 90, "5x7 frame", "7x5 frame"], [75, 75, "6\" hoop"], [100, 100, "8x8 frame or 8\" hoop"], [100, 125, "8x10 frame", "10x8 frame"]];
export function frameFitLine(width: number, height: number) {
  for (const [w, h, label, turned] of FIT_TABLE) {
    if (width <= w && height <= h) return `Fits ${/^8/.test(label) ? "an" : "a"} ${label} on 14 ct Aida.`;
    if (turned && width <= h && height <= w) return `Fits a ${turned} on 14 ct Aida.`;
  }
}
// Short size for the pattern name ("5x7", "6\" Hoop", "8x8"): the shop frame table on 14 ct, else whole inches on 14 ct.
export function sizeLabel(width: number, height: number) {
  for (const [w, h, label, turned] of FIT_TABLE) {
    const hit = width <= w && height <= h ? label : turned && width <= h && height <= w ? turned : "";
    if (hit) return hit.replace(/ frame( or .*)?$/, "").replace(/ hoop$/, " Hoop");
  }
  return `${Math.ceil(width / 14)}x${Math.ceil(height / 14)}`;
}
// The name printed on the PDFs: the short subject from the SEO title rules plus the size ("Blue Hair Boy - 5x7"). The
// frame/hoop picked in the editor wins; the stitch-count table is only the fallback.
export function pdfTitle(subject: string, width: number, height: number, display?: { kind: string; width: number; height: number }, units: MeasurementUnit = "in") {
  const num = (inches: number) => measurementNumber(inches, units), cm = units === "cm" ? " cm" : "";
  const size = !display ? sizeLabel(width, height) : display.kind === "hoop" ? `${num(display.width)}${cm || "\""} Hoop` : `${num(display.width)}x${num(display.height)}${cm}${display.kind === "qsnap" ? " Q-Snap" : ""}`;
  const name = subject.replace(/\s+-\s+\S+( cm)?( Hoop| Q-Snap)?$/, "").replace(/\b(counted\s+)?cross stitch( pattern| chart)?\b|\bpattern\b/gi, "").replace(/\s{2,}/g, " ").trim();
  return name ? `${name} - ${size}` : "";
}
// The subject part of an SEO title: its first comma string without the anchor ("Blue Hair Boy Cross Stitch Pattern, ..." -> "Blue Hair Boy").
export function seoSubject(title: string) {
  return title.split(",")[0].replace(/\b(counted\s+)?cross stitch( pattern| chart)?\b/gi, "").replace(/\s{2,}/g, " ").trim();
}

// The fit line: the picked frame/hoop/Q-Snap when there is one, else the shop table.
export function fitLine(f: Pick<SeoFacts, "width" | "height" | "display">) {
  const d = f.display;
  if (!d) return frameFitLine(f.width, f.height);
  const num = (inches: number) => measurementNumber(inches, d.units ?? "in"), cm = d.units === "cm" ? " cm" : "";
  const what = d.kind === "hoop" ? `${num(d.width)}${cm || "\""} hoop` : `${num(d.width)}x${num(d.height)}${cm} ${d.kind === "qsnap" ? "Q-Snap" : "frame"}`;
  return `Fits ${sizeArticle(what)} ${what} on ${d.count} ct Aida.`;
}
const COUNTS = [11, 14, 16, 18];
const size = (f: SeoFacts, count: number) => `${(f.width / count).toFixed(1)}" x ${(f.height / count).toFixed(1)}" (${(f.width / count * 2.54).toFixed(1)} x ${(f.height / count * 2.54).toFixed(1)} cm)`;
// Fabric to cut: 3" on every side, rounded up to whole inches / cm.
const cut = (f: SeoFacts, count: number) => {
  const side = (stitches: number, unit: number) => Math.ceil((stitches / count + 6) * unit);
  return `${side(f.width, 1)}" x ${side(f.height, 1)}" (${side(f.width, 2.54)} x ${side(f.height, 2.54)} cm)`;
};
const stitchType = (f: SeoFacts) => `${f.fullOnly ? "Full cross stitch" : "Full and half cross stitches, as shown in the key"}${f.backstitch ? ", with backstitch outlines" : `${f.fullOnly ? " only" : ""}${f.backstitch === false ? ", no backstitch" : ""}`}`;
// The fact sections of a single listing, in the order buyers read them. `fabric`: the AI's one sentence on fabric color.
export function patternDetails(f: SeoFacts, fabric = "") {
  const fit = fitLine(f), covered = f.stitches >= f.width * f.height;
  return [[
    "❤️ PATTERN DETAILS",
    `- Design name: ${f.name}`,
    `- Design size: ${f.width} x ${f.height} stitches`,
    `- Total stitches: ${f.stitches.toLocaleString("en-US")}`,
    `- DMC colors: ${f.colors}`,
    `- ${stitchType(f)}`,
    `- ${covered ? "The whole design is stitched, background included" : "Blank squares stay unstitched, so the fabric shows"}`,
    ...(f.patternKeeper ? ["- Works in Pattern Keeper"] : []),
  ], [
    "📐 FINISHED SIZE",
    ...COUNTS.map(c => `- ${c}-count Aida: ${size(f, c)}`),
    "- 28-count over 2 threads is the same size as 14-count, and 32-count over 2 is the same as 16-count",
    ...(fit ? [`- ${fit}`] : []),
  ], [
    "🪡 FABRIC RECOMMENDATION",
    ...(covered ? ["Any color of Aida works, because stitches cover the whole design."] : fabric && !/strands/i.test(fabric) ? [fabric] : []),
    "Use 3 strands on 11-count and 2 strands on 14- to 18-count.",
    "Fabric to cut, with 3\" (7.5 cm) on every side:",
    ...COUNTS.map(c => `- ${c}-count: ${cut(f, c)}`),
  ], [
    "📄 WHAT YOU WILL RECEIVE",
    "2 PDF files, to print at home or open on a tablet:",
    "- Color chart with symbols",
    "- Black and white chart with symbols",
    "- DMC color key in both files",
  ], [
    "💌 PLEASE NOTE",
    "- Fabric, thread, hoop and frame are not included.",
    "- Thread colors may look a little different on your screen.",
    ...(f.aiMockups ? [`- ${AI_MOCKUP_LINE}`] : []),
  ]].map(lines => lines.join("\n")).join("\n\n");
}

// Trend / niche tags, each with the words in the listing that show the design fits it.
const TREND_TAGS: [string, RegExp][] = [
  ["cryptid cross stitch", /\b(bigfoot|sasquatch|yeti|cryptid|mothman|nessie)\b/i], ["witchy cross stitch", /\b(witch|witchy|spell|potion|tarot)\b/i],
  ["snarky cross stitch", /\b(snarky|sarcastic|sassy|rude)\b/i], ["funny cross stitch", /\b(funny|humou?r|silly|cheeky)\b/i],
  ["cottagecore pattern", /\b(cottagecore|mushroom|cottage)\b/i], ["kawaii cross stitch", /\b(kawaii|chibi)\b/i],
  ["bookish cross stitch", /\b(book|books|bookish|reading|library)\b/i], ["gothic cross stitch", /\b(gothic|goth|skull)\b/i], ["folk art", /\b(folk art|folk)\b/i],
];
const TREND = new Set(TREND_TAGS.map(([t]) => t));
const PROPER = ["Christmas", "Xmas", "Halloween", "Easter", "Thanksgiving", "Hanukkah", "Valentine", "Bigfoot", "Santa"];
export const properFix = (text: string) => PROPER.reduce((t, w) => t.replace(new RegExp(`\\b${w}\\b`, "gi"), w), text);
export const usSpelling = (text: string) => text.replace(/\b([Cc])olour/g, "$1olor").replace(/\b([Cc])entre/g, "$1enter").replace(/\b([Ff])avourite/g, "$1avorite").replace(/\b([Cc])osy\b/g, "$1ozy");
export const HELP_LINE = "If you have any trouble with the files, message me and I'll be happy to help.";
// Etsy support (Dec 2026): say up front it is digital only, nothing physical; the code owns these lines, not the AI.
export const DIGITAL_LINE = "Digital pattern only. No physical item included. Instant download: after purchase, open the files from your Etsy Purchases page, then print them or view them on a phone, tablet or computer.";
export const COPYRIGHT_LINE = `COPYRIGHT
This cross-stitch embroidery pattern is for personal use only. This pattern may not be reproduced, shared or commercialized without express consent. Also the representation on any free web resource is prohibited.`;
export const REFUND_LINE = `REFUNDS AND EXCHANGES
Please make sure you buy a digital pattern. This is not a finished product. This is a counted stitching pattern that shows how to make the finished project with your own hands. Digital download items don't accept returns, exchanges or cancellations.`;
export const AI_MOCKUP_LINE = "AI-generated mockup for illustration purposes only.";
// Etsy creativity standards: disclose the AI-assisted reference; always the description's last line.
export const AI_DISCLOSURE = "This pattern was adapted and charted by me from an AI-assisted reference image.";
const FILLER = /^- (A|This is a) digital (embroidery|cross stitch) pattern for personal use\.?\s*$/gim;
// Hoop diagonal math ("fits a 12-inch hoop") contradicts the shop's frame table: the code writes the only fit line.
const HOOP_MATH = /[^.\n]*\b\d+-inch hoop\b[^.\n]*\.? ?/gi;
// Splits a description at its headings ("📐 FINISHED SIZE", "Ideal for:"); text before the first heading is the intro.
const HEADING = /^[^\w\n-]*(pattern details|finished sizes?|fabric recommendation|what you(?: will|'ll)? receive|ideal for|please note)\s*(?::\s*(.*))?$/i;
function sections(text: string) {
  const out: Record<string, string> = { intro: "" };
  let key = "intro";
  for (const line of text.split("\n")) {
    const m = line.match(HEADING);
    if (m) { key = m[1].toLowerCase(); out[key] = m[2] ?? ""; } else out[key] += `\n${line}`;
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.trim()]));
}

// Applies every rule the code can enforce, whatever the AI wrote.
export function enforceSeo(seo: SeoResult, f?: SeoFacts): SeoResult {
  const all = `${seo.title}\n${seo.description}`, christmas = CHRISTMAS.test(all), ornament = !!f && christmas && isOrnamentSize(f);
  let title = properFix(seo.title);
  if (ornament && !/\bornament\b/i.test(title)) title = cleanTitle(title.replace(/\bCross Stitch Pattern\b/i, "Ornament Cross Stitch Pattern"));
  let d = usSpelling(seo.description).replace(FILLER, "").replace(HOOP_MATH, " ");
  d = [DIGITAL_LINE, COPYRIGHT_LINE, REFUND_LINE, HELP_LINE, AI_DISCLOSURE].reduce((t, line) => t.replace(line, ""), properFix(d)).replace(/\n{3,}/g, "\n\n").trim();
  const { intro, "ideal for": ideal, "fabric recommendation": fabric } = sections(d);
  // With facts the code writes every section except the intro, the fabric color sentence and "Ideal for".
  const rest = f ? [...(ideal ? [`Ideal for:\n${ideal}`] : []), patternDetails(f, fabric?.split("\n")[0])] : [d.slice(intro.length).trim()];
  // The digital notice comes right after the intro (Etsy indexes the first sentences for search).
  d = [intro, DIGITAL_LINE, ...rest, COPYRIGHT_LINE, REFUND_LINE, HELP_LINE, AI_DISCLOSURE].filter(Boolean).join("\n\n");
  // Without facts (bundles) the size and color rules cannot be judged, so those tags stay.
  let tags = seo.tags.filter(t => !(f && t === "easy cross stitch" && (f.colors > 20 || !f.fullOnly))
    && !(f && t === "christmas ornament" && !ornament));
  const trend = TREND_TAGS.find(([t, re]) => re.test(all) && !tags.includes(t))?.[0];
  if (trend && !tags.some(t => TREND.has(t))) tags = tags.length >= 13 ? [...tags.slice(0, 12), trend] : [...tags, trend];
  for (const [t, re] of TREND_TAGS) if (tags.length < 13 && re.test(all) && !tags.includes(t)) tags.push(t);
  return { ...seo, title, description: d, tags: finalizeTags(tags) };
}

// Fails (returns the problems) when a rule is broken. Empty = pass.
export function seoProblems(seo: SeoResult, f?: SeoFacts) {
  const p: string[] = [], d = seo.description, all = `${seo.title}\n${d}`;
  if (seo.title.length < MIN_TITLE) p.push(`title under ${MIN_TITLE} characters (${seo.title.length})`);
  const fresh = newTagWords(seo).length;
  if (fresh < MIN_NEW_TAG_WORDS) p.push(`tags add only ${fresh} words not in the title (need ${MIN_NEW_TAG_WORDS})`);
  const generic = seo.tags.filter(t => GENERIC_TAGS.has(t)).length;
  if (generic > MAX_GENERIC_TAGS) p.push(`${generic} generic tags (max ${MAX_GENERIC_TAGS}): pick design-specific who/where/when/why words`);
  if (!/cross stitch/i.test(d.split(DIGITAL_LINE)[0])) p.push('intro does not say "cross stitch"');
  if (!/^Ideal for:/im.test(d)) p.push('"Ideal for:" section missing');
  if (/\b\d+-inch hoop\b/i.test(d)) p.push("hoop diagonal fit text (use the frame table line)");
  if (f && seo.tags.includes("easy cross stitch") && (f.colors > 20 || !f.fullOnly)) p.push('"easy cross stitch" on a pattern with more than 20 colors or not full stitches only');
  for (const t of seo.tags) if (isBannedTag(t)) p.push(`banned tag "${t}"`);
  for (const t of seo.tags) if (t.length > 20) p.push(`tag over 20 characters "${t}"`);
  if (new Set(seo.tags).size !== seo.tags.length) p.push("duplicate tags");
  if (f && seo.tags.includes("christmas ornament") && !(CHRISTMAS.test(all) && isOrnamentSize(f))) p.push('"christmas ornament" on a design that is not a Christmas ornament size');
  if (f) {
    if (!d.includes(`DMC colors: ${f.colors}`)) p.push("DMC color count missing");
    if (!/28-count over 2/.test(d) || !/32-count over 2/.test(d)) p.push("28/32-count over 2 sizes missing");
    if (!/Fabric to cut/.test(d)) p.push("fabric cut size missing");
    const fit = fitLine(f);
    if (fit && !d.includes(fit)) p.push(`frame fit line missing ("${fit}")`);
    if (CHRISTMAS.test(all) && isOrnamentSize(f) && !/\bornament\b/i.test(seo.title)) p.push('"Ornament" missing from a Christmas ornament-size title');
  }
  for (const w of PROPER) { const m = all.match(new RegExp(`\\b${w.toLowerCase()}\\b`)); if (m) p.push(`lowercase "${m[0]}"`); }
  if (/\b(colour|centre|favourite)\b/i.test(all)) p.push("UK spelling");
  if (!d.includes(HELP_LINE)) p.push("help line missing");
  if (!d.includes(DIGITAL_LINE)) p.push("digital-only line missing");
  if (!d.includes(COPYRIGHT_LINE)) p.push("copyright line missing");
  if (!d.includes(REFUND_LINE)) p.push("refund line missing");
  return p;
}

// Facts arrive from the browser or MCP as JSON: keep only well-formed values.
export function parseSeoFacts(raw: unknown): SeoFacts | undefined {
  if (!raw || typeof raw !== "object") return;
  const r = raw as Record<string, unknown>, n = (v: unknown, max: number) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : undefined;
  const width = n(r.width, 2000), height = n(r.height, 2000), stitches = n(r.stitches, 4_000_000), colors = n(r.colors, 500);
  if (!width || !height || stitches === undefined || !colors || typeof r.name !== "string") return;
  const d = r.display as Record<string, unknown> | undefined, inches = (v: unknown) => typeof v === "number" && v > 0 && v <= 60 ? v : undefined;
  const display = d && typeof d === "object" && (d.kind === "frame" || d.kind === "hoop" || d.kind === "qsnap") && inches(d.width) && inches(d.height) && n(d.count, 60)
    ? { kind: d.kind as "frame" | "hoop" | "qsnap", width: d.width as number, height: d.height as number, count: d.count as number, ...(d.units === "cm" ? { units: "cm" as const } : {}) } : undefined;
  return { name: r.name.slice(0, 140), width, height, stitches, colors, fullOnly: r.fullOnly === true, ...(typeof r.backstitch === "boolean" ? { backstitch: r.backstitch } : {}), patternKeeper: r.patternKeeper === true, aiMockups: r.aiMockups === true, ...(display ? { display } : {}) };
}
