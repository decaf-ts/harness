# Implementer, slice 1b: reserves and limits of a turn

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it.
Nothing has to be committed before this slice: it may start now. The orchestrator may open this gate in the message that dispatches this page. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.
It may run beside any other work of the queue and beside slice 1a, which owns `src/backend/core/studio` and `src/shared/agents`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` (C14 to C17) and `REPORT.md`. Build only this slice.
The code may have moved since 2026-12-26: query CodeGraph, or `graphify query`, before `grep`, and trust the code.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`; global ones by the Skill tool)

1. `harness-plugin`, with `references/{decorators,persistence,feature-end-to-end}.md`
2. global: `typescript`, `vitest`, `security-check`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once, for the right reason.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice in `checks.md` (C14 to C17) and its `Build` line, and the existing tests of the area that `checks.md` names. The live scenario is the test named there, on the real server; the browser is the owner's.
4. Write the report.

## What the code has today

- `src/backend/core/agent/AgentLoopService.ts`: `AgentTurnOptions` (from line 107) has effort and no output limit; `streamWithFallback` (1668) uses `clientFor` for the first model (1708-1714), and `executeSelection` (1791) calls `selectProvider` for each reserve, which changes the active provider of everybody.
- `src/backend/core/ai/routing/LlmRoutingService.ts`: `chain` (313) goes primary, cheap, fallback and drops repeats; `executeWithFallback` (366) tries each one, records the exchange, and stops only for an error with `noFallback`.
- `LlmRequest.maxTokens` exists (`src/backend/core/llm/LlmService.ts:181`) and the client already takes the smallest between it and the one of the model (860).
- `BudgetedLlm` in `AgenticRunService.ts` wraps the selector: then the loop cannot ask it for a client. Slice 1c changes that file; here the loop must only be ready for it.

## What to build

1. `AgentTurnOptions` gains `reserves?: readonly { provider: string; model: string }[]` and `maxTokens?: number`, with their documentation. The limit goes in each request of the turn; when the caller already put a smaller one, the smaller stays.
2. The chain of a turn that has `reserves` is the first model and then them, in order, without repeats, through `executeWithFallback`: one optional list there in place of the roles. A turn without `reserves` behaves as today, byte by byte.
3. `executeSelection` takes a client of its own by `clientFor` and never calls `selectProvider`. This corrects the global policy too: say so in the report.
4. An abort of the turn ends the chain at once.
5. A way for a caller that counts tokens around the model to keep working with `clientFor`: an optional wrapper in the options (`wrapClient?: (client: LlmServiceLike) => LlmServiceLike`), applied to every client the turn uses. Slice 1c gives the counter of the team run through it. Add it only if a smaller way does not serve, and say which you tried.

Traps: a reserve after the first piece was shown would show the answer twice: keep what `noFallback` protects, and reset the partial text as `recordRequestHeader` does. `mock` has a path of its own (1681): two fake providers in the test have to be registered as real ones, see `tests/unit/core/ai/routing.test.ts` and `tests/integration/core/studio/agentic-run.test.ts`. The cost row takes provider and model from the answer (`usedSelection`).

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

Commit everything first, then the doors of the plan that this slice makes true go to `workdocs/ai/specs/STATE.md` with the next free number (or to the report, when that file has the work of another). Then write `workdocs/ai/reports/REPORT-agents-plugin-1b.md` (ignored by git): base commit and commits; each file and why; the output line of each check (C14 to C17), of `Build` and of the area; the documented symbols; the flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed.
Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/backend/core/agent/AgentLoopService.ts
- src/backend/core/ai/routing/LlmRoutingService.ts
- tests/integration/core/studio/agent-reserves.test.ts
- tests/unit/core/ai/routing.test.ts
- src/backend/core/AGENTS.md
- PARITY.md
