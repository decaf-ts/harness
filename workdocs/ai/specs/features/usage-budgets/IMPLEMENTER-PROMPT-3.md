# Implementer, slice 3: tell once, remember, and go on

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 2 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-2.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Every open page is told once when a limit is near or reached; each change of a limit is kept; and the tasks that waited for money start when there is money again.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/usage-budgets/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

## Read first

1. Skills, loaded before the first line of code: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/persistence.md` and `references/updates.md`. `src/backend/core/AGENTS.md`, section "Model decorator rules".
2. `src/backend/core/changes/ChangeLogService.ts` and `src/backend/server/services/ProjectActionsService.ts` (`by`); `src/backend/core/task/TaskFlowService.ts`, `retry` and `next` as slice 14 of `teams` left them: a `todo` whose `waiting.on` is `budget` starts by `retry`.
3. `src/shared/notices.ts`; `src/backend/server/events/notices.ts`, `noticeOf`, and the list of channels that `src/backend/server/events/sse.ts` listens to; `src/backend/server/updates/ProjectSource.ts`.
4. `src/backend/core/cost/CostService.ts`, `COST_ROW_EVENT_TYPE`.
5. `plugins/usage/src/ui/plugin.ts`; `plugins/core/src/ui/services/notices.service.ts`, `onNotice`; `getNgxToast` as `plugins/usage/src/ui/components/screens/screens.component.ts` uses it.

## What to build

**`BudgetLayer.alerted?: Record<string, string>`**: which alerts were told. The key is the limit: `limit`, `daily`, `provider:<id>`, `agent:<id>`; the value `<YYYY-MM or YYYY-MM-DD>:<warning or hard-stop>`. It is never answered by a route nor taken from a request.

**`src/backend/server/services/BudgetWatch.ts`** (new, given in `module.ts` as `BudgetService` is, started and stopped by `bootstrap.ts` beside the gate):
- Listens to `COST_ROW_EVENT_TYPE`. Many calls in one tick make one look (`setImmediate`). It looks at the layer of the installation and at the ones of the projects of those calls, nothing else.
- For each limit in `warning` or `hard-stop` whose value in `alerted` is another one: store it, then dispatch `budget/alert` `{ scope: "company" | "project"; projectId?; name; limit: <the key>; state }` on the bus. Stored first: a stop between the two loses a message, and never repeats one. From `hard-stop` back to `warning` in the same month nothing is told.
- `BudgetService.update` takes out of `alerted` the keys whose limit changed.
- One `setTimeout` to the next local midnight, `unref()`, armed again each time: dispatches `budget/changed` and calls `resumeWaiting()`.
- `resumeWaiting()`: for each task in `todo` with `waiting.on` `budget`, by priority and then by age, `flow.retry(id, { by: "program" })`; a `TaskTransitionError`, which is what a limit still reached answers, is left. A task `blocked` by the budget is not touched: the person tries it again, as slice 14 of `teams` says.
- A failure is `log.warn`; it never touches a call.
Storing `alerted` goes through one method of `BudgetService`, `markAlerted`, that writes only that field in the same queue as `update`. `update` and `markAlerted` run one at a time: a private `exclusive`, the shape of the one of `SettingsService`, around reading and writing.

**`BudgetService.update(input, by, context)`**: after it is stored, `changes.record({ by, subject: "budget", subjectId: "company" or the project id, action: "update", before, after })` with only the fields that changed, then `budget/changed` on the bus; `BudgetWatch` listens to it and calls `resumeWaiting()`. The controller gives `by` as `projects.controller.ts` does. When `record` fails the limit stays stored and the answer is `200`, with `log.error`.

**`GET /ai/budgets`** in `budget.controller.ts`: `{ company: HarnessBudgetView; projects: { projectId; name; archived; view: HarnessBudgetView }[]; alerts: { scope; projectId?; name; limit; label; spent; cap; currency; state }[] }`. Projects: every one that has a limit of any kind. `label` is the name of the agent or provider, else empty. Alerts: `hard-stop` before `warning`, then by how much of the limit is spent.

**Updates and notices**: `BUDGET_UPDATES = "Budget"` in `src/shared/updates.ts`; `src/backend/server/updates/BudgetSource.ts`, item `all`, `changed()` once for a tick on `budget/changed` and `budget/alert`. `HarnessNotice` gains `BudgetNotice { type: "budget"; scope: "company" | "project"; name: string; limit: string; state: "warning" | "hard-stop" }`; `noticeOf` maps `budget/alert`.
**`src/shared/remote/device-routes.ts`**: `GET /ai/budgets`.
**Client**: `HarnessUiApi.budgets()` and `updateBudget(body)`, types in `plugins/core/src/ui/api/types.ts`.

**Usage plugin**, `start()` of `plugins/usage/src/ui/plugin.ts`: `onNotice` for the type `budget` shows a toast, `getNgxToast().warning(...)` for `warning` and `.error(...)` for `hard-stop`, with the text below; stopped with the plugin. The state of the pages does not depend on it.

| Key (`plugins/usage/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.ai.usage.alert.warning` | {name}: the budget is near its limit. | {name}: o orçamento está perto do limite. |
| `harness.ai.usage.alert.reached` | {name}: the budget was reached. New calls stop. | {name}: o orçamento foi atingido. Novas chamadas param. |
| `harness.ai.usage.alert.company` | All projects | Todos os projetos |

With `onCap: "ask"` the second text is the same but for its end, `harness.ai.usage.alert.asks`: en "{name}: the budget was reached. You are asked before each turn.", pt "{name}: o orçamento foi atingido. Você é perguntado antes de cada turno."; `BudgetNotice` gains `ask: boolean`.

## Tests first

`tests/integration/server/budget-watch.test.ts` (new; mock model with a price, file adapter, a clock of its own): "tells once at the alert and once at the limit"; "a restart does not tell again"; "a new month and a changed limit tell again"; "who, before and after are kept"; "a raised limit starts the tasks that waited in todo"; "midnight starts the tasks that waited"; "a page that follows Budget is told of a change and of an alert"; "all limits are read, the ones at alert first"; "two changes at the same time are both kept"; "a limited device reads and does not change"; "the routes of the budgets answer 200, 400, 401 and 403".
`tests/integration/server/notices-stream.test.ts` (add): "an alert of the budget is a notice".
`plugins/usage/src/ui/plugin.spec.ts` (new): "an alert is a toast, and none while the plugin is off".

## Checks

```bash
npm --prefix plugins/usage run build && npm run build
npx vitest run tests/integration/server/budget-watch.test.ts tests/integration/server/budget-limits.test.ts tests/integration/server/budget-http.test.ts tests/integration/server/budget-persistence.test.ts tests/integration/server/notices-stream.test.ts tests/integration/server/remote-device-routes.test.ts tests/integration/server/live-route-coverage.test.ts tests/unit/server   # all pass
npm run test:frontend -- '../../../plugins/usage/src/ui/plugin.spec.ts'   # all pass
grep -rn "setInterval" src/backend/server/services/BudgetWatch.ts   # prints nothing
```

## Documentation in the same change

`workdocs/ai/skills/harness-plugin/references/updates.md`, the item `Budget`; `plugins/usage/README.md`; `workdocs/5-HowToUse.md`; `PARITY.md`.

## Refused

- Telling at every call.
- A message by e-mail.
- A table of alerts.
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
2. Write `workdocs/ai/reports/REPORT-usage-budgets-3.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
