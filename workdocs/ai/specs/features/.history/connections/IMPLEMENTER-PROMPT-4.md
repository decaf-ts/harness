# Implementer, step 4: workflow runs, agentic runs and recovery through the entry

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `REVIEW.md` of this folder has `APPROVED` for step 3B. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Live connection", "Architecture before tests"); in this folder `plan.md` (general part, S4, "Step 4"),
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

Three facts of the code, so that you do not look for what is not there:
- the canvas of a workflow and the page of an agentic run have no route in the application of today, and nobody injects `HARNESS_LIVE_STREAMS`. The real readers are `harness-workflow-canvas.component.ts` (`beginLive`) and `harness-agentic-run.page.ts` (`beginStream`), used by the stories and the specs;
- nobody calls `HarnessRecoveryService.ensureStarted`. Its stream moves; do not mount the card, nor delete the service;
- the `seq` of an agentic event belongs to its conversation, not to the run. "After the last `seq`" loses the events of a child. The key is the pair of conversation and `seq`.

## Slice 1 - the runs

Server: `WORKFLOW_RUN_UPDATES = "WorkflowRun"`, `AGENTIC_RUN_UPDATES = "AgenticRun"` in `src/shared/updates.ts`; the item is the id of the run. New `src/backend/server/updates/RunSources.ts` with the two, registered in `bootstrap.ts` beside the others: `check` reads the run and refuses an unknown one; `open` sends only what happens from now on.
`streamRun` and `streamFrom` replay the past first: take the live half out of each into one method of its service, which both the route and the source use, with no copy. A child that begins later is followed too.

Page: `src/ui` takes the entry by one token in place of `HARNESS_LIVE_STREAMS`, bound to `HARNESS_UPDATES` in `app.config.ts`.
- Canvas: at `changed()` it reads `GET /workflows/runs/:id/events?after=<lastSeq>`, then the pieces that waited; `applyWorkflowRunEvent` already ignores what it has. It stops at a final status. A run at a gate goes on. A refusal of the read shows its reason.
- Agentic page: at `changed()` it reads the run, then the events of each conversation of it (`GET /sessions/:id/events`), then the pieces that waited, by the pair above. Look at how `entryFromFrame` makes its id: an event that comes by the read and by the piece must be one line.

Deleted: `streamWorkflowRun`, `workflowRunStreamUrl`, `agenticRunStreamUrl` and their options in `harness-api.service.ts` and in the fixtures; `harness-agentic-sse.ts` with its spec; `src/ui/harness/live`; `live-streams.service.ts`, `agentic-run.stream.ts`, `workflow-run.stream.ts`; `WorkflowRunStream` and `AgenticRunStream` of `src/backend/server/live/streams.ts` with
their lines in `bootstrap.ts`. The two routes `.../stream` stay, for programs outside.

Tests: new `tests/integration/frontend/run-updates.test.ts` with the token (C40, C41): bring the cases of `live-phase2.test.ts` for the two, with their claims.

Commit: `DECAF-895 feat(workflow): follow a run through the updates entry`

## Slice 2 - recovery

`RECOVERY_UPDATES = "Recovery"`, item `all`, in the contracts of `plugins/session-auto-resume`; a source in its `src/backend/updates/`, registered inside `ctx.effect` in place of `registerLive`: `changed()` alone at each event of its channel. `HarnessRecoveryService` observes it and calls its `refresh()`; `dispose()` stops it.
Deleted: `RecoveryStream.ts`, `recovery.stream.ts`, `startRecoveryStream` and its types. The route `/session-auto-resume/stream` and the name of its path stay.
Test: a case "updates" in `session-auto-resume-plugin.test.ts` (C42).

Commit: `DECAF-895 feat(session-auto-resume): tell the recovery through the updates entry`

## Slice 3 - documents and lists

`persistent-connections.test.ts`: `agentic.run`, `workflow.run`, `recovery`, `harness-recovery.service.ts`, `harness-api.service.ts`, `harness-agentic-sse.ts` leave. `live-phase2.test.ts` keeps only the browser. README of the canvas, of the plugin and `workdocs/user-guide/auto-resume.md` where they name the stream; `src/backend/server/AGENTS.md`, `PARITY.md`, root `AGENTS.md`.
`BUG-25-12-2026-12` is closed by the runs with a token: say how in the file and move it to `workdocs/ai/artifacts/.history/`.

Commit: `DECAF-895 docs(workflow): describe the updates of a run`

## What it meets

Alone among the steps of this spec. It touches `src/ui/harness/{studio,workflow,api}` and `app.config.ts`: before the move of `src/ui`, never beside it.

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
- Forbidden: browser, push, any install, `rm -rf` (use `git rm` for the files named here); opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; touching `plugins/side-panel`, `src/ui/harness/workspaces`.
- The repository is public: no private name, token or path outside it in a committed file. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-connections-4.md`: base commit and commits; what was built and the shape of the data; files changed and deleted; the output line of each proof C40 to C42 and of `Build`; what differs from the plan; what the owner must try (rows of this step in "Owner validation" of the plan,
and that the server must be restarted); documented symbols; flagged decisions; tokens or `not available`. A gate that you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/shared/updates.ts
- src/backend/core/workflow/WorkflowService.ts
- src/backend/core/agentic/AgenticRunService.ts
- src/backend/server/updates/RunSources.ts
- src/backend/server/live/streams.ts
- src/backend/server/bootstrap.ts
- src/ui/harness/live/live-streams.ts
- src/ui/harness/api/page-updates.ts
- src/ui/harness/api/harness-api.service.ts
- src/ui/harness/public-api.ts
- src/ui/harness/studio/harness-agentic-run.page.ts
- src/ui/harness/studio/harness-agentic-sse.ts
- src/ui/harness/studio/harness-agentic-sse.spec.ts
- src/ui/harness/studio/harness-agentic-run.page.spec.ts
- src/ui/harness/studio/harness-agentic-run-page.stories.ts
- src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.ts
- src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.spec.ts
- src/ui/harness/workflow/harness-workflow-canvas/README.md
- src/ui/harness/testing/harness-fixtures.ts
- src/ui/harness/testing/harness-fixtures.spec.ts
- src/frontend/src/app/app.config.ts
- src/frontend/src/app/transport/live-streams.service.ts
- src/frontend/src/app/transport/agentic-run.stream.ts
- src/frontend/src/app/transport/workflow-run.stream.ts
- src/frontend/src/app/transport/recovery.stream.ts
- src/frontend/src/app/services/harness-recovery.service.ts
- src/frontend/src/app/services/harness-api.client.ts
- plugins/session-auto-resume/src/contracts.ts
- plugins/session-auto-resume/src/bundle.ts
- plugins/session-auto-resume/src/backend/live/RecoveryStream.ts
- plugins/session-auto-resume/src/backend/updates/RecoverySource.ts
- plugins/session-auto-resume/README.md
- tests/integration/frontend/run-updates.test.ts
- tests/integration/frontend/live-phase2.test.ts
- tests/integration/server/session-auto-resume-plugin.test.ts
- tests/unit/structure/persistent-connections.test.ts
- workdocs/user-guide/auto-resume.md
- src/backend/server/AGENTS.md
- AGENTS.md
- PARITY.md
- workdocs/ai/artifacts/BUG-25-12-2026-12-workflow-and-agentic-run-streams-send-no.md
