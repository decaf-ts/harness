# Implementer, board-columns slice 3: the columns of a person, in the server

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 1 of this spec is approved and merged in your base (`BoardColumnService` and `columns.ts` exist). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person has columns of his own, for one project or for all, and may rename, hide, order or give a source to any column, with nothing lost.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/skills/harness-plugin/references/persistence.md`.
2. `workdocs/ai/specs/features/board-columns/plan.md`: door 3, criteria 13 to 18.
3. `src/backend/core/board/BoardColumnService.ts` and `columns.ts` (slice 1); `src/backend/core/task/models.ts` and how `TaskMessage` is registered in `src/backend/server/module.ts` (its import, the two lists and `resolveHarnessControllerExposure`).
4. `src/backend/server/controllers/board.controller.ts`; `src/backend/server/auth/approval-access.ts` (`personCheck`); `isLimitedDevice` in `tasks.controller.ts`.

## Build

**`src/backend/core/board/models.ts`** (new):

```ts
@table("harness_board_columns")
@model()
export class BoardColumnRow extends Model {
  constructor(data?: ModelArg<BoardColumnRow>) { super(data); }
  /** `<projectId or "all">:<columnId>`. */
  @pk() id!: string;
  @prop() columnId!: string;
  @prop() projectId?: string;
  @prop() title?: string;
  /** Only in the row that makes a column of a person. */
  @prop() status?: TaskStatus;
  @prop() order?: number;
  @prop() hidden?: boolean;
  /** `""` takes the source of the column away. */
  @prop() sourceId?: string;
  @prop() revision!: number;
  @prop() createdAt!: number;
  @prop() updatedAt!: number;
}
```

**`BoardColumnService`**, one queue for every change (`enqueue`, as `TaskService` has):

```ts
all(scope: { projectId?: string }, ...args): Promise<BoardColumnDefinition[]>       // hidden ones too, each with `revision` (0 with no row)
create(input: { projectId?: string; title: string; status: TaskStatus; source?: string }, ...args): Promise<BoardColumnDefinition>
change(columnId: string, patch: { projectId?: string; title?: string; hidden?: boolean; source?: string | null; expectedRevision?: number }, ...args): Promise<BoardColumnDefinition>
order(input: { projectId?: string; ids: string[] }, ...args): Promise<BoardColumnDefinition[]>
remove(columnId: string, scope: { projectId?: string }, ...args): Promise<{ id: string; reset: boolean }>
```
- The columns of a scope: base, contributed, and the rows with `status` whose `projectId` is absent or is the one of the scope. Over each, first the row of `all`, then the row of the project: a field that is present wins. A row over a column that does not exist now (its plugin is off) is kept and does nothing.
- `create`: id `own:<uuid>`; order = the highest order of the scope + 10; with 24 columns → `409` "A board has at most 24 columns".
- `change`: `find` first, `404`. It writes the row of the scope given (`projectId`, or `all`) with only the fields of the patch over what it had. A status is never changed. `expectedRevision` is compared with the row of that scope (0 with none) → `409`.
- `order`: `ids` must be exactly the visible ids of the scope, each once → else `400` "The list of columns is not the one of this board". It stores `(position + 1) * 10` in the row of the scope of each one.
- `remove`: a column of a person made in this scope → its rows of every scope are deleted, `reset: false`. Any other → the row of this scope is deleted, `reset: true`; with no row → the same answer. A column of a person made for all, asked with a `projectId` → `409` "This column belongs to all projects".
- Before storing `hidden: true`, a `remove` or a `reset`: work out the list that would result; for each of the seven statuses but `cancelled`, one visible column must hold it, else `409` `Something must hold the cards that are "<status>"`. For a row of `all`, the test is made for `all` and for each project that has rows.
- **A status is never left with nobody.** The test above is made when a person changes a column, and a plugin can be turned off after it. So `list` and `all`, after the rows are applied: for each status but `cancelled` with no visible column, the base column of that status is answered visible, whatever its row says; the row is not written, and `BoardColumnDefinition` has `forced: true` in it. When the other column returns, it hides again by itself.
- Limits: title trimmed, 1 to 60; `source` one of `local` or a registered source id; else `400`. Each change calls `changed()` after the write.
- Two servers on one data folder: read the table again before each change (`asFsStore(adapter)?.hydrateTable(...)`, as `ScheduleService.reloadSchedules`).

**Routes**, in `board.controller.ts`, by the table "Surface" of the plan: `GET /board/columns` → `{ columns }` from `all`; `POST` → `201`; `PUT /board/columns/order` is declared before `PATCH /board/columns/:columnId`; `DELETE`. All but `GET` refuse a limited device with `403`: use `assertComputerOnly` of `src/backend/server/auth/limited-device.ts` (`workflow-triggers` 1 already moved `isLimitedDevice` and `assertTasksComputerOnly` there and uses it from `tasks.controller.ts`). `GET /board/columns` goes in `device-routes.ts` as a reading.

## Tests first

`tests/integration/core/board/board-columns.test.ts` (add): "a column belongs to one project or to all"; "changes over any column hold for its scope and can be undone"; "the last visible column of a status stays" (a table of the seven); "deleting a column keeps its cards"; "the row of the project wins over the one of all"; "two creations at once are both kept"; "with the plugin of the only visible column off, the base one comes back with its cards, and hides again when the plugin returns"; "a row over a column of a plugin that is off waits for it".
`tests/integration/server/board-columns.test.ts` (add): "the routes of the columns answer each status" (a table with each route and status of the plan, limited device included); "open boards are told when the columns change", with a creation too.
`tests/integration/core/board/board-columns-files.test.ts` (new, file adapter): "columns come back after the server opens again", with a hidden one and an order.

## Checks

```bash
npx vitest run tests/unit/core/board tests/integration/core/board tests/integration/core/task   # all pass
npx vitest run tests/integration/server/board-columns.test.ts tests/integration/server/orchestration-board.test.ts tests/unit/structure   # all pass
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`board/`); door 3 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

## Refused

- Changing the status of a column that exists: its cards would change status with no order.
- A list of columns inside a settings model.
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
3. Write `workdocs/ai/reports/REPORT-board-columns-3.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
