# Implementer, slice 16: team, usage and history on the page

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 15 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Three more views: who of the team is at work and on what; what the orchestration spent, by task and by agent; and the past orchestrations of the workspace.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. Skills: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular-component`, `decaf-angular-testing`.
2. `plugins/projects/src/ui/panels.ts`, the view `orchestration-graph` and the slot `orchestration.view` of slice 15: every view has the inputs `workspaceId` and `sessionId`, both `input<string | null>(null)`; `sessionId` is `null` when the open conversation is no orchestration.
3. `plugins/agents/src/ui/components/teams/graph.component.ts`: inputs `hierarchy`, `agents`, `selectedNodeId`; output `selectNode`. `plugins/agents/src/ui/panels.ts` (slice 11 made it).
4. `plugins/usage/src/ui/components/attribution/attribution.component.html`, the part `usage-cost-attribution`: how a table of costs is drawn, inside a region that scrolls, with its caption; `theme.ts` beside it (`tableWrap`, `table`, `headCell`, `cell`, `numeric`); why it is a native `table` (its README).
5. `src/backend/core/task/cost.ts` (slice 14): `CostLine`, `sumCost`, `taskOfRow`; `CostService.all`. `TaskGraphNode` (slice 15).

A view reads at the start, when an input changes, and again at each `BOARD_UPDATES` (`HARNESS_PAGE_UPDATES.observe`, as the board page); an old answer never replaces a newer one. A reading that fails shows `ngx-decaf-alert` `color="danger"` with `harnessErrorMessage`, and keeps what was on screen.

## View Team (agents plugin, order 30)

New component `plugins/agents/src/ui/components/team-at-work/`, `DcfHarnessAgentsTeamAtWorkComponent`, `ngx-decaf-harness-agents-team-at-work`; one more `@panel` in `plugins/agents/src/ui/panels.ts`: `id: "agents.team-at-work"`, `slot: "orchestration.view"`, `title: "agents.atWork.view"`, `order: 30`.

| Part | Component that exists | Inputs |
| --- | --- | --- |
| the tree | `ngx-decaf-harness-agents-team-graph` | `[hierarchy]` = `HarnessUiApi.hierarchy(teamId)`, with the `teamId` of the `orchestration` of the conversation; `[agents]`; `[selectedNodeId]` and `(selectNode)`, kept in the component |
| state of each agent, below the tree, one line each, the lead first and then in the order of the tree | `ngx-decaf-badge` (`color`: works `success`, waits `warning`, rests `light`) and text | the name; the state; the title of its task, as an `ngx-decaf-button` (`[unstyled]="true"`) that goes to `queryParams: { task: <id>, view: null }`, `queryParamsHandling: "merge"`, since only the view Board draws the drawer; `waiting.why` when it waits; the last activity when it works |
| no orchestration open, or its team was deleted | `ngx-decaf-empty-state` with `[title]=""` and `subtitle` | `agents.atWork.empty`, or `agents.atWork.gone` |

The state comes from the tasks of the orchestration (`HarnessUiApi.board(null, null, sessionId)`). The function `agentStates(input: { tasks: readonly TaskView[]; members: readonly string[]; leadAgentId: string; leadRunning: boolean }): AgentAtWork[]`, with `AgentAtWork = { agentId: string; state: "works" | "waits" | "rests"; task?: { id: string; title: string }; why?: string; lastActivityAt?: number }`, is in `plugins/agents/src/ui/helpers/team-state.ts`, with its own test. For each agent, the first that fits:
1. **works**: a task of it is `in_progress` and has `lastActivityAt`, which the server answers only while a run is active (slice 13); or it reviews: a task is `in_review` with `waiting.on` `reviewer` and `waiting.who` this agent. A holder is not the sign: a run that goes on has none.
2. **waits**: a task of it is `in_review` or `blocked`, or `in_progress` with no activity (it divided the work and rests until the tasks below end).
3. else **rests**.
Of several tasks in the same state, the one changed last. An agent in two places of the tree has one line. The lead **works** while its conversation has a turn running, **waits** while its main task is open, and else rests: `running` of `HarnessUiApi.session(sessionId)`, read with the board. `HARNESS_WORKSPACE_PAGE` does not tell it; `SessionSummary` gains `running?: boolean`, which `GET /sessions/:id` already answers, and the board item is told when a turn begins or ends (slice 3).
The time is written with `Intl.RelativeTimeFormat` in the present language, by a function in the same helper: the one of the board belongs to another plugin.

## View Usage (board plugin, order 40)

Server: `GET /board/usage?sessionId=` in `board.controller.ts` (`400` with no `sessionId`; one that is unknown answers zeros), made by a pure function `orchestrationUsage(input: { sessionId: string; rows: readonly CostRow[]; tasks: readonly TaskView[]; reports: ReadonlyMap<string, number> })` in `src/backend/core/task/usage.ts`:

```ts
export interface OrchestrationUsage {
  totals: CostLine;
  /** `taskId` is null for the calls of a lead whose conversation has no main task yet. */
  tasks: (CostLine & { taskId: string | null; title: string; status: TaskStatus | null; attempts: number; rounds: number })[];
  /** `agentId` is null for a call that names none. */
  agents: (CostLine & { agentId: string | null })[];
  finished: number;
  costPerFinished?: { amount: number; currency: string };
}
```
- `rows` are the ones of `CostService.all()` whose `sessionId` is the one of the lead or whose `taskId` is one of `tasks`, once each: never the rows in memory, which a restart loses. `tasks` are `TaskService.list({ sessionId })`, the cancelled ones included.
- Each row goes to one task, by `taskOfRow` (the calls of the lead before its first main task go to that one, as for the caps), with its own calls and not the ones below it, so the sum of the tasks, the sum of the agents and the total are the same number. A line for each task, also with no call.
- `CostLine` and the rule of two currencies are the ones of `sumCost`.
- `attempts`: how many times its agent ended, the number of rows `report` in its thread. The field `attempts` of the task is not it: it goes back to 0. A new `TaskService.countReports(taskIds, ...args): Promise<Map<string, number>>` reads the messages once for all.
- `finished`: the tasks `done` that have no subtask. `costPerFinished` is the total by that number, only when it is above 0 and every price is known.

A reading for a limited device: `r("GET", "/board/usage", "read what an orchestration spent")` in `device-routes.ts`. `HarnessUiApi.boardUsage(sessionId)`.

New component `plugins/board/src/ui/components/usage/`, `DcfHarnessBoardUsageComponent`, `ngx-decaf-harness-board-usage`: the totals (tokens in and out, calls, cost, cost of each finished task) as the lines `costRow` of the drawer, and two tables, by task and by agent, drawn as the one of `attribution.component.html` (a native `table` is allowed here for the reason in its README; no other native control). Columns by task: task, state (`harness.board.status.<status>`), calls, input, output, cost, tries, review rounds; by agent: agent (its name, as the board page reads the profiles; a deleted one, its id), calls, input, output, cost. `priceKnown` false shows the amount when it is above 0, and `harness.board.budget.priceUnknown`. With no `sessionId`: `ngx-decaf-empty-state`, `harness.board.usage.empty`, and nothing is read.

## View History (board plugin, order 50)

New component `plugins/board/src/ui/components/history/`, `DcfHarnessBoardHistoryComponent`, `ngx-decaf-harness-board-history`: the conversations of the workspace with `orchestration`, the newest first. Two readings and the names of the teams, never one for each line:
- `HarnessUiApi.sessions()`, filtered by `workspaceId` and `orchestration`: it answers the archived ones too;
- `HarnessUiApi.graph(null, workspaceId)`: the main tasks of a conversation are the nodes with no `parentId` and its `sessionId`; the ones below come by `parentId`; the cost is the sum of the `treeCost` of its main tasks (two currencies, or a price not known, as in the view Usage);
- `HarnessUiApi.hierarchies()` for the name of the team; a deleted one shows a dash.

Columns: title, team, date (`Intl.DateTimeFormat` of `createdAt`), state, tasks, cost. The state comes from its last main task: `done` → done; `in_review` or `blocked` with `waiting.who` `person` → waits for you; any other, or none → open. Tasks: the ones that are not divided and not cancelled, `{done} of {total}`. The title is an `ngx-decaf-button` (`[unstyled]="true"`, `data-testid="board-history-open-<sessionId>"`) that goes to `/orchestration/<workspace>?sessionId=<id>`, also for an archived one: its address opens as any other, only its row in the Workspace does not. Drawn as the same table. Empty: `ngx-decaf-empty-state`.

The two board views register themselves in the slot by the plugin's own `panels`, in a new file `plugins/board/src/ui/panels.ts`: `board.usage` (`harness.board.usage.view`, 40) and `board.history` (`harness.board.history.view`, 50).

| Key | en | pt |
| --- | --- | --- |
| `agents.atWork.view` (agents catalogue) | Team | Equipe |
| `agents.atWork.works` / `agents.atWork.waits` / `agents.atWork.rests` | Working / Waiting / Resting | Trabalhando / Esperando / Descansando |
| `agents.atWork.activity` | Last activity {time} | Última atividade {time} |
| `agents.atWork.empty` | Open an orchestration to see its team. | Abra uma orquestração para ver a equipe. |
| `agents.atWork.gone` | The team of this orchestration was deleted. | A equipe desta orquestração foi excluída. |
| `harness.board.usage.view` (board catalogue) | Usage | Consumo |
| `harness.board.usage.empty` | Open an orchestration to see what it spent. | Abra uma orquestração para ver o que ela gastou. |
| `harness.board.usage.byTask` / `harness.board.usage.byAgent` | By task / By agent | Por tarefa / Por agente |
| `harness.board.usage.task` / `harness.board.usage.agent` / `harness.board.usage.status` | Task / Agent / State | Tarefa / Agente / Estado |
| `harness.board.usage.input` / `harness.board.usage.output` / `harness.board.usage.cost` | Input tokens / Output tokens / Cost | Tokens de entrada / Tokens de saída / Custo |
| `harness.board.usage.attempts` / `harness.board.usage.calls` / `harness.board.usage.rounds` | Tries / Calls / Review rounds | Tentativas / Chamadas / Rodadas de revisão |
| `harness.board.usage.noTask` / `harness.board.usage.noAgent` | No task yet / No agent | Ainda sem tarefa / Sem agente |
| `harness.board.usage.perFinished` | Cost of each finished task | Custo de cada tarefa concluída |
| `harness.board.history.view` | History | Histórico |
| `harness.board.history.empty` | No orchestration in this workspace yet. | Ainda não há orquestrações neste workspace. |
| `harness.board.history.name` / `harness.board.history.team` / `harness.board.history.when` | Title / Team / Started | Título / Equipe / Início |
| `harness.board.history.state` / `harness.board.history.tasks` | State / Tasks | Estado / Tarefas |
| `harness.board.history.open` / `harness.board.history.waits` / `harness.board.history.finished` | Open / Waits for you / Done | Aberta / Espera por você / Concluída |
| `harness.board.history.done` | {done} of {total} tasks done | {done} de {total} tarefas concluídas |

(Where a row has several keys separated by a slash, the texts are in the same order.)

## Tests first

`tests/unit/core/task/usage.test.ts`: "each row once, by task and by agent", with the sum of the tasks, the sum of the agents and the total equal, two main tasks in one conversation, the call that made the first one, and a conversation with no task; "two currencies are not summed"; "an unknown price says so"; "the reviews and the lead count"; "a divided task is not counted as finished twice".
`tests/integration/core/task/task-store.test.ts` (add): "the reports of several tasks are counted in one reading".
`tests/integration/server/orchestration-lead.test.ts` (add): the route, `200`, `400` and `401`, and the row of the table below.
`plugins/agents/src/ui/helpers/team-state.spec.ts`: a table of states, with the reviewer, the agent at rest with open subtasks, the lead, and an agent with two tasks.
`team-at-work.component.spec.ts`: "shows who works and on what, and follows a change"; "its task opens on the board"; `usage.component.spec.ts`: "the tables have the same totals"; "with no orchestration it reads nothing"; `history.component.spec.ts`: "lists the archived ones and opens one"; "reads once for all the lines".

The new route also gets its row in the table "every route of the orchestration asks who calls" of `tests/integration/server/orchestration-lead.test.ts`.

## Checks

```bash
npm --prefix plugins/agents run build && npm --prefix plugins/board run build && npm run build
npx vitest run tests/unit/core/task tests/integration/core/task tests/integration/server/orchestration-lead.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/agents/src/ui/components/team-at-work plugins/board/src/ui/components/usage plugins/board/src/ui/components/history --include=*.html   # prints nothing
```

## Documentation in the same change

README of the three components; `plugins/agents/README.md`, `plugins/board/README.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- A second reading of prices: the rows have the cost.
- Changing the page of the usage of the application.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-16.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
