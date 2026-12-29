# Implementer, slice 7: what the next call may cost

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 6 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-6.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Under the composer a person reads about how much the next message costs; in the card of a task, about how much is left to spend, as the graph says it; and an expensive request asks first.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/usage-budgets/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

**Load these skills before the first line of code. This is a step, not advice.** They are in `workdocs/ai/skills/<name>/SKILL.md`: `harness-ui-components`; `harness-plugin` with `references/decorators.md` and `references/updates.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`; `decaf-angular-pages`; and, before the commit, `decaf-code-smells` over your own difference. Name them in the report.

## Read first

1. **The bases, before the first line of code, in this order**: `workdocs/ui-ux-proposal/images/usage.png`, `workdocs/ui-ux-proposal/images/usage-cost.png`, then `workdocs/ui-ux-proposal/mockups/usage.html` and `workdocs/ui-ux-proposal/mockups/usage-cost.html`. `usage` is the frame with its tabs; what `usage-cost` adds enters it. Colour, font, size, radius and spacing never come from there.
2. `workdocs/ai/specs/features/teams/SCREENS.md` whole, and `workdocs/ai/reports/settings-standard/MOULD.md`: the same screens are a section of the settings.
   The line under the composer and the card of a task are in `workdocs/ui-ux-proposal/images/workspace-light.png` and `workdocs/ui-ux-proposal/images/board.png` ("est $2.10" in the card, "Budget cap" in the drawer): open them too.
3. `src/backend/core/cost/CostService.ts`, `priceFor`; `src/backend/core/ai/pricing.ts`, `computeCost`; `src/backend/server/services/CostReportService.ts`, `BudgetGate.ts`.
4. `plugins/workspaces/src/ui/components/chat/chat.component.ts`, `footerCounters` (247), and its template; `plugins/core/src/ui/workspace/workspace-api.ts`.
5. `src/backend/core/task/cost.ts`, `projectCost` and `CostProjection`, and `src/backend/server/controllers/board.controller.ts`, where it is called (slice 15B of `teams`); `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html`, the block `board-drawer-cost`, and `plugins/board/src/ui/services/task.service.ts`, `DcfHarnessBoardTaskService` (slices 11 and 14 of `teams`).

## Server

`CostReportService`:
- `nextCall({ sessionId, provider, model })`: `{ known: false }` with no price for the provider and model or no stored call of the conversation. Else `{ known: true, amount, currency }`: the last call gives the size of the request, `inputTokens + cacheReadTokens + cacheWriteTokens`; at the price of the cache for the part that came from it, when the last call had the same provider and model and that price is known, else at the price of the input; plus the mean of `outputTokens` of the last 10 calls at the price of the output. By `computeCost`.
- `leftOf(taskId)`: `projectCost(taskId, tasks, rows, Date.now())` and no calculation of its own, with `tasks` = `tasks.list({})` and `rows` = `cost.all()`. `board.controller.ts` gives `projectCost` the same two lists, whatever the scope of the graph on screen: finished tasks of the same agent in another folder are also what it is compared with. The answer is its `CostProjection`. An unknown task is `404`.
Route `GET /ai/cost/estimate`: with `sessionId`, `provider` and `model`, or with `taskId`; neither or both is `400`. In `device-routes.ts`.

**`BudgetGate`**, after the check of the limits: with `askAbove` in the layer and `nextCall` known, in the same currency and above it → the same question of slice 2, `toolName: "budget_continue"`, reason "This request may cost about <amount>.", with the same `signal` and the same rule for a turn that the person stopped. Allowed, it holds until the end of the turn; denied, the turn ends as a limit that stops, with that text. For a program of this computer that makes its own calls, only the first one is estimated.

## The map of the screen

| Where | Part of the base | Component of the kit and its props | Theme slot | Text key | Drawn already at |
| --- | --- | --- | --- | --- | --- |
| line under the composer | cost preview | one more entry in `footerCounters`: `id: "estimate"`, `icon: "coin"`, the amount as label; read by `HARNESS_WORKSPACE_API.nextCallCost(sessionId, provider, model)` when a turn ends and when the model changes, never on a timer; not known or refused → no entry | `footerItem`, `footerCounter*` | `harness.workspace.footer.estimate` | `plugins/workspaces/src/ui/components/chat/chat.component.html:97` |
| card of the board, "est $2.10" | not drawn here: the card of the board is of the spec `board-columns`, slice 9 | - | - | - |
| drawer of a task, block of the cost | after the cap and its bar | one line, as the ones of the block: label and amount, `data-testid="board-cost-left"`; drawn only for a task that is not ended | `costRow` | `harness.board.budget.left`, `harness.board.budget.leftUnknown` | `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html`, `board-cost-cap` |

The graph is not touched: slice 15B of `teams` already draws the projection of the whole and of the chosen branch. In the drawer, `DcfHarnessBoardTaskService` reads `HarnessUiApi.taskCostLeft(taskId)` with the thread and the evidence, in a signal `left`; a failure of it leaves the line out and touches nothing else.

| Key (`plugins/workspaces/src/ui/i18n, plugins/board/src/ui/i18n, by the first words of the key`) | en | pt |
| --- | --- | --- |
| `harness.workspace.footer.estimate` | Next message: about {count} | Próxima mensagem: cerca de {count} |
| `harness.board.budget.left` | Left to spend, about | Falta gastar, cerca de |
| `harness.board.budget.leftUnknown` | No finished task to compare with | Nenhuma tarefa concluída para comparar |

## Tests first

`tests/integration/server/cost-estimate.test.ts` (new): "the next call is estimated from the last one and the price of the chosen model"; "with no price or no call it is not known"; "what is left comes from finished tasks of the same agents" (by hand); "the card and the graph say the same number" (`GET /ai/cost/estimate?taskId=` and `projection` of that node in `GET /graph`); "an unknown task is 404, neither or both scopes 400, and no credential 401".
`tests/integration/server/budget-limits.test.ts` (add): "asks above the amount, and denied makes no call"; "a stop of the person ends that question too".
`plugins/workspaces/src/ui/components/chat/chat.component.spec.ts` (add): "says about how much the next message costs, reads again when a turn ends or the model changes, and says nothing when it is not known".
`plugins/board/src/ui/components/harness-board-page/harness-board-page.component.spec.ts` (add): "says what is left, or that it is not known".

## Checks

```bash
npm --prefix plugins/usage run build && npm --prefix plugins/board run build && npm --prefix plugins/workspaces run build && npm run build
npx vitest run tests/integration/server/cost-estimate.test.ts tests/integration/server/budget-limits.test.ts tests/integration/server/remote-device-routes.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
grep -rln "projectCost" src/backend --include=*.ts   # cost.ts, board.controller.ts and CostReportService.ts
```

## Documentation in the same change

README of the chat of the workspace and of the board page; `workdocs/5-HowToUse.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- `workdocs/ai/specs/features/teams/SCREENS.md` holds whole. The map above is the screen: nothing outside it is drawn.
- No new component. Only the components named in the map, from the library, the core plugin and this plugin.
- Style only in the `theme.ts` of the component, as Tailwind utilities and `var(--dcf-harness-*)` tokens of `plugins/core/src/ui/styles/TOKENS.md`, with the `dark:` pair in the same string. No literal colour, no size by hand, no `style`, no BEM or semantic class, no `[unstyled]` button of action, no `className` of look on a select or an input. A slot that nothing uses any more is removed from the interface and the map.
- Action buttons at the right, the main one last. In a window they go in `<div dcfModalFooter>`, with no class.
- Every text is a key, in `en` and in `pt`, written here. No raw text in a template.
- Contrast of 4.5:1 or more in light and dark; every action by keyboard; it holds at 390 px.
- No browser, development server, Storybook or Playwright. In the report write "not seen in a browser".
- Specs render the real component with `TestBed`, select by role, `data-testid` or data attribute, and never replace a component of the kit by a mock.

## Refused

- A second calculation of what is left: `projectCost` has it.
- Drawing the projection again in the graph.
- Calling a model to estimate.
- A new slot, a new panel or a chip in the composer.
- An amount without "about".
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
2. Write `workdocs/ai/reports/REPORT-usage-budgets-7.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`. Then the map of the screen again, each row with `same` or `differs - why`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
