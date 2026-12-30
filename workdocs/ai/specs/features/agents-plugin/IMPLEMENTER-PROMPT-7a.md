# Implementer, slice 7a: an agent called inside a conversation, server side

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it.
Start only when slices 1c and B11 are committed and approved. The orchestrator may open this gate in the message that dispatches this page. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.
It may run beside slices 2, 6, 3, 4 and 5.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` (C38 to C43) and `REPORT.md`. Build only this slice.
The code may have moved since 2026-12-26: query CodeGraph, or `graphify query`, before `grep`, and trust the code.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`; global ones by the Skill tool)

1. `harness-plugin`, with `references/{decorators,persistence,feature-end-to-end}.md`
2. global: `typescript`, `vitest`, `security-check`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once, for the right reason.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice in `checks.md` (C38 to C43) and its `Build` line, and the existing tests of the area that `checks.md` names. The live scenario is the test named there, on the real server; the browser is the owner's.
4. Write the report.

## What the code has today

- `src/backend/core/subagent/SubagentService.ts`: `start` opens the delegated conversation, writes `subagent/descriptor` and `subagent/child`, runs the turn and gives the answer; `continue`, `cancel`, the depth (1 by default) and the list of tasks are there. After 1c, a conversation marked with its agent runs with it, whoever starts the turn.
- `tools/builtin/subagent.delegate.tool.ts`: `subagent_spawn`, with free `model`, `systemPrompt` and `maxSteps`.
- `skills/SkillInvocationService.ts` is the pattern of a message that names something: it listens to `user/message` and writes one `developer/message` with its `source`, before the request of the turn is made.
- `GET /sessions/:id/approvals` already has the approvals of the children.

## What to build

1. `AgentCallService` (new, `src/backend/core/studio/`, key `harness-agent-calls`): the list of who can be called (call name, name, description), and the search by call name. It uses the function of `src/shared/agents` and nobody else works out a name.
2. It listens to `user/message` as the skills do. For each `@agent:<call name>` that exists, in the text of the person and only there, one `developer/message` with `source: { kind: "agent", name, agentProfileId }`: it says who was called and that the work goes by `subagent_spawn` with that `agent`, and to answer the person after it. A delegated conversation is left alone. A turn tried again does not write it twice.
3. `subagent_spawn` gains the optional argument `agent`, only while there is an agent; its description lists at most 50 with a description, in order, with the text of each on one line. With `agent`, the arguments `model`, `systemPrompt` and `maxDepth` are refused, and `maxSteps` may only be smaller: what the agent is comes from the record.
4. `SubagentStartRequest.agentProfileId`: `start` takes `runtimeOf`, marks the conversation with agent and version (door 6), stores the mode, titles it with the name of the agent and runs. Provider, reserves and limits come through the loop; nothing is copied here.
5. `subagent_fork` does not take an agent.

Traps: the description of an agent is text of a person that goes to the model: one line, cut at its limit, no `{{ }}`. The schema of the tool is read at each assembly (`definition()`), so the list has to be ready without waiting: keep it in memory and renew it when an agent changes. A name inside a file that the model read is not a call: only the message of the person counts for the mark. When the model calls by itself, the conversation that called limits everything (criterion 53).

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

Commit everything first, then the doors of the plan that this slice makes true go to `workdocs/ai/specs/STATE.md` with the next free number (or to the report, when that file has the work of another). Then write `workdocs/ai/reports/REPORT-agents-plugin-7a.md` (ignored by git): base commit and commits; each file and why; the output line of each check (C38 to C43), of `Build` and of the area; the documented symbols; the flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed.
Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/backend/core/studio/AgentCallService.ts
- src/backend/core/studio/index.ts
- src/backend/core/subagent/SubagentService.ts
- src/backend/core/subagent/types.ts
- src/backend/core/tools/builtin/subagent.delegate.tool.ts
- src/backend/core/tools/builtin/subagent.shared.ts
- src/backend/plugins/builtin/base.bundle.ts
- tests/integration/server/agent-call.test.ts
- tests/unit/core/subagent/subagent.test.ts
- tests/unit/core/subagent/subagent-continuation.test.ts
- src/backend/core/AGENTS.md
- AGENTS.md
- PARITY.md
