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
