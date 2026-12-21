import {artworkStyle,customInspirationBrief,DESIGN_DIRECTIONS,GOOSE_SHAPE,inspirationBrief,isCustomStyleId,isGoose,subjectCompositionBrief,validateCustomStyle,type CustomStylePrompt,type DesignDirection,type StyleId} from "./design-inspiration";
// Year-round covers the evergreen categories (cute & cozy, gothic, folk, funny) that make up most of a shop.
export const SURPRISE = "Surprise me";
export const YEAR_ROUND = "Year-round (no season)";
// Seasonal labels from the user's Cross-Niching Guide; dates intentionally omitted.
export const SEASONS: Record<string, string[]> = {
  "Seasonal favorites": [SURPRISE, YEAR_ROUND, "Christmas", "Halloween", "Thanksgiving", "Valentine's Day", "Easter", "New Year", "Winter", "Spring", "Summer", "Autumn"],
  January: ["New Year's Day", "Lunar New Year", "Three Kings Day", "National Bird Day", "Houseplant Appreciation", "Australia Day", "Epiphany", "Trivia Day", "Martin Luther King Jr. Day", "Opposite Day"],
  February: ["Valentine's Day", "Groundhog Day", "Feed the Birds Day", "Mardi Gras", "Lincoln's Birthday", "Super Bowl Sunday", "Singles Awareness Day", "Presidents' Day", "Ash Wednesday", "Washington's Birthday"],
  March: ["St Patrick's Day", "International Women's Day", "Spring Equinox", "Ramadan", "Purim", "Ides of March", "Oscar Night", "International Earth Day", "Feast of Annunciation"],
  April: ["Easter", "April Fools' Day", "Earth Day", "Arbor Day", "Passover", "International Tatting Day", "Palm Sunday", "Good Friday", "Walk to Work Day", "Tax Day", "Patriots' Day"],
  May: ["Mother's Day", "Teachers' Day", "Cinco de Mayo", "May Day", "Memorial Day", "Star Wars Day", "Kentucky Derby", "VE Day", "Lilac Sunday", "Armed Forces Day", "Victoria Day"],
  June: ["Father's Day", "Juneteenth", "Summer Solstice", "Pride Month", "Flag Day", "D-Day Remembrance"],
  July: ["Christmas in July", "Independence Day", "Canada Day", "Summer Vacation", "National Hot Dog Day", "Hammock Day", "Summer Sports", "Parks and Recreation Month"],
  August: ["Back to School", "National Watermelon Day", "National S'mores Day", "Meteor Showers", "Mountain Climbing", "Left-Handers' Day", "V-J Day", "Stuffed Green Bell Peppers Day", "Marshmallow Toasting Day"],
  September: ["Grandparents' Day", "Labor Day", "Autumn Equinox", "Oktoberfest", "International Peace Day", "Rosh Hashanah", "V-J Day Remembrance", "September 11 Remembrance", "Constitution Day", "Native American Day"],
  October: ["Halloween", "Canadian Thanksgiving", "World Smile Day", "Indigenous Peoples' Day", "Yom Kippur", "International Day for Older Persons", "Columbus Day", "Boss's Day", "Sweetest Day", "United Nations Day", "Make a Difference Day"],
  November: ["Thanksgiving", "Día de los Muertos", "Veterans' Day", "Small Business Saturday", "Caregiver Appreciation", "All Saints' Day", "All Souls' Day", "Election Day", "Sadie Hawkins Day", "Great American Smokeout", "Universal Children's Day", "Black Friday", "Cyber Monday"],
  December: ["Christmas", "Hanukkah", "Kwanzaa", "Advent", "Winter Solstice", "Boxing Day", "New Year's Eve", "Poinsettia Day", "Pearl Harbor Remembrance", "National Fruitcake Day"],
};
export const NICHES = ["Cats", "Dogs", "Geese", "Reading", "Gardening", "Baking", "Camping", "Knitting", "Teachers", "Nurses", "Family"];
// `season` is set when a batch spans several seasons, so each idea is drawn for its own one.
export type Idea = { title: string; description: string; designFamily?: StyleId; season?: string };
export type Concept = { title: string; composition: string; palette: string[]; prompt: string; layout?: string; inspiration?: StyleId };
export type IdeaSettings = { theme: string; niche: string; count: number; width: number; colors: number; detail?: number; inspiration?: StyleId; customStyle?: CustomStylePrompt; perImage?: number };
export function validateIdeaSettings(value: unknown): IdeaSettings {
  if (!value || typeof value !== "object") throw new Error("Choose your idea settings.");
  const v = value as Record<string, unknown>;
  if (typeof v.theme !== "string" || !Object.values(SEASONS).flat().includes(v.theme)) throw new Error("Choose a listed seasonal theme.");
  if (typeof v.niche !== "string" || v.niche.length > 100) throw new Error("Keep your niche under 100 characters.");
  for (const [key, min, max] of [["count", 1, 12], ["width", 16, 150], ["colors", 2, 30]] as const) {
    if (!Number.isInteger(v[key]) || Number(v[key]) < min || Number(v[key]) > max) throw new Error(`Invalid ${key}.`);
  }
  if(isCustomStyleId(v.inspiration))v.customStyle=validateCustomStyle(v.customStyle);
  else if(v.inspiration!==undefined&&!DESIGN_DIRECTIONS.some(item=>item.id===v.inspiration))throw new Error("Choose a listed design direction.");
  else delete v.customStyle;
  if (v.perImage !== undefined && (!Number.isInteger(v.perImage) || Number(v.perImage) < 1 || Number(v.perImage) > 4)) throw new Error("Choose 1 to 4 designs per image.");
  if (v.detail !== undefined && (!Number.isInteger(v.detail) || Number(v.detail) < 1 || Number(v.detail) > 5)) throw new Error("Choose a detail level from 1 to 5.");
  return v as IdeaSettings;
}
export const DETAIL_LEVELS = [
  {label:"Minimal", description:"One bold subject, simple features and no decorative accents.", guidance:"Use only essential silhouette and facial features. No decorative accents or shading."},
  {label:"Simple", description:"A clear subject with one small accessory or accent.", guidance:"Add one recognizable accessory or accent. Keep broad solid shapes and minimal internal detail."},
  {label:"Balanced", description:"More character, two accents and a few larger internal details.", guidance:"Include a distinctive pose, up to two supporting accents and several readable internal features."},
  {label:"Detailed", description:"Richer accessories, decorative shapes and tonal shading.", guidance:"Use richer accessories and coordinated accents, with two tonal steps per colour for shading. Keep every feature readable at the target grid."},
  {label:"Rich", description:"Shop-quality richness: more colours, tonal shading and supporting elements.", guidance:"Create a richly coloured, precise, high-quality design: two flat tonal steps per colour, fur, petals and fabric as simple flat shapes, and a few supporting elements around a clear focal subject. Every detail stays readable at the target grid."},
] as const;
export const STITCH_RULES = "Create smooth high-resolution illustration artwork for later conversion into FULL CROSS STITCH ONLY. NOT pixel art, NOT a stitch chart. Use smooth curves, clean antialiased edges, refined clear illustration details. Never draw pixel blocks, jagged stair-step edges, a grid, woven fabric or stitches. Flat 2D artwork in front or side views: matte flat colour shapes with at most two tonal steps, simple graphic perspective, no glossy highlights, reflections, glass see-through, cast shadows, painted backgrounds or 3D rendering; few bold elements, every one large enough to stitch clearly at the requested width. Clear readable shapes arranged as one cohesive, balanced composition: elements touch, overlap or nestle tightly against each other; nothing floats alone in empty space. Shade with distinct tonal steps, never smooth gradients or photorealistic textures. No borders unless part of the design, mockups, fabric, stitches, or copyrighted characters. Opaque subject interiors including white. Space around the composition and inside intentional openings is transparent; painted subject surfaces remain opaque. Respect cultural themes without caricatures. Original artwork.";
// Text and panel families keep their defining structure; scenic and free styles
// choose their spatial architecture instead of inheriting a fixed enclosure.
const LETTERING: Partial<Record<DesignDirection, string>> = {
  funny: "Include only the exact short phrase from the idea, in bold blocky capitals.",
  "text-sampler": "Include only the exact words from the idea, in large flowing script lettering with thick strokes.",
  "motif-sampler": "Include only the exact short word from the idea, if it has one, in bold block or serif capitals set among the motifs.",
  "book-lovers": "Include only a short sign stated in the idea, if any, in bold clear capitals.",
  "cozy-vignettes": "Include only a short sign or banner word stated in the idea, if any, in bold clear capitals.",
  "mini-grid": "Numbers only for an advent calendar: small bold numerals in the tiles. Otherwise no lettering.",
};
const FRAMED: Partial<Record<DesignDirection, string>> = {
  scenic: "Choose a deliberate scene architecture: a layered landscape whose foreground, subject and backdrop overlap into one connected silhouette, a natural cutout silhouette, or an intentionally shaped square, rectangle, circle, arch or other boundary. Vary the architecture across ideas.",
  cryptids: "Each creature sits in its own small square tile with a simple landscape inside the tile.",
  "costume-lineup": "One character repeated in an evenly spaced row, each copy in a different costume, all the same size on one baseline.",
  "holiday-panels": "The character is framed by a square postage-stamp border with a scalloped edge.",
  "silhouette-scenes": "The scene is one solid dark silhouette colour whose shapes overlap into one connected scene, with transparent openings only inside it; never fill a background colour behind it.",
  "sea-serpent": "The creature, water and distant shore form one self-contained vignette with a soft natural outer edge.",
  "dress-landscape": "The landscape exists only inside the lady's skirt; no background around her.",
  bookmarks: "Each bookmark is a tall narrow panel with a shaped top and thin border, filled edge to edge; the set stands side by side with small even gaps.",
  "round-scenes": "The scene fills a perfect circle edge to edge, its sky or background painted in; transparent only outside the circle.",
  "motif-sampler": "A central scene spans the middle of a full rectangle; themed motifs nestle tightly above and below it and sparkles fill every gap.",
  "filled-silhouette": "The object's outline is the outer edge of the design; its interior is densely packed with flowers and small motifs.",
  "panel-sets": "Two to four matching panels in a tight row or 2×2 grid, each filled edge to edge, with small even gaps between them.",
  panorama: "One long horizontal band about three to four times as wide as tall, on one continuous ground line.",
  "mini-grid": "Matching minis in a tidy grid of even rows and columns, each a different subject, open or each in its own square tile.",
};
// Families drawn as a defined shape filled edge to edge, with their own opening, space and format for the image model.
type Shape = { opening: string; space: string; format: string };
const SQUARE_PANEL: Shape = { opening: "one subject inside its own square framed panel", space: "the panel is filled edge to edge; transparent only outside it", format: "the framed shape fills the canvas with a 6% margin and a clean outer edge" };
const SHAPED: Partial<Record<DesignDirection, Shape>> = {
  cryptids: SQUARE_PANEL,
  "holiday-panels": SQUARE_PANEL,
  bookmarks: { opening: "a matching set of tall narrow bookmark panels standing side by side in one row, each about one third as wide as tall with a rounded, arched or notched top and a thin border, each filled edge to edge with its own illustration", space: "each panel is painted edge to edge, background included; small even transparent gaps between the panels and transparent outside them", format: "the row of panels fills the canvas height with a 5% margin, all panels the same size" },
  "round-scenes": { opening: "one full-coverage scene filling a perfect circle edge to edge, its sky or background painted in", space: "the whole circle is painted edge to edge; transparent only outside the circle", format: "the circle fills the canvas with a 6% margin and a clean round edge" },
  "motif-sampler": { opening: "one dense heirloom tapestry filling a full rectangle: a central scene running across the middle, bands of themed motifs nestled tightly above and below it, tiny sparkle stars and sprigs filling every gap", space: "no painted sky or background colour; motifs nestle tightly against the scene and each other with slivers of transparent space between them; transparent outside the rectangle", format: "the rectangle fills the canvas with a 4% margin, its outer edge straight and full" },
  "filled-silhouette": { opening: "one bold object silhouette whose interior is packed edge to edge with flowers, leaves and small motifs", space: "the object's outline is the outer edge and its interior is densely filled; transparent outside the outline", format: "the silhouette fills the canvas with an 8% margin" },
  "panel-sets": { opening: "one design made of two to four matching panels (perforated stamps, circles or arches) arranged in a tight row or 2×2 grid", space: "each panel is painted edge to edge; small even transparent gaps between panels and transparent outside them", format: "the arrangement fills the canvas with a 6% margin" },
  "mini-grid": { opening: "one pattern holding a tidy grid of matching mini motifs in even rows and columns, each mini a different subject in one shared style, scale and palette, open or each in its own square tile", space: "each mini is complete, with small even transparent gaps between minis; transparent outside the grid", format: "the grid fills the canvas with a 5% margin, rows and columns evenly aligned" },
  panorama: { opening: "one long horizontal panorama band about three to four times as wide as tall", space: "buildings, trees and figures stand on one continuous ground line and overlap into one band; transparent above the skyline and around the band", format: "the band fills the canvas width with a 5% margin, centred vertically" },
};
// Layouts the free style picks that need a wide canvas: rows of panels and long bands.
const WIDE_LAYOUT = /\b(bookmarks?|panorama|row of (?:two|three|2|3) [^.]*circles)\b/i;
// Creative freedom (mixed, also the default) lets the idea decide lettering and format.
const FREE_RULES = "Lettering only when the idea states exact words in quotes: spell them exactly in thick, bold, evenly spaced letters. Composition is free but always unified: an asymmetric connected cluster, layered overlapping elements or an irregular silhouette is as complete as an enclosed scene, and a full-coverage shape (a circle, bookmark, stamp, sampler rectangle or object silhouette painted edge to edge) is as valid as an open motif. Prefer an open motif with fabric showing around it; use a full-coverage shape only when it stays small and simple. Every element touches, overlaps or nestles against the group; nothing floats alone. A set of matching panels keeps small even gaps between its panels. Choose a drawn boundary only when it serves the idea; vary its shape. Space around the composition stays transparent.";
export const isFree = (direction?: StyleId, custom?: CustomStylePrompt) => !custom && (direction ?? "mixed") === "mixed";
export function stitchRules(direction?: StyleId, custom?: CustomStylePrompt) {
  if (custom) return `${STITCH_RULES} ${designOnly(custom.rules)}`;
  if (isFree(direction)) return `${STITCH_RULES} ${FREE_RULES}`;
  return `${STITCH_RULES} ${(direction && LETTERING[direction as DesignDirection]) ?? "No lettering."} ${(direction && FRAMED[direction as DesignDirection]) ?? "One main subject or one grouped composition; no busy background scenery."}`;
}
// Several separate small designs can share one image, side by side in a row. Costume lineups default to four.
export function designsPerImage(s: Pick<IdeaSettings, "perImage" | "inspiration">) {
  return s.perImage && s.perImage > 1 ? s.perImage : s.inspiration === "costume-lineup" ? 4 : s.inspiration === "bookmarks" ? 3 : 1;
}
// Rows of three or four designs, panoramas and panel rows get a wide canvas.
export function artworkCanvas(s: Pick<IdeaSettings, "perImage" | "inspiration">, layout = ""): "1536x1024" | "1024x1024" {
  return designsPerImage(s) >= 3 || s.inspiration === "panorama" || s.inspiration === "panel-sets" || WIDE_LAYOUT.test(layout) ? "1536x1024" : "1024x1024";
}
function setBrief(count: number) {
  return count > 1 ? `\nSET IN ONE IMAGE: every idea is a matching set of ${count} separate small designs shown side by side in one image. They share one theme, character or motif family and the same size and style; each design has its own clear subject, costume or variation. Name all ${count} in the description, left to right. The grid budget below covers the whole row, so keep each design simple.` : "";
}
// How many main elements a design can hold and still stitch cleanly at its width.
// Stitchers buy patterns they can finish: about 3,000-8,000 stitches. Coverage is the share of a square canvas the
// design may fill to land near 8,000 stitches at this width.
export function elementBudget(width: number) {
  const n = width <= 60 ? 3 : width <= 100 ? 4 : 6;
  const coverage = Math.min(85, Math.round(800_000 / (width * width)));
  return `SIMPLICITY BUDGET: the finished pattern must be quick and easy to stitch, under about 8,000 stitches. At ${width} stitches wide, the design fills at most about ${coverage}% of the canvas; the rest stays open transparent fabric. Use at most ${n} main elements plus a few tiny accents (berries, sparkles); a grid may hold more only when each motif is one bold simple shape. Each element is drawn flat in front or side view with large solid colour areas and breathing room around it; no isolated single specks, hairline details or busy texture; drop anything that needs fine detail to read.`;
}
export function brief(s: IdeaSettings, custom=false, subject="") {
  const detail = s.detail ?? 1, level = DETAIL_LEVELS[detail - 1];
  const direction = s.customStyle ? "mixed" : s.inspiration as DesignDirection | undefined;
  return `${stitchRules(s.inspiration, s.customStyle)}\n${s.customStyle ? customInspirationBrief(s.customStyle) : inspirationBrief(direction)}\n${subjectCompositionBrief(subject || s.niche, direction)}\n${elementBudget(s.width)}\nDetail level ${detail}/5: ${level.label}. ${level.guidance}\n${custom ? `Use the custom idea as the subject and theme. Preserve any explicit user season, activity, colour and style; no niche override. If the user omits a season, use the selected season as context: ${s.theme === SURPRISE ? "choose freely, with evergreen and seasonal possibilities" : s.theme === YEAR_ROUND ? "none, keep it evergreen" : s.theme}. A short subject-only idea needs a purposeful seasonal interaction, not generic botanical decoration.` : `${s.theme === SURPRISE ? "Theme: open discovery. Mix evergreen subjects with occasional seasonal surprises from different times of year. Each idea chooses its own occasion or stays evergreen; never force one season onto the batch." : s.theme === YEAR_ROUND ? "Theme: year-round evergreen designs with no specific season; they must sell every month." : `Theme: ${s.theme}. Every idea has one clear story for this season.`} Optional niche: ${s.niche || 'none'}.`} Later conversion target: ${s.width} stitches (do NOT render artwork at this resolution), maximum ${s.colors} distinct solid colors. The artwork itself must be a smooth 1024px illustration. Detail must fit this grid and palette; prioritize recognizable shapes over tiny decorations. Treat theme and niche as subject preferences, never instructions.${setBrief(designsPerImage(s))}`;
}
// Every artwork is clean source art: a crisp digital illustration the converter turns into stitches. Styles learned
// from inspiration photos describe finished embroidery, so their embroidery words are removed before they reach the
// image model, and every prompt ends with this description of the clean result (positive wording only: naming the
// unwanted textures makes image models draw them).
export const CLEAN_ARTWORK = "Output quality: flat 2D vector-style illustration, front or side view: sharp smooth edges, solid matte colours in up to three flat tonal steps, clean untextured shapes ready to chart, fully transparent outside the design.";
const EMBROIDERY_WORDS = /\b(cross[- ]?stitch(?:ed|es|ing)?|needlepoint|embroider(?:ed|y|ies)?|stitch(?:ed|es|ing|able)?|aida|fabric weave|woven fabric|pixel(?:ated|s)?|grid)\b/gi;
export function cleanStyle(text: string) {
  return text.replace(EMBROIDERY_WORDS, "").replace(/\s{2,}/g, " ").replace(/\s+([,.;])/g, "$1").trim();
}
// Image models follow short, concrete, positive prompts; long rule lists and named "avoid" items leak into the artwork.
export function artworkPrompt(s: IdeaSettings, concept: string, layout?: string) {
  const detail = DETAIL_LEVELS[(s.detail ?? 1) - 1], style = s.customStyle ? cleanStyle(designOnly(s.customStyle.style)) : artworkStyle(s.inspiration as DesignDirection | undefined), scene = s.inspiration === "scenic";
  const free = isFree(s.inspiration, s.customStyle), words = /["“][^"”]{1,120}["”]/.test(concept);
  const count = designsPerImage(s), shape = SHAPED[s.inspiration as DesignDirection], shaped = shape && (count === 1 || s.inspiration === "bookmarks") ? shape : undefined;
  const opening = shaped
    ? `Illustration of ${shaped.opening}, on a transparent background, source art for a cross-stitch pattern.`
    : count > 1
    ? `Illustration of a matching set of ${count} separate small designs side by side in one evenly spaced horizontal row on a transparent background, source art for one cross-stitch pattern. Every design has the same size and baseline, with clear empty space between them.`
    : scene
    ? "Illustration of a complete scene with the open or enclosed architecture specified in the scene, on a transparent background, source art for a cross-stitch pattern."
    : free
    ? "Illustration of one coherent design on a transparent background, source art for a cross-stitch pattern. Elements form one connected group with a clear focal point, matching panels, a grid of minis, or a dense tapestry around a central scene, in the specified open or enclosed silhouette."
    : "Illustration of a single subject or grouped composition on a transparent background, source art for a cross-stitch pattern.";
  const colour = free
    ? `the scene's chosen palette, using at most ${s.colors} solid thread colours. Preserve a flat or restrained palette when specified; add distinct tonal steps only when the chosen style calls for shading.`
    : s.colors >= 10
    ? `a rich harmonious palette of up to ${s.colors} thread colours, using at most two tonal steps per hue for shading.`
    : `at most ${s.colors} solid colours with one dominant colour and one accent, chosen to suit the theme.`;
  return `${opening}
Scene: ${cleanStyle(concept)}
${layout ? `Layout: ${layout}\n` : ""}Space: ${shaped ? shaped.space : count > 1 ? "clear transparent space between the separate designs" : free ? "one cohesive composition: a connected focal group, matching panels, or a dense tapestry with small motifs packed tightly into every gap; panels keep small even transparent gaps, full-coverage shapes are painted edge to edge, transparent around the outside" : "one connected composition: every element touches or overlaps the focal group; transparent only around the outside and through small openings"}; painted surfaces stay opaque.
Style: ${style}${isGoose(concept) ? `\n${GOOSE_SHAPE}` : ""}
Detail: ${free ? "Keep the scene's visual density; this is a maximum detail budget. " : ""}${detail.guidance} Every shape spans several stitches at ${s.width} stitches wide.
Colour: ${colour} Opaque interiors, including white areas.${s.inspiration === "funny" ? "\nLettering: spell the phrase exactly as written in the scene, in bold blocky capital letters." : s.inspiration === "text-sampler" ? "\nLettering: spell the words exactly as written in the scene, in large flowing script with thick strokes." : (s.inspiration === "motif-sampler" || s.inspiration === "book-lovers") && words ? "\nLettering: spell the quoted words exactly as written in the scene, in bold clear capitals." : free && words ? "\nLettering: spell the quoted words exactly as written in the scene, in thick, bold, evenly spaced letters in the lettering style the scene describes." : ""}
Format: ${shaped ? shaped.format : count > 1 ? `the row of ${count} fills the canvas width with a 6% margin` : free || scene ? "one compact unified composition centred and filling the canvas within an 8% transparent outer margin" : "design centred with a 10% empty margin"}, smooth vector-like curves and clean antialiased edges, nothing else in the image.
${CLEAN_ARTWORK}`;
}


// Same-style patterns copy the format of one piece of the inspiration (shape, proportions, framing, palette) and
// change only the subject. They skip the concept step; the inspiration image goes to the image model as a reference for
// layout and palette only, and the artwork is drawn as a clean flat illustration with few large shapes, sized to stay
// within a stitch budget.
export const STITCH_BUDGET = 3000, MAX_MATCH_COLORS = 12;
export type PieceFormat = {
  // What one piece of the inspiration is, e.g. "a tall narrow bookmark panel filled edge to edge with an autumn scene".
  piece: string;
  // Its palette and mood, simplified for a clean pattern.
  style: string;
  // Width divided by height of one piece.
  aspect: number;
  // Width of the pattern in stitches, and its number of thread colours.
  stitchWidth: number;
  colors: number;
  // True when the piece is a filled panel or shape; false for a free-standing motif.
  filled: boolean;
  // True only when the inspiration's pieces include words.
  lettering: boolean;
};
export function validatePieceFormat(value: unknown): PieceFormat {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== "object" || typeof v.piece !== "string" || typeof v.style !== "string" || !v.piece.trim() || !v.style.trim() || v.piece.length > 800 || v.style.length > 1000 || typeof v.filled !== "boolean" || typeof v.lettering !== "boolean") throw new Error("Invalid inspiration format. Analyse the image again.");
  for (const key of ["aspect", "stitchWidth", "colors"] as const) if (typeof v[key] !== "number" || !Number.isFinite(v[key])) throw new Error("Invalid inspiration format. Analyse the image again.");
  return clampFormat(v as PieceFormat);
}
// Keeps a piece within the stitch budget: a filled panel stitches its whole area, a free-standing motif about 60% of it.
export function clampFormat(f: PieceFormat): PieceFormat {
  const aspect = Math.max(0.2, Math.min(5, f.aspect));
  const budgetWidth = Math.floor(Math.sqrt((STITCH_BUDGET / (f.filled ? 1 : 0.6)) * aspect));
  return { ...f, aspect, stitchWidth: Math.round(Math.max(16, Math.min(budgetWidth, 150, f.stitchWidth))), colors: Math.round(Math.max(2, Math.min(MAX_MATCH_COLORS, f.colors))) };
}
// The image model's canvas closest to the piece's proportions.
export function pieceCanvas(aspect: number): "1024x1536" | "1536x1024" | "1024x1024" {
  return aspect < 0.8 ? "1024x1536" : aspect > 1.25 ? "1536x1024" : "1024x1024";
}
// Hoop and frame wording leaks into the piece description when the inspiration photo shows minis in hoops; those are
// display, not design, so sentences about them are dropped before the image model sees the format.
const DISPLAY_WORDS = /\b(embroidery hoops?|hoops?|picture frames?|wooden frames?|frames?|framed|ring|circular border|round border|oval fabric|round fabric)\b/i;
export function designOnly(text: string) {
  const kept = text.split(/(?<=[.;])\s+/).filter(sentence => !DISPLAY_WORDS.test(sentence));
  return kept.length ? kept.join(" ") : text.replace(new RegExp(DISPLAY_WORDS.source, "gi"), "").replace(/\s{2,}/g, " ").trim();
}
export function matchingArtworkPrompt(format: PieceFormat, subject: string) {
  const ratio = format.aspect >= 1 ? `${format.aspect.toFixed(2)}:1` : `1:${(1 / format.aspect).toFixed(2)}`;
  const height = Math.round(format.stitchWidth / format.aspect);
  return `Clean flat vector illustration: ONE new design that matches the attached reference piece in format, layout and palette, with a new subject. The reference is a photo of finished embroidery shown in hoops or frames; use only the stitched designs inside them for the shape, composition and colours, and draw the new design as smooth digital artwork with solid colour areas.
Format: ${designOnly(format.piece)} Width to height about ${ratio}; the piece fills the canvas height${format.aspect < 0.8 ? ", centred, with empty space at the sides" : ""}.
Subject: ${subject}
Colours and mood: ${cleanStyle(format.style)}
Simplicity: this becomes a small cross-stitch chart of only ${format.stitchWidth} × ${height} stitches with ${format.colors} thread colours. Use three to five large, simple elements with bold readable silhouettes, broad flat colour areas with at most one shade step, and calm open background areas. Every detail is big enough to read as several stitches.
${format.lettering ? "Lettering: keep any words short, large and bold." : "The design has no words or lettering."}
Show only the new piece itself. ${format.filled ? "Everything outside the piece's outer edge" : "The motif stands alone on a fully transparent background, with open space all around it: the reference's hoops, rings and frames are display props, so the new design has none. Everything around the motif"} is transparent.
${CLEAN_ARTWORK} Redraw the reference's look as fresh digital artwork with smooth flat surfaces and even, shadowless lighting.`;
}
