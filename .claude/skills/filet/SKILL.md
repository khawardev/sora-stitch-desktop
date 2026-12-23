---
name: filet
description: Turn attached images into filet crochet patterns and per-pattern zips for a shop (e.g. /filet SoraStitch).
argument-hint: <shop name, e.g. SoraStitch or Fable and Row>
disable-model-invocation: true
---

SHOP: $ARGUMENTS
(If SHOP is empty, ask which shop before doing anything.)

Create filet crochet patterns from ONLY the images I attach, using the sorastitch-local MCP tools. Do not browse folders, look for other images, or compare with unrelated files. Never open files. Do each image separately.

STEP 1 – Read the image
- Title = design name only (e.g. "Luna Moth").
- Filet is one colour: dark areas become solid blocks, light areas open meshes. Note if the subject is LIGHT on a dark ground (needs invert).
- Format (preset): wall-hanging (default; the shop reference size 86 × 127, 3:5), table-runner (1:3, long and narrow art), curtain (3:1, wide art), square (1:1, round or square motifs).

STEP 2 – Create (create_filet_pattern, default app settings, shop = SHOP)
- preset as above (margins on by default), thread "10" (default), invert only if the subject came out as open mesh.
- Always add a border preset with `frame: { style, width: 2 }`, picking the style that suits the design: folk lace or ring chain (traditional, florals), corner triangles / art deco fans (modern, celestial), speckled lace or diamond chain (vintage), sawtooth or rope (runners, rustic), solid (busy designs), stepped-line (woodland, art deco), scallop (runners, coastal), linked (curtains, folk scenes; width 1 for a fine line). Skip only if the art has its own frame.
- Swap a border with edit_filet_pattern op "frame" (another style), remove with op "unframe".
- Too many/too few blocks → threshold (lower = fewer blocks), not hand edits.

STEP 3 – Quality check (view_filet_pattern, chart + lace, zoom into key areas)
- Subject reads clearly in the lace view (silhouette, eyes, antennae, lettering).
- No lone squares or 1-mesh holes that look like mistakes; symmetric designs stay symmetric (mirror op).
- Lacets/bars only where they help a large open area (op "pair"); never required.
- Fix with edit_filet_pattern (set/toggle/cleanup/mirror). Never redraw. Use the latest edited file from here on.

STEP 4 – Clean preview
- save_filet_preview → <slug>-preview.png in ~/Downloads/<D Mon> filet patterns/.

STEP 5 – PAUSE
- List the previews (one line each: format, meshes × rows, finished size, border style, skill level), then stop and wait.
- I may ask for fixes; redo the preview after each fix.

STEP 6 – When I send hero mockups (do steps 6–8 in one go, no stopping)
- Match each mockup to its pattern by name or design.
- create_filet_hero with shop = SHOP.
- If I did not send pattern files: export_filet_listing with shop = SHOP, ALL patterns in ONE call (files: [...]) so they run in parallel.

STEP 7 – Package (the zips are the deliverable)
- package_filet with shop = SHOP, ONE pattern per call, in order, finishing one zip before starting the next.
- Files = the export folder's loose files + its <slug>-order-download folder (never the export folder itself).
- <slug>-filet-pattern.zip in the same Downloads folder.
- Everything in the main folder; the only subfolder is <slug>-order-download/ (A4 PDF, Letter PDF, numbered chart PNG, crocheted-look PNG).

STEP 8 – Report
- One line per pattern: format, meshes × rows, finished size, border style, skill level, zip path.
