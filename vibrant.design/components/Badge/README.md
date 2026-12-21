# Badge

Small pills that label state. Three kinds:

## Status pill `.if-status`
For the state of a row: invoices, posts, keys, digests.
- 22px tall, 8px side padding, `radius-chip` (6px), 13/500, no border, no shadow, no dot. Not a full pill.
- Fill is the status colour at 12% on the panel; text is the full colour.
  - `.if-status--success`: Paid, Active, Published.
  - default (grey on `tray`): Refunded, Draft, Paused. Neutral and finished states.
  - `.if-status--danger`: Failed, Expired, Ends Nov 1.
  - `.if-status--info` (`primary`): Scheduled, Processing. Use sparingly; blue is the action colour.
- One word, sentence case. Put it in its own column, left-aligned, so the pills line up down the list.
- In a tray header a status is a plain word with a 6px dot ("● Active"), not a pill, so the header stays quiet.

## Count badge `.if-badge`
Solid `primary`, 11/600 tabular. Only next to the one primary item it counts.

## Soft badge `.if-badge--soft`
White panel pill with the ring ("Popular"). For labels that aren't state.