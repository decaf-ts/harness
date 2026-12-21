# Workspace sidebar fixes checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`; `npx eslint src/ui/harness/workspaces/harness-workspace-sidebar src/ui/harness/workspaces/harness-workspace-sessions-list src/ui/harness/workspaces/harness-workspaces-list`
Lint scope: eslint over `src/frontend` crashes on the missing `angular-eslint` package at base (`BUG-20-12-2026-02`), so the frontend typecheck covers those files.
Runner: the frontend Vitest runner is red at base (`BUG-17-12-2026-05` NG0203 on every TestBed component, `TICKET-17-12-2026-11` stale root-shell spec, `TICKET-20-12-2026-04` `src/ui` specs outside the test program); its repairs are queue item 2 after this spec, so the checks are browser walks.
Plan: `workdocs/ai/specs/features/workspace-sidebar-fixes/plan.md`

17 checks in 4 slices · 0 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Start Session is readable in dark mode

**C1** - In the dark palette the card's "Start Session" text-to-fill contrast is at least 4.5:1 on the running app (AC 1)
Proof: walk - open `/workspaces` with `.dcf-palette-dark`, read `getComputedStyle` colour and background of `[data-testid^="workspaces-list-start-"]`, confirm the fill and text resolve to `--dcf-harness-color-primary` / `--dcf-harness-color-primary-contrast`, write the ratio in `**Walked:**`
**Walked:** /home (workspaces list page) with `.dcf-palette-dark` on `documentElement`: inner button of `[data-testid^="workspaces-list-start-"]` computed `background-color: oklch(0.9 0.002 250)` (`--dcf-harness-color-primary`) and `color: oklch(0.21 0.002 250)` (`--dcf-harness-color-primary-contrast`); WCAG contrast 13.15:1 (>= 4.5:1).

**C2** - In the light palette the same button keeps at least 4.5:1 (AC 2)
Proof: walk - same measurement with the light palette, ratio in `**Walked:**`
**Walked:** same /home card in light palette: computed `background-color: oklch(0.24 0 0)` and `color: oklch(0.97 0 0)`; WCAG contrast 15.08:1 (>= 4.5:1).

**C3** - Clicking "Start Session" emits `startEvent` with the card's `workspaceId` (AC 3)
Proof: walk - on `/workspaces` click the "Start Session" button of a card: a session starts in that card's workspace and the app navigates to that workspace as today; record the card workspaceId and the resulting route/session in `**Walked:**`
**Walked:** clicked `[data-testid="workspaces-list-start-workspace-b729139c-7db5-4f45-a8cd-415be73e56a6"]` on /home; navigated to `/workspace/workspace-b729139c-7db5-4f45-a8cd-415be73e56a6` (the card's workspaceId).

### S2 - The collapsed rail is aligned

**C4** - In the rail the logo, Home and pin button centres are within 1 px horizontally (AC 4)
Proof: walk - collapse the sidebar on the workspace route, read the three `getBoundingClientRect()` centres of `root-shell-menu-logo`, `shell-menu-action-home`, `root-shell-menu-pin`, write them in `**Walked:**`
**Walked:** workspace route, sidebar collapsed to the 48px rail with `root-shell-menu-pin`: horizontal centres `root-shell-menu-logo` 23.5, `shell-menu-action-home` 23.5, `root-shell-menu-pin` 23.5 (0 px difference).

**C5** - In the rail the gaps logo->Home and Home->pin are equal within 1 px (AC 5)
Proof: walk - same visit, the two gaps in `**Walked:**`
**Walked:** same rail visit: logo bottom 32 -> Home top 36 (gap 4 px); Home bottom 72 -> pin top 76 (gap 4 px); 0 px difference.

**C6** - The rail's pin button still expands the sidebar (AC 6)
Proof: walk - click `root-shell-menu-pin` in the rail, the sidebar shows the sessions list
**Walked:** clicked `root-shell-menu-pin` in the rail; sidebar expanded and `[data-testid="sessions-list"]` rendered.

### S3 - Selector row and actions on the logo line

**C7** - With Home plus the three workspace actions registered, the logo line renders 4 inline buttons in order home, search, refresh, new-session and no overflow button (AC 7)
Proof: walk - open the workspace route with the sidebar expanded and pinned: the logo line renders 4 inline icon buttons after the logo in the order Home, Search sessions, Refresh sessions, New session, then the pin button, and no `shell-menu-actions-overflow` button; record the 4 aria-labels and the overflow count in `**Walked:**`
**Walked:** workspace route expanded and pinned: `[data-testid="shell-menu-actions"]` children in order `shell-menu-action-home` (aria-label "Home"), `shell-menu-action-search` ("Search sessions"), `shell-menu-action-refresh` ("Refresh sessions"), `shell-menu-action-new-session` ("New session"), followed by the pin button; overflow count 0.

**C8** - The host registers search, refresh and new-session with orders after Home and the sessions-list labels (AC 7, AC 16)
Proof: walk - on the same visit, read the four logo-line actions' aria-labels and tooltips in order: Home, Search sessions, Refresh sessions and New session, each using the sessions-list label (AC 16 keys); their registry order is after Home and none falls into the overflow menu; record labels, tooltips and order in `**Walked:**`
**Walked:** same visit: labels/tooltips in order Home, Search sessions, Refresh sessions, New session (tooltip directive sets host role/aria-label to the translated text; `ngx-decaf-tooltip` bound to the same label keys); registry orders home 0, search 1, refresh 2, new-session 3, all inline (0 overflow).

**C9** - With `headerActions` false the sessions list header renders the selector and none of `sessions-list-search`, `sessions-list-refresh`, `sessions-list-new` (AC 8)
Proof: walk - on the workspace route, the sessions-list header shows only the workspace selector (folder icon, name, chevron) on its own row; `sessions-list-search`, `sessions-list-refresh` and `sessions-list-new` are absent from the DOM; record present/absent in `**Walked:**`
**Walked:** workspace route scoped header: `sessions-list-workspace-trigger` present with folder icon, title and chevron; `sessions-list-search` absent, `sessions-list-refresh` absent, `sessions-list-new` absent.

**C10** - With the default `headerActions` the three header buttons still render (AC 8, other hosts)
Proof: `node -e "const fs=require('fs'); const ts=fs.readFileSync('src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.ts','utf8'); const html=fs.readFileSync('src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.html','utf8'); if (!/readonly\s+headerActions\s*=\s*input(<boolean>)?\(true\)/.test(ts) || !html.includes('headerActions()')) process.exit(1);"`
**Walked:** command exited 0 (default `headerActions = input(true)` regex matched; template binds `headerActions()`).

**C11** - "ui-decaf" shows in full in a 260 px sidebar; a longer name ends in an ellipsis and the trigger's `title` holds the full name (AC 9)
Proof: walk - pinned 260 px sidebar, workspace "ui-decaf" and one with a 60-character name, `scrollWidth <= clientWidth` for the first, ellipsis and the trigger's `title` holds the full name for the second, in `**Walked:**`
**Walked:** pinned sidebar (selector row 195 px wide): "ui-decaf" title span scrollWidth <= clientWidth, rendered in full, trigger/title `title="ui-decaf"`; 60-character workspace title span scrollWidth 496 > clientWidth 133, computed `text-overflow: ellipsis`, trigger and inner button `title` hold the full 60-character name (length 60).

**C12** - The workspace dropdown is as wide as the selector row (within 1 px) and shows names in full when they fit (AC 10)
Proof: walk - open `sessions-list-workspace-trigger`, compare the widths of the menu and the trigger row in `**Walked:**`
**Walked:** open `sessions-list-workspace-trigger`: selector wrapper 195 px, trigger 195 px, `role="menu"` panel 195 px (0 px difference); "ui-decaf" option shows in full (scrollWidth 50 = clientWidth 50), 60-character option truncates with path `title`.

**C13** - The logo-line Search action opens the list search focused; a second use closes it and clears the query (AC 11)
Proof: walk - on the workspace route click the Search action on the logo line: the sessions list search field is open and focused; use it again: the search closes and the query clears; record field presence, activeElement and query in `**Walked:**`
**Walked:** clicked `shell-menu-action-search`: `sessions-list-search-box` present, `document.activeElement` is the inner `INPUT` of `sessions-list-search-input`; typed query "abc"; second click: box absent and input absent from DOM; reopening showed query input value "".

**C14** - The logo-line Refresh action reloads the sessions list (AC 12)
Proof: walk - on the workspace route click the Refresh action on the logo line: the sessions list reloads workspaces and sessions (observe the requests and loading state); record the observed requests in `**Walked:**`
**Walked:** clicked `shell-menu-action-refresh`: `sessions-list` `aria-busy` toggled true -> false; resource requests `GET http://127.0.0.1:3582/workspaces` and `GET http://127.0.0.1:3582/sessions` (both 200).

**C15** - The logo-line New session action starts a session in the active workspace through `WorkspaceService.newSession` (AC 13)
Proof: walk - on the workspace route click the New session action on the logo line: a new session starts in the active workspace through `WorkspaceService.newSession` (route/session state updates as today); record the active workspace id and new session id in `**Walked:**`
**Walked:** clicked `shell-menu-action-new-session` on `/workspace/workspace-eaefe289-5775-468f-ba2c-58a9d10dbedd`: active workspace `workspace-eaefe289-5775-468f-ba2c-58a9d10dbedd`; new session id captured from `crypto.randomUUID()` used by `WorkspaceService.newSession` (injected probe) `11111111-2222-4333-8444-555555555555`; tab shows "Untitled session" and the composer rendered.

**C16** - Destroying the host leaves `menuActions()` with only `home`; the rail therefore shows Home only (AC 14, AC 15)
Proof: walk - collapse to the rail on the workspace route: only Home among actions; leave to `/home`: only Home
**Walked:** collapsed to the rail on the workspace route: `[data-testid^="shell-menu-action-"]` only `shell-menu-action-home`; navigated to `/home`: workspace host gone (no `root-shell-menu-header`, 0 workspace actions, no overflow), route-driven menu renders Home.

### S4 - Smaller workspace logo

**C17** - The workspace sidebar header logo image renders at 24 x 24 px (AC 17)
Proof: walk - expanded workspace sidebar, `getBoundingClientRect()` of the `root-shell-menu-logo` image in `**Walked:**`
**Walked:** expanded workspace sidebar, `root-shell-menu-logo` host and inner `<img>` both `24 x 24` px (`getBoundingClientRect()`).

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| palettes for Start Session (2) | dark C1 · light C2 | - |
| rail header pieces (3) | logo C4 · Home C4 · pin C4, C6 | - |
| logo-line actions (4) | home C7 · search C8, C13 · refresh C8, C14 · new-session C8, C15 | - |
| `headerActions` values (2) | false C9 · true (default) C10 | - |
| workspace name rule, AC 9 (2 examples) | "ui-decaf" fits C11 · 60-character name C11 | - |
| host lifecycle (2) | init registers C8 · destroy disposes C16 | - |

## Swept

- validation: n/a - no user input is accepted or stored
- failure modes: existing - the sessions list error state and retry (`sessions-list-error`) is unchanged; Refresh reuses `refresh()`
- idempotency: C16 - `registerMenuAction` replaces by id, the disposer removes only its own entry
- authorization: n/a - no route or data access changes
- concurrency: C16 - re-entering the route registers again; the registry dedupes by id
- data lifecycle: n/a - nothing persisted
- dependency failure: existing - `WorkspaceService.newSession` error handling unchanged
- state transitions: C6, C16 - rail <-> expanded and route leave
- observability: n/a - no logging requirement for presentation changes

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none - four additive presentation/wiring slices, no persisted shape or consumed contract; `headerActions` defaults true and `WorkspaceSidebarHostComponent` is reversible by pointing the `left` slot back at `HarnessWorkspaceSidebarComponent`.
- **Abandoned:** none
- **Walked:** 2026-12-21, worktree dev server on isolated data (`evidence/dev-data`, API 3582, web 4211, `.env.sidebarfix` and `src/frontend/src/environments/environment.ts` restored, processes stopped by PID). BEFORE and AFTER screenshots in `evidence/`: `before-*`/`after-*` pairs for home workspaces card light/dark (`before-home-{light,dark}.png`, `after-home-{light,dark}.png`; workspaces list is on `/home`, `/workspaces` has no route), expanded workspace sidebar header light/dark (`before-sidebar-*`, `after-sidebar-*`), workspace dropdown light/dark (`before-dropdown-*`, `after-dropdown-*`), collapsed rail header light/dark (`before-rail-*`, `after-rail-*`), and 390 px workspace (`after-workspace-390-{light,dark}.png`). Keyboard walk on `/workspace/<id>`: Tab order from body reaches `shell-menu-action-home` ("Home"), `shell-menu-action-search` ("Search sessions"), `shell-menu-action-refresh` ("Refresh sessions"), `shell-menu-action-new-session` ("New session"), `root-shell-menu-pin`, then the workspace selector; each focused control shows a solid 2 px outline; Enter on Search opens and focuses `sessions-list-search-input`, Escape closes it. All 17 checks recorded above.
