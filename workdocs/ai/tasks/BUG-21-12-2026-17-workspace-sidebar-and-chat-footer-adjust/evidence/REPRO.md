# Reproduction — workspace sidebar and chat footer deviations

Verification surface: the worktree app (frontend dev server + API on free loopback ports, isolated
`PERSISTENCE__ROOT` / `HARNESS__HOME`, mock LLM provider, one workspace registered pointing at the
worktree, no sessions), driven with Playwright at 1440 x 900, light theme, default workspace
preferences (`sidebarActions: "icons"`, `sidebarCollapse: "icons"`).

## Steps

1. Boot the worktree app on free loopback ports with isolated data directories
   (`PERSISTENCE__ROOT`, `HARNESS__HOME`), `HARNESS__LLM__PROVIDER=mock`, and the web origin in
   `HARNESS__CORS__ORIGINS`.
2. Register one workspace whose `path` is the worktree and whose `title` is `harness` via
   `POST /workspaces`.
3. Open `/workspace/<workspaceId>` in a 1440 x 900 browser; wait for the shell to settle (the
   workspace entry guard expands and pins the sidebar).
4. Read the expanded header geometry: `[data-testid="root-shell-menu-header"]`, its first
   child row, `[data-testid="root-shell-menu-logo"]`, `[data-testid="shell-menu-actions"]`,
   `[data-testid^="shell-menu-action-"]`, `[data-testid="root-shell-menu-pin"]`,
   `[data-testid="workspace-sidebar"]`. Read `[data-testid="workspace-footer"]` children and
   text.
5. Click `[data-testid="root-shell-menu-pin"]` once (pinned -> collapsed rail); read the same
   rail: logo img, Home action, pin, SVG glyph centres, footer controls.
6. Navigate to `/home` (route menu): the menu is collapsed; read `.dcf-menu-header`,
   `.dcf-menu-header-brand`, the logo img, `.dcf-menu-collapse-button`, `.dcf-menu-leaf-link`,
   `.dcf-menu-nav`, the footer controls including `[data-testid="shell-menu-footer-language"]`.
7. Click `.dcf-menu-collapse-button`; read the expanded header and brand centres and whether
   the collapse button shares the logo line (`|toggle.cy - brand.cy| < 4`).

The exact script for runs 1 and 2 is the planner's measurement script (same eval expression per
state); the two raw results are saved verbatim as `measurements-before-run1.json` and
`measurements-before-run2.json`.

## Correct state

- Chat footer shows only the folder/workspace item and, when present, the branch item; no
  "Local" item or `workspace-footer-local` test id.
- Expanded sidebar with icons actions: the logo row contains only the logo and the collapse
  toggle (toggle at the row end, no overlap); `app-shell-menu-actions` is a separate row below
  the logo row (y >= logo row bottom) and above `[data-testid="workspace-sidebar"]`.
- Collapsed rail: logo/toggle slot is a 36 x 36 box at the top, the toggle overlay is hidden at
  rest and revealed on hover and keyboard focus, the rail's first menu item sits 4 px below
  it; every control centre lies on x = 23.5 (logo, toggle, menu item, footer controls); all
  icon glyph centres equal their control centre; the language toggle is 36 x 36 like the other
  footer controls; vertical rhythm is 40 px centre-to-centre (36 px control + 4 px gap).
- Expanded route menu: the collapse toggle sits on the logo line (same centre y as the brand,
  at the end of the header row).
- Hovering or focusing the collapsed rail does not expand the sidebar; the toggle reveals the
  action icon in the logo slot instead.

## Broken state (observed at head `840909d`)

- `workspace-footer` text: `harness`, `Local`, `task/f49ca29c`; children:
  `workspace-footer-folder`, `workspace-footer-local`, `workspace-footer-branch`.
- Expanded workspace header (icons mode): `headerChildren` has the logo row and the workspace
  host; `actionsContainer` is at y 8, h 36, x 46, width 156 — inside the logo row (row y 8,
  h 36); `pin` x 189, w 36 overlaps the last action (right edge 202 > 189); workspace selector
  starts at y 56.
- Workspace rail: logo 24 px at y 8..32 (cy 20), Home action 36 px at y 36..72 (cy 54), pin
  36 px at y 76..112 (cy 94): centre steps 34 px then 40 px; the pin is a third stacked row.
- Route rail (`/home`): logo img 32 px at x 7.5..39.5 (cx 23.5, cy 24); collapse button 36 px
  at x 6..42 (cx 24) with its 16 px SVG at x 12..28 (cx **20**); leaf 36 px at x 6..42 with SVG
  at x 12..28 (cx **20**); header height 76 with logo and toggle stacked with no gap; footer
  language button 40 x 40 (its `theme.icon` classes include `!w-10 !h-10`), whereas the other
  footer controls and their glyphs centre at 23.5.
- Expanded route menu (`/home`): brand y 8..40 (h 32), collapse button y 40..76 (h 36):
  `toggleOnLogoLine = false`; the toggle is on a separate row below the logo.
- Manually dispatching/hovering the collapsed rail (before the fix) expands the sidebar after
  the library's 200 ms hover delay, and focusing a rail control expands it immediately
  (`DcfIMenuComponent.handlePanelMouseEnter`/`handlePanelFocusIn`), so the toggle cannot be
  revealed in place.

## Runs

- Run 1: `measurements-before-run1.json` (all values above; `actionsInLogoRow=true`,
  `pinOverlapsLastAction=true`, `homeRail.collapseSvgCx=20`, `homeRail.leafSvgCx=20`,
  `homeRail.language.button.w=40`, `homeExpanded.toggleOnLogoLine=false`).
- Run 2: `measurements-before-run2.json` (byte-identical object to run 1 after JSON
  formatting; `diff` clean). Between runs the page was re-opened at the workspace URL, which
  resets the menu to expanded/pinned and the measurement script repeats the same path.

The state carried between runs is only the isolated settings (default icons/icons) and one
registered workspace; both runs start from a fresh page load and produce identical geometry.

## Cross-check

- Real rendered DOM rectangles (not class names alone): header row and action container overlap
  in the expanded state; pin/action horizontal overlap; icon SVG centres vs control centres in
  the rail; footer language button box 40 x 40 vs sibling 36 x 36; header brand/toggle y
  centres in the expanded route menu.
- Rendered text of the chat footer (`harness\nLocal\ntask/f49ca29c`) matches the template
  `workspace-footer-local` span and both i18n keys.
- Computed style of the language toggle button reports width `40px` / height `40px` and the
  class list includes `!w-10 !h-10`; `ngx-decaf-logo` image is `32x32` (`iconSize` unset on the
  route-menu logo) and `24x24` in the workspace header.

## Attempts

All four symptoms reproduced in both runs; no additional attempts were needed.
