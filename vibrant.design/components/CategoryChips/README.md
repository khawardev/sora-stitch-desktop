# CategoryChips

A single scrolling row of pill filters for switching what a page or grid shows. 13/500 labels, 6px × 12px padding, 6px gap.

- Inactive chips: `tray` fill, `chip-ink` text; hover `chip-hover` fill and `chip-ink-hover` text.
- The current chip is `primary` with `primary-fg` text, marked with `aria-current="page"` (links) or `aria-pressed="true"` (buttons). Exactly one is current.
- The row never wraps: it scrolls sideways with the scrollbar hidden, and its right edge fades out (a mask from 6rem to 1rem before the edge) so the reader knows there is more. Keep 64px of right padding so the last chip can scroll clear of the fade.
- Put "All" or "Home" first. Order the rest by how often people use them, not alphabetically.
- Use it above a grid or feed (platforms, spaces, categories). For two to four mutually exclusive views use Segmented instead.