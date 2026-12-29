# Implementer, slice 6: a chain ends

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 5B of this spec is approved and merged in your base, and slice 4B of Teams is in it (`checkMinutes` exists in `AGENTS_SETTINGS_LIMITS`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Agents that call each other without end are stopped by numbers: how deep, how many requests, how many turns, how many failures in a row. The numbers are settings, and everything is counted from the rows that are stored.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29 at `ab5271dd4`, before slices 5 to 20 of Teams, and the ones of the side menu and of the paged list in `refactoring` at `0426e63c1`, which Teams merges before its slice 4B; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

Load first, as step one: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md`, `references/persistence.md` and `references/updates.md`; the global skill `typescript`. Also `workdocs/ai/skills/harness-settings/SKILL.md` with its references. For part 4: load first, as step one, from `workdocs/ai/skills/`: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-code-smells` before the commit.

1. `workdocs/ai/specs/features/agents-talk/plan.md`: door 6, criteria 41 to 47, the assumptions about progress and about a new chain. `workdocs/ai/specs/features/teams/SCREENS.md`.
2. `src/backend/core/task/TaskFlowService.ts`: `talk`, `askCode`, `plan`, `configure`, `settings`; `TaskService.createTalk`, `TaskService.plan`, `thread`.
3. `harness-plugin-sdk/src/shared/agents.ts`: `AGENTS_SETTINGS_LIMITS`, `DEFAULT_AGENTS_SETTINGS`; `plugins/agents/src/shared/models/AgentsSettings.ts`; `plugins/agents/src/backend/settings.service.ts`; `plugins/agents/src/ui/layout/AgentsLimitsModel.ts`.
4. Before part 4: `workdocs/ui-ux-proposal/images/studio-agents.png` and `workdocs/ui-ux-proposal/mockups/studio-agents.html`: a card with a title and its rows.

## Part 1: the chain of a row

`Task` and `TaskView` gain `@prop() @column() chain?: string;` ("Request of the person this row comes from") and `@prop() chainDepth?: number;` ("How many agents were asked, one by the other, up to this one").

`TaskFlowService.chainOf(sessionId, ...args): Promise<{ chain: string; depth: number }>`:
- the conversation has a task with a `chain` → that `chain` and its `chainDepth ?? 0`;
- else `chain` is `<session id>:<message id>`, with the id of the last `user/message` of its log whose `source.kind` is absent, `user`, `schedule` or `webhook`; none → `<session id>:start`; depth 0. Every other kind goes on in the same chain: a wake (`task`, `consult`), a round of a goal (`goal`) and the continuation after a restart (`session-auto-resume`) are made by the program, and with a chain for each the counts would begin again at every round and never reach a limit.
`talk` stores `chain` and `chainDepth: depth + 1`; `askCode` (slice 5B) the same, with `depth` when the agent asks itself. `plan` stores, for each subtask, `chain` and `chainDepth: depth`: a task given by the tree is not one more agent asked. `Task` rows made by a person have none, and the first request from their conversation begins a chain by the rule above.

**A goal waits for who it asked.** Today `GoalRoundDriverService` opens a round at each end of a turn, also while the conversation should rest. `GoalRoundDriverDependencies` gains `waitsForAgents?: (sessionId: string) => Promise<boolean>`, asked in `drive` right after each test of `turnRunning`: `true` → no round now. `bootstrap.ts` gives it `TaskFlowService.waitsForAgents(sessionId, ...args)`: some talk or card with this `requesterSessionId` can still move by itself, by the function the wake of Teams (slice 5W) has for it. No timer: a wake ends in a `turn/end`, which asks again. **When no wake follows** (the person cancelled the only talk; a card went to `in_review` and waits for the person; an agent was paused), the flow says it: after each `settle` that takes from a talk or a card with a `requesterSessionId` the power to move by itself, and after which `wake` starts no turn, it calls `notifySessionLive(bus, requesterSessionId)` (`src/backend/core/session/liveState.ts`), and the driver of the goals, which listens to that channel, looks again. A card that is blocked, or waits for a person, holds no goal.

## Part 2: the count

**`src/backend/core/task/chain.ts`** (new), pure:

```ts
export interface ChainLimits { depth: number; requests: number; turns: number; total: number; failures: number }
export interface ChainCount { requests: number; turns: number; total: number; failures: number }
/** `reports`: rows `report` of these tasks. */
export function countChain(tasks: readonly TaskView[], reports: readonly TaskMessageView[]): ChainCount
/** The reason why a request, or a plan, is refused; undefined when it is not. */
export function chainStop(what: "talk" | "code" | "plan", depth: number, count: ChainCount, limits: ChainLimits): string | undefined
```
- *progress*: the greatest `doneAt` of a task that is **not** a talk and is `done`; 0 when there is none. `Task` and `TaskView` gain `@prop() doneAt?: number;` ("When it became done"), written once by `TaskService`, in the same write that gives `done`, and changed by no other `settle`; a row with none reads its `updatedAt`. `updatedAt` alone does not serve: a notice that is sent, or a folder that is removed, writes it again.
- `requests`: the talks created after the progress. `turns`: the reports of talks after it. `total`: every report of every task of the chain. `failures`: going back from the newest by `updatedAt` among the tasks that ended, how many in a row ended badly (a talk with `endedBy` `failed`), up to the first one that ended well; a task that is no talk, and a talk that was stopped, are passed over.
- `chainStop`, in this order, literal texts, with the numbers:
  - `talk` or `code`, and `depth > limits.depth` → `This is agent <depth> of a line of requests, and the limit is <n>. Do it yourself, or answer with what is missing.`
  - `total >= limits.total` → `This request already took <n> turns, the most it may take. Give the person what you have and ask whether to go on.`
  - `talk` or `code`, and `failures >= limits.failures` → `The last <n> requests failed. Tell the person what failed and ask how to go on.`
  - `talk` and `requests >= limits.requests` → `You and the agents below made <n> requests and finished no task. Give the person what you have and ask whether to go on.`
  - `talk` and `turns >= limits.turns` → the same with `took <n> turns and finished no task`.

`talk`, after the test of whom, `askCode`, before it stores, and `plan`, after its step 3: `tasks.list({ chain })` with every kind, and `tasks.reportsOf(ids)`, a new reading of `TaskService` by the ids of the tasks, never the whole table. A text from `chainStop` → refused with it: the tool gives it to the agent, and nothing is stored. No other place counts.
The reading and the storing are in one queue by the chain, so two requests at once do not both take the last place.

## Part 3: the settings (door 6)

`AGENTS_SETTINGS_LIMITS` gains, after `stallMinutes`: `chainDepth: { min: 1, max: 10, fallback: 4 }`, `chainRequests: { min: 1, max: 200, fallback: 24 }`, `chainTurns: { min: 1, max: 500, fallback: 48 }`, `chainTotal: { min: 10, max: 5_000, fallback: 300 }`, `chainFailures: { min: 1, max: 50, fallback: 5 }`. `DEFAULT_AGENTS_SETTINGS` and the names given out by `src/shared/agents/limits.ts` and `plugins/agents/src/shared/settings.ts` follow, as `stallMinutes` does. `AgentsSettings`: five fields, copied from `stallMinutes`. `AgentsSettingsService.push` gives them to `TaskFlowService.configure`, whose type gains them; `settings()` answers the defaults until then.

## Part 4: the card of the settings

| Part of the base | Region | Component, and its props | Text | Delivered screen that draws it |
| --- | --- | --- | --- | --- |
| `studio-agents`: a card with its title and rows ("Model & budget") | Settings, Agents, tab "Limits", the last card | `DcfHarnessSettingsGroupComponent` in `@uislot`, `title: "agents.limits.chain"`, `settings: AgentsSettings`, `fields: ["chainDepth", "chainRequests", "chainTurns", "chainTotal", "chainFailures"]`, `handler: AgentsSettingsHandler`, `row`: the one after the last card there | keys below | `plugins/agents/src/ui/layout/AgentsLimitsModel.ts`, the property `bottom` |
| each row: name, help, number | the card | the one the group draws, from the `@uielement` of the field | the same | the same |

`AgentsLimitsCardsModel`: the number of rows of its `@uilayout` grows by one, and the new property is `left`, or `right` when Teams already took `left`; the others do not change. Loading, failure and saving are the ones of the group; there is no empty state.

| Key (`plugins/agents/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `agents.limits.chain` | Conversations between agents | Conversas entre agentes |
| `agents.settings.chainDepth.label` | Agents in a line | Agentes em sequência |
| `agents.settings.chainDepth.help` | How many agents may be asked, one by the other, from one message of yours. | Quantos agentes podem ser chamados, um pelo outro, a partir de uma mensagem sua. |
| `agents.settings.chainRequests.label` | Requests without a finished task | Pedidos sem tarefa terminada |
| `agents.settings.chainRequests.help` | After this many, the agents stop and ask you whether to go on. | Depois desse número, os agentes param e perguntam se devem continuar. |
| `agents.settings.chainTurns.label` | Turns without a finished task | Turnos sem tarefa terminada |
| `agents.settings.chainTurns.help` | One turn is one time an agent works. | Um turno é uma vez que um agente trabalha. |
| `agents.settings.chainTotal.label` | Turns in all | Turnos no total |
| `agents.settings.chainTotal.help` | The most one message of yours may cause, whatever is finished. | O máximo que uma mensagem sua pode causar, mesmo com tarefas terminadas. |
| `agents.settings.chainFailures.label` | Failures in a row | Falhas seguidas |
| `agents.settings.chainFailures.help` | After this many requests that failed one after the other, no other starts. | Depois desse número de pedidos que falharam em seguida, nenhum outro começa. |

## Tests first

`tests/unit/core/task/chain.test.ts` (new), tables: "the depth"; "requests and turns since the last finished task"; "the turns in all"; "failures in a row"; "an answer is no progress"; "two limits at once give the first of the list".
`tests/integration/core/task/task-chain.test.ts` (new): "who begins a chain" (person, schedule, wake); "two agents that answer each other for ever are stopped" (a mock model that always asks: the number of calls is the limit, and the last turn says it to the person); "two requests at once do not pass the limit"; "counts the same after a restart"; "a new message of the person lets it go on"; "a plan is refused only by the turns in all"; "code asked by an agent counts its depth, is refused after the failures of talks, and puts the counts at zero when it is merged"; "a goal and a restart go on in the same chain"; "a goal opens no round while an agent it asked works" (and opens one after the wake; also after the only talk is cancelled by the person, and after a card begins to wait for the person, with no wake in both); "a notice sent and a folder removed are no progress".
`tests/integration/server/agents-plugin.test.ts` (add): "the limits of a chain" (saved, answered back, below and above the bounds with the name of the field).
The spec of the limits tab that Teams changed (`grep -rln "agents.limits.tasks" plugins/agents/src/ui --include=*.spec.ts`; none → `plugins/agents/src/ui/layout/AgentsLayoutModel.spec.ts`) (add): "the limits of a chain have their card".

## Checks

```bash
npm run build && npm --prefix harness-plugin-sdk run build && npm --prefix plugins/agents run build
npx vitest run tests/unit/core/task tests/integration/core/task tests/integration/server/agents-plugin.test.ts   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/settings-layouts.test.ts   # all pass
grep -rn "countChain(\|chainStop(" src/backend --include=*.ts   # chain.ts and TaskFlowService.ts only
```

## Documentation in the same change

`plugins/agents/README.md` (the five settings); `src/backend/core/AGENTS.md` (`task/`); door 6 to `STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

`workdocs/ai/specs/features/teams/SCREENS.md` holds whole; read it before the first line. In short:
- The base decides what is there, in which order and where. Colour, font, size and components are the ones that exist. This slice makes **no new component**: it uses, or gives one more input to, the ones of the map. A part you cannot draw with them is `STATUS: BLOCKED - <the part>`.
- Never a native `<input`, `<select`, `<textarea` or `<button` in a line you add. Never a class name of your own as a styling hook. Classes only in `theme.ts`, as Tailwind utilities and `var(--dcf-harness-*)` tokens copied from the slot the map names, with the `dark:` pair where that slot has one. No colour literal, no size of your own, no `style` attribute, no `styles:`.
- Action buttons at the right, the main one last. Every action works by keyboard. Text contrast of 4.5:1 or more in light and dark. It holds at 390 px.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.
- The report has the map of this page again, with `same` or `differs - why` in each row.

## Refused

- A counter kept in memory or in a row of its own.
- The limits of the team run (`maxDepth`, `maxChildren`, `maxSteps`): they are of another thing and do not change.
- A limit that cancels work in progress: it refuses the next request only.
- A second model, table, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A copy of code of another project. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone, so write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-agents-talk-6.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you wrote; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
