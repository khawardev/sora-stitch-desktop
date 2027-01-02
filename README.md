# SoraStitch Desktop

The SoraStitch studio as a Mac and Windows app (Electron). Everything stays on your computer: no accounts, no
database. Patterns, templates, generated files and settings live in the app's data folder (File → Open Data Folder).
AI tools use your own OpenAI / Gemini keys (Settings → AI keys).

## Develop

```sh
npm install
npm run dev       # the Next.js app on http://127.0.0.1:3002 (data in .local-data/)
npm run desktop   # in a second terminal: the Electron window around it
```

## Build and release

- `npm run dist:mac` / `npm run dist:win`: installers in `release/` (build Mac on a Mac, Windows on Windows).
- Push to `main`: `.github/workflows/release.yml` builds both on GitHub and publishes a release. Installed apps
  check for it on launch and every 4 hours and offer "Install and Restart" (SoraStitch → Check for Updates…).
- The GitHub repo must be public: the app downloads releases without a login (`REPO` in `electron/main.js`).
- Unsigned for now. First open on Mac: right-click the app → Open. Windows: SmartScreen → More info → Run anyway.

How it fits together: `electron/main.js` starts the Next.js standalone server (`Resources/server`, prepared by
`scripts/stage-server.mjs`) in a background process on 127.0.0.1:47321 and shows it in the window.

---

# Little Stitch Studio

A simple personal Next.js app: upload artwork, make a small cross-stitch chart, edit it, and download a printable PDF. Images are processed in your browser. No accounts, database, paid services or API keys are needed.

## Run it

Node.js 20.9 or newer is required. Dependencies are already installed in this workspace.

```sh
npm install
npm run dev
```

Open http://localhost:3000. Keep the terminal running; Ctrl+C stops the server. Always use this same address: drafts, patterns and generated images are saved per address, so they will not appear under http://127.0.0.1:3000.

For the production version:

```sh
npm run build
npm start
```

The build uses Next.js's supported webpack compiler because Turbopack's CSS worker cannot bind a port in this restricted environment. Development still uses Next.js's default compiler. Both servers bind to your computer's loopback interface.

## Your first pattern

1. Try the included Christmas goose, or upload a PNG, JPG or WebP (up to 15 MB).
2. Start with **36 stitches wide with automatic colour matching**. Height follows the image. Transparent pixels become empty fabric; pale artwork becomes stitches.
3. Keep **Trim empty space** enabled. Use **Remove plain background** only for an opaque, plain background. It removes matching areas connected to the image edges, not arbitrary scenery.
4. Size, colour and background settings update the pattern live. This replaces your grid edits, preserves finishing details, and clears the test-stitched status. Undo recovers the previous chart.
5. Inspect the face, outline and isolated dots. Move is selected by default; drag to pan safely. Select Paint, Erase or Pick colour explicitly to edit. A full cross occupies one square. Blank squares mean leave the fabric empty.
6. Keep **14-count Aida and two strands** as a starting point. The stitch count measures actual crosses; the grid dimensions include blank squares. Finished size uses the occupied design's bounding rectangle, not the total number of crosses.
7. Download the complete PDF and save a project backup. Physically test-stitch before presenting a design as tested or selling it.

The example's initial chart has 576 full crosses on a 36 × 42 grid, two colours, and a stitched size of about 2.57 × 3 inches on 14-count Aida. Automatic conversion is a starting chart: inspect small details rather than expecting every curve to survive at a tiny size.

## What downloads contain

Use **Download colour PDF** and **Download black & white PDF** to save two independent, complete files. Each contains:

1. A cover with the pattern name, “Cross Stitch Pattern” subtitle, a layered-thread simulation on white, stitched width/height and total stitch count, the exact specification line “Full cross stitch only • 2 strands • stitch over 1 thread.”, stitch dimensions and total stitches on separate lines, and a compact three-column fabric guide (11/14/16/18/22/28/32 ct): Fabric Count, Finished Size, Recommended Fabric, in inches with the same two decimals as the editor, trailing zeros dropped (e.g. 10.5" x 14", 25" x 16.64"). Recommended fabric includes a 3" margin on all four sides.
2. A centred Floss palette heading, colour count, and “Full cross stitch only • 2 strands • stitch over 1 thread.” The key leaves the symbol column heading blank and lists symbols, DMC brand/code, descriptions and stitch counts. Larger keys use two balanced columns and continue cleanly onto additional pages. Tables alternate shaded/white rows. Below the key (or on its own page when it does not fit): an "Estimated DMC skeins to buy" list styled like the key (swatch, thread, description, skeins) in floss-palette order. Its second line states the estimate for the project's fabric count and strands, e.g. "Estimate for 14 ct with 2 strands: one skein covers about 1,437 full cross stitches" (8 m six-strand skein, 15% extra; 2,875 crosses per strand on 14 ct). Chart pages keep the full layout, blank rows included, so the customer sees where the design sits.
3. Enlarged chart pages with a centred heading, global coordinates and ten-square grid lines. Multi-page charts meet edge to edge: every stitch appears on exactly one page, with no repeated rows or centre arrows.
4. A final complete Pattern map with labels and links to the actual chart pages in that file.

There is no tutorial, disclaimer, project-notes page, chart subtitle, map explanation or combined colour/BW file. Black-and-white exports use grayscale cover, key and map plus unfilled symbol charts. The preview is a software simulation, not a photograph of a sewn sample.

Expand **PDF & fabric settings** to choose A4/Letter, chart reading size, margin per side, over-one/over-two fabric and key order. Keep over one for Aida; 28-count evenweave over two matches 14-count Aida over one. PDF settings are saved with your project. Wait for Saved in this browser before refreshing.

**Preview PNG** exports the editor's simple stitch view. **Project backup** saves the editable grid, project notes and settings as `.stitch.json`; it does not contain original artwork. Re-upload artwork to regenerate it. Project notes and test-stitch status remain project metadata and are not printed in the simplified PDFs.

If an embedded browser does not save downloads, open the app URL in Chrome, Safari or another regular browser. Existing example PDFs in `examples/` predate the simplified layout; use the app to generate current files.

Your current chart auto-saves in this browser. Clearing browser storage, changing browser or changing the server origin can lose that local copy. Download backups for patterns you want to keep. History holds the last 40 editing steps in memory; refreshing clears undo history.

## Editing shortcuts

- Ctrl/Cmd+Z: undo; Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y: redo.
- Focus the chart: arrow keys move the cell cursor; Space or Enter applies the current tool.
- Zoom buttons enlarge individual squares. On small screens, scroll the chart to reach other cells or zoom out.
- Change selected thread replaces that colour throughout the chart. Screen colours are approximate; confirm with actual floss.

## Supported scope

Full crosses only, up to 100 columns × 140 rows and up to 36 colours from conversion. No fractional stitches, backstitch, machine embroidery files or stitching-time guarantees. Plain-background removal works best when all opaque corners have a similar colour. Complex photographic backgrounds need preparation outside this app. PDF text uses a basic Latin font; non-Latin text is currently omitted on export.

DMC RGB values are a community approximation, not a certified colour reference or a current comprehensive catalogue. See THIRD_PARTY_NOTICES.md for provenance and licence. The goose is the user's supplied example; commercial artwork rights remain a separate responsibility.

## Development

```sh
npm run test
npm run typecheck
npm run lint
npm run build
```

Stack: Next.js App Router, React, TypeScript, Tailwind CSS, shadcn-style Button/Input primitives, Radix Slot, Lucide icons, jsPDF. Conversion and editing run client-side. PDF generation is loaded only when requested. No image-upload API exists.

Core files: `lib/pattern.ts` (sampling, quantisation, DMC matching, validation), `lib/render.ts` (preview), `lib/pdf.ts` (vector printable charts), and `components/studio.tsx` (workflow).

## SoraStitch MCP server (automation)

`mcp/server.ts` exposes the whole flow to any MCP agent (Claude, Muse, Codex…): ideas, concepts, artwork, inspiration analysis, image → pattern (size by stitches, inches + fabric count, `targetStitches` such as 120000, or `maxStitches`, plus every converter option), pattern stats, edits and thread swaps, stitch-level fine-tuning (`view_pattern` zoomed grid + text map, `paint_pattern` brush/erase/line/rect/flood fill/recolour-in-area/copy-move-flip/mirror by 1-based column and row, `resize_pattern`, `compare_to_source`), `edit_pdf` (white-out areas, strip links/metadata), PDFs, mockups, AI listing photos, video, Etsy SEO, listing copy, bundle planning and bundle images, `export_listing` (everything + zip) and `auto_create_listing` (idea to finished listing in one call). It runs the app's own code in Node, so `npm run dev` is not needed.

To show a finished pattern in chat, call `preview_pattern` with `{ "pattern": "<latest .stitch.json path or URL>" }` after creating or editing it. The tool returns the full stitched PNG as native MCP image content, plus a `preview` file path (or public download URL when hosted), title and image dimensions. Agents should display the returned image and offer the preview file for download. Unlike `view_pattern`, this shows the finished stitches without chart rulers or grid lines.

Cross-stitch refinement is available through MCP:

| Task | Tool |
| --- | --- |
| See the actual original/reference and magnify source regions; sample source RGB, alpha, hex and nearby DMC | `view_artwork` (coordinates in the upright source normalized to at most 1600px) |
| Pick the exact DMC thread from an editable stitch | `pick_pattern_colors` (1-based stitch coordinates; blank fabric returns `null`) |
| Locate isolated stitches and rare colours, with exact coordinates | `diagnose_pattern` (paginated) |
| Inspect shapes, symbols and DMC colours by chart area | `view_pattern`, `pattern_info`, `find_threads` |
| Compare the stitched result with original artwork | `compare_to_source` |
| Rerun the editor's text-aware Auto refine | `refine_pattern` with original `image` and previous `settingsUsed` |
| Change outline coverage, protected areas, cleanup, outline boost, background removal, crop/fit, colour count, shade merging, sampling, colour distance, dithering/strength, photo chroma, locked/excluded threads or inventory | `refine_pattern` with `autoRefine: false` and modified `settings` (also available in `create_pattern`) |
| Paint/erase with a brush; draw lines/rectangles; flood fill | `paint_pattern` with `paint`, `line`, `rect` or `fill`; `thread: null` erases |
| Remove a colour or recolour only a selection | `paint_pattern` with `recolor`, optional `area`, and `to: null` to remove |
| Copy, move or flip a selection; mirror halves | `paint_pattern` with `copy` (optional `move`/`flip`) or `mirror`. To flip in place, copy to the area's own top-left square. |
| Replace/merge DMC threads, remove isolated stitches or a pale outline halo, change fabric/strands/PDF settings | `edit_pattern` |
| Resize existing stitches without the source image | `resize_pattern` |
| Add blank editing space or trim empty editing margins | `adjust_pattern_canvas`; trimming preserves the requested chart canvas |
| Display the finished stitch image in chat | `preview_pattern`; `framing: "chart"` includes requested blank fabric, `"design"` is a transparent cropped cutout |

Refinement, canvas adjustment, editing, painting and resizing save new versions by default and return `previousFile`. Use that earlier file to undo; `saveAs` can explicitly overwrite. `refine_pattern` regenerates the stitches from the source image, replacing manual painting. Pass `settingsUsed` from the preceding conversion/refinement to retain conversion choices; project backups contain the stitches, not the original converter settings. `safeAreas` protects local outline coverage during reconversion; it does not freeze manually edited stitches. Set `safeAreas: []` to clear protection.

Auto refine uses the same `refinedSettings` and `convertWithinBudget` functions as the editor, with a default 10,000-stitch budget. MCP automatic refinement defaults to `preserveSize: true`, retaining the requested/current chart size while tuning colours and cleanup. Set `preserveSize: false` to allow the editor's text-aware resizing and budget shrinking. A fixed `settings.height` preserves the requested size even when it exceeds the budget; the result reports `budgetMet`. In manual mode (or automatic mode with `preserveSize: false`), omit the height or pass `null` to follow the source proportions. Inspect faces, lettering and intentional single-stitch highlights before cleanup, then compare against the source and show the final preview. Diagnostic counts do not guarantee visual quality or replace test stitching.

The server's initialization instructions and `stitch_capabilities.visualRefinementWorkflow` teach a visual inspection loop: view the reference, inspect the whole composition, magnify details, pick actual colours, edit actual stitches, and inspect fresh images after each correction. Supplied designs must be converted directly: never generate replacement art, retype captions, change fonts, or invent text/dates/details without the user's permission. If the requested stitch size cannot retain the lettering, report the limitation before changing it. This requires a vision-capable MCP client that can receive image content. The MCP server supplies the images and editing tools; it cannot guarantee another agent's visual judgment or adherence to instructions.

Transparency is reported by `view_artwork` (`source.transparency`) and creation/refinement (`sourceTransparency`). Pass the original alpha PNG directly to conversion; do not flatten it onto white or convert a screenshot/mockup/fabric preview back into a pattern. `stitches` counts only occupied cells; `blankCells` counts unstitched fabric, and `gridCells` is their sum. Intentional white thread inside the subject remains real stitches. `preview_pattern` reports these counts, its `framing`, and whether its background is transparent or white fabric for display. Rendering a white-fabric chart does not add stitches to the saved pattern. Use the transparent `framing: "design"` PNG for the final user preview, matching the browser's export exactly. White-fabric charts are separately labelled composition views.

For **10 × 14 inches on 14-count Aida, over one**, use `create_pattern` with `widthInches: 10`, `heightInches: 14`, `fabricCount: 14`, `fit: "fit"`, and `pdfSettings: { stitchingOver: 1 }`. Verify a **140 × 196** requested chart, preserve that size through refinement, and use `preview_pattern` with `framing: "chart"` to see the full layout on white fabric. Occupied stitches can span a smaller area; cutting margins are extra. The returned physical dimensions describe the chart; on-screen image scale depends on the client/display.

When asked to wait for feedback, the instructed flow ends with the accurate transparent preview and a summary of actual changes. It must wait for the user's review before PDFs, mockups, photos, videos or listing exports; omit `create_pattern.deliver` and avoid `auto_create_listing` with export enabled during this phase. A generated mockup or replacement artwork is not evidence that editable stitches were corrected.

- stdio: `npm run mcp` — e.g. `claude mcp add sorastitch -- npm --prefix /path/to/stitch-pattern run -s mcp`
- HTTP (this machine only): `npm run mcp -- --http` serves `http://127.0.0.1:3333/mcp`, acting as a local user (`STITCH_MCP_USER`, default `local`) with no credits.
- Hosted: `https://sorastitch.app/api/mcp` (route `app/api/mcp`). Each user creates a personal agent token in Settings → Agent tokens; clients send `Authorization: Bearer <token>` or use `/api/mcp?token=<token>`. The agent acts as that user (their templates and AI credits). Needs Cloudflare R2 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL`); output files come back as public R2 URLs, auto-deleted after 1 day. No ffmpeg there, so video is skipped; calls are capped at 300 s.
- Built on MCP TypeScript SDK v2 (`@modelcontextprotocol/server`, spec 2026-07-28); stdio and HTTP also serve 2025-era clients.
- No image APIs in the MCP: images come from the calling agent or from the user. Four uses: single-design artwork, bundle artworks (`plan_bundle_set` (2-30 designs) returns `artworkDesigns` for one `generate_artwork` call), the single-design AI listing photo (`create_ai_photo` / `export_listing`; the only AI mockup, the rest are server-made) and bundle photos (`create_bundle_images`). Every image tool takes `delivery`, chosen by the user's preference (what they asked for, else their known preference, else the agent asks once; default `"prompts"`): `"agent"` returns `imageTask`s (exact prompt, size, reference images) the agent generates with its own image tool, then passes artwork to `create_pattern` and saves photos with `save_generated_image` (2000×2000 JPEG); `"prompts"` returns ONE copy-paste text file with every prompt and its rules (designs: transparent, square 1:1, cross-stitch friendly, numbered, zipped; photos: plus a zip of the reference images), and `import_designs` takes the user's zip or images back. `create_bundle_images` plans up to 6 photos (lib/bundle-templates.ts): cover with 2-4 oak frames above and below a sage band reading "N in 1" and the bundle name, all designs in a gallery wall, then groups in square frames (4×4, 3×3, 2×2, 3×2). Hosted: agents upload local images or zips (≤4.4 MB) by PUTting raw bytes to the MCP URL with their agent token; the reply is `{ url }`. Before planning designs, agents are told to study 11 best-selling Etsy cross-stitch shops (`inspirationShops` in `stitch_capabilities`) for inspiration only, never copying. The image routes return prompts only for the MCP's in-process calls (secret header from `mcp/node-env.ts`); the web app still uses OpenAI/Gemini.
- Files go to `.local-data/mcp/` (or `STITCH_MCP_OUTPUT`); patterns are `.stitch.json` files the editor opens. Text AI tools (ideas, concepts, inspiration, SEO, copy, template detection) need `OPENAI_API_KEY` in `.env.local`; video needs `ffmpeg`.
- AI tools take 20 s to 3 minutes; raise the client's tool timeout (Claude Code: `MCP_TOOL_TIMEOUT=600000`). Progress notifications are sent when the client asks for them.

## Optional MCP setup

The available session did not expose Next.js or shadcn MCP tools. Implementation used the official documentation and browser testing instead. `.mcp.json` includes servers for clients that read that format. For Codex, copy the entries in `mcp-config.example.toml` into your existing `~/.codex/config.toml`, then restart/reconnect Codex. Do not overwrite existing configuration.

Next.js 16 exposes the development MCP endpoint at `/_next/mcp` while `npm run dev` is running. Next DevTools can discover it; shadcn MCP assists with component/registry documentation. These developer tools are optional and do not affect use of the app.

Official references: [Next.js setup](https://nextjs.org/docs/app/getting-started/installation), [Next.js MCP](https://nextjs.org/docs/app/guides/mcp), [shadcn Next.js](https://ui.shadcn.com/docs/installation/next), [shadcn MCP](https://ui.shadcn.com/docs/mcp).

Live conversion supports up to 36 colors. The 489-entry searchable DMC reference includes colors 01–35. Canvas, PNG and PDF previews share layered thread geometry on white; charts retain clear symbols.

PDF cover/map previews are bounded to 2400 pixels on the longest edge and embedded as opaque JPEGs for lower decoding memory. Printable chart grids, symbols and text remain vector content. Chart pages use the selected physical square size to fill available page space.

## Ideas and transparent artwork

Open `/ideas` (or **Ideas & artwork** in the editor). Choose a seasonal occasion, optional niche, 1–12 ideas, a 32–64 stitch target width and 2–8 colors. Generate ideas, develop one into a concept, edit its prompt if needed, then generate one transparent PNG. **Use in pattern editor** converts the image into a DMC chart; Undo restores the previous editor project. Review small details and test-stitch before selling.

The seasonal menu uses labels from the supplied Cross-Niching Guide, grouped by month without calendar dates. Optional niches combine pets, hobbies, careers and family with a seasonal theme. Designs request one subject, at most two accents, flat colors and opaque interiors, with no lettering or intricate scenes. These are creative constraints, not a guarantee of final stitch quality.

Creative freedom now varies spatial architecture independently of subject and illustration style. Most layout starting points use open groups, irregular silhouettes, or separated landscape layers with transparent channels; enclosed options explore square, circular, rectangular, arched and other boundaries. These are starting points, and explicit user layouts take priority. Scenes no longer inherit a rounded enclosure. Concepts return a dedicated layout sentence that travels to the image prompt, including element positions and intentional transparent gaps. Editing the image prompt clears the earlier layout override so the edited description controls the result. Existing saved concepts remain supported. Reference-matching generation continues to follow the reference piece's format.

Copy `.env.example` to `.env.local` and set `OPENAI_API_KEY`. Models default to `gpt-4.1-mini` for ideas/concepts and `gpt-image-2.5-sunburst` for PNGs. The key is server-only; each Generate action uses OpenAI API credits. Restart Next after changing configuration. For Vercel, set the key in Project Settings → Environment Variables and redeploy. Requests require the same origin as the app. The app does not include user accounts.

Drafts persist in browser storage. Newly generated PNGs and their metadata persist in IndexedDB in the current browser, on both localhost and Vercel. The image route returns a binary PNG directly, with no server filesystem writes; responses are bounded below Vercel’s 4.5 MB payload limit. The gallery survives reloads in the same browser and origin, but does not sync across devices. Download PNGs for a portable backup. If browser storage fails, the PNG remains downloadable on the current page and editor transfer is disabled until it is saved. Existing images in `.local-data/artwork/` remain readable when running locally. Generation verifies transparency and never automatically retries paid image requests. Existing PDF exports remain unchanged.

Automatic matching preserves source accents and selects up to 32 nearest DMC colours. A manual colour limit remains available. Grid resolution and the physical DMC palette limit fidelity; source colours cannot always be reproduced exactly. Re-upload older artwork to regenerate it with the improved conversion.

Ideas & artwork includes a five-level Design detail slider: Minimal, Simple, Balanced, Detailed and Rich. The chosen level feeds all three generation stages. Changing it clears the current ideas/concept, but preserves saved artwork. Higher levels allow more accessories and flat colour-block shading within the selected grid and palette limits. Older saved drafts retain the original Minimal level.

## Stitch video
Without an uploaded cover photo, listing image 01 is an **automatic cover** (`lib/auto-cover.ts`, 2000×2667): the infographics' frame (white border and grey panel; Fable & Row: its white page), a header with the number of designs, name, size and colours, and the designs straight on the page, each centred in an equal place and about as big as the others; bookmarks stand side by side, banners stack, and one long thin design gets a close-up beside it. Stitches are always solid, in the close-up form. **1:1 images** follow the cover and your photos, before the infographics: in the same frame, a bundle gets every design on its own card and then all designs together, a single pattern gets the design alone. The pattern page, the Pattern bundle page and the MCP (`create_pattern_cover`, `export_listing`, `package_pattern_bundle`) all use it; an uploaded photo replaces the cover.

Below the PDF downloads, click **Download stitch video** (1080×1080, 9 s): the finished design, then the same design stitched colour by colour with each DMC thread and a live stitch count, then the total. It follows the shop's infographic look and, like the cross stitch infographics, always uses solid stitches in their close-up form. Listing zips and the Pattern bundle package include it; a bundle's video (9.5 s) shows all designs and stitches up to three of them. Rendering runs locally without an API call. MP4 is preferred; browsers without MP4 recording download WebM instead. The earlier square PDF scroll video is kept in `lib/pattern-video.ts` as a backup. The **Tapestry** and **Filet** pages (and `export_tapestry_listing` / `export_filet_listing`) make the same 9 s video with crocheted stitches, worked row by row from the bottom (`lib/crochet-video.ts`), in the shop's look; an uploaded hero photo opens it.

Idea and concept history persists in this browser across reloads and detail/theme changes. New requests include recent designs as exclusions; duplicate titles and closely worded descriptions/compositions are rejected, with up to three generation attempts. The complete locally saved history is checked again before displaying results. Browser storage clearing or using a different browser resets this history; semantic similarity checks cannot guarantee that all imaginable paraphrases are recognized.

Source artwork generation now requires smooth high-resolution illustrations with antialiased curves, explicitly forbidding pixel art and stitch/fabric textures. Custom ideas override seasonal/niche metadata throughout concept and artwork generation. Generated artwork has manual deletion; the desktop gallery scrolls in a right-hand column and becomes a horizontal row on smaller screens. All sliders use ElasticSlider.

Image conversion runs in a Web Worker, with live setting changes debounced 120ms. Uploaded originals are retained in browser storage so settings remain usable after reload. Large canvases use bounded backing resolution and cached stitch tiles; hovering no longer redraws the entire grid. The complete pattern automatically fits at low zoom; wheel zoom reveals stitch detail. Source image decoding resizes the whole image proportionally, and finite grid size/DMC colours still determine attainable detail.

Choose up to eight seasons at once in Ideas & artwork. The generator spreads its batch across those selections rather than forcing every season into one design. Each idea now has **Generate transparent PNG**, which automatically creates its concept in the background; **Review concept** remains available for manual editing. Custom ideas can also generate a PNG directly.

**Generate all images** processes the currently listed ideas sequentially, showing concept/image progress. Every successful image is saved and its idea removed. The batch stops on an error, retaining remaining ideas for retry; **Stop after current image** finishes the active image and stops the queue. Keep the page open. This is a browser-driven batch, not a scheduled server job, and each generated image uses API credits.

## Reference-inspired creative directions
The Ideas page offers seven original design directions distilled from the supplied Etsy screenshots: heirloom keepsakes, botanical studies, Nordic folk motifs, cozy objects/rituals, nature/coastal studies, geometric ornaments and miniature places. Explore different mini collections spreads a batch across families. Guidance from the last two references emphasizes coordinated standalone mini motifs, balanced negative space, restrained palette hierarchy and readable ornament. Each idea's family follows it into the concept and transparent PNG settings. References guide composition and polish; no shop design, product mockup, copyrighted mascot or stitch texture is copied into artwork.

Freshness now includes a separate model-based meaning comparison as well as lexical checks. Rewording an old core motif/story is rejected and recent duplicate results retried; older locally saved history is checked in 20-item chunks before accepting new ideas or concepts. Checks consume text-model API credits and can add generation time. Clearing browser data still removes history, and AI-based similarity detection cannot provide an absolute uniqueness guarantee.

## PDF editor

Open **PDF editor** in the navigation or `/pdf-editor`. Upload an unlocked PDF (up to 15 MB and 300 pages), draw boxes over repeated text, and leave **Every page, same relative position** selected to apply the boxes throughout the document. Boxes use the visible, rotated page's proportions, so review mixed-size pages. A keyboard coordinate form is also available. **Apply edits & preview** creates a separate PDF; compare Original / Edited, browse the result, then download it. Changing options discards the previous result so it cannot be downloaded with stale settings.

MuPDF (WebAssembly) runs in a browser Web Worker, so PDFs up to 200 MB are never uploaded. PDF.js renders previews. MuPDF performs actual text redaction and a full, compressed rewrite with garbage collection, preserving surrounding vector artwork. **Also remove image pixels** clears selected pixels in scans; vector lettering converted to outlines is preserved. Retained annotations/form values can contain text: remove comments/annotations or enable form flattening as appropriate. Flattening keeps filled appearances but does not password-lock a PDF. Source PDFs with pending redaction annotations must have those applied or removed before adding new redactions. Edits invalidate digital signatures.

Hyperlink removal deletes `/Link` annotations and recursively strips URI, JavaScript, remote navigation, launch and submission actions, including nested additional and chained actions. Annotation filtering can retain annotations, remove comments/markup, or remove all non-form annotations. Metadata cleanup removes document Info properties, XMP metadata, PieceInfo editing data and the original trailer identifier; a fresh identifier may be generated when saving. This is not a general document-security scanner: attachments, visible personal information, retained comments and other content can remain. Some PDF viewers automatically detect visible URL text even after link objects are removed.

The browser rescans the exported document before offering a download and checks selected link, metadata and form cleanup. For deployment, keep `mupdf` as a server external and include its `dist` assets as configured in `next.config.ts`. Hosting request/response and execution limits still apply: for example, Vercel Functions' payload cap is lower than the local 15 MB editor limit. Use a Node host with sufficient limits for larger PDFs. The app has no user accounts; add authentication before exposing a private tool publicly.

MuPDF.js is licensed **AGPL-3.0-or-later**, with commercial licensing available from Artifex. See `node_modules/mupdf/LICENSE` and its README before distributing or hosting this feature. Tests in `tests/pdf-editor.test.mts` cover actual redaction, untouched-area rendering, nested actions, metadata, annotation filters, forms, scanned pixels and rotated/cropped coordinates.
