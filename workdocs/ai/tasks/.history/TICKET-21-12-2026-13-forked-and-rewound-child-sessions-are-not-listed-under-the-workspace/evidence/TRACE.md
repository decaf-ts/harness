# Trace and root cause (planner)

Source: `workdocs/ai/artifacts/TICKET-21-12-2026-13-forked-and-rewound-child-sessions-are-not-listed-under-the-workspace.md` (open ticket; Owner requirements 2026-12-21 are binding and override the original suggestion to treat rewind like fork).

## Current path

1. `POST /sessions/:id/fork` (`src/server/controllers/sessions.controller.ts:116`) calls
   `SessionsApiService.forkSession` (`src/server/services/SessionsApiService.ts:581`). It resolves
   the target message event, computes the closing `turn/end` boundary, and calls
   `SessionLogService.forkSession` with `{ sourceSessionId, boundarySeq, origin: "fork" }`
   (`src/server/services/SessionsApiService.ts:623`).
2. `SessionLogService.forkSession` (`src/core/session/SessionLogService.ts:741`) reads the source
   session (`:761`), copies the prefix into a new child, and persists the child through
   `persistSession` (`:801-812`). The payload only carries `sessionId`, `title`, `model`, `status`,
   `parentSessionId`, `origin`, `inheritedEventCount`; it **drops `workspaceId` and `projectId`**
   from the source. `Session` already models both fields (`src/shared/session/models.ts:134-144`).
3. `SessionsApiService.create` best-effort attaches a workspace-scoped session through
   `workspaces().attachSession` (`src/server/services/SessionsApiService.ts:284-296`), but
   `SessionsApiService.forkSession` (`:581-640`) never attaches the forked child. Consequently
   `GET /workspaces` `sessionIds` omits the child and `GET /sessions` child rows have
   `parentSessionId`/`origin: "fork"` with no `workspaceId` (ticket Evidence).
4. The rewind plugin (`plugins/rewind/src/backend/services/RewindService.ts:235-248`) calls
   `SessionLogService.forkBeforeMessage` with `origin: "rewind"`, producing a
   `rewind-<hash>` child, then archives the source in the log and workspace registry
   (`:248`, `:295-336`). The child inherits the same missing-scope defect. The frontend
   `WorkspaceService.rollbackToMessage` (`src/ui/harness/workspaces/workspace.service.ts:749-769`)
   opens that child with `openSession`, which adds a new topbar tab (`:808-829` -> `addTab`
   `:907-918`) and navigates `?sessionId=<child>`.
5. The workspace sidebar (`src/ui/harness/workspaces/harness-workspace-sessions-list/`) loads
   `workspaces` and `sessions` (`harness-workspace-sessions-list.component.ts:527-553`). Its pure
   model (`harness-session-list.model.ts:387-459`) flattens members into one list of rows
   (`buildSessionRow` `:179-206`, `buildGroup` `:322-365`); `SessionSummary`
   (`src/ui/harness/api/types.ts:1514-1521`) does not even declare lineage fields, so the template
   (`...component.html:468-491`) renders every row at the same level with no fork marker.
6. `WorkspaceService.forkFromMessage` (`workspace.service.ts:779-795`) opens the child with
   `openSession` (which adds a tab and switches the active session) and then reloads sessions; the
   switch already exists but the sidebar row remains missing because of steps 2-3.

## Root cause

`SessionLogService.forkSession` does not carry the source session's `workspaceId`/`projectId` into
the child, and the public fork route does not attach the workspace-scoped child to the workspace
registry. The sidebar additionally has no lineage-aware grouping, so it cannot place a forked child
under its parent or mark it.

## Owner requirement mapping

- Rewind does not create a child session in the list: it stays in the same window.
  - Backend rewind keeps producing the durable child (append-only log invariant; `plugins/rewind`
    contract and existing rewind tests depend on it); the child replaces the archived source's row
    in the list (top-level continuation, never nested as a fork child), and the frontend replaces
    the current tab with the child instead of adding a tab.
- A forked session is listed nested directly below the session it was forked from (indented under
  the parent row), not as a separate top-level row.
  - Sidebar row derivation nests `origin === "fork"` rows under their `parentSessionId` row,
    recursively, with indentation; an orphan fork child (parent not in the group) stays top-level so
    it is never lost.
- The forked row carries one icon so the fork relation is visible at a glance.
  - The nested fork row renders one `git-branch` icon beside the title (plus a translated
    visually-hidden "Forked session" label for assistive tech).
- After forking, the view switches to the forked session.
  - `WorkspaceService.forkFromMessage` loads sessions, opens the returned child as active, and
    mirrors `?sessionId=<child>` in the route; tabs and title stay in sync.

## Data shape

Session lineage is already stored on `Session`:
`parentSessionId?: string`, `origin?: string` (`"fork" | "rewind"`), `inheritedEventCount?: number`,
plus the existing `workspaceId?: string` and `projectId?: string` scope. The sidebar adds display
shape `depth` and `forked` to each row; grouping is a tree walk over the flat session list keyed by
`parentSessionId` for `origin === "fork"` only.

## Baseline gates (planner, base 1b667754980c73da40430fded1c3192d78b90c77)

| Gate | Command | Result |
| --- | --- | --- |
| Server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (4.1 s) |
| Frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 0 non-TS6059 errors (348 TS6059 baseline; 3.0 s) |
| Scoped lint | `npx eslint src/core/session/SessionLogService.ts src/core/session/fork.ts src/server/services/SessionsApiService.ts plugins/rewind/src/backend/services/RewindService.ts plugins/rewind/src/shared/contracts.ts src/ui/harness/api/types.ts src/ui/harness/workspaces/harness-workspace-sessions-list src/ui/harness/workspaces/workspace.service.ts --no-warn-ignored` | exit 0 (0.8 s) |
| Sessions list model spec | `npm run test:frontend -- ../ui/harness/workspaces/harness-workspace-sessions-list/harness-session-list.model.spec.ts` | 1 file, 22 tests passed (16.3 s) |
| Sessions list component spec | `npm run test:frontend -- ../ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.spec.ts` | pre-existing runner gap: `src/ui` is outside `src/frontend/tsconfig.spec.json` include (file not in TS compilation); model cover is the runnable baseline |
| Rewind unit | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/session/rewind.test.ts --silent` | 1 suite, 9 tests passed (2.8 s) |
| Fork integration | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/session-fork.test.ts --silent` | 1 suite, 3 tests passed (4.3 s) |
| Rewind plugin integration | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/rewind-plugin.test.ts --silent` | 1 suite, 5 tests passed (5.0 s) |

Full suite not run: scoped baseline per flow gates; affected area covered above.
