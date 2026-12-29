# Implementer, step 2: notices, extras and the engine install through the entry

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `REVIEW.md` of this folder has `APPROVED` for step 1. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Live connection", "Architecture before tests"); in this folder `plan.md` (general part, S2, doors 2 and 4, "Step 2" and the three facts under "What the entry gains"),
`checks.md` (the checks of this step), `evidence/PROBE.md`, `evidence/PLAN-2-6.md`, `REVIEW.md`. Build only this step. The code may have moved since 2026-12-26: search again before each deletion, and trust the code.

## Skills, in this order

1. `workdocs/ai/skills/harness-plugin/SKILL.md`, with `references/updates.md` and `references/decorators.md`
2. `workdocs/ai/skills/harness-ui-components/SKILL.md`, with `references/transport.md`
3. `decaf-angular`, `decaf-angular-providers`, `decaf-angular-testing`, in `workdocs/ai/skills/`
4. global `typescript`, `vitest`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this step in `checks.md` and its `Build` line. The live scenario is the real server and the real entry; the browser is the owner's.
4. Write the report.

## Slice 1 - a piece in an update

Server:
- `src/shared/updates.ts`: `UpdateSource.open(id, changed: (data?: unknown) => Promise<void>)`; `stalledMs: 10_000` in `UPDATES_LIMITS`. The sources there are (`FolderUpdateSource`, `GitWorkspaceSource`, `SessionTaskSource`) take a `changed` with no argument and need no change.
- `UpdateSourceService.publish(item, piece?)` gives back a promise that ends when `adapter.refresh` did, and never rejects. With a value it publishes `{ data }` before the context; with none, as today. Keep the order of the calls.
- `WebSocketUpdates`, `refresh`: sends the fourth element when there is one. Its promise ends in the callback of `socket.send`, or when the socket closes. A page that takes nothing for `stalledMs` is ended: measure it by `bufferedAmount`, which must get smaller; a page that is slow and still takes something is left alone.
  The rule of `behindBytes` stays, before the send. By SSE the promise ends at once: decaf tells nothing about the reader. Say so in the comment.

Page:
- `ConnectionAdapter.item(name, id, changed: (data?: unknown) => void)` and `HarnessUpdates.observe` with the same type; `WebSocketDispatcher.deliver` passes the fourth element.
- One function takes the value out, in `src/shared/updates.ts`. **The trap, seen in a run:** for `changed()` alone decaf puts its own context in the fourth place, which SSE writes as `{}`, and in the page the fourth argument may be that context too. So a piece is only a plain object with its own key `data`; anything else is `undefined`.
- `HARNESS_UPDATES` gets a root value that shares (`factory: () => inject(DcfHarnessConnectionService).for({}, "app")`); a plugin keeps its own in its injector.

Tests in `updates.test.ts`: C34 values, C35 order, C36 second page, C37 slow and stopped page. They need a source of their own, registered by the test in `harness-update-sources`.

Commit: `DECAF-895 feat(core): let an update carry a piece`

## Slice 2 - notices

- `src/shared/notices.ts`: `NOTICE_UPDATES = "Notice"`, with one item, `all`. `NOTICE_STREAM_PATH` and `NOTICE_SSE_EVENT` leave.
- `SseBridgeService.noticeStream` gives the notices themselves, not SSE messages; `toNoticeMessageEvent` leaves. New `src/backend/server/updates/NoticeSource.ts`, on the model of `SessionTaskSource`: `check` accepts only `all`; `open` subscribes and sends each notice. Register it in `bootstrap.ts` where `SessionTaskSource` is, and take it back in the same place.
- `DcfHarnessNoticesService`: `start()` observes `Notice`; `changed()` alone is today's `resync`, a piece is today's `handleNotice`. Its stream, its wait, its rule of the hidden page, `isStreamOpen` and the constants of those leave, also from `shell.ts`. The joining of 300 ms, the shared read, the guard of a slow turn-off and `onConnected` stay.
  **Take the entry in `start()` from the `Injector`, never in a field:** the entry needs `HarnessPreferencesService`, which needs `HarnessApiClient`, which needs this service.
  `changed()` also comes when another tab joins: several in a short time make one read.
- Deleted: `plugins/core/src/ui/services/notices-stream.ts`; `NoticesStream` of `src/backend/server/live/streams.ts` with its line in `bootstrap.ts`; the two routes `notices/stream` of `events.controller.ts`.

Tests: `notices-stream.test.ts` keeps each claim, read through the real `ConnectionAdapter` for the two types (C38), and gains "the old streams are gone". The unit test of the same name loses the case of the SSE message. `session-list-live.test.ts` uses the real entry. In `sse-cors-preflight`, `stream-auth-guard`, `plugins-v2-catalog`,
`shutdown-streams`, `live-route-coverage` and `capture.e2e.ts` the route is only an example: use `/sse/events/stream` or `/updates`, and keep what each one proves. `live-channel.test.ts` still proves the old socket until step 6: it goes on with the stream of its own fixture plugin.
`notices.service.spec.ts` builds the service with the real `HarnessApiClient` once (C24).

Commit: `DECAF-895 feat(core): bring the notices through the updates entry`

## Slice 3 - the install jobs of Files and GenUI

- Names in the `shared` of each plugin: `FILES_EXTRA_UPDATES = "FilesExtra"`, `GENUI_ENGINE_UPDATES = "GenuiEngine"`; one item, `all`.
- A source for each, in `src/backend/updates/` of the plugin: `open` is `subscribe` of the service that exists, `changed(job)`. `subscribe` tells the present state at once, before the page listens: it does not count, the page reads the job.
- Files has no route to read the job: new `GET /files/extras/job`, with the present state of `FilesExtrasService`. GenUI has `GET /genui/engines/job`.
- `events(onJob, signal)` of the two clients keeps its contract, so that the two cards do not change: `changed()` reads the job, a piece gives it. A piece that arrives while the read is on its way wins, and the late answer is dropped. The wait of one second of GenUI leaves.
- Deleted: `extras.stream.ts`, `engines.stream.ts` and its spec, `FilesExtrasStream.ts`, `GenuiEnginesStream.ts`, `registerLive` in the two bundles and in their context types, `GET /files/extras/events`, and their lines in `public-api.ts`.

Tests: new `tests/integration/server/install-updates.test.ts` (C39, on the model of `files-extras.test.ts` and `genui-engines-first-use.test.ts`, with small archives served by the test); `files-extras.test.ts` reads the job by the route; in `live-phase2.test.ts` the extras leave, "six" is "five", and the case of a plugin turned off uses
the recovery stream; `persistent-connections.test.ts`: `files.extras`, `genui.engines`, `notices`, `notices.service.ts`, `extras.client.ts` and `FilesExtrasController.ts` leave the lists.

Commit: `DECAF-895 feat(files): follow the install jobs through the updates entry`

## Slice 4 - documents

- `references/updates.md` and the creator skill `harness-ui-contrib` said that an update carries nothing. Now: when a state is enough, `changed()`; when each piece matters, `changed(data)`, with the rule of the screen (plan, "What the entry gains") and an example of each side; what `await` is for; the harm of a heavy flow on the shared connection is real now.
  They stay short, and both say the same. The table of who shares does not change.
- `README.md` and `workdocs/5-HowToUse.md` (rows of `/notices/stream`), `src/backend/server/AGENTS.md`, `src/backend/core/AGENTS.md`, `plugins/core/AGENTS.md`, `plugins/files/AGENTS.md`, `plugins/files/README.md`, `plugins/gen-ui/AGENTS.md`, README of the engines, root `AGENTS.md`, `PARITY.md`.
- `workdocs/ai/specs/STATE.md`: decisions with the next free numbers for door 2 and the removed routes. `BUG-23-12-2026-11`: two lines on what is closed; it stays open.

Commit: `DECAF-895 docs(core): say how an update carries a piece`

## What it meets

It may run beside the screens of the session info (`workdocs/ai/specs/features/session-info`): only documents are shared. It must end before the rename to `open-in-app`, which needs a clean tree.

## Rules

- The owner refuses excess: no option, class or file that the plan does not name. No screen or plugin opens a connection or knows an address or a type. No old path beside the new one at the end of the step.
- Others work in the same tree. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. When one of your files has a change
  that is not yours, keep it: commit only your own part if the file lets you, otherwise leave the file out and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start, and wait.
- Before a `Run` that boots the server, build what you changed: `npm --prefix plugins/<folder> run build`, and `npm run build` when `lib` is older than `src/backend` or `src/shared`. Nothing that a build makes is committed.
- Run also the unit tests of each plugin and folder you touched (`tests/unit/plugins/<name>`, `tests/unit/server`, `tests/unit/core`), one run at a time, before the first edit and at the end. A bundle that registers a source needs `harness-update-sources`: a unit test with a small context has to import it (this broke a test of Git in step 1).
- Never loosen a rule of a structure test; its lists only get shorter. After a change in a plugin run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- Update the documentation comments of what you touch, and give each new public symbol its own.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, `rm -rf` (use `git rm` for the files named here); opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; touching `plugins/side-panel`, `src/ui/harness/right-panel`, the shell of the application, `plugins/workspaces`, `plugins/usage`, `plugins/memory`.
- The repository is public: no private name, token or path outside it in a committed file. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-connections-2.md`: base commit and commits; what was built and the shape of the data; files changed and deleted; the output line of each proof C17 to C24 and of `Build`; what differs from the plan; what the owner must try (rows of this step in "Owner validation" of the plan,
and that the server must be restarted); documented symbols; flagged decisions; tokens or `not available`. A gate that you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/shared/updates.ts
- src/shared/notices.ts
- src/backend/core/updates/UpdateSourceService.ts
- src/backend/server/updates/WebSocketUpdates.ts
- src/backend/server/updates/NoticeSource.ts
- src/backend/server/events/notices.ts
- src/backend/server/events/sse.ts
- src/backend/server/controllers/events.controller.ts
- src/backend/server/live/streams.ts
- src/backend/server/bootstrap.ts
- plugins/core/src/ui/connection/ConnectionAdapter.ts
- plugins/core/src/ui/connection/WebSocketDispatcher.ts
- plugins/core/src/ui/connection/connection.service.ts
- plugins/core/src/ui/services/notices.service.ts
- plugins/core/src/ui/services/notices-stream.ts
- plugins/core/src/ui/shell.ts
- plugins/files/src/shared/extras.ts
- plugins/files/src/shared/contracts.ts
- plugins/files/src/backend/updates/FilesExtraSource.ts
- plugins/files/src/backend/live/FilesExtrasStream.ts
- plugins/files/src/backend/services/FilesExtrasService.ts
- plugins/files/src/backend/http/FilesExtrasController.ts
- plugins/files/src/backend/bundle.ts
- plugins/files/src/ui/transport/extras.client.ts
- plugins/files/src/ui/transport/extras.stream.ts
- plugins/files/src/ui/public-api.ts
- plugins/gen-ui/src/shared/engines.ts
- plugins/gen-ui/src/shared/contracts.ts
- plugins/gen-ui/src/backend/updates/GenuiEngineSource.ts
- plugins/gen-ui/src/backend/live/GenuiEnginesStream.ts
- plugins/gen-ui/src/backend/bundle.ts
- plugins/gen-ui/src/ui/transport/engines.client.ts
- plugins/gen-ui/src/ui/transport/engines.stream.ts
- plugins/gen-ui/src/ui/transport/engines.stream.spec.ts
- plugins/core/src/ui/services/notices.service.spec.ts
- plugins/core/src/ui/services/live.service.spec.ts
- plugins/files/src/ui/transport/extras.client.spec.ts
- src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.spec.ts
- tests/integration/server/updates.test.ts
- tests/integration/server/notices-stream.test.ts
- tests/integration/server/install-updates.test.ts
- tests/integration/server/files-extras.test.ts
- tests/integration/server/sse-cors-preflight.test.ts
- tests/integration/server/shutdown-streams.test.ts
- tests/integration/server/plugins-v2-catalog.test.ts
- tests/integration/server/live-route-coverage.test.ts
- tests/integration/frontend/session-list-live.test.ts
- tests/integration/frontend/live-channel.test.ts
- tests/integration/frontend/live-phase2.test.ts
- tests/unit/server/notices-stream.test.ts
- tests/unit/server/stream-auth-guard.test.ts
- tests/unit/structure/persistent-connections.test.ts
- tests/parity/ui/capture.e2e.ts
- workdocs/ai/skills/harness-plugin/references/updates.md
- plugins/creator/skills/creator/harness-ui-contrib/SKILL.md
- README.md
- workdocs/5-HowToUse.md
- AGENTS.md
- PARITY.md
- plugins/core/AGENTS.md
- plugins/files/AGENTS.md
- plugins/files/README.md
- plugins/gen-ui/AGENTS.md
- plugins/gen-ui/src/ui/components/engines/README.md
- src/backend/core/AGENTS.md
- src/backend/server/AGENTS.md
- workdocs/ai/specs/STATE.md
- workdocs/ai/artifacts/BUG-23-12-2026-11-open-tabs-use-every-browser-connection-a.md
