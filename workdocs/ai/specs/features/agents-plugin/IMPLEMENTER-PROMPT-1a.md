# Implementer, slice 1a: the record says what it does

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it.
Nothing has to be committed before this slice: it may start now. The orchestrator may open this gate in the message that dispatches this page. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.
It may run beside any other work of the queue and beside slice 1b. Slice 1b owns `src/backend/core/agent` and `src/backend/core/ai/routing`: do not touch them. Do not touch `AgenticRunService`, `workflow`, `hierarchy` nor `ToolRegistry`: they are of slice 1c.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` (C1 to C13) and `REPORT.md`. Build only this slice.
The code may have moved since 2026-12-26: query CodeGraph, or `graphify query`, before `grep`, and trust the code.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`; global ones by the Skill tool)

1. `harness-plugin`, with `references/{decorators,persistence,feature-end-to-end}.md`
2. global: `typescript`, `vitest`, `security-check`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once, for the right reason.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice in `checks.md` (C1 to C13) and its `Build` line, and the existing tests of the area that `checks.md` names. The live scenario is the test named there, on the real server; the browser is the owner's.
4. Write the report.

## What the code has today

- `src/backend/core/studio/AgentProfileService.ts` (890 lines): `create` and `update` name each field by hand, `resolveModelSelection` freezes the default model, `publish` never compares, `resolveAgent` and `loadAgentSelection` answer the draft, `testBench` streams through the active provider and sends only the persona.
- `src/backend/core/studio/models.ts`: `AgentProfile` (table `harness_agent_profiles`), `AgentProfileVersion`. `src/backend/core/studio/types.ts` repeats the fields.
- `LlmSelector.clientFor(provider, model)` (`src/backend/core/llm/LlmSelector.ts:1221`) gives a client of its own without touching the active one.
- `src/backend/server/controllers/agents.controller.ts` gets `RemoteMethodGuard` in this slice; `sessions.controller.ts`, method that writes the approval mode (about line 320), is the pattern of the check: `PERMISSION_MODE_PRESETS`, `remoteVisitorOf`, `presets.assertDeviceAllowed`, `ApprovalAccessService.verify`.
- Callers that read the answers of this service and must go on compiling and working: `AgenticRunService.ts:557` and `:1365`, `AgentHierarchyService.ts:906` and `:1126-1160`, `TaskRoutingService.ts:355` and `:449`, `WorkflowService.ts:1346-1365`.

## What to build

1. `src/shared/agents/`: the one `AgentProfile` with the fields of door 1, the types of the views, `AgentRuntime`, the limits of each field in one table, and three pure functions: the fill of an older row ("What the switch of source changes in the row"), the system text (order of criterion 5, text of `conversational` from the plan) and the call name of door 7. Nothing of `node:*`, Nest or Angular. `core/studio/models.ts` exports the class again, so that `module.ts` does not change; the copies of the fields in `core/studio/types.ts` go away.
2. `AgentProfileService`: validation from that table (`400` with the name of the field; unknown fields, `avatar` too; an older long description only when it is edited); an empty pair of provider and model is stored empty; edits of one agent one at a time, reading the row again inside; `state` and `callName` in the views.
3. `runtimeOf(id, revision?)` (door 3): the revision asked, else the published one, else the draft; an empty pair becomes the default of the application at that moment (`LlmSelector.resolveSelection`).
4. `publish` compares the two contents after the fill, never the stored hash; `restore`; `remove` refuses an agent that is in a team, with the names (ask `AgentHierarchyService` through its service key, as a lookup: no import cycle) and takes the versions with it.
5. `testBench`: always the draft, whole system text, `clientFor` of its pair, effort, output limit, and the cost under who answered. The reserves of the test come in slice 1c, by the chain that slice 1b makes: write no second one.
6. The controller: `RemoteMethodGuard`, `POST :id/versions/:revision/restore`, and the check of a wider mode in one function used by create, edit and restore: over the ceiling of a device `403`; wider than the default of the server, `ApprovalAccessService.verify`.
7. **The run of today must not change yet**: `AgenticRunService` refuses an empty model, and the workflow block would send an empty one (`??` lets `""` pass). So `get(id)`, which the callers inside the server use, and `selectionOf` answer the default of the application in place of an empty pair; the controller reads by another method, which shows the pair as it is stored. No caller changes in this slice, and slice 1c takes this away when they use `runtimeOf`.

Traps: the file adapter writes optional fields that are `undefined`: prove the round trip on it, not only in memory (`tests/integration/core/workflow/fs-support.ts` shows how). A new field on `AgentProfile` also reaches the generated catalogue: the model stays closed in `module.ts`. The routes of the device list already have create and edit of an agent: that is why the ceiling is checked here.

## Working rules

- The owner refuses excess: no option, class or file the plan does not name. He also refuses a caller that goes around the owner of a decision: here `AgentProfileService.runtimeOf` is the only one that says what an agent is when it runs.
- Others work in the same tree. Part 3 of `src-ui-move` asks for the tree alone: while it runs, do not start, and if it starts while you work, finish the commit you are in and wait. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. A file with a change that is not yours (today `PARITY.md`, `src/backend/core/AGENTS.md`, `workdocs/ai/specs/STATE.md`, among others): do not edit it, since a commit by path takes the whole file. Write in the report the exact lines it needs, for the orchestrator to apply once that work is committed. When it is a code file you cannot do without, stop at it and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start (`ps`), and wait. Between commits run only what you touched.
- Never loosen a rule of a structure test nor add to its table of pending work. After each commit that touches a plugin run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- A failure that was there before you: prove it at your base in a copy made with `mktemp -d` outside the repository (never write through a link to `node_modules`), and say it. It is not yours to fix.
- Failures are `BaseError` subclasses; never a raw `Error`, never `console.*`. Services take trailing contextual arguments and `logCtx`. State only through the decaf persistence.
- Update the documentation comments of what you touch, and give each new public symbol its own. Update `PARITY.md` and the `AGENTS.md` of each folder whose rules change.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, `rm -rf` (use `git rm`), opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`.
- The repository is public: no private name, token, path outside it, or name of a reference application in a committed file, and no recipe of a security fault: say what now holds, never how it was passed. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first, then the doors of the plan that this slice makes true go to `workdocs/ai/specs/STATE.md` with the next free number (or to the report, when that file has the work of another). Then write `workdocs/ai/reports/REPORT-agents-plugin-1a.md` (ignored by git): base commit and commits; each file and why; the output line of each check (C1 to C13), of `Build` and of the area; the documented symbols; the flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed.
Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/shared/agents/
- src/shared/index.ts
- src/backend/core/studio/AgentProfileService.ts
- src/backend/core/studio/models.ts
- src/backend/core/studio/types.ts
- src/backend/core/studio/errors.ts
- src/backend/core/studio/index.ts
- src/backend/server/controllers/agents.controller.ts
- tests/integration/core/studio/agent-runtime.test.ts
- tests/integration/core/studio/agent-profile-service.test.ts
- tests/integration/core/studio/agent-profile-security.test.ts
- tests/integration/core/studio/agent-profile-model-guard.test.ts
- tests/integration/server/agent-profile-model-default.test.ts
- src/backend/core/AGENTS.md
- PARITY.md
