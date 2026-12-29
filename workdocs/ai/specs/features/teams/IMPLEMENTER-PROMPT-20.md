# Implementer, slice 20: one list of tasks, documentation, the whole suite

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 0 to 18, with 4B, 4C, 5W, 5B, 13B, 15B, 16B and 18B, are approved and merged in your base, and slice 19 is too, or its report ends with `STATUS: BLOCKED` because the program of this computer does not call the tools (then the documentation of part 2 says that an agent on that program does not take part in a team). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The private task list of a conversation (`team_task_*`, `team_run`) is kept by the same service as the board; the documentation says what exists; everything passes together.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `src/backend/core/team/`: `TeamTaskService.ts` whole, `models.ts` (`toSnapshot`, `fromSnapshot`, `taskStorageKey`), `types.ts` (`TeamTaskSnapshot`), `TeamRunner.ts`; `src/backend/core/tools/builtin/team.tasks.tool.ts`; `src/backend/plugins/builtin/base.bundle.ts`, where `new TeamTaskService()` is.
2. `src/backend/core/task/TaskService.ts`: `enqueue`, `write`, `list`, `columns`, `graph`; `models.ts`, `Task`; the kind `consult` of slice 18, which is left out of the board in the way this slice needs.
3. `tests/unit/core/team/task-dag.test.ts`, `tests/integration/core/team/task-dag-run.test.ts`: they are the contract and do not change. Three things they ask for decide the design: the ids are texts (`A`, `old-1`, `task-1`), each test has an adapter of its own that is not the present one, and a row of before is written **after** the service started and must still be seen.

## Part 1: `TeamTaskService` keeps its face and its rules, and loses its store

Everything in `TeamTaskService` stays: the public methods, `applyAction` and who may do what, the revisions, the errors, the queue by team, those who wait (`waitForChange`, `waitForTaskCompleted`, `latest`), the table of events `harness_team_task_events` and the channel. **Only where a row is read and written changes**: `loadTasks`, `persistCreate`, `persistUpdate` and the two readings inside `requireTask`. `existingStorageKey` goes away. `TeamRunner` and the tools do not change.

**A row of a list is a `Task`**, always written whole:

| Of the list (`TeamTaskSnapshot`) | Of the task |
| --- | --- |
| - | `kind: "list"`, a new value of `TASK_KINDS`; `source: "local"`, `priority: "medium"`, `order: 0` |
| `teamId` | `teamId` = `list:<teamId>`: the prefix keeps it apart from a real team |
| `id` and `blockedBy` | the new field `Task.list?: { id: string; needs: string[] }` (`@prop()` alone, as `waiting`): the ids of the list, never those of tasks. A list has no `TaskDependency`: its needs would be a second write, and a stop between the two would leave half a change |
| - | the id of the task: `list-` and the SHA-1 of `<teamId>+<id>`, always the same for one row |
| `subject`, `description`, `writeScopes`, `revision`, `createdAt`, `updatedAt` | `title`, `description`, `writeScopes`, `revision`, `createdAt`, `updatedAt`, as they are: the service of the list counts the revisions |
| status `pending`, `in_progress`, `completed`, `deleted` | `todo`, `in_progress`, `done`, `cancelled` |
| `ownerId`, `ownerName` | `holder`, `assignee`. A `completed` row keeps them: who reopens it is checked against its owner |

Two functions in `src/backend/core/team/models.ts`, `taskOf(snapshot): Task` and `snapshotOf(task: Task): TeamTaskSnapshot`, are the only place that knows this table.

**`TaskService`** gains three members, and its rules about status, holder and waiting do not look at the kind `list`:
```ts
/** The same service over the adapter with this alias; a list of a conversation uses the one of the session log. */
static over(alias: string): TaskService
/** Every row of the kind `list`, ended ones included; of one team when it is given. */
listRows(teamId?: string, ...args: MaybeContextualArg<any>): Promise<Task[]>
/** Creates or replaces one row of the kind `list`, whole and as given; any other kind is a `TaskError` (400). */
putListRow(row: Task, ...args: MaybeContextualArg<any>): Promise<Task>
```
- `over` makes a new `TaskService` whose three stores are bound to `Repository.forModel(<model>, alias)`. The class that binds them is `AdapterBoundModelService`, today private in `TeamTaskService.ts`: move it to `src/backend/core/persistence/AdapterBoundModelService.ts` and import it in both. In the server that adapter is the one of the board, so the table is the same one.
- `putListRow` runs inside `enqueue` and writes by the private `write`, or creates.
- `list()`, `columns` and `graph` leave `list` out as they do `consult`, unless `list` is asked with `kinds`: so the board, the graph, `next`, `recover`, the wake and the usage never see one. What slice 18 refuses for a `consult` (`start`, `retry`, `approve`, `requestChanges`, `message`, `move`, `stop`, `review`, `note`), and `cancel` also, is refused for a `list` with `409` "This row is of the list of a conversation".

**The rows of before**, in `harness_team_tasks`: nothing moves them at the start. Each reading of a list takes the rows of the kind `list`, and then the old rows of that team (`toSnapshot`) whose id is not among them. The first change of an old row writes it as a task, with its next revision, and from then on the task wins, also when it is `deleted`. The old table is only read: nothing writes, moves or deletes a row of it. The model `TeamTask` stays.
When a team is not given, `requireTask` looks in all of them in the same way, and answers the same errors.

If a test of `tests/unit/core/team` or `tests/integration/core/team` cannot pass without changing it, stop: `STATUS: BLOCKED - <the test and why>`.

## Part 2: the documentation says what exists

- `README.md` of the root and `workdocs/5-HowToUse.md`: a section "Orchestration": the page, a team, a request, what the person decides, how he stops an agent and starts it again, the notes and the times of the checks, the phases and the instructions, the checks file, `.worktreeinclude`, the settings. At most 80 lines.
- `AGENTS.md` of the root: module map (`task/` in the core, `board/`, `projects/`, `studio-workflows/`, `agents/`, `git/`), the default plugins, one binding decision of at most 12 lines for the teams: who decides the next step, who runs, the status line, one wake, the seam of the folder. No history.
- `workdocs/ai/project/instructions.md`: nothing, unless the owner asks.
- `src/backend/core/AGENTS.md`: `team/`, whose rows are tasks of the kind `list`.
- `workdocs/ai/skills/harness-plugin/SKILL.md`: the slots `orchestration.view` and `orchestration.conversation`, the item `Board`, how a plugin gives a `TaskDelivery`.
- When the report of slice 19 says that the line of the notes was left for here, do it: `teamTurn.ts`, one test, as slice 19 describes it.
- `PARITY.md`: one line for each slice, if it is not there: the one its report in `workdocs/ai/reports/` gives, else one made from its commits. `workdocs/ai/specs/STATE.md`: the twelve doors, each with its number.
- `grep -rnE "no route|not drawn|nobody draws|no slot" plugins/board plugins/projects plugins/studio-workflows AGENTS.md --include=*.md --include=*.ts --exclude-dir=node_modules --exclude-dir=lib`: each line that speaks of a screen says what is true now. A line about something else stays.

## Part 3: everything together

Run what the block below says, once. A suite takes longer than one command may: run each in the background with its output in a file outside the repository (`mktemp`), wait for it to end, and read the file. Never two at once, and none a second time for a failure: a file that failed is run alone.

For each file that fails also alone:
- it is of this feature when it, or a file it imports, is in the list of what these slices changed, `git diff --name-only $(git merge-base HEAD refactoring)..HEAD` (what came from `refactoring` with a merge is not in it) → fix it in the place that owns the fault, never in the test;
- none of them is there → it is not of this feature. Do not fix it, and do not try to run the base: there is no second checkout here, and you may not make one. Write in the report the file, the name of the test, the first line of the error, and the empty answer of that comparison.
- you cannot tell → the same as the second, with "not sure". The status is still `DONE`, and the orchestrator decides.

Write `workdocs/ai/specs/features/teams/VISUAL-ROUND.md`: the list of what the owner has to look at in his browser, one line each, at most 60 lines: address, the image of `workdocs/ui-ux-proposal/images` that is its base, what to do, what must happen; and, from the maps of the reports, each part that says `differs`. It is not proof of anything: no screen was seen.

## Tests first

`tests/integration/core/team/team-tasks-as-tasks.test.ts`: "a list of a conversation is on no board and in no graph"; "the rows of before show once, before and after they change, and also when the service starts again"; "a row of before that was deleted does not come back"; "a finished row keeps its owner, who may reopen it"; "two lists do not mix"; "a team with the same id as a list does not mix"; "a card cannot be made with the kind of a list" (`POST /tasks`, `400`, in `tests/integration/server/orchestration-board.test.ts`); "a row of a list is not started nor approved".

## Checks

```bash
npm run build && npm run build:plugins
npx vitest run tests/unit/core/team tests/integration/core/team tests/unit/core/tools/builtin/team.shared.test.ts tests/integration/core/task tests/integration/core/board tests/unit/structure/session-owners.test.ts   # all pass, none of the old ones changed
grep -cE "\.tasks\(\)\.update\(" src/backend/core/task/TaskService.ts   # 1: one private method writes
npx tsc -p tsconfig.json --noEmit && (cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)   # print nothing
npm run lint   # no error in a file of the list of part 3
npm run test:unit   # all pass, or only failures that are not of this feature
npm run test:integration   # the same; run it also when the one before failed
npm run test:frontend   # the same
git diff --stat <base>..HEAD -- tests/unit/core/team tests/integration/core/team   # only the new file
```
This is the only slice that runs the whole suite. One command at a time.

## Refused

- Deleting the table of before, or a row of it.
- A screenshot, a browser, a development server.
- Writing in the documentation something that no check proves.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference: this slice has none to take. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state. The one check of the running tasks is the `setTimeout` of slice 13B, which reads memory.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine, private repository or reference product, no recipe of a security fault.
- One test run at a time. This slice runs the whole suite, once, as its checks say. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-20.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
