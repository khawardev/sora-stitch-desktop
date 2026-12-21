// The AI listing photo is made in two steps. A vision model studies the design and art-directs a scene that suits it:
// a wooden hoop or a rustic wood frame standing in a lush, themed tabletop vignette, the look of bestselling Etsy cross
// stitch shops. The image model then photographs the design in that scene, using the gridded chart for the exact
// stitches, a procedural framed or hooped mockup for scale and, for an uploaded image, the original artwork. The
// stitching always fills most of the shot.
export type AiMockupBrief = { title: string; width: number; height: number; threads: string[] };

// The listing stays square; this chooses the physical display inside the photograph.
export const LISTING_DISPLAYS = [
  { id: "auto", label: "Choose for each design" },
  { id: "square-frame", label: "Square wood frame" },
  { id: "rectangle-frame", label: "Rectangular wood frame" },
  { id: "hoop", label: "Round embroidery hoop" },
  // In-use heroes: an art-directed themed vignette instead of the plain wall frame, or a hoop ornament on a tree.
  { id: "scene", label: "Styled lifestyle scene (in use)" },
  { id: "ornament", label: "Hoop ornament on a Christmas tree" },
  // The second listing photo: a close, angled detail of the stitched piece in a hoop with floss and scissors.
  { id: "detail", label: "Close-up on flat Aida (second photo)" },
] as const;
export type ListingDisplay = (typeof LISTING_DISPLAYS)[number]["id"];
export function parseListingDisplay(value: unknown): ListingDisplay {
  if (value === undefined) return "auto";
  const display = LISTING_DISPLAYS.find(option => option.id === value);
  if (!display) throw new Error("Choose an available listing frame or hoop.");
  return display.id;
}
// Match the physical frame to the artwork, without stretching the design to fill it.
export function listingFrameAspect({ width, height }: Pick<AiMockupBrief, "width" | "height">, display: ListingDisplay = "auto") {
  if (display === "square-frame") return 1;
  const aspect = Math.max(2 / 3, Math.min(3 / 2, width / height));
  if (aspect > 0.9 && aspect < 1.1) return display === "rectangle-frame" ? 4 / 5 : 1;
  return aspect;
}
const CLOSEUP_RULES = "CLOSE PRODUCT CROP: one finished piece is the hero of a single square listing photo. The outer hoop or frame occupies 90-96% of the image along its longer dimension, with a narrow breathing margin and the complete outer rim visible. Keep all four frame corners or the hoop screw in view. A rectangle may have more room on its shorter axis; never stretch it to make both axes fill the square. The stitched motif spans roughly 75-88% of the fabric opening along its longer dimension, with only the plain fabric needed to keep every stitch visible. No wide mat, oversized blank fabric, distant room view, collage or inset. Keep the entire stitching plane and frame front sharp; soften only the surrounding props and background.";
const ORNAMENT = "ORNAMENT SCENE: the hoop hangs as a Christmas ornament from a ribbon or twine loop on a softly lit Christmas tree branch instead of standing on a table: pine needles, a few baubles and warm fairy-light bokeh around it. The hoop faces the camera straight on and still fills 90-96% of the image.";
function displayRequest(brief: AiMockupBrief, display: ListingDisplay) {
  if (display === "hoop") return "Use the hoop presentation: a round wooden embroidery hoop with a small brass screw.";
  if (display === "ornament") return `Use the hoop presentation: a round wooden embroidery hoop with a small brass screw. ${ORNAMENT}`;
  const aspect = listingFrameAspect(brief, display);
  const shape = aspect === 1 ? "square" : aspect > 1 ? "landscape rectangular" : "portrait rectangular";
  return `${display === "auto" || display === "scene" ? "If choosing a frame," : "Use the framed-tabletop presentation with"} a ${shape} wood frame, outer width-to-height ratio approximately ${aspect.toFixed(2)}:1. Fit the complete artwork inside without cropping, stretching or rearranging it.`;
}

// The two presentations top shops use for nearly every listing. The art director picks the one that suits the design's
// outline and gives the vignette its own story, so no two listings look like the same template.
export const PRESENTATIONS = {
  "hoop": "A round wooden embroidery hoop (warm honey or light oak wood, brass screw and hanger at the top) standing upright or propped on a styled tabletop. Suits round, compact and organic-outline designs: wreaths, characters, animals, florals, short quotes, cottagecore.",
  "framed-tabletop": "A square or rectangular rustic wood frame (dark walnut, warm chestnut, weathered barnwood; sometimes with ornate antique brass corner pieces or a carved edge) standing on a styled tabletop and leaning back slightly. Suits full-rectangle designs, samplers with borders, quotes, scenes, buildings, grids of motifs and tarot-card layouts.",
} as const;
export type Presentation = keyof typeof PRESENTATIONS;
const PRESENTATION_IDS = Object.keys(PRESENTATIONS) as Presentation[];
// Which procedural mockup suits a presentation as the layout reference.
export const referenceFor = (presentation: Presentation): "frame" | "hoop" => presentation === "hoop" ? "hoop" : "frame";

const SCENE_KEYS = ["rationale", "presentation", "theme", "mood", "composition", "display", "fabric", "backdrop", "surface", "props", "foreground", "lighting"] as const;
export type AiMockupScene = Record<Exclude<(typeof SCENE_KEYS)[number], "presentation">, string> & { presentation: Presentation };
const text = { type: "string" };
export const SCENE_SCHEMA = {
  type: "object", additionalProperties: false, required: [...SCENE_KEYS],
  properties: Object.fromEntries(SCENE_KEYS.map(key => [key, key === "presentation" ? { type: "string", enum: PRESENTATION_IDS } : text])),
};
export function parseScene(value: unknown, display: ListingDisplay = "auto"): AiMockupScene {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const scene = Object.fromEntries(SCENE_KEYS.map(key => [key, String(v[key] ?? "").slice(0, 600)])) as Record<string, string>;
  const presentation = display === "hoop" || display === "ornament" ? "hoop" : display !== "auto" && display !== "scene" ? "framed-tabletop" : PRESENTATION_IDS.includes(scene.presentation as Presentation) ? scene.presentation : "hoop";
  return { ...scene, presentation } as AiMockupScene;
}

export function validateAiMockupBrief(value: unknown): AiMockupBrief {
  if (!value || typeof value !== "object") throw new Error("The design details are missing.");
  const v = value as Record<string, unknown>;
  if (typeof v.title !== "string" || !v.title.trim() || v.title.length > 200) throw new Error("Give the design a title under 200 characters.");
  for (const key of ["width", "height"] as const) if (!Number.isInteger(v[key]) || Number(v[key]) < 1 || Number(v[key]) > 1000) throw new Error(`Invalid ${key}.`);
  if (!Array.isArray(v.threads) || v.threads.length > 40 || v.threads.some(t => typeof t !== "string" || t.length > 80)) throw new Error("Invalid thread list.");
  return { title: v.title.trim(), width: Number(v.width), height: Number(v.height), threads: v.threads as string[] };
}

export const SCENE_INSTRUCTIONS = `You are the art director for a bestselling Etsy cross-stitch shop. You get the chart of a finished cross-stitch design (each square is one stitch), sometimes the original artwork it was charted from, its title, size and thread colours. Plan the styled product photo for its main listing image in the shop's signature look: the finished piece in a wooden hoop or a rustic wood frame, standing on a table in a rich, cosy, themed vignette, shot close and nearly straight on in warm golden light. The stitching fills most of the photo so buyers can see every stitch, and the props around it tell the design's story.
First study the design: its subject and niche, season or occasion (only if the design itself is seasonal), its outline (a compact figure, a round motif, a full rectangle, text), how detailed it is, and its palette. Then choose the presentation that shows THIS design best:
${PRESENTATION_IDS.map(id => `- ${id}: ${PRESENTATIONS[id]}`).join("\n")}
${CLOSEUP_RULES}
ENVIRONMENT: build a believable intimate tabletop setting from tactile materials: visible wood grain, folded linen or gingham, lace, small fresh flowers, greenery and restrained antique details. Use a few carefully chosen objects that belong to the subject, with overlapping layers and natural contact shadows. Keep the environment rich at the perimeter, never a large empty room or a generic studio gradient. Keep the thread colours accurate; warm light should not turn everything orange.
Be creative within this look: invent a vignette that feels made for this exact design, the way a stylist would. Examples: a Christmas wreath with pine branches, pinecones, red berries, gold baubles, a tartan throw and fairy-light bokeh; a mermaid with seashells, starfish, sea glass and a pale driftwood surface; a cat design with yarn balls, a teacup and a lace doily; a funny office quote with a coffee mug, notebook and fresh flowers; a botanical with fresh-cut blooms, linen and gypsophila; a cottage with tiny pots of herbs, a teapot and a gingham cloth. Echo the design's own colours and motifs in the props (real flowers, leaves, textures or small related objects, without adding live animals), so the photo and the stitching feel like one story.
Fill every field with one or two concrete sentences an image model can follow:
- rationale: what you saw in the design and why the chosen presentation and styling suit it.
- presentation: the chosen presentation id.
- theme: what the design is about and who it is for (subject, occasion or season, niche such as teachers, cat lovers, readers, nurses, gardeners), judged from the artwork itself first and the title second.
- mood: the overall feel and a rich, harmonious colour palette for the whole photo built around the thread colours.
- composition: how the piece sits in the square photo (centred, nearly straight on from slightly above), filling 90-96% along its longer dimension, with a narrow border of cropped props. Never pull the camera back to fit props.
- display: for a hoop its wood tone (honey, light oak, warm beech) and a brass screw with a small hanger at the top; for a frame its moulding (dark walnut, warm chestnut, weathered barnwood, carved), a slim-to-medium moulding and subtle antique details chosen to complement the design. A square or portrait/landscape rectangle follows the requested shape; skip wide mats.
- fabric: the Aida colour that flatters the design and makes its threads pop, like bestselling shops: blush pink, sage green, lavender, powder blue, butter yellow, warm cream or oatmeal, or deep forest green or navy for bright designs. Never choose a fabric colour that matches or closely resembles any major thread colour in the design (check skin tones, whites and pale shades too): the fabric must contrast clearly with the stitching so every area, outline and letter stands out. If the design's palette is broad, use neutral ivory or oatmeal.
- backdrop: the softly blurred cosy room behind the piece (warm bokeh, fairy lights, a window, shelves, greenery) matched to the theme.
- surface: the tabletop the piece stands on (e.g. a rustic oak table, a tartan blanket, a lace doily on dark wood, a gingham cloth, a cream knit throw).
- props: 3-5 specific themed props with their colours, standing behind and beside the piece (e.g. vases of flowers, a teapot, stacked books, candles, ornaments, thread skeins, a pincushion).
- foreground: 1-3 smaller items in the front corners, partly cropped and softly out of focus (fresh flowers, sprigs of greenery, berries, cinnamon sticks, a pair of embroidery scissors, floss skeins).
- lighting: warm, soft directional window light (side or back-side, golden hour or morning) with the exact light direction and warmth.`;

// The design's shape is spelled out, since it decides which presentation suits it.
export function sceneRequest({ title, width, height, threads }: AiMockupBrief, artwork = false, display: ListingDisplay = "auto", styleReference = false) {
  const shape = width > height * 1.4 ? "wide" : height > width * 1.4 ? "tall" : "roughly square";
  return `${artwork ? "Image 1 is the chart; image 2 is the original artwork it was charted from.\n" : ""}Title: ${title}\nSize: ${width} × ${height} stitches (${shape})\nThread colours by coverage: ${threads.join(", ") || "not listed"}\nDisplay direction: ${displayRequest({ title, width, height, threads }, display)}\n${CLOSEUP_RULES}${styleReference ? "\nThe last image is a contact sheet supplied as a photography style guide only. Study the close framing, tactile surroundings, natural materials, soft directional lighting and sharp stitching in each product photo. Ignore its shop interface, prices, captions and all sample designs; do not recreate the contact sheet. Plan one photo of the supplied chart." : ""}`;
}

const COMPOSITION: Record<Presentation, string> = {
  "hoop": "The camera is close, centred and nearly straight on from slightly above: the whole round hoop with its brass screw at the top fills 90-96% of the square image along its longer dimension, standing on the tabletop, props framing it on every side and partly cropped by the image edges.",
  "framed-tabletop": "The camera is close, centred and nearly straight on from slightly above: the frame stands on the tabletop leaning back a little and fills 90-96% of the square image along its longer dimension, all four sides visible, props framing it on every side and partly cropped by the image edges.",
};
const given = (label: string, value: string) => value.trim() && !/^none\b/i.test(value.trim()) ? ` ${label}${value.trim()}` : "";

export function aiMockupPrompt({ title, width, height }: AiMockupBrief, scene: AiMockupScene, artwork = false, reference: "frame" | "hoop" | null = referenceFor(scene.presentation), display: ListingDisplay = "auto", styleReference = false) {
  const p = scene.presentation, hoop = p === "hoop", ornament = hoop && display === "ornament";
  const n = { reference: reference ? 1 : 0, chart: reference ? 2 : 1, artwork: reference ? 3 : 2 };
  const pieces = [
    reference ? `Image ${n.reference} is only a rough reference for how large the stitches are and how the stitched design sits ${reference === "hoop" ? "in a hoop" : "in a frame"}; the final crop must follow the close product crop below rather than copying empty space in this rough reference. Ignore its ${reference === "hoop" ? "hoop wood" : "frame style"}, wall and colours and follow the scene below.` : "",
    `Image ${n.chart} is the exact chart of the stitched design; every grid square is one cross stitch.`,
    artwork ? `Image ${n.artwork} is the original artwork the chart was made from: it shows what the subject is, so the stitched design must clearly be this same subject.` : "",
  ].filter(Boolean).join(" ");
  return [
    `A photorealistic, high-end Etsy main listing photo of a finished cross stitch titled "${title}", ${hoop ? "in a wooden embroidery hoop" : "in a rustic wood frame"} ${ornament ? "hanging as an ornament on a softly lit Christmas tree" : "standing in a lush, cosy, styled tabletop vignette"}. Theme: ${scene.theme} Mood: ${scene.mood}`,
    pieces,
    styleReference ? "The LAST image (listing-style.png) is a contact sheet used ONLY for photographic styling: close product scale, tactile wood and cloth, flowers at the perimeter, realistic layered props and soft natural light. Ignore the shop interface, prices, captions and the stitched subjects shown there. Generate ONE listing photograph of the exact supplied chart, never a collage or a copy of any sample design. The chart is the sole source for the stitching; the requested frame shape overrides any display in the style guide." : "",
    `DESIGN FIDELITY (most important): stitch the design from image ${n.chart} exactly, ${width} × ${height} stitches: the same subject, shapes, outlines, proportions, placement, colours and every letter of any text. Do not replace the subject with a different one, and do not add, remove, redraw, smooth, simplify or restyle anything in the design. Add no extra motifs, borders or text on the fabric. The design is centred on the fabric with a narrow, even margin of plain Aida around it, with every stitch visible. Preserve the artwork aspect ratio and the design's internal negative space.`,
    REAL_STITCH,
    `PRESENTATION: ${COMPOSITION[p]} ${scene.composition} ${hoop ? "Hoop" : "Frame"}: ${scene.display} ${hoop ? "The fabric is pulled drum-tight in the hoop, with no wrinkles." : "The fabric is stretched flat and smooth inside the frame, with no glass glare."} Nothing overlaps the stitched design. The fabric is ${scene.fabric}`,
    `${CLOSEUP_RULES} ${ornament ? ORNAMENT : hoop ? "" : displayRequest({ title, width, height, threads: [] }, display)} These crop and shape requirements take priority over any conflicting scene styling.`,
    `SETTING:${given("It stands on ", scene.surface)}${given("Behind it, softly blurred: ", scene.backdrop)} Props: ${scene.props}${given("In the foreground corners, softly out of focus: ", scene.foreground)} The props form a layered, tactile border around the piece, mostly cropped at the outer edges. Choose a small cluster of flowers or foliage, one theme-related object and folded fabric rather than a wall of competing objects. Natural contact shadows anchor everything to the surface. Never cover the stitching or move the camera back to fit a prop; their colours echo the thread colours.`,
    `PHOTOGRAPHY: ${scene.lighting} Warm neutral daylight with accurate white balance, gentle highlights on the floss, the wood and the props, soft realistic shadows and a subtle warm vignette. Use enough depth of field to keep the entire stitched piece and all frame edges tack-sharp; only the distant background melts into creamy bokeh. No haze or blur on the fabric. No excessive amber tint or blown highlights. Rich colour, high dynamic range, macro-level detail on the stitching, premium styled lifestyle product photography like a bestselling cross stitch shop. No text overlays, logos, watermarks, hands or people.`,
  ].join("\n\n");
}

// Without an art director (an MCP agent generates the photo with its own image model, so no text model plans the
// scene), the image model reads the design's theme from the chart itself and styles the vignette around it.
export function genericScene({ width, height }: Pick<AiMockupBrief, "width" | "height">, display: ListingDisplay): AiMockupScene {
  const ornament = display === "ornament", hoop = ornament || display === "hoop" || (display !== "square-frame" && display !== "rectangle-frame" && width / height > 0.8 && width / height < 1.25);
  return {
    rationale: "Planned by the image model from the chart.",
    presentation: hoop ? "hoop" : "framed-tabletop",
    theme: "Read the design's subject, season and niche from the chart itself (for example Christmas, winter, cats, florals, birds, nautical, books) and style the whole photo around it; never add a season the design does not show.",
    mood: "Warm, cosy and inviting, with a rich, harmonious palette built around the design's own thread colours.",
    composition: "Centred, nearly straight on from slightly above.",
    display: ornament ? "a warm honey wooden hoop with a brass screw, hanging from a red or natural twine ribbon loop." : hoop ? "a light oak or honey wooden hoop with a brass screw and a small hanger at the top." : "a warm walnut or chestnut wood frame with a slim moulding and no mat.",
    fabric: "14-count Aida in a colour that contrasts clearly with every major thread colour (including skin tones, whites and pale shades) so every area, outline and letter stands out: blush pink, sage green, lavender, powder blue, butter yellow, warm cream, or deep forest green or navy for bright designs; neutral ivory or oatmeal when the palette is broad. Never a colour that matches or closely resembles a major thread colour.",
    backdrop: ornament ? "a softly lit Christmas tree with warm fairy-light bokeh." : "a softly blurred cosy room that suits the design's theme: warm bokeh, a window, shelves or greenery.",
    surface: ornament ? "none" : "a rustic wooden tabletop with a folded cotton cloth in a colour that suits the theme.",
    props: ornament ? "pine branches, two or three glass baubles in the design's own colours and a few pinecones." : "a lush, abundant border of props on every side, overlapping and partly cropped by the edges, chosen for the design's theme and echoing its colours: fresh flowers and foliage, satin ribbons (often a bow tied at the hoop's screw), folded lace, and seasonal objects such as pinecones and baubles, pumpkins and autumn leaves, seashells, books and a teacup, or potted plants.",
    foreground: ornament ? "out-of-focus pine needles and a bauble in the corners." : "one or two small out-of-focus items in the front corners, such as a sprig of greenery or embroidery scissors.",
    lighting: "Soft warm window light from the left, golden but with accurate white balance.",
  };
}

// The second listing photo: the stitch texture up close, the fabric filling the whole image (no hoop, no table), so
// buyers see real, countable stitches.
export function detailPrompt({ title, width, height }: AiMockupBrief, artwork = false) {
  return [
    `A photorealistic close-up detail photo for an Etsy listing: a finished cross stitch titled "${title}" on antique white Aida fabric, an extreme close-up photographed from a low angle of about 40 degrees so the stitch texture is the star.`,
    `Image 1 is only a rough reference for the stitched design's size and shape (ignore its hoop). Image 2 is the exact chart of the design; every grid square is one cross stitch.${artwork ? " Image 3 is the original artwork the chart was made from: the stitched design must clearly be this same subject." : ""}`,
    `DESIGN FIDELITY (most important): stitch the design from image 2 exactly, ${width} × ${height} stitches: the same subject, shapes, outlines, proportions, placement, colours and every letter of any text. Do not add, remove, redraw, smooth, simplify or restyle anything, and add no extra motifs, borders or text on the fabric.`,
    REAL_STITCH,
    "COMPOSITION: the Aida fabric fills the ENTIRE image, edge to edge on all four sides: no fabric edges, frayed borders, table, surface, background, shadow or anything beneath or behind the fabric may be visible. The stitched design fills most of the image (about 85-95%), seen slightly in perspective, and may be cropped slightly at the image edges rather than show anything beyond the fabric. No hoop, no frame, no props, no people or hands, no text, logos or watermarks.",
    "FOCUS AND PHOTOGRAPHY: shallow depth of field: the centre of the design is tack-sharp, so every individual X stitch, the twist of the floss and the holes of the Aida are clearly visible, and the far edge of the fabric softly blurs. Soft, warm natural side light, accurate white balance so the Aida stays cream-white and the thread colours are true, rich colour, macro-level detail.",
  ].join("\n\n");
}

export const REAL_STITCH = "REAL, HIGH-QUALITY CROSS STITCH, shown up close. The cross stitches must be clear, clearly visible and look natural and real: a genuine hand-stitched piece photographed in person, never digital, printed, painted, rendered or artificially smooth. every stitch is a complete, plump X of two strands of cotton floss, all the same size and lined up on the Aida grid in neat rows and columns, clearly visible as individual stitches with a slight raised, tactile texture. Colours are rich and saturated, each colour area solid thread of one flat colour: no gradients, blending, painting, printing, blur, glitter or speckle. Outlines are crisp stepped lines of stitches. Single isolated stitches still read as distinct X stitches. The floss has a soft satin sheen catching the light and a visible twist, the unstitched Aida is clean and shows its woven blocks and holes, and the whole stitched area is in crisp, tack-sharp focus so a buyer can count the stitches.";

// The main listing photo for one design: a clean, straight-on product shot of the piece in a light oak frame on a plain
// wall, like the top shops' first image. No scene planning or props, so the stitching itself is the whole photo.
export function wallFramePrompt({ title, width, height }: AiMockupBrief, artwork = false, layout = true, display: ListingDisplay = "auto") {
  const n = { layout: layout ? 1 : 0, chart: layout ? 2 : 1, artwork: layout ? 3 : 2 };
  const aspect = listingFrameAspect({ width, height }, display), shape = aspect === 1 ? "square" : aspect > 1 ? "landscape" : "portrait";
  return [
    `A clean, bright, professional Etsy main listing photo of a finished cross stitch titled "${title}" in a simple light natural oak wood frame hanging on a plain wall.`,
    [layout ? `Image ${n.layout} shows the layout: the stitched design in a frame on a wall. Follow its framing and proportions; the final photo follows the style below.` : "", `Image ${n.chart} is the exact chart of the stitched design; every grid square is one cross stitch.`, artwork ? `Image ${n.artwork} is the original artwork the chart was made from: the stitched design must clearly be this same subject.` : ""].filter(Boolean).join(" "),
    `DESIGN FIDELITY (most important): stitch the design from image ${n.chart} exactly, ${width} × ${height} stitches: the same subject, shapes, outlines, proportions, placement, colours and every letter of any text. Do not add, remove, redraw, smooth, simplify or restyle anything, and add no extra motifs, borders or text. The design is centred on the fabric and fills about 80-88% of the fabric opening along its longer side, with only a small even margin of plain Aida, so the stitches are large and easy to see.`,
    REAL_STITCH,
    `FRAME AND FABRIC: a ${shape} frame, outer width-to-height ratio about ${aspect.toFixed(2)}:1, in light natural oak with visible fine wood grain and a slim flat moulding about 4% of the frame width. No mat, no glass, no glare. Bright white 14-count Aida stretched perfectly flat and smooth inside the frame, no wrinkles or shadows on the fabric.`,
    "COMPOSITION: exactly one frame, nothing else. Straight-on front view, camera centred on the frame and level with it, the frame perfectly upright and square to the camera with no perspective tilt. The frame fills about 90-94% of the square photo along its longer side, centred, with a narrow even border of plain wall around it. Keep all four frame sides fully visible. No second frame, hoop, collage or inset.",
    "SETTING: a plain, smooth, matte wall in a soft warm off-white or very pale grey-green, evenly lit. Nothing else in the photo: no props, plants, furniture, shelves, text, logos or watermarks. A soft, subtle natural shadow of the frame falls on the wall.",
    "PHOTOGRAPHY: soft, even, diffused daylight from the front-left, accurate neutral white balance so the Aida stays white and the thread colours are true, gentle sheen on the floss. The whole stitched design is tack-sharp and close enough that every individual X stitch and the Aida holes between them are clearly visible and countable; no softening, painterly look or printed-looking areas. Minimal, calm, premium product photography.",
  ].join("\n\n");
}

// A bundle of mini designs photographed together: a flat lay of small hoops in the same grid as the reference.
export function bundleGrid(count: number) {
  const columns = Math.ceil(Math.sqrt(count));
  return { columns, rows: Math.ceil(count / columns) };
}
export function aiBundlePrompt({ title }: AiMockupBrief, scene: AiMockupScene, count: number) {
  const { columns, rows } = bundleGrid(count);
  return [
    `A photorealistic, high-end Etsy main listing photo of a bundle of ${count} finished mini cross stitches titled "${title}": a top-down flat lay of ${count} small round wooden embroidery hoops, each holding one mini design. Theme: ${scene.theme} Mood: ${scene.mood}`,
    `Image 1 is the layout reference: the ${count} hoops in a neat grid of ${rows} rows × ${columns} columns. Image 2 shows the exact chart of every mini in the same grid position; every grid square is one cross stitch.`,
    `DESIGN FIDELITY (most important): each hoop holds exactly the mini from the same grid cell of image 2, with the same subject, shapes, colours and any letters. Every one of the ${count} minis appears once, in its own hoop, in that order. Do not swap, merge, redraw or invent designs.`,
    "REAL CROSS STITCH: every stitch is a complete X of two strands of cotton floss on the Aida grid, solid flat thread colours, crisp stepped outlines, visible floss sheen and Aida weave, everything in sharp focus.",
    `LAYOUT: the hoops are evenly spaced in the ${rows} × ${columns} grid, all the same size, each with its small brass screw at the top, filling about 80% of the square image, all fully visible. ${scene.display} The fabric is ${scene.fabric}`,
    `SETTING: a flat lay on ${scene.surface} Props: ${scene.props} Props sit around the outer edges and corners, never covering a hoop.`,
    `PHOTOGRAPHY: ${scene.lighting} Even, soft light from above, gentle realistic shadows, premium styled product photography like a bestselling cross stitch bundle listing. No text overlays, logos, watermarks, hands or people.`,
  ].join("\n\n");
}
