# Implementer, slice 16: team, usage and history on the page

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 15 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Three more views: who of the team is at work and on what; what the orchestration spent, by task and by agent; and the past orchestrations of the workspace.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. Skills: `harness-ui-components`, `decaf-angular-component`, `decaf-angular-testing`.
2. `plugins/projects/src/ui/panels.ts` and the slot `orchestration.view` of slice 15.
3. `plugins/agents/src/ui/components/teams/graph.component.ts`: inputs `hierarchy`, `agents`, `selectedNodeId`; output `selectNode`.
4. `plugins/usage/src/ui/components/attribution/attribution.component.html`: how a table of costs is drawn; why it is a native `table` (its README).
5. `plugins/core/src/ui/api/cost-types.ts`, `HarnessCostRow`.

## View Team (agents plugin, order 30)

New component `plugins/agents/src/ui/components/team-at-work/`, `DcfHarnessAgentsTeamAtWorkComponent`, `ngx-decaf-harness-agents-team-at-work`, inputs `workspaceId`, `sessionId`; given by `plugins/agents/src/ui/panels.ts`.

| Part | Component that exists | Inputs |
| --- | --- | --- |
| the tree | `ngx-decaf-harness-agents-team-graph` | `[hierarchy]` of the team of the orchestration, `[agents]`, `[selectedNodeId]`, `(selectNode)` |
| state of each agent, below the tree, one line each | `ngx-decaf-badge` and text | works / waits for ... / rests; the title of its task, a link to `?task=<id>`; the last activity |
| no orchestration open | `ngx-decaf-empty-state` with `[title]=""` and `subtitle` | - |

The state comes from the tasks of the orchestration (`HarnessUiApi.board` with `sessionId`): an agent **works** with a task `in_progress` that has a holder; **waits** with one in `in_review` or `blocked`; else **rests**. The function `agentStates(tasks, members)` is in `plugins/agents/src/ui/helpers/team-state.ts`, with its own test. The lead works while its conversation has a turn running (`HARNESS_WORKSPACE_PAGE`).

## View Usage (board plugin, order 40)

Server: `GET /board/usage?sessionId=` in `board.controller.ts`, made by a function `orchestrationUsage(rows, tasks)` in `src/backend/core/task/usage.ts`:

```ts
export interface OrchestrationUsage {
  totals: UsageLine;
  tasks: (UsageLine & { taskId: string; title: string; status: TaskStatus; attempts: number; rounds: number })[];
  agents: (UsageLine & { agentId: string })[];
  finished: number;
  costPerFinished?: { amount: number; currency: string };
}
export interface UsageLine {
  inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number;
  calls: number; cost: number; currency?: string; priceKnown: boolean;
}
```
The rows are those of the conversation of the lead and of the tasks below it, once each. Two currencies are never summed: then `cost` has the first and `priceKnown` is false. A reading for a limited device: add it to `device-routes.ts`.

New component `plugins/board/src/ui/components/usage/`, `DcfHarnessBoardUsageComponent`, `ngx-decaf-harness-board-usage`: the totals as the facts the drawer draws, and two tables, by task and by agent, drawn as the table of `attribution.component.html` (a native `table` is allowed here for the reason in its README; no other native control). `priceKnown` false shows `harness.board.budget.priceUnknown`.

## View History (board plugin, order 50)

New component `plugins/board/src/ui/components/history/`, `DcfHarnessBoardHistoryComponent`, `ngx-decaf-harness-board-history`: the conversations of the workspace with `orchestration`, archived ones included (the reading of the list of conversations that `HarnessUiApi` has; if it leaves out the archived ones, use the parameter the list of the Workspace uses for them). Each line: title, team, when, state (open, waits for you, done, from its main task), number of tasks done, cost. A click opens `/orchestration/<workspace>?sessionId=<id>`. Drawn as the same table. Empty: `ngx-decaf-empty-state`.

The two board views register themselves in the slot by the plugin's own `panels`.

| Key | en | pt |
| --- | --- | --- |
| `agents.atWork.view` (agents catalogue) | Team | Equipe |
| `agents.atWork.works` / `agents.atWork.waits` / `agents.atWork.rests` | Working / Waiting / Resting | Trabalhando / Esperando / Descansando |
| `agents.atWork.empty` | Open an orchestration to see its team. | Abra uma orquestração para ver a equipe. |
| `harness.board.usage.view` (board catalogue) | Usage | Consumo |
| `harness.board.usage.byTask` / `harness.board.usage.byAgent` | By task / By agent | Por tarefa / Por agente |
| `harness.board.usage.attempts` / `harness.board.usage.calls` | Tries / Calls | Tentativas / Chamadas |
| `harness.board.usage.perFinished` | Cost of each finished task | Custo de cada tarefa concluída |
| `harness.board.history.view` | History | Histórico |
| `harness.board.history.empty` | No orchestration in this workspace yet. | Ainda não há orquestrações neste workspace. |
| `harness.board.history.done` | {done} of {total} tasks done | {done} de {total} tarefas concluídas |

(Where a row has two keys separated by a slash, the texts are in the same order.)

## Tests first

`tests/unit/core/task/usage.test.ts`: "each row once, by task and by agent"; "two currencies are not summed"; "an unknown price says so"; "the reviews and the lead count".
`tests/integration/server/orchestration-lead.test.ts` (add): the route, `200` and `401`.
`plugins/agents/src/ui/helpers/team-state.spec.ts`: a table of states.
`team-at-work.component.spec.ts`: "shows who works and on what, and follows a change"; `usage.component.spec.ts`: "the tables have the same totals"; `history.component.spec.ts`: "lists the archived ones and opens one".

The new routes also get their rows in the table "every route of the orchestration asks who calls" of `tests/integration/server/orchestration-lead.test.ts`.

## Checks

```bash
npm --prefix plugins/agents run build && npm --prefix plugins/board run build
npx vitest run tests/unit/core/task tests/integration/server/orchestration-lead.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/agents/src/ui/components/team-at-work plugins/board/src/ui/components/usage plugins/board/src/ui/components/history   # prints nothing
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
