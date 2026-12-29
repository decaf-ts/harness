# Implementer, slice 1: every run of a check is kept, and a person can run them

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 4 of the spec `pull-request-follow` is approved and in your base (`src/backend/core/task/pull-request/PullRequestFollowService.ts` exists), and with it slice 20 of the teams spec. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Each run of a check leaves a row with its result and its log, for a task or for a person. A person can run the checks of a workspace, stop them, and read the last results and the history, by routes.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. A symbol said to be "of teams N" was made by slice N of `workdocs/ai/specs/features/teams/plan.md`. Note `git rev-parse HEAD` before your first change: it is the base commit of the report.

## Read first

1. Load, as the first step: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md` and `references/persistence.md`. And `references/updates.md`, and `security-check`: these are commands of a repository.
2. `workdocs/ai/specs/features/workspace-checks-screen/plan.md`: criteria 1 to 10, doors 1 and 2, the drawing of the states.
3. `src/backend/core/task/checks/TaskChecksService.ts` and `models.ts`, `src/backend/server/controllers/workspace-checks.controller.ts` (teams 9), and where `TaskFlowService` calls `setup` and `run`.
4. `src/backend/server/services/SessionsApiService.ts` of `refactoring`, `archivedPage` (687) and `rows` (773): a list by page.
5. `src/backend/server/updates/BoardSource.ts`, `src/shared/updates.ts` (`BOARD_UPDATES`, line 60) and `src/backend/server/bootstrap.ts` (2564), where a source is registered.
6. `src/backend/core/workspace/WorkspaceRegistry.ts`: `WORKSPACE_REGISTRY_CHANNEL` (65), whose frame `{ type: "remove", workspaceId }` says that a workspace left (482); `resolveByPath` (409).
7. `src/backend/core/llm/redaction.ts`, `scrubSensitivePatterns`; `plugins/git/src/backend/workspace-gate.ts`, `listedWorktrees` (340): the first one is the main copy.

## The row (door 1), in `src/backend/core/task/checks/models.ts`

```ts
export type CheckRunResult = "running" | "pass" | "fail" | "timeout" | "stopped";

/** One run of one check: kept from its start. */
@table("harness_workspace_check_runs")
@model()
export class WorkspaceCheckRun extends Model {
  constructor(data?: ModelArg<WorkspaceCheckRun>) { super(data); }
  @pk() id!: string;
  @required() @column() workspaceId!: string;
  /** `workspace`: a person ran it in the folder of the workspace; `task`: the program, for a task. */
  @required() @column() place!: "workspace" | "task";
  @prop() @column() taskId?: string;
  @required() @column() name!: string;
  @required() @prop() command!: string;
  @required() @column() result!: CheckRunResult;
  @required() @column() startedAt!: number;
  @prop() seconds?: number;
  /** What it printed, at most 65,536 characters, the last ones. */
  @prop() log?: string;
  @prop() cut?: boolean;
}
```
No generated route: the same three places where teams 9 put `WorkspaceChecks`. Add to `NO_CONVERSATION` of `tests/unit/structure/session-owners.test.ts`: `WorkspaceCheckRun: "a run of the checks of a workspace, not of a conversation"`.

## `TaskChecksService`

```ts
export interface CheckRunView { id: string; workspaceId: string; place: "workspace" | "task"; taskId?: string; name: string; command: string; result: CheckRunResult; startedAt: number; seconds?: number; cut?: boolean }
// changed: the last argument before the contextual ones says for whom; each result gains the id of its row
run(folder: string, checks: readonly WorkspaceCheck[], context: ToolExecutionContext, record: { workspaceId: string; taskId?: string }, ...args): Promise<(CheckResult & { runId: string })[]>
setup(view: ChecksView, folder: string, context: ToolExecutionContext, record: { workspaceId: string; taskId?: string }, ...args): Promise<(CheckResult & { runId: string }) | undefined>
// new
runNow(workspaceId: string, names: readonly string[] | undefined, ...args): Promise<{ names: string[] }>
stop(workspaceId: string, ...args): Promise<{ stopped: number }>
last(workspaceId: string, ...args): Promise<CheckRunView[]>
page(workspaceId: string, query: { page?: unknown; limit?: unknown; taskId?: string }, ...args): Promise<{ rows: CheckRunView[]; total: number }>
log(workspaceId: string, runId: string, ...args): Promise<{ log: string; cut: boolean }>
recover(...args): Promise<void>
onChange(listener: (workspaceId: string) => void): () => void
useMainFolder(find: (folder: string) => Promise<string | undefined>): () => void
```
`ChecksView` gains `ownerWorkspaceId: string`, `updatedAt?: number` (of the stored row) and `running?: { names: string[]; current: string }` (only of a run of a person).

- **A run**: write the row `running` before the command starts, and the same row once more at the end, with `result`, `seconds`, `log` and `cut`. The log is what it printed, `stdout`, then `stderr` after a blank line when both have text; `scrubSensitivePatterns` first, the cut to the last 65,536 characters after it, so a cut never leaves half a secret. `cut` is also true when the subprocess says that its output was truncated. `tail` stays as teams 9 made it. A command stopped by the signal is `stopped`; one that could not start is `fail`, with the reason as its log. A failure of the store never changes a result: `log.warn`, and the check goes on. The name of the row of a setup is `setup`.
- **The thread**: `TaskFlowService` adds `run: <runId>` to the `facts` of each `check` row, setup included. Its results and its order do not change.
- **`save`**: the body may carry `updatedAt`; when it is there and is not the one of the stored row (0 with none), `TaskTransitionError` (409) "The checks changed meanwhile", and nothing is stored. The comparison and the write are one step in a queue by workspace. `updatedAt` always grows: `Math.max(Date.now(), before + 1)`.
- **`runNow`**: `view(workspaceId)`; refused with `TaskTransitionError` (409), in this order: already running, "The checks of this workspace are running"; a wrong file, "The file of the checks is wrong: <error>"; a file not approved, "The checks of the repository wait for your approval"; no check, "This workspace has no checks". A name that is not there → `TaskError` (400), `Unknown check "<name>"`. Take the workspace in a `Map` with an `AbortController` before the first `await` after the refusal, so that two at once start one; answer the names; then run them one after the other, not awaited, as `place: "workspace"`, in the folder of the workspace, with `sessionId: "checks-" + workspaceId`, which has the default mode of a new conversation, and the same `env` of teams 9. Never the setup. A failure of one does not stop the others; `stop` does.
- **`stop`**: abort; answer how many were running or waiting; 0 with none.
- **`last`**: for each check that `view` gives, and no other name, the newest row with `place` `workspace` of this workspace. Checks with none are left out.
- **`page`**: newest first, `orderBy("startedAt", DSC).thenBy("id", ASC)`, `limit` 1 to `SESSION_PAGE_MAX` (600, `src/shared/session/page.ts`: a list on screen is read again in one request), 10 when absent, `page` from 1; a value that is no such number → `TaskError` (400); after the last page, no rows and the total. Never the log.
- **`log`**: a row of another workspace, or none → `404`.
- **How many are kept**: when a run ends, the rows of the same `workspaceId`, `place` and `name` after the 20 newest are deleted, never one `running`. The place counts apart, or the runs of the tasks would take away the last one of the person.
- **`recover`**, called in `listen()` of `bootstrap.ts` right before the one of the flow, and only when that one runs (teams 13: another server may own the data root, and its runs are alive); awaited by the flow's, failures logged: every row `running` becomes `stopped`. Nothing runs.
- **A workspace leaves the list**: on the frame `remove` of `WORKSPACE_REGISTRY_CHANNEL`, `stop`, then delete its rows and its `WorkspaceChecks` row. The folder of a task leaves with no frame (teams 8), and its rows have the workspace of the task: they stay.
- **`onChange`**: after `save`, `approveFile`, the start and the end of each run, `stop`, and a removal.
- **Whose checks a folder uses**: `ownerOf(workspaceId)`: the workspace itself when it has a stored `WorkspaceChecks`; else `useMainFolder(folder)` → `resolveByPath` → that workspace when it has one; else itself. `view`, `resolve`, `save` and `approveFile` read and write the row of `ownerOf`; the file is always the one of the folder itself, so an approval holds only for the same content. **`approveFile` and `writeFile` of a copy**: when `ownerOf` is another workspace, and the file of that one is absent or has another hash, they write a row of this workspace, with `setup`, `setupMinutes` and `checks` copied from the owner and the new `approvedFileHash`; the row of the owner does not change, or every task there would stop. The same hash in both → the row of the owner. This serves a conversation in a copy of the repository, whose folder is a workspace of its own.

**The main copy**: `TaskDelivery` (`src/backend/core/task/delivery.ts` and its copy in `plugins/git/src/shared/contracts.ts`) gains `mainFolder?(path: string): Promise<string | undefined>`. In `GitTaskDeliveryService`: the first of `listedWorktrees`, only when `path` is itself one of the others of that list; else `undefined`. `TaskFlowService.useDelivery` gives it to `checks.useMainFolder`, and takes it back in its disposer.

## Updates (door 2)

`WORKSPACE_CHECKS_UPDATES = "WorkspaceChecks"` in `src/shared/updates.ts`. `src/backend/server/updates/WorkspaceChecksSource.ts` (new), as `BoardSource`: `check(id)` refuses with 404 a workspace that the registry does not have; `open(id, changed)` listens to `onChange` for `id` and for `ownerOf(id)`, one `changed()` for each tick. Register it in `bootstrap.ts` beside the one of the board, with its disposer.

## Routes, in `workspace-checks.controller.ts`

| Route | Answers | Refusals |
| --- | --- | --- |
| `POST :id/checks/run` `{ names?: string[] }` | `201`, `{ names }` | `403` to a limited device; `personCheck(headers)`, awaited before anything; `400` when `names` is there and is not a list of 1 to 10 texts; `404`; `409` |
| `POST :id/checks/stop` | `201`, `{ stopped }` | `403`, `404` |
| `GET :id/checks/last` | `200`, a list | `404` |
| `GET :id/checks/runs` | `200`, `{ rows, total }` | `400`, `404` |
| `GET :id/checks/runs/:runId/log` | `200`, `{ log, cut }` | `404` |
In `src/shared/remote/device-routes.ts`, `"WorkspaceChecks"` enters `DEVICE_UPDATE_SOURCES` (a closed list: an item that is not there is dropped with no error), and the three readings and `GET /workspaces/:id/checks` enter the routes, each with its reason: "read the checks of a workspace", "read the last results of the checks", "read the runs of the checks", "read what a check printed". `GET :id/checks` stops refusing a limited device; its writings go on refusing.

## Tests first

`tests/integration/core/task/task-checks-runs.test.ts` (new; real commands in a temporary folder, as `task-checks.test.ts` of teams 9): "a run is there while it runs, and has its result after"; "keeps the last 65,536 characters and says that it was cut"; "a secret is not in the log, also at the cut"; "two asks at once start one"; "runs only the names given, one after the other, never the setup"; "a file changed after its approval runs nothing"; "stop ends the present one and starts no other"; "a service made again leaves what ran as stopped and runs nothing"; "keeps 20 of each name in each place, and the runs of tasks never take away the last one of the person"; "the pages: newest first, the total, a page after the last one"; "the log of another workspace is 404"; "a workspace that leaves takes its runs, and the thread of a task stays"; "a copy of the repository uses the checks of the main one, and its own when it has them"; "approving the file of a copy leaves the one of the main copy approved"; "a store that fails does not change a result"; "two savings of what was read once keep the first and refuse the second".
`tests/integration/core/task/task-checks-flow.test.ts` (add): "the thread of a check has the id of its run". `task-checks.test.ts` and it pass with the new argument.
`tests/unit/plugins/git/task-main-folder.test.ts` (new; real git): "the main copy of a linked one, and nothing for the main one, a folder inside it and no repository".
`tests/integration/server/workspace-checks.test.ts` (add): the statuses of the five routes, with `401` and `403`; "a limited device reads and orders nothing" (it also follows the item and is told at the end of a run); "a page that follows the checks is told when a run starts and ends".

## Checks

```bash
npm --prefix plugins/git run build && npm run build
npx vitest run tests/integration/core/task tests/integration/server/workspace-checks.test.ts tests/unit/plugins/git/task-main-folder.test.ts tests/unit/structure/session-owners.test.ts tests/unit/structure/child-environment.test.ts tests/unit/structure/import-boundaries.test.ts   # all pass
grep -rnE 'from "node:child_process"' src/backend/core/task   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/checks`); `workdocs/5-HowToUse.md`, "Checks of a repository"; `plugins/git/AGENTS.md` (`mainFolder`); the list of update items of `workdocs/ai/skills/harness-plugin/references/updates.md`; doors 1 and 2 to `STATE.md`; `PARITY.md`.

## Refused

- A log in a file of the project, or in the folder of a conversation.
- Output sent while the command runs.
- Running anything that the person did not approve, or a setup in the folder of the person.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A connection or an event stream of your own, or a page that asks the server on a timer.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Code that may be taken

The behaviour comes from a repository of the owner. When the message that sends you gives a code map, its section B1 names the files and lines that may be copied and adapted, and the ones that may not. Without it, this page is enough: write it from here.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call the real `gh`.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-workspace-checks-screen-1.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, written in `workdocs/ai/specs/STATE.md` with the next free number; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
