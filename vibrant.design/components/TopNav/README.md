# TopNav

The quiet right side of a page's top bar: plain text links and one sort control. Links are 13/500 in `chip-ink`, 20px apart, no underline, no fill; hover or the current page turns them `chip-ink-hover`. Search is a link-styled button in the same row.

- The **sort dropdown** (`.if-sort__btn`) is the only boxed control: 28px, `radius-menu` 6.5px, `panel` fill with `shadow-panel`, 12.8/500 label showing the current choice ("Latest"). Its menu (`.if-menu`) is a small panel; items are 28px rows, the checked one in `ink` with a 14px check on the right, the others `subtle`.
- Keep the row to six links or fewer; hide it below 1024px and move the links into a menu.
- Category filtering does not go here; that is CategoryChips, on its own row under the bar.