---
name: SoraStitch
system: Inset Frame (adapted from vibrant.design/, re-coloured and re-typed for SoraStitch)
tokens: app/globals.css (:root, .dark, @theme inline)
components: components/ui
---

# SoraStitch design system

A calm studio for pattern sellers, built from one idea: a soft **tray** with a white **panel** inset 4px inside it.
Headers live on the tray, content lives on the panel, and one green button does the important thing.

It is the [Inset Frame](vibrant.design/README.md) system with SoraStitch's identity: SoraStitch green as the
primary (instead of ink), thread-coral as the brand highlight (instead of volt), Manrope as the typeface, and the
project's readability rule (16px body text) instead of 14px.

## Tokens (app/globals.css)
Use them through Tailwind (`bg-tray`, `text-subtle`, `rounded-frame`, `shadow-panel`). Never write hex colours in
components.

| Token | Light | Dark | Role |
|---|---|---|---|
| `page` | #ffffff | #0e1411 | page ground |
| `tray` | #f1f3ef | #151d19 | outer frame, segmented track, chip fill |
| `panel` | #ffffff | #1c2520 | every content surface |
| `hover` | #f6f8f4 | #232d28 | row and ghost-button hover |
| `ink` / `ink-strong` | #1f3128 / #13221a | #e4ece6 / #f4f8f5 | text / titles |
| `subtle` | #5d6b61 | #93a399 | descriptions, meta, captions |
| `faint` | #98a49b | #66746b | context lines only, never content |
| `divider` | #e3e8e2 | #28332d | row dividers, hairlines |
| `primary` | #17795e | #3fbf94 | the one action per view, focus rings, current chip |
| `tint` | #e5f2eb | #1b2e25 | icon wells, accent badges |
| `brand` | #f05a3c | #ff7357 | thread-coral: the single marketing call to action only |
| `success` `warning` `danger` `info` | | | status text and their 12% tinted pills |

Shape: `rounded-frame` 16 · `rounded-panel` 12 (= frame − 4px padding, so curves stay concentric) ·
`rounded-control` 10 (buttons, inputs, rows) · `rounded-chip` 6 (small badges, header chips) · `rounded-full` (chips, avatars).

Elevation is a ring, not a shadow: `shadow-panel` (1px drop + 1px ring) on panels and selected segments;
`shadow-primary` on primary buttons; `shadow-frame` only on floating frames (dialogs, menus, auth card).

Older token names (`--background`, `--card`, `--muted`, `--border`…) are aliases kept for the tool screens' CSS.

## Components (components/ui)
| Component | Use |
|---|---|
| `Frame` | Every block. `title`/`description`/`actions` on the tray, children on the panel, `footer` (captions, counts, ghost actions) on the tray below. `padding="flush"` for lists, `float` for dialogs. One panel per tray. |
| `PanelHeading` | Value or title first inside a panel, description under it. |
| `Button` | One shape. `default` = the one primary action; `outline` = its quieter partner (left of a pair); `ghost` on trays; `chip` in tray headers; `danger`/`destructive`; `brand` for the marketing CTA only. |
| `Badge` | `default` soft badge; `primary` the one emphasised badge; `accent`, `success`, `warning`, `danger`, `info`, `muted` status pills. |
| `Tabs` | Segmented control: tray track, selected item becomes a small panel. 2–4 options. |
| `ChipRow` + `ChipLink` | Category chips: one scrolling row, fades at the right; current chip is primary. The app header uses it for the tools. |
| `List` + `ListRow` | Rows inside a flush panel: title, one subtle sub-line, trailing meta or the row's own action. |
| `EmptyState` | Dashed box inside the panel: title, one line, one outline button. |
| `Alert` | Inline feedback tinted by status. |
| `Field`, `Input`, `Textarea` | Label, control, hint or error, wired for screen readers. |
| `Container`, `Section`, `PageHeader` | Page width and gutters, vertical rhythm, page title row. |

## Rules
1. Every block is a Frame; nothing floats on the page without a tray.
2. Exactly one `primary` button per view. The current category chip is the exception (it marks state).
3. Tray header: title left, at most a status badge or one small action right. Main actions sit inside the panel, right-aligned. Captions and counts go in the footer.
4. Stack frames with 12–16px gaps. Panel padding 16–20px; lists go flush.
5. Typography: Manrope, 16px body (`text-base`), `font-medium` for titles and labels, `font-semibold` only for page titles. No uppercase, no italics, no `text-xs`/`text-sm`.
6. Style through component variants, not page-level class strings. If a variant is missing, add it to the component.
7. Check both themes: the tray is darker than the panel in dark mode and the ring stays visible.

## Status
- New pages (marketing, auth, dashboard, settings, My patterns) are built entirely from these components.
- The nine tool screens keep their legacy layout classes, mapped onto the system by the "Design system layer" block at
  the end of app/globals.css: the tool ground is the tray, every section is a panel with the ring, the canvas is a
  frame, segmented controls and radii use the tokens. New tool UI should use the components directly.
- `vibrant.design/` is the original Inset Frame reference; keep it unchanged and adapt from it here.
