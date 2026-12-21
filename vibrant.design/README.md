# Inset Frame

A soft, quiet UI built from one idea: a grey **tray** with a white **panel** inset 4px inside it. Headers live on the tray, content lives on the panel, and one blue button does the important thing. Distilled from vibrant.design screens (the "Choose a plan" pricing dialog, the "Add to moodboard" dialog, the Help page, and the home page's buttons, category chips and top nav) and kept separate from Repurai so it can be used on purpose.

Tokens are in `tokens.json` (compiled to CSS variables like `var(--tray)`, `var(--radius-frame)`); component classes are in `components/bundle.css` (`.if-…`). Each component folder has rules and a live preview.

## When to use it
Ask for it by name: **"use the Inset Frame style"**. It suits:
- dialogs and pickers (add to…, move to…, choose a plan)
- pricing, plans and upgrade screens
- help, support and settings index pages
- short, calm pages with a few independent blocks

It is not the default for dense product screens; Repurai stays the base system for those. Inset Frame can be applied to a single surface (one dialog) inside a Repurai screen.

## Principles
1. **Frame inside frame.** Every block is a `tray` (`radius-frame` 14px) with `frame-pad` 4px around a `panel` (`radius-panel` 10px). The radii are concentric: inner = outer − padding.
2. **Header on the tray, content on the panel.** The tray header holds the 14/500 label on the left and the card's actions on the right (28px, 8px corners, 4px apart). **One action → ghost button. Two actions → the icon button (⋯ menu) stays ghost and the main action is a filled primary button** (Generate, Post, Update password), so the two are clearly different. A status word with its dot ("● Active") may sit before them. Informational text (counts, "1 of 5 learned", timezones, captions) goes in the tray footer: caption left, count right.
3. **Elevation is a ring.** Panels get `shadow-panel`: a 1px drop plus a 1px `ring`. No borders on panels, no heavy shadows, no gradients.
4. **One primary thing.** `primary` (ink in Graphite) marks the single action per view. Everything else is grey or white; colour is for status pills and the volt `brand` only.
5. **One button shape.** Every button is an 8px rectangle, on the page (an outline + primary pair) and inside panels alike. Only filter chips and the dark social button are pills; nav is plain text.
6. **Soft type, few sizes.** Open Runde at 14px for nearly everything; 16/600 titles with −0.02em tracking; 18/500 for the one value or card name; 30/500 only for prices.

## Layout
```
Page (page ground, 24px padding)
  Title 16/600 · description 14 subtle (2px apart)
  16px
  Frame ─ tray header (44px: label · chip)
        └ panel (16px padding)
  16px
  Frame …
```
- Content column ≤ 576px for help/settings pages; dialogs 384px (picker) or up to 896px (plans).
- Stack frames with a 16px gap; grids of frames use 12px.
- Inside a panel: value or title first, `subtle` description 2px under it, the primary action right-aligned on the same row (wraps under on narrow widths).
- Lists inside panels go flush (no panel padding), rows 12 × 16px with `divider` lines.
- A dialog is a floating frame (`shadow-frame`); its title can sit on the tray above the panel (large dialogs) or as the first line inside the panel (small dialogs).

## Colour
Theme: **Graphite**, the only theme (`app/globals.css` → `:root` and `.dark`).

| Token | Light | Dark | Role |
|---|---|---|---|
| `page` | #ffffff | #141414 | page ground |
| `tray` | #f2f2f0 | #1c1c1c | outer frame, segmented track |
| `panel` | #ffffff | #242424 | every content surface |
| `ink` / `ink-strong` | #111111 | #ededed / #fafafa | text / titles |
| `subtle` | #6f6f6b | #8f8f8f | descriptions and meta |
| `faint` | #a3a39e | #6b6b6b | context line only |
| `primary` | #111111 | #fafafa | the one action (ink, not blue) |
| `brand` | #d4dc2a | #eef26c | volt highlight: logo, slide accents, one banner |
| `success` / `warning` / `danger` / `info` | #15803d / #b45309 / #dc2626 / #2563eb | #4ade80 / #f2e36b / #f05252 / #5b9bff | status text and 12% tinted status pills only |

Dark theme keeps the same structure: the tray is the darker surface and the panel one step lighter.

## Shape
`radius-frame` 14 · `radius-panel` 10 · `radius-control` 8 (buttons, rows) · `radius-chip` 6 (badges, small header buttons) · `radius-thumb` 5 · `radius-full` (pills, avatars, discs).

## Iconography
Lucide-style outline icons, 2px stroke, round caps; 14px in chips, 16px in buttons and rows. Colour follows the text. Check marks sit in a 16px `check-disc` with a 4px stroke.

## Voice
Short and friendly, second person: "Stuck or found a bug? Write to us." Buttons say what happens ("Send an email", "Go Pro"). Context lines name the thing being acted on.

## Navigation
- **TopNav:** quiet 13/500 text links in `chip-ink` with 20px gaps, plus one small boxed sort dropdown ("Latest" / "Popular").
- **CategoryChips:** a single scrolling row of pill chips under the bar; inactive chips sit on `tray`, the current one is `primary`. The row fades at its right edge instead of wrapping.
- **Section nav** on settings-style pages: a tray holding the links, the current one a small white panel (`radius-panel`, `shadow-panel`).

## Components
Layout: Frame · Actions: Button · Navigation: TopNav, CategoryChips · Inputs: Segmented · Cards: PlanCard, SocialCard · Lists: LinkList · Data display: EmptyState, Badge · Overlays: PickerDialog.

## Checklist
1. Every block is a Frame; nothing floats on the page without a tray.
2. Tray header: label left; actions right. One action = ghost; icon menu + main action = ghost icon + filled primary. Tray footer: caption and counts only. Item-level actions stay with their item inside the panel.
3. Exactly one `primary` per view (the current category chip is the exception: it marks state, not an action).
4. Radii 14 / 10 / 8 only; padding 4 / 12 / 16.
5. Empty sections use EmptyState: a dashed box in the panel with title, one line and one outline button.
6. Check dark theme: tray darker than panel, ring visible.
