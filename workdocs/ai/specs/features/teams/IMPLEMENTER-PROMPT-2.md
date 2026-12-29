# Implementer, slice 2: one owner of the task: fields, one change at a time, the thread

> Delivered. This page is the record of what was asked then, and it is not run again. What holds today about the screens, the code to take and the numbers of the slices is in `plan.md` and `SCREENS.md`.

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 1 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Every change of a task passes through `TaskService`, one at a time and with a revision; two requests start one run; a task has a thread where everything said about it is kept.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `src/backend/core/AGENTS.md`, section "Model decorator rules"; `workdocs/ai/skills/harness-plugin/references/persistence.md`.
2. `src/backend/core/task/` whole: `models.ts`, `types.ts`, `TaskService.ts`, `TaskRoutingService.ts`, `errors.ts`.
3. The example to copy: `src/backend/core/team/TeamTaskService.ts`, `updateTask` (from line 283) for the revision and `enqueue` (line 927) for one change at a time.
4. `workdocs/ai/artifacts/BUG-26-12-2026-12-two-requests-at-once-start-two-runs-of-o.md` (it may not be in your worktree; it says this): two calls of `route` for one task and one agent both see no `runId`, both start, and only the last run is kept.

## Part 0: five corrections of slice 1, in one commit of their own, before anything else

Commit: `DECAF-895 fix(board): errors kept, one answer at a time and the project of the workspace`.

1. `src/backend/core/task/TaskService.ts`, `create`, the `catch` around `projects.get(projectId)`: swallow only a `HarnessError` with `code === 404` (an unknown project keeps the id that was given); throw every other error again.
2. The same method, the `catch` around `getStored(agentProfileId)`: only a `HarnessError` with `code === 404` becomes `TaskRouteReferenceError`; throw every other error again.
3. `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.ts`, `load`: an old answer never replaces a newer one. Keep `private request = 0`; each `load` takes `const request = ++this.request`, and its answer and its error do nothing when `request !== this.request`.
4. The same file, the project of the scope: while `scope()` is `workspace`, each answer sets `knownProjectId` to the first `projectId` found in **any** task shown, or `null` when none has one. While it is `project`, `knownProjectId` stays. When `workspaceId` changes, `scope` goes back to `workspace` and `knownProjectId` to `null` before the reading.
5. The same folder, `theme.ts`: remove the slot `chip` and its line of documentation; nothing draws it.

Tests, first: `task-service.test.ts` (add): "an error of the project store that is not 404 is not hidden", "an unknown agent is refused with 422 and another error passes as it is". `harness-board-page.component.spec.ts` (add): "an older answer does not replace a newer one" (two `Subject`s answered in the inverse order, for an answer and for an error), "offers the scope when only the second task has a project", "forgets the project of the workspace before". `orchestration-board.test.ts`: the test of the workspace filter also asserts the six columns and one `openNeeds` of 1.

## Literal shapes

**`src/backend/core/task/types.ts`**

```ts
/** What a task asks for. Absent on an older row reads `work`. */
export const TASK_KINDS = ["work", "code", "consult"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

/** For whom, or for what, a task waits. */
export interface TaskWaiting {
  on: "person" | "agent" | "reviewer" | "task" | "checks" | "folder" | "budget" | "external";
  /** Agent profile id, task id, or `person`. */
  who?: string;
  why: string;
  /** Row of the thread that asks. */
  messageId?: string;
}

/** Folder and branch of a task. */
export interface TaskWorktree {
  path: string;
  branch: string;
  /** Branch it goes back to. */
  base: string;
  /** Commit or tree it started from. */
  baseCommit: string;
  /** Registered workspace of the folder. */
  workspaceId: string;
}

export type TaskMessageKind =
  | "report" | "question" | "answer" | "message" | "verdict" | "check" | "merge" | "status" | "warning";

export interface TaskQuestion {
  /** `person`, or the id of an agent profile. */
  to: string;
  options: { label: string; consequence?: string; estimate?: string }[];
  recommendation?: string;
  /** Epoch ms when the recommendation is taken; absent waits for ever. */
  followAt?: number;
  /** What was answered; absent while it waits. */
  answer?: string;
  answeredBy?: string;
}

export interface TaskMessageView {
  id: string;
  taskId: string;
  kind: TaskMessageKind;
  /** `person`, `program`, or the id of an agent profile. */
  author: string;
  text: string;
  question?: TaskQuestion;
  /** Facts of a check, a merge or a verdict. */
  facts?: Record<string, string | number | boolean>;
  createdAt: number;
}
```

`TaskView` gains, all optional but the first three: `kind: TaskKind`, `revision: number`, `acceptance: string[]`, `writeScopes?: string[]`, `waiting?`, `holder?`, `requesterSessionId?`, `teamId?`, `notice?: "due" | "sent"`, `worktrees?: boolean`, `worktree?`, `attempts?: number`, `rounds?: number`, `budgetUsd?: number`, `budgetTokens?: number`.
`CreateTaskRequest` gains `kind?`, `acceptance?`, `writeScopes?`, `budgetUsd?`, `budgetTokens?` (`agentProfileId?` is there since slice 1). `UpdateTaskRequest` gains `acceptance?`, `budgetUsd?`, `budgetTokens?`, `expectedRevision?`. The fields these two types have today, `status` and `branch` included, stay accepted as today: a status that comes from a request passes by `transition`. The other new fields are never accepted from a request body: `TaskController.create` and `update` pass on only the fields of these two types, by a function `pick(body, FIELDS)`.

**`src/backend/core/task/models.ts`**: the same fields on `Task` with `@prop()` (add `@column()` to `kind`, `holder`, `requesterSessionId`, `teamId`); `acceptance` and `writeScopes` with `@prop() @list(() => String)`; `waiting`, `worktree` with `@prop()` alone, as `settings` of `Session` (`src/shared/session/models.ts`). **None is `@required()`**: an older row does not have them. New model:

```ts
@table("harness_task_messages")
@model()
export class TaskMessage extends Model {
  constructor(data?: ModelArg<TaskMessage>) { super(data); }
  @pk() id!: string;
  @required() @column() taskId!: string;
  @required() @column() kind!: TaskMessageKind;
  @required() @prop() author!: string;
  @prop() text!: string;
  @prop() question?: TaskQuestion;
  @prop() facts?: Record<string, string | number | boolean>;
  @required() @prop() createdAt!: number;
}
```

It must have no generated route: do for it what is done for `CostRow` in `src/backend/server/module.ts` (the list near line 168 and `CostRow: false` near line 318) and in `src/backend/server/controllers/cost.controller.ts` (`expose("never")(CostRow)`), here in `tasks.controller.ts`. Leave `Task` and `TaskDependency` as they are in those lists.

**`src/backend/core/task/TaskService.ts`**, new and changed methods:
- `update`: the project and the workspace that result from the change (the new value of each, or the stored one) are tested as `create` tests them, before the write; a pair that does not match throws the same `TaskRouteReferenceError`. If slice 1 already does it, only add the test "a change to a project of another workspace is refused with 422".

```ts
/** Runs one change of the store at a time. */
private enqueue<T>(run: () => Promise<T>): Promise<T>

/** Takes a task for one run: succeeds only from one of `from` and while nobody holds it. Writes only `holder`; the status stays, and `settle` changes it after the run began. */
claim(id: string, claim: { holder: string; from: readonly TaskStatus[] }, ...args): Promise<TaskView>
/** Frees it, only for who holds it. A holder that is not the present one changes nothing and answers `false`. */
release(id: string, holder: string, ...args): Promise<boolean>
/** Changes fields the program owns, in the same step as an optional status. */
settle(id: string, patch: TaskSettlePatch, ...args): Promise<TaskView>
/** Adds one row to the thread. An id that exists answers the stored row and adds nothing. */
say(message: Omit<TaskMessageView, "id" | "createdAt"> & { id?: string }, ...args): Promise<TaskMessageView>
/** Rewrites the `question` of one row, only while it has no answer; else `TaskTransitionError` (409). */
closeQuestion(messageId: string, answer: { answer: string; answeredBy: string }, ...args): Promise<TaskMessageView>
thread(taskId: string, ...args): Promise<TaskMessageView[]>
```

`TaskSettlePatch` has every field the program owns (`status`, `waiting`, `holder`, `runId`, `sessionId`, `agentProfileId`, `requesterSessionId`, `teamId`, `notice`, `worktrees`, `worktree`, `branch`, `attempts`, `rounds`, `kind`) and `expectedRevision?`, `expectedHolder?`; `null` clears a field.

**What the program may do that a person may not.** `transition` (the route) obeys `ALLOWED_TRANSITIONS` as today. `settle` obeys a second table beside it, `PROGRAM_TRANSITIONS`: the first one, plus
- `backlog` → `in_progress`;
- `in_progress` → `done`, only for a task of kind `consult`;
- the same status again (only fields change).
Nothing leaves `done` or `cancelled`. Anything else is `TaskTransitionError`.

Rules, in the service and nowhere else:

1. `create`, `update`, `setRoute`, `transition`, `decompose`, `setDependencies`, `claim`, `release`, `settle`, `say` and `closeQuestion` run inside `enqueue` and read the row again inside it: for `say` the test of the id and the write are one step, for `closeQuestion` the test that there is no answer and the write. A public method that is called by another public method (`update` calls `transition`, `decompose` calls `create`) uses a private version without the queue, or it would wait for itself.
2. Each write adds 1 to `revision`. With `expectedRevision` different from the present one: `TaskTransitionError` (`409`), text `Task "<id>" changed: revision <a> is now <b>`.
3. `blocked` needs `waiting` with `who`; else `TaskError` (`400`), text `A blocked task names who unblocks it`. `transition` called by the route gives `{ on: "person", who: "person", why: "Moved by a person" }`, and `create` with the status `blocked` stores the same value.
4. Leaving `blocked` or `in_review` clears `waiting`, unless the same change sets it.
5. `done` and `cancelled` clear `holder` and `waiting`.
6. `view()` fills what an older row does not have (`kind: "work"`, `revision: 0`, `acceptance: []`) and never writes.
7. `BoardService.intake` calls `update`, which cannot touch what the program owns. One change there (`src/backend/core/board/BoardService.ts`, `intake`): for a task that exists, an item without title sends no `title` in the patch, instead of the title read before; today it could undo a title that a person changed at the same time.
8. The thread is read by `taskId`, ordered by `createdAt` and then `id`.

**`src/backend/core/task/TaskRoutingService.ts`**, `routeToAgent`: the check, the start and the write happen as one step for each task. Keep a `Map<string, Promise<unknown>>` of the route in progress by task id; a second call waits for the first and reads the task again, so it answers `linked`; with `force` it starts a new run after the first, as today. Do not use the queue of `TaskService` around `agentic.start`: a start is long and would stop every other change.

**Routes**, `src/backend/server/controllers/tasks.controller.ts`: `GET /tasks/:id/thread`; `POST /tasks/:id/message` with `{ text }` (1 to 20,000 characters, else `400`), which stores `kind: "message"`, `author: "person"`.

**`src/shared/remote/device-routes.ts`**: `r("GET", "/tasks/:id/thread", "read what was said about a task")`.

**Screen, small:** the form of slice 1 now sends the lines of the criteria as `acceptance: string[]` instead of adding them to the description. `plugins/core/src/ui/api/types.ts`: the same new optional fields in `TaskView`, `CreateTaskRequest` and `UpdateTaskRequest`, `TaskMessageView` and `taskThread(id)` in `harness-api.service.ts`. No other change of a screen.

## Structure test you must extend

`tests/unit/structure/session-owners.test.ts` classifies every `@table` model. Add to `STAYS`: `TaskMessage: "the thread of a task, which has a life of its own"`. This is the only list you extend.

## Tests first

`tests/integration/core/task/task-store.test.ts` (new; copy the start of `task-service.test.ts` and use `support.ts`, adding `harness_task_messages` to `TABLE_PREFIXES` and `TaskMessageService` to `MODEL_SERVICE_KEYS`):
- "two changes of different fields at once are both kept" (20 pairs in `Promise.all`)
- "a change with an old revision is refused with 409 and changes nothing"
- "one of two claims takes the task, the other gets 409"
- "a release by who does not hold it changes nothing"
- "blocked with nobody to unblock is refused with 400"
- "leaving blocked clears what it waited for"
- "an older row reads as work, revision 0, and is not written by the reading" (create the row through the repository without the new fields, compare the stored row before and after `get`)
- "the thread keeps the order and one row for an id"
- "the program may end a consult from in_progress, and no other kind"
- "two answers at the same time: one is kept, the other gets 409"
- "the same message id said twice at the same time gives one row"
- "a task created as blocked names the person"
- "an import never changes kind, holder, status or waiting, and an item without title leaves the title of the task"
- "decompose and update do not wait for themselves" (they resolve in less than 2 s)

`tests/unit/core/task/task-routing-service.test.ts` (add): "two routes at once start one run and the second is linked": `agentic.start` resolves after 20 ms; `Promise.all` of two `route`; `start` called once; statuses `routed` and `linked`; "with force, two routes one after the other start two runs" (exists: leave it passing).
`tests/integration/core/task/task-files.test.ts` (new): the same store on the file adapter: write a task with `waiting`, `worktree`, `acceptance` and a message with `question`, open the adapter again, read them equal. Copy how `tests/integration/server/fs-roundtrip.test.ts` opens it twice.

## Checks

```bash
npx vitest run tests/integration/core/task tests/integration/core/board tests/unit/core/task tests/unit/structure/session-owners.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
grep -cE "\.tasks\(\)\.update\(" src/backend/core/task/TaskService.ts   # 1: one private method writes
```

## Documentation in the same change

`src/backend/core/AGENTS.md`: the line of `task/`; root `AGENTS.md` if the module map changes; door 1 of `plan.md` to `workdocs/ai/specs/STATE.md`, with the words "the kind `list`, `estimateMinutes` and `listNumber` come with their slices"; `PARITY.md`. Say in the report that the bug file may go to `workdocs/ai/artifacts/.history/`: the orchestrator moves it.

## Refused

- Starting agents, reading reports, or any rule of what comes next: slice 3.
- A lock with a library, a new dependency, a second queue for each field.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-2.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
