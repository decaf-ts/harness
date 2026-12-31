# Implementer, slice 1c: the callers use one answer, and it holds

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it.
Start only when slices 1a, 1b and B11 are committed and `REVIEW.md` of this folder has `APPROVED` for them. The orchestrator may open this gate in the message that dispatches this page. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.
It may run beside slices B05 and 2, `connections` 5 and 6 and `src-ui-move`. Nobody else may be changing `ToolRegistry.ts`, `AgenticRunService.ts`, `WorkflowService.ts` or `SessionLogService.ts`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` (C23 to C31) and `REPORT.md`. Build only this slice.
The code may have moved since 2026-12-26: query CodeGraph, or `graphify query`, before `grep`, and trust the code.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`; global ones by the Skill tool)

1. `harness-plugin`, with `references/{decorators,persistence,feature-end-to-end}.md`
2. global: `typescript`, `vitest`, `security-check`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once, for the right reason.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice in `checks.md` (C23 to C31) and its `Build` line, and the existing tests of the area that `checks.md` names. The live scenario is the test named there, on the real server; the browser is the owner's.
4. Write the report.

## What the code has today

- `AgenticRunService.ts`: `toChildResolution` (203), `composeSystemPrompt` (218), `runAgent` (981) with `BudgetedLlm`, `hierarchyResolution` (1288), `resolveChildren` (1323). `AgentHierarchyService.expand` (about 1126) copies the fields of the draft.
- `workflow/executor.ts:606-661`: the block sends the persona and the model to the active provider, whatever provider it writes in the cost row.
- `ToolRegistry.runOne` turns an alias into its name before the guards; `ConcurrencyLimits` (`tools/Tool.ts:110`) is what the loop gives for each batch.
- `PermissionPresetService.effective` already keeps a delegated conversation from being wider than its parent; `selectBy` stores the mode.
- `SkillCatalogPublisher.ensureInitial` publishes the catalogue of a conversation; `tools/builtin/skill.tool.ts` loads one.
- `plugins/memory/src/backend/bundle.ts` (from 270) adds its sections in `agent/pre-step`, whose data has the conversation and the agent.
- A turn is started by many: `SessionsApiService`, `GoalRoundDriverService`, `ScheduleService`, `SubagentService`, the restart plugin, the webhook, the SDK and ACP.

## What to build

1. Door 6: `Session.agentProfileId` and `agentRevision`, written by `createSession` and never changed.
2. One place in `AgentLoopService`, at the start of a turn: when the conversation has an agent, take `runtimeOf` of it and fill what the options of the turn do not say; the list of tools, the skills, the mode and the limits always come from it. An agent that is gone refuses the turn with its reason. This is criterion 51: no caller repeats it.
3. Tools: the names of the turn are worked out once (`all`, `except`, `only`, without the ones of delegation but the one of the run) and go to the prompt **and** to `ConcurrencyLimits`; `ToolRegistry.runOne` refuses a call outside them after the alias is resolved and before the guards, with a failed `tool/result`. A turn with no list is as today.
4. Skills: the catalogue and the tool `skill` ask the same list. The tool `skill` is offered when skills were chosen, also with `only`.
5. Mode: stored for the conversation of the agent before its first turn. Memory: the data of `agent/pre-step` says that memory is off, and the memory plugin adds nothing; its tools leave the list of the turn.
6. Callers: the team run (root and child), the workflow block and the task use `runtimeOf`; the version is taken when the run starts and kept. `AgentHierarchyNode` goes on being the place. The provider goes through `clientFor`, with the counter of tokens of the run still counting every client. The output limit follows criterion 8, and `AgenticRunService.initialize` gains `maxOutputTokens`, clamped as the others: slice 2 gives it the setting. The workflow block and the test take the reserves by the chain of slice 1b, never by a second one, and the test says which model answered. Remove what no caller uses any more (`resolveAgent`, `loadAgentSelection`, `preload`, the default filled in by `get`) with its tests, and say it.

7. Criterion 63: a program of this computer runs its own tools, and the list of the turn does not reach it (`plugins/providers/src/cli/backend/CliDriver.ts` and `permission.ts` take a mode, never a list). When the agent has a chosen list of tools or of skills, the loop refuses the turn with its reason before the program starts, and skips such a reserve. Find how the core knows such a provider; if nothing says it, one field in its description, set by the plugin of the providers. Flag it.

Traps: the tool of delegation is registered during the turn, for that run only: put it in the list after it exists. `WorkflowAgentSelection` is synchronous in the executor: load it before the run. A graph of tests uses `agentic-run.test.ts` as the pin of the run: it changes only where a criterion says so. Never write in a committed file how a limit could be passed before.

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

Commit everything first, then the doors of the plan that this slice makes true go to `workdocs/ai/specs/STATE.md` with the next free number (or to the report, when that file has the work of another). Then write `workdocs/ai/reports/REPORT-agents-plugin-1c.md` (ignored by git): base commit and commits; each file and why; the output line of each check (C23 to C31), of `Build` and of the area; the documented symbols; the flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed.
Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/shared/session/models.ts
- src/backend/core/session/SessionLogService.ts
- src/backend/core/agent/AgentLoopService.ts
- src/backend/core/tools/Tool.ts
- src/backend/core/tools/ToolRegistry.ts
- src/backend/core/tools/builtin/skill.tool.ts
- src/backend/core/skills/SkillCatalogPublisher.ts
- src/backend/core/agentic/AgenticRunService.ts
- src/backend/core/agentic/types.ts
- src/backend/core/hierarchy/AgentHierarchyService.ts
- src/backend/core/hierarchy/types.ts
- src/backend/core/workflow/WorkflowService.ts
- src/backend/core/workflow/executor.ts
- src/backend/core/workflow/types.ts
- src/backend/core/task/TaskRoutingService.ts
- src/backend/core/studio/AgentProfileService.ts
- plugins/memory/src/backend/bundle.ts
- tests/integration/core/studio/agent-callers.test.ts
- tests/integration/core/studio/agentic-run.test.ts
- tests/integration/core/workflow/workflow-service.test.ts
- src/backend/core/AGENTS.md
- plugins/memory/README.md
- PARITY.md
