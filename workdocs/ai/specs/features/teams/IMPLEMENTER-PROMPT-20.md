# Implementer, slice 20: one list of tasks, documentation, the whole suite

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 0 to 19 are approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The private task list of a conversation (`team_task_*`, `team_run`) is kept by the same service as the board; the documentation says what exists; everything passes together.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `src/backend/core/team/`: `TeamTaskService.ts`, `TeamRunner.ts`, `types.ts` (`TeamTaskSnapshot`, 40), `models.ts`; `src/backend/core/tools/builtin/team.tasks.tool.ts`, `team.shared.ts`; `src/backend/plugins/builtin/base.bundle.ts`, from 1011.
2. `src/backend/core/task/TaskService.ts`: `claim`, `settle`, `release`, `setDependencies`.
3. `tests/unit/core/team`, `tests/integration/core/team`: they are the contract and do not change.

## Part 1: `TeamTaskService` keeps its face and loses its store

`TeamTaskService` stays, with the same public methods, answers, errors and events. Behind it, each row is a `Task`:

| Of the list | Of the task |
| --- | --- |
| `teamId` | `teamId` = `list:<teamId>` (the prefix keeps it apart from a real team) |
| `subject`, `description`, `writeScopes`, `revision` | `title`, `description`, `writeScopes`, `revision` |
| `id` (`1`, `2`, ...) | new field `Task.listNumber?: number`; the task keeps its own id |
| status `pending`, `in_progress`, `completed` (read the real names in `types.ts`) | `todo`, `in_progress`, `done` |
| `ownerId`, `ownerName` | `holder`, `assignee` |
| `blockedBy` | `TaskDependency` |

- Kind: a new value `list` in `TASK_KINDS`. `list`, `columns`, `graph`, the usage and the flow leave it out, as `consult`.
- `completed` straight from `in_progress`, and back when the list reopens a task: `PROGRAM_TRANSITIONS` of `TaskService` gains both for the kind `list` only. The others do not change.
- `waitForChange` and `waitForTaskCompleted` listen to `TaskService.onChange`.
- The rows of `harness_team_tasks` of before: read once at start, written as tasks with an id made from the old one (so a second start writes nothing twice), and left where they are. The model stays registered to be read; nothing writes it again.
- `TeamRunner` does not change.
If a test of `tests/unit/core/team` or `tests/integration/core/team` cannot pass without changing it, stop: `STATUS: BLOCKED - <the test and why>`.

## Part 2: the documentation says what exists

- `README.md` of the root and `workdocs/5-HowToUse.md`: a section "Orchestration": the page, a team, a request, what the person decides, the checks file, the settings. At most 60 lines.
- `AGENTS.md` of the root: module map (`task/` in the core, `board/`, `projects/`, `studio-workflows/`, `agents/`, `git/`), the default plugins, one binding decision of at most 12 lines for the teams: who decides the next step, who runs, the status line, one wake, the seam of the folder. No history.
- `workdocs/ai/project/instructions.md`: nothing, unless the owner asks.
- `workdocs/ai/skills/harness-plugin/SKILL.md`: the slots `orchestration.view` and `orchestration.conversation`, the item `Board`, how a plugin gives a `TaskDelivery`.
- `PARITY.md`: one line for each slice that left one in its report, if it is not there. `workdocs/ai/specs/STATE.md`: the eleven doors, each with its number.
- `grep -rn "no route draws\|not configured" plugins/board plugins/projects plugins/studio-workflows --include=*.md --include=*.ts --include=*.json`: each line says what is true now.

## Part 3: everything together

Run what the block below says, once. A failure that is of this feature is fixed in the place that owns it. A failure that also happens at the base of the first slice is written in the report with the command that shows it, and not fixed.
Write `workdocs/ai/specs/features/teams/VISUAL-ROUND.md`: the list of what the owner has to look at in his browser, one line each, at most 40 lines: address, what to do, what must happen. It is not proof of anything: no screen was seen.

## Tests first

`tests/integration/core/team/team-tasks-as-tasks.test.ts`: "a list of a conversation is on no board and in no graph"; "the rows of before are read once and not twice"; "two lists do not mix"; "a team with the same id as a list does not mix".

## Checks

```bash
npm run build && npm run build:plugins
npx vitest run tests/unit/core/team tests/integration/core/team tests/unit/core/subagent-tools   # all pass, none of the old ones changed
npx tsc -p tsconfig.json --noEmit && (cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)   # print nothing
npm run lint   # no error
npm run test:unit && npm run test:integration   # all pass, or the same failures as the base
npm run test:frontend   # all pass, or the same failures as the base
git diff --stat <base>..HEAD -- tests/unit/core/team tests/integration/core/team   # only the new file
```
This is the only slice that runs the whole suite. One command at a time.

## Refused

- Deleting the table of before, or a row of it.
- A screenshot, a browser, a development server.
- Writing in the documentation something that no check proves.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. This slice runs the whole suite, once, as its checks say. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-20.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
