---
author: claude/sonnet-5.5
date: 2026-12-17
---

# TICKET: for-angular should export `DcfMenuListComponent` (`ngx-decaf-menu-list`)

`DcfMenuListComponent` renders the menu tree for `DcfMenuComponent` and `DcfIMenuComponent`, but it
is not exported from the package (`src/lib/components/index.ts` exports `menu.component` and
`imenu.component` only). A consumer that extends `DcfIMenuComponent` with its own container template
(the harness `app-shell-sidebar-left`) cannot render the route tree with separators and dropdowns.

Workaround: `components/root-shell/sidebar-left/nav/nav.component.ts` renders leaves only
(groups are flattened, no separators, no dropdowns). Once the list is exported, replace
`app-shell-sidebar-nav` with `ngx-decaf-menu-list [menu]="menuRef"` in
`sidebar-left.component.html` and delete the nav component.
