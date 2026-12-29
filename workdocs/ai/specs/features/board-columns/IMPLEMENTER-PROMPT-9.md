# Implementer, board-columns slice 9: the card says what it costs and what it needs, and a plugin puts a button on the board

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 8 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A card says what it will probably cost, how long it took, how its checks and reviews stand and how many comments its ticket has; a running card is seen at a glance; a plugin adds its own button to the bar.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/board.png` with `workdocs/ui-ux-proposal/mockups/board.html`. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `src/backend/core/board/BoardService.ts` (`view`, `costToday` of slice 5), `src/backend/core/task/TaskService.ts` (`settle`, `transitionRow`, `startedAt`), `src/backend/core/task/TaskFlowService.ts`: where the rows `check` and `verdict` of the thread are written (Teams 9 and 10), and `evidence` (Teams 11).
2. `src/backend/core/cost/CostService.ts`, `CostRow.ts`; `CostLine` and `sumCost` (Teams 14).
3. `plugins/board-jira/src/provider.ts`, `plugins/board-github/src/provider.ts` (slices 6 and 8): the items they give.
4. `plugins/board/src/ui/components/harness-board-page/` whole; `plugins/board/src/ui/slots.ts` and `components/orchestration/views.registry.ts` (Teams 15); `plugins/providers/src/ui/components/tabs/tabs.component.html`, how a component of another plugin is drawn.
5. `plugins/dummy/src/ui/slots.ts` and `panels.ts`.

## Server

**What a card will probably cost.** One owner: `projectCost` in `src/backend/core/task/cost.ts` (Teams 15B), the same number the graph and the drawer show. No other calculation here. `BoardService.view` and `columnTasks` give `TaskView.costEstimate?: { amount: number; currency: string }` to a card `backlog` or `todo`, with an agent and no cost row of its own: `projectCost(task.id, tasks, rows, Date.now())` with every task and `CostService.all`, both read once for the answer; `known` with `counted` above 0 and a `currency` → `left` and it; else nothing. For a card with subtasks it is the whole branch, as there. Only the cards that are in the answer ask it: `// ponytail: one pass over the rows for each such card; keep the means of the agents in one map when a board has thousands`.

**How long it took.** `Task` gains `@prop() workedMs?: number`: where slice 5 clears `startedAt`, the time since it is added to it. `TaskView` has it.

**How it stands.** `Task` gains `@prop() standing?: { checks?: { passed: number; total: number }; reviews?: { approved: number; changes: number } }`. It is written in the same `settle` that stores a row `check` or `verdict`: `checks` counts the last row of each name since the work began; `reviews`, the verdicts of the last round. A new start of the agent clears it. The page never reads a thread to draw a card.

**Comments of the ticket.** `ExternalTaskInput` and `Task` gain `comments?: number`: GitHub `comments` of the issue; Jira the field `comment` (`total`), added to `fields`. A new number alone makes no row in the log and no event `onTicket`.

## The button of another plugin

The product plan calls it `toolbarAction` (7.1, "Top bar / editor / board"). Here a plugin gives screens by `@panel` in a slot, so it is the slot `board.toolbar` (door 8), as the tabs of the providers are: `plugins/board/src/ui/slots.ts` declares it, with a registry `components/harness-board-page/toolbar.registry.ts` made as `views.registry.ts`. The component of the plugin gets three inputs, `projectId`, `workspaceId`, `sessionId`, each `input<string | null | undefined>`; every panel of this slot declares them. They are drawn in the bar, right side, after "Sync" and before "New task", by `order`; more than three → the others in `ngx-decaf-harness-menu` with the button `...`: a panel gives `props.menu: { title: string }`, its text, and its component is opened under the bar when it is chosen. A component that throws while it is made is left out with one warning in the log, and the bar stays. A plugin that is off gives nothing.
The contribution kind `toolbarAction` of the server catalogue stays as it is and draws nothing: a button needs a screen.
`plugins/dummy`: one panel `dummy.board-button` in `board.toolbar`, with a `ngx-decaf-button` that shows the id of the project in its `title`, as the example to copy.

## Map of the card and of the bar

| Part of the base | Region | Component and exact props | Style | Text | Copy of |
| --- | --- | --- | --- | --- | --- |
| "est $2.10" | last line, where the cost is, only with no cost | `ngx-decaf-badge color="primary" fill="light" size="small"`, `data-testid="board-card-estimate"`, `[title]` with where it comes from | of the kit | `harness.board.card.estimate`, `estimateFrom` | `board-card-cost` of Teams 4C |
| "42m · 6/6 steps · $3.10" of a finished card | third line, `card-meta` | `cardMeta(task)`: a finished card says `harness.board.card.took` from `workedMs`; steps and cost stay where they are | `theme.cardMeta` | below | slice 5 |
| "a11y 98", "evidence" | last line, right, when the card is `in_review` or `done` and has `checks` | `ngx-decaf-badge size="small"`: `success` when all passed, `error` else; `data-testid="board-card-checks"`. The number of one named check, as "98", is not a thing a check gives: it passes or fails, and its output is in the drawer | of the kit | `card.checks` | `board-card-needs` |
| "2 reviewers · 1 unresolved", "1 P1" | the same place, after it, with `reviews` | `ngx-decaf-badge size="small"`: `warning` with changes asked, `success` else; `data-testid="board-card-reviews"` | of the kit | `card.reviewsOpen`, `card.reviewsDone` | the same |
| "3 comments" | third line, after "brought ... ago", only above 0 | text | `theme.cardMeta` | `card.comments` | slice 5 |
| the progress ring of a running card (product plan 5.4) | first line, before the state, only while it runs | `ngx-decaf-spinner name="crescent" size="small" color="primary" aria-hidden="true"`, `data-testid="board-card-running"`. The one of the library stops with reduced motion; the bar and the numbers say the progress | of the kit | the state beside it says it | `plugins/agents/src/ui/components/bench/bench.component.html:68` |
| "created by Mara · no estimate" | - | not drawn: the program has one person, and a card with no estimate says nothing | - | - | - |
| buttons of plugins | bar, right, between "Sync" and "New task" | `ng-container [ngComponentOutlet]` for each, with its injector | - | the ones of the plugin | `tabs.component.html` of the providers |
| `⌘ ↑/↓` on a card (product plan 5.4) | the card | `Cmd` on a Mac, else `Ctrl`, with the arrow up moves the card that has the focus to the column before, with the arrow down to the one after, and says it in the live region of the page. `preventDefault` only when the target of the key is a card; at the first and at the last column nothing happens. The keys of the library (Space, arrows, Enter) go on | - | `card.movedTo` | the move by keyboard of slice 2 |

This move goes through the same function as a drop (`onMoved`): the question of a column that cancels, the refusal in `board-alert`, and the focus stays on the card.

States: a card with none of these data is drawn as before; a component of a plugin that is loading takes no place.

| Key (`plugins/board/src/ui/i18n`, under `harness.board`) | en | pt |
| --- | --- | --- |
| `card.estimate` / `card.estimateFrom` | about {amount} / What the finished tasks of the same agents cost, on average | cerca de {amount} / O que custaram, em média, as tarefas concluídas dos mesmos agentes |
| `card.took` | took {time} | levou {time} |
| `card.checks` | {passed} of {total} checks | {passed} de {total} verificações |
| `card.reviewsOpen` / `card.reviewsDone` | {n} asked for changes / reviewed | {n} pediram alterações / revisto |
| `card.comments` | {n} comments | {n} comentários |
| `card.movedTo` | "{title}" is in {column}. | "{title}" está em {column}. |
| `toolbar.more` | More actions | Mais ações |

## Tests first

`tests/integration/core/board/board-columns.test.ts` (add): "a card that waits has the estimate of the graph, and one with a cost has none" (equal to `projectCost`; none with no finished task of the agent, and with two currencies); "the card has its time, its checks, its reviews and the comments of its ticket", with a new start that clears the standing.
`plugins/board-jira/tests/unit/provider-intake.test.ts` and the one of GitHub (add): the number of comments.
`harness-board-page.component.spec.ts` (add): "the card says its estimate, time, checks, reviews and comments"; "only a running card has the mark of work"; "a plugin puts its button in the bar, and turned off it is gone"; "a button that fails leaves the bar whole"; "moves the card that has the focus with Cmd or Ctrl and the arrows".
`plugins/dummy/src/ui/components/guest/guest.component.spec.ts` stays; a spec for the new panel of the dummy.

## Checks

```bash
npm --prefix plugins/board run build && npm --prefix plugins/board-jira run build && npm --prefix plugins/board-github run build && npm --prefix plugins/dummy run build
npx vitest run tests/integration/core/board tests/integration/core/task plugins/board-jira/tests plugins/board-github/tests tests/integration/server/board-columns.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/dummy/src/ui/**/*.spec.ts'   # all pass
```

## Documentation in the same change

README of the board page (the slot and its three inputs) and of the dummy; `workdocs/ai/skills/harness-plugin/SKILL.md`, where the slots are listed (`board.toolbar`); `src/backend/core/AGENTS.md`; door 8 and the new fields of door 2 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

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

- A second rule for the estimate, or one made by a model.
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
3. Write `workdocs/ai/reports/REPORT-board-columns-9.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
