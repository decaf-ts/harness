# BUG-21-12-2026-17 workspace sidebar and chat footer adjustments — report

**Base commit:** 840909d49513887acfb148ce3e491cbbe452d9f6

(The planner started at `9b9020824e161469fdb0394b0bed188a0f2abe9a`; the unrelated task
`BUG-21-12-2026-15` landed commits `73675e1`, `b54fec2` and `840909d` on the shared branch
`task/f49ca29c` while this planner was measuring. `840909d` is the clean HEAD before this
task's first commit, so the task diff is `git diff 840909d..HEAD`.)

## Playbook
bug-fix. Route: bug (`BUG-21-12-2026-17-workspace-sidebar-and-chat-footer-adjust.md`): four
owner-reported defects/adjustments on existing UI, no migration, no public-contract change, more
than 4 files (small-fix does not apply). Artifact number 17: the generator in the worktree
resolved `BUG-21-12-2026-16`, but 16 is already taken by the open artifact in the main checkout
(and 15 by the task landed on this branch), per the dispatch instruction.

## Hypotheses

- **H1 (kept): the icons action row is rendered inside the logo row.** `root-shell.component.html`
  only moves `app-shell-menu-actions` out of `menuHeaderRow` for list mode
  (`actionsListMode`, `root-shell.component.ts:210-215`). Measured in the running app: the
  actions container and the logo share the same row (y 8, h 36), so the pin overlaps the last
  action (`pinOverlapsLastAction=true`). Evidence: `evidence/REPRO.md`,
  `evidence/measurements-before.json` (`workspaceExpanded.*`).
- **H2 (kept): the collapsed rail misalignment comes from the library overrides, not the
  preference data.** `ngx-decaf-imenu` render `ngx-decaf-icon` as an inline-flex host whose
  inner span is not centred (glyph centre x 20 vs logo/footer x 23.5); `menu.css` collapsed
  header/nav/footer keep 6 px side padding in a 47 px content box, so the 36 px controls shift
  to x 6..42 (centre 24) instead of x 5.5..41.5 (centre 23.5); `ionic.scss` stacks the route
  header column with zero gap while the workspace rail has a 24 px logo without a 36 px slot
  (centre step 34 px vs 40 px); the installed library's `langToggleTheme.icon` carries
  `!p-0 !w-10 !h-10` (layered `!important` beats `menu.css`'s unlayered `!important`), leaving
  the language toggle 40 x 40 beside 36 x 36 controls. Evidence:
  `evidence/measurements-before.json` (`homeRail.*`, `workspaceRail.*`).
- **H3 (kept): the expanded toggle is off the logo line because the library desktop header is a
  column and the list-mode row has no spacer.** `ionic.scss` sets `.dcf-menu-header
  { flex-direction: column; gap: 0.5rem }` at >= 1200 px; measured expanded route header brand
  y 8 h 32, collapse button y 40 h 36 (`toggleOnLogoLine=false`). In list mode the workspace
  row renders logo + pin without a spacer, so the pin sits at x 46 next to the logo instead of
  the row end. Evidence: `evidence/REPRO.md`, `evidence/measurements-before.json`.
- **H4 (kept as a cause; CSS-only dropped): the collapsed rail auto-expands on hover/focus, so a
  hover/focus reveal cannot work with styling alone.** Library
  `DcfIMenuComponent.handlePanelMouseEnter` (200 ms) and `handlePanelFocusIn` (immediate) set
  `collapsed=false`; hovering the collapsed rail in the running app cleared `dcf-collapsed`
  within the 200 ms delay. Upstream dsh has no hover/focus auto-expand: the collapsed toggle
  rests as the logo mark and `:hover` reveals the panel icon
  (`evidence/upstream-toggle.md`). The fix needs a shell-side workaround for the read-only
  library handler plus the CSS reveal.
- **H5 (dropped): "Local" is produced by the footer theme or the branch API.** Grep and the
  template show a static `workspace-footer-local` span + `harness.workspace.footer.local` in
  both catalogues; the branch item is a separate conditional span.
- **H6 (dropped): the workspace logo size difference (24 vs route 32 px) causes the reported
  rail misalignment.** Centres differ because of the glyph/host centring and the missing 36 px
  slot, not because of the logo size itself; DESIGN keeps the route-menu logo size unchanged.

## Decision

P1 minimal and local for the four items, judged against `evidence/PROPOSALS.md` (written by the
planner's one fix-proposals subagent) on the rubric (right boundary, blast radius, testability,
smallest diff):

- **Item 1 (independent, same in P1/P2/P3):** delete the static `workspace-footer-local` span at
  its template source, remove the unused `harness.workspace.footer.local` key from both
  catalogues and update the README/DESIGN row description. There is no data source behind
  "Local", so the template is the boundary.
- **Items 2–4 (P1, with the library-gap workaround documented in `RootShellComponent`):**
  - Item 2: move `app-shell-menu-actions` out of `menuHeaderRow` for every expanded/pinned state
    in `root-shell.component.html` (same slot list mode already uses, below the logo row and
    above the page-left header), remove the now-unneeded `actionsListMode` branch, and make the
    expanded logo row `justify-between` so the pin sits at the row end.
  - Item 3: fix the existing documented library-override boundary `src/ui/harness/styles/menu.css`
    (the home DESIGN.md already gives all `ngx-decaf-imenu` overrides): centre library
    `ngx-decaf-icon` hosts inside the menu; normalise the collapsed header/nav/footer horizontal
    inset to the 47 px content box (centred 36 px controls at x 23.5) with 4 px gaps and a 4 px
    nav top gap; give the rail logo a 36 px slot in `root-shell` theme/template and stack the
    workspace actions 4 px below it. Fix the language toggle at its component boundary
    (`ShellMenuFooterComponent`) by passing a `[theme]` icon-slot override to
    `ngx-decaf-lang-toggle-button` without the library's `!w-10 !h-10` classes, so the existing
    36 px collapsed footer rule takes effect; no new `!important` fights the layered utility.
  - Item 4: in `menu.css` under `@media (min-width: 1200px)`, override the library desktop
    header: expanded is a row (brand left, collapse button right on the logo line); collapsed is
    a centred 36 px logo slot with the collapse button absolutely overlaid, opacity 0 at rest,
    revealed on header hover and button `:focus-visible` while the brand hides. In
    `root-shell` template/theme do the same overlay on the workspace rail logo slot (a `group`
    wrapper, logo hidden on group hover/focus-within, pin button `opacity-0 group-hover:opacity-100
    focus-visible:opacity-100` inside the 36 x 36 slot) and render the Home action below it.
    Neutralise the library's `handlePanelMouseEnter` (200 ms auto-expand) and
    `handlePanelFocusIn` (immediate auto-expand) for the shell's rendered `DcfIMenuComponent`
    instance with a commented workaround in `RootShellComponent` (library read-only), so the
    collapsed rail stays collapsed on hover/focus and the toggle is revealed in place as in
    upstream dsh.
- Rejected P2 as a whole: the new shell menu adapter/wrapper and layout-model abstraction add a
  larger refactor surface and a new internal contract for a presentation bug; `menu.css` is
  already the repository's documented imenu theme/override boundary and `root-shell` already
  owns the header template and theme, so the same fixes belong there with fewer files. P2's
  theme-input idea is still taken where it is the right boundary (the language toggle override;
  component theme slots for the shell header). Rejected P3 structural: a shell-owned sidebar
  reimplementation forks the library's navigation, mobile drawer, active-route, collapse/pin and
  keyboard behavior for four visual fixes.

DECISION FLAGGED FOR REVIEW: P1 minimal and local (existing `root-shell` template/theme +
`menu.css` + footer theme input) vs P2 a new shell menu adapter/layout-model boundary —
P1 is the smallest diff at the repo's existing documented library-override boundary, while P2
would centralise the workaround and future-proof the integration at the cost of a new wrapper
component/contract across all menu states.

DECISION FLAGGED FOR REVIEW: neutralise the library's hover/focus auto-expand by replacing the
rendered imenu instance's `handlePanelMouseEnter`/`handlePanelFocusIn` handlers vs a capture
listener that stops those events before the library aside handler — the instance replacement is
local to one menu instance and does not block tooltips or other mouseenter/focusin listeners
inside the sidebar (verified in a browser prototype: rail stays collapsed after hover delay and
focus), whereas the capture listener would swallow descendant listeners; it depends on protected
library method names until the library exposes an auto-expand input.

## Throughput

Not applicable: bug-fix playbook, one implementer, one slice per playbook order (required test
commit first, then fix commit, docs in the same change); no parallel workstreams.

## Live scenario

From the worktree, boot the API and Angular dev server on free loopback ports with isolated
`PERSISTENCE__ROOT` / `HARNESS__HOME`, `HARNESS__LLM__PROVIDER=mock`, the web origin in
`HARNESS__CORS__ORIGINS`, and one workspace registered via `POST /workspaces` pointing at the
worktree. Do not touch the owner's main app. At 1440 x 900 light and dark, and 390 px width:
(1) the workspace chat footer under the composer shows only `harness` and the branch
`task/f49ca29c` (no `Local`, no `workspace-footer-local`); (2) expanded icons mode (default
settings): the logo row holds logo at left and the collapse toggle at the right edge; the four
action icons render on their own row below the logo row and above the workspace selector, with
no overlap; list mode renders the labelled rows in the same slot; (3) collapsed workspace rail:
logo/toggle slot is 36 x 36 at the top, Home action 4 px below, all centres x 23.5, 4 px gaps and
40 px centre rhythm, footer controls 36 x 36; collapsed `/home` rail: route logo (32 px) in a
36 px slot at top, no separate toggle row at rest, first leaf 4 px below, glyphs centred at
23.5, language toggle 36 x 36; footer groups remain 36 px with 4 px gaps; (4) hover the collapsed
logo slot: the rail stays collapsed and the toggle glyph is revealed (logo hidden); keyboard Tab
focus reveals the toggle with its focus ring and the rail stays collapsed; Enter/click expands;
expanded `/home` route header has logo/brand and collapse toggle on one line (right end); hidden
sidebar mode still shows the content expand button. Pass predicate: every numeric value in
`evidence/REPRO.md` `## Correct state` is measured again at head, all BEFORE/AFTER screenshots
are saved under `evidence/` (wide + 390, light + dark) and the required tests pass.

## Baseline gates (planner, at base `840909d`)

| Gate | Command | Result |
| --- | --- | --- |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (2.9 s) |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 348 errors, all TS6059, 0 non-TS6059 (2.9 s) |
| Frontend spec typecheck | `npx tsc -p src/frontend/tsconfig.spec.json --noEmit` | 341 errors, all TS6059, 0 non-TS6059 |
| Scoped lint | `npx eslint src/frontend/src/app/components/shell src/frontend/src/app/components/shell-menu-actions src/frontend/src/app/components/menu-footer src/ui/harness/workspaces/harness-workspace-chat src/ui/harness/styles/menu.css --no-warn-ignored` | exit 0, no issues (0.8 s) |
| Root-shell spec (touched area) | `npm run test:frontend -- src/app/components/shell/root-shell.component.spec.ts` | 1 file, 13 tests passed (2.9 s) |
| Menu overrides test | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/frontend/harness-ui/menu-overrides.test.ts --silent` | 1 suite, 7 tests passed (0.5 s) |
| Tokens CSS test (not touched) | `... npx jest tests/unit/frontend/harness-ui/tokens-css.test.ts --silent` | 2 pre-existing failures: missing `dist/client2/browser/styles.css` at base; not this task's gate |

Full suite: not run (touched area is frontend presentation; the frontend spec runner is green for
the scoped spec after the tooling repairs; the full suite is heavy/time-bound and not required
for the scoped baseline).

## Complexity
- Score: 5
- Justification: ~11 production files (root shell template/ts/theme, footer component/theme, menu CSS, chat footer template/README, two i18n catalogues) plus tests and docs; 0 one-way doors; shared shell surface but presentation-only, one builder fits comfortably, browser live scenario + 4-item matrix is the proof.

## Regression test
required: extend `src/frontend/src/app/components/shell/root-shell.component.spec.ts` (failing before the fix, passing at head) with: a page-left `menuHeader` host asserting the expanded header renders `app-shell-menu-actions` outside the logo row, after it and before the page-left header, with the pin inside the logo row (icons and list modes); a collapsed-state assertion that the rail renders the pin inside the logo/toggle slot wrapper with the hidden-until-hover/focus class contract; and a rail-expansion guard test with a matching 1200 px `matchMedia` stub showing `imenu.handlePanelFocusIn()` and `imenu.handlePanelMouseEnter()` (after the 200 ms timer) keep `NgxMenuService.collapsed()` true. The layout geometry (all centres x 23.5, 36 px boxes, 4 px gaps, language 36 x 36, no Local label) is proven by the `REPRO.md` live walk in the reviewer's head run because jsdom has no layout engine.

## Tokens
- planner: not available
- implementer: not available

## Implementer completion report

### Commits

- `b9ed5f6` `DECAF-895 test(shell): reproduce the sidebar header and rail layout regressions` — the
  three new regression tests in `root-shell.component.spec.ts` alone, failing at base
  (`3 failed | 13 passed`) for the intended reasons: actions inside the logo row
  (`root-shell.component.spec.ts:281`), pin not in its own logo/toggle slot wrapper with the
  hidden-until-hover/focus classes (`:308`), and the collapsed rail expanding on
  `handlePanelFocusIn()` (`:341`).
- `d306d51` `DECAF-895 fix(shell): align sidebar header, rail toggle and chat footer with dsh` —
  the four items plus the README, DESIGN.md and PARITY.md updates.
- This report and the BEFORE/AFTER evidence are committed together as
  `DECAF-895 docs(shell): record the sidebar adjustment evidence and report`.

### What changed and why

1. **Chat footer "Local" removed.** Deleted the `workspace-footer-local` span in
   `harness-workspace-chat.component.html` (and the unused `workspace/footer/branch` sibling key
   `harness.workspace.footer.local` from `en.json` and `pt.json`); updated the footer README and
   DESIGN.md. Footer now shows folder/workspace title + optional branch (20 px gap unchanged).
2. **Expanded header actions on their own row.** `root-shell.component.html` now renders
   `app-shell-menu-actions` outside the logo row for every expanded/pinned state (icons and list
   modes), between the logo row and the projected page-left header; the logo row is
   `justify-between` (logo left, expanded pin at the row end). Removed `actionsListMode` from
   `root-shell.component.ts` and added `cursor-pointer` to the expanded pin.
3. **Collapsed rail alignment.**
   - `menu.css`: centred `ngx-decaf-icon` hosts (`justify-content/align-items: center`);
     normalised collapsed `.dcf-menu-header` / `.dcf-menu-nav` / `.dcf-menu-footer` horizontal
     inset to the 47 px content box (`padding-inline: 0`; nav `4px` top/bottom, footer toolbar
     gap already `4px`), so all 36 px controls centre on x = 23.5; removed the 6 px side overshoot.
   - `root-shell` rail: 36 px logo slot (`menuRailBrand`, `menuHeaderStackRail` `gap-1`,
     `menuHeaderRowRail`), 24 px logo centred in it, Home action 4 px below (centres 26 → 66,
     40 px step), pin overlaid in the slot. The collapsed route brand slot is 36 px tall via the
     `ngx-decaf-logo` child height (36 px) rather than a fixed height on the header brand, so
     the workspace rail's 76 px stack (slot + Home) is not vertically re-centred/clipped.
   - Language toggle: `shellMenuFooterLangToggleTheme` in `menu-footer/theme.ts`, typed from
     `DcfLangToggleButtonComponent["theme"]`, passed via `[theme]` in
     `shell-menu-footer.component.html`; its `icon` slot drops the library `!p-0 !w-10 !h-10`
     classes so the existing 36 px collapsed footer rule applies (button 36 x 36, glyph 16 px
     centred at 23.5).
4. **Collapse toggle (dsh parity).** `menu.css` under `@media (min-width: 1200px)` (scoped under
   `ngx-decaf-imenu`, beating `ionic.scss`'s column header rule): expanded header is a row with
   brand `flex: 1` at the start and the library collapse button at the row end on the logo line;
   collapsed header is positioned relative, brand 36 px tall centred, collapse button absolutely
   overlaid 36 x 36 at top 8px / left 50%, opacity 0 at rest, revealed on header hover or button
   `:focus-visible` while the brand hides. `RootShellComponent` neutralises the library
   `handlePanelMouseEnter` / `handlePanelFocusIn` auto-expand on the rendered
   `DcfIMenuComponent` instance (documented library-gap workaround, effect re-applies when the
   instance changes; mouseleave/focusout and the click toggle stay). Workspace rail does the
   same overlay on the `menuRailBrand` `group` wrapper (logo hidden on group hover/focus-within,
   pin `opacity-0 group-hover:opacity-100 focus-visible:opacity-100`).

### Deviations, difficulties, flagged decisions

- No files changed outside `## Files to change`; no new flagged decisions beyond the planner's
  two `DECISION FLAGGED FOR REVIEW` entries.
- Implementation detail inside the chosen plan: the 36 px collapsed route brand height lives on
  the `ngx-decaf-logo` child (per the planner's note) and not on `.dcf-menu-header-brand`, after
  the first attempt showed the fixed brand height vertically centring the workspace rail stack
  (slot at y -12 instead of y 8).
- BEFORE captures: my first automated BEFORE route captures loaded `/home` in the base expanded
  state / hover-width state; the rest-state collapsed route rail at base was captured from a
  temporary detached worktree at base `e9f609b` (removed afterwards) and also matches the
  planner's `before-rail-home.png` / `measurements-before.json`. `environment.ts` was changed
  only to point at the isolated API port for the local dev server and restored before any
  commit; no temporary env files remain.
- Temporary servers: API on 4381, web on 4391 (plus the temporary base web on 4392, stopped and
  worktree removed); the owner's 3480/4210 servers were not touched.

### Documented symbols (common rule 1)

- `src/frontend/src/app/components/shell/root-shell.component.ts`: `RootShellComponent` class
  JSDoc (header/rail/auto-expand behaviour), `menuHeaderRail` JSDoc, new private `imenu` view
  child JSDoc and the library-gap comment on the constructor effect.
- `src/frontend/src/app/components/shell/theme.ts`: `IRootShellTheme` property docs and
  `rootShellTheme` slot docs (`menuRailBrand` added; `menuHeaderStack`, `menuHeaderStackRail`,
  `menuHeaderRow`, `menuHeaderRowRail`, `menuActions`, `menuActionsRail`, `menuPinButton`,
  `menuPinButtonRail` updated).
- `src/frontend/src/app/components/menu-footer/theme.ts`: new `LangToggleThemeInput` type and
  `shellMenuFooterLangToggleTheme` const JSDoc; `shell-menu-footer.component.ts`:
  `langToggleTheme` property JSDoc; `shell-menu-footer.component.html`: `[theme]` binding.
- READMEs updated: `harness-workspace-chat/README.md`, `shell-menu-actions/README.md`,
  `workspace-sidebar-host/README.md`, `menu-footer/README.md`; `DESIGN.md` sidebar menu and
  workspace chat footer; `PARITY.md` rows 120 and 122.

### REPRO before/after (verbatim measurement excerpts)

BEFORE (base `e9f609b`/`840909d`, from `evidence/measurements-before.json` and the base-run
`before-wide-light-home-rail.png` / `before-wide-dark-home-rail.png` measurements):

```json
workspaceExpanded: {"actionsInLogoRow":true,"pinOverlapsLastAction":true,"chatFooterText":"harness\nLocal\ntask/f49ca29c","chatFooterChildren":["workspace-footer-folder","workspace-footer-local","workspace-footer-branch"],"logo":{"x":14,"y":14,"w":24,"h":24,"cx":26,"cy":26},"pin":{"x":189,"y":8,"w":36,"h":36,"cx":207,"cy":26},"actionsContainer":{"x":46,"y":8,"w":156,"h":36,"cx":124,"cy":26},"workspaceHost":{"x":14,"y":56,"w":211,"h":188,"cx":119.5,"cy":150}}
workspaceRail: {"collapsed":true,"panelWidth":48,"logo":{"x":11.5,"y":8,"w":24,"h":24,"cx":23.5,"cy":20},"homeAction":{"x":5.5,"y":36,"w":36,"h":36,"cx":23.5,"cy":54},"homeSvg":{"x":15.5,"y":46,"w":16,"h":16,"cx":23.5,"cy":54},"pin":{"x":5.5,"y":76,"w":36,"h":36,"cx":23.5,"cy":94},"pinSvg":{"x":15.5,"y":86,"w":16,"h":16,"cx":23.5,"cy":94},"header":{"x":5.5,"y":8,"w":36,"h":104,"cx":23.5,"cy":60}}
homeRail: {"collapsed":true,"panelWidth":48,"header":{"x":0,"y":0,"w":47,"h":76,"cx":23.5,"cy":38},"brand":{"x":6,"y":8,"w":35,"h":32,"cx":23.5,"cy":24},"logo":{"x":7.5,"y":8,"w":32,"h":32,"cx":23.5,"cy":24},"collapseButton":{"x":6,"y":40,"w":36,"h":36,"cx":24,"cy":58},"collapseSvg":{"x":12,"y":50,"w":16,"h":16,"cx":20,"cy":58},"leaf":{"x":6,"y":84,"w":36,"h":36,"cx":24,"cy":102},"leafSvg":{"x":12,"y":94,"w":16,"h":16,"cx":20,"cy":102},"language":{"host":{"x":3.5,"y":772,"w":40,"h":40,"cx":23.5,"cy":792},"button":{"x":3.5,"y":772,"w":40,"h":40,"cx":23.5,"cy":792},"svg":{"x":15.5,"y":784,"w":16,"h":16,"cx":23.5,"cy":792}}}
homeExpanded: {"collapsed":false,"fixed":false,"header":{"x":0,"y":0,"w":239,"h":76,"cx":119.5,"cy":38},"brand":{"x":12,"y":8,"w":215,"h":32,"cx":119.5,"cy":24},"collapseButton":{"x":12,"y":40,"w":36,"h":36,"cx":30,"cy":58},"collapseSvg":{"x":18,"y":50,"w":16,"h":16,"cx":26,"cy":58},"toggleOnLogoLine":false}
```

Hover/focus at base (base-run measurement): hovering the collapsed route rail expanded it
(`lightRailHover.collapsed: false`, `panelWidth: 240`); focus-in also expanded it (test failure
at base `b9ed5f6`, assertion `expected false to be true` for `menu.collapsed()`).

AFTER (head `d306d51`, from `evidence/after-measurements.json`):

```json
workspaceExpanded: {"actionsInLogoRow":false,"pinOverlapsLastAction":false,"chatFooterText":"harness\ntask/f49ca29c","chatFooterChildren":["workspace-footer-folder","workspace-footer-branch"],"logo":{"x":14,"y":14,"w":24,"h":24,"cx":26,"cy":26},"pin":{"x":189,"y":8,"w":36,"h":36,"cx":207,"cy":26},"actionsContainer":{"x":14,"y":56,"w":211,"h":36,"cx":119.5,"cy":74},"workspaceHost":{"x":14,"y":104,"w":211,"h":188,"cx":119.5,"cy":198}}
workspaceRail: {"collapsed":true,"fixed":false,"panelWidth":48,"logoImg":{"x":11.5,"y":14,"w":24,"h":24,"cx":23.5,"cy":26},"homeAction":{"x":5.5,"y":48,"w":36,"h":36,"cx":23.5,"cy":66},"homeSvg":{"x":15.5,"y":58,"w":16,"h":16,"cx":23.5,"cy":66},"pin":{"x":5.5,"y":8,"w":36,"h":36,"cx":23.5,"cy":26},"pinOpacity":"0","pinPosition":"absolute","pinSvg":{"x":15.5,"y":18,"w":16,"h":16,"cx":23.5,"cy":26},"header":{"x":5.5,"y":8,"w":36,"h":76,"cx":23.5,"cy":46}}
homeRail: {"collapsed":true,"panelWidth":48,"header":{"x":0,"y":0,"w":47,"h":44,"cx":23.5,"cy":22},"headerDir":"column","brand":{"x":0,"y":8,"w":47,"h":36,"cx":23.5,"cy":26},"brandOpacity":"1","logo":{"x":7.5,"y":10,"w":32,"h":32,"cx":23.5,"cy":26},"collapseButton":{"x":5.5,"y":8,"w":36,"h":36,"cx":23.5,"cy":26},"collapseSvg":{"x":15.5,"y":18,"w":16,"h":16,"cx":23.5,"cy":26},"collapseOpacity":"0","collapsePosition":"absolute","leaf":{"x":5.5,"y":48,"w":36,"h":36,"cx":23.5,"cy":66},"leafSvg":{"x":15.5,"y":58,"w":16,"h":16,"cx":23.5,"cy":66},"language":{"host":{"x":5.5,"y":776,"w":36,"h":36,"cx":23.5,"cy":794},"button":{"x":5.5,"y":776,"w":36,"h":36,"cx":23.5,"cy":794},"svg":{"x":15.5,"y":786,"w":16,"h":16,"cx":23.5,"cy":794}}}
homeExpanded: {"collapsed":false,"fixed":false,"headerDir":"row","header":{"x":0,"y":0,"w":239,"h":44,"cx":119.5,"cy":22},"brand":{"x":12,"y":10,"w":179,"h":32,"cx":101.5,"cy":26},"collapseButton":{"x":191,"y":8,"w":36,"h":36,"cx":209,"cy":26},"collapseSvg":{"x":201,"y":18,"w":16,"h":16,"cx":209,"cy":26},"collapseOnLogoLine":true}
```

Additional AFTER checks (same `after-measurements.json` / `extra.mjs` run at `d306d51`):

- Workspace rail hover: `collapsed: true`, `pinOpacity: "1"`, logo image hidden; header children
  are the 36 x 36 slot at y 8 and the 36 x 36 actions row at y 48; footer theme/settings/logout
  36 x 36 at x 5.5 (cx 23.5) and svg centres equal control centres; footer box x 0 w 47.
- Workspace rail keyboard focus (`Shift+Tab` from Home): pin focused (`focusVisible: true`),
  `pinOpacity: "1"`, logo image `display: none`, `collapsed: true`.
- Route rail hover/focus: `collapsed: true`, `brandOpacity: "0"`, `collapseOpacity: "1"`
  (collapse button overlay 36 x 36 at x 5.5, cy 26).
- List mode (`sidebarActions: list`): header children `DIV`, `APP-SHELL-MENU-ACTIONS`,
  `APP-WORKSPACE-SIDEBAR-HOST`; rows `shell-menu-action-row-home|search|refresh|new-session`;
  `actionsInRow: false`; actions before workspace host.
- Hidden mode (`sidebarCollapse: hidden`): after collapsing, `ngx-decaf-imenu` is absent and
  `[data-testid="root-shell-expand-sidebar"]` is present; clicking its inner button re-renders
  the menu (`dcf-fixed`, `collapsed` false) and removes the expand button.
- Dark palette verified (`themeDark: true` in both wide dark captures; dark backgrounds in
  `after-wide-dark-*.png`).

### Gates (run at final head, one at a time)

| Gate | Time | Result |
| --- | --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | 2.886 s | exit 0, no errors |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 2.945 s | 348 errors, all TS6059, 0 non-TS6059 |
| `npx eslint <changed ts/html files> src/ui/harness/styles/menu.css --no-warn-ignored` | 0.524 s | exit 0, no issues |
| `npm run test:frontend -- src/app/components/shell/root-shell.component.spec.ts` | 13.723 s (Vitest 2.81 s) | 1 file, 16 tests passed |
| `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/frontend/harness-ui/menu-overrides.test.ts --silent` | 1.092 s | 1 suite, 7 tests passed |

Not run (forbidden by GATES): full suites, builds, docs, storybook, dependency installs, push.

### Frontend report

**Reference Map**

- Target: `src/frontend/src/app/components/shell/root-shell.component.html:29-99`,
  `src/frontend/src/app/components/shell/root-shell.component.ts:95-102,286-310,537-553`,
  `src/frontend/src/app/components/shell/theme.ts:65-113`,
  `src/frontend/src/app/components/menu-footer/shell-menu-footer.component.html:34-42`,
  `src/frontend/src/app/components/menu-footer/shell-menu-footer.component.ts:55-66`,
  `src/frontend/src/app/components/menu-footer/theme.ts:7-27`,
  `src/ui/harness/styles/menu.css:66-77,279-298,423-426,464-520`,
  `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html:234-252`.
- Analog: expanded actions placement — the existing list-mode branch in
  `root-shell.component.html` (base lines 63-65; now the shared own-line slot at 88-95);
  collapsed footer controls — `src/ui/harness/styles/menu.css:417-450` (now 423-457) and
  `src/frontend/src/app/components/menu-footer/theme.ts:76-96`; collapsed toggle reveal — no
  in-repo analog; binding reference `evidence/upstream-toggle.md:6-39` (upstream
  `SidebarRoot.tsx:263-281,308-356`, `SidebarRoot.module.css:255-276,390-425`).
- Kit primitives used: library `ngx-decaf-imenu` (installed template
  `node_modules/@decaf-ts/for-angular/fesm2022/decaf-ts-for-angular.mjs:47046`), `ngx-decaf-logo`
  (`...:49834`), `ngx-decaf-icon` (`...:13911`), `ngx-decaf-lang-toggle-button` (`...:49160+`),
  `ngx-decaf-button`, local `app-shell-menu-actions`
  (`shell-menu-actions.component.html:1-84`) and `app-shell-menu-footer`
  (`shell-menu-footer.component.html:1-74`).
- Styles/tokens inherited: `src/ui/harness/styles/tokens.css:433` (`alias-space-1: 4px`),
  `:439` (`alias-space-2: 8px`), `:606` (`size-control-board: 36px`), `:626`
  (`size-icon-base: 16px`); `menu.css` override boundary and `menu-overrides.test.ts:17-107`
  rules; theme slots in `shell/theme.ts` and `menu-footer/theme.ts` with `dark:` pairs.
- Repository rules/skills read: repo AGENTS.md + `workdocs/ai/project/instructions.md`; skills
  `decaf-angular-consumer` (+ `references/library-gaps.md`, `references/verification.md`),
  `decaf-angular-styling` (+ `references/menu-theming.md`), `decaf-angular-component`,
  `decaf-angular-testing`, `frontend-design`, `angular`, `accessibility-audit`,
  `skt-code-documenter`; ai-memory lookup (`gotchas/` empty for this area, global rules read).
- Gaps: library `DcfIMenuComponent` has no auto-expand input (neutralised on the instance);
  `DcfLangToggleButtonComponent` default `icon` carries `!p-0 !w-10 !h-10` and
  `ILangToggleTheme` is not exported (typed via `DcfLangToggleButtonComponent["theme"]`);
  `ionic.scss` hardcodes the desktop header column (overridden in `menu.css`).

**Deviations from the analog and why**

- The base list-mode analog had `app-shell-menu-actions` as a direct header child with `gap-3`;
  now both modes share that slot (icons mode joins list mode instead of list having its own
  branch). The rail analogue is the base footer 36 px centred control group, extended with the
  planner's 36 px logo/toggle slot and the dsh overlay toggle; no in-repo overlay analog
  existed.
- `menu.css` collapsed header brand height is carried by the `ngx-decaf-logo` child, not the
  brand itself (see deviations above).

**Quality checklist**

- Decoration: `verified` — no new decorative elements, colors or radii; only existing
  `--dcf-harness-*` tokens and theme utilities.
- States: `verified` — expanded/pinned (icons and list), collapsed rail rest/hover/keyboard
  focus, route rail rest/hover/focus, route expanded, hidden sidebar expand, dark palette
  and 390 px width all captured and measured.
- Accessibility: `verified` — keyboard focus reveals the toggle with the existing
  `focus-visible:opacity-100` class and `menu.css` focus-visible outline, rail stays collapsed
  on focus; 36 x 36 targets; icon-only controls keep translated `aria-label` + `tooltip`;
  hidden sidebar expand button keeps its translated label; no label wrapping; dark contrast
  uses the existing token pairs. `not checked`: screen-reader announcement of the hover/focus
  glyph swap and reduced-motion emulation (no new motion was added).

**BEFORE / AFTER screenshots** (`workdocs/ai/tasks/BUG-21-12-2026-17-workspace-sidebar-and-chat-footer-adjust/evidence/`)

- Workspace expanded (icons) + chat footer: `before-wide-light-workspace-expanded.png`,
  `before-wide-dark-workspace-expanded.png`, `before-wide-light-chat-footer.png` →
  `after-wide-light-workspace-expanded.png`, `after-wide-dark-workspace-expanded.png`,
  `after-wide-light-chat-footer.png`.
- Workspace collapsed rail: `before-rail-workspace.png` (planner), `before-wide-light-workspace-rail.png`,
  `before-wide-dark-workspace-rail.png` → `after-wide-light-workspace-rail.png`,
  `after-wide-dark-workspace-rail.png`, `after-wide-light-workspace-rail-hover.png`,
  `after-wide-light-workspace-rail-focus.png`.
- Route collapsed rail: `before-rail-home.png` (planner), `before-wide-light-home-rail.png`,
  `before-wide-dark-home-rail.png`, `before-wide-{light,dark}-home-rail-hover.png` →
  `after-wide-light-home-rail.png`, `after-wide-dark-home-rail.png`,
  `after-wide-light-home-rail-hover.png`, `after-wide-light-home-rail-focus.png`.
- Route expanded header: `before-expanded-home.png` (planner),
  `before-wide-light-home-expanded.png`, `before-wide-dark-home-expanded.png` →
  `after-wide-light-home-expanded.png`, `after-wide-dark-home-expanded.png`.
- Extra states: `after-wide-light-workspace-list.png`, `after-wide-light-workspace-hidden.png`.
- Narrow 390 px: `before-narrow390-{light,dark}-{workspace,home}.png` →
  `after-narrow390-{light,dark}-{workspace,home}.png`.
- Measurements: `before-implementer-measurements.json`, `after-measurements.json`
  (plus the planner's `measurements-before*.json`).

**Kit findings worth a ticket**

- `DcfIMenuComponent` hover/focus auto-expand has no input (shell workaround on the instance).
- `DcfLangToggleButtonComponent` `icon` theme default carries `!p-0 !w-10 !h-10`; `ILangToggleTheme`
  is not exported from `@decaf-ts/for-angular` (typed through the component `theme` signal).
- `ionic.scss` desktop `.dcf-menu-header` column rule forces a `menu.css` override for the
  logo-line toggle.

**Flagged decisions**

- None beyond the planner's two `DECISION FLAGGED FOR REVIEW` entries; no files were changed
  outside the plan's list.

STATUS: DONE
