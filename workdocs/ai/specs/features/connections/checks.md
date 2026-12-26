# Every live connection of the browser goes through the one entry: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend/server src/backend/core plugins/core/src plugins/files/src plugins/git/src tests/unit/structure tests/unit/plugins/core tests/integration/server`
Run zero: `npx vitest run tests/unit/plugins/core/connection.test.ts tests/unit/structure --reporter=verbose`
Run entry: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/updates.test.ts --reporter=verbose`
Run git: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/git-branches.test.ts tests/integration/frontend/live-phase2.test.ts tests/integration/server/live-door.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/connections/plan.md`

Each step is closed alone: step 0 by C1 to C7, step 1 by C8 to C16. The checks of steps 2 to the last are added here, with their numbers going on, when the prompt of that step is written.
`Run git` boots the server from the builds on disk: `npm --prefix plugins/git run build` runs first, and `npm run build` when `lib` is older than `src/backend`.

16 checks in 2 slices · 4 one-way doors, door 2 waits for step 2 · 1 open, of which 0 block

## Checks

### S0 - a plugin says in its constructor how it connects

**C1** - Two plugins that share and one with `own: true`, all of one type, make 2 connections; `own` with nothing observed makes none (AC 1, 3)
Proof: run zero | ✓ connection.test.ts C01

**C2** - `type` given: used whatever is stored, SSE and WebSocket; not given: the stored one, also with `own` (AC 2)
Proof: run zero | ✓ connection.test.ts C02

**C3** - `new Bare()` has `connection` equal to `{ own: false }`; a constructor with `{ type, own }` keeps both, and `id`, `panels`, `texts`, `providers` stay as they were (AC 1, door 1)
Proof: `npm run test:frontend -- '../../../plugins/core/src/ui/plugin/plugin.spec.ts'`

**C4** - A connection of its own receives the same item as the shared one of the same type, and closing it leaves the other open, by SSE and by WebSocket (AC 3)
Proof: run entry | ✓ updates.test.ts sse C32
Proof: run entry | ✓ updates.test.ts websocket C32

**C5** - No `plugin.ts` of `plugins/*/src/ui` writes a `connection` property (AC 4, door 1)
Proof: run zero | ✓ persistent-connections.test.ts writes its connection only in the constructor

**C6** - A new class that extends `DcfHarnessLiveStream` or `LiveStream`, outside the closed list of 11 names, fails; so do a new `readSseStream`, `fetch` of an event stream, `EventSource` and `WebSocket` (AC 5)
Proof: run zero | ✓ persistent-connections.test.ts the old live classes only get fewer
Proof: run zero | ✓ persistent-connections.test.ts no other client file opens an event stream

**C7** - No document that is in force teaches `override readonly connection`, and the skill has its reference `updates.md` with the table (AC 4, 6)
Proof: `! git grep -nE "override readonly connection" -- '*.md' '*.ts' ':!workdocs/ai/specs' && grep -q "own: true" workdocs/ai/skills/harness-plugin/references/updates.md && grep -q "references/updates.md" workdocs/ai/skills/harness-plugin/SKILL.md && grep -q "references/updates.md" workdocs/ai/skills/harness-ui-components/references/transport.md`

### S1 - Git through the entry

**C8** - With the poll at 60 ms, a new branch, a commit and a worktree made by a shell are each told within 4 s, by SSE and by WebSocket; `GET .../git/status` then answers the new branch (AC 7)
Proof: run git | ✓ git-branches.test.ts sse C17 outside changes reach the page
Proof: run git | ✓ git-branches.test.ts websocket C17 outside changes reach the page

**C9** - Two pages on one workspace: one poll; both left: none (AC 8)
Proof: run git | ✓ git-branches.test.ts C17 two pages share one poll

**C10** - `subscribe` with an unknown workspace answers an empty list and starts no poll (AC 9)
Proof: run git | ✓ git-branches.test.ts C17 an unknown workspace is refused

**C11** - `GET /workspaces/:workspaceId/git/events` answers `404` with the token (AC 12, door 4)
Proof: run git | ✓ git-branches.test.ts C17 the old stream is gone

**C12** - The chip observes the new workspace before it leaves the old one, reads again when told, and stops when destroyed (AC 10)
Proof: `npm run test:frontend -- '../../../plugins/git/src/ui/components/branch/branch.component.spec.ts'`

**C13** - By SSE a page at rest has 0 connections and 0 watches; seen again it is told once of an item that changed meanwhile and then of the next change; an item observed at rest starts only when seen (AC 11, door 3)
Proof: run entry | ✓ updates.test.ts sse C33
Proof: run zero | ✓ connection.test.ts C03

**C14** - By WebSocket a page at rest is told of a change as before, on the same connection (AC 11)
Proof: run entry | ✓ updates.test.ts websocket C33

**C15** - The present promises of the entry hold: items asked, refusals, token, Origin, drop, restart (regression)
Proof: run entry | ✓ updates.test.ts sse C19
Proof: run entry | ✓ updates.test.ts websocket C19
Proof: run entry | ✓ updates.test.ts sse C04 takes 256 topics
Proof: run entry | ✓ updates.test.ts sse C05
Proof: run entry | ✓ updates.test.ts C03
Proof: run entry | ✓ updates.test.ts C06

**C16** - The streams not moved yet still work, and the Git ones are in no list of the structure test (regression)
Proof: run git | ✓ live-phase2.test.ts lists the six phase 2 streams
Proof: run zero | ✓ persistent-connections.test.ts each stream has its class on both sides

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| doors (4) | 1 C3, C5 · 2 C16: nothing of it is built now, it waits for step 2 · 3 C13, C14 · 4 C11 | - |
| connection of a plugin: type given or not, own or not (4) | none C1 · type C2 · own C1 · both C2 | - |
| types (2) | SSE C4, C8, C13 · WebSocket C4, C8, C14 | - |
| ways to open a connection alone (5) | `WebSocket` C6 · `EventSource` C6 · `readSseStream` C6 · `fetch` C6 · old live class C6 | - |
| `GET /workspaces/:workspaceId/git/events` statuses (1) | `404` C11 | - |
| `GET /updates`, `POST /updates/subscribe` statuses (5) | `200` C8 · `201` C10 · `400` C15 · `401` C15 · `403` C15 | - |
| what changes in Git (3) | branch C8 · commit C8 · worktrees C8 | - |

## Swept

- validation: C10
- failure modes: C15
- idempotency: C13
- authorization: C15
- concurrency: C9
- data lifecycle: n/a - nothing is stored
- dependency failure: existing - a failed poll waits and tries again (`poll-guard.ts`), a failed source is logged (`update-source-service.test.ts`)
- state transitions: C13
- observability: existing - refusals and failures are logged by `UpdateSourceService`, without the token (`updates.test.ts`)

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Step 0 accepted by the owner:** not tested by him. Reviewed and approved (`REVIEW.md`); on 2026-12-26 he was away from the computer and told the orchestrator to go on by itself, so step 1 may start. His test of steps 0 and 1 comes when he is back.
- **Abandoned:** none
