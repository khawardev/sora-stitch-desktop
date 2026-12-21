import {layoutSeeds, LAYOUT_EXPLORATION} from "./composition-layout";
import { SURPRISE, YEAR_ROUND } from "./idea-catalog";

// Independent, shuffled dimensions make a batch diverge before the model writes it.
// These are starting points, never a menu of permitted subjects or styles.
const subjects = [
  "an unexpected everyday object with personality", "wildlife or an unusual animal interaction",
  "food, preserving, cooking or kitchen rituals", "books, music, crafting or another pastime",
  "an imaginary place, tiny business or atmospheric landscape", "plants, insects or a naturalist discovery",
  "a human observation, dry joke or relatable feeling", "folklore, celestial imagery or gentle oddities",
  "a surprising collection of related objects", "an abstract arrangement, ornament or visual metaphor",
  "a profession, friendship or personal ritual", "a subject you invent beyond familiar pattern categories",
  "books, reading nooks and bookish characters", "a cozy village, cabin or night sky landscape",
];
const formats = [
  "a bold isolated silhouette", "an asymmetric grouped vignette", "a decorative specimen or study",
  "a miniature scene with depth", "a rhythmic sampler or orderly collection", "a graphic arrangement with optional exact lettering",
  "an environment arranged around a meaningful central object", "an ornamental composition with a deliberate visual rhythm",
  "a selective cutout portrait with a distinctive silhouette", "a compact connected cluster with a clear focal point",
  "a narrative pair of interacting subjects", "a composition invented specifically for the idea",
  "a matching bookmark set", "a full-coverage hoop scene with a stitched sky", "an object silhouette packed with flowers",
  "a dense heirloom tapestry with a central scene", "a grid of matching minis (many patterns in one)", "ornaments hanging from ribbons",
];
const looks = [
  "mid-century cut-paper illustration", "vintage scientific illustration", "bold contemporary folk art",
  "restrained Japanese-inspired graphic simplicity", "playful editorial illustration", "ornate art nouveau",
  "storybook illustration with controlled tonal steps", "dark romantic engraving translated to solid shapes",
  "bright naive geometric illustration", "retro kitchen illustration", "traditional decorative folk ornament",
  "a fresh visual language invented for this subject",
];
const palettes = [
  "inky blue, butter yellow and cream", "earthy terracotta, olive and warm ivory",
  "rich jewel tones with a dark anchor", "two contrasting colours and a quiet neutral",
  "dusty pastels with one sharp accent", "warm sepia and botanical greens",
  "cherry red, pale pink and deep navy", "cool moonlit blues and silver greys",
  "sunny primary colours balanced by cream", "a restrained near-monochrome with one accent",
  "orchid, moss and warm gold", "a surprising harmonious palette chosen for this subject",
  "autumn orange, rust, olive and cream", "Christmas red, pine green and antique gold",
  "winter navy, ice blue and snow white", "spring blush, butter yellow and leaf green",
];
function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function discoveryBrief(count: number, theme: string, niche: string, random = Math.random): string {
  const dimensions = [subjects, formats, looks, palettes].map(items => shuffle(items, random));
  const seasonal = shuffle(["Spring", "Summer", "Autumn", "Winter", "Halloween", "Christmas"], random);
  const seasonalCount = count === 1 ? (random() < .35 ? 1 : 0) : Math.floor(count / 3);
  const occasions = shuffle([...Array<string>(count - seasonalCount).fill(YEAR_ROUND), ...seasonal.slice(0, seasonalCount)], random);
  const layouts = layoutSeeds(count, random);
  const assignments = Array.from({ length: count }, (_, i) => ({
    idea: i + 1, layoutSeed: layouts[i], subjectSeed: dimensions[0][i % subjects.length],
    formatSeed: dimensions[1][i % formats.length], lookSeed: dimensions[2][i % looks.length],
    paletteSeed: dimensions[3][i % palettes.length],
    occasion: theme === SURPRISE ? occasions[i % occasions.length] : theme,
  }));
  return `DIVERGENT DISCOVERY: this is an inspiration session of independent designs, not a matching collection. Give each idea its own visual identity. Use these independently shuffled starting points to break your usual defaults: ${JSON.stringify(assignments)}.
${LAYOUT_EXPLORATION}
The layout seed controls arrangement and boundary; adapt a conflicting format seed to it. Mix both architectures across a batch: full-coverage shapes (hoop circles, bookmark sets, samplers, stamp grids, panoramas, flower-packed object silhouettes) are the bestselling formats, and open connected silhouettes keep the range; every design is one connected group, one matching set of panels, or a dense tapestry of nestled motifs around a central scene. Describe where each supporting element touches or nestles against the focal subject as concretely as the subject itself.
Resolve clashes into coherent visual choices; never mechanically include every seed. Seeds are provocations, not restrictions: reinterpret them or invent beyond them when that makes a stronger design. ${niche ? "The user's niche takes priority over subject seeds; explore different interpretations within it." : "Invent specific subjects; do not default to cats, geese, flowers or scarves across the batch."} A chosen occasion takes priority over a seed. Change the dominant silhouette, composition, palette and visual language across ideas. At most one quote-led design per six ideas unless the user requests lettering. Some designs can be quiet, strange, graphic, sentimental or irreverent; do not make every result cute, cozy, botanical or gift-themed. Treat listing references as evidence of range, never templates to reproduce. Make the contrast visible in the descriptions. State each idea's occasion (or evergreen), layout and how its elements connect, format, look and palette so the concept and image stages preserve those decisions.`;
}

// A custom idea pasted from an Etsy listing title ("Christmas Steam Train Cross Stitch Pattern — Snowy Railway Station
// PDF") names a product to design, not words to letter or a logo to draw.
export const isListingTitle = (idea: string) => /\b(cross[- ]?stitch|pattern|pdf|chart|printable|instant download|counted)\b/i.test(idea);
// Bestseller formats a listing title can become, so the same kind of title doesn't always get the same layout.
const LISTING_FORMATS = {
  tapestry: "a dense heirloom tapestry filling a full rectangle: the subject in its setting runs across the middle band as one connected panorama (about 40% of the area), a top band of three to five themed motifs and a bottom band of a few prop clusters nestle tightly against it and each other, every motif a different object, tiny four-point sparkle stars and sprigs filling the gaps, the fabric (transparent) showing between elements with no painted sky; the layout names the full rectangle as the outer silhouette",
  grid: "many patterns in one: a tidy grid of matching minis (2×2 up to 4×4), each mini one simple bold subject, in even rows and columns, open or each in its own square tile, each mini a different subject from the title's world in one shared style, scale and palette (breeds, species, icons or scenes); the layout names the grid size",
  cradle: "one centred subject cradled by a curving branch or an open wreath of leaves, berries and seasonal flowers wrapping around it, a few tiny sparkles, a moon or snowflakes nearby, generous fabric around it",
  circle: "a full-coverage circle sized for a hoop: the subject in its landscape, sky or background painted in, filling the circle edge to edge",
  quadrants: "a square split into four quadrants by one shared element (a tree trunk and branches, a cross of vines), each quadrant a small scene of the title's subject in a different season, time of day or variation",
  built: "a larger shape (a Christmas tree triangle, a heart, a wreath ring) built entirely from many small motifs of the title's subject",
  lineup: "a row of three to five matching figures of the title's subject standing side by side under a garland or arch of greenery, bows and bells",
  ornaments: "two to four simply patterned ornaments (hearts, baubles, stars) of the title's theme hanging at different heights from ribbons or one branch",
} as const;
type ListingFormat = keyof typeof LISTING_FORMATS;
// Formats that suit the title's wording: a set or plural subjects suit a grid, a bookmark title a bookmark set.
export function listingFormats(idea: string): ListingFormat[] {
  if (/\b(set|minis?|collection|bundle|advent|sampler set|\d+ (?:designs|patterns|motifs))\b/i.test(idea)) return ["grid", "built", "lineup"];
  if (/\b(village|town|station|market|street|landscape|scene|farm|workshop)\b/i.test(idea)) return ["tapestry", "circle", "quadrants", "grid"];
  return ["tapestry", "grid", "cradle", "circle", "quadrants", "built", "lineup", "ornaments"];
}
const LISTING_LOOK = "Look: flat 2D heirloom storybook illustration in even daylight colours (a night or twilight sky only inside an enclosed shape), objects in simple front or side view with matte flat fills, bold simplified shapes, outlines in a darker shade of each colour, at most three flat tonal steps per colour, few elements each large enough to stitch clearly, and the season's classic palette (Christmas: deep red, pine green, antique gold, snow white and touches of navy and warm brown; autumn: orange, rust, olive, gold and cream; winter: navy, ice blue and white; spring: blush, butter yellow and leaf green) chosen to look rich on cream fabric. Carry the format, look and palette into the image prompt.";
function listingTitleBrief(idea: string, random: () => number) {
  const suited = /\bbookmarks?\b/i.test(idea) ? null : listingFormats(idea), pick = suited && suited[Math.floor(random() * suited.length)];
  const format = pick ? `Format for this run: ${LISTING_FORMATS[pick]}. Use it unless it clearly can't express the title; then choose another of these bestseller formats: ${suited.filter(f => f !== pick).map(f => LISTING_FORMATS[f]).join("; ")}.` : "Format: a matching set of two or three tall bookmarks with shaped tops, each filled edge to edge with its own subject.";
  return `LISTING-TITLE IDEA: the custom idea is an Etsy listing title. Design the finished pattern a bestselling cross-stitch shop sells under that title, never a logo, badge or poster for it. The title is never lettering: draw no words unless the title puts them in quotes. Read the title for the subject, setting, season and buyer, and use every one of them. ${format} ${LISTING_LOOK}`;
}

// A subject-only custom idea also needs an escape from the model's default look.
// Chosen gallery ideas already contain these decisions and must keep them. A listing title gets the bestseller brief
// instead of random looks, since a random "editorial" or "geometric" seed turns it into a poster.
export function conceptDiscoveryBrief(random = Math.random, idea = ""): string {
  if (isListingTitle(idea)) return listingTitleBrief(idea, random);
  const pick = (items: readonly string[]) => items[Math.floor(random() * items.length)];
  return `OPEN CONCEPT EXPLORATION: the custom user idea takes priority over every seed. Preserve its exact subject, action, words and any specified style, colours, season or layout. Only fill visual choices the user left open. Consider this fresh combination: layout: ${layoutSeeds(1,random)[0]}; format: ${pick(formats)}; visual language: ${pick(looks)}; palette: ${pick(palettes)}. The layout seed takes priority over an incompatible format seed, unless the user specifies a layout. Reinterpret incompatible seeds into a coherent design. These are optional creative starting points, never a reason to replace an explicit request. Carry the resulting look, format and palette through to the image prompt.`;
}
