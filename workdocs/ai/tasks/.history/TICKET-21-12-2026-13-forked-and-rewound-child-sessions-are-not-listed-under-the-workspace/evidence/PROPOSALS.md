# Fix proposals — TICKET-21-12-2026-13

Binding owner requirements (2026-12-21):
1. Rewind does not create a child session in the list: it stays in the same window.
2. A forked session is listed nested directly below its parent row (indented).
3. The forked row carries one icon so the fork relation is visible at a glance.
4. After forking, the view switches to the forked session.

Three independent lenses. No recommendation is made here.

---

## P1 — Minimal and local (smallest change at the point of symptom)

### Where it changes
- `src/core/session/SessionLogService.ts` (`forkSession`, `persistSession` payload): copy `workspaceId` and `projectId` from the loaded `source` into the child when the input does not override them. One edit covers both fork children and rewind children.
- `src/server/services/SessionsApiService.ts` (`forkSession`): after `SessionLogService.forkSession` returns, best-effort `workspaces().attachSession(child.workspaceId, child.sessionId)` mirroring `create` (`:284-296`).
- `plugins/rewind/src/backend/services/RewindService.ts`: no scope change needed (inherited by core); keep child creation and source archive as-is. Workspace registry attach of the child comes from the same inherited scope (add a best-effort attach if rewind must register without going through `SessionsApiService`).
- `src/ui/harness/api/types.ts` (`SessionSummary`): add optional `parentSessionId`, `origin`, `inheritedEventCount`.
- `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-session-list.model.ts`: add `depth` and `forked` to `IHarnessSessionRow`; in `buildGroup`, for rows with `origin === "fork"` nest directly under `parentSessionId` (recursive), orphan fork rows stay top-level; treat `origin === "rewind"` as a normal top-level row (`depth: 0`, `forked: false`).
- `harness-workspace-sessions-list.component.html` + `theme.ts`: render indentation by `depth`, one `git-branch` icon for `row.forked`, visually-hidden translated label, new theme slots (Tailwind utilities with `dark:` pair).
- `src/ui/harness/workspaces/workspace.service.ts` (`rollbackToMessage`, `forkFromMessage`, `openSessionInternal`, `addTab`): rewind replaces the current tab (same window) instead of adding a tab; fork calls `loadSessions()` before opening so the child title/workspace resolve, then opens and lands on the child.

### Blast radius
Core fork child row gains two fields (additive; existing consumers ignore them); workspace registry gains one attach call; `SessionSummary` display shape additive; sessions-list model row shape gains two fields (existing specs update); rewind tab handling changes from add to replace.

### Pros
- Smallest diff; fixes the visible symptom (missing child row) and all four owner requirements with localized edits.
- Reuses existing `attachSession`, `loadSessions`, tree grouping in one model file.
- Append-only session log invariant untouched: rewind still forks durability child; only display and tab behavior change.

### Cons
- Scope inheritance is implicit in core and attach is still best-effort in the server facade; any future fork caller that bypasses `SessionsApiService` must remember `attachSession` (rewind already did not).
- Sidebar model carries presentation tree logic; rewind-as-continuation is a display rule, not a modeled relation, so other views (search, tabs, active session) can disagree.
- Fixes existing rows only on re-read; previously forked children without `workspaceId` stay unscoped until re-scoped.

### Risk
Low to medium. Main risk: forgetting an attach path leaves the child absent from `GET /workspaces` `sessionIds` even though `deriveGroups` also unions `session.workspaceId` (scoped mode at `:399-401` and all-workspaces at `:423-427` already include scoped sessions, so scope inheritance alone may already list the child; registry attach keeps `sessionIds` truthful). Existing model/component specs and rewind/fork integration tests must be updated.

---

## P2 — At the boundary (fix where the data or the call enters the system)

### Where it changes
- `src/core/session/fork.ts` (`ForkSessionInput`, `ForkBeforeMessageInput`) + `src/core/session/SessionLogService.ts` (`forkSession`): make scope an explicit input field (`workspaceId?`, `projectId?`) with inheritance from source documented as the core default, so the primitive has one defined contract.
- `src/server/services/SessionsApiService.ts` (`forkSession`): boundary owner of scope + workspace registry. Read the source via `get`, pass explicit inherited scope into `forkSession`, and attach the child through `workspaces().attachSession` in the same method before returning the view; return the child session scope in `ForkSessionView` (or the client already gets it from `listSessions`).
- `plugins/rewind/src/shared/contracts.ts` + `plugins/rewind/src/backend/services/RewindService.ts`: extend `RewindSession` with optional `workspaceId`/`projectId`, `RewindWorkspaceRegistry` with `attachSession`; after `forkBeforeMessage`, attach the rewind child to the source workspace before archiving the source, so workspace membership moves with the continuation.
- `src/ui/harness/workspaces/workspace.service.ts` (`rollbackToMessage`, `forkFromMessage`): boundary between API results and UI. After fork reload `workspaces.json` and `sessions` first, then switch the active session (fork: new tab; rewind: replace the current tab in place), and navigate `?sessionId=`.
- `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-session-list.model.ts`: pure derivation only — nest `origin === "fork"` under `parentSessionId`, treat `origin === "rewind"` as a top-level continuation (parent archived/hidden), orphan fork stays top-level.

### Blast radius
Core fork contract gains optional fields; server fork route view and workspace attach; rewind plugin contract (structural interfaces) and registry calls; frontend workspace service flow order and tab replacement; sessions-list model shape.

### Pros
- Each layer owns its concern: core store stays storage/lineage; server owns scope/workspace registry; plugin owns rewind continuation semantics; frontend owns tab/window behavior and display derivation.
- Both server fork and rewind plugin share one defined contract for inherited scope, avoiding a forgotten attach in one caller.
- Clear place to add the server regression (`GET /workspaces` `sessionIds` includes child) and the frontend model tests.

### Cons
- Larger diff across contract files and plugin boundary; touching rewind's structural contracts requires updating plugin tests and any bundled consumers.
- Still extra coordination: attaching child then archiving source is not atomic across two registry calls; a failure between them can leave both attached or neither.
- Existing unscoped orphans still need a one-time reconcile/re-scope to become visible.

### Risk
Medium. Contract changes are additive and typechecked, but rewind ordering (attach child before archive source) and frontend sequencing (reload before switch) regress easily under race; plugin build and both test suites must pass.

---

## P3 — Structural (removes the whole class of failure)

### Where it changes
- Single session-placement invariant: make workspace/project scope and workspace-registry attachment derive from one place — a core/server session-placement responsibility used by `create`, `forkSession`, and rewind (e.g., session creation/fork through one gateway that persists scope and synchronizes registry membership on any status/scope change; `GET /workspaces` sessionIds derived from session membership rather than a second registry write that callers can skip).
- Lineage as a shared contract: promote `parentSessionId`, `origin`, `inheritedEventCount` into `SessionSummary` and a shared pure session-tree/lineage module (shared between server projection and UI model) so forked nesting, rewind continuation, orphan handling, and "has parent" derivation have one implementation.
- Rewind modeled as continuation, not fork: keep the durable append-only child (log invariant), but make the boundary express one rewind operation that transfers workspace membership and the UI window (tab) as a single session-continuation flow; the UI switches/replaces via one navigation primitive instead of ad-hoc `openSession`/`addTab` in fork and rewind callers.
- Sidebar row rendering driven by the lineage node (`depth`, `forked`, continuation marker) from the shared derivation; one icon slot rule; a single tab/window manager rule for fork (new tab) vs rewind (replace tab).

### Blast radius
Core session creation/fork placement, server sessions/workspaces facades/controllers, rewind plugin contract and registry, shared session types, frontend workspace service tab/session switching and sidebar model/template/theme, plus session/workspace regression suites.

### Pros
- Removes the failure class: no caller (fork route, rewind plugin, future fork callers) can create a child that is outside its workspace or missing from `sessionIds`.
- One definition of fork nesting vs rewind continuation across list, search, tabs, and future views.
- Existing unscoped children can be healed by the same membership derivation/reconcile path.

### Cons
- Largest refactor: crosses core, server, plugin contract, shared contracts, and UI; higher coordination cost.
- Risk of changing workspace membership semantics (registry vs derived projection) and affecting archive/attach/detach behavior beyond this ticket.
- Requires more tests to characterize existing behavior before moving it; deferred until baseline regressions are in place.

### Risk
High. Structural centralization can break unrelated session/workspace flows (create, setContext, archive, fork idempotency) if membership derivation differs from the current registry contract. Only justified if further session-scope/lineage tickets are expected.
