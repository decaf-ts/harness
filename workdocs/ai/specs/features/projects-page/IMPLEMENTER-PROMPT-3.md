# Implementer, slice 3: the numbers of the projects

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 2 of this spec and slice 1 of `workspace-checks-screen` are approved and in your base (`TaskChecksService.last` and `onChange` exist). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** One reading gives the page every number it shows, added up by the server; another gives the tasks of all projects by page; another gives one project.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/projects-page/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

## Read first

1. Skills, loaded before the first line of code: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/persistence.md` and `references/updates.md`. `src/backend/core/AGENTS.md`, section "Model decorator rules".
2. `src/backend/core/cost/CostService.ts`, `groups` and `page`; `src/backend/core/cost/days.ts`, `localDay`.
3. `src/backend/server/services/BudgetService.ts`, `get`; `src/backend/server/models/budget.model.ts`.
4. `src/backend/core/task/TaskService.ts`, `list` and `view`; `types.ts`, `TaskWaiting`.
5. `src/backend/core/task/checks/TaskChecksService.ts`, `last`, `CheckRunView` and `onChange` (slice 1 of `workspace-checks-screen`).
6. `src/shared/remote/device-routes.ts`, the lines of `/tasks` and `/ai/cost`; `tests/integration/server/remote-device-routes.test.ts`.

## What to build

**`Project`** gains `billingCode?: string` (`@prop()`, at most 60 characters), in `ProjectView`, `CreateProjectRequest` and `UpdateProjectRequest`, there and in `plugins/core/src/ui/api/types.ts`; an empty text takes it out.

**`src/shared/projects.ts`** (new, exported by `src/shared/index.ts`):

```ts
export type ProjectHealth = "healthy" | "attention" | "paused" | "archived";
export type ProjectHealthReason = "blocked" | "waiting" | "checks" | "budget" | "no-folder";
export interface ProjectMoney { amount: number; currency: string }
export interface ProjectLine {
  id: string; name: string; key: string; description?: string; billingCode?: string;
  pinned: boolean; pausedAt?: number; archivedAt?: number;
  /** Folders that are registered. */
  folders: number;
  /** Folder shown under the name: the last part of the path of the main one. */
  folder?: string;
  openTasks: number; running: number; blocked: number; waiting: number;
  /** Checks of its folders whose last run failed or took too long. */
  failedChecks: number;
  /** Profile ids with an open task, the ones at work first. */
  agents: { id: string; name: string; open: number; running: number }[];
  topAgent?: string;
  lastRunAt?: number;
  spend: ProjectMoney[]; priceUnknown: boolean;
  budget?: { limit: number; spent: number; currency: string; state: "ok" | "warning" | "hard-stop" };
  health: ProjectHealth; reasons: ProjectHealthReason[];
}
export interface ProjectsOverview {
  totals: {
    active: number; paused: number; archived: number;
    openTasks: number; running: number; blocked: number;
    /** The total of the view `attention` of the tasks, with no project chosen. */
    attention: number;
    spend: ProjectMoney[]; priceUnknown: boolean;
    /** What is left of the budgets, one amount for each currency. */
    budgetLeft: ProjectMoney[]; budgeted: number;
  };
  projects: ProjectLine[];
}
export interface ProjectDetail extends ProjectLine {
  branch?: string;
  folderList: { id: string; title: string; path?: string; main: boolean; missing: boolean }[];
  tasks: ProjectTaskRow[];
  conversations: { id: string; title: string; folderId: string; updatedAt: number; running: boolean }[];
  integrations: { provider: string }[];
}
export interface ProjectTaskRow {
  id: string; title: string; status: string; priority: string; projectId?: string; projectName?: string;
  folderId?: string; agent?: string; waiting?: { on: string; why: string }; updatedAt: number;
}
```

**`src/backend/server/services/ProjectOverviewService.ts`** (new, given in `module.ts` as `BudgetService` is):
- `overview({ days, agentId })`. Tasks: `tasks.list({})` once. Open: a status that is not `done` or `cancelled`. Running: `in_progress`. Waiting: `waiting.who === "person"`. Failed checks: `TaskChecksService.last(workspaceId)` (`harness-task-checks`), once for each registered folder of the projects that are not archived; what counts is each `CheckRunView` whose `result` is `fail` or `timeout`, added over the folders of the project. That service is the one owner: no message of a task is read for it, and nothing counts them again. A failure for one folder is `log.warn`, and that folder counts 0. Spend: `cost.groups(<first day of the month>, <today>)`, local days, one amount for each currency, `priceUnknown` when a group has `priceKnown: false`. Budget: `budget.get({ scope: "project", projectId })`, absent when its state is `unset`.
- `days` (`7`, `30`, or absent for the month; anything else `400`) and `agentId` change only `running`, `blocked`, `spend`, `topAgent` and `lastRunAt` of each line, for the table: the tasks changed in those days, of that agent, and the calls of those days, of that agent. `totals` never changes with them. `topAgent` is the name with most calls in the period, or absent. `lastRunAt` is the last call.
- Health: archived, else paused, else the reasons in the order of the type; `budget` is a state `warning` or `hard-stop`; `no-folder` is no registered folder. With a reason it is `attention`, else `healthy`.
- **What needs the person** has one rule, a pure function `needsPerson(task: TaskView): boolean` in `src/shared/projects.ts`: `blocked`, or `in_review` with `waiting?.who === "person"`. A review that waits for the checks or for the reviewer goes on by itself and is not there. `totals.attention` is the total of the view `attention` below with no project chosen: one function gives the list and the number.
- Projects: pinned first, then by name; archived ones last.
- `detail(id)`: the line, all folders (a folder that `WorkspaceRegistry.get` does not find is `missing: true` with its id as title), the 8 tasks changed last, the 8 conversations changed last with a folder of the project, no `origin` and no `taskId`, and the enabled integrations of the scope (`IntegrationBindingService.list("project", id)`).
- `taskPage({ view, projectId, page, limit })`: `open` calls `TaskService.page`. `attention` filters `tasks.list({})` in memory by `needsPerson`, without the kind `list` and, with no `projectId`, without the tasks of an archived project; it orders by `updatedAt`, the last first, then by `id`, and cuts the page: the store cannot ask for a field inside `waiting`.

**`TaskService.page(filter: { statuses: readonly TaskStatus[]; projectId?: string }, page: number, limit: number, ...args): Promise<{ rows: TaskView[]; total: number }>`**, by the paginator as `CostService.page`: `where(Condition.attr<Task>("status").in([...statuses]))`, and `projectId` when given, and `Condition.attr<Task>("kind").dif("list")` (the private lists of slice 20 of `teams`), `orderBy("updatedAt", OrderDirection.DSC).thenBy("id", OrderDirection.ASC)`. `updatedAt` needs `@column()` on the model.
`view` is `open` (`backlog`, `todo`, `in_progress`, `in_review`, `blocked`) or `attention`; another is `400`. `page` from 1; `limit` from 1 to 100, 50 when absent.

**Updates**: `src/backend/server/updates/ProjectSource.ts` (slice 2) also listens to `TaskChecksService.onChange`: a check that ends changes the health of a project.

**Routes** in `projects.controller.ts`, declared **before** `@Get(":id")`: `@Get("overview")`, `@Get("tasks")`; after it, `@Get(":id/overview")`.
**`src/shared/remote/device-routes.ts`**: `GET /projects`, `GET /projects/overview`, `GET /projects/tasks`, `GET /projects/:id`, `GET /projects/:id/overview`, each with its text. No other route of projects, and not `GET /changes`.
**Client**: `HarnessUiApi.projectsOverview({ days?, agentId? })`, `projectTasks({ view, projectId?, page, limit })`, `projectDetail(id)`; the types come from `@decaf-ts/harness/shared` and are exported again by `plugins/core/src/ui/api/types.ts`. `src/ui/testing/harness-fixtures.ts`: `projectLine(partial)`, `projectDetail(partial)`. `createHarnessApi` of `src/ui/testing` answers the three methods.

## Tests first

`tests/integration/server/projects-overview.test.ts` (new; file adapter, booted as `cost-pages.test.ts`, rows written with the repositories): "adds up tasks, folders, agents, calls and budget of each project"; "two currencies stay apart and an unknown price is said"; "a call of the last month is not in the spend of this one"; "says paused, archived and each reason of attention"; "the failing checks are the last runs of the folders, each folder read once" (`fail` and `timeout` count, `pass` and `running` do not); "a task in review by the program or by a reviewer is not in attention, and the number is the total of the list"; "the filter of days and agent changes the lines and not the totals"; "250 open tasks come by page, none repeated"; "a private list of a conversation is not there"; "one project answers its folders, tasks and conversations, and says which folder is gone"; "an unknown project is 404 and an unknown view 400"; "with a credential configured and none sent the readings are 401"; "a limited device reads the three and changes nothing".

## Checks

```bash
npm run build
npx vitest run tests/integration/server/projects-overview.test.ts tests/integration/server/projects-http.test.ts tests/integration/server/remote-device-routes.test.ts tests/integration/server/live-route-coverage.test.ts tests/integration/core/task   # all pass
```

## Documentation in the same change

`src/backend/core/AGENTS.md`; `PARITY.md`; the doc comments of the new types.

## Refused

- A second count of the failing checks, or a method for it in `TaskService`.
- Reading all calls that were ever stored.
- Adding in the browser what this reading gives.
- A row of the overview kept in a table.
- A second model, service, route or setting for something that exists. The owner of each decision is in `plan.md`.
- A connection, an event stream or a timer that asks the server for a state.
- A looser rule or a longer list in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>`, then `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product. The texts in Portuguese are only in the `pt` catalogues.
- One test run at a time. Run only the files named here, not the whole suite.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes; `npx tsc -p tsconfig.json --noEmit` and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` print nothing; `npx eslint <the files you changed>` prints no error.
2. Write `workdocs/ai/reports/REPORT-projects-page-3.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
