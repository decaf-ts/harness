# workspace-sidebar-fixes - report

**Base commit:** c4b4485ad50aa9f806b1314264aa60db90fd0131

## Playbook
feature. Route: spec (existing approved spec; six presentation/wiring surfaces, no persisted data, no one-way door).

## Trace
- Workspace route: `WorkspacePageModel` declares `@uislot(HarnessWorkspaceSidebarComponent)` for `left` (`src/frontend/src/app/pages/workspace/WorkspacePageModel.ts:34-38`); `PageSlotsService.publishLeftComponent` hands the component class to the shell menu header and forces the menu expanded and pinned on entry (`src/frontend/src/app/services/page-slots.service.ts:112-135`).
- Header actions: `registerMenuAction` is an id-keyed sorted signal with a disposer (`src/frontend/src/app/components/shell-menu-actions/menu-actions.registry.ts:26-59`), seeded with `HOME_MENU_ACTION` (order 0). `ShellMenuActionsComponent` renders `MAX_INLINE_ACTIONS = 3` inline and overflows the rest (`shell-menu-actions.component.ts:34,68-76`); its buttons carry `data-testid="shell-menu-action-<id>"` and translated aria-label/tooltip (`shell-menu-actions.component.html:7-55`).
- Shell menu header: the root shell renders the icon logo, `app-shell-menu-actions` and the pin button in `menuHeaderLogo` (`src/frontend/src/app/components/shell/root-shell.component.html:35-58`); the page left part is not rendered in the 48px rail because `@if (!menuService.collapsed() || menuService.fixed())` (`:59-61`); rail row classes live in `src/frontend/src/app/components/shell/theme.ts:98-108`. The header logo binds `[iconSize]="shellModel().logo.iconSize"` (`root-shell.component.html:37-43`) and `ShellLogo.iconSize` defaults undefined (`ShellModel.ts:158`), so the library default size applies.
- Sidebar: `HarnessWorkspaceSidebarComponent` renders the sessions list and calls `page.newSession()` (`src/ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.ts:35-79`, `.html:1-11`); it has no public search/refresh/newSession methods and passes no `headerActions` input today.
- Sessions list: the scoped header renders the selector, optional orchestration pill and `theme.headerActions` buttons (`src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.html:25-126`); the trigger text has no `title` (`:46`); the dropdown is absolute inside the selector wrapper (`:51-73`); theme geometry is in `theme.ts:143-157`; `refresh()`, `focusSearch()`, `handleToggleSearch()` and `handleNewSession()` exist (`harness-workspace-sessions-list.component.ts:258-285,415-417`).
- Workspaces card: Start Session uses `ngx-decaf-button color="primary" fill="solid"` (`src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-card.component.html:60-69`). The library primary solid theme is `bg-primary-500 text-white`; `--color-primary-500` maps to `--dcf-color-primary` (`src/ui/harness/styles/variables.css:104`), which is `--dcf-harness-color-primary` (`:78`). In `.dcf-palette-dark` that token is `oklch(0.9 0.002 250)` with contrast `oklch(0.21 0.002 250)` (`src/ui/harness/styles/tokens.css:1110-1113`); light is `oklch(0.24 0 0)` / `oklch(0.97 0 0)` (`:381-384`). The chat send/stop buttons already use the harness pair (`src/ui/harness/workspaces/harness-workspace-chat/theme.ts:90`); `DcfButtonComponent` accepts a `theme` input merged with its defaults and a `className` input.
- Existing i18n keys: `harness.sessionsList.search.sessions.aria` "Search sessions" (`src/frontend/src/assets/i18n/en.json:1727`), `harness.sessionsList.actions.refresh.aria` "Refresh sessions" (`:1739`), `harness.sessionsList.actions.newSession.aria` "New session in {name}" (`:1742`, parameterized) and `harness.workspace.sidebar.newSession` "New session" (`:1832`).
- Already resolved: not present at base. The four defects are visible in the code above, and the frontend test runner cannot run Angular specs at base (see baseline gates).

## Data shape
No persisted shape. The only mutable shape is the ordered `menuActions` registry: `{ id, labelKey, icon, order, route? | handler? }`, seeded with `home` (order 0); `WorkspaceSidebarHostComponent` adds the three workspace actions (search, refresh, new session) on init and calls each disposer on destroy. `HarnessWorkspaceSessionsList` gains `headerActions = input(true)`.

## Throughput
- blocking first steps: none across slices; S1 (workspaces card) is independent; S2 (rail) and S4 (logo size) both edit `root-shell.component.html`/`theme.ts` and share a file.
- independent workstreams: S1 workspaces card, S3 sidebar/host/sessions-list/menu-actions, and S2+S4 root-shell touch disjoint files and may run in parallel; one implementer in sequence is the smallest safe decomposition.
- shared mutable state: the `menuActions` module signal plus the shell menu state (`NgxMenuService.collapsed/fixed`); the host must dispose its three actions on destroy and route changes, and the walks leave the workspace route to confirm the registry returns to `home`.
- smallest safe decomposition: one implementer, four slices in checks.md order S1 -> S2 -> S3 -> S4, one commit per slice.

## Decision
One obvious shape; no fix-proposals subagent: `plan.md` already fixes the implementation - the three moved actions reuse `registerMenuAction` and its disposer, the Start Session fix uses the existing harness primary pair (`--dcf-harness-color-primary` / `--dcf-harness-color-primary-contrast`) through the library button `theme` override, and the library source stays read-only.

Spec correction (flagged): `checks.md` and the plan's runner sentence were rewritten from `run fe` proofs to browser walks because the frontend Vitest runner is red at base (evidence below) and its repairs are queue item 2 after this spec; acceptance criteria and check claims are unchanged.
DECISION FLAGGED FOR REVIEW: browser walks replace the `run fe` proofs vs waiting for the test-runner repairs - the runner fails at base on NG0203, the stale root-shell spec and the `src/ui` test-program gap, and the queue runs those repairs after this spec, so walks on the running app are the available proof.

## Live scenario
From the worktree on free ports with isolated data (`PERSISTENCE__ROOT`/`HARNESS__HOME` under scratch, `.env.<name>` removed afterwards, processes stopped by PID, `environment.ts` restored): open `/workspaces` in dark and light and read Start Session computed colours/contrast; open `/workspace` and read the collapsed rail's logo/Home/pin centres and gaps; expand/pin a 260 px sidebar and check the four inline logo-line actions in order, the selector-only header, full workspace name/title, dropdown width, Search focus toggle, Refresh and New session; collapse to the rail and leave to `/home` checking only Home remains; measure the workspace header logo at 24x24. Pass predicate: every walk in `checks.md` records the stated values in `**Walked:**`.

## Baseline gates (planner, at base)
| Gate | Command | Result |
| --- | --- | --- |
| server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (2.7 s) |
| frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 335 errors, all TS6059; 0 non-TS6059 (2.8 s) |
| scoped lint | `npx eslint src/ui/harness/workspaces/harness-workspace-sidebar src/ui/harness/workspaces/harness-workspace-sessions-list src/ui/harness/workspaces/harness-workspaces-list` | exit 0, no issues (0.6 s) |
| frontend spec program | `npx tsc -p src/frontend/tsconfig.spec.json --noEmit` | exit 2: 13 TS2339 in `src/frontend/src/app/components/shell/root-shell.component.spec.ts` (1.6 s) |
| frontend runner (former Run fe) | `npm run test:frontend -- '../ui/harness/workspaces/**/*.regression.spec.ts' 'src/app/components/**/*.regression.spec.ts'` | exit 1: "No tests found matching the following patterns" (0.6 s) |
| existing frontend spec | `npm run test:frontend -- '../ui/harness/workspaces/harness-workspace-sessions-list/**/*.spec.ts'` | exit 1: build fails on the same 13 TS2339 root-shell errors (3.5 s) |
| TestBed probe | scratch tsconfig excluding the root-shell spec, `absolute.component.spec.ts` | exit 1: 2 tests fail with NG0203 `EnvironmentInjector` (1.2 s) |
Full suite: not run (frontend runner red at base; scoped gates cover the touched area; machine constraint).

## Complexity
- Score: 7
- Justification: 17 checks in four slices (above the 15-check band), about 12 production files plus docs, 0 one-way doors, no persisted data; isolated frontend surface fits one implementer without handoff.

## Regression test
not needed: the frontend Vitest runner cannot run Angular specs at base (`BUG-17-12-2026-05` NG0203 on every TestBed component, `TICKET-17-12-2026-11` stale root-shell spec, `TICKET-20-12-2026-04` `src/ui` specs outside the test program; repairs are queue item 2 after this spec), so the browser walks in `checks.md` are the check; no regression spec is written for this purpose.

## Tokens
- planner: not available

PLANNER: DONE
PROMPTS: DONE
