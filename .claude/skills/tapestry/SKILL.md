---
name: tapestry
description: Turn attached images into tapestry crochet patterns and per-pattern zips for a shop (e.g. /tapestry SoraStitch).
argument-hint: <shop name, e.g. SoraStitch or Fable and Row>
disable-model-invocation: true
---

SHOP: $ARGUMENTS
(If SHOP is empty, ask which shop before doing anything.)

Create tapestry crochet patterns from ONLY the images I attach, using the sorastitch-local MCP tools. Do not browse folders, look for other images, or compare with unrelated files. Never open files. Do each image separately.

STEP 1 – Read the image
- Title = design name only (e.g. "Roaring Tiger").
- Type: MULTI-COLOUR or BLACK-AND-WHITE (2 colours).
- Format: wall-hanging (3:4) by default; tall-banner (1:3) only if the image is clearly tall and narrow.

STEP 2 – Create (create_tapestry_pattern, default app settings, shop = SHOP)
- MULTI-COLOUR: fewest colours that keep the design looking the same.
  • Small important colour lost (eyes, cheeks, feet, small details) → +1 colour.
  • Design looks flat or dull because shades merged → +1 colour.
  • A colour looks wrong or muddy → recolour it with `yarns` (no extra colour).
  • Two near-identical colours → merge them.
- BLACK-AND-WHITE: colours = 2, margins = true (10% margin), THEN always add a border with edit_tapestry_pattern op "frame" in the dark colour, style "corners" (triangle corners) or "speckled", whichever suits the design.

STEP 3 – Quality check (view_tapestry_pattern, zoom into each face area)
- Eyes: both present, same size/shape, matching highlights, placed correctly.
- Mouth/nose: shape reads like the image.
- Colours: true to the image, nothing lost, muddy or flat.
- Fix with edit_tapestry_pattern (set stitches, replace/recolour). Never redraw. Use the latest edited file from here on.

STEP 4 – Clean preview
- save_tapestry_preview → <slug>-preview.png in ~/Downloads/<D Mon> tapestry patterns/.

STEP 5 – PAUSE
- List the previews (one line each: colours, format, border), then stop and wait.
- I may ask for fixes; redo the preview after each fix.

STEP 6 – When I send hero mockups (do steps 6–8 in one go, no stopping)
- Match each mockup to its pattern by name or design.
- create_tapestry_hero with shop = SHOP.
- If I did not send pattern files: export_tapestry_listing with shop = SHOP, ALL patterns in ONE call (files: [...]) so they run in parallel.

STEP 7 – Package (the zips are the deliverable)
- package_tapestry with shop = SHOP, ONE pattern per call, in order, finishing one zip before starting the next.
- Files = the export folder's loose files + its <slug>-order-download folder (never the export folder itself, never any old *-listing folder).
- <slug>-tapestry-pattern.zip in the same Downloads folder.
- Everything in the main folder; the only subfolder is <slug>-order-download/.
- Made-by-me video for SoraStitch only.

STEP 8 – Report
- One line per pattern: colours, format, border (if any), zip path.
