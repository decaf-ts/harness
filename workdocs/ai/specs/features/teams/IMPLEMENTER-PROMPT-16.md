# Implementer, slice 16: team, usage and history on the page

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 15B is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Three more views: who of the team is at work and on what; what the orchestration spent, by task, by agent and by model; and the past orchestrations of the workspace. No new component: each view is one that exists, with new inputs.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

0. The code to take for this slice is in `workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S16: read its "Rules for who copies" too.
1. `workdocs/ai/specs/features/teams/plan.md`: criteria 96 to 98 and 164 to 166.
2. `plugins/projects/src/ui/panels.ts`, how the canvas is a view (`asView`), and the slot `orchestration.view` of slice 15: every view has the inputs `workspaceId` and `sessionId`, both `input<string | null>(null)`; `sessionId` is `null` when the open conversation is no orchestration.
3. `plugins/agents/src/ui/components/teams/graph.component.ts`: inputs `hierarchy`, `agents`, `selectedNodeId`; output `selectNode`. `plugins/agents/src/ui/panels.ts` (slice 11 made it).
4. `plugins/usage/src/ui/components/screens/` and `attribution/`, whole, with `helpers/attribution.ts`: the part `usage-cost-overview`, and the table `usage-cost-attribution` with its slots. `src/backend/core/cost/days.ts`: `CostGroup`, `foldGroups`. `plugins/core/src/ui/components/settings/rows/README.md`, "A list read by page".
5. `src/backend/core/task/cost.ts` (slice 14): `CostLine`, `sumCost`, `taskOfRow`; `CostService.all`. `TaskGraphNode` (slice 15).

A view reads at the start, when an input changes, and again at each `BOARD_UPDATES` (`HARNESS_PAGE_UPDATES.observe`, as the board page); an old answer never replaces a newer one. A reading that fails shows `ngx-decaf-alert` `color="danger"` with `harnessErrorMessage`, and keeps what was on screen.

## View Team (agents plugin, order 30)

The component that exists, `ngx-decaf-harness-agents-team-graph` (`plugins/agents/src/ui/components/teams/graph.component.ts`), gains `workspaceId` and `sessionId`, both `input<string | null | undefined>(undefined)`, and `hierarchy` is no longer `required` (`input<AgentHierarchyView | undefined>()`). `asView = computed(() => this.workspaceId() !== undefined)`: as a view it reads `HarnessUiApi.hierarchy(teamId)`, with the `teamId` of the `orchestration` of the conversation, and the profiles; and it draws the states under the tree. Without the two inputs nothing changes: its specs pass unchanged. One more `@panel` in `plugins/agents/src/ui/panels.ts`: `id: "agents.team-at-work"`, `slot: "orchestration.view"`, `title: "agents.atWork.view"`, `order: 30`, `component: "DcfHarnessAgentsTeamGraphComponent"`.

The state comes from the tasks of the orchestration (`HarnessUiApi.board(null, null, sessionId)`). The function `agentStates(input: { tasks: readonly TaskView[]; members: readonly string[]; leadAgentId: string; leadRunning: boolean }): AgentAtWork[]`, with `AgentAtWork = { agentId: string; state: "works" | "waits" | "rests"; task?: { id: string; title: string }; why?: string; lastActivityAt?: number }`, is in `plugins/agents/src/ui/helpers/team-state.ts`, with its own test. For each agent, the first that fits:
1. **works**: a task of it is `in_progress` and has `lastActivityAt`, which the server answers only while a run is active (slice 13); or it reviews: a task is `in_review` with `waiting.on` `reviewer` and `waiting.who` this agent.
2. **waits**: a task of it is `in_review` or `blocked`, or `in_progress` with no activity (it divided the work and rests until the tasks below end).
3. else **rests**.
Of several tasks in the same state, the one changed last. An agent in two places of the tree has one line. The lead **works** while its conversation has a turn running, **waits** while its main task is open, and else rests: `running` of `HarnessUiApi.session(sessionId)`, read with the board. `HARNESS_WORKSPACE_PAGE` does not tell it; `SessionSummary` gains `running?: boolean`, which `GET /sessions/:id` already answers, and the board item is told when a turn begins or ends (slice 3).
The time is written with `Intl.RelativeTimeFormat` in the present language, by a function in the same helper: the one of the board belongs to another plugin.

## View Usage (usage plugin, order 40)

Server: `GET /board/usage?sessionId=` in `board.controller.ts` (`400` with no `sessionId`; one that is unknown answers zeros), `401` with no person; made by a pure function `orchestrationUsage(input: { sessionId: string; rows: readonly CostRow[]; tasks: readonly TaskView[]; reports: ReadonlyMap<string, number> })` in `src/backend/core/task/usage.ts`:

```ts
export interface OrchestrationUsage {
  /** The calls equal in day, task, agent, provider, model, currency and known price, added up (`foldGroups`). */
  rows: CostGroup[];
  /** Every task of the orchestration, also one with no call. A row of `rows` with no `taskId` is of a lead whose conversation has no main task yet. */
  tasks: { taskId: string; title: string; status: TaskStatus; reports: number; rounds: number }[];
  finished: number;
  costPerFinished?: { amount: number; currency: string };
}
```
- The rows that count are the ones of `CostService.all()` whose `sessionId` is the one of the lead or whose `taskId` is one of `tasks`, once each: never the rows in memory, which a restart loses. `tasks` are `TaskService.list({ sessionId })`, the cancelled ones included.
- Before they are added up, the `taskId` of each row becomes the one of `taskOfRow` (the calls of the lead before its first main task go to that one, as for the caps), with its own calls and not the ones below it: so the sum by task, by agent, by model and the total are the same number.
- `reports`: how many times its agent ended, the number of rows `report` in its thread. The field `attempts` of the task is not it: it goes back to 0. A new `TaskService.countReports(taskIds, ...args): Promise<Map<string, number>>` reads the messages once for all.
- `finished`: the tasks `done` that have no subtask. `costPerFinished` is the total by that number, only when it is above 0 and every price is known.

A reading for a limited device: `r("GET", "/board/usage", "read what an orchestration spent")` in `device-routes.ts`. The type goes in `plugins/core/src/ui/api/types.ts`, with `rows: HarnessCostRow[]`; `HarnessUiApi.boardUsage(sessionId)`.

**The view is the screen that exists**, `ngx-decaf-harness-usage-screens` (`plugins/usage/src/ui/components/screens/`), given to the slot by the usage plugin, which is the owner of what the calls cost: one more `@panel` in `plugins/usage/src/ui/panels.ts`, `id: "usage.orchestration"`, `slot: "orchestration.view"`, `title: "harness.ai.usage.orchestration.view"`, `order: 40`, `component: "DcfHarnessUsageScreensComponent"`.
- `screens` gains the inputs `workspaceId` and `sessionId`, both `input<string | null | undefined>(undefined)`. With `workspaceId` not `undefined` it is the view: it reads `HarnessUiApi.boardUsage(sessionId)` in place of `USAGE_COST_CLIENT`, does not join `UsageHeadingHandler.screens` (that joining is in the constructor today, where no input has its value: move it, with its `onDestroy`, to `ngOnInit`), does not draw `ngx-decaf-harness-usage-summary` nor "Show more", and gives `attribution` its new input. Without it nothing changes: its specs pass unchanged.
- `attribution` gains `orchestration = input<OrchestrationUsage | null>(null)` and `agentNames = input<Readonly<Record<string, string>>>({})`. With the first, after the overview it draws three cards with a table each, by task, by agent and by model, in place of the parts by period, by project, of the budget and of the limits. The three tables take the markup and the slots of `usage-cost-attribution`.
- `helpers/attribution.ts` gains `byKey(rows, field: "taskId" | "agentId" | "model"): AttributionRow[]`, from the group of `attributionOf`, and `modelFacts(rows): { cacheHit?: number; perMillion?: number }`, from the map of the code: `cacheHit` = `cacheRead / (cacheRead + input)` in whole percent, absent with nothing in both; `perMillion` = cost by a million of input, output and cache tokens, absent when a price is not known or there is no token.

## View History (board plugin, order 50)

Drawn by `DcfHarnessBoardViewsComponent` itself, in a template of its html, as it draws the board: the tab `history` is one of its own views, after the ones of the slot, order 50. It is a list with the components of a settings page.

Server: `GET /orchestrations?workspaceId=&page=&limit=` in `orchestrations.controller.ts` → `{ rows: OrchestrationRow[]; total: number }`, the newest first; `page` from 1, `limit` 1 to 100 (10 when absent), else `400`; `400` with no `workspaceId`. It answers the archived ones too. A reading for a limited device, in `device-routes.ts`.
```ts
export interface OrchestrationRow {
  sessionId: string; title: string; teamName?: string; createdAt: number; archived: boolean;
  state: "open" | "waits" | "done";
  done: number; total: number;
  cost?: CostLine;
}
```
A pure function `orchestrationRows` in `src/backend/core/task/history.ts` makes the rows of the page: the sessions with `orchestration` of the workspace, ordered by `createdAt` and then by id; only for the ones of the page, `TaskService.list({ sessionIds })` (a list in place of one id), read once for all, and `CostService.all()`. The state comes from its last main task: `done` → done; `in_review` or `blocked` with `waiting.who` `person` → waits; any other, or none → open. `total`: the tasks that are not divided and not cancelled; `done` of them. A team that was deleted has no `teamName`. `HarnessUiApi.orchestrations(workspaceId, page, limit)`.

A row opens `/orchestration/<workspace>?sessionId=<id>`, also for an archived one: its address opens as any other, only its row in the Workspace does not. The page of the list is `HARNESS_SETTINGS_ROWS_PAGE`, the number that the component `rows` asks for: the default 10 of the route is for who calls it with no `limit`.

## Map of the screen

Bases: Team, `workdocs/ui-ux-proposal/images/workspace-dark.png` (the list of who works, in the inspector) under the tree that exists; Usage, `images/usage-cost.png` and `mockups/usage-cost.html`; History, `images/projects.png` and `mockups/projects.html` (the table of activity).

| Part of the base, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| **Team.** the tree | `ngx-decaf-harness-agents-team-graph` | `data-testid="team-view-tree"` | as today | - | `plugins/agents/src/ui/components/teams/pane.component.html` |
| under it, a card with one line for each agent, the lead first and then in the order of the tree | `ngx-decaf-harness-settings-card` + `ngx-decaf-harness-settings-item` | `[literal]="true"`, `[label]` = the name, `[helperText]` = the reason or the last activity, `data-testid="'team-view-' + agentId"` | - | `agents.atWork.states` (title), `activity` | `plugins/commands/src/ui/components/list/list.component.html` |
| in the line, at the right: the title of its task, then its state | `ngx-decaf-button fill="clear" size="small"`, to `queryParams: { task: <id>, view: null }`, `queryParamsHandling: "merge"`, since only the view Board draws the drawer; `ngx-decaf-badge` `fill="light" size="small"`, works `success`, waits `warning`, rests `light` | `data-testid="'team-view-task-' + agentId"` | - | `works`, `waits`, `rests` | the same |
| **Usage.** the overview: total, tokens, average, saved by the cache, cost of each finished task | the card `usage-cost-overview` | - | as today | exists; `perFinished` | `attribution.component.html:3` |
| by task: task, state, calls, input, output, cost, tries, review rounds | card + the table | `data-testid="usage-orchestration-tasks"` | `tableWrap`, `table`, `headCell`, `cell`, `numeric` | below | `attribution.component.html:274` |
| by agent: agent (its name; a deleted one, its id), calls, input, output, cost | the same | `data-testid="usage-orchestration-agents"` | the same | below | the same |
| by model: model, provider, calls, input, output, from the cache, cost, cost for a million | the same | `data-testid="usage-orchestration-models"` | the same | below | the same |
| in the base, not drawn: charts by period, "Budget controls" | an orchestration is short, and the caps are of the spec `usage-budgets` | - | - | - | - |
| **History.** title of the card, one row for each: title, team and date under it; at the right tasks, cost, state, "Open" | `ngx-decaf-harness-settings-card` + `ngx-decaf-harness-settings-rows` `[rows] [total] [moreError] (moreEvent)` + `ngx-decaf-harness-settings-item` `[literal]="true"`; `ngx-decaf-badge` (open `primary`, waits `warning`, done `success`; archived `light`); `ngx-decaf-button type="button" fill="outline" size="small"`, last | `data-testid="'board-history-' + sessionId"`, `'board-history-open-' + sessionId` | - | below | `plugins/core/src/ui/components/settings/rows/README.md` |

| State | What is drawn |
| --- | --- |
| reading | `[loading]` of the card |
| it failed | `[error]` of the card with its Retry; the next page, `moreError` |
| no orchestration open (Team, Usage), or its team was deleted | `ngx-decaf-harness-settings-empty` inside the card, `agents.atWork.empty` or `gone`, `harness.ai.usage.orchestration.empty`; nothing is read |
| none in the workspace (History) | the same, `harness.board.history.empty` |
| a price not known | the amount when it is above 0, and `harness.ai.usage.priceUnknown` |
| plugin off (usage) | the tab is not there |

| Key | en | pt |
| --- | --- | --- |
| `agents.atWork.view` (agents catalogue) | Team | Equipe |
| `agents.atWork.works` / `agents.atWork.waits` / `agents.atWork.rests` | Working / Waiting / Resting | Trabalhando / Esperando / Descansando |
| `agents.atWork.activity` | Last activity {time} | Última atividade {time} |
| `agents.atWork.empty` | Open an orchestration to see its team. | Abra uma orquestração para ver a equipe. |
| `agents.atWork.gone` | The team of this orchestration was deleted. | A equipe desta orquestração foi excluída. |
| `agents.atWork.states` | Who is at work | Quem está trabalhando |
| `harness.ai.usage.orchestration.view` (usage catalogue) | Usage | Consumo |
| `harness.ai.usage.orchestration.empty` | Open an orchestration to see what it spent. | Abra uma orquestração para ver o que ela gastou. |
| `harness.ai.usage.orchestration.byTask` / `byAgent` / `byModel` | By task / By agent / By model | Por tarefa / Por agente / Por modelo |
| `harness.ai.usage.orchestration.task` / `agent` / `status` | Task / Agent / State | Tarefa / Agente / Estado |
| `harness.ai.usage.orchestration.tries` / `rounds` | Tries / Review rounds | Tentativas / Rodadas de revisão |
| `harness.ai.usage.orchestration.cacheHit` / `perMillion` | From the cache / Cost for a million tokens | Do cache / Custo por milhão de tokens |
| `harness.ai.usage.orchestration.noTask` / `noAgent` | No task yet / No agent | Ainda sem tarefa / Sem agente |
| `harness.ai.usage.orchestration.perFinished` | Cost of each finished task | Custo de cada tarefa concluída |
| `harness.board.history.view` (board catalogue) | History | Histórico |
| `harness.board.history.empty` | No orchestration in this workspace yet. | Ainda não há orquestrações neste workspace. |
| `harness.board.history.title` | Orchestrations of this workspace | Orquestrações deste workspace |
| `harness.board.history.under` | {team} · started {date} | {team} · início {date} |
| `harness.board.history.archived` | Archived | Arquivada |
| `harness.board.history.openPage` | Open | Abrir |
| `harness.board.history.open` / `harness.board.history.waits` / `harness.board.history.finished` | Open / Waits for you / Done | Aberta / Espera por você / Concluída |
| `harness.board.history.done` | {done} of {total} tasks done | {done} de {total} tarefas concluídas |

(Where a row has several keys separated by a slash, the texts are in the same order, and a short one takes the beginning of the first.) The state of a task is `harness.board.status.<status>`, which the application has.

## Tests first

`tests/unit/core/task/usage.test.ts`: "each row once, by task and by agent", with the sum of the tasks, the sum of the agents and the total equal, two main tasks in one conversation, the call that made the first one, and a conversation with no task; "two currencies are not summed"; "an unknown price says so"; "the reviews and the lead count"; "a divided task is not counted as finished twice".
`tests/integration/core/task/task-store.test.ts` (add): "the reports of several tasks are counted in one reading".
`tests/integration/server/orchestration-lead.test.ts` (add): the route, `200`, `400` and `401`, and the row of the table below.
`plugins/agents/src/ui/helpers/team-state.spec.ts`: a table of states, with the reviewer, the agent at rest with open subtasks, the lead, and an agent with two tasks.
`plugins/agents/src/ui/components/teams/graph.component.spec.ts` (add): "shows who works and on what, and follows a change"; "its task opens on the board"; "the view has the parts of its map in order". `plugins/usage/src/ui/components/attribution/attribution.component.spec.ts` and `helpers/attribution.spec.ts` (add): "the tables have the same totals"; "the share of the cache and the cost for a million of each model"; "the view of an orchestration has the parts of its map in order"; `screens/screens.component.spec.ts` (add): "with no orchestration it reads nothing"; "as a view it asks only for its orchestration". `plugins/board/src/ui/components/orchestration/views.component.spec.ts` (add): "lists the archived ones and opens one"; "the history has the parts of its map in order"; "the next page is asked once".
`orchestration-lead.test.ts` (add): "the past orchestrations come by page" (25 rows, pages of 10; two made in the same moment; `limit` 0).

The new route also gets its row in the table "every route of the orchestration asks who calls" of `tests/integration/server/orchestration-lead.test.ts`.

## Checks

```bash
npm --prefix plugins/agents run build && npm --prefix plugins/usage run build && npm --prefix plugins/board run build && npm run build
npx vitest run tests/unit/core/task tests/integration/core/task tests/integration/server/orchestration-lead.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/usage/src/ui/**/*.spec.ts'   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/agents/src/ui/components/teams plugins/board/src/ui/components/orchestration plugins/usage/src/ui/components --include=*.html   # prints nothing
```

## Documentation in the same change

README of `teams` (the tree as a view), of `orchestration` (the history), and of `screens` and `attribution` (their new inputs, with who gives them); `plugins/agents/README.md`, `plugins/board/README.md`, `plugins/usage/README.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `decaf-angular-pages`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- A second reading of prices: the rows have the cost.
- Changing what the page of the usage of the application shows. A table of costs in another plugin.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code that the map does not list for this slice (`workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S16), or a block it marks as of a third party. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state. The one check of the running tasks is the `setTimeout` of slice 13B, which reads memory.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine, private repository or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-16.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
