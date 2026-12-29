# Implementer, board-columns slice 1: one owner of the columns

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** The specs `teams`, `pull-request-follow`, `workspace-checks-screen`, `projects-page`, `usage-budgets` and `agents-talk` are delivered, in this order: `workdocs/ai/reports/REPORT-agents-talk-10.md` ends with `STATUS: DONE` and its commits are in your base, and `ProjectService` has `projectOf` and `stopped`. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The server knows which columns a board has, those of plugins included, and in which one each card is. A drop names a column. The page of today goes on working.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first, in this order

1. `workdocs/ai/skills/harness-plugin/SKILL.md` and its `references/updates.md`.
2. `workdocs/ai/specs/features/board-columns/plan.md`: "Shape", doors 1 and 2, criteria 1 to 9.
3. `src/backend/core/task/TaskService.ts`: `BOARD_COLUMNS`, `columns`, `list`, `view`, `transitionRow`, `settle`, `clearedValue`, `enqueue`, `onChange`. `src/backend/core/task/TaskFlowService.ts`: `move`, `moveNow`.
4. `src/backend/core/board/BoardService.ts`, `BoardSourceRegistry.ts`; `src/backend/server/controllers/board.controller.ts` and `tasks.controller.ts` (`transition`, `isLimitedDevice`, `assertTasksComputerOnly`).
5. `src/backend/plugins/contributions/ContributionRegistry.ts`: `contributionsOfKind`, `PLUGIN_CATALOG_CHANNEL`. `plugins/board/src/index.ts`, `BOARD_COLUMN_CONTRIBUTIONS`; `tests/unit/plugins/board-bundles.test.ts`.
6. `src/backend/server/bootstrap.ts`: the registration of `BoardSource` and of the task flow. `src/backend/server/updates/BoardSource.ts`.

## Build

**`src/backend/core/board/columns.ts`** (new), pure:

```ts
/** One column of a board. It holds exactly one status. */
export interface BoardColumnDefinition {
  /** A base column has the id of its status; one of a plugin `<pluginId>:<id>`; one of a person `own:<uuid>`. */
  id: string;
  title: string;
  status: TaskStatus;
  order: number;
  origin: "core" | "plugin" | "person";
  /** Source whose cards enter here by themselves. */
  sourceId?: string;
  pluginId?: string;
  /** Project it belongs to; absent is all. */
  projectId?: string;
  hidden?: boolean;
}
export const BASE_COLUMNS: readonly BoardColumnDefinition[];
export function placeOf(
  card: { status: TaskStatus; columnId?: string; source: string },
  columns: readonly BoardColumnDefinition[]
): string | undefined;
```

`BASE_COLUMNS`, in this order: `backlog` "Backlog" 10, `todo` "To Do" 20, `in_progress` "In Progress" 30, `in_review` "In Review" 40, `blocked` "Blocked" 50, `done` "Done" 60; `id` equals `status`; `origin: "core"`.
`placeOf` looks only at the columns that are not hidden and hold the status of the card, by `order` and then `id`: (1) the one whose `id` is `columnId`; (2) the first with `sourceId` equal to `card.source`; (3) the first with no `sourceId`; (4) the first; none → `undefined`.

**`src/backend/core/board/BoardColumnService.ts`** (new), `@service("harness-board-columns")`:

```ts
list(scope: { projectId?: string }, ...args): Promise<BoardColumnDefinition[]>          // visible, by order then id
find(columnId: string, scope: { projectId?: string }, ...args): Promise<BoardColumnDefinition>   // visible or not; else TaskNotFoundError `Column "<id>" was not found`
useContributed(read: () => readonly unknown[]): () => void
onChange(listener: () => void): () => void
changed(): void
```
`list` in this slice is `BASE_COLUMNS` and the contributed ones. A contributed entry is taken when: `id` matches `/^[a-z0-9][a-z0-9._-]{0,59}$/i`; `title` is text of 1 to 60 characters; `accepts` is one of `TASK_STATUSES`; `order` is a finite number (absent is 100). Its id is `<pluginId>:<id>`. An entry whose `id` is one of `TASK_STATUSES` is the announcement of a base column and is passed over with no warning. Any other refused entry gives one `log.warn` for the life of the server, by its key. At most 24 columns: the ones after are left out with one warning.

**`src/backend/core/task/models.ts`**, `Task`: `@prop() @column() columnId?: string;`. **`types.ts`**: `columnId?: string` in `TaskView`; `BoardColumnView` gains `status: TaskStatus`, `origin: "core" | "plugin" | "person"`, `total: number` and keeps `statuses: TaskStatus[]`, now `[status]`.

**`TaskService`**
- `view` carries `columnId`.
- One private function `keptColumn(current: Task, next: TaskStatus)`: the same status keeps `current.columnId`; another gives `clearedValue(current.columnId, undefined)`. `transitionRow` and `settle` both write `columnId` with it.
- New `place(id: string, place: { columnId: string; status: TaskStatus; why?: string }, ...args): Promise<TaskView>`, inside `enqueue`: the stored status differs from `place.status` → `TaskTransitionError` "The card changed meanwhile"; else it writes `columnId`; with `why`, and the task `blocked` with `waiting.who` `person`, it also writes `waiting.why`. `revision` grows by one and the listeners are told, as every write.
- `columns()` and `BOARD_COLUMNS` go away: `git grep -n "BOARD_COLUMNS\|\.columns("` shows the callers; `BoardService.view` is the only one that stays, and it does what is below. `BOARD_ACTIVE_STATUSES` stays.

**`BoardService.view`**: `tasks().list(filter)`, `columns().list({ projectId })`, where `projectId` is `filter.projectId`, else `ProjectService.projectOf({ workspaceId: filter.workspaceId })` (`projects-page` 1), else none: `listByWorkspace` answers `404` for a folder that is not registered, and `GET /board` would fail with it. Each card goes to the column `placeOf` answers; one with none (`cancelled` when nothing holds it) is left out, as today. `total` is the number of cards of the column. The filter `sessionId` of Teams goes on.

**`TaskFlowService.move`**: `TaskOrder` of this method gains `column?: { id: string; status: TaskStatus; title: string; origin: string }`. In the queue of the task, before `moveNow`: when `column` is given and the task already has that status → only `tasks.place(taskId, { columnId, status })`; `start`, `cancel` and `next()` are not called. Else `moveNow` as today; when its answer has the status of the column → `tasks.place(...)`, with `why: column.title` when the status is `blocked` and the origin is not `core`; when it has another one (an approval still being merged) → nothing more. What follows a move to `cancelled` or `done` today follows it here too.

**`POST /tasks/:id/column`** `{ columnId }` in `tasks.controller.ts`: no text → `400`; the task → `404`; `find(columnId, { projectId: task.projectId })` → `404`; hidden → `409` "This column is hidden"; then the two tests of a limited device that `transition` makes, with the status of the column, only when that status differs from the one of the card; then `flow().move(id, column.status, { by: "person", approve: personCheck(headers), column })`. Answer as `transition`. Add it to `src/shared/remote/device-routes.ts`, after the line of `transition`: `r("POST", "/tasks/:id/column", "move a card to a column")`.

**`bootstrap.ts`**: beside the task flow, `const stopColumns = columns.useContributed(() => contributions.contributionsOfKind("boardColumn"))`, and a listener of `PLUGIN_CATALOG_CHANNEL` that calls `columns.changed()` when `ids` of the change names a key with `:boardColumn:`. Undo both where `stopTaskFlow` is undone. **`BoardSource`** takes a third argument, `Pick<BoardColumnService, "onChange">`, and announces with it as with the tasks.

**`plugins/board/src/index.ts`** and the page do not change in this slice.

## Tests first

`tests/unit/core/board/columns.test.ts` (new): "places a card by the table" (chosen; chosen hidden; chosen gone; chosen of another status; by source; none), "a column of a source receives only its cards".
`tests/integration/core/board/board-columns.test.ts` (new; the services as `tests/integration/core/board/board-service.test.ts` makes them, and the flow as `tests/integration/core/task/task-flow.test.ts`): "a column of a plugin is among the base ones and each card is in one"; "a drop does the move of the status and keeps the column"; "a refused start stores no column"; "another column of the same status changes the place only"; "a new status forgets the column"; "a column with no valid status is left out with one warning"; "two moves at once never leave a column of another status"; "a card returns when the plugin of its column is on again".
`tests/integration/server/board-columns.test.ts` (new; boot as `tests/integration/server/orchestration-board.test.ts`): "the route of a drop answers each status and a refusal changes nothing"; "open boards are told when the columns change", here with a contribution registered and taken back.
The tests that exist pass with no change, apart from the ones that import `BOARD_COLUMNS`, which import `BASE_COLUMNS`.

## Checks

```bash
npx vitest run tests/unit/core/board tests/integration/core/board tests/integration/core/task tests/unit/plugins/board-bundles.test.ts   # all pass
npx vitest run tests/integration/server/board-columns.test.ts tests/integration/server/orchestration-board.test.ts tests/integration/server/p9v-plugin-contributions-live.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass, with no spec changed
git grep -n "BOARD_COLUMNS\b" -- src   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md`: a line for `board/`, and `task/` with `columnId` and `place`. `workdocs/ai/skills/harness-plugin/SKILL.md`, "What to create": a row "Give the board a column" with the literal of door 1. `plugins/board/AGENTS.md`. Doors 1 and 2 in `workdocs/ai/specs/STATE.md`; one line in `PARITY.md`.

## Refused

- A new status, or a rule of a status changed.
- The page deciding the status of a column.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/board-columns/plan.md`, "Who owns each decision".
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
3. Write `workdocs/ai/reports/REPORT-board-columns-1.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
