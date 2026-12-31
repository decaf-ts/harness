# Implementer, step 1: Git through the entry

Do not start while `**Approved**` in `plan.md` is empty, or while the line `**Step 0 accepted by the owner:**` of `checks.md` (`## Handoff`) says `no`: reply `STATUS: BLOCKED - <which>`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Live connection", "Architecture before tests"); in this folder `plan.md` (general part, S1, doors 3 and 4),
`checks.md` (C8 to C16), `REPORT.md`; `plugins/git/AGENTS.md`. Only step 1: do not build door 2.

## Skills, in this order

1. `workdocs/ai/skills/harness-plugin/SKILL.md`, its `references/updates.md` and `references/decorators.md`
2. `workdocs/ai/skills/harness-ui-components/SKILL.md` and its `references/transport.md`
3. `decaf-angular`, `decaf-angular-testing`, in `workdocs/ai/skills/`
4. global `typescript`, `vitest`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. Follow `## Regression test`: when `required`, the test comes with the slice, before the code.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run the live scenario on the surface; save `after-*` evidence. Run the affected gates (flow, "Gates"; and every `checks.md` proof on the spec route).
4. Report in `REPORT.md`: what was built, the data shape, deviations, flagged decisions, the scenario's result, `## Tokens`.

For this task the live scenario is `Run entry` and `Run git` of `checks.md` (the real server and the real adapter); the browser is the owner's.

## Slice 1 - a hidden page lets go of SSE

It comes first: the Git plugin has today one stream for the whole browser, and without this rule each hidden tab would hold a connection.

- `plugins/core/src/ui/connection/ConnectionAdapter.ts`: `rest(hidden: boolean): void`. Only for SSE; by WebSocket it does nothing. At rest every observer leaves decaf's adapter, which closes the connection, but stays in our own list; seen again, all of them are observed again.
  `asked` therefore keeps the filter of each observer; an `observe` made at rest only joins the list, and an `unObserve` made at rest only leaves it. Nothing is said to the screens: the server says each item once when it starts, which is the recovery there already is.
- `connection.service.ts`: one listener of `visibilitychange` on the injected `DOCUMENT` calls `rest` on every adapter, through the queue the service already has: 250 ms after the page is hidden (`hiddenMs` in `UPDATES_LIMITS`), at once when it is seen. An adapter made while hidden starts at rest.
- It holds also for an SSE connection of its own; a flow that cannot stop declares WebSocket. Add this line to `references/updates.md`.

Tests: `updates.test.ts`, case `C33` for the two types (C13 and C14 of `checks.md`); `connection.test.ts`, case `C03`: hidden and seen, the service calls `rest(true)` once after the wait and `rest(false)` once, and a page hidden for less than the wait calls nothing.

Commit: `DECAF-895 feat(core): let a hidden page close its event stream`

## Slice 2 - Git is a source, and the chip observes it

Server:
- `plugins/git/src/shared/contracts.ts`: the constant `GIT_WORKSPACE_UPDATES = "GitWorkspace"`; the item is the workspace id. `GitChangePayload` leaves.
- New `plugins/git/src/backend/updates/GitWorkspaceSource.ts`, on the model of `plugins/files/src/backend/updates/FolderUpdateSource.ts`: `check(id)` is `resolveWorkspaceRoot(id)`; `open(id, changed)` is `watchEvents(id, changed)` of `GitBranchService`.
- `GitBranchService.watchEvents`: the listener receives nothing (`() => void`). The poll, its interval and its key do not change. Its first run always tells: keep it, it covers what changed between the read of the screen and that run.
- `plugins/git/src/backend/bundle.ts`: register the source as the files bundle does, inside `ctx.effect`, in place of `registerLive`.

Screen:
- `branch.component.ts`: `inject(HARNESS_UPDATES)`, and in `start` observe `GIT_WORKSPACE_UPDATES` of the new workspace **before** leaving the old one, or the connection closes and opens for nothing. The immediate `refetch()` stays, and so does the one on window focus.
- The chip is drawn with the injector of the plugin (`chat.component.html`, `ngComponentOutletEnvironmentInjector`), so the token is there. Its spec gives `{ provide: HARNESS_UPDATES, useValue: { observe } }`.

Deleted, with no old path beside the new one:

| What | Where |
| --- | --- |
| the election between tabs and its spec | `plugins/git/src/ui/transport/shared-events.ts`, `shared-events.spec.ts` |
| the two classes of the old WebSocket | `plugins/git/src/ui/transport/stream.ts` and its line in `public-api.ts`; `plugins/git/src/backend/live/GitChangesStream.ts`; `registerLive` in the context type of `bundle.ts` |
| `subscribeChanges`, and the option `seams` of `GitClient` | `git.transport.ts`, `git.client.ts`, `testing/fake-transport.ts` |
| the route `GET /workspaces/:workspaceId/git/events` | `GitController.ts`, with the imports it leaves unused |
| `/git/events` in the server of the stories | `src/ui/stories/pages/mock-server.ts` |

Tests:
- `tests/integration/server/git-branches.test.ts`: "C17 outside changes reach the stream" becomes the four cases of C8 to C11, with the real `ConnectionAdapter` (as in `updates.test.ts`) and the token of the file; keep the poll at 60 ms.
  `bootGitServer` boots the profile `base`, which has no web surface and so no `/updates`: give it an option for the profile, used by this file only, with the one `live-phase2.test.ts` boots. "C17 polls never overlap" stays.
- `tests/integration/frontend/live-phase2.test.ts`: only the Git parts leave; "seven" becomes "six". The case of a plugin turned off uses `DcfHarnessFilesExtrasStream` and the files plugin in place of Git; it still has to prove the `404` and the return on the same socket.
- `tests/unit/structure/persistent-connections.test.ts`: `git.changes`, `shared-events.ts`, `git.client.ts` and `GitController.ts` leave the lists, and `subscribeSharedEvents` leaves the pattern. The lists only get shorter.
- `branch.component.spec.ts`: adjust what named `subscribeChanges`, and C12.

Commit: `DECAF-895 feat(git): follow the workspace through the updates entry`

## Slice 3 - documents

- `plugins/git/AGENTS.md` (the change stream, the import of `/sse`), the README of `components/branch` and the head comment of `branch.component.ts` where they name the stream, `plugins/core/AGENTS.md` (hidden page), `src/backend/core/AGENTS.md`.
- `workdocs/ai/skills/harness-plugin/references/updates.md`: Git as the smallest example of a source; the hidden page.
- `PARITY.md`: the lines of the Git plugin that name the stream, and "Updates of a page".
- `workdocs/ai/specs/STATE.md`: decisions with the next free numbers for doors 3 and 4.
- `workdocs/ai/artifacts/BUG-23-12-2026-11-*.md`: two lines on what this step closed (Git, hidden tabs) and what is left (notices in step 2, terminal in step 5). It stays open.
- Any other file that `git grep -nE "git/events|subscribeSharedEvents|GitChangesStream|GitChangePayload|subscribeChanges"` finds outside `workdocs/ai`.

Commit: `DECAF-895 docs(git): describe the updates of a workspace`

## Rules

- No option or class that the plan does not name: the owner refuses excess. The reads each 2 s and 2.5 s of the Changes tab are not part of this.
- `Run git` boots the server from the builds on disk: run `npm --prefix plugins/git run build` before it, and `npm run build` only when `lib` is older than `src/backend`. Look at `git status` after a build: nothing it made is committed.
- Update the documentation comments of what you touch, and give each new public symbol its own.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI; `git commit -- <own paths>`. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git, so there is nothing to stage.
- Forbidden: push, any install, `rm -rf` (use `git rm` for the files named above), `git stash`, `reset`, `rebase`, `amend`; opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; touching
  `plugins/side-panel`, `src/ui/harness/right-panel`, the shell of the application or `workdocs/ai/specs/features/shell-wrap`.
- NO browser: the owner looks at the screen. No test written just for the front end. One test run at a time; if another session is running tests, wait.
- The repository is public: no private name and no path outside it in a committed file. Other sessions edit some of the documents: read each one again just before you edit it.
- In a doubt, decide, go on and write `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.

End: files changed and deleted, the result of each proof C8 to C16 and of the `Build` line, what the owner must try (rows of step 1 in "Owner validation" of the plan, and that the server must be restarted), documented symbols, tokens or `not available`, and
`STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

- src/shared/updates.ts
- plugins/core/src/ui/connection/ConnectionAdapter.ts
- plugins/core/src/ui/connection/connection.service.ts
- plugins/core/AGENTS.md
- plugins/git/src/shared/contracts.ts
- plugins/git/src/backend/updates/GitWorkspaceSource.ts
- plugins/git/src/backend/live/GitChangesStream.ts
- plugins/git/src/backend/bundle.ts
- plugins/git/src/backend/http/GitController.ts
- plugins/git/src/backend/services/GitBranchService.ts
- plugins/git/src/ui/transport/shared-events.ts
- plugins/git/src/ui/transport/shared-events.spec.ts
- plugins/git/src/ui/transport/stream.ts
- plugins/git/src/ui/transport/git.client.ts
- plugins/git/src/ui/transport/git.transport.ts
- plugins/git/src/ui/testing/fake-transport.ts
- plugins/git/src/ui/public-api.ts
- plugins/git/src/ui/components/branch/branch.component.ts
- plugins/git/src/ui/components/branch/branch.component.spec.ts
- plugins/git/src/ui/components/branch/README.md
- plugins/git/AGENTS.md
- src/ui/stories/pages/mock-server.ts
- src/backend/core/AGENTS.md
- tests/unit/plugins/core/connection.test.ts
- tests/unit/structure/persistent-connections.test.ts
- tests/integration/server/updates.test.ts
- tests/integration/server/git-branches.test.ts
- tests/integration/server/git-server-support.ts
- tests/integration/frontend/live-phase2.test.ts
- workdocs/ai/skills/harness-plugin/references/updates.md
- workdocs/ai/specs/STATE.md
- workdocs/ai/specs/features/connections/REPORT.md
- workdocs/ai/artifacts/BUG-23-12-2026-11-open-tabs-use-every-browser-connection-a.md
- PARITY.md
