# Monochrome Mosaic books (KDP paperback) — architecture

Status: v1 built 2026-12-22 as its own tool at `/mono` (not inside the cross-stitch KDP studio). Code: `lib/mono-mosaic.ts`
(picture → grid), `lib/kdp-mono.ts` (interior + cover PDFs), `components/mono-studio.tsx` (UI), `tests/mono-mosaic.test.ts`.
Differences from the plan below: puzzles are stored as `MonoGrid` (not `Pattern`), so there is no hand-editing yet; the
studio has its own saved book (IndexedDB key "mono") instead of a `kind` field on the KDP project.

## 1. What the product is

Reference: `free_christmas_vector.pdf` ("101 Color by Number Monochrome Christmas Mysteries", Canva, 8.5 × 11).

A picture is turned into a grid of numbers. The reader draws one pen mark per square. The marks hold different amounts of ink, so the
finished grid shows the hidden picture in grey tones. Black pen only.

| Code | Mark | Name | Ink (approx.) |
|---|---|---|---|
| blank | — | nothing (paper white) | 0% |
| 0 | • | Dot | ~5% |
| 1 | / | Slash | ~15% |
| 2 | \ | Backslash | ~15% (same ink as 1, other direction: texture) |
| 3 | ✕ | Cross | ~30% |
| 4 | ✳ | Asterisk | ~50% |
| 5 | ■ | Filled square | 100% |

Measured from the sample puzzle page: **46 × 60 cells, 12 pt (0.167") pitch**, light grey grid, small grey numbers, about 0.55" margins.

### Book layout (copied from the sample)

1. Title page
2. Copyright (ISBN, imprint)
3. Welcome
4. Free bonus / QR or link (optional)
5. How to use + legend (6 marks)
6. Pen recommendations (0.5–0.8 mm fineliner, gel pen, ballpoint; no alcohol markers)
7. Review request (optional link)
8. Warm-up: practise each mark in a row of cells
9. Pen test lab (4 pens, bleed check)
10. Mini practice grids (5 tiny puzzles)
11. **Per puzzle, 2 pages:** grid page (recto) + "Mystery #NN" legend with ink density % per mark (verso, the back of the grid, so bleed-through lands on a page you don't colour)
12. Solutions: thumbnails of the finished pictures, 25 per page, with a checkbox and number
13. Thank you / next book

50 puzzles → 100 + 10 front + 2 solutions + 1 end = **113 pages** (over 80, so the spine can have text).

## 2. KDP paperback specs we must follow

Most of these are already in [lib/kdp.ts](../lib/kdp.ts). Reuse them; don't copy them.

| Item | Value | Where |
|---|---|---|
| Trim | 8.5 × 11 (default); 8.27 × 11.69 also allowed | `TRIMS` |
| Interior | black & white, white paper (cream changes the tones) | `PAPERS["bw-white"]` |
| Bleed | **none** on the interior: the grid stays inside the margins | — |
| Inside margin (gutter) | 0.375" for 24–150 pages, then wider | `insideMargin()` |
| Outside / top / bottom margin | ≥ 0.25"; use 0.5" | new constant |
| Page count | 24 min; max from `maxPages()` (B&W on white, 8.5×11 = 590) | `maxPages()` |
| Even page count | pad a blank page | `printedPages()` |
| Text | ≥ 7 pt, fonts embedded (jsPDF does this) | `MIN_TEXT_PT` |
| Lines | ≥ 0.75 pt; grey ≥ ~10% black so it prints | grid lines |
| Images | vector where possible; any raster ≥ 300 dpi | solutions thumbnails |
| Cover | one PDF: back + spine + front, 0.125" bleed, barcode box | `createCoverPdf()`, `coverSize()` |
| Spine text | only from ~80 pages | `spineHasText()` |
| PDF | no annotations, no links | already |

Grid fit check on 8.5 × 11 with a 0.375" gutter and 0.5" elsewhere: width 7.625" ÷ 46 = 0.166" per cell; height ~9.5" ÷ 60 = 0.158".
So 46 × 60 fits only with ~0.16" cells; offer **44 × 58** (0.17") as the default and 46 × 60 as "large". Numbers at 7 pt fit a 0.16" cell.

## 3. Pipeline

```
 source image ──► prep ──► resample ──► quantise ──► clean ──► score ──► edit ──► book PDF + cover PDF
 (AI or upload)   bg/levels  W×H cells   6 levels    specks    ink %    editor    lib/kdp-mono.ts
```

1. **Source.** Either an upload, or AI generation with the existing image models (`lib/gemini-image.ts`, `lib/image-model.ts`).
   Prompt template: *"grayscale illustration of {subject}, single centred subject, plain white background, strong light and shadow,
   large simple shapes, no text, no thin lines, 3:4 portrait"*. Thin lines and fine texture vanish at 46 cells; big tonal masses survive.
2. **Prep.** Background → blank with `removeEdgeBackground()` (lib/pattern.ts). Grey = luminance. Auto-levels (2nd/98th percentile)
   so every picture uses the full range.
3. **Resample** to the grid (fit, keep aspect, centre) by area averaging.
4. **Quantise.** Luminance → 6 levels with thresholds; near-white (or transparent) → blank. Two threshold modes:
   fixed (even steps; same look across the book) or quantile (each picture spreads across all marks). 1 and 2 hold the same ink,
   so give them one tone band and split it by local gradient direction (/ where the tone falls to the lower-right, \ otherwise),
   or just alternate by tone sub-band. Start with the sub-band; it's simpler.
5. **Clean.** `despeckle()` (lib/pattern.ts) plus a 3×3 majority filter: lone cells are tedious to colour and add noise.
6. **Score.** Ink % per mark (printed on the legend page, like the sample), blank %, lone-cell count. Warn when blank > 70% (too
   empty) or filled > 50% (pen fatigue, paper bleed).
7. **Edit.** Store the result as an ordinary `Pattern` (lib/types.ts) whose palette is 6 pseudo-threads
   (`{ code: "0".."5", name: "Dot"…, hex: grey }`) and blank = `-1`. The existing editor, paint/erase, undo, symbols view and
   project save then work unchanged.
8. **Book.** New `createMonoInteriorPdf()` builds the page list in section 1 with jsPDF, like `createInteriorPdf()`. The cover reuses
   `createCoverPdf()` / [lib/book-cover.ts](../lib/book-cover.ts); the front art is a rendered finished mosaic.

One drawing function, `drawMark(ctx, level, x, y, size)`, is shared by the PDF pages (legend, warm-up, solutions) and the canvas
preview, so the solution thumbnails show exactly what the reader will draw.

## 4. Code changes

| File | Change |
|---|---|
| `lib/mono-mosaic.ts` (new, ~150 lines) | `MARKS` table, `imageToMono(pixels, { cols, rows, thresholds })` → `Pattern`, `inkDensity(p)`, `drawMark()`. Small assert self-check for the quantiser. |
| `lib/kdp-mono.ts` (new) | `createMonoInteriorPdf(puzzles, info)`: front matter, grid pages, legend pages, solutions, end page. Reuses `TRIMS`, `insideMargin`, `maxPages`, `printedPages`, `MIN_TEXT_PT`. |
| [lib/kdp-project.ts](../lib/kdp-project.ts) | `kind?: "cross-stitch" \| "mono"` on `KdpProject` (missing = cross-stitch, so old saves still load); zod field. |
| [components/kdp-studio.tsx](../components/kdp-studio.tsx) | Book type switch; for mono: grid size (44×58 / 46×60), threshold mode, and the mono PDF builder. Design list, cover, A+ stay shared. |
| [lib/navigation.ts](../lib/navigation.ts) | Optional second entry "Mono mosaic book" → `/kdp?kind=mono`. |
| MCP tools (later) | `create_mono_puzzle`, `create_mono_book`, mirroring the filet tools. |

No new dependencies.

## 5. Build order

1. `lib/mono-mosaic.ts` + self-check → verify: 5 test images give recognisable 46×60 previews.
2. Grid page + legend page PDF for one puzzle → verify: print at 100% on letter paper, colour a corner by hand.
3. Full interior with front matter and solutions → verify: KDP previewer accepts it (no margin warnings).
4. Studio UI + project `kind` → verify: an old cross-stitch project still opens.
5. Cover from the existing cover code → verify: KDP cover previewer.

## 6. Open questions

- Fixed 6 marks only, or let the seller pick a mark set (e.g. 4 levels for an "easy" book)?
- Puzzle backed by its legend page (as the sample), or legend under the grid and a blank back?
- Front-matter text: fixed English copy, or editable / AI-written per book?
- Large-print variant (e.g. 30 × 40 cells, bigger numbers) for seniors — a common KDP niche?

## 7. Colour mystery book (second book type in `/mono`, built 2026-12-23)

Code: `lib/color-mosaic.ts` (picture → 24-colour grid in squares, dots, diamonds or hexagons; about 1,200 cells by default), `lib/kdp-color.ts` (interior, cover, checks), `lib/color-cover.ts` (six front-cover designs),
`tests/color-mosaic.test.ts`. Saved under its own IndexedDB key (`color-mystery`).

- Interior has **bleed** (8.625 × 11.25" pages): black pages reach the edge. Colour ink prints real colours on key pages and solutions at about twice the cost; B&W only names them.
- Pages: title (the cover again, grey in B&W ink), owner/copyright, how it works, colour test, mystery map, then per puzzle key (left) + grid (right),
  solutions (20 a page), thank you. 100 puzzles = 211 pages, printed as 212. KDP's minimum: 24 pages (8 puzzles), 72 for standard colour (33 puzzles).
- A cell takes the colour most of it shows, not the average; lone edge cells and colours a picture doesn't need are dropped.
- The bonus QR sits on the last page: KDP says not to front-load bonus content.
- KDP: don't tick "low-content"; declare AI-generated pictures; 2 new paperbacks a week; review may take 3–4 weeks.
- Known limit: the cover PDF is RGB, KDP recommends CMYK, so printed colours can shift. Order a proof.
