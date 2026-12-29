# Implementer, slice 5: conversations and agents

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 4 is approved and in your base (`workdocs/ai/reports/REPORT-usage-budgets-4.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person sees what each conversation and each agent cost, what a finished task costs, and what the tries that failed cost.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/usage-budgets/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

**Load these skills before the first line of code. This is a step, not advice.** They are in `workdocs/ai/skills/<name>/SKILL.md`: `harness-ui-components`; `harness-plugin` with `references/decorators.md` and `references/updates.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`; `decaf-angular-pages`; and, before the commit, `decaf-code-smells` over your own difference. Name them in the report.

## Read first

1. **The bases, before the first line of code, in this order**: `workdocs/ui-ux-proposal/images/usage.png`, `workdocs/ui-ux-proposal/images/usage-cost.png`, then `workdocs/ui-ux-proposal/mockups/usage.html` and `workdocs/ui-ux-proposal/mockups/usage-cost.html`. `usage` is the frame with its tabs; what `usage-cost` adds enters it. Colour, font, size, radius and spacing never come from there.
2. `workdocs/ai/specs/features/teams/SCREENS.md` whole, and `workdocs/ai/reports/settings-standard/MOULD.md`: the same screens are a section of the settings.
3. `plugins/usage/src/ui/components/summary/` and `plugins/usage/src/ui/components/screens/`, as slice 4 left them.
4. `src/backend/server/services/CostReportService.ts`; `src/backend/core/cost/days.ts`, `foldGroups`; `src/backend/core/cost/CostService.ts`, `ingest`, `record` and `page`.
5. `src/backend/core/agentic/AgenticRunService.ts`, `start`, `continueRun`, `runAgent`; `src/backend/core/task/TaskFlowService.ts`, `runStart`, `failed` and every call of `runs.continueRun` (`grep -n "continueRun(" src/backend/core/task/*.ts`); `src/backend/core/agent/AgentLoopService.ts`, where `taskId` goes in `assistant/message`.

## Server

- **The try of a call.** `CostRow.attempt?: number` (`@column("attempt")`), absent is 1. `AgenticRunRequest.attempt?` and `AgenticRunContinueInput.attempt?` → `RunState.attempt` → `AgentTurnOptions.attempt?` → the payload of `assistant/message`, beside `taskId` → `CostService.ingest` → `LlmCostRowInput.attempt?` → the row, stored only above 1. `TaskFlowService` gives `(task.attempts ?? 0) + 1` in every start and continue of a task: `attempts` counts the failures in a row, so a correction asked by a reviewer is not a try again.
- `foldGroups`: `CostGroup` gains `cacheSaved: number`: for each call with a `priceSnapshot` that has `inputPerMillion` and `cacheReadPerMillion`, `cacheReadTokens × (inputPerMillion − cacheReadPerMillion) / 1,000,000`, never under 0.
- `CostService.page` takes an optional `sessionId`, in the query of the store; `GET /ai/cost/page?sessionId=`.
- `CostReportService.sessions({ from, to, projectId, page, limit })`: the stored calls of those days with a `sessionId`, one line each: `{ sessionId, title?, deleted: boolean, workspaceId?, projectId?, calls, inputTokens, outputTokens, spend: { amount, currency }[], priceUnknown, lastAt }`. The most expensive first by the first amount, then the last used, then the id; the page is cut after the sum, since the order is of a sum that no store has. `limit` from 1 to 100, 50 when absent. Only the conversations of the page are read for their title.
- `CostReportService.agents({ from, to })`: for each `agentId`: `{ agentId, name?, calls, inputTokens, outputTokens, spend, priceUnknown, finishedTasks, costPerFinished?: { amount, currency }, retries, retrySpend }`. `finishedTasks`: the tasks `done` that have a call of that agent in those days. `costPerFinished`: the spend of the agent in tasks, with the ones that did not end, over them; only with one currency and one finished task or more. `retries`: different pairs of task and try above 1. `retrySpend`: the spend of the calls with a try above 1. The calls with no agent are one line with no `agentId`.
- Routes `GET /ai/cost/sessions`, `GET /ai/cost/agents`, in `cost.controller.ts` and `device-routes.ts`. `HarnessCostClient` gains `sessions(range, projectId, page, limit)`, `agents(range)`, and `page` an optional `sessionId`.

## The map of the screen

`DcfHarnessUsageSummaryComponent` draws the calls in a card with a table, "Show more" and its failure. It gains one input, `kind = input<"calls" | "sessions" | "agents">("calls")`, and `lines = input<readonly unknown[]>([])` typed as the union of the two answers; the head and the cells of the table change with `kind`, and everything else is the same.

| Tab | Part of the base | Component of the kit and its props | Theme slot | Text key | Drawn already at |
| --- | --- | --- | --- | --- | --- |
| Conversations | "spend per session" | the summary with `kind="sessions"`: conversation, project, calls, tokens in and out, cost, last call | `table`, `headCell`, `cell`, `numeric`, `secondary` | `harness.ai.usage.sessions.*` | `plugins/usage/src/ui/components/summary/summary.component.html:42` |
| Conversations | open one: its calls | the title is `ngx-decaf-button` `fill="clear" size="small" [ariaExpanded]`; under the table a second summary with `kind="calls"` and the calls of that conversation, 50 first; the run is the turn | the same | `harness.ai.usage.sessions.callsOf` | `plugins/usage/src/ui/components/summary/summary.component.html` |
| Conversations | open the conversation itself | `ngx-decaf-button` `fill="outline" color="default" size="small" [className]="harnessSettingsRowButtonClass"` with `ngx-decaf-icon name="external-link"` → `/workspace/<workspaceId>?sessionId=<id>`; not there for a deleted one or one with no folder | `cell` | `harness.ai.usage.sessions.open` | `plugins/commands/src/ui/components/list/list.component.html:66` |
| Agents | cost for each agent, finished tasks, cost for each one, retries and their waste | the summary with `kind="agents"`: agent, calls, tokens, cost, finished tasks, cost of each, tries again, their cost; a limit of the agent as `ngx-decaf-progress size="small"` under its name | the same, `meterBar` copied from the attribution | `harness.ai.usage.agents.*` | `plugins/usage/src/ui/components/summary/summary.component.html:42` |
| Overview | "Saved by cache" in money | the tile that exists: the amount of `cacheSaved`, and "{percent}% of the prompt" as its note | `tile*` | `harness.ai.usage.cacheHit` | `plugins/usage/src/ui/components/attribution/attribution.component.html:101` |

The tabs become Overview, Conversations, Agents, Budgets. Each new tab reads when it is opened the first time, and again with the period.

## States

Each table: loading, failure with Retry and empty of the summary, as today. "Show more" fails → the rows stay and the reason is under them. A project in the address filters Conversations, with the field of the projects of Budgets in the head of the card.

| Key (`plugins/usage/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.ai.usage.view.sessions` | Conversations | Conversas |
| `harness.ai.usage.view.agents` | Agents | Agentes |
| `harness.ai.usage.sessions.title` | Cost of each conversation | Custo de cada conversa |
| `harness.ai.usage.sessions.name` | Conversation | Conversa |
| `harness.ai.usage.sessions.last` | Last call | Última chamada |
| `harness.ai.usage.sessions.deleted` | deleted | excluída |
| `harness.ai.usage.sessions.untitled` | No title | Sem título |
| `harness.ai.usage.sessions.callsOf` | Calls of {name} | Chamadas de {name} |
| `harness.ai.usage.sessions.open` | Open {name} | Abrir {name} |
| `harness.ai.usage.agents.title` | Cost of each agent | Custo de cada agente |
| `harness.ai.usage.agents.finished` | Finished tasks | Tarefas concluídas |
| `harness.ai.usage.agents.perFinished` | Cost of each finished task | Custo de cada tarefa concluída |
| `harness.ai.usage.agents.retries` | Tries again | Novas tentativas |
| `harness.ai.usage.agents.retrySpend` | Cost of trying again | Custo de tentar de novo |
| `harness.ai.usage.agents.noAgent` | No agent | Sem agente |
| `harness.ai.usage.cacheHit` | {percent}% of the prompt came from the cache | {percent}% do prompt veio do cache |

## Tests first

`tests/integration/server/cost-reports.test.ts` (add): "300 conversations come by page, the most expensive first, none repeated"; "a deleted conversation keeps its line"; "the calls of one conversation by page"; "an agent has finished tasks, the cost of each and what trying again cost"; "two currencies give no cost of each". `tests/unit/core/cost/groups.test.ts` (add): "the money the cache saved, only with both prices known".
`tests/integration/core/task/task-flow.test.ts` (add): "a try after a failure stores its calls with the number of the try".
`plugins/usage/src/ui/components/summary/summary.component.spec.ts` (add): "draws conversations and agents with their columns"; "opens one conversation into its calls"; "a deleted one has no link". `plugins/usage/src/ui/components/screens/screens.component.spec.ts` (add): "a tab reads when it is opened, once"; "the cache tile says money".

## Checks

```bash
npm --prefix plugins/usage run build && npm run build
npx vitest run tests/integration/server/cost-reports.test.ts tests/integration/server/cost-pages.test.ts tests/integration/server/remote-device-routes.test.ts tests/unit/core/cost tests/integration/core/task tests/integration/core/studio/task-run.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/usage/src/ui/**/*.spec.ts'   # all pass
```

## Documentation in the same change

README of `summary` and `screens`; `src/backend/core/AGENTS.md` (`attempt`); `plugins/usage/README.md`; `PARITY.md`.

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

- A third table component: the one of the calls has the kind.
- Reading the title of every conversation of the period.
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
2. Write `workdocs/ai/reports/REPORT-usage-budgets-5.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`. Then the map of the screen again, each row with `same` or `differs - why`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
