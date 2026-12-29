# Implementer, slice 6: the statement of a month

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 5 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-5.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person chooses a month and sees what each project cost, with its billing code, and takes it in a file.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/usage-budgets/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

**Load these skills before the first line of code. This is a step, not advice.** They are in `workdocs/ai/skills/<name>/SKILL.md`: `harness-ui-components`; `harness-plugin` with `references/decorators.md` and `references/updates.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`; `decaf-angular-pages`; and, before the commit, `decaf-code-smells` over your own difference. Name them in the report.

## Read first

1. **The bases, before the first line of code, in this order**: `workdocs/ui-ux-proposal/images/usage.png`, `workdocs/ui-ux-proposal/images/usage-cost.png`, then `workdocs/ui-ux-proposal/mockups/usage.html` and `workdocs/ui-ux-proposal/mockups/usage-cost.html`. `usage` is the frame with its tabs; what `usage-cost` adds enters it. Colour, font, size, radius and spacing never come from there.
2. `workdocs/ai/specs/features/teams/SCREENS.md` whole, and `workdocs/ai/reports/settings-standard/MOULD.md`: the same screens are a section of the settings.
3. `plugins/usage/src/ui/components/summary/`, `plugins/usage/src/ui/components/screens/`, `plugins/usage/src/ui/helpers/export.ts`, `plugins/usage/src/ui/handlers/heading.handler.ts`.
4. `src/backend/server/services/CostReportService.ts`.

## Server

`CostReportService.statement(month)`: `month` is `YYYY-MM`, not after the present one, else `400`. `{ month, lines: { projectId?, name?, billingCode?, currency, calls, inputTokens, outputTokens, cost, callsWithoutPrice }[], totals: { currency, calls, cost, callsWithoutPrice }[] }`. One line for each project and currency, by name, the calls of no project last. It adds up `CostService.saved(first day, last day)`. Route `GET /ai/cost/statement`, in `cost.controller.ts` and `device-routes.ts`; `HarnessCostClient.statement(month)`.

## The map of the screen

| Tab | Part of the base | Component of the kit and its props | Theme slot | Text key | Drawn already at |
| --- | --- | --- | --- | --- | --- |
| Statement, last tab | "Invoices" | the summary with `kind="statement"` (the input gains it): project, billing code, calls, tokens in and out, cost; one last row for each currency with the total, in `tfoot` | `table`, `headCell`, `cell`, `numeric` | `harness.ai.usage.statement.*` | `plugins/usage/src/ui/components/summary/summary.component.html:42` |
| Statement, head of the card | month | `ngx-decaf-select` `[disableClear]="true"`: the present month and the 11 before | `cardHead` | `harness.ai.usage.statement.month` | slice 4, the period |
| Statement, under the table | what is not counted | text, when `callsWithoutPrice` is above 0 | `moreError` is not for this: new slot `note` ← `tileNote` of the attribution | `harness.ai.usage.budget.noPrice` | - |
| title line | "Export CSV", "Export JSON" | the buttons that exist: with Statement open they give the statement, else the calls of the period, as today | - | exists | `plugins/usage/src/ui/layout/SettingsLayoutModel.ts:42` |

**Files.** `usageCsv` gains the columns `projectName`, `billingCode` and `attempt` **at the end**, so that who reads the first ones by position is not broken; names and codes come from `names(range)`. `statementCsv(statement)`: `month`, `project`, `billingCode`, `currency`, `calls`, `inputTokens`, `outputTokens`, `cost`, `callsWithoutPrice`, one line for each line, no totals; the file is `harness-statement-<YYYY-MM>.csv` or `.json`. Every cell goes through `cell`.

## States

Loading, failure with Retry, and empty with `harness.ai.usage.statement.none`. The present month says "until today".

| Key (`plugins/usage/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.ai.usage.view.statement` | Statement | Extrato |
| `harness.ai.usage.statement.title` | Statement of {month} | Extrato de {month} |
| `harness.ai.usage.statement.month` | Month | Mês |
| `harness.ai.usage.statement.untilToday` | until today | até hoje |
| `harness.ai.usage.statement.billing` | Billing code | Código de cobrança |
| `harness.ai.usage.statement.noProject` | No project | Sem projeto |
| `harness.ai.usage.statement.none` | No call in this month. | Nenhuma chamada neste mês. |

## Tests first

`tests/integration/server/cost-reports.test.ts` (add): "the statement has one line for each project and currency, and its total is the sum of the calls"; "a month that is not real, or is to come, is 400"; "names, conversations, agents and statement answer 200, 400 and 401".
`plugins/usage/src/ui/helpers/export.spec.ts` (add): "the new columns are the last ones"; "the statement as a file, with no cell that runs".
`plugins/usage/src/ui/components/screens/screens.component.spec.ts` (add): "the export gives the statement while it is open"; `plugins/usage/src/ui/components/summary/summary.component.spec.ts` (add): "draws the statement with a total for each currency".

## Checks

```bash
npm --prefix plugins/usage run build && npm run build
npx vitest run tests/integration/server/cost-reports.test.ts tests/integration/server/remote-device-routes.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/usage/src/ui/**/*.spec.ts'   # all pass
```

## Documentation in the same change

README of `summary` and `screens`; `plugins/usage/README.md`: the columns of the files; `PARITY.md`.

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

- Adding two currencies.
- A number of an invoice, a tax or a due date.
- Changing the order of the columns that exist.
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
2. Write `workdocs/ai/reports/REPORT-usage-budgets-6.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`. Then the map of the screen again, each row with `same` or `differs - why`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
