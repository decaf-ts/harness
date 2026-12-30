# Implementer, step 6: the end of the old WebSocket

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `REVIEW.md` of this folder has `APPROVED` for step 5. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Live connection", "Architecture before tests"); in this folder `plan.md` (general part, S6, door 8, "Step 6"),
`checks.md` (the checks of this step), `evidence/PROBE.md`, `REVIEW.md`. Build only this step. The code may have moved since 2026-12-26: search again before each deletion, and trust the code.

## Skills, in this order

1. `workdocs/ai/skills/harness-plugin/SKILL.md`, with `references/updates.md` and `references/decorators.md`
2. `workdocs/ai/skills/harness-ui-components/SKILL.md`, with `references/transport.md`
3. `decaf-angular`, `decaf-angular-providers`, `decaf-angular-testing`, in `workdocs/ai/skills/`
4. global `typescript`, `vitest`, and `spec-lean` (its `references/build.md`); `security-check` for slice 1

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this step in `checks.md` and its `Build` line. The live scenario is the real server and the real entry; the browser is the owner's.
4. Write the report.

First prove that nothing uses it: search the product for classes that extend `DcfHarnessLiveStream` or `LiveStream`, for `registerLive(` and for `LIVE_TRANSPORT`. One found outside the old files themselves means that an earlier step is not finished: `STATUS: BLOCKED`.

## Slice 1 - the way in moves

`/updates` uses the rules of `LiveDoor`, so they move before anything is deleted, and their tests with them.
- `src/backend/server/live/LiveDoor.ts` becomes `src/backend/server/updates/UpdatesDoor.ts` (`git mv`): the Host and Origin rules, the `503` while it stops, the `404` of another path, `shouldUpgradeCallback` and the warning of an old Node. The part of `/live` leaves. With one path only, `DoorEntry` and `others` have no reason: join them to `WebSocketUpdates` when that makes the code smaller.
- `bootstrap.ts` uses it. `close()` keeps its place, before the plugins stop: a page that loses its socket comes back, one that was refused does not. Keep the comment.
- `live-door.test.ts` becomes `updates-door.test.ts`: every claim about Host, Origin, token, path, h2c, log and stop is proved on `/updates`. The claims about frames, versions, 64 streams and the grace of the old connection leave with it. `live-door-legacy-probe.ts` moves when a case that stays uses it.

Commit: `DECAF-895 refactor(server): move the way in of the WebSocket to the updates entry`

## Slice 2 - deletion

- Page: `live.service.ts`, `live-stream.ts`, `live.service.spec.ts`, their lines in `shell.ts`.
- Server: `src/backend/core/live`, what is left of `src/backend/server/live`, `src/shared/live.ts` and its export; the use of `harness-live` in `bootstrap.ts`.
- Plugin API: `registerLive` in `types.ts`, `context.ts`, `capabilities.ts` and `bootstrap.ts`; `harness-plugin-sdk/src/live.ts`, its exports in `backend.ts`, `registerLive` in `testing/bundle-context.ts`, its test. The surface `live-stream` of the contributions leaves too: see who lists it.
- Tests: `live-channel`, `live-service`, `live-connection`, `live-frames`, and `live-phase2` or `live-phase3` if an earlier step left them. Before deleting each file read its cases: a claim that is still true of the product and has no other proof moves; the report has one line for each file with where its claims went.
- `persistent-connections.test.ts`: one file opens a WebSocket in the page, one folder takes an upgrade in the server; the lists and helpers of the old classes leave, and a plugin that calls `registerLive` no longer compiles. The rules that remain do not get looser. The mark `PERSISTENT-CONNECTION` stays in the files of the entry.
- `readSseStream` of the SDK stays only if something still uses it: search.

Commit: `DECAF-895 refactor(core): delete the old live channel`

## Slice 3 - documents

Every file that C54 finds: root `AGENTS.md` (module map), `PARITY.md`, `src/backend/core/AGENTS.md`, `src/backend/plugins/AGENTS.md`, `src/backend/server/AGENTS.md`, `plugins/core/AGENTS.md`, `workdocs/plugin-development.md`, `workdocs/architecture.md`; the skill `harness-plugin` and its `references/updates.md`, and the creator skill, where "never" named the old classes: the rule stays, in words;
`instructions.md`, "Live connection": the steps are done and the old WebSocket is gone; change only those words. `STATE.md`: door 8, and AD-088 to AD-090 as replaced.

Commit: `DECAF-895 docs(core): forget the old live channel`

At the end run once, detached and with a log, the full `npm run test:unit`: this step deletes shared code. Say its result and its time; a failure that was there before is named as such, with proof.

## What it meets

Alone, after steps 2 to 5. Before the move of `src/ui`. The remote control asks its question in this door: whichever comes second adapts, never at the same time.

## Rules

- The owner refuses excess: no option, class or file that the plan does not name. No screen or plugin opens a connection or knows an address or a type. No old path beside the new one at the end of the step.
- Others work in the same tree. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. When one of your files has a change
  that is not yours, keep it: commit only your own part if the file lets you, otherwise leave the file out and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start, and wait.
- Before a `Run` that boots the server, build what you changed: `npm --prefix plugins/<folder> run build`, and `npm run build` when `lib` is older than `src/backend` or `src/shared`. The plugin SDK too: `npm --prefix harness-plugin-sdk run build`. Nothing that a build makes is committed.
- Run also the unit tests of each plugin and folder you touched (`tests/unit/plugins/<name>`, `tests/unit/server`, `tests/unit/core`), one run at a time, before the first edit and at the end. A bundle that registers a source needs `harness-update-sources`: a unit test with a small context has to import it (this broke a test of Git in step 1).
- Never loosen a rule of a structure test; its lists only get shorter. After a change in a plugin run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- Update the documentation comments of what you touch, and give each new public symbol its own.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, `rm -rf` (use `git rm` for the files named here); opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; touching `plugins/side-panel`, `src/ui`.
- The repository is public: no private name, token or path outside it in a committed file. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-connections-6.md`: base commit and commits; what was built and the shape of the data; files changed and deleted; the output line of each proof C54 to C56 and of `Build`; what differs from the plan; what the owner must try (rows of this step in "Owner validation" of the plan,
and that the server must be restarted); documented symbols; flagged decisions; tokens or `not available`. A gate that you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/backend/server/live/LiveDoor.ts
- src/backend/server/updates/UpdatesDoor.ts
- src/backend/server/updates/WebSocketUpdates.ts
- src/backend/server/bootstrap.ts
- src/backend/server/live/LiveConnection.ts
- src/backend/server/live/session.ts
- src/backend/server/live/streams.ts
- src/backend/core/live/LiveService.ts
- src/shared/live.ts
- src/backend/plugins/types.ts
- src/backend/plugins/capabilities.ts
- src/backend/plugins/contributions/context.ts
- harness-plugin-sdk/src/live.ts
- harness-plugin-sdk/src/backend.ts
- harness-plugin-sdk/src/testing/bundle-context.ts
- harness-plugin-sdk/tests/unit/live-stream.test.ts
- plugins/core/src/ui/services/live.service.ts
- plugins/core/src/ui/services/live-stream.ts
- plugins/core/src/ui/services/live.service.spec.ts
- plugins/core/src/ui/shell.ts
- tests/integration/server/live-door.test.ts
- tests/integration/server/updates-door.test.ts
- tests/integration/server/live-door-legacy-probe.ts
- tests/integration/frontend/live-channel.test.ts
- tests/unit/core/live-service.test.ts
- tests/unit/server/live-connection.test.ts
- tests/unit/shared/live-frames.test.ts
- tests/unit/structure/persistent-connections.test.ts
- AGENTS.md
- PARITY.md
- src/backend/core/AGENTS.md
- src/backend/plugins/AGENTS.md
- src/backend/server/AGENTS.md
- plugins/core/AGENTS.md
- plugins/creator/skills/creator/harness-ui-contrib/SKILL.md
- workdocs/plugin-development.md
- workdocs/architecture.md
- workdocs/ai/skills/harness-plugin/SKILL.md
- workdocs/ai/skills/harness-plugin/references/updates.md
- workdocs/ai/project/instructions.md
- workdocs/ai/specs/STATE.md
