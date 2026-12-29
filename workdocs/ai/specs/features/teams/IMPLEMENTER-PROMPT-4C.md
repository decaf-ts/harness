# Implementer, slice 4C: the board by its base

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 1 is merged in your base, and so is `refactoring`: `test -f tests/unit/structure/modal-footer.test.ts` succeeds. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The board that slice 1 delivered gets the bar and the card of the product plan, made of the kit. The drawer is not of this slice: slice 11 does it.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. The two rows of "Rules of a screen" about the base and the skills, now.
2. `plugins/board/src/ui/components/harness-board-page/`: component, html, `theme.ts`, spec, README. `plugins/board/src/ui/components/new-task/`: html, `theme.ts`, spec.
3. `workdocs/ai/reports/settings-standard/MOULD.md`, the table "Exact props" and section 2.

## What to build

**Filters**, in `harness-board-page.component.ts`, in the browser only:
- `agentFilter = signal("")` and `sourceFilter = signal("")`. `""` is all; `none` in the agent is the cards with no `agentProfileId`.
- `shownTasks`, a `computed` over `tasks()`; the kanban takes it in `[items]` in place of `tasks()`. The progress of the subtasks and the drawer go on reading `tasks()`.
- options of the agent: all, "No agent", and each profile of `agentProfiles()` that some card of `tasks()` has, by name; of the source: all, and each source of the cards on screen. A chosen value that is no longer an option goes back to all.
- they are not sent to the server and are not in the address.

**Cost of today**: the sum of `totalCost` of `costRows()` with `createdAt` in the present local day, of the tasks on the board, written as `costForTask` writes money; two currencies are two amounts with ` · ` between them; nothing spent is `0`. A row with `priceKnown === false` adds `harness.board.budget.priceUnknown` after the amount.

**A limited device follows the board.** `DEVICE_UPDATE_SOURCES` (`src/shared/remote/device-routes.ts`) gains `"Board"`: it may read `GET /board` today and is never told that it changed. It is read-only data, as the others of the list. Test in `tests/integration/server/remote-device-routes.test.ts`: "a limited device follows the board and receives one notice".

**One badge of state on a card**: when `waitingKey(task)` has something, the badge `board-card-waiting` with it; else the badge of the status, `data-slot="status-pill"`. Never both. The slots `pill`, `pillRun`, `pillTone`, `pillCost`, `priority`, `priorityTone`, `source`, `sourceTone` of `theme.ts` leave when nothing uses them; the drawer still uses some until slice 11: keep those.

**Window of a new task**: `<div dcfModalFooter>` with no class; the slot `footer` leaves its `theme.ts`.

## Map of the screen

Base: `workdocs/ui-ux-proposal/images/board.png` and `mockups/board.html` (`topbar`, `col`, `task`).

| Part of the base, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| **Bar.** title | the `h1` that exists | `data-testid="board-title"` | `theme.title` | `harness.board.title` | same file, line 3 |
| chip of the project | `ngx-decaf-select`, the scope of slice 1, without its label at the left | `[ariaLabel]="'harness.board.scope.label' | translate"`, `data-testid="board-scope"`, only when it is offered today | `w-44` | as today | same file, line 14 |
| chip of the sprint | not drawn: the tasks have no sprint | - | - | - | - |
| "All agents" | `ngx-decaf-select` | `[options]`, `[value]`, `[disableClear]="true"`, `[ariaLabel]`, `data-testid="board-agent-filter"` | `w-44` | `harness.board.filter.allAgents`, `noAgent` | the scope beside it |
| "All sources" | `ngx-decaf-select` | the same, `data-testid="board-source-filter"`, only with cards of two sources or more | `w-40` | `harness.board.filter.allSources`, `harness.board.source.*` | the scope |
| cost of today, first at the right | `ngx-decaf-badge` | `color="light"`, `shape="rounded"`, `fill="light"`, `size="small"`, `data-testid="board-cost-today"` | the group `theme.toolbar`, which has `ms-auto` | `harness.board.filter.today` | `plugins/usage/src/ui/components/attribution/attribution.component.html:21` |
| "Sync Jira" | `ngx-decaf-button` for each source | `type="button" fill="outline" color="default" size="small"`, the same `data-testid`, `[disabled]` and event | - | `harness.board.toolbar.sync` and the title of the source | MOULD, "Text button" |
| "New task" | `ngx-decaf-button`, last | `type="button" color="primary" size="small"`, `data-testid="board-new-task"` | - | `harness.board.toolbar.newTask` | MOULD, "Text button" |
| **Column.** title and count | the column of `ngx-decaf-kanban-board`, as today | - | - | `harness.board.column.*` | same file |
| `...` of the column | not drawn: a column has no action; spec `board-columns` | - | - | - | - |
| **Card**, first line: identifier | the `span` that exists | `data-slot="card-id"` | `theme.cardId` | - | same file |
| priority | `ngx-decaf-badge` | `size="small" fill="light"`, `color`: critical `error`, high `warning`, medium `primary`, low `light`; `[attr.data-priority]` | - | `priorityCode` | `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html`, `board-card-needs` |
| source | `ngx-decaf-badge` | `size="small" fill="light" color="light"`, `[attr.data-source]`, only when it is not `local` | - | `harness.board.source.*` | the same |
| state, at the right end | `ngx-decaf-badge` | `size="small" fill="light"`; waiting `warning`; `in_progress` `primary`; `in_review` `info`; `done` `success`; `blocked` `error`; else `light` | after `theme.spacer` | `waitingText`, `statusLabel` | the same |
| title | the `span` that exists | `data-slot="card-title"` | `theme.cardTitle` | - | - |
| time and facts | `cardMeta` | `data-slot="card-meta"` | `theme.cardMeta` | as today | - |
| progress of the subtasks | `ngx-decaf-progress` and the count | `[value]="progress.percent"`, `[ariaLabel]`, `data-testid="board-card-progress"` | `theme.subs` | `harness.board.card.subtasks` | `attribution.component.html:238` |
| last line: avatar and agent | the two `span` that exist | `data-slot="avatar"`, `"card-assignee"` | `theme.avatarSm`, `theme.cardAssignee` | - | - |
| open needs | `ngx-decaf-badge`, as today | `data-testid="board-card-needs"` | after `theme.spacer` | `harness.board.card.needs` | - |
| cost | `ngx-decaf-badge`, last | `size="small" fill="light" color="warning"`, `data-testid="board-card-cost"` | - | `costForTask` | the same |
| in the base, not drawn: "Decompose", "Plan" and "est $2.10" | the two actions are of the spec `board-columns`, slice 5; the estimate of a card, of its slice 9 | - | - | - | - |
| **New task**, the window | `ngx-decaf-harness-modal`, as delivered | the footer with no class | - | as delivered | MOULD, section 2 |

| State | Component | Props |
| --- | --- | --- |
| loading | the one of the kanban, as today | `[loading]`, `[loadingMessage]` |
| no task | the one of the kanban, as today | `[emptyMessage]` |
| the filters leave none | in place of the kanban, `ngx-decaf-harness-settings-card` (`@decaf-ts/harness-core/ui`) with `ngx-decaf-harness-settings-empty` and, under it at the right, `ngx-decaf-button`; as `plugins/commands/src/ui/components/list/list.component.html:119`. `ngx-decaf-empty-state` of the library is refused in a plugin template | `icon="filter"`, `title="harness.board.filter.none"`, `data-testid="board-no-result"` on the card; the button `type="button" fill="outline" size="small"`, `harness.board.filter.clear`, `data-testid="board-filter-clear"` |
| failure of the reading | `ngx-decaf-alert` with a `ngx-decaf-button` inside | `color="danger"`, `[closable]="false"`, `[animated]="false"`, `[message]`; the button `fill="outline" size="small"`, `data-testid="board-retry"` |
| an action refused | `ngx-decaf-alert` | `color="danger"`, `[closable]="true"`, the event of closing clears `actionError`; `data-testid="board-alert"` on the host |
| plugin off | the page leads to Home, as delivered | - |

### Texts, `plugins/board/src/ui/i18n`

| Key | en | pt |
| --- | --- | --- |
| `harness.board.filter.agent` | Agent | Agente |
| `harness.board.filter.source` | Source | Origem |
| `harness.board.filter.allAgents` | All agents | Todos os agentes |
| `harness.board.filter.noAgent` | No agent | Sem agente |
| `harness.board.filter.allSources` | All sources | Todas as origens |
| `harness.board.filter.none` | No task with these filters. | Nenhuma tarefa com estes filtros. |
| `harness.board.filter.clear` | Clear filters | Limpar filtros |
| `harness.board.filter.today` | {amount} today | {amount} hoje |
| `harness.board.budget.priceUnknown` | Price not known | Preço desconhecido |

## Tests first

`harness-board-page.component.spec.ts` (add): "the bar has the parts of its map in order"; "the filters narrow the cards and can be cleared"; "a filter keeps the progress of the subtasks whole"; "a card has the parts of its map in order"; "a card that waits has one badge of state"; "the cost of today leaves out yesterday, and says when a price is not known"; "loading, empty and failure are of the kit". The specs that exist pass; where one reads a slot that left (`cardMeta` text, the pill), change only the selector, and list it in the report.
`new-task.component.spec.ts` passes unchanged.

## Checks

```bash
npm --prefix plugins/board run build
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure tests/integration/server/remote-device-routes.test.ts   # all pass, `modal-footer.test.ts` too
grep -c 'unstyled' plugins/board/src/ui/components/new-task/new-task.component.html   # 0
grep -nE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html   # prints nothing
```

## Documentation in the same change

README of the board page (bar, filters, card) and of the window; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- Any change in the drawer: slice 11.
- A new component, a menu of a column, a filter kept in the server.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference: this slice has none to take. The rules you need are written in this page.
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
3. Write `workdocs/ai/reports/REPORT-teams-4C.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
