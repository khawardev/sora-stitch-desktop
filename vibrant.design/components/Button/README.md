# Button

One shape everywhere: 32px tall, 8px `radius-control` corners, 14/500 label, 6px icon gap (16px icons). Buttons are never fully rounded; only the solid social button and chips are pills.

**Button pair** (`.if-btn-row`, 8px gap) for page-level calls to action on the page ground (a hero, an empty state, a section intro): an outline button for the light, exploratory action on the left ("Surprise me"), a primary button for the main one on the right ("Explore moodboards"). Never more than two.

| Class | Use |
|---|---|
| `.if-btn--primary` | The one action of a view (`primary`, `shadow-primary`). Also the main action at the right of a summary card ("Change plan"). |
| `.if-btn--outline` | The quieter alternative beside a primary. Panel fill, `divider` border, `shadow-panel`. The left button of a pair. |
| `.if-btn--chip` | 28px, 12px label, on a tray header ("Copy address"). Prefer moving actions out of headers; use at most one. |
| `.if-btn--ghost` | 28px, no fill; on the tray below a panel ("New moodboard", "Compare plans →", "Manage billing ↗"). Hover `hover`. |
| `.if-btn--solid` | 36px dark pill, full width at the bottom of a social card ("Follow on X"). |

Placement:
- A summary card's main action sits at the **right of the panel**, vertically centred against the content (it wraps under on narrow widths).
- Secondary actions go to the tray **footer** below the panel as ghost buttons, with a short muted lead-in on the left.
- Headers carry the title and, at most, a status word. No buttons there unless nothing else works.

`.if-btn--block` makes a button full width (plan cards pin it to the bottom with `margin-top:auto`). Focus: 2px `primary` ring, 2px offset.