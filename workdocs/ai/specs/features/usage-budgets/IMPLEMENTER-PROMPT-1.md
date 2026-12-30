# Implementer, slice 1: a limit is of the month, of the day, and of its currency

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 3 of `projects-page` is approved and in your base (`GET /projects/overview`, `tests/integration/server/projects-overview.test.ts`), and `TaskChecksService.last` (`workspace-checks-screen` 1) is there. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The state of every limit is the sum of the stored calls of the present month, or day, in the currency of the limit; and a limit can be taken away.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/usage-budgets/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

## Read first

1. Skills, loaded before the first line of code: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/persistence.md` and `references/updates.md`. `src/backend/core/AGENTS.md`, section "Model decorator rules".
2. `src/backend/core/cost/CostService.ts`, `all` (slice 14 of `teams`); `src/backend/core/cost/days.ts`, `localDay` and `dayRange`; `src/backend/core/cost/CostRow.ts`.
3. `src/backend/server/services/BudgetService.ts` and `src/backend/server/models/budget.model.ts`, as slice 14 of `teams` left them: `check`, and `view` with the source of the rows; `src/backend/core/task/budget.ts`, `BudgetStop` and `budgetText`; `src/backend/core/task/cost.ts`; `src/backend/server/services/BudgetGate.ts`.
4. Tests that hold what exists: `tests/unit/server/budget-service.test.ts`, `tests/integration/server/budget-http.test.ts`, `budget-persistence.test.ts`, `orchestration-budget.test.ts`. They pass without a change.

## What to build

**`src/backend/core/cost/spent.ts`** (new), a pure function with no store:

```ts
export type SpendPeriod = "month" | "day";
export interface SpendFilter { projectId?: string; provider?: string; agentId?: string; runId?: string }
export interface SpendSum {
  /** One amount for each currency, in capitals. */
  amounts: Record<string, number>;
  calls: number;
  /** Calls with no full known price; what is known of them is in `amounts`. */
  callsWithoutPrice: number;
}
/** Adds the calls of the present local month, or day, that pass the filter. */
export function spentIn(rows: readonly CostRow[], filter: SpendFilter, period: SpendPeriod, now: number): SpendSum
```
The first and the last moment of the period come once from `dayRange` of `days.ts`, and each row is compared by its `createdAt`: no date is made for a row. A row with a `runId` filter is not limited by the period.

**`budget.model.ts`**
- `BudgetLayer` gains `daily?: number`; `parseLayer` reads it when it is a number above 0.
- `normalizeBudgetLayer`: `limit: null` stores `0`, which is none; `0`, a negative number and a text are `400`, as today. **A request may bring only what changes**: with at least one field other than `scope`, `projectId`, `limit` and `currency`, an absent `limit` keeps the stored one (none for a scope with no layer) and an absent `currency` keeps the stored one (`DEFAULT_BUDGET_CURRENCY` with no layer). With no such field both are required, `400`, as the tests that exist say. `daily`: a number above 0 stores it, `null` takes it out, absent keeps it, anything else is `400`.
- `HarnessBudgetView` gains `daily: number | null`, `spentToday: number`, `dailyState: BudgetState`, `month: string` (`YYYY-MM`), `callsWithoutPrice: number`, `uncounted: { currency: string; amount: number }[]`.

**`BudgetService`**
- The clock is a dependency, `now?: () => number`, `Date.now` when absent.
- One private method, `sumOf(rows, filter, period, currency)`, is the only place that asks for a sum, by `spentIn`: it takes the amount of the currency of the layer, and gives the other ones as `uncounted`. The rows are the ones of `cost.all()`, for the routes too: `get` stops reading the memory of the process. A source with no `all` (the one of the unit tests that exist, whose rows have no `createdAt`) goes on by `spend`, as today. `spend`, `view` and the parts of `check` for the installation, the project and the provider use it. With no limit and no `daily` in the layer, `spentCurrency` and `spent` are as today: the first currency found.
- `check`: the caps of installation, project and provider are of the month; a row with no `projectId` goes on taking the one of its task. After the limit of the month of a layer, its `daily`, with `hardStopThreshold`. `BudgetStop` gains `period?: "month" | "day"`. `budgetText` ends with ` this month` or ` today` when `period` is there. The caps of a task are of the whole life of the task, as slice 14 made them.
- `get` is as today for the caller.

**Client**: the new fields, all optional, in `HarnessBudgetView` of `plugins/core/src/ui/workspace/workspace-api.ts` and of `src/frontend/src/app/services/harness-api.client.ts`, and `limit: number | null`, `daily?: number | null` in `HarnessBudgetUpdate`. The two copies stay: joining them is not of this slice.

## Tests first

`tests/unit/core/cost/spent.test.ts` (new): "adds by project, provider, agent, run and day"; "leaves out a call of another month"; "keeps two currencies apart and counts a call with no known price"; "a run is not cut by the month".
`tests/integration/core/cost/spend-month.test.ts` (new; file adapter, a clock of its own): "the sum is of the present month after a restart"; "a call of the last day of the month before is out and one of the first minute is in"; "a new month begins at zero"; "two calls at the same time are both in, and a repeated event once".
`tests/unit/server/budget-service.test.ts` (add): "a daily limit stops and says today"; "counts only the currency of the limit and names the others"; "null takes the limit away and nothing is stopped"; "says how many calls have no known price".
`tests/integration/server/budget-http.test.ts` (add): "limit null is stored as none, and an absent one is still 400 when nothing else changes"; "a request with only a daily limit keeps the limit and the currency".
`tests/integration/server/orchestration-budget.test.ts` (add): "a limit reached last month lets the call of this month go on".

## Checks

```bash
npm run build
npx vitest run tests/unit/core/cost tests/integration/core/cost tests/unit/server/budget-service.test.ts tests/integration/server/budget-http.test.ts tests/integration/server/budget-persistence.test.ts tests/integration/server/orchestration-budget.test.ts tests/integration/server/projects-overview.test.ts   # all pass
grep -n "\.totals()" src/backend/server/services/BudgetService.ts   # only inside spend
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`cost/`); `workdocs/5-HowToUse.md` where the budget is described: a limit is of the month; `PARITY.md`.

## Refused

- A table, a file or a second memory for the sums: `CostService.all` has the calls.
- A field `period` in the limits: they are of the month, and `daily` is of the day.
- Changing what a limit of a task counts.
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
2. Write `workdocs/ai/reports/REPORT-usage-budgets-1.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
