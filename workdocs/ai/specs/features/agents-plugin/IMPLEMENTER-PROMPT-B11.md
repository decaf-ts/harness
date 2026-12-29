# Implementer, slice B11: a run works in the folder of its workspace

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it.
Start only when the server half of `conversation-menu` is committed and approved (it changes `SessionLogService.ts`), and `workdocs/ai/specs/features/connections/REVIEW.md` has `APPROVED` for step 4 (it changes `AgenticRunService.ts`). The orchestrator may open this gate in the message that dispatches this page. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.
It may run beside slices 1a, 1b and B05, step 5 of `connections` and the parts of `src-ui-move`. Never beside slice 1c.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` (C18 to C19) and `REPORT.md`. Build only this slice.
The code may have moved since 2026-12-26: query CodeGraph, or `graphify query`, before `grep`, and trust the code.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`; global ones by the Skill tool)

1. `harness-plugin`, with `references/{decorators,persistence,feature-end-to-end}.md`
2. global: `typescript`, `vitest`, `security-check`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once, for the right reason.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice in `checks.md` (C18 to C19) and its `Build` line, and the existing tests of the area that `checks.md` names. The live scenario is the test named there, on the real server; the browser is the owner's.
4. Write the report.

## What the code has today

- The bug: `workdocs/ai/artifacts/BUG-26-12-2026-11-*.md`. Checked again on 2026-12-26: still there.
- `ToolRegistry.sessionWorkspaceRoot` uses the workspace of the conversation, and the folder of the server when it has none.
- `AgenticRunService.start` (588) creates the conversation of the run without the workspace that was asked; `delegate` (1103) and `SubagentService.start` (311) create the delegated one without it too.
- `SessionLogService.persistSession` is the one place where every conversation is born, and already looks at the parent for `deviceOrigin`.
- `DELEGATED_SESSION_ORIGINS` names the delegated origins; a fork and a rewind are not in it.

## What to build

1. Reproduce first: a test with a workspace other than the folder of the server and a tool that writes a file, for a team run (root and child) and for `subagent_spawn`. See it fail.
2. `persistSession`: a conversation of a delegated origin with no workspace of its own takes the one of its parent. One place, so that the workflow agents get it too.
3. `AgenticRunService.start`: asks `WorkspaceRegistry.requireRoot` for the workspace that was asked, before anything is created (unknown is `404`), and gives it to the conversation of the run. A project with a workspace of its own gives that one when only the project was sent, if the code already has that answer; do not build it.
4. A run with no workspace at all stays as every conversation with none: the folder of the server. Flag it.
5. `git mv` the bug to `workdocs/ai/artifacts/.history/` in the last commit when git already follows it; otherwise move it and add it there.

Traps: the parent may be a conversation of the first write, with no row yet. A sandbox rule reads the same root: run `tests/unit/core/tools/fs-sandbox.test.ts` and `tests/unit/core/subagent`. A device lineage has to stay as it is.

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

Commit everything first, then the doors of the plan that this slice makes true go to `workdocs/ai/specs/STATE.md` with the next free number (or to the report, when that file has the work of another). Then write `workdocs/ai/reports/REPORT-agents-plugin-B11.md` (ignored by git): base commit and commits; each file and why; the output line of each check (C18 to C19), of `Build` and of the area; the documented symbols; the flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed.
Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/backend/core/session/SessionLogService.ts
- src/backend/core/agentic/AgenticRunService.ts
- tests/integration/core/studio/run-folder.test.ts
- tests/integration/core/studio/agentic-run.test.ts
- src/backend/core/AGENTS.md
- PARITY.md
- workdocs/ai/artifacts/BUG-26-12-2026-11-a-team-run-works-in-the-folder-where-the.md
