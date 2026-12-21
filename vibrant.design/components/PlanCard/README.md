# PlanCard

A Frame used as a card in a grid: the tray header carries the name (18/500), an optional soft badge (`.if-badge--soft`, "Popular") and a two-line caption; the panel carries the price (`.if-price`, 30/500 tabular), billing caption, a feature list (`.if-checks` + `.if-check` with a 16px `check-disc`) and the CTA pinned to the bottom.

- Grid: `repeat(auto-fit, minmax(240px, 1fr))`, 12px gap; cards stretch to equal height and the CTA aligns across cards.
- Exactly one card's CTA is `primary`; the rest are `outline`.
- Feature lists are cumulative and in the same order on every card, so the eye compares down the rows.
- Use the same structure for any comparable set: plans, integrations, templates.