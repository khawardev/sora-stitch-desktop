// Rule-based fixes to the rewritten listings (no AI calls): adds missing niche tags, swaps occasion tags that do not fit,
// renames two bundles, cleans description formatting and reports missing stitch counts. Writes a new file + a diff report.
// Run: node --import tsx scripts/fix-listings-v2.mts [in.json] [out.json] [report.md] (default: v2 in place; safe to re-run)
import { readFileSync, writeFileSync } from "node:fs";
import { cleanDescription, validTag } from "../lib/seo";

type Listing = { listing_id: string; title: string; tags: string[]; description: string; listingType: string; theme: string };
const [src = "seo-revamp/improved-listings-v2.json", out = src, report = "seo-revamp/changes-v2.md"] = process.argv.slice(2);
const before: Listing[] = JSON.parse(readFileSync(src, "utf8"));
const listings: Listing[] = structuredClone(before);

// Weakest first: eRank shows "easy/beginner cross stitch" under 20 searches; vague gift phrases next; "small" 152/mo.
const WEAK = ["easy cross stitch", "beginner cross stitch", "gift for her", "holiday gift", "christmas lover gift", "small cross stitch"];
const PROTECTED = new Set(["cross stitch pattern", "counted cross stitch", "needlepoint chart"]);
const log: Record<string, string[]> = {};
const note = (l: Listing, msg: string) => (log[l.listing_id] ??= []).push(msg);
const added = new Map<string, Set<string>>();

// Adds a tag by replacing the weakest one, so every listing keeps exactly 13.
function addTag(l: Listing, tag: string, why: string) {
  if (l.tags.includes(tag)) return;
  if (!validTag(tag)) throw new Error(`invalid tag ${tag}`);
  const mine = added.get(l.listing_id) ?? new Set<string>();
  const weak = WEAK.find(t => l.tags.includes(t) && !mine.has(t))
    ?? [...l.tags].reverse().find(t => !PROTECTED.has(t) && !mine.has(t) && !/cross stitch$/.test(t));
  if (!weak) throw new Error(`no replaceable tag on ${l.listing_id}`);
  l.tags[l.tags.indexOf(weak)] = tag;
  mine.add(tag); added.set(l.listing_id, mine);
  note(l, `tag +"${tag}" −"${weak}" (${why})`);
}

const dims = (l: Listing) => {
  const m = l.description.match(/(\d{2,3})\s*(?:stitches\s*)?(?:wide\s*)?(?:[x×]|by)\s*(\d{2,3})\b/i);
  return m ? [+m[1], +m[2]] : null;
};
const isChristmas = (l: Listing) => l.theme === "christmas" || /christmas|xmas/i.test(l.title);

for (const l of listings) {
  // christmas ornament: small Christmas designs (both sides ≤ 110 stitches ≈ 8 in on 14 ct) and the mini ornament bundle.
  const d = dims(l);
  if (isChristmas(l) && (l.listing_id === "4617999537" || (l.listingType !== "bundle" && d && Math.max(...d) <= 110)))
    addTag(l, "christmas ornament", d ? `${d.join("x")} stitches` : "mini ornament bundle");

  // snarky cross stitch: sarcastic / self-deprecating quote listings.
  if (["4600464434", "4600469340", "4600458580", "4596714504"].includes(l.listing_id)) addTag(l, "snarky cross stitch", "sarcastic quote");

  // witchy cross stitch: Halloween theme or gothic / witchy / goth in title or tags.
  if ((l.theme === "halloween" || /witch|gothic|halloween|\bgoth\b|spooky/i.test(`${l.title} ${l.tags.join(" ")}`)))
    addTag(l, "witchy cross stitch", "halloween/gothic design");

  if (/gnome/i.test(l.title)) addTag(l, "gnome cross stitch", "gnome design");

  // mothers day gift only on floral, mother/baby designs; otherwise a buyer-gift tag the listing does not have yet.
  const lead = l.title.split(",")[0];
  const fits = l.theme === "floral" || /mother|\bmom\b|baby|nursery/i.test(l.title) || /lavender|rose|poppy|peony|flower|floral|iris|cosmos|hydrangea/i.test(lead);
  const md = l.tags.indexOf("mothers day gift");
  if (md >= 0 && !fits) {
    const text = `${l.title} ${l.tags.join(" ")}`.toLowerCase();
    const options = isChristmas(l) ? ["christmas gift"]
      : /\bcat\b/.test(text) ? ["cat lover gift", "cat mom gift"]
      : /fox/.test(text) ? ["fox lover gift", "animal lover gift"]
      : /hummingbird|bird/.test(text) ? ["bird lover gift", "birdwatcher gift", "gardener gift"]
      : /butterfly|beetle|insect/.test(text) ? ["gardener gift", "nature lover gift"]
      : /\bbee\b|honeybee/.test(text) ? ["bee lover gift", "gardener gift", "nature lover gift"]
      : /pitcher|still life|kitchen|food/.test(text) ? ["foodie gift", "housewarming gift"]
      : ["animal lover gift", "nature lover gift", "housewarming gift"];
    const pick = [...options, "birthday gift"].find(t => !l.tags.includes(t))!;
    l.tags[md] = pick;
    note(l, `tag +"${pick}" −"mothers day gift" (not a floral/mother/baby design)`);
  }
}

// Bundle titles that say "Geometric" instead of what is in the set.
const TITLES: Record<string, string> = {
  "4617999537": "Christmas Ornament Cross Stitch Pattern Bundle, 10 Mini Holiday Animals, Reindeer Polar Bear Owl, Small Xmas Chart PDF",
  "4616630277": "Animal Cross Stitch Pattern Bundle, 20 Wildlife and Flower Designs, Highland Cow Red Panda Seahorse, Nature Lover Gift, PDF",
};
for (const l of listings) if (TITLES[l.listing_id] && l.title !== TITLES[l.listing_id]) {
  if (TITLES[l.listing_id].length > 140) throw new Error(`title too long ${l.listing_id}`);
  note(l, `title "${l.title}" → "${TITLES[l.listing_id]}"`); l.title = TITLES[l.listing_id];
}

// Description formatting on every listing.
let formatted = 0;
for (const l of listings) { const c = cleanDescription(l.description); if (c !== l.description) { l.description = c; formatted++; note(l, "description formatting"); } }

// Self-checks: 13 unique valid tags everywhere, titles ≤ 140.
for (const l of listings) {
  if (l.tags.length !== 13 || new Set(l.tags).size !== 13 || !l.tags.every(validTag)) throw new Error(`bad tags ${l.listing_id}`);
  if (l.title.length > 140) throw new Error(`title too long ${l.listing_id}`);
}

// Missing stitch counts: listings with none, and bundle designs listed without one. Reported only; never invented.
const noCount = listings.filter(l => !dims(l) && !/\d+\s*stitches/i.test(l.description));
// Bundle design lists: the bullets right after a "What's included" heading, when some of them carry a stitch count.
const includedList = (text: string) => {
  const lines = text.split("\n"), at = lines.findIndex(s => /^what'?s included:?$/i.test(s.trim()));
  if (at < 0) return [];
  const list: string[] = [];
  for (const s of lines.slice(at + 1)) { if (!/^- /.test(s)) break; list.push(s); }
  return list;
};
const bundleGaps = listings.filter(l => l.listingType === "bundle").map(l => {
  const list = includedList(l.description), counted = list.filter(s => /\d+\s*[x×]\s*\d+\s*stitches/i.test(s));
  return { l, missing: counted.length ? list.filter(s => !counted.includes(s) && !/additional|plus \d|coordinating/i.test(s)) : [] };
}).filter(g => g.missing.length);

writeFileSync(out, JSON.stringify(listings, null, 1));
const count = (re: RegExp) => Object.values(log).flat().filter(m => re.test(m)).length;
const lines = [
  "# Listing fixes v2 (rule-based, no AI)", "",
  `Source: ${src} → ${out}. ${Object.keys(log).length} of ${listings.length} listings changed.`, "",
  "| Fix | Listings |", "| --- | --- |",
  ...["christmas ornament", "snarky cross stitch", "witchy cross stitch", "gnome cross stitch"].map(t => `| +${t} | ${count(new RegExp(`\\+"${t}"`))} |`),
  `| mothers day gift swapped | ${count(/−"mothers day gift"/)} |`, `| bundle titles | ${count(/^title/)} |`, `| description formatting | ${formatted} |`, "",
  "## Per listing", "",
  ...listings.filter(l => log[l.listing_id]).flatMap(l => [`**${l.listing_id}** ${before.find(b => b.listing_id === l.listing_id)!.title}`, ...log[l.listing_id].map(m => `- ${m}`), ""]),
  "## Needs stitch counts (add from the pattern files)", "",
  `### No stitch count in the description (${noCount.length})`, ...noCount.map(l => `- ${l.listing_id} ${l.title}`), "",
  "### Bundle designs listed without a stitch count", ...bundleGaps.flatMap(g => [`- **${g.l.listing_id}** ${g.l.title}`, ...g.missing.map(s => `  ${s}`)]), "",
];
writeFileSync(report, lines.join("\n"));
console.log(lines.slice(0, 13).join("\n"));
