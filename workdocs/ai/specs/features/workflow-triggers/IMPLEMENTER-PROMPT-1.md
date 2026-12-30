# Implementer, workflow-triggers slice 1: a run that is true

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 17 of the teams spec is approved and in your base (`WorkflowService.onRunState`, `startWorkflowNow` and `routeToWorkflow` exist): it may run while teams 18, 18B and 20 run. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A run says and runs the version it names, says who started it, ends when the server that ran it is gone, and is listed by page. A version can come back as the draft.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/workflow-triggers/plan.md`: door 4, criteria 1 to 5.
2. `src/backend/core/workflow/WorkflowService.ts`: `run`, `execute`, `publish`, `getVersion`, `listRuns`, `persistRunUpdate`, `forceCancelRun`, `appendCancelledEvents`, `onRunState`, `isActive`; `models.ts`, `types.ts`, `resume-cas.ts` (`updateIfVersion`).
3. `src/backend/core/persistence/lockOwner.ts`: `newLockOwner`, `ownerState`; how a row uses it: `waiter` in `src/backend/core/interaction/InteractionService.ts`.
4. `src/backend/core/task/TaskFlowService.ts`, `startWorkflow` and the private `startWorkflowNow` (Teams 17), and `TaskRoutingService.ts`, `routeToWorkflow`, whose path with `wait: true` runs it too; `TaskFlowService.recover` (Teams 13) and its call in `src/backend/server/bootstrap.ts`.
5. A list by page: `workdocs/ai/skills/harness-plugin/references/persistence.md`, "A list that grows is read by page".

## Build

**`types.ts`**
```ts
/** What started a run. */
export interface WorkflowRunCause {
  kind: "person" | "task" | "schedule" | "ticket" | "github";
  /** Id of the event, for a run started by a trigger. */
  eventId?: string;
  /** What happened, in words, up to 300 characters. */
  text?: string;
}
```
`RunWorkflowRequest.revision?: number | "published"`; `WorkflowRunView` gains `cause: WorkflowRunCause` (`{ kind: "person" }` when the row has none) and `draft?: boolean`. **`models.ts`**, `WorkflowRun`: `@prop() cause?`, `@prop() draft?`, `@prop() owner?: LockOwner`.

**`WorkflowService.run`**
- With a number: the document of `getVersion`; `"published"`: of `publishedRevision`, none → `WorkflowRunError` "Publish the workflow first". `workflowRevision` is that number and `draft` is absent. With none: the draft; `draft: true` when its `hashDocument` differs from `contentHash`, and `workflowRevision` is `publishedRevision ?? 0`.
- The validation and the agents (`agentsOf`) are of the document that runs. `checkApproval(id, approve)` gains a third argument `revision?: number | "published"` before the contextual ones; its callers (`git grep -n "checkApproval" -- src`) pass `"published"` when the workflow has one.
- `WorkflowRunOverrides` gains `runId?: string` and `cause?: WorkflowRunCause`. `cause` never comes from the body of a route: the controller passes `{ kind: "person" }`, and `startWorkflowNow` and `routeToWorkflow` `{ kind: "task", text: <title of the task> }`. A `runId` that exists already → the `ConflictError` of the store goes up as it is.
- `owner`: one `newLockOwner()` for each service, made at the first run, stored in the row while the status is `running`, and cleared at every end and at a gate; `resume` stores it again.
- `startWorkflowNow` and `routeToWorkflow` run `revision: "published"` when the workflow has one, else the draft as today.

**`recover(...args): Promise<number>`**: the rows `running` that have an `owner` and are not in `activeRuns`; `ownerState(owner)` `dead` → through `updateIfVersion`: `failed`, `error: "The server stopped while it ran"`, `finishedAt`; then the event `workflow/run-end` and the listeners of `onRunState`, once. `alive` and `unknown` stay; a row with no owner stays. It returns how many. `bootstrap.ts` awaits it before `TaskFlowService.recover`.

**`listRunsPage(workflowId, { page, limit }, ...args)`** → `{ runs, total }`, by the store: `where` the workflow, `startedAt` newest first, then `id`; `page` from 1, `limit` 1 to 100 (25 when absent), else `400`; a page after the last → none, with the right total. `GET /workflows/:id/runs`: with `page` this answer; without it the list of today.

**`restore(id, revision, ...args)`**: the document of that version becomes the draft; `updatedAt` changes, the published fields do not. Route `POST /workflows/:id/versions/:revision/restore`, `403` to a limited device (`assertComputerOnly` of `src/backend/server/auth/limited-device.ts`: create it in this slice by moving `isLimitedDevice` and `assertTasksComputerOnly` out of `tasks.controller.ts`, and use it from both).

`HarnessUiApi`: `workflowRunsPage(id, page)`, `restoreWorkflowVersion(id, revision)`, `runWorkflow` with `revision`; the types in `plugins/core/src/ui/api/`. The page uses them in slice 7.

## Tests first

`tests/integration/core/workflow/workflow-truth.test.ts` (new; the file adapter as `fs-support.ts` makes it, for the second one): "a run says and runs the version it names"; "a run cut by a stop ends once, and only its own" (an owner with a process that ended, one alive, one absent); "a version comes back as the draft"; "a run says what started it"; "a run id that exists starts nothing".
`tests/integration/server/workflow-triggers.test.ts` (new): "the runs are answered by page"; "the routes of the workflows answer each status", a table with the routes of this slice.
The tests of the workflows pass; where one expected the draft with the published number, it now expects `draft: true`: list them in the report.

## Checks

```bash
npx vitest run tests/integration/core/workflow tests/unit/core/workflow tests/integration/core/task tests/unit/core/task   # all pass
npx vitest run tests/integration/server/workflow-triggers.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/core/src/ui/api/*.spec.ts' '../../../plugins/studio-workflows/src/ui/**/*.spec.ts'   # all pass
```

## Documentation in the same change

`src/backend/core/AGENTS.md`: a line for `workflow/`; door 4 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

## Refused

- Ending a run whose server may be alive.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/workflow-triggers/plan.md`, "Who owns each decision".
- A connection, an event stream or a timer in the page that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call a real Jira or GitHub: the tests give a client of their own.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A model that no generated route may reach is `false` in `resolveHarnessControllerExposure` and is in the two lists of models of `src/backend/server/module.ts`, as `TaskMessage`, and has `expose("never")(<Model>)` in the controller that serves it.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-1.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
