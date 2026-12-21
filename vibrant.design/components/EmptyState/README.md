# EmptyState

What a Frame shows before it has content: a dashed box inside the panel with a title, one line, and the one action that fills it.

## Structure
1. **Tray header:** the section label plus a count ("0 total"), and the section's header action if it has one.
2. **Panel** (default 16px padding) holding `.if-empty`:
   - 1px dashed `ring` border, `radius-control` (8px), padding 40px × 20px, centered text.
   - `.if-empty__title`: 14/500 `ink` ("No goals yet").
   - `.if-empty__desc`: one line, `subtle`, max 320px, 8px under the title ("Create goals to track conversions").
   - `.if-empty__actions`: 16px below, one **outline** button repeating the page action ("Create a goal").

## One-line variant
`.if-empty--row` (no dashed border) for small lists like blocklists: the line on the left, an outline button on the right. No title.

## Rules
- The empty state keeps its own button in the dashed box, even when the header has the same action.
- The dashed box is the only border inside a panel; nothing else gets nested in it.