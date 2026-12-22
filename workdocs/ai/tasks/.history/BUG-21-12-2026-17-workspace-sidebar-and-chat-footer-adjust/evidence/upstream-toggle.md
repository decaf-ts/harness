# Upstream reference confirmation — collapse toggle behaviour

Source read on 2026-12-21 from the vendored reference snapshot
(`upstream/packages/client/ui-sidebar/src/client/`; read-only, never modified):

- `SidebarRoot.tsx:263-281` — the collapse control is one `button` with the class `toggle`:
  - at rest while collapsed (`!wide && !windowsTitlebar`) it renders the brand mark inside
    `<span className={css.railMark}>` (the logo glyph);
  - it also renders `IconPanelLeftOutlineRegular` with `css.panelIcon`, at size 16 when expanded
    and 18 when collapsed.
- `SidebarRoot.tsx:308-356` — `div.logoRow` holds the brand identity (only `wide`) and the
  toggle (`!darwinDesktop && toggle`). They share one row; the brand is `flex: 1` at the start,
  the toggle sits at the row end.
- `SidebarRoot.module.css:255-266` — `.logoRow` is `display: flex; align-items: center;
  justify-content: flex-end; gap: 8px; height: 60px` in the expanded state (brand left, toggle
  right, same line).
- `SidebarRoot.module.css:268-276` — `.collapsed .logoRow` is a 36 px row, `justify-content:
  flex-start`, `margin-bottom: 12px` (rail rhythm).
- `SidebarRoot.module.css:390-425` — collapsed `.iconButton` is a 36 x 36 square:

  ```css
  .collapsed .toggle .panelIcon { display: none; }
  @media (hover: hover) {
    .collapsed .toggle:hover .panelIcon { display: inline; }
    .collapsed .toggle:hover .railMark { display: none; }
  }
  ```

  So collapsed the logo mark is what the toggle shows at rest; hovering the toggle swaps the
  mark for the panel icon (the expand affordance). The rail has no hover-expand of the sidebar
  and no focus-in auto-expand: the 56 px column stays a rail until the toggle is activated.
- `SidebarRoot.module.css:390-397` and `832-841` — rail items are 36 x 36 boxes; the collapsed
  panel list uses a consistent vertical gap (12 px between rail groups in upstream) with every
  control centred on the rail axis.

Conclusion: the requested behaviour matches upstream — expanded toggle on the logo line at the
row end; collapsed toggle occupies the logo spot, hidden behind/under the logo mark and
revealed on hover (and keyboard focus for accessibility). The harness library
`ngx-decaf-imenu` additionally auto-expands an unpinned collapsed rail on `mouseenter` (200 ms)
and on `focusin`, which upstream does not do and which prevents an in-place hover/focus reveal;
the fix must suppress that auto-expansion for the shell menu.
