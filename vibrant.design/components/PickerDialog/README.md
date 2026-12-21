# PickerDialog

A floating Frame (`.if-frame--float`, max 384px) for "put this somewhere": the panel holds a 14/600 title, a `faint` context line naming the item, then a pick list (`.if-pick`); the tray below the panel holds one ghost action to create a new destination.

- Rows are 40px min, 8px radius, `hover` on hover and for the current choice; name left, optional stacked 24px thumbnails (`.if-thumbs`, −4px overlap) and a count right.
- Choosing a row commits immediately; no Save button.
- Use for: add to space, move to folder, choose a feed, assign a platform.