# Implementer, board-columns slice 6B: the sources: reading by itself, the mapping and the log

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 5 and 6 of this spec are approved and merged in your base (`BoardSyncService` and `TaskService.archive` exist); `src/backend/core/schedule/schedulerLease.ts` already takes the third argument `prefix` in the base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The server reads each source at its interval, puts each ticket in the mapped column, does what was asked when a ticket changes, brings tickets by address, and keeps a log that explains.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/board-columns/plan.md`: door 4, criteria 29 to 36.
2. What slice 6 made: `src/backend/core/board/BoardSyncService.ts`, `sources.ts`, `board-sources.controller.ts`, the two providers.
3. `src/backend/core/board/BoardService.ts` (`intake`, `intakeScope`, `intakeProjectId`); `BoardColumnService.find`; `TaskFlowService.start`, `failStart`, `move`; `TaskService.archive` (slice 5).
4. `src/backend/core/schedule/schedulerLease.ts`; `src/backend/core/task/models.ts` and how `TaskMessage` is registered in `src/backend/server/module.ts`.

## Literal shapes

`src/backend/core/board/models.ts` (add):

```ts
@table("harness_board_syncs")
@model()
export class BoardSyncRow extends Model {
  constructor(data?: ModelArg<BoardSyncRow>) { super(data); }
  @pk() id!: string;
  @prop() sourceId!: string;
  /** Binding it was done with; `""` for the settings of the environment. */
  @prop() bindingId!: string;
  @prop() direction!: "pull" | "push";
  @prop() outcome!: "created" | "updated" | "skipped" | "failed" | "pending" | "written";
  @prop() externalId?: string;
  @prop() taskId?: string;
  /** What was done or why not, up to 300 characters, masked. */
  @prop() text!: string;
  @prop() createdAt!: number;
}
```

## Build

**`BoardSyncService`** gains:

```ts
sync(sourceId: string, scope: BindingScope, ...args): Promise<BoardIntakeResult>
links(input: { links: string[]; workspaceId?: string; projectId?: string }, ...args): Promise<{ imported: TaskView[]; refused: { link: string; why: string }[] }>
log(sourceId: string, query: { projectId?: string; page: number; limit: number }, ...args): Promise<{ rows: BoardSyncRow[]; total: number }>
start(...args): () => Promise<void>
onTicket(listener: (event: { task: TaskView; sourceId: string; type: "new" | "moved"; from?: string; to?: string }) => void): () => void
```
- `settings` fills `last` from the newest row of the source, and `statuses` with the names of `externalStatus` in the cards of that source and in the rows `skipped` for want of a column, each once, up to 60.
- `sync`: **one at a time for each source**, by a queue in memory; `BoardService.intake` is called only from here, and `POST /board/intake/:sourceId` calls `sync`. With `direction: "push"` it answers nothing imported and one row `skipped`, "This source only writes".
- `start`: one `setTimeout` for each enabled binding with `everyMinutes > 0` whose source is registered, armed again when the reading ends; armed and disarmed by `save`, `forget`, and by a registration of a source (`BoardSourceRegistry` gains `onChange`). Each armed binding keeps **one** `SchedulerLease` for as long as it is armed, `new SchedulerLease(<folder of the store>, Math.max(30_000, 3 * everyMinutes * 60_000), "board-sync-lease-<8>-")`, `<8>` as in the name of the key; before each reading `await lease.acquire()`: false → arm again and read nothing. A new object for each reading would never own it: it renews by its own token. With no file store there is no lease. `unref` each timer. The function it returns stops the timers, waits for the reading that runs, and releases each lease; `save` and `forget` release the one they disarm. `bootstrap.ts` starts it after the plugins and stops it first. While the board plugin is off nothing is read nor written by itself: `useSurface(): () => void`, held by `plugins/board/src/index.ts` with `ctx.effect`, inside a `try` as `plugins/board-jira/src/index.ts` registers its provider; released, the timers are disarmed; held again, armed. `sync` asked by a person's route goes on.
- `links`: 1 to 20 texts, else `400`; for each one the first source on whose `knows` is true; none → "No connected source knows this address". The items go through the same path as `sync`.
- After each reading, rows older than 30 days are deleted. A row `skipped` or `failed` is stored only when the last row of that source and external id has another `text`.

**`BoardService.intake`**, for each item, in this order:
1. No `externalId` → `skipped`, "The ticket has no id".
2. The card of this source and id. For GitHub also a card with only the number and the same `externalUrl`: its `externalId` becomes the full one.
3. It exists: title, description, assignee, branch, labels as today; when `externalStatus` differs from the stored one: store it, row `updated` `<id>: <before> → <after>`, tell `onTicket` (`moved`), and do the action of `statusMap` for the new name: `run` → no agent: row `skipped` "The card has no agent"; else `flow.start(id, { by: "program" })`, which never throws for the program: it answers the card, `blocked` with the reason, or as it was when its project is paused. An answer with a status other than `in_progress` → a row `failed` with its `waiting.why`, else `The card did not start: its project is stopped`; `stop` → a card `in_progress`: `flow.move(id, "blocked", { by: "program" })`; else nothing; `archive` → `TaskService.archive([id], true)`, and for a card that is not finished a row `skipped` "The card is not finished". A refusal of the flow is a row `failed` with its reason. **The status of the card is never written by the intake.** A first status on a card that had none stored is stored with no action.
4. It does not exist: `createTasks` false → nothing, no row. With a `statusMap` and an `externalStatus` that is not in it (compared trimmed, with no difference of case) → `skipped`, `No column for the status "<name>"`. Mapped → the column by `BoardColumnService.find`; gone → `skipped`, `The column of "<name>" does not exist`. The card is created with the status of the column, `columnId`, `labels`, `externalStatus`, and the id of door 5; a column holding `in_progress`, `in_review`, `blocked`, `done` or `cancelled` receives it as any other, and nothing starts; only the action `run` starts an agent, and a new card has none: row `skipped`, "The card has no agent", besides the row `created`. `TaskService.create` takes `id?` and `columnId?` only from a caller of the server: `CreateTaskRequest` of the route never passes them. An id that exists already → read it and go on as 3. Row `created`; tell `onTicket` (`new`).
5. With no `statusMap`: as today.
`BoardIntakeResult.skipped` stays a number; it gains `refused: { externalId?: string; why: string }[]`.

**Routes**, in the controller of slice 6: `GET /board/sources/:sourceId/log`, `POST /board/intake/links`, declared before `POST /board/intake/:sourceId`, and this one, which now calls `sync`, with the statuses of the table "Surface" of the plan; the writings refuse a limited device where the table says; an answer of the source that fails is `502` with its masked reason. The log goes in `device-routes.ts`.

## Tests first

The client is given to the provider (`createClient`), never a network.
`tests/integration/core/board/board-sync.test.ts` (add): "a new ticket enters by the mapping, else it is left out with the reason"; "reads at its interval, by one server, and stops when it is off" (fake clock, two services over one folder); "two readings at once make one card and two repositories two"; "a ticket that changed does only what was mapped"; "a start that is refused is a row that says why" (an agent with a wider mode, a paused project); "the first status stored starts nothing"; "labels and sprint enter in the card"; "addresses bring their tickets or the reason"; "a source that fails changes nothing and is tried again"; "the log says each thing once, by page, for 30 days"; "a column that is gone leaves the ticket out".
`tests/integration/server/board-sources.test.ts` (add): the routes of this slice in the table "the routes of the sources answer each status"; the key is searched again after a reading that failed.

## Checks

```bash
npm --prefix plugins/board run build
npx vitest run tests/integration/core/board tests/integration/core/task plugins/board-jira/tests plugins/board-github/tests   # all pass
npx vitest run tests/integration/server/board-sources.test.ts tests/integration/server/board-columns.test.ts tests/unit/structure   # all pass
grep -rn "setInterval" src/backend/core/board   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`board/`); READMEs of the two plugins (the interval, the log); door 4 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

## Refused

- The intake changing the status of a card that exists.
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
3. Write `workdocs/ai/reports/REPORT-board-columns-6B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
