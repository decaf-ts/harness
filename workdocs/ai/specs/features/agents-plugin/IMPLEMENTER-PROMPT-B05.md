# Implementer, slice B05: each conversation has the instructions of its folder

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it.
Start only when the server half of `conversation-menu` is committed and approved (it may change `base.bundle.ts`). The orchestrator may open this gate in the message that dispatches this page. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`.
It may run beside slices 1a, 1b, 1c, 2 and B11, `connections` and `src-ui-move`. Never beside slice 6.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` (C20 to C22) and `REPORT.md`. Build only this slice.
The code may have moved since 2026-12-26: query CodeGraph, or `graphify query`, before `grep`, and trust the code.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`; global ones by the Skill tool)

1. `harness-plugin`, with `references/{decorators,persistence,feature-end-to-end}.md`
2. global: `typescript`, `vitest`, `security-check`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once, for the right reason.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice in `checks.md` (C20 to C22) and its `Build` line, and the existing tests of the area that `checks.md` names. The live scenario is the test named there, on the real server; the browser is the owner's.
4. Write the report.

## What the code has today

- The bug: `workdocs/ai/artifacts/BUG-26-12-2026-05-*.md`. Checked again on 2026-12-26: still there.
- `src/backend/core/context/wiring.ts:135-147` loads the files once, when the server starts, and registers each as a fixed section. `src/backend/core/context/instructions.ts` (`InstructionContextLoader`) already finds, orders and cuts them for a given root and folder: the file of the user first, then from the root of the project down to the folder.
- `SystemPromptService.assemble` calls the text of a section at once, without waiting. It receives the conversation in its context.
- `base.bundle.ts:1211-1237` gives the files to `SessionInfoService` once, and beside it already has `folderOf(session)`: the workspace of the conversation, or the folder of the server.
- What the command line agents of the market do: read from the folder where the conversation works up to the root of the project, plus the file of the user. It is what this does.

## What to build

1. Reproduce first: server in folder A, conversation in a workspace B with an `AGENTS.md` of its own. See the text of A in it.
2. One function, given a conversation, answers the loaded files of its folder. The text of the prompt and the box of the session (`GET /sessions/:id/instructions`) both ask it: that is the one owner.
3. The section reads it in each assembly: let the text of a section be a promise too, awaited in `assemble`. The order of the sections and the budget of bytes stay. No cache: a file changed between two turns is read again.
4. A folder that cannot be read gives no instruction and one warning in the log, never a turn that fails.
5. Move the bug to `workdocs/ai/artifacts/.history/` in the last commit.

Traps: the prompt of an agent called in another way (command line, SDK, ACP) has no workspace: folder of the server, as today. Two conversations at once must not share a variable. `{{name}}` in the file of a person is text: `interpolate: false`, as today. A link that leaves the workspace follows the rule that `InstructionContextLoader` has. An empty section must leave no blank heading. `prompt-assembly-context.test.ts` and `prompt-snapshot.test.ts` hold the text of today: what changes there needs the reason in the report.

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

Commit everything first, then the doors of the plan that this slice makes true go to `workdocs/ai/specs/STATE.md` with the next free number (or to the report, when that file has the work of another). Then write `workdocs/ai/reports/REPORT-agents-plugin-B05.md` (ignored by git): base commit and commits; each file and why; the output line of each check (C20 to C22), of `Build` and of the area; the documented symbols; the flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed.
Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/backend/core/context/wiring.ts
- src/backend/core/context/instructions.ts
- src/backend/core/prompt/SystemPromptService.ts
- src/backend/core/info/SessionInfoService.ts
- src/backend/plugins/builtin/base.bundle.ts
- tests/integration/context/conversation-instructions.test.ts
- tests/integration/context/prompt-assembly-context.test.ts
- tests/unit/core/context/instructions.test.ts
- tests/unit/core/info/session-info.test.ts
- src/backend/core/AGENTS.md
- PARITY.md
- workdocs/ai/artifacts/BUG-26-12-2026-05-every-conversation-gets-the-instructions.md
