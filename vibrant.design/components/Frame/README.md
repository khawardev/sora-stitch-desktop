# Frame

The core of the style: a grey **tray** (`tray`, `radius-frame` 14px, 4px `frame-pad`) holding a white **panel** (`panel`, `radius-panel` 10px, `shadow-panel`). The header text sits on the tray; all content sits on the panel.

## Anatomy
- `.if-frame` — the tray. Add `.if-frame--float` when it is a dialog over the page.
- `.if-frame__head` — 44px min-height, 6px × 12px padding, title left (`.if-frame__title`, 14/500), at most ONE small action right (`.if-btn--chip`). `.if-frame__head--card` stacks a name + caption (plan cards).
- `.if-frame__panel` — 16px padding (`--sm` 12px for small dialogs, `--flush` 0 for lists).
- `.if-frame__foot` — optional row *outside* the panel, on the tray, for a secondary ghost action ("New moodboard").

## Rules
- The 4px gap and the concentric radii (14 outside, 10 inside) are the whole look. Never change one without the other.
- One panel per tray. Two blocks of content = two frames stacked with 16px gap.
- Header actions are small (28px chip). The page's main action lives inside the panel, right-aligned, as `.if-btn--primary`.
- Section trays on a page have no shadow; only a floating dialog gets `shadow-frame`.
- The consumer provides the content of the panel; the frame provides nothing but the surfaces.