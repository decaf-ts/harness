# Implementer, slice 1: a project has folders, and its conversations count

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** The specs `teams`, `pull-request-follow` and `workspace-checks-screen` are delivered, in this order: `workdocs/ai/reports/REPORT-workspace-checks-screen-4.md` ends with `STATUS: DONE` and its commits are in your base; `grep -n "last(" src/backend/core/task/checks/TaskChecksService.ts` prints a line. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A project has more than one folder, one service answers of which project a folder is, and each call of an ordinary conversation is stored with that project.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/projects-page/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

## Read first

1. Skills, loaded before the first line of code: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/persistence.md` and `references/updates.md`. `src/backend/core/AGENTS.md`, section "Model decorator rules".
2. `src/backend/core/project/` whole (`models.ts`, `ProjectService.ts`), `src/backend/server/controllers/projects.controller.ts`.
3. `src/backend/core/cost/CostService.ts`, `ingest`; `src/backend/core/task/TaskService.ts`, `create` and `assertProjectWorkspace`; `src/backend/core/board/BoardService.ts`, `intakeProjectId`; `src/backend/core/scoping/IntegrationBindingService.ts`, line 433.
4. `src/backend/core/workspace/WorkspaceRegistry.ts`, `get` and `resolveByPath`.
5. Tests that hold what exists: `tests/integration/core/scoping/workspace-assignment.test.ts`, `tests/integration/core/board/board-service-project-attribution.test.ts`. They pass without a change.

## Facts to respect

- `ProjectService.update` writes with a merge: a field that became `undefined` comes back from the stored row. `clearWorkspace` shows the way out: `this.repo().repo.override({ mergeForUpdate: false })`. Use it in every write of this slice, `update` included.
- Today `create` and `assignWorkspace` accept a folder that another project has, and tests hold it. That stays. Only the new field `workspaceIds` of `create` and the new method refuse it.
- `Session.projectId` and `Session.workspaceId` are never both set.
- A task gives its project to the call already (`payload.projectId`). Nothing changes for it.

## What to build

**`src/backend/core/project/models.ts`**: `Project` gains

```ts
  /** The folders of the project other than the main one, which is `workspaceId`. */
  @prop()
  @list(() => String)
  workspaceIds?: string[];
```

`ProjectView.workspaceIds: string[]`: the main one first, then the others, none twice. `CreateProjectRequest.workspaceIds?: string[]`. `UpdateProjectRequest` does not take it.

**`src/backend/core/project/ProjectService.ts`**

```ts
/** Adds a folder. `409` naming the project that has it, unless `move`; then it leaves that project after it entered this one. */
addWorkspace(id: string, workspaceId: string, options?: { move?: boolean }, ...args): Promise<ProjectView>
/** Takes a folder out. The main one gives its place to the next. A folder it has not is no error. */
removeWorkspace(id: string, workspaceId: string, ...args): Promise<ProjectView>
/** Whether the folder is one of the project. */
holds(project: Pick<ProjectView, "workspaceId" | "workspaceIds">, workspaceId: string): boolean
/** The project of a scope: `projectId` when given, else the one of the folder. */
projectOf(scope: { projectId?: string; workspaceId?: string }, ...args): Promise<string | undefined>
```

- `projectOf` with a folder: exactly one project that holds it gives its id; none or more than one gives `undefined`. With none, when the folder is a linked worktree, the same question for its main checkout: read the file `<path>/.git`; when it is a file with a line `gitdir: <dir>` and `<dir>` contains `/.git/worktrees/`, the main checkout is what stands before `/.git/worktrees/` (a relative `<dir>` is resolved from the folder); `WorkspaceRegistry.resolveByPath` gives its id. Any failure of that reading gives `undefined`. Put the reading in a function `mainCheckoutOf(path: string): Promise<string | undefined>` in `src/backend/core/project/mainCheckout.ts`. It runs no program.
- `listByWorkspace`: matches with `holds`; the rest as today.
- `create`: `workspaceIds` given → each exists (`404`), none is held by another project (`409`, `The folder "<title>" belongs to the project "<name>"`), the first is the main one. With `workspaceId` too, that one is the main one.
- `assignWorkspace`: as today for the main one, and takes the same id out of `workspaceIds`.
- One change at a time: `private queue: Promise<unknown>` and `private exclusive<T>(run: () => Promise<T>): Promise<T>`, the shape of `SettingsService.exclusive` (`src/backend/server/services/SettingsService.ts`). `create`, `update`, `assignWorkspace`, `clearWorkspace`, `addWorkspace` and `removeWorkspace` run inside it, the reading of the row included.
- `onChange(listener: () => void): () => void`, copied from `TaskService.onChange`; every write that worked calls the listeners.

**Callers**: `TaskService.assertProjectWorkspace` tests `projects.holds(project, workspaceId)` when the project has a folder; `TaskService.create` and `BoardService.intakeProjectId` take the project with `projectOf({ workspaceId })`; `IntegrationBindingService` line 433 uses `holds`; `BudgetGate` (`src/backend/server/services/BudgetGate.ts`, slice 14 of `teams`) takes the project of a conversation with `projectOf`, in the place of `listByWorkspace`. `EffectiveBindingResolver` and `AgenticRunService.workspaceIdFor` go on with the main folder: no change.

**`CostService.ingest`**: with no `payload.projectId`, read the conversation (`this.sessionLog.getSession(event.sessionId)`) and ask `projectOf({ projectId: session.projectId, workspaceId: session.workspaceId })` of the service `harness-projects`. Any failure, the absence of the service included, is given to `captureError` and the call is stored with no project. The question comes after the test of the repeated event, so an event that is already stored asks nothing.

**Routes** in `projects.controller.ts`: `@Post(":id/workspaces")` with `{ workspaceId, move }`, and `@Delete(":id/workspaces/:workspaceId")`. The present `PUT` and `DELETE` of `:id/workspaces` stay. A body with no `workspaceId` is `400`, by `text(...)` of the service.

**Client** `plugins/core/src/ui/api/types.ts`: `workspaceIds: string[]` in `ProjectView`, `workspaceIds?: string[]` in `CreateProjectRequest`. `plugins/core/src/ui/api/harness-api.service.ts`: `addProjectWorkspace(id, workspaceId, move?)` and `removeProjectWorkspace(id, workspaceId)`. `src/ui/testing/harness-fixtures.ts`, `projectView`: `workspaceIds` from `workspaceId`.

## Tests first

`tests/integration/core/scoping/project-folders.test.ts` (new, `bootScopingUnit`): "a second folder is kept and the main one comes first"; "a folder of another project is refused with 409 and nothing changes"; "with move it leaves the other project"; "two folders at the same time are both kept"; "the next folder takes the place of the main one"; "an older row reads its one folder and is not written"; "a task takes any folder of its project and refuses one of another with 422"; "a cleared description stays cleared".
`tests/unit/core/project/main-checkout.test.ts` (new, real folders in a temporary directory): "finds the main checkout of a linked worktree"; "a repository, a folder with no repository and a broken file give nothing".
`tests/integration/core/cost/cost-project.test.ts` (new; the services on the RAM adapter as `support.ts` of `tests/integration/core/scoping`, plus `SessionLogService` and `CostService`): "a call of a conversation has the project of its folder"; "a linked worktree counts for the project of its main checkout"; "a folder of two projects gives no project"; "a failure of the projects keeps the call with no project".
`tests/integration/server/projects-http.test.ts` (new, booted as `tests/integration/server/cost-pages.test.ts`): "the routes of the folders answer 201, 200, 400, 404, 409 and 401".

## Checks

```bash
npx vitest run tests/integration/core/scoping tests/integration/core/board tests/integration/core/task tests/integration/core/cost tests/unit/core/project tests/unit/core/cost tests/integration/server/projects-http.test.ts tests/integration/server/cost-pages.test.ts tests/integration/server/orchestration-budget.test.ts   # all pass
grep -rn "listByWorkspace" src/backend --include=*.ts   # only ProjectService.ts and workspace.controller.ts
```

## Documentation in the same change

`src/backend/core/AGENTS.md`: `project/` answers of which project a folder is; `PARITY.md`; the doc comments of `Project` and `CostService.ingest`.

## Refused

- Writing a project over calls that are already stored.
- Asking git for the worktree.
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
2. Write `workdocs/ai/reports/REPORT-projects-page-1.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
