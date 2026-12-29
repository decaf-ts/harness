# Implementer, slice 4: the page with its tabs, and the limits

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 3 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-3.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Usage has tabs, shows real budgets and names, and a person sets every limit in a window.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/usage-budgets/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

**Load these skills before the first line of code. This is a step, not advice.** They are in `workdocs/ai/skills/<name>/SKILL.md`: `harness-ui-components`; `harness-plugin` with `references/decorators.md` and `references/updates.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`; `decaf-angular-pages`; `harness-settings`; and, before the commit, `decaf-code-smells` over your own difference. Name them in the report.

## Read first

1. **The bases, before the first line of code, in this order**: `workdocs/ui-ux-proposal/images/usage.png`, `workdocs/ui-ux-proposal/images/usage-cost.png`, then `workdocs/ui-ux-proposal/mockups/usage.html` and `workdocs/ui-ux-proposal/mockups/usage-cost.html`. `usage` is the frame with its tabs; what `usage-cost` adds enters it. Colour, font, size, radius and spacing never come from there.
2. `workdocs/ai/specs/features/teams/SCREENS.md` whole, and `workdocs/ai/reports/settings-standard/MOULD.md`: the same screens are a section of the settings.
3. `plugins/usage/src/ui/` whole: `components/screens`, `components/attribution`, `components/summary`, `layout/SettingsLayoutModel.ts`, `handlers/heading.handler.ts`, `helpers/`, `transport/`, `places.spec.ts`.
4. `plugins/core/src/ui/components/settings/tabs/README.md`; `plugins/core/src/ui/components/harness-modal/README.md`; `plugins/core/src/ui/components/settings/item/README.md`.
5. `plugins/usage/src/shared/accounts.ts`; `plugins/board/src/ui/helpers/address.ts`.

## Server

`src/backend/server/services/CostReportService.ts` (new, given in `module.ts` as `BudgetService` is): `names(from, to)`: from `CostService.groups(from, to)`, the names of the ids that are there: `{ projects: Record<string, { name: string; billingCode?: string }>, tasks: Record<string, string>, agents: Record<string, string> }`. An id with no row has no entry. Route `GET /ai/cost/names` in `cost.controller.ts`; `400` as `groups`; in `device-routes.ts`. `HarnessCostClient` gains `names(range)`.

## The data

`DcfHarnessUsageScreensComponent` reads, together: `groups(range)`, `page(range, 1, 50)`, `names(range)`, `HarnessUiApi.budgets()`, and `GET /usage/accounts` by `UsageAccountTransport`, which gains `accounts(): Promise<UsageAccount[]>`. The first two fail as one, as today; a failure of names, budgets or accounts leaves its part as absent, and Budgets shows its own failure with Retry. When the item `Budget` changes, only the budgets are read again. The token `USAGE_ACCOUNT_TRANSPORT` is provided in the root by a factory like the one of `USAGE_COST_CLIENT`; the account group of the conversation goes on with its own inputs.
The period, 92 days when absent, is `7`, `14`, `30` or `92`. "Today", "month to date" and "projected" are always of the day and the month: when the period is shorter than the days gone in the month, read `groups` also from the first day of the month and give it to `monthRows`.
A name that is not there shows its id. `attributionOf`, `breakdownOf`, `drilldownOf` and `spendCharts` go on with ids; the template writes the name by a function `nameOf(kind, id)`.

## The address

`usageAddress(url)` in `plugins/usage/src/ui/helpers/address.ts`: `{ view: "overview" | "sessions" | "agents" | "budgets" | "statement"; project: string | null }`, an unknown view is `overview`. The screens read and write the address only when the path is `/usage` (input `routed = input(false)`, given `true` by `UsagePage`); in the settings the open tab is in memory. In this slice the tabs are Overview and Budgets; a view that has no tab yet is `overview`.
The orchestration page draws these same screens as a view, with the inputs `workspaceId` and `sessionId` that slice 16 of `teams` gave the component. With `workspaceId` not `undefined` there is no tab, alert, period, budget or address: what slice 16 draws stays as it is, and its spec passes with no change.

## The map of the screen

| Region, in order | Part of the base | Component of the kit and its props | Theme slot | Text key | Drawn already at |
| --- | --- | --- | --- | --- | --- |
| title line | "Usage & control", Export | the layout that exists: title and two buttons | - | exists | `plugins/usage/src/ui/layout/SettingsLayoutModel.ts:29` |
| title line | "Last 14 days", "All providers" | two `ngx-decaf-select` `[disableClear]="true"`, no `className`, in the head of the first card of Overview, since the layout has no place for a field of this component | `cardHead` | `harness.ai.usage.period.*`, `harness.ai.usage.allProviders` | `plugins/agents/src/ui/components/run/run.component.html:24` |
| over the tabs | alert banner of `usage-cost`, foot of the list | `ngx-decaf-alert` `[closable]="false" [animated]="false"`, `color="warning"` or `"danger"`, one for the worst alert, with "and {count} more", and `ngx-decaf-button` `fill="outline" size="small"` "See budgets" | - | `harness.ai.usage.alert.*` | `plugins/providers/src/ui/components/tabs/tabs.component.html:20` |
| tabs | Overview, Budgets | `ngx-decaf-harness-settings-tabs` `[tabs] [(activeIndex)]` with a template | - | `harness.ai.usage.view.*` | the same file, line 6 |
| Overview 1 | tiles | the ones drawn; "Today" gains "{percent}% against yesterday"; "Month to date" gains the limit by the input `budget`; "Projected" gains "{amount} under the limit" or "over" | `tile*` | exists, and `harness.ai.usage.vsYesterday`, `.underLimit`, `.overLimit` | `plugins/usage/src/ui/components/attribution/attribution.component.html:25` |
| Overview 2 | daily spend with its line; by project; by model | drawn; `[budget]` now given | as today | exists | `plugins/usage/src/ui/components/attribution/attribution.component.html:128` |
| Overview 3 | daily spend by project | drawn | as today | exists | `plugins/usage/src/ui/components/attribution/attribution.component.html:176` |
| Overview 4 | project → task → agent | the tree drawn, with tokens in and out, and for a project its limit with `ngx-decaf-progress size="small"` | `branch*`, `leaf`, `amount` | exists, `harness.ai.usage.tokensShort` | `plugins/usage/src/ui/components/attribution/attribution.component.html:186` |
| Overview 4 | columns model, retries, cost for success | retries and cost for each finished task are in Agents, slice 5; the model is in the table below | - | - | - |
| Overview 5 | "Budgets & guardrails" | the card drawn, `[budget] [guardrails]` now given, and at the end `ngx-decaf-button` `fill="outline" size="small"` "Edit", which opens Budgets | as today | exists, `harness.ai.usage.budget.edit` | `plugins/usage/src/ui/components/attribution/attribution.component.html:220` |
| Overview 5 | "Ask before expensive tool" | the line that exists, on when `askAbove` is set, with its amount; the words are of a request, since a tool has no price | `setting` | `harness.ai.usage.askBeforeExpensive`, new text below | `plugins/usage/src/ui/components/attribution/attribution.component.html:255` |
| Overview 6 | provider usage limits | the card drawn, `[providerLimits]` now given: one line for each window of an account that is `ok`, `label` "<provider> · <window>", `used` = `usedPercent`, `limit` = 100; a balance has no bar and is written as text: input `providerBalances` | as today, `meter` | exists, `harness.ai.usage.balanceLeft` | `plugins/usage/src/ui/components/attribution/attribution.component.html:327` |
| Overview 6 | requests per minute; memory of the graphics card | not drawn: nothing gives them | - | - | - |
| Overview 7 | table project → model; calls with "Show more" | drawn | as today | exists | `plugins/usage/src/ui/components/attribution/attribution.component.html:272`, `plugins/usage/src/ui/components/summary/summary.component.html:21` |
| Budgets 1 | which limits | `ngx-decaf-select`: "All projects" and each project; from the address, `project` | `cardHead` | `harness.ai.usage.budget.scope`, `.company` | as above |
| Budgets 2 | "Monthly cap": spent, limit, bar, state | `ngx-decaf-harness-settings-card` with `title`; item of the kit with text, `ngx-decaf-progress`, `ngx-decaf-badge` `size="small"` `color` `light`, `warning` or `error` | `list`, `meter` | `harness.ai.usage.budget.*` | `plugins/usage/src/ui/components/attribution/attribution.component.html:226` |
| Budgets 2 | the day, for each task, for each run, alert, at the limit, cheaper model, ask above | one `ngx-decaf-harness-settings-item` for each, `[theme]="harnessSettingsRowTheme" [literal]="false" [label] [helperText]`, the value as text at the right, "None" when absent | - | the same | `plugins/workspaces/src/ui/components/projects/projects.component.html:14` |
| Budgets 2, last | "Change" | `ngx-decaf-button` `color="primary" size="small"`, at the right | `cardHead` | `harness.ai.usage.budget.change` | - |
| Budgets 3 | limits of the providers and of the agents | two settings cards, one item for each, with bar and badge | `list`, `meter` | `harness.ai.usage.budget.providers`, `.agents` | `plugins/usage/src/ui/components/attribution/attribution.component.html:333` |
| Budgets 4 | every project with a limit, the ones at alert first | settings card; one item each: name, spent of limit, bar, badge; a click chooses it | `list` | `harness.ai.usage.budget.projects` | the same |
| Budgets 5 | "Budget changes are audited" | settings card "Changes" with `ngx-decaf-harness-settings-rows` `[rows] [total] [moreError] (moreEvent)`, `HarnessUiApi.changes("budget", <scope>, page, 10)` | - | `harness.ai.usage.budget.changes*` | the card "Changes" of `plugins/projects/src/ui/components/harness-project-settings/harness-project-settings.component.html` |
| - | sliders of the limits in `usage` | not drawn: the limit is typed in the window, which `usage-cost` draws as a field | - | - | - |
| - | Creator mode | not of this page | - | - | - |

Budgets is drawn by `DcfHarnessUsageScreensComponent` itself, in its template, with the slots of the attribution that it needs copied into its own `theme.ts`. A cost card with no call at all does not hide the tabs.

**The window "Change"**: `ngx-decaf-harness-modal` `[(open)] [title] size="default"`, `ngx-decaf-harness-modal-section` for each group, and in it, in order:

| Part | Component |
| --- | --- |
| failure | `ngx-decaf-alert` `color="danger" [closable]="false" [animated]="false"` |
| Limit of the month, limit of the day, for each task, for each run, ask above | `ngx-decaf-label` + `ngx-decaf-input` `type="number"`, empty is none, with the currency in the label |
| Currency | `ngx-decaf-label` + `ngx-decaf-input` `type="text"`, three letters |
| Alert at | `ngx-decaf-label` + `ngx-decaf-input` `type="number"`, percent, from 1 to 100 |
| At the limit | `ngx-decaf-select`: Stop, Ask |
| Cheaper model from the alert on | `ngx-decaf-checkbox` `[switcher]="true"` |
| Limits of providers, limits of agents | for each: `ngx-decaf-select` with the ones that have none, "Add", then one line each with a number field and an icon button to take it out |
| footer | `<div dcfModalFooter>`: Cancel `fill="outline" size="small"`, Save `color="primary" size="small"`, disabled while saving |

Save sends one `PUT /ai/budget` with the scope and only the fields that differ from the ones read when the window opened, so that a change made elsewhere meanwhile is not undone; a field that was emptied is `null`. `providerCaps` and `agentCaps` go whole, and only when they changed. `limit` and `currency` go together when one of the two changed, since an amount is of its currency. With nothing changed Save is disabled. The number is written with the decimal mark of the language; what is not a number shows beside the field and nothing is sent. A refusal shows in the alert, and what was typed stays. A window open while the same limits change elsewhere keeps what was typed.

## States

Loading and failure with Retry: the card of each tab, as the attribution does today. No call: Overview shows `ngx-decaf-harness-settings-empty` as today, Budgets works. No limit: Budgets shows the card with "None" in each line and "Change". Cost tracking off (`GET /ai/budgets` with no spend and `GET /ai/cost/groups` empty): the same as no call. A limited device: "Change" is there, and a `403` shows its reason in the window. Plugin off: the page leads to Home, as today.

| Key (`plugins/usage/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.ai.usage.subtitle` | What the AI calls cost, by provider, model, project, task and agent, and the limits you set. | Quanto custam as chamadas da IA, por provedor, modelo, projeto, tarefa e agente, e os limites que você define. |
| `harness.ai.usage.view.overview` | Overview | Visão geral |
| `harness.ai.usage.view.budgets` | Budgets | Orçamentos |
| `harness.ai.usage.period.label` | Period | Período |
| `harness.ai.usage.period.days` | Last {days} days | Últimos {days} dias |
| `harness.ai.usage.allProviders` | All providers | Todos os provedores |
| `harness.ai.usage.vsYesterday` | {percent}% against yesterday | {percent}% em relação a ontem |
| `harness.ai.usage.underLimit` | {amount} under the limit | {amount} abaixo do limite |
| `harness.ai.usage.overLimit` | {amount} over the limit | {amount} acima do limite |
| `harness.ai.usage.askBeforeExpensive` | Ask before an expensive request | Perguntar antes de uma requisição cara |
| `harness.ai.usage.balanceLeft` | {amount} left | {amount} restantes |
| `harness.ai.usage.alert.near` | {name} is at {percent}% of its limit. | {name} está em {percent}% do limite. |
| `harness.ai.usage.alert.full` | {name} reached its limit. | {name} atingiu o limite. |
| `harness.ai.usage.alert.more` | and {count} more | e mais {count} |
| `harness.ai.usage.alert.see` | See budgets | Ver orçamentos |
| `harness.ai.usage.budget.title` | Limits of the month | Limites do mês |
| `harness.ai.usage.budget.edit` | Edit | Editar |
| `harness.ai.usage.budget.change` | Change | Alterar |
| `harness.ai.usage.budget.save` | Save | Salvar |
| `harness.ai.usage.budget.cancel` | Cancel | Cancelar |
| `harness.ai.usage.budget.scope` | Limits of | Limites de |
| `harness.ai.usage.budget.company` | All projects | Todos os projetos |
| `harness.ai.usage.budget.none` | None | Nenhum |
| `harness.ai.usage.budget.month` | Limit of the month | Limite do mês |
| `harness.ai.usage.budget.day` | Limit of the day | Limite do dia |
| `harness.ai.usage.budget.task` | For each task | Para cada tarefa |
| `harness.ai.usage.budget.taskHint` | A limit written on the task itself comes first. | Um limite escrito na própria tarefa vem primeiro. |
| `harness.ai.usage.budget.run` | For each run | Para cada execução |
| `harness.ai.usage.budget.runHint` | One message and everything done to answer it, or one run of an agent. | Uma mensagem e tudo o que é feito para respondê-la, ou uma execução de um agente. |
| `harness.ai.usage.budget.askAbove` | Ask above | Perguntar acima de |
| `harness.ai.usage.budget.askAboveHint` | Asks before a request estimated over this amount. | Pergunta antes de uma requisição estimada acima deste valor. |
| `harness.ai.usage.budget.currency` | Currency | Moeda |
| `harness.ai.usage.budget.alert` | Alert at (%) | Alertar em (%) |
| `harness.ai.usage.budget.atLimit` | At the limit | No limite |
| `harness.ai.usage.budget.stop` | Stop | Parar |
| `harness.ai.usage.budget.ask` | Ask | Perguntar |
| `harness.ai.usage.budget.atLimitHint` | What was done is kept, and the task can go on later. | O que foi feito é mantido, e a tarefa pode continuar depois. |
| `harness.ai.usage.budget.cheaper` | Cheaper model from the alert on | Modelo mais barato a partir do alerta |
| `harness.ai.usage.budget.cheaperHint` | An agent uses its first reserve model that costs less. | Um agente usa o primeiro modelo reserva que custa menos. |
| `harness.ai.usage.budget.providers` | Limits of providers | Limites de provedores |
| `harness.ai.usage.budget.agents` | Limits of agents | Limites de agentes |
| `harness.ai.usage.budget.projects` | Projects with a limit | Projetos com limite |
| `harness.ai.usage.budget.add` | Add | Adicionar |
| `harness.ai.usage.budget.remove` | Take out the limit of {name} | Retirar o limite de {name} |
| `harness.ai.usage.budget.uncounted` | {amounts} in other currencies are not counted. | {amounts} em outras moedas não são contados. |
| `harness.ai.usage.budget.noPrice` | {count} calls with no known price are not counted. | {count} chamadas sem preço conhecido não são contadas. |
| `harness.ai.usage.budget.notNumber` | Write a number above zero. | Escreva um número acima de zero. |
| `harness.ai.usage.budget.changes` | Changes | Alterações |
| `harness.ai.usage.budget.changesNone` | No change yet. | Nenhuma alteração ainda. |
| `harness.ai.usage.budget.changed` | {field}: {before} → {after} | {field}: {before} → {after} |
| `harness.ai.usage.budget.you` | You | Você |
| `harness.ai.usage.budget.device` | Device {name} | Dispositivo {name} |

The keys that exist as text under `harness.ai.usage.budget` ("Budget") move to `harness.ai.usage.budget.heading` with the same texts, since a key cannot be a text and a group; every use of the old one changes in the same commit.

## Tests first

`plugins/usage/src/ui/components/screens/screens.component.spec.ts` (add): "the tabs are in order and the address keeps the open one"; "in the settings the address is not touched"; "the budget, its line, its rules and the limits of the providers have real numbers"; "projects, tasks and agents have their names, and one that is gone its id"; "the period and the provider read again, and month and day stay"; "a failure of the names leaves the ids"; "the worst alert is over the tabs and leads to the budgets"; "changes the limits of a project and sends null for an empty field"; "sends only the fields that changed"; "a refusal keeps what was typed"; "what is not a number sends nothing"; "with no call the budgets still work"; "a change of the budget reads only the budgets"; "no accessibility violation in each tab and in the window".
`plugins/usage/src/ui/places.spec.ts` stays true for the two places. `plugins/usage/src/ui/helpers/address.spec.ts` (new).
`tests/integration/server/cost-reports.test.ts` (new; booted as `cost-pages.test.ts`): "names what is in those days and leaves out what is gone".

## Checks

```bash
npm --prefix plugins/usage run build && npm run build
npm run test:frontend -- '../../../plugins/usage/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/integration/server/cost-reports.test.ts tests/integration/server/remote-device-routes.test.ts plugins/usage/tests tests/unit/structure   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/usage/src/ui/components   # prints nothing
```

## Documentation in the same change

README of `screens`, `attribution` and `summary`; `plugins/usage/README.md` and `AGENTS.md`; `workdocs/ai/skills/harness-ui/api.json`; `PARITY.md`.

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

- Moving the limits to a settings model of the plugin.
- A component for the budgets, for a bar or for the window.
- A limit changed by dragging.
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
2. Write `workdocs/ai/reports/REPORT-usage-budgets-4.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`. Then the map of the screen again, each row with `same` or `differs - why`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
