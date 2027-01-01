// SEO for cross stitch BUNDLE listings, separate from single listings (lib/seo.ts). The AI writes the selling sentences and
// the tags; this file builds the title and lays out the description with every number taken from the patterns.
import { AI_DISCLOSURE, AI_MOCKUP_LINE, COPYRIGHT_LINE, DIGITAL_LINE, GENERIC_TAGS, HELP_LINE, MAX_GENERIC_TAGS, MIN_NEW_TAG_WORDS, ORNAMENT_MAX, REFUND_LINE, finalizeTags, mergeKeywords, newTagWords, parseSeoFacts, properFix, seoFactsFor, usSpelling, type SeoFacts, type SeoResult } from "./seo";
import type { Pattern } from "./types";

// `colors`: different DMC threads across the whole bundle.
export type BundleFacts = { designs: SeoFacts[]; colors: number; backstitch: boolean };
export function bundleFactsFor(patterns: Pattern[]): BundleFacts {
  const threads = patterns.flatMap(p => [...new Set(p.cells)].filter(c => c >= 0).flatMap(c => p.palette[c].blend ?? [p.palette[c].code]).concat(p.backstitch?.paths.length ? [p.backstitch.thread.code] : []));
  return { designs: patterns.map(p => seoFactsFor(p)), colors: new Set(threads).size, backstitch: patterns.some(p => Boolean(p.backstitch?.paths.length)) };
}
// Facts arrive as JSON: all designs well-formed, or none are used.
export function parseBundleFacts(raw: unknown, count: number): BundleFacts | undefined {
  const r = raw as { designs?: unknown; colors?: unknown; backstitch?: unknown } | null | undefined;
  if (!Array.isArray(r?.designs) || r.designs.length !== count || !Number.isInteger(r.colors) || Number(r.colors) < 1) return;
  const designs = r.designs.map(d => parseSeoFacts(d)).filter(d => d !== undefined);
  return designs.length === count ? { designs, colors: Number(r.colors), backstitch: r.backstitch === true } : undefined;
}

export const BUNDLE_PARTS = ["theme", "style", "highlights", "gift", "collection", "opening", "uses", "motifs", "fabric", "closingTitle", "closing"] as const;
export type BundleParts = Record<(typeof BUNDLE_PARTS)[number], string>;
// One clean line per part, whatever the AI returned.
export const bundleParts = (raw: Record<string, unknown>) => Object.fromEntries(BUNDLE_PARTS.map(k => [k, properFix(usSpelling(String(raw[k] ?? "").replace(/[•*#]/g, "").replace(/\s+/g, " ").trim()))])) as BundleParts;

const shorten = (text: string, max: number) => text.length <= max ? text : text.slice(0, max + 1).replace(/\s+\S*$/, "").slice(0, max);
const bare = (text: string) => text.replace(/\b(counted\s+)?cross[- ]stitch\b|\b(patterns?|bundle|pdf)\b/gi, "").replace(/\s+/g, " ").replace(/^[\s,&-]+|[\s,&-]+$/g, "");
// Subject and count first, then as many pictured motifs as fit in Etsy's 140 characters beside the gift phrase.
export function bundleTitle(parts: BundleParts, count: number) {
  const end = ", PDF Download", gift = shorten(bare(parts.gift), 30);
  let title = `${shorten(bare(parts.theme), 35)} Cross Stitch Pattern Bundle, Set of ${count} ${shorten(bare(parts.style), 20)} Charts`.replace(/\s+/g, " ").trim();
  const tail = (gift && title.length + gift.length + 2 + end.length <= 140 ? `, ${gift}` : "") + end;
  for (const motif of parts.highlights.split(",").map(bare).filter(Boolean)) if (`${title}, ${motif}${tail}`.length <= 140) title += `, ${motif}`;
  return title + tail;
}

const n = (v: number) => v.toLocaleString("en-US");
const bullets = (lines: string[]) => lines.map(l => `• ${l}`).join("\n");
const size = (f: SeoFacts, count: number) => `${(f.width / count).toFixed(2)} × ${(f.height / count).toFixed(2)} in / ${(f.width / count * 2.54).toFixed(2)} × ${(f.height / count * 2.54).toFixed(2)} cm`;
const COUNTS = [14, 16, 18];
const SEPARATE = "Each design is its own chart. There is no combined chart of all the designs together.";

// Without facts (designs added as images or PDFs) the numbers are left out, never guessed.
export function bundleDescription(p: BundleParts, names: string[], facts?: BundleFacts, aiMockups = false) {
  const count = names.length, d = facts?.designs, same = d?.every(f => f.width === d[0].width && f.height === d[0].height);
  return [
    `${count} ${bare(p.theme)} Cross Stitch Patterns: ${p.collection}`,
    p.opening, DIGITAL_LINE, p.uses,
    "❤️ PATTERN DETAILS",
    bullets([
      `${count} individual designs`, SEPARATE,
      ...(facts && d ? [
        ...(same ? [`Each chart: ${d[0].width} × ${d[0].height} stitches`] : []),
        `${n(d.reduce((sum, f) => sum + f.stitches, 0))} stitches across the collection`,
        `${facts.colors} DMC colors in total across all ${count} designs`,
        d.every(f => f.fullOnly) ? "Full cross stitches only" : "Full and half cross stitches, as shown in each key",
        facts.backstitch ? "Some designs include backstitch" : "No backstitch",
      ] : []),
    ]),
    p.motifs, "🪡 FABRIC RECOMMENDATION", `${p.fabric}\nUse 3 strands on 11-count and 2 strands on 14- to 18-count.`,
    ...(d ? ["🧵 DESIGNS IN THIS BUNDLE", d.map((f, i) => `${i + 1}. ${f.name}: ${same ? "" : `${f.width} × ${f.height} stitches, `}${n(f.stitches)} stitches in total, ${f.colors} DMC colors`).join("\n"),
      "📐 FINISHED SIZE",
      same ? `Each design, width × height:\n${bullets(COUNTS.map(c => `Aida ${c}: ${size(d[0], c)}`))}`
        : `Width × height on Aida 14:\n${d.map((f, i) => `${i + 1}. ${f.name}: ${size(f, 14)}`).join("\n")}`,
      "Sizes are for the full chart area, including any blank margin. Allow at least 3 in / 7.5 cm of extra fabric on each side."] : []),
    "📄 WHAT YOU WILL RECEIVE",
    facts ? `${count * 2} PDF files, packed in zip folders:\n${bullets([`${count} color chart PDFs, one for each design`, `${count} black and white chart PDFs of the same designs`])}` : `A PDF pattern for each of the ${count} designs.`,
    p.closingTitle.toUpperCase(), p.closing,
    "💌 PLEASE NOTE", bullets(["Fabric, thread, hoop and frame are not included.", "Thread colors may look a little different on your screen."]),
    COPYRIGHT_LINE, REFUND_LINE, HELP_LINE, ...(aiMockups ? [AI_MOCKUP_LINE] : []), AI_DISCLOSURE,
  ].filter(Boolean).join("\n\n");
}

// Tags that the patterns themselves rule out.
export function bundleTags(tags: string[], facts?: BundleFacts) {
  const d = facts?.designs;
  return finalizeTags(mergeKeywords(tags).filter(t => !d
    || !(t === "easy cross stitch" && d.some(f => f.colors > 20 || !f.fullOnly)) && !(t === "christmas ornament" && d.some(f => f.width > ORNAMENT_MAX || f.height > ORNAMENT_MAX))));
}
// What is still wrong (the route then asks the AI once more). Empty = pass.
export function bundleSeoProblems(parts: BundleParts, seo: Pick<SeoResult, "title" | "tags">) {
  const p = BUNDLE_PARTS.filter(k => !parts[k]).map(k => `${k} missing`), fresh = newTagWords(seo).length;
  if (!bare(parts.theme)) p.push("theme has no subject");
  if (seo.tags.length !== 13) p.push(`${seo.tags.length} usable tags (need 13)`);
  if (fresh < MIN_NEW_TAG_WORDS) p.push(`tags add only ${fresh} new words`);
  if (seo.tags.filter(t => GENERIC_TAGS.has(t)).length > MAX_GENERIC_TAGS) p.push("too many generic tags");
  if (!/cross stitch/i.test(parts.opening)) p.push('opening does not say "cross stitch"');
  return p;
}
