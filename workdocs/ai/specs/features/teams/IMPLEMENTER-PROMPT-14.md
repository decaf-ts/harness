# Implementer, slice 14: the budget that stops a run

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 13B is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A cap that is reached stops the work before the next model call, says which cap, and the work goes on where it was when the person raises it.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 87 to 90 and 162.
2. `src/backend/server/services/BudgetService.ts` whole, `src/backend/server/models/budget.model.ts`, `src/backend/core/cost/CostRow.ts`, `src/backend/core/cost/CostService.ts` (`push`, `saved`, `rows`).
3. `src/backend/core/agent/AgentLoopService.ts`: `recordRequestHeader` (1359), called before each call of a provider, the reserves included; `noFallbackError` (2165).
4. `src/backend/server/module.ts`, line 393: how `BudgetService` is made.

## Facts to respect

- A `Session` of a task has the workspace, not the project: the project comes from the **task**.
- `agent/pre-step` is not the place of the gate. It runs before the message of the turn is stored, so a refusal there loses the message; and the memory plugin ends that chain, so a listener that comes later is never called.
- `CostService.rows()` and `totals()` have only the rows of this process, the last 10,000. `saved(from, to)` reads the store and refuses a call with no range.
- The rows of the lead have its `sessionId` and neither `taskId` nor `projectId`.
- A row with `priceKnown: false` has cost 0. A cap in money does not see it.
- A program of this computer (`claude-cli`) makes many calls of its own in one step: the gate stops the next step, not those. A call of a model outside the agent loop (a block of a workflow with no agent, a title) does not pass by the gate.

## What to build

### Part 1: the rows, in the core

**`CostService.all(...args): Promise<readonly CostRow[]>`**: every stored row and every row of this process, once each. The first call makes a `Map` by id, and then fills it with `saved("1970-01-01", "9999-12-31")`; `push` adds each new row to it when it exists, so nothing is lost while the store is read, and nothing is read twice. Two first calls at the same time share one reading. With no store, the rows of the process. `clear` and `dispose` forget it.

**`src/backend/core/task/cost.ts`** (new), pure functions; slices 15 and 16 use them:

```ts
export interface CostLine {
  inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number;
  calls: number; cost: number; currency?: string; priceKnown: boolean;
}
/** Two currencies are never summed: `cost` keeps the first and `priceKnown` is false. */
export function sumCost(rows: readonly CostRow[]): CostLine
/** Task a row was spent on, or `undefined`. */
export function taskOfRow(row: CostRow, tasks: readonly TaskView[]): string | undefined
/** Rows of a task and of every task below it. */
export function rowsOfTree(taskId: string, rows: readonly CostRow[], tasks: readonly TaskView[]): CostRow[]
```
`taskOfRow`: the `taskId` of the row, when that task exists (the reviews have it too). Else a task with the `sessionId` of the row and no `runId`, which is the main task of a lead: of several in one conversation, the last one created before the row, and the first one when all are later. Else nothing.

**`src/backend/core/task/budget.ts`** (new):

```ts
export interface BudgetStop {
  cap: "company" | "project" | "provider" | "task";
  /** Title of the task, id of the provider or of the project; absent for the company. */
  name?: string;
  /** What was spent and the limit, in the unit of `unit`. */
  spent: number; limit: number; unit: "money" | "tokens"; currency?: string;
  /** Some call of this scope had no known price. */
  priceUnknown: boolean;
}
/** `task "Login" reached 1.2 of 1 USD`; `company reached 120000 of 100000 tokens`. */
export function budgetText(stop: BudgetStop): string
```
`BudgetReachedError` in `src/shared/errors.ts`: a `HarnessError` of that name, code `402`.

### Part 2: `BudgetService.check`

`check(scope: { projectId?: string; provider?: string; task?: TaskView; tasks?: readonly TaskView[] }, ...args): Promise<BudgetStop | undefined>`. `task` is the one at work and `tasks` are all of them.
1. The caps in force: `budgetUsd` and `budgetTokens` of `task` **and of every task above it**, since a cap is of the whole subtree; the caps of the layer of the project and of the company, their `providerCaps` included. None is set → answer `undefined` and read no row.
2. The rows: `cost.all()` when the source has it, else `cost.rows()` (`BudgetCostSource` gains `all?`). A row with no `projectId` takes the one of its task (`taskOfRow`).
3. In this order: the task (money, then tokens), then the ones above it; the provider, in the company and then in the project; the project; the company. A task counts `rowsOfTree`: money is the sum of the rows in USD, tokens are input plus output. It is reached when what was spent is equal to the limit or above it, so a cap of 0 stops the first call. The others stop where `view` already says `hard-stop`: call the present `view(target, layer)` with one more argument, the source of the rows, and read `state` and `providerUsage` of its answer. The routes of today go on giving it the source of today, and answer the same.

### Part 3: the gate

**`AgentLoopService.ts`**: a constant `PROVIDER_CALL_CHANNEL = "agent/provider-call"` beside `TURN_STOP_DECISION_EVENT`, "dispatched before each call of a provider; a listener that throws stops the turn". The first line of `recordRequestHeader` dispatches it with `{ sessionId, agentId: agent.id, turnId, provider: selection.provider, model: selection.model }`; what it throws goes on through `noFallbackError`, so that no reserve is tried. The message of the turn is already stored there, and the turn ends as with any failed call of a model (`turn/end` with `status: "failed"` and the error).

**`src/backend/server/services/BudgetGate.ts`** (new): `registerBudgetGate(bus, { budget, sessions, tasks, projects, flow })`, a `parallel` listener of that channel, returned as a disposer and undone at close with the others. `budget` is a promise: register it in `bootstrap.ts` **before the bundles are mounted**, since a turn resumed at the start may call a model early, and resolve it with `app.get(BudgetService)` as soon as `app` exists.
- The task: the one of `Session.taskId`, else the open task with this `sessionId` and no `runId` (the main task of a lead).
- The project: the one of the task, else `Session.projectId`, else the only project of the workspace of the conversation (`listByWorkspace`; with none, or more than one, there is none).
- It acts on every conversation. **Nothing is set by default, so nothing changes for who has no cap.**
- On a stop: a conversation with `taskId` → `await flow.stopped(taskId, stop)`; then, in every conversation, throw `BudgetReachedError` with the text `Budget reached: <budgetText>. Raise it in the settings, or in the card of the task, and send again.`
- A failure of the reading, or of `check`, never stops the work: `log.warn` and go on. Only those two are inside that `try`: once `check` answered a stop, a `flow.stopped` that throws is logged and `BudgetReachedError` is thrown all the same.

### Part 4: the flow

- **`stopped(taskId, stop)`**, in the queue of the task: `settle` to `blocked`, `waiting: { on: "budget", who: "person", why: <budgetText> }`, and a row `status` with the same text. A task that ended meanwhile is left as it is. When what stopped is a review (the task is `in_review` with `waiting.on` `reviewer`), the row has `facts: { step: "checks" }`, so that Try again goes on from there, as slice 9 does, and not from the agent. It gives **no notice**: only the person raises a cap, and to wake the lead is one more call. It calls `wake` all the same: the notices of others that were already `due` may have waited only for this task.
- **`ended`**, after the row `report` and the holder, and before everything else: a task `blocked` with `waiting.on` `budget` → nothing more. The failure counts nothing, and the messages that wait stay. The end of a review of such a task only frees the holder: no verdict, no new review.
- **`useBudget(ask: (task: TaskView) => Promise<BudgetStop | undefined>): () => void`**: the core does not know the server, so `bootstrap.ts` gives it, beside the gate: the check of the project, the company and the task. The provider is not known before the run begins; the gate sees it.
- Who asks: `next()`, in its queue, for each task it chooses and **before it claims it**: one that is refused takes no place, and the next one is looked at. `startNow` asks before the `claim` for every order that does not come from `next()`. Reached: ordered by a person → `TaskTransitionError` (`409`) with the text; by the program → the task keeps its status, `waiting: { on: "budget", who: "person", why }`, no holder, written only when it is not there yet, or `next()` would change the board each time. `tellNow` does not ask: the gate stops it after the text is stored, so nothing said is lost.
- The `settle` that puts a task `in_progress` always has `waiting: null`: leaving `todo` does not clear it by itself.
- A `todo` that waits for the budget cannot move by itself (slice 5W, the wake).
- **`retry`** also takes a `todo` whose `waiting.on` is `budget`. With the cap still reached it answers `409` with the text; else it goes on in the same conversation, and then calls `next()`, which starts the others that waited. In the table of the actions of slice 11, "Try again" also shows for that `todo`.
- `recover` (slice 13) leaves alone a task whose `waiting.on` is `budget`.

**The caps of a task**: `budgetUsd` and `budgetTokens` of slice 2, by `PATCH /tasks/:id`. `null` clears one, in `UpdateTaskRequest` of the server and of `plugins/core/src/ui/api/types.ts` and in `TaskService.update`; today `null` is refused. A limited device that sends one of the two gets `403`, by the same test as a status (`tasks.controller.ts`): that route is open to it.

**Cost rows**: each call of a run of a task has `projectId`, `taskId`, `agentId`, `runId`. The run of a review (slice 10) gets no project today: give it `projectId` and `scopeWorkspaceId` of the task, as the run of the agent. Do not write rows by hand.

### Part 5: the drawer

The block of the cost (`data-testid="board-drawer-cost"`), in the drawer that slice 11 arranged. The line of the cap says "not configured" always: now it shows the caps, and that text when there is none.

Base: `workdocs/ui-ux-proposal/images/board.png` and `mockups/board.html`, the card of the drawer with "Tokens in / out", "Cost so far", "Budget cap" and its bar.

| Part of the base, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| tokens in and out | the line of today | `data-testid="board-cost-tokens"` | `theme.costRow` | `harness.board.drawer.tokensInOut` | the drawer |
| cost so far; `ngx-decaf-badge` when a price is not known | the line of today; `color="warning" fill="light" size="small"`, `data-testid="board-price-unknown"`: the browser sums the cost of a card from the rows it read (`taskCost`), and one of them has `priceKnown === false`. No new field in `TaskView` | `data-testid="board-cost-spent"` | `theme.costRow` | `harness.board.drawer.costSoFar`, `harness.board.budget.priceUnknown` | the drawer |
| cap | the line of today: `budgetUsd` as money, then `budgetTokens` as a number | `data-testid="board-cost-cap"` | `theme.costRow` | `harness.board.drawer.budgetCap`, `noBudget` | the drawer |
| bar of what was spent, only with a cap: the larger share of the two | `ngx-decaf-progress` | `[value]` = 0 to 100, `[ariaLabel]`, `data-testid="board-cost-bar"` | `theme.cost` | `harness.board.drawer.budgetCap` | `plugins/usage/src/ui/components/attribution/attribution.component.html:238` |
| review rounds | of slice 10 | - | - | - | - |
| *ours:* limit in dollars, limit in tokens, and the help | `ngx-decaf-label` + `ngx-decaf-input`, twice; `p` | `type="number"`, `[min]="0"`, `data-testid="board-budget-usd"`, `board-budget-tokens`; empty is none, and goes as `null` | `theme.drawerSection`, `theme.drawerText` | below | `plugins/agents/src/ui/components/teams/pane.component.html`, `hierarchy-review-rounds` |
| *ours:* Save, in a row `justify-end` | `ngx-decaf-button` | `type="button" fill="outline" size="small"`, `data-testid="board-budget-save"`, off while nothing changed, `[loading]` while it sends | `theme.drawerSection` | `harness.board.budget.save` | the message to the agent, slice 11 |

`PATCH /tasks/:id` with only the ones that changed. States: a refusal is the alert of the page, and what was typed stays; a task that ended shows the lines and neither fields nor Save.

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.budget.usd` | Limit in dollars | Limite em dólares |
| `harness.board.budget.tokens` | Limit in tokens | Limite em tokens |
| `harness.board.budget.save` | Save limits | Salvar limites |
| `harness.board.budget.help` | It counts this task and the ones below it. | Conta esta tarefa e as que estão abaixo dela. |

## Tests first

`tests/unit/core/cost/cost-service.test.ts` (add): "all has the stored rows and the new ones, once each"; "a row recorded while the store is read is there".
`tests/unit/core/task/cost.test.ts`: "a row of the lead goes to the main task that was open"; "the tree has the reviews and the lead"; "two currencies are not summed".
`tests/unit/server/budget-service.test.ts` (add): a table of `check`: none set, and then no row is read; each cap one below and at the limit; tokens with an unknown price; the subtree of a task; the cap of a task above stops the one below; a row of the lead counts in its project.
`tests/unit/core/agent/agent.test.ts` (add): "a listener of the call of a provider that throws stops the turn, with its message stored and no reserve tried".
`tests/integration/core/task/task-flow.test.ts` (add): "a stop by the budget counts no failure and wakes nobody"; "a review that was stopped goes on from the checks".
`tests/integration/server/orchestration-budget.test.ts` (new; mock model with a price): "at the cap no other model call is made" (count the calls of the mock), "the task waits for the person and names the cap", "raised and tried again, it goes on in the same conversation", "a task that would start stays and says why, and starts after another is tried again", "with no cap an ordinary conversation makes the same calls as before", "at the cap an ordinary conversation fails with the text of the cap, keeps the message and calls no model", "the caps hold after a restart" (file adapter, opened twice), "a call of a continued run and one of a review have project, task, agent and run", "a limited device cannot change a cap".
`tests/integration/server/budget-http.test.ts` and `budget-persistence.test.ts` pass unchanged.
`plugins/board/src/ui/components/harness-board-page/harness-board-page.component.spec.ts` (add): "saves the limits, and an empty one removes it"; "says that the price is not known"; "the block of the cost has the parts of its map in order", with a cap and with none.

## Checks

```bash
npm --prefix plugins/board run build && npm run build
npx vitest run tests/unit/server/budget-service.test.ts tests/integration/server/budget-http.test.ts tests/integration/server/budget-persistence.test.ts tests/integration/server/orchestration-budget.test.ts tests/integration/core/task tests/unit/core/task tests/unit/core/cost tests/unit/core/agent   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
grep -rn "server/services" src/backend/core   # prints nothing: the core does not know the server
```

## Documentation in the same change

`workdocs/5-HowToUse.md` where the budget is described ("Budgets and caps"): a cap now stops the calls; with `HARNESS__AI__COST` off nothing is counted and no cap holds. README of the board page; `src/backend/core/AGENTS.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- A second service, table or setting for budgets.
- A cap on by default.
- A screen for the caps of project and company: spec `usage-budgets`.
- Other names for `PROVIDER_CALL_CHANNEL`, `CostService.all`, `budget.ts`, `useBudget` and `retry`: that spec uses them as they are here.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference: this slice has none to take. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state. The one check of the running tasks is the `setTimeout` of slice 13B, which reads memory.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine, private repository or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. This slice touches the path of the first one (`AgentLoopService`, the later turns of an agent or `session-auto-resume`): run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-14.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
