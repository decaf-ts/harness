# Implementer, board-columns slice 5: the whole bar, the card, and long columns by page

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 4 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The bar finds cards by agent, source, label and text and says the cost of today; the card shows labels, subtasks and time; a long column comes by page.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/board.png` with `workdocs/ui-ux-proposal/mockups/board.html`. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `src/backend/core/board/BoardService.ts` (`view`), `src/backend/server/controllers/board.controller.ts`, `approval-waiting.ts`; `TaskService.list`, `settle`, `createRow`.
2. `src/backend/core/cost/CostService.ts`, `saved(from, to)`; `src/backend/core/cost/CostRow.ts` (`taskId`, `sessionId`, `totalCost`, `currency`, `priceKnown`); how Teams 4C writes two currencies and a price not known in `board-cost-today`.
3. `plugins/board/src/ui/components/harness-board-page/` whole, with the drawer as Teams 11 left it, `new-task/`, `plugins/board/src/ui/helpers/address.ts`.

## Map of the bar (`theme.header` and `theme.toolbar` of the board page)

Teams 4C made the bar and the card of the kit. Here two filters enter, the cost comes from the server, and the filters are applied by the server, because a column no longer brings all its cards.

| Part of the base | Region, in order | Component and exact props | Style | Text | Copy of |
| --- | --- | --- | --- | --- | --- |
| "Agent board" | left, 1 | as it is (`board-title`) | as it is | as it is | Teams 4C |
| project chip | 2 | as it is (`board-scope`) | as it is | as it is | Teams 4C |
| "Sprint 24" | 3, only with labels in the answer | `ngx-decaf-select [options] [value] [disableClear]="true" [ariaLabel]`, `data-testid="board-label-filter"`: "All labels", then the labels; a sprint is the label `sprint: <name>` | `w-44` | `harness.board.filter.label`, `allLabels` | `board-agent-filter` of Teams 4C |
| "All agents" | 4 | as it is (`board-agent-filter`); the options are every agent profile, no more the ones on screen | as it is | as it is | Teams 4C |
| "All sources" | 5 | as it is (`board-source-filter`); the options are `sources()` | as it is | as it is | Teams 4C |
| filter by text (product plan 5.4) | 6 | `ngx-decaf-input type="search" [for] [name] [value] [placeholder] (inputEvent)`, `data-testid="board-text-filter"`, sent 250 ms after the last key | `w-44` | `harness.board.filter.text` | `new-task.component.html`, its title |
| finished cards put away | 7 | `ngx-decaf-select`, `data-testid="board-shown"`: "On the board", "Put away" | `w-40` | `harness.board.filter.shown`, `onBoard`, `putAway` | `board-agent-filter` |
| "$6.42 today" | right, 1 | as it is (`board-cost-today`), from `costToday` of the answer | as it is | as it is | Teams 4C |
| "Sync Jira" | right, 2 | as it is; slice 7 changes it | as it is | as it is | Teams 4C |
| "New task" | right, last | as it is | as it is | as it is | Teams 4C |

## Map of the card (`ng-template ngx-decaf-kanban-card`)

| Part of the base | Region | Component and exact props | Style | Text | Copy of |
| --- | --- | --- | --- | --- | --- |
| id, priority, source, state | first line | as they are | as they are | - | Teams 4C |
| title | second line | as it is | `theme.cardTitle` | - | Teams 4C |
| "imported 8m ago", "14m elapsed" | third line, `card-meta` | `cardMeta(task)`: a running card says `harness.board.card.elapsed` from `startedAt`; a card of a source with no run, `harness.board.card.imported` from `createdAt`; any other as today. The last activity of Teams 13 stays where that slice put it | `theme.cardMeta` | below | Teams 4C |
| "labels: qa, ui" | under the third line | one `ngx-decaf-badge color="light" fill="light" size="small"` for each of the first three labels, then `+n` | `flex flex-wrap gap-1`, a new slot `labels` | the label itself | `board-card-needs` |
| bar and "4 / 6" | under it | as it is (`board-card-progress`), from `task.subtasks` in place of the cards on screen | `theme.subs` | - | Teams 4C |
| "Decompose", "Plan" | last line, right, when the card is in `backlog` or `todo`, has no agent, no workflow and no subtask | `ngx-decaf-button type="button" fill="outline" color="default" size="small"`, `data-testid="board-card-divide"`, which stops the click of the card (`$event.stopPropagation()`) | of the kit | `harness.board.card.divide` | MOULD, "Text button" |
| agent, needs, cost | last line | as they are | as they are | - | Teams 4C |
| "est $2.10" | - | drawn by slice 9 | - | - | - |
| "a11y 98", "2 reviewers", "3 comments" | - | drawn by slice 9 | - | - | - |
| more cards of a column | head of the column, after the number | `ngx-decaf-button type="button" fill="outline" color="default" size="small"`, only with more: the library column has no foot | of the kit | `harness.board.column.more`, `{ shown, total }` | slice 4, the `...` of the column |
| - ("Put away") | the `...` of a column that holds `done` or `cancelled`, before "Hide" | one more row of the menu of slice 4 | of the kit | `harness.board.columnMenu.putAway` | slice 4 |

States: filters with no card: the empty state of Teams 4C (`board-no-result`), whose button clears all of them; failure of "Show more": `board-alert`, the cards stay; loading, failure and Retry as they are.

## Server

- `Task` gains `@prop() @list(() => String) labels?: string[]` and `@prop() startedAt?: number`; `TaskView` the two (`labels` is `[]` when absent) and `subtasks?: { done: number; total: number }`; `CreateTaskRequest` and `UpdateTaskRequest` gain `labels?: string[]` (0 to 20 texts of 1 to 60 characters, trimmed, each once; else `400`). The routes `POST /tasks` and `PATCH /tasks/:id` pass them.
- `TaskService.settle` and `transitionRow`: when the status goes to `in_progress` from another, `startedAt` is now; when it leaves, `startedAt` is cleared.
- `list` fills `subtasks` from all the rows, not from the filtered ones.
- `BoardService.view(filter, page?)`: `filter` gains `agentId`, `source`, `label`, `text` (in the title, the description, the external id; with no difference of case). `limit` 1 to 200, default 50, else `400`. Each column: its cards after the filter, ordered by `order` and `createdAt`; the columns that hold `done` or `cancelled` by `updatedAt`, newest first. `total` is before the cut. The answer gains `labels: string[]` (of the scope, before the filters, in alphabetical order, at most 100) and `costToday: { amounts: { amount: number; currency: string }[]; priceKnown: boolean }`.
  A comment in the code: `// ponytail: cut after the place is known, in memory; a store query when a project has many thousands of cards`.
- **Put away.** `Task` gains `@prop() archivedAt?: number`, `TaskView` too. `TaskService.archive(ids: string[], archived: boolean, ...args): Promise<number>`: only cards `done` or `cancelled`, with every finished subtask below them; one with an open subtask is left. `BoardService.view` and `columnTasks` leave them out, and answer only them with `archived: true`; the numbers, the graph, the thread and the cost of a task do not change. Route `POST /board/archive` `{ archived, taskIds?, columnId?, projectId?, workspaceId?, sessionId? }` → `{ count }`: `taskIds` (1 to 200), or every card of that column in the scope; both or none → `400`; `403` to a limited device.
- `costToday`: `CostService.saved(today, today)`, with the day of the server as `src/backend/core/cost/days.ts` writes it; the rows whose `taskOfRow(row, tasks)` (`src/backend/core/task/cost.ts`, Teams 14, with every task) is a card of the scope before the filters: the calls of a lead have no `taskId`, and this gives them to its main task. One amount for each currency, by its name; no row → `amounts: []`, `priceKnown: true`. The page writes it as Teams 4C: amounts joined by ` · `, `0` with none, and the text of the unknown price after them.
- `BoardService.columnTasks(columnId, filter, { page, limit })` → `{ tasks, total }`; page after the last → no cards and the right total; unknown column → `404`. Route `GET /board/columns/:columnId/tasks`, in `device-routes.ts` as a reading. `agentId=none` is the cards with no agent.

## Screen

- `HarnessUiApi.board` takes one object, `{ projectId?, workspaceId?, sessionId?, agentId?, source?, label?, text?, limit? }`; change its callers (`git grep -n "\.board(" -- plugins src/frontend`). New `boardColumnTasks(id, query)` and `boardArchive(body)`. `board` and `boardColumnTasks` take `archived?`.
- `agentFilter` and `sourceFilter` of Teams 4C stay, and `labelFilter`, `textFilter` and `shown` join them; `shownTasks` goes away and the kanban takes `tasks()`; the sum of the cost of today made in the page goes away. `none` in the agent is sent as `agentId=none`: the cards with no agent.
- The filters live in the address, `agent`, `source`, `label`, `q`, `shown`, by `router.navigate([], { queryParams, queryParamsHandling: "merge", replaceUrl: true })`, and the page reads them from there. An update of the board reads again with the filters and with, for each column, as many cards as are on screen: `limit` is the largest of them, up to 200; the columns with more ask `boardColumnTasks` again.
- "Put away" asks with `presentModalConfirm` and `putAway.question`, with the number of the column, and calls `boardArchive`. With "Put away" shown, a card cannot be moved, and its drawer has "Bring back" (`action.bringBack`) in the place of its other actions.
- "Show more": the next page of that column, joined by id; the same button while there is more.
- `columnHead` shows `total`.
- `selectedTask`: not among the cards → `HarnessUiApi.task(id)` once for each id; `404` → `board-alert` with `harness.board.taskGone` and the address loses `task`.
- The window New task gains, after the agent, `ngx-decaf-label` + `ngx-decaf-input type="text"` for the labels (`harness.board.form.labels`), sent as `labels`.
- "Divide" opens the window New task with `[parent]="task"`: new input `parent = input<TaskView | null>(null)` of `ngx-decaf-harness-board-new-task`. With a parent the title is `harness.board.form.subtaskTitle`, the request has `parentId`, and after a creation the fields are cleared, the window stays and says `harness.board.form.subtaskAdded`; the first footer button reads "Close".

| Key (`plugins/board/src/ui/i18n`, under `harness.board`) | en | pt |
| --- | --- | --- |
| `filter.label` / `filter.allLabels` | Label / All labels | Etiqueta / Todas as etiquetas |
| `filter.text` | Find a card | Procurar um cartão |
| `filter.shown` / `filter.onBoard` / `filter.putAway` | Which cards / On the board / Put away | Quais cartões / No quadro / Guardados |
| `columnMenu.putAway` | Put the finished away | Guardar os concluídos |
| `putAway.question` | Put {n} finished cards away? You find them in the bar, in "Put away". | Guardar {n} cartões concluídos? Você os encontra na barra, em "Guardados". |
| `action.bringBack` | Bring back | Trazer de volta |
| `card.elapsed` | running for {time} | em curso há {time} |
| `card.imported` | brought {time} ago | trazido há {time} |
| `card.divide` | Divide | Dividir |
| `column.more` | Show more ({shown} of {total}) | Mostrar mais ({shown} de {total}) |
| `taskGone` | This card does not exist any more. | Este cartão já não existe. |
| `form.labels` | Labels, separated by commas | Etiquetas, separadas por vírgulas |
| `form.subtaskTitle` | New subtask of "{title}" | Nova subtarefa de "{title}" |
| `form.subtaskAdded` | "{title}" was added. | "{title}" foi adicionada. |

(Where a row has two keys, the texts are in the same order.)

## Tests first

`tests/integration/core/board/board-columns.test.ts` (add): "the cost of today is of the scope", with a row of a lead that has only its `sessionId`; "two currencies are two amounts"; "the card has its subtasks and its start"; "labels are limited and kept"; "finished cards are put away with what is below them, and come back".
`tests/integration/server/board-columns.test.ts` (add): "the filters are applied in the server"; "a long column is answered by page"; "a wrong page or limit is 400"; the two routes of this slice, `GET /board/columns/:columnId/tasks` and `POST /board/archive`, as rows of the table "the routes of the columns answer each status".
`harness-board-page.component.spec.ts` (add): "keeps the filters in the address and clears them"; "shows more of one column and keeps what is on screen after an update"; "opens the drawer of a card that is not on screen"; "a card that is gone says so"; "puts the finished away after asking, and brings one back"; "the bar has the parts of the map in order"; "the card has the parts of the map in order"; "Divide adds subtasks one after the other"; `new-task.component.spec.ts` (add): "sends the labels, trimmed and each once".

## Checks

```bash
npm --prefix plugins/board run build
npx vitest run tests/integration/core/board tests/integration/core/task tests/integration/server/board-columns.test.ts tests/integration/server/orchestration-board.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/projects/src/ui/**/*.spec.ts' '../../../plugins/agents/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure   # all pass
```

## Documentation in the same change

README of the board page and of the new-task window; `src/backend/core/AGENTS.md`; `labels` and `startedAt` in the line of door 2 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- **No new component**, except one this page names as new. The order is: use the ready one as it is; give it the content or the input it takes; add an input to it, in the plugin that owns it. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens. No colour literal, no size by hand, no `style`, no `styles:`, no semantic class. The dark pair is in the same class string. A button you add takes `fill`, `color` and `size`, never `[unstyled]`; a select or an input takes no `className` of look.
- Action buttons are aligned to the RIGHT, the main one last. In a window: `<div dcfModalFooter>`, with no class of its own.
- Text contrast of 4.5:1 or more in light and dark; everything works by keyboard; it holds at 390 px, where the parts of a row wrap.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.
- The report has the map of this page again, with `same` or `differs - why` in each row.

## Refused

- A filter made by the page over the cards it has. Deleting a card.
- A sprint field on a task.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/board-columns/plan.md`, "Who owns each decision".
- A connection, an event stream or a timer in the page that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call a real Jira or GitHub: the tests give a client of their own.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A model that no generated route may reach is `false` in `resolveHarnessControllerExposure` and is in the two lists of models of `src/backend/server/module.ts`, as `TaskMessage`, and has `expose("never")(<Model>)` in the controller that serves it.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-board-columns-5.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
