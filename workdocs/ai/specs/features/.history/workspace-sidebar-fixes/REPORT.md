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
- implementer: not available

PLANNER: DONE
PROMPTS: DONE

# Implementer completion report

## Reference Map

- Target: workspace route left header, sessions list selector header, collapsed rail, workspaces card Start Session button.
- Analog (primary button): `src/ui/harness/workspaces/harness-workspace-chat/theme.ts:90` - harness primary fill/contrast pair on the composer send/stop buttons (`bg-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-color-primary-contrast)]`).
- Analog (app slot host): `src/frontend/src/app/components/workspace-right-panel/workspace-right-panel.component.ts:45-118` - `@Dynamic()` component with `theme.ts`, mounted from `WorkspacePageModel` via `@uislot`.
- Analog (menu actions): `src/frontend/src/app/components/shell-menu-actions/shell-menu-actions.component.ts:57-117`, `shell-menu-actions.component.html:1-57`, `theme.ts:30-39` and `menu-actions.registry.ts:26-59` - `registerMenuAction` id-keyed sorted registry with disposer, inline limit and translated aria/tooltip.
- Analog (sessions header): `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.html:25-126`, `theme.ts:138-212` - existing selector trigger/dropdown classes and actions block.
- Kit primitives used: `ngx-decaf-button` (`theme` override, `unstyled`, `ariaLabel`, `ariaExpanded`, `ariaHasPopup`), `ngx-decaf-dropdown`/`ngx-decaf-dropdown-item`, `ngx-decaf-icon`, `ngx-decaf-logo`, `ngx-decaf-tooltip`, `ngx-decaf-harness-workspace-sessions-list`/`sidebar`.
- Styles and tokens inherited: harness primary pair `--dcf-harness-color-primary` / `--dcf-harness-color-primary-contrast`; existing `harnessWorkspaceSessionsListTheme`, `harnessWorkspacesListTheme`, `rootShellTheme`, `shellMenuActionsTheme` utility slots; no new palette values.
- Repository rules applied: `AGENTS.md` frontend hard rules (Tailwind utilities in `theme.ts`/template, tokens with `dark:` pairs or palette-swapping vars, `dcf-` prefix, `@harness/ui` imports, signals API, OnPush, `@Dynamic()`), `workdocs/ai/project/instructions.md` commit subject `DECAF-895 ...`, skills `decaf-angular-consumer`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-pages`, `frontend-design`, `angular`, `accessibility-audit`, `spec-lean/references/build.md`.
- Gaps: none creating a new primitive; `DcfButtonComponent`'s `theme` input merges one level so the card overrides only `color.primary.solid`; the vendor primary scale still resolves light in dark mode, so the override uses the existing harness pair (same workaround as the chat composer).

## What changed and why

- S1 (`e7ef7b0`): `harness-workspaces-card.component.html` passes `[theme]="theme.startButtonTheme"` to the Start Session `ngx-decaf-button`; `harness-workspaces-list/theme.ts` adds `startButtonTheme` with the harness primary pair for `color.primary.solid`, fixing the dark-mode unreadable white-on-light button; README documents the theme contract.
- S2 (`947be25`): verified the collapsed rail geometry at base/current; no geometry delta was needed (centres and gaps already matched AC 4/5), recorded the walk in `checks.md`.
- S3 (`d1155e5`):
  - new `WorkspaceSidebarHostComponent` (`src/frontend/src/app/components/workspace-sidebar-host/`, `@Dynamic()`, OnPush, `theme.ts`, README) registers `search` (order 1), `refresh` (order 2) and `new-session` (order 3) through `registerMenuAction`, with handlers calling the sidebar's public methods, and disposes them in `ngOnDestroy`;
  - `WorkspacePageModel` mounts the host on the `left` `@uislot`;
  - `HarnessWorkspaceSidebarComponent` gains public `toggleSearch()`, `refresh()`, `newSession()` forwarding through `viewChild(HarnessWorkspaceSessionsList)` (new session goes to `page.newSession()`) and passes `[headerActions]="false"`;
  - `HarnessWorkspaceSessionsList` gains `headerActions = input(true)`, hides the scoped header actions when false, adds `title` to the selector trigger/title span (host, inner button and span) and drops the wrapper flex gap so the selector/trigger/dropdown share the full row width;
  - `ShellMenuActionsComponent` raises `MAX_INLINE_ACTIONS` to 4; `shell-menu-actions/README.md` and `harness-workspace-sessions-list/README.md` updated.
- S4 (`d14f834`): `root-shell.component.html` binds the workspace header logo to `shellModel().logo.iconSize ?? 24` (route-menu logo untouched); `root-shell.component.ts` JSDoc updated.
- Docs: `workdocs/ai/design/DESIGN.md` sidebar menu/workspace header and Start Session notes; `PARITY.md` workspace sidebar header/sessions list row.

## Data shape

No persisted shape changed. Runtime registry: `menuActions` returns `home` (order 0) plus, while the workspace sidebar host is mounted, `search` (1), `refresh` (2), `new-session` (3); all three disposers run on host destroy. New additive input `HarnessWorkspaceSessionsList.headerActions` defaults to `true`.

## Deviations

- Checks name `/workspaces`; the app has no `/workspaces` route (`/workspaces` raises NG04002 and falls back to `/`). The workspaces list is the `/home` route (`HomePageModel` hosts `HarnessWorkspacesList`); all C1-C3 walks ran on `/home`.
- Spec/Ac 9/12 mention a 260 px sidebar; at 1440x900 the pinned workspace sidebar header measures 211 px (selector row 195 px). Measurements are recorded at the actual rendered width; "ui-decaf" fits in full (scrollWidth 133 = clientWidth 133) and the 60-character name truncates with ellipsis and full `title`.
- S2 rail alignment passed at base and after; no rail geometry code was changed.
- Three moved actions: search and refresh use `harness.sessionsList.search.sessions.aria` and `harness.sessionsList.actions.refresh.aria`; new session uses existing `harness.workspace.sidebar.newSession` ("New session") because `harness.sessionsList.actions.newSession.aria` is parameterized ("New session in {name}") and `IMenuAction.labelKey` carries no interpolation parameters. No i18n key was added or changed; both catalogues already carry the keys.

## Difficulties

- `concurrently` was unavailable on `PATH` when invoking `node bin/ng-serve.mjs` directly; started via `PATH="$PWD/node_modules/.bin:$PATH" node bin/ng-serve.mjs --env sidebarfix`.
- The worktree lacked `src/frontend/node_modules` symlink (present in the main checkout), so the Angular dev server returned 404 for library assets; created the ignored symlink for the run and removed it afterwards.
- `IButtonTheme` is not exported from `@decaf-ts/for-angular`; derived the button theme input type from `DcfButtonComponent["theme"]` in `theme.ts`.

## Flagged decisions

- DECISION FLAGGED FOR REVIEW: new-session action label uses `harness.workspace.sidebar.newSession` ("New session") vs `harness.sessionsList.actions.newSession.aria` ("New session in {name}") - the latter needs an interpolation parameter that `IMenuAction` does not carry; the existing non-parameterized key matches the C8 expected label "New session" and both catalogues already have it.
- DECISION FLAGGED FOR REVIEW: removed the `gap-[6px]` from `theme.workspaceSelector` vs keeping it and compensating the trigger - the dropdown host is a zero-width flex child, so the gap narrowed the trigger by 6 px and made the menu 6 px wider than the trigger; removing it makes wrapper, trigger and menu all 195 px.
- DECISION FLAGGED FOR REVIEW: `Start Session` theme overrides only `color.primary.solid` via a typed partial (`DcfButtonComponent["theme"]` return type) vs copying the library button theme - the runtime one-level `mergeTheme` preserves the other library fills and the chat composer already uses the same harness pair.

## Changed files

- `src/ui/harness/workspaces/harness-workspaces-list/theme.ts`
- `src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-card.component.html`
- `src/ui/harness/workspaces/harness-workspaces-list/README.md`
- `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.ts`
- `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.html`
- `src/ui/harness/workspaces/harness-workspace-sessions-list/theme.ts`
- `src/ui/harness/workspaces/harness-workspace-sessions-list/README.md`
- `src/ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.ts`
- `src/ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.html`
- `src/frontend/src/app/components/workspace-sidebar-host/workspace-sidebar-host.component.ts` (new)
- `src/frontend/src/app/components/workspace-sidebar-host/workspace-sidebar-host.component.html` (new)
- `src/frontend/src/app/components/workspace-sidebar-host/theme.ts` (new)
- `src/frontend/src/app/components/workspace-sidebar-host/README.md` (new)
- `src/frontend/src/app/pages/workspace/WorkspacePageModel.ts`
- `src/frontend/src/app/components/shell-menu-actions/shell-menu-actions.component.ts`
- `src/frontend/src/app/components/shell-menu-actions/README.md`
- `src/frontend/src/app/components/shell/root-shell.component.html`
- `src/frontend/src/app/components/shell/root-shell.component.ts`
- `workdocs/ai/design/DESIGN.md`
- `PARITY.md`
- `workdocs/ai/specs/features/workspace-sidebar-fixes/checks.md`
- `workdocs/ai/specs/features/workspace-sidebar-fixes/REPORT.md`

## Documented symbols

- `WorkspaceSidebarHostComponent` class + module/file JSDoc (new), `IWorkspaceSidebarHostTheme` and `workspaceSidebarHostTheme` (new), host README (new).
- `HarnessWorkspaceSidebarComponent.toggleSearch()`, `refresh()`, `newSession()` JSDoc.
- `HarnessWorkspaceSessionsList.headerActions` input JSDoc; sessions-list README updated for `headerActions`, selector `title`/width contracts and `handleToggleSearch()`.
- `startButtonTheme` comment/type in `harness-workspaces-list/theme.ts`; workspaces-list README updated.
- `root-shell.component.ts` class JSDoc updated for the 24 px workspace header logo default; `shell-menu-actions/README.md` updated for inline limit 4 and host lifecycle.

## Proofs and gates (final run, verbatim)

- Server typecheck: `npx tsc -p tsconfig.json --noEmit` -> `TypeScript: No errors found` (2.5 s).
- Frontend typecheck: `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0` -> `EXIT:0` (2.8 s).
- Scoped lint: `npx eslint src/ui/harness/workspaces/harness-workspace-sidebar src/ui/harness/workspaces/harness-workspace-sessions-list src/ui/harness/workspaces/harness-workspaces-list` -> `ESLint: No issues found` (0.6 s).
- C10 proof: `node -e "const fs=require('fs'); ... if (!/readonly\s+headerActions\s*=\s*input(<boolean>)?\(true\)/.test(ts) || !html.includes('headerActions()')) process.exit(1);"` -> `EXIT:0`.
- Live scenario: `/home` dark/light Start Session computed colours and contrast (C1 13.15:1 dark, C2 15.08:1 light; C3 navigates to the card workspace); `/workspace/<id>` expanded/pinned header 4 inline actions, selector-only header, dropdown 195 px = trigger 195 px, truncation/title, Search focus toggle, Refresh requests + `aria-busy`, New session id, rail collapse Home-only and `/home` leave; keyboard walk Tab order and Enter/Escape; all 17 checks in `checks.md` record their measured values in `**Walked:**`.
- Not run per instructions: frontend Vitest runner, full unit suite, production/library/Storybook builds, `npm run lint` (missing `angular-eslint` at base, `BUG-20-12-2026-02`).

STATUS: DONE

## Review

**Reviewer run:** 2026-12-21, head `046b873` on `task/genui-2f58d598`, base
`c4b4485ad50aa9f806b1314264aa60db90fd0131`; whole diff reviewed (`git diff <base>..HEAD` plus
uncommitted; parity noted) and the live scenario re-run on free ports 3583 (API) / 4211 (web) with
isolated data `evidence/reviewer-data`; `.env.reviewer` removed, processes stopped by PID,
`src/frontend/src/environments/environment.ts` restored. Evidence: `evidence/review-head-probe.json`,
`evidence/review-head-home-{light,dark}.png`, `evidence/review-head-sidebar-{light,dark}.png`,
`evidence/review-head-dropdown-{light,dark}.png`, `evidence/review-head-rail-{light,dark}.png`,
`evidence/review-head-workspace-390-{light,dark}.png`, `evidence/review-head-dev-server.log`.

**Checks re-run at head** (all 17 pass; every walk measured, saved in `review-head-probe.json`):

| Check | Result at head |
| --- | --- |
| C1 | pass - `/home` dark: computed `background-color: oklch(0.9 0.002 250)` (`--dcf-harness-color-primary`), `color: oklch(0.21 0.002 250)` (`--dcf-harness-color-primary-contrast`), contrast 13.15:1 |
| C2 | pass - `/home` light: `oklch(0.24 0 0)` / `oklch(0.97 0 0)`, contrast 15.08:1 |
| C3 | pass - clicked `workspaces-list-start-workspace-b729139c-7db5-4f45-a8cd-415be73e56a6`; navigated to `/workspace/workspace-b729139c-7db5-4f45-a8cd-415be73e56a6` |
| C4 | pass - rail centres `root-shell-menu-logo` 23.5, `shell-menu-action-home` 23.5, `root-shell-menu-pin` 23.5 (0 px diff) |
| C5 | pass - logo bottom 32 -> Home top 36 (gap 4 px); Home bottom 72 -> pin top 76 (gap 4 px) |
| C6 | pass - pin in rail expands; `sessions-list` and `workspace-sidebar` rendered |
| C7 | pass - 4 inline actions in order `home`, `search`, `refresh`, `new-session`; overflow count 0; pin follows |
| C8 | pass - aria-label/tooltip order: Home, Search sessions, Refresh sessions, New session (host `role="button"` + aria-label set by the tooltip directive; same keys on the buttons); orders 0-3 |
| C9 | pass - `sessions-list-workspace-trigger` present (folder icon, title, chevron); `sessions-list-search`, `sessions-list-refresh`, `sessions-list-new` absent; selector 195 px on a 211 px header |
| C10 | pass - command exited 0 |
| C11 | pass - `ui-decaf` scrollWidth 133 = clientWidth 133, trigger/title `title="ui-decaf"`; 60-char name scrollWidth 480 > clientWidth 133, `text-overflow: ellipsis`, trigger/inner button/span `title` hold all 60 chars |
| C12 | pass - wrapper 195, trigger 195, inner button 195, `[role="menu"]` 195 px; `ui-decaf` option 49 = 49 in full; 60-char option 420 > 169 truncated with path `title` |
| C13 | pass - Search opens `sessions-list-search-box`, activeElement is the inner INPUT; typed `abc`; second click removes box/input; reopen value `""` and focused |
| C14 | pass - `aria-busy` false -> true -> false; `GET /workspaces` and `GET /sessions` 200 |
| C15 | pass - active workspace `workspace-b729139c-7db5-4f45-a8cd-415be73e56a6`; injected `crypto.randomUUID` probe id `11111111-2222-4333-8444-555555555555`; topbar "Untitled session", composer rendered |
| C16 | pass - rail actions only `shell-menu-action-home`; workspace sidebar/sessions list absent; on `/home` no `root-shell-menu-header`, 0 workspace actions, 0 overflow, route menu renders Home link `/home` |
| C17 | pass - `root-shell-menu-logo` host and inner `<img>` both 24 x 24 px |

**Gates at head:** `npx tsc -p tsconfig.json --noEmit` -> `TypeScript: No errors found`;
frontend typecheck (TS6059-filtered) -> `EXIT:0`; scoped eslint -> `ESLint: No issues found`;
keyboard walk on `/workspace/<id>`: Tab order Home, Search sessions, Refresh sessions, New session,
pin, workspace selector, each with a solid 2 px focus outline; Enter on Search opens and focuses
`sessions-list-search-input`, Escape closes. No console/page errors during the run.

**Regression test:** `not needed` confirmed (frontend Vitest runner red at base as recorded in
REPORT; per task instructions `npm run test:frontend` was not run; no run disproved the reason).

**Code review:** `code-reviewer` scripts: pr_analyzer complexity 6 (Complex), 0 risks; quality
checker on changed frontend dirs; combined score 95/100, verdict APPROVE, 0 critical/high issues.
Manual review: no refusing findings. Sensitive-data scan of the diff clean (no credentials, tokens,
keys, connection strings, PII; `workdocs/ai/project/secret-allowlist.md` does not exist). No
`dsw-`, `styles:`, `style=`, `any`, `console.*`, hex/rgb added in `src/`. Commit subjects all
`DECAF-895 ...`, no AI attribution, no screenshot/log/analysis files committed; reference
application name/path absent (redacted placeholders only).

**Notes (non-refusing):**

- `workspace-sidebar-host` registers new-session with `harness.workspace.sidebar.newSession`
  ("New session" / "Nova sessão") instead of the parameterized
  `harness.sessionsList.actions.newSession.aria` ("New session in {name}") named in AC 16's
  parenthetical; `IMenuAction.labelKey` carries no interpolation, the chosen key is translated in
  both catalogues and matches C8's expected label. Sound technical drift; the implementer's flagged
  decision is accepted as a note for the owner.
- App has no `/workspaces` route; C1-C3 walk on `/home` as documented in REPORT Deviations.
- `headerActions=false` gates the scoped header actions; the all-workspaces group action row is
  independent. Only the scoped workspace sidebar passes `false`, so no user-facing gap.
- The library `DcfTooltipDirective` sets host `role="button"` and `aria-label` to the translated
  text; it renders a visible `.dcf-tooltip` bubble only when the text exceeds 30 characters, so
  these four short labels carry the accessible label/tooltip text with no visible bubble
  (pre-existing library behavior, already used by Home at base).
- Measured C11 long-name scrollWidth 480 (walked 496) and C12 `ui-decaf` option 49/49 (walked
  50/50) differ only by font-metric rounding; predicates (ellipsis + full `title`, full name when
  it fits) hold.
- S2 rail alignment passed unchanged at base and head; no rail geometry code changed.

**Documentation:** READMEs (`harness-workspace-sessions-list`, `harness-workspaces-list`,
`shell-menu-actions`, new `workspace-sidebar-host`), `DESIGN.md`, `PARITY.md` and the touched
JSDoc describe the new API/behaviour/theme (`headerActions`, moved actions, inline limit 4,
button override tokens, 24 px logo, rail alignment). No `DOC FIXED` entries.

**Tokens:** reviewer: not available.

VERDICT: APPROVED
