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
