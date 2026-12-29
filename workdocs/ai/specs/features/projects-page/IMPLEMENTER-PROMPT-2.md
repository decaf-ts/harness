# Implementer, slice 2: pause, archive, pin, and who did it

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 1 is approved and in your base (`workdocs/ai/reports/REPORT-projects-page-1.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A project that is paused or archived starts nothing; the work that was stopped with it starts again when it is resumed; and each change says who made it and when.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/projects-page/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

## Read first

1. Skills, loaded before the first line of code: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/persistence.md` and `references/updates.md`. `src/backend/core/AGENTS.md`, section "Model decorator rules".
2. `src/backend/core/project/ProjectService.ts`, as slice 1 left it.
3. `src/backend/server/services/BudgetGate.ts` and `PROVIDER_CALL_CHANNEL` of `src/backend/core/agent/AgentLoopService.ts` (slice 14 of `teams`): the listener here is made as that one.
4. `src/backend/plugins/builtin/base.bundle.ts`, line 999, where a listener of the core is registered inside `ctx.effect`.
5. `src/backend/core/task/TaskFlowService.ts`: `TaskFlowDependencies`, `startNow`, `assignNow`, `retryNow`, `message`, `tellNow`, `heldOf`, `activityOf`, `next`, `moveNow`; `workdocs/ai/specs/features/teams/IMPLEMENTER-PROMPT-5B.md`, "What a stopped agent hears".
6. `src/backend/core/agentic/AgenticRunService.ts`, `start`; `src/backend/core/workflow/WorkflowService.ts`, `run`; `src/backend/server/services/SessionsApiService.ts`, `sendMessage`.
7. `src/backend/server/updates/BoardSource.ts` and `src/backend/server/bootstrap.ts`, where `BoardSource` and `TaskFlowService` are initialized; `src/backend/server/module.ts`, the two lists where `CostRow` stands, and `cost.controller.ts`, `expose("never")(CostRow)`.
8. `plugins/audit/src/services/AuditProjectionService.ts`, `attach` and `draftFromGoalChanged`.

## Facts to respect

- `agent/pre-step` is not the place of the gate: it runs before the message is stored, and another plugin may end its chain. `PROVIDER_CALL_CHANNEL` runs before each call of a provider, with the message already stored, and a listener that throws ends the turn as failed with no reserve tried.
- `TaskFlowService.next` starts only a task that has needs. A task with none starts by `start`.
- `move(id, "todo")` on a task at work cancels its run, and a later `start` continues the same conversation.

## What to build

**Fields** of `Project` (`models.ts`), all `@prop()` and optional: `pinned?: boolean`, `pausedAt?: number`, `archivedAt?: number`, `stoppedTaskIds?: string[]` (`@list(() => String)`). `ProjectView` gains the first three. `UpdateProjectRequest` gains `pinned?: boolean`.

**`ProjectService`**

```ts
export interface ProjectStop { projectId: string; name: string; reason: "paused" | "archived" }
/** Whether the project of this scope starts nothing now. */
stopped(scope: { projectId?: string; workspaceId?: string }, ...args): Promise<ProjectStop | undefined>
/** The ids of every project that starts nothing now. */
stoppedIds(...args): Promise<Set<string>>
/** Stores the pause and the tasks it stops, added to the ones it already had. Paused already: keeps the date. */
pause(id: string, stoppedTaskIds: readonly string[], ...args): Promise<ProjectView>
/** Takes the pause away and answers the tasks it had stopped, which stay stored until `forgetStopped`. Archived: `TaskError` 409 "This project is archived. Restore it first." */
resume(id: string, ...args): Promise<{ project: ProjectView; stoppedTaskIds: string[] }>
forgetStopped(id: string, ...args): Promise<void>
archive(id: string, ...args): Promise<ProjectView>
restore(id: string, ...args): Promise<ProjectView>
```

`src/backend/core/project/errors.ts` (new): `ProjectPausedError extends HarnessError`, code `409`, built from a `ProjectStop`: "This project is paused. Resume it in Projects." or "This project is archived. Restore it in Projects.".

**`src/backend/core/project/projectAdmission.ts`** (new): `registerProjectAdmission(bus, { projects, sessions }): () => void`, a `parallel` listener of `PROVIDER_CALL_CHANNEL`, registered in `base.bundle.ts` inside `ctx.effect` beside the one of the archive, with `Service.get<ProjectService>("harness-projects")`. It acts only on the first call of a turn (it keeps the last `turnId` seen for each conversation) of a conversation with no `taskId`, no `orchestration`, and no delegated `origin` (`DELEGATED_SESSION_ORIGINS` of `src/shared/session/models.ts`), with a parent or without: the `agent` block of a workflow has the origin `agentic` and no parent (slice 18B of `teams`). A stopped scope throws `ProjectPausedError`. A failure of the reading is `log.warn`, and the call goes on.

**`SessionsApiService.sendMessage`**: right after `this.shown(await this.sessions.getSession(...))`, `const stop = await this.projects().stopped({ projectId: session.projectId, workspaceId: session.workspaceId }, ...args)`; with a stop and no `session.taskId`, throw `ProjectPausedError`. The composer keeps the text on a refused request, as it does for any refusal of this route.

**`TaskFlowService`**: `TaskFlowDependencies` gains `projects?: Pick<ProjectService, "stopped" | "stoppedIds">`.
- One private method, `refusedByProject(task, order)`, is the only place that asks, and only for a task that is not at work. At work is `in_progress`, `in_review`, or any status with `waiting.who` `program` (its folder or its checks): such a task goes on. For one in `todo`, `backlog` or `blocked`: the project of the task is stopped → an order of a person throws `TaskTransitionError` (409) with the text of `ProjectPausedError`; for the program it answers `true`, and the caller answers the task as it is, with nothing written.
- It is asked first, before any write and any row of the thread, in: `startNow`, `assignNow` for an agent, `retryNow`, `message`, and the private `tellNow` (there only for the program and for another agent: nothing is delivered, the row stays with `facts: { held }`, and the answer is `held`, as slice 5B of `teams` does for an agent that the person stopped).
- `next`: a candidate whose `projectId` is in `stoppedIds()` is left out. `stoppedIds` is read once for each `next`.
- New public method `startReady(projectId?: string, ...args): Promise<void>`: calls `next`; with a project, first, for each `blocked` task of it with no `stoppedBy` and `heldOf` above 0, tells what waited, in its order, by the path of slice 5B of `teams`.

**`AgenticRunService.start`** with no `taskId`, no `parentSessionId` and no `block` (the field of slice 18B of `teams`), **`WorkflowService.run`**, and **`WorkflowService.resume`** before its claim: a stopped scope (`projectId`, `workspaceId` of the request; `projectId` of the workflow) throws `ProjectPausedError` before anything is written. A workflow at work goes on to its end, its `agent` blocks included; one that waits for an answer of a person goes on waiting, and takes the answer after the project is resumed.

**`src/backend/core/changes/`** (new): `ChangeRecord` in `models.ts`, `@table("harness_changes")`: `@pk() id`, `@required() @column() at: number`, `@required() @prop() by`, `@required() @column() subject`, `@required() @column() subjectId`, `@required() @prop() action`, `@prop() before?: Record<string, unknown>`, `@prop() after?: Record<string, unknown>`. `ChangeLogService`, `@service("harness-changes")`:

```ts
record(change: { by: string; subject: "project" | "budget"; subjectId: string; action: string; before?: Record<string, unknown>; after?: Record<string, unknown> }, ...args): Promise<void>
page(filter: { subject: string; subjectId?: string }, page: number, limit: number, ...args): Promise<{ rows: ChangeRecordView[]; total: number }>
```

`record` stores the row, then dispatches `change/recorded` on the event bus with it (`emit`); a failure to store is thrown. `page` uses the paginator as `CostService.page` does: `orderBy("at", OrderDirection.DSC).thenBy("id", OrderDirection.ASC)`, a page after the last has no rows and the same total. Route `GET /changes` in `src/backend/server/controllers/changes.controller.ts`: `subject` is `project` or `budget`, else `400`; `page` from 1, 1 when absent; `limit` from 1 to 100, 10 when absent. `ChangeRecord` goes in the two lists of `module.ts` where `CostRow` stands, and `expose("never")(ChangeRecord)` in the controller.

**`src/backend/server/services/ProjectActionsService.ts`** (new, given in `module.ts` as `BudgetService` is): it takes `projects`, `tasks`, `flow`, `sessions`, `changes`, `workflows`, `profiles` and `permissions` (`harness-workflows`, the `AgentProfileService` and the `harness-permissions` that `bootstrap.ts` gives to `TaskFlowService`).
- `pause(id, { stop, by })`: the tasks at work are the ones of `tasks.list({ projectId: id })` in `in_progress` whose agent has an active run: `flow.activityOf(taskId).lastActivityAt` is there (slice 13 of `teams`); and the ones in `in_progress` with a `workflowId` and `workflows.isActive(runId)` (slice 17 of `teams`), which `activityOf` does not know. The main task of a lead has no run of its own and is never among them; its conversation is stopped below. With `stop`, `projects.pause(id, their ids)`, then `flow.move(taskId, "todo", { by: "person" })` for each, a failure logged and the others done; then, for each workflow of `workflows.list({ projectId: id })`, each row of `workflows.listRuns(<its id>)` in `running` with no `variables.taskId` → `workflows.cancelRun(runId, "project paused")`, a failure logged; then `sessions.cancelRunningTurns(sessionId, "project paused")` for each conversation with a folder of the project, no `taskId`, and `sessions.isTurnRunning(sessionId)`. Without `stop`, `projects.pause(id, [])`. Answers `{ project, stopped: { tasks, workflows, conversations } }`. In `TaskFlowService`, `moveNow` calls the private `stopRun` of slice 17 of `teams` in the place of `cancelRun`, so that a card given to a workflow stops its run too. A run `awaiting_human` is not cancelled: it spends nothing, and a cancelled run takes no answer any more.
- `resume(id, { by, approve })`: **first the question, then the writing.** With `approve`: `approveOnce` calls it at most once and keeps its answer; for each stored task that is still `todo`, with an agent → `permissions.approveAgentStart((await profiles.runtimeForRun(agentProfileId)).approvalMode, approveOnce)`, with a `workflowId` → `workflows.checkApproval(workflowId, approveOnce)`. The question is made here because such a task has a `runId` and goes on by `continueRun`, which asks nobody. What `approve` throws goes up as the answer of the route: the project stays paused and nothing is stored. An agent or a workflow that is not there any more asks nothing and fails below, by itself. Then `projects.resume`; each stored task still in `todo` with an agent or a `workflowId` → `flow.start(taskId, { by: "person", approve: approveOnce })`, a failure kept in `failed: { taskId, why }[]`; `projects.forgetStopped(id)`; `flow.startReady(id)`. Answers `{ project, started, failed }`.
- `restore`: calls the service and, when the project has no `pausedAt`, `flow.startReady(id)`: a need may have ended while it was archived.
- `archive`, `create`, `update`: call the service. Each action, these six, records a change: `action` is `create`, `update`, `pause`, `resume`, `archive` or `restore`; `before` and `after` hold only the fields that changed.
- `recover()`: called once by `bootstrap.ts` where `TaskFlowService.recover` is called, after it: each project with no `pausedAt` and with `stoppedTaskIds` finishes its resume, with `{ by: "program" }` and no `approve`: the person was asked before the resume was stored.
`by` is `person`, or `device:` and the `label` of `remoteVisitorOf({ headers })`.

**Routes** of `projects.controller.ts`: `create` and `update` go through `ProjectActionsService`; new `@Post(":id/pause")` `{ stop?: boolean }`, `@Post(":id/resume")` with `personCheck(headers)`, `@Post(":id/archive")`, `@Post(":id/restore")`.

**Updates**: `PROJECT_UPDATES = "Project"` in `src/shared/updates.ts`; `src/backend/server/updates/ProjectSource.ts`, the shape of `BoardSource` with `ProjectService.onChange` and no notices; registered and undone in `bootstrap.ts` beside it.

**Audit plugin**: channel `change/recorded` in `attach`, with a function `draftFromChange`: `category` is the new value `change` of `AuditCategory`, `action` `<subject>/<action>`, `summary` `<subject> <action>`, `actor` is `by`, `refId` is `subjectId`, `details` the names of the changed fields and never their values.

**Client**: `pinned?`, `pausedAt?`, `archivedAt?` in `ProjectView`, `pinned?` in `UpdateProjectRequest`; `HarnessUiApi`: `pauseProject(id, stop)`, `resumeProject(id, approval?: HarnessApprovalHeaders)`, `archiveProject(id)`, `restoreProject(id)`, `changes(subject, subjectId, page, limit)`.

## Tests first

`tests/integration/core/project/project-pause.test.ts` (new; the services as `tests/integration/core/task/support.ts`): "a person's message in a paused project is refused and no model is called"; "a turn of a goal calls no model and what was written stays"; "a schedule keeps its message and calls no model"; "a task in todo does not start and a person is told why"; "a task at work goes on to its review"; "a message of a person to a blocked task is refused, and one of an agent waits and is told after the resume"; "a wake of the lead passes and starts no new task"; "a team run and a workflow are refused with 409"; "a workflow at work goes on to its end after the pause" (with an `agent` block after the pause); "an answer to a workflow that waits is refused while paused and taken after"; "archived starts nothing".
`tests/integration/server/project-actions.test.ts` (new): "pause and stop puts the tasks back and resume starts them in the same conversation"; "stop ends the workflow of a card and one started by hand, and resume starts the card again" (the run of the card starts from its first block, the other does not start again); "a resume with a wide agent and no PIN is 401 and leaves the project paused" (the task has a `runId`; with the PIN it is asked once for two tasks); "a task whose need ended while the project was archived starts at the restore, with no order of a person"; "a task cancelled meanwhile is left"; "a pause asked twice stops the rest"; "a resume cut by a restart is finished at the start"; "who, when and what is kept after a restart, by page"; "a page that follows Project is told"; "a limited device gets 403"; "the routes of the actions and of the changes answer 200, 201, 400, 401, 404 and 409".
`plugins/audit/tests/integration/audit-projection.test.ts` (add): "a change of a project is an entry with no value of a field".

## Checks

```bash
npm --prefix plugins/audit run build && npm run build
npx vitest run tests/integration/core/project tests/integration/core/task tests/integration/core/scoping tests/integration/core/schedule tests/integration/core/goal tests/integration/core/workflow tests/integration/server/project-actions.test.ts tests/integration/server/projects-http.test.ts tests/integration/server/generated-routes.test.ts plugins/audit/tests   # all pass
npx vitest run tests/integration/core/studio/agent-callers.test.ts   # three times, three passes
grep -rn "pausedAt" src/backend --include=*.ts   # only src/backend/core/project and ProjectActionsService.ts
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`project/`, `changes/`); `plugins/audit/README.md`; `workdocs/ai/skills/harness-plugin/references/updates.md`, the item `Project`; `PARITY.md`.

## Refused

- A second list of paused projects, in the flow or anywhere.
- Cancelling a task because its project was paused.
- Turning the audit plugin on by default.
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
2. Write `workdocs/ai/reports/REPORT-projects-page-2.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
