# TICKET-21-12-2026-13 forked and rewound child sessions — flow report

**Base commit:** 1b667754980c73da40430fded1c3192d78b90c77

## Playbook

feature. Route: ticket (open source artifact `workdocs/ai/artifacts/TICKET-21-12-2026-13-forked-and-rewound-child-sessions-are-not-listed-under-the-workspace.md`; the Owner requirements 2026-12-21 section is binding and overrides the original suggestion to treat rewind like fork).

## Root cause

`SessionLogService.forkSession` (`src/core/session/SessionLogService.ts:741-841`, child payload `:799-812`) persists the child without the source's `workspaceId`/`projectId`, and `SessionsApiService.forkSession` (`src/server/services/SessionsApiService.ts:581-640`) never calls `workspaces().attachSession` for the child (unlike `create` at `:284-296`). The sidebar also has no lineage-aware grouping: `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-session-list.model.ts` flattens rows and `SessionSummary` (`src/ui/harness/api/types.ts:1514-1521`) carries no `parentSessionId`/`origin`. Rewind (`plugins/rewind/src/backend/services/RewindService.ts:235-248`) creates its child through the same core primitive and archives the source (`:295-336`); the frontend `rollbackToMessage` (`src/ui/harness/workspaces/workspace.service.ts:749-769`) opens the child through `openSession`/`addTab`, adding a new tab. Full trace: `evidence/TRACE.md`.

## Decision

P1 minimal and local, judged against `evidence/PROPOSALS.md` (written by the planner's one fix-proposals subagent) on the rubric (right boundary, blast radius, testability, smallest diff):

- **Backend (P1):** `SessionLogService.forkSession` copies the source's `workspaceId` and `projectId` into the new child (`persistSession` input; existing explicit input values, if the interface gains any, still win); `updateSessionStatus` preserves `workspaceId`, `projectId`, `provider` and `settings` when archiving (currently reconstructed away at `SessionLogService.ts:1006-1016`). `SessionsApiService.forkSession` best-effort calls `workspaces().attachSession` for the child's inherited workspace scope, mirroring `create`; `GET /workspaces` `sessionIds` then includes the forked child while the source stays listed.
- **Rewind representation (P1):** the durable rewind child is kept (append-only log invariant and the rewind plugin contract require it). Its inherited `workspaceId` makes it the single top-level continuation row replacing the archived source; it is never nested or marked as a fork child. `WorkspaceService.rollbackToMessage` replaces the current tab entry with the child instead of adding a tab, reloads sessions, switches the active session to the child and re-renders its truncated transcript in the same window.
- **Sidebar (P1):** `IHarnessSessionRow` gains `depth` and `forked`; `buildGroup` recursively nests rows with `origin === "fork"` directly below their `parentSessionId` row (recursive grandchildren allowed; an orphan fork child stays top-level). Every nested fork row is indented by depth, renders one `git-branch` icon plus a translated visually-hidden label, and is not repeated as a top-level row. Rewind rows stay top-level (`depth: 0`, `forked: false`).
- **Fork view switch (P1):** `WorkspaceService.forkFromMessage` reloads sessions (and workspaces via the existing list refresh path) before opening the returned child as active, so its title/scope resolve and `?sessionId=<child>` is mirrored; the sidebar refresh shows the nested child and the view is on the forked session.
- **Revised in fix round 1 (replaces the two sentences above that make every rewind row `depth: 0`, `forked: false`):** a
  rewind child continues the conversation of the session it replaces, so it also takes that session's fork parent,
  nesting and icon. A fork whose source was rewound nests below the live continuation of that source. This holds for
  any number of rewinds and for a fork of a fork. The client model derives it from `GET /sessions`, which returns the
  archived sources with `parentSessionId` and `origin`; no change in `src/server`, `src/core` or the rewind plugin.
  Reason: the owner's requirement (a fork is nested directly below its source, with one icon) has no exception.
- **Rejected:** P2/P3 (explicit scope contract across `fork.ts` and rewind plugin contracts; central session-placement gateway) — larger blast radius across plugin contracts and registry semantics for the same observable outcome. Existing unscoped children stay as they are (no backfill in this change).

DECISION FLAGGED FOR REVIEW: P1 minimal local (core inherits source scope, server attaches forked child, rewind continuation row replaces archived source, tab replaced) vs P2 explicit scope contract at the boundary plus rewind-plugin `attachSession` — P1 has the smallest diff and satisfies every owner requirement; P2 makes the boundary explicit for future fork callers at the cost of plugin contract and test churn.

DECISION FLAGGED FOR REVIEW: rewind continuation represented by its durable child replacing the archived source's sidebar row and current tab vs true in-place rewind (append a retraction marker and re-project history in the same session) — in-place would touch every core history/state/projection reader and break the rewind plugin's documented fork/archived-source contract; chosen shape keeps the append-only log invariant and one row/window without creating a nested child row.

## Throughput

- Blocking first steps: core scope inheritance and `updateSessionStatus` preservation, then `SessionsApiService` workspace attach, then `SessionSummary` lineage fields; the sidebar derivation depends on those fields.
- Independent workstreams: none run in parallel — one implementer, sequential slices (backend scope/inheritance/attach + tests; sidebar nesting/icon + model tests; workspace tab/fork/rewind behavior + docs/live walk); shared files (`SessionLogService`, `SessionsApiService`, sidebar model/template/theme, `workspace.service`) force sequence.
- Shared mutable state: the persisted `Session` scope fields and workspace registry `sessionIds`; no split; serialize writes through the existing service calls.
- Smallest safe decomposition: one implementer, three sequential slices, each ending with its check and commit; no parallel batches.

## Live scenario

On the verification surface (the worktree app: API on a free loopback port from the rebuilt `lib/esm`, Angular dev server on a free port, isolated `HARNESS__HOME`/`PERSISTENCE__ROOT`, `HARNESS__LLM__PROVIDER=mock`, one workspace registered pointing at the worktree):

1. Open `/workspace/<workspaceId>` at 1440 x 900 light and dark and at 390 px; start a conversation with two completed turns (mock LLM deterministic replies), then use the assistant message's **Fork** action.
2. Pass predicate (fork): `GET /sessions` shows the child with `parentSessionId` = source id, `origin: "fork"`, same `workspaceId`; `GET /workspaces` `sessionIds` contains both source and child; the sidebar renders the forked child row directly below the source row, indented, with exactly one fork icon and no duplicate top-level row; the view has switched to the forked session (`?sessionId=<child>`, active row/tab is the child).
3. Use **Roll back to here** on a message of a conversation with a completed preceding turn; pass predicate (rewind): the sidebar still has one row for the conversation (no nested/rewind child row; same title), the topbar still has one tab (replaced, not added), the active URL points to the rewind child and renders the truncated prefix without the retracted turn; the source session is archived/not in the active list; `GET /sessions` shows the rewind child with `origin: "rewind"`, `parentSessionId` = source, inherited `workspaceId`.
4. Keyboard walk: Tab reaches the nested fork row and activates it; icon relation has a translated accessible label; focus/selection state visible. Save paired BEFORE/AFTER screenshots (wide + 390, light + dark) and the walk log under `evidence/`.

## Baseline gates (planner, at base 1b667754980c73da40430fded1c3192d78b90c77)

| Gate | Command | Result |
| --- | --- | --- |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (4.1 s) |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 0 non-TS6059 errors (348 TS6059 baseline; 3.0 s) |
| Scoped lint | `npx eslint src/core/session/SessionLogService.ts src/core/session/fork.ts src/server/services/SessionsApiService.ts plugins/rewind/src/backend/services/RewindService.ts plugins/rewind/src/shared/contracts.ts src/ui/harness/api/types.ts src/ui/harness/workspaces/harness-workspace-sessions-list src/ui/harness/workspaces/workspace.service.ts --no-warn-ignored` | exit 0, no issues (0.8 s) |
| Sessions list model spec | `npm run test:frontend -- ../ui/harness/workspaces/harness-workspace-sessions-list/harness-session-list.model.spec.ts` | 1 file, 22 tests passed (16.3 s) |
| Sessions list component spec | `npm run test:frontend -- ../ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.spec.ts` | pre-existing runner gap: `src/ui` is outside `src/frontend/tsconfig.spec.json` include (`File ... not found in TypeScript compilation`); model spec is the runnable baseline |
| Rewind unit | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/session/rewind.test.ts --silent` | 1 suite, 9 tests passed (2.8 s) |
| Fork integration | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/session-fork.test.ts --silent` | 1 suite, 3 tests passed (4.3 s) |
| Rewind plugin integration | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/rewind-plugin.test.ts --silent` | 1 suite, 5 tests passed (5.0 s) |

Full suite not run: scoped baseline per flow gates; touched area covered above.

## Complexity

- Score: 6
- Justification: ~9 production files across shared core (`SessionLogService.forkSession` used by both the fork route and rewind plugin), server facade, session summary contract, sidebar pure model/template/theme, and workspace tab/service behavior; no one-way door or schema change; shared fork primitive and sidebar consumers raise regression risk, proving with server + model tests and the live scenario.

## Regression test

required: extend `tests/unit/core/session/rewind.test.ts` and `tests/integration/server/session-fork.test.ts` with a workspace-scoped source fork asserting the child inherits `workspaceId`/`projectId`, `GET /workspaces` `sessionIds` includes the child while the source stays listed, and `updateSessionStatus` preserves scope/context; add the rewrite/rewind integration assertion that a rewind child inherits workspace scope; extend `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-session-list.model.spec.ts` with fork nesting directly under parent (depth/forked/order/recursive/orphan top-level) and rewind child top-level (`depth: 0`, `forked: false`); update the theme-contract fixture in `harness-workspace-sessions-list.component.spec.ts` for the new fork row/icon slots (component spec is outside the current frontend runner compilation — model spec is the runnable guard). These guard the changed scope inheritance, workspace membership listing, fork nesting/icon relation, and rewind continuation display.

## Tokens

- planner: not available
- implementer: not available

## Implementation

**Base commit of the implementation:** `80fa333` (branch `spec/terminal-plugin-owned-ui`, in place). Between the
planner's base `1b66775` and this one, the core session files, `SessionsApiService`, the rewind plugin, the sessions
list and `workspace.service.ts` did not change, so every `file:line` of the decision held.

### What was built

- **Core** (`SessionLogService`): a new child of `forkSession` inherits `workspaceId`/`projectId`.
  `updateSessionStatus` now copies the whole session and changes only `status` and `updatedAt`.
- **Server** (`SessionsApiService`): `create` and `forkSession` share one best-effort `attachToWorkspace`.
- **Sidebar**: `nestForkedRows` puts each fork directly below its source, recursively, in each list (all, pinned,
  unpinned). A fork row has the `git-branch` icon, the hidden label and tooltip "Forked session" / "Sessão bifurcada",
  16 px of indentation per level, `aria-level` and `data-depth`.
- **Workspace service**: a rewind takes the tab of its source, in the same position; a fork opens its own tab. Both
  reload the sessions first, so the tab has its title at once ("Untitled session" before).

Data shape: `SessionSummary` + `parentSessionId?`, `origin?`; `IHarnessSessionRow` + `depth`, `forked`,
`parentSessionId?` (forks only).

### Commits

| Commit | Slice |
| --- | --- |
| `0d6b3e9` | failing server tests |
| `e35f101` | scope inheritance, status update, workspace attach |
| `449d2cf` | i18n label (committed alone because the files are shared) |
| `1a1a13d` | sidebar nesting, icon, model and component specs, README |
| `7fb4159` | tab replacement, fork order, service spec, runner entries, PARITY |
| `027bfb3` | a source and its forks are listed at the place of the newest of them |

### Flagged decisions

DECISION FLAGGED FOR REVIEW: the list also hides sessions with `status: "archived"` vs relying only on the archived ids of the workspace activity — a rewind child is not in the registry's `sessionIds`, so after a second rewind the first child would stay listed next to the second one. Only a rewind writes that status. Consequence: `POST /workspaces/sessions/:id/unarchive` does not reset the status, so a session archived by a rewind stays hidden after it.

DECISION FLAGGED FOR REVIEW: nested forks do not count toward the 5-row limit and show or hide with their top-level row vs counting every row — counting them could hide a new fork behind "Show more" while its source is the last visible row.

DECISION FLAGGED FOR REVIEW: a source and its forks are listed at the place of the newest of them vs at the date of the source — with the date of the source, a new fork of an old session would be hidden behind "Show more" while it is the open session.

DECISION FLAGGED FOR REVIEW: a fork whose source is not in the list stays at the top level and keeps the icon vs no icon — it is still a fork.

DECISION FLAGGED FOR REVIEW: the fork icon also shows in the search results vs only in the list — a fork has the title of its source, so the two results were identical.

DECISION FLAGGED FOR REVIEW: the indentation stops growing at level 4 vs unlimited — a long chain would leave no room for the title in the sidebar.

DECISION FLAGGED FOR REVIEW: files outside the list — `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.ts` (`rowIndent`), `src/ui/harness/workspaces/workspace.service.spec.ts` (new: nothing covered the tab replacement), `src/frontend/angular.json` and `src/frontend/tsconfig.spec.json` (the specs now run in the official runner), `workdocs/ai/artifacts/BUG-22-12-2026-06-fork-and-rollback-fail-on-a-live-message.md` (found defect).

### Points for the owner

- **Fork and roll back fail on a message that has just arrived, until the page is reloaded.** The defect existed
  before this task: see `BUG-22-12-2026-06`. The live scenario below reloads the page before each action.
- Rewinding a fork, or a source that has forks, used to break the nesting. Fixed in fix round 1.
- A rewind child does not show the running/waiting status in the sidebar, because the registry does not know it.
- Forks created before this change have no workspace and are still not listed (no backfill, per the decision).

### Difficulties

- `harness-workspace-sessions-list.component.spec.ts` had never run in this checkout. Once enabled, 3 old tests failed
  for reasons unrelated to this task; the tests were corrected, not the component: the closed dropdown host stays in
  the DOM, the spinner has its own label, and the theme test did not mount some slots.
- `npm run build` was replaced by `npx build-scripts --dev` (the same build without `prebuild`), so the shared
  `environment.ts` was not regenerated. The API address was given to the page by the `HARNESS_API_BASE_URL` global.

### Gates

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 0 non-TS6059 errors |
| `npx eslint <changed files> --no-warn-ignored` | exit 0 |
| `npx build-scripts --dev` | exit 0 (35.5 s) |
| `rewind.test.ts` + `session-data.test.ts` (unit) | 23 passed (3.2 s) |
| `session-fork.test.ts` | 4 passed (5.0 s) |
| `rewind-plugin.test.ts` | 6 passed (6.8 s) |
| `session-context-graph.test.ts` + `session-default-model.test.ts` (consumers) | 11 passed |
| `npm run test:frontend --` sessions list model, component and `workspace.service` specs | 3 files, 58 passed (final head) |

Before the fix:

```
Expected fork inherits workspace to be ws-1 and received undefined
Expected rewind inherits workspace to be ws-1 and received undefined
Expected fork inherits project to be project-1 and received undefined
Tests:       1 failed, 9 passed, 10 total   (rewind.test.ts)
✕ a workspace-scoped fork child inherits the scope and joins the workspace sessions
✕ STEP 2b - a scoped source rewinds into a child with the same workspace or project
Tests:       2 failed, 8 passed, 10 total   (session-fork.test.ts, rewind-plugin.test.ts)
```

After the fix:

```
✓ STEP 10 - fork and rewind children inherit the source workspace or project scope
✓ a workspace-scoped fork child inherits the scope and joins the workspace sessions
✓ STEP 2b - a scoped source rewinds into a child with the same workspace or project
```

The preservation of scope, provider and settings in `updateSessionStatus` already passed before the change (the
repository merges the stored row on update); STEP 9 now guards it.

### Live scenario: passed

API on 3597 and web on 4397, isolated home and data, mock provider; both stopped by PID. It ran at `7fb4159`, before the
ordering commit, which does not change the order of these rows and is covered by the model and component specs. Full state of each step:
`evidence/before-live-scenario.txt`, `evidence/after-live-scenario.txt`, `evidence/after-keyboard-walk.txt`.

| Step | Before | After |
| --- | --- | --- |
| Fork | child without `workspaceId`, no row, tab "Untitled session" | child in `sessionIds`, one row below its source, one icon, view and URL on the child |
| Fork of the fork | not run | nested one level deeper |
| Roll back | conversation has no row, second tab "Untitled session" | one row, one tab, truncated transcript, `origin: "rewind"`, source archived |
| Second roll back | not run | still one row and one tab |
| Keyboard | not run | Tab reaches the fork row (visible focus), Enter opens it, name "Forked session First question after" |

Screenshots, paired `before-*` / `after-*` in `evidence/` (not committed): `fork` and `rewind`, `wide` and `390`,
`light` and `dark`; plus `after-keyboard-focus.png`.

### Reference Map

- Target: `harness-workspace-sessions-list.component.html` template `sessionRow`; `workspace.service.ts`
  `rollbackToMessage`, `forkFromMessage`.
- Analog: the same `sessionRow` template; `src/ui/harness/studio/harness-agentic-run.page.html:155-187` for the
  indentation by level (`ngStyle` `padding-inline-start`, `data-depth`, `aria-level`).
- Icon: `src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.html:250`
  (`ngx-decaf-icon name="git-branch"`, size 14).
- Tokens: `--dcf-harness-fg-muted`, the colour of `sessionStatusSlot` in the same `theme.ts`.
- Rules: `harness-ui-components` (core UI stays in `src/ui`), `decaf-angular-styling` (utilities in `theme.ts`).
- Deviation from the analog: rows keep `role="listitem"` with `aria-level` instead of `tree`/`treeitem`, because the
  list has no tree keyboard model.

### Quality checklist

| Item | State |
| --- | --- |
| No decoration beyond the one icon; tokens only | verified |
| Loading, empty and error states unchanged | verified (component spec) |
| Accessible name, visible focus, keyboard activation | verified (live) |
| Light and dark, 1440 and 390 px | verified (screenshots) |
| Contrast of the icon measured | not checked (same token as the existing muted icons) |
| Screen reader run, axe | not checked (`axe-core` is not installed) |

### Documented symbols

`SessionLogService.forkSession`, `SessionLogService.updateSessionStatus`, `SessionsApiService.forkSession`,
`SessionsApiService.attachToWorkspace`, `SessionSummary`, `IHarnessSessionRow` (new fields), `buildSessionRow`,
`nestForkedRows`, `collapseSessionRows`, `deriveGroups`, `HarnessWorkspaceSessionsList.rowIndent`,
`WorkspaceService.rollbackToMessage`, `WorkspaceService.forkFromMessage`, `WorkspaceService.replaceTab`.

## Fix round 1

**Finding (Major):** a roll back destroyed the fork relation in the sidebar. A rolled back fork became a top-level row
without the icon, and the forks of a rolled back source moved to the top level. The cause was the original decision:
`buildSessionRow` looked only at the session's own `origin`, and `nestForkedRows` only at the exact parent id.

**Fix** (`harness-session-list.model.ts`):

- `conversationStart` climbs from a rewind child, through the archived sources, to the session that was created or forked.
- A row takes `forked` and its fork parent from that first session, and carries `conversationId` and
  `parentConversationId`.
- `nestForkedRows` puts a fork below its exact source when it is listed, and otherwise below the row that continues the
  conversation of the source.

| Commit | Content |
| --- | --- |
| `851b01b` | failing model specs |
| `8c7b893` | fix and README |

Before (`851b01b`): 3 failed, 59 passed. After: 62 passed (list model, list component and `workspace.service` specs).
ESLint on the list folder: exit 0. Frontend app typecheck: 0 non-TS6059 errors.

**Live** (API 3697, web 4497, mock provider, isolated data; both stopped):

- The reviewer's script (`evidence/round1-live-scenario.txt`), steps 6 to 8:

```
6 rolled back INSIDE fork F2: Old S d0 | rewind-fc7e8 "Forked session Old S" d1 icons1 CURRENT | c67464e4 d1 icons1
7 rolled back source S, which has fork F: rewind-5fc82 "Old S" d0 CURRENT | rewind-fc7e8 d1 icons1 | c67464e4 d1 icons1
8 reloaded: the same rows
```

- `evidence/round1-chain.cjs` and `.txt`: a fork and a fork of the fork, then two roll backs of the fork, two of the
  source, one of the fork of the fork, and a new fork of the rolled back source. Every level and icon stays, also after a
  reload.

Screenshots `round1-*.png` in `evidence/`, not committed.

DECISION FLAGGED FOR REVIEW: when a source is listed next to a rewind of it, its forks stay below the source vs below the rewind — this happens only when the source could not be archived, and the exact parent is then the true one.

**Recorded, not fixed:** "Archive all" of a workspace leaves the rewind children out. The cause is in the API:
`workdocs/ai/artifacts/BUG-22-12-2026-16-archive-all-misses-rewind-children.md`.

Documented symbols of this round: `conversationStart`, `buildSessionRow`, `nestForkedRows`, `deriveGroups`,
`IHarnessSessionRow`.

Tokens of this round: not available.
