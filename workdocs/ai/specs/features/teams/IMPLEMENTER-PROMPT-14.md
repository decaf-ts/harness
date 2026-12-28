# Implementer, slice 14: the budget that stops a run

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 13 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A cap that is reached stops the work before the next model call, says which cap, and the work goes on where it was when the person raises it.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 87 to 90.
2. `src/backend/server/services/BudgetService.ts` whole, `src/backend/server/models/budget.model.ts`, `src/backend/core/cost/CostRow.ts`.
3. `src/backend/core/agent/AgentLoopService.ts`, lines 1200 to 1235: a listener of `agent/pre-step` that answers `{ kind: "reject" }` ends the turn before the model call.
4. `src/backend/server/module.ts`, line 393: how `BudgetService` is made.

## Facts to respect

- A `Session` of a task has the workspace, not the project: the project comes from the **task**.
- `BudgetService.spend` reads the rows in memory of the cost service; after a restart they may not have the older ones. The cap needs the stored ones: use the reading that `GET /ai/cost?from=&to=` and `GET /ai/cost/totals` use (`src/backend/server/controllers/cost.controller.ts`), without a range if the service lets it. Keep the sum in memory and add each new row, so a check does not read the store at each step.
- A row with `priceKnown: false` has cost 0. A cap in money does not see it.
- A program of this computer (`claude-cli`) makes many calls of its own in one step: the gate stops the next step, not those.

## What to build

**`BudgetService.check(scope: { projectId?: string; provider?: string; taskId?: string; budgetUsd?: number; budgetTokens?: number }, ...args): Promise<BudgetStop | undefined>`**

```ts
export interface BudgetStop {
  cap: "company" | "project" | "provider" | "task";
  /** What was spent and the limit, in the unit of `unit`. */
  spent: number; limit: number; unit: "money" | "tokens"; currency?: string;
  /** Some call of this scope had no known price. */
  priceUnknown: boolean;
}
```
In this order: task (money, then tokens), provider, project, company. A cap that is not set is not a cap. The project and company caps stop at their `hardStopThreshold`, by the function that already says `hard-stop`. The routes of today answer the same.

**`src/backend/server/services/BudgetGate.ts`** (new): `registerBudgetGate(bus, { budget, sessions, tasks, flow })`, a listener of `agent/pre-step`, `waterfall`, returned as a disposer and registered in `bootstrap.ts` beside the flow.
- It acts on every conversation: an ordinary one is stopped by the caps of company and provider and of the project of its workspace, when they are set. **Nothing is set by default, so nothing changes for who has no cap.**
- On a stop, in a conversation of a task: `{ kind: "reject" }` and `flow.stopped(taskId, stop)`. In an ordinary one, and in the one of a lead: make the turn fail as a failed model call does, so that the conversation shows it as any failure (`turn/end` with `status: "failed"` and `error`, `AgentLoopService.ts`, line 1735): the listener throws a `HarnessError` named `BudgetReachedError`, code `402`, in place of answering `reject`, with the text "Budget reached: <cap>, <spent> of <limit>. Raise it in the settings and send again."
- A failure of the reading never stops the work: `log.warn` and go on.

**`TaskFlowService.stopped(taskId, stop)`**: `settle` to `blocked`, `waiting: { on: "budget", who: "person", why: "<cap>: <spent> of <limit>" }`, a `status` row. The end of the run that comes after it (`aborted`) is not a failure: it counts nothing. The tasks that would start next also ask `check` first, and stay `todo` with the same `waiting`. `retry` continues in the same conversation; with the cap still reached it answers `409` with the same text.
The caps of a task: `budgetUsd` and `budgetTokens` of slice 2, by `PATCH /tasks/:id`.
A task counts its own rows and those of its subtasks: its cap is of the subtree. The reviews count too (`taskId` of their runs).

**Cost rows**: each call of a run of a task has `projectId`, `taskId`, `agentId`, `runId`. If one is missing, give it in `AgentTurnOptions` where the run starts; do not write rows by hand.

**Drawer**: the block of the cost that exists shows cost and cap; add:

| Part | Component | Data |
| --- | --- | --- |
| cap in money, cap in tokens | `ngx-decaf-label` + `ngx-decaf-input` `type="number"`, twice | `budgetUsd`, `budgetTokens`; empty is none |
| Save, at the right | `ngx-decaf-button` | `PATCH /tasks/:id` |
| "price not known" | `ngx-decaf-badge` `color="warning"` | `TaskView.priceUnknown?: boolean`, filled where the cost of the card is filled today (`TaskService.view`, the reading of `harness-cost`) |

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.budget.usd` | Limit in dollars | Limite em dólares |
| `harness.board.budget.tokens` | Limit in tokens | Limite em tokens |
| `harness.board.budget.save` | Save limits | Salvar limites |
| `harness.board.budget.priceUnknown` | Price not known | Preço desconhecido |
| `harness.board.budget.help` | It counts this task and the ones below it. | Conta esta tarefa e as que estão abaixo dela. |

## Tests first

`tests/unit/server/budget-service.test.ts` (add): a table of `check`: none set; each cap one below and at the limit; tokens with an unknown price; the subtree of a task.
`tests/integration/server/orchestration-budget.test.ts` (new; mock model with a price): "at the cap no other model call is made" (count the calls of the mock), "the task waits for the person and names the cap", "raised and tried again, it goes on in the same conversation", "a task that would start stays and says why", "with no cap an ordinary conversation makes the same calls as before", "at the cap an ordinary conversation fails with the text of the cap and calls no model", "the caps hold after a restart".
`tests/integration/server/budget-http.test.ts` and `budget-persistence.test.ts` pass unchanged.
`plugins/board/src/ui/components/drawer/drawer.component.spec.ts` (add): "saves the limits, and an empty one removes it"; "says that the price is not known".

## Checks

```bash
npm --prefix plugins/board run build && npm run build
npx vitest run tests/unit/server/budget-service.test.ts tests/integration/server/budget-http.test.ts tests/integration/server/budget-persistence.test.ts tests/integration/server/orchestration-budget.test.ts tests/integration/core/task   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
grep -rn "server/services" src/backend/core   # prints nothing: the core does not know the server
```

## Documentation in the same change

`workdocs/5-HowToUse.md` where the budget is described; README of the drawer; `src/backend/core/AGENTS.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- A second service, table or setting for budgets.
- A cap on by default.
- A screen for the caps of project and company: a later spec.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. This slice touches the path of the first one (`AgentLoopService`, the later turns of an agent or `session-auto-resume`): run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-14.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
