# Implementer, step 3: the server tells a conversation, and what its step wrote so far

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `REVIEW.md` of this folder has `APPROVED` for step 2. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Live connection", "Architecture before tests"); in this folder `plan.md` (general part, S3, doors 5 and 6, "Step 3"),
`checks.md` (the checks of this step), `evidence/PROBE.md`, `REVIEW.md`. Build only this step. The code may have moved since 2026-12-26: search again before each deletion, and trust the code.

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

No screen changes in this step: the page still follows by the old streams until step 3B. That makes this one small enough to be judged alone.

## Slice 1 - the text so far

- `AgentLoopService`: today `partialBlocks` is a variable inside `runTurn` and `llm/stream` has no number. Keep, for each conversation that writes, `{ stepId, startSeq, pieces, blocks }`: made with the event of `step/start` (its `seq`), `pieces` counts each `llm/stream` of the step from 1, `blocks` is what `collectPartial` joins.
  `resetPartial` empties the blocks and never the count, so a fall to another provider goes on counting. It is gone when the step or the turn ends, in every way a turn can end (`finally`). The payload of `llm/stream` gains `piece`. One method gives it by conversation; `runTurn` uses the same object, with no second copy.
- `GET /sessions/:id/history`: `partial: { stepId, pieces, blocks }`, put by one plain function beside `buildHistoryPage`. **Read the text in the same turn of the event loop in which the log answered**, with no `await` between them. Only when: the page has no `hasMore`; something was written; the `step/start` (`startSeq`) is not after the last event read;
  and the log read has no `assistant/message` of that `stepId`. Without these the page would show the text of a step twice, or before its start.

Tests: `agent-loop.test.ts` "text so far" (numbers, the fall to another provider, cancel, failure); `session-updates.test.ts` C42 with a provider of the test that stops when told, as `live-phase3.test.ts` has.

Commit: `DECAF-895 feat(core): tell what a step wrote so far`

## Slice 2 - the source

- `SESSION_UPDATES = "Session"` beside `SESSION_TASKS_UPDATES`; the item is the id of the conversation.
- New `src/backend/server/updates/SessionSource.ts`, on the model of `SessionTaskSource`, registered and taken back in the same places of `bootstrap.ts`: `check` is `getSession`; `open` follows `SseBridgeService.frames` and sends `{ channel, data }` only for the durable `session/event` and for `llm/stream` of that conversation.
  The other channels repeat what the log says, and are not sent. The frames without a conversation are not sent either.
- The data of an event is the same that the history route gives: look at what `withoutProviderReplay` takes out, and let nothing more out than today.

Tests: C40 and C41 of `session-updates.test.ts`, with the real `ConnectionAdapter`.

Commit: `DECAF-895 feat(core): offer a conversation to the updates entry`

## Slice 3 - an item that stays while the page is hidden

- `HarnessUpdates.observe(name, id, changed, options?: { hidden?: boolean })`, passed to `ConnectionAdapter.item`, which keeps it in the observed item.
- `rest(true)` lets go of every item but those; decaf closes the connection when none is left. An item with `hidden` observed at rest is observed at once, and one that leaves at rest leaves decaf's adapter too. By WebSocket nothing changes.
- Note 2 of the review of step 1: `rest` takes the items out one by one, and decaf then sends the shorter list after the adapter left, without the token (`401` in the log). Let them go so that no list is sent for a page that lets go of everything; when an item stays, one list, with the token. Prove both with a token configured.

Test: `updates.test.ts` C43 (check C28).

Commit: `DECAF-895 feat(core): let an item stay while the page is hidden`

## Slice 4 - documents

`references/updates.md` and the creator skill (one line on `hidden`: only for what must go on with the page hidden, since it holds one of the six), `src/backend/core/AGENTS.md`, `src/backend/server/AGENTS.md`, `plugins/core/AGENTS.md`, the row of the history route in `README.md` and `workdocs/5-HowToUse.md` when there is one, `PARITY.md`, `STATE.md` (doors 5 and 6).

Commit: `DECAF-895 docs(core): describe the updates of a conversation`

## What it meets

It may run beside the switch of the side panel (`workdocs/ai/specs/features/side-panel`): only documents are shared, and `src/backend/core/config.ts` is of that work. Not beside `open-in-app`, nor beside another step of this spec.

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
- Forbidden: browser, push, any install, `rm -rf` (use `git rm` for the files named here); opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; touching `plugins/side-panel`, `src/ui`, `src/frontend`, `src/backend/core/config.ts`.
- The repository is public: no private name, token or path outside it in a committed file. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-connections-3.md`: base commit and commits; what was built and the shape of the data; files changed and deleted; the output line of each proof C25 to C29 and of `Build`; what differs from the plan; what the owner must try (rows of this step in "Owner validation" of the plan,
and that the server must be restarted); documented symbols; flagged decisions; tokens or `not available`. A gate that you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/backend/core/agent/AgentLoopService.ts
- src/backend/server/events/frames.ts
- src/backend/server/controllers/sessions.controller.ts
- src/backend/server/updates/SessionSource.ts
- src/backend/server/bootstrap.ts
- src/shared/session/info.ts
- plugins/core/src/ui/connection/ConnectionAdapter.ts
- plugins/core/src/ui/connection/connection.service.ts
- tests/integration/server/session-updates.test.ts
- tests/integration/server/updates.test.ts
- tests/integration/core/agent-loop.test.ts
- workdocs/ai/skills/harness-plugin/references/updates.md
- plugins/creator/skills/creator/harness-ui-contrib/SKILL.md
- plugins/core/AGENTS.md
- src/backend/core/AGENTS.md
- src/backend/server/AGENTS.md
- README.md
- workdocs/5-HowToUse.md
- PARITY.md
- workdocs/ai/specs/STATE.md
