// Etsy listing SEO for filet crochet patterns: the same method as tapestry-seo (pipe title, ✦ layout with code-owned
// facts and fixed text, AI writes only the intro, 13 tags that add new words), with filet's own anchors and facts.
import { filetComplexity, filetStats, gaugeText, type FiletPattern } from "./filet";
import { brand } from "./brand";
import { AI_DISCLOSURE, GENERIC_TAGS, MAX_GENERIC_TAGS, MIN_NEW_TAG_WORDS, finalizeTags, isBannedTag, newTagWords, normalizeKeyword, type SeoResult } from "./seo";

// shortcut: seed list from crochet-niche knowledge, not an eRank export; replace with eRank data when researched.
export const FILET_KEYWORD_BUCKETS = {
  anchors: ["filet crochet", "filet crochet pattern", "filet crochet chart", "filet chart", "crochet lace pattern", "thread crochet", "thread crochet pattern", "lace crochet", "crochet lace panel",
    "crochet curtain", "table runner pattern", "crochet doily", "crochet valance", "crochet chart", "crochet pattern"],
  descriptors: ["vintage lace", "victorian", "celestial", "cottagecore", "botanical", "gothic", "folk art", "minimalist", "heirloom lace", "farmhouse", "art nouveau", "witchy", "black and white", "boho"],
  who: ["crochet lover", "grandma gift", "moth lover", "witchy friend", "bird lover gift", "book lover gift"],
  what: ["lace project", "window curtain", "table topper", "pillow panel", "lace wall decor", "heirloom project"],
  where: ["cottage kitchen", "farmhouse window", "reading nook", "dining table", "boho bedroom", "cabin decor"],
  when: ["christmas gift", "halloween decor", "easter decor", "spring project", "winter project"],
  why: ["housewarming gift", "handmade keepsake", "relaxing hobby", "mindful craft"],
};
export const DEFAULT_FILET_KEYWORDS = Object.values(FILET_KEYWORD_BUCKETS).flat();
export const FILET_CORE_TAG = "filet crochet";
export const FILET_CHART_TAG = "filet crochet chart";

// Thread/hook supply tags and finished-product tags pull the wrong shoppers.
const EASY = /^(easy|beginner) (filet|crochet|lace)/;
const FILET_BANNED = new Set(["filet", "lace", "crochet thread", "crochet hook", "steel hook", "cotton thread", "gift for crocheter", "crochet supplies", "lace curtain", "doily"]);
export const isBannedFiletTag = (tag: string) => { const t = normalizeKeyword(tag); return isBannedTag(t) || FILET_BANNED.has(t) || /\b(yarn|hooks?|dmc|floss)\b/.test(t); };

export type FiletSeoFacts = { name: string; width: number; height: number; inches: { width: number; height: number }; cm: { width: number; height: number }; foundationChain: number; thread: string; hook: string; gauge: string; yards: number; stitches: string[]; terms: "US" | "UK"; level: string };
export function filetSeoFacts(p: FiletPattern): FiletSeoFacts {
  const s = filetStats(p);
  return {
    name: p.title, width: p.width, height: p.height, inches: s.inches, cm: s.cm, foundationChain: s.foundationChain, thread: p.gauge.thread, hook: p.gauge.hook,
    gauge: gaugeText(p.gauge), yards: s.thread.yards,
    stitches: ["open meshes", "solid blocks", ...(s.lacets ? ["lacets"] : []), ...(s.bars ? ["bars"] : [])], terms: p.terms, level: filetComplexity(p).level,
  };
}

// The "✦ PATTERN DETAILS ✦" body, written by the code from the pattern (the AI never writes these numbers).
export function filetDetails(f: FiletSeoFacts) {
  return [
    `Chart size: ${f.width} meshes wide × ${f.height} rows tall`,
    `Finished size: approximately ${f.cm.width.toFixed(0)} × ${f.cm.height.toFixed(0)} cm (${f.inches.width.toFixed(1)} × ${f.inches.height.toFixed(1)} in)*`,
    `Foundation chain: ${f.foundationChain}`,
    `Stitches: ${f.stitches.join(", ")}`,
    `Skill level: ${f.level}`,
    ...(f.thread ? [`Suggested thread: ${f.thread}${f.hook ? `, ${f.hook}` : ""}`] : []),
    `Gauge: ${f.gauge}`,
    `Thread needed: about ${f.yards.toLocaleString("en-US")} yd (${Math.ceil(f.yards * 0.9144).toLocaleString("en-US")} m)`,
    "",
    "*The finished size depends on your thread, hook and tension. Block your finished piece to size.",
  ].join("\n");
}

const RULE = "⸻⸻⸻⸻";
const INCLUDES = `1) A4 and US Letter PDFs
2) Complete filet chart, plus enlarged working sections with a page locator
3) Quick-read row guide with a tick box for every row
4) Written row-by-row instructions
5) Numbered chart image (PNG)
6) Crocheted-look image (PNG): a preview of the finished lace

If you would like the chart split differently for printing, feel free to send me a message. I'll be happy to help whenever possible.`;
export const filetNotes = (terms: "US" | "UK") => `* This listing is for a digital PDF pattern only. No physical item will be shipped.
* This pattern does not teach basic crochet. It is for crocheters who know chain, ${terms === "UK" ? "treble crochet (UK terms; US double crochet)" : "double crochet (US terms; UK treble)"} and how to read a filet chart.
* Any thread and hook can be used; the finished size will change with them.
* This pattern is for personal use only.
* ${AI_DISCLOSURE}`;
export const filetThanks = (shop: string) => `Thank you for visiting ${shop}. May your meshes stay square and your finished lace be one you'll treasure for years!`;
function layout(headline: string, intro: string, block: string, shop: string, terms: "US" | "UK") {
  return [`${headline}\n${intro}`, "✦ PATTERN DETAILS ✦", block, RULE, "✦ PATTERN INCLUDES ✦", "Your digital download contains:", INCLUDES, RULE, "✦ PLEASE NOTE ✦", filetNotes(terms), RULE, filetThanks(shop)].join("\n\n");
}

const PROPER = ["Christmas", "Halloween", "Easter", "Thanksgiving", "Valentine"];
const properFix = (t: string) => PROPER.reduce((s, w) => s.replace(new RegExp(`\\b${w}\\b`, "gi"), w), t);
const usSpelling = (t: string) => t.replace(/\b([Cc])olour/g, "$1olor").replace(/\b([Cc])entre/g, "$1enter").replace(/\b([Ff])avourite/g, "$1avorite").replace(/\b([Cc])osy\b/g, "$1ozy");

// Title = "<Subject> Filet Crochet Pattern PDF | <Style> Lace <use> | <descriptor> | Instant Download | <season/theme>".
export const FILET_HEADLINE_END = "Filet Crochet Pattern PDF";
export function filetTitle(title: string) {
  const parts = title.split(/\s*[|,]\s*/).map(x => x.trim()).filter(x => x && !/^instant download$/i.test(x));
  const subject = (parts.shift() ?? "").replace(/(\s+(filet|crochet|pattern|pdf|chart))+$/i, "").trim();
  const rest = parts.filter(x => !/\bpdf\b/i.test(x)), at = Math.min(2, rest.length);
  const out = [`${subject} ${FILET_HEADLINE_END}`.trim(), ...rest.slice(0, at), "Instant Download", ...rest.slice(at)];
  while (out.join(" | ").length > 140 && out.length > 3) out.splice(out.indexOf("Instant Download") - 1, 1);
  return out.join(" | ");
}
function introOf(description: string, headline: string) {
  const d = description.trim().replace(new RegExp(`^${headline.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\n`, "i"), "");
  return d.split(/\n\s*\n|✦/)[0].trim().replace(/^[a-z]/, c => c.toUpperCase());
}

export function enforceFiletSeo(seo: SeoResult, f: FiletSeoFacts, shop = brand().name): SeoResult {
  const title = filetTitle(properFix(usSpelling(seo.title))), headline = title.split(" | ")[0];
  const tags = finalizeTags([FILET_CHART_TAG, ...seo.tags].filter(t => !isBannedFiletTag(t) && !(EASY.test(t) && f.level !== "Beginner")), FILET_CORE_TAG, isBannedFiletTag);
  return { ...seo, title, description: layout(headline, properFix(usSpelling(introOf(seo.description, headline))), filetDetails(f), shop, f.terms), tags };
}

// Problems left after enforceFiletSeo (empty = pass); the route retries once on any.
export function filetSeoProblems(seo: SeoResult, f: FiletSeoFacts, shop = brand().name) {
  const p: string[] = [], parts = seo.title.split(" | "), headline = parts[0];
  if (seo.title.length < 100) p.push(`title under 100 characters (${seo.title.length})`);
  if (parts.length < 4) p.push(`title has ${parts.length} segments (need 5, split by " | ")`);
  if (!headline.endsWith(` ${FILET_HEADLINE_END}`)) p.push(`title does not open with "<subject> ${FILET_HEADLINE_END}"`);
  if (!parts.includes("Instant Download")) p.push('title has no "Instant Download" segment');
  const fresh = newTagWords(seo).length;
  if (fresh < MIN_NEW_TAG_WORDS) p.push(`tags add only ${fresh} words not in the title (need ${MIN_NEW_TAG_WORDS})`);
  if (seo.tags.filter(t => GENERIC_TAGS.has(t)).length > MAX_GENERIC_TAGS) p.push("too many generic tags");
  if (seo.tags.length !== 13) p.push(`${seo.tags.length} tags (need 13)`);
  const intro = introOf(seo.description, headline);
  if ((intro.match(/[.!?](\s|$)/g)?.length ?? 0) < 2) p.push("opening paragraph is under 2 sentences");
  if (seo.description !== layout(headline, intro, filetDetails(f), shop, f.terms)) p.push("description does not follow the shop layout");
  if (seo.tags.some(t => EASY.test(t)) && f.level !== "Beginner") p.push("easy/beginner tag on a chart that is not beginner level");
  for (const t of seo.tags) if (isBannedFiletTag(t) || t.length > 20) p.push(`bad tag "${t}"`);
  if (/\b(colour|centre|favourite)\b/i.test(`${seo.title}\n${seo.description}`)) p.push("UK spelling");
  return p;
}
