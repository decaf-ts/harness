# Implementer, board-columns slice 2: the board draws the columns it receives

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 1 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The page draws every column the server answers, each card in the one the server gave it, and a drop or the keyboard names the column.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/board.png` with `workdocs/ui-ux-proposal/mockups/board.html`. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.ts`: `statusToColumn`, `kanbanConfig`, `columnTitle`, `columnTitleFor`, `transition`, `onMoved`, `onMoveRejected`, `askCancel`, `requestWithApproval`; its html, theme, README and spec.
2. `angular-lib/types/decaf-ts-for-angular-kanban.d.ts`: `KanbanConfig` (`status` gives the id of the column of a card), `TaskMoveEvent`, `DcfKanbanColumnHeaderDirective`.
3. `plugins/core/src/ui/api/types.ts` (`BoardColumnView`, `TaskView`) and `harness-api.service.ts` (`transitionTask`, `startTask`: how the credential goes in the headers).

## Map of the screen

Only the columns change here; the bar and the inside of the card are slice 5, the drawer is of Teams.

| Part of the base | Region | Component and exact props | Style | Text | Drawn today at |
| --- | --- | --- | --- | --- | --- |
| row of columns | body, left | `ngx-decaf-kanban-board`, `[items]` as Teams 4C left it, `[config]="kanbanConfig()"`; `config.columns` one for each column of the answer, in its order | `theme.board` | - | `harness-board-page.component.html:94` |
| name of a column | head of the column | the library head, from `config.columns[].title` | of the library | `harness.board.column.<id>` for a base one; the title of the answer for the others | the same |
| number of cards | head of the column | the library head counts the cards drawn; slice 5 changes it to `total` | of the library | - | the same |
| `...` of a column | head of the column | not drawn here: slice 4 draws it, when there is something to change | - | - | - |
| cards | the column | `ng-template ngx-decaf-kanban-card`, unchanged | `theme.card*` | - | `harness-board-page.component.html:108` |
| the column a card goes to while it is moved by keyboard | live text | of the library: Space picks, arrows move, Enter drops, Escape gives up | of the library | of the library | the same |

States: loading, failure with Retry and empty are the ones of Teams 4C; a refused move is the alert `board-alert`; plugin off: the page is not reachable (guard of Teams 1).

## Build

- `HarnessUiApi.moveTaskToColumn(id: string, columnId: string, headers?: HarnessApprovalHeaders): Observable<TaskView>` → `POST /tasks/:id/column`, written as `startTask`.
- `types.ts`: `BoardColumnView` gains `status`, `origin`, `total`; `TaskView` gains `columnId?`.
- `statusToColumn` goes away. `private readonly columnOfTask = computed(() => new Map(this.columns().flatMap((column) => column.tasks.map((task) => [task.id, column.id] as const))))`; `kanbanConfig.status` is `columnOfTask().get(task.id) ?? task.status`. `columnTitleFor(status)` takes the first column with that `status`.
- `columnTitle(id, fallback)`: the key `harness.board.column.<id>` only when the origin is `core`; else the title of the answer, given to `translate.instant` (a plugin may give a key; a plain text comes back as it is).
- `onMoved(event)`: the column of `event.toColumn`. When it holds `cancelled`: ask with `confirmBoard`; No → `reload()` and stop. Then `requestWithApproval(event.task, (approval) => this.api.moveTaskToColumn(event.task.id, column.id, approval))`. It no longer calls `transition`.
- `transition` stays for the buttons of the drawer.
- After a refusal the page reads the board again, as today: the card returns to its place and the alert keeps the reason.

## Tests first

`harness-board-page.component.spec.ts` (add): "sends the column by drag and by keyboard and shows a refusal"; "asks before a column that cancels"; "draws each card in the column the server gave" (two columns holding `todo`); "uses the title of a plugin column"; "a wide agent asks for the credential and sends the column again". The specs that proved `transitionTask` for a drop now prove `moveTaskToColumn`: list them in the report.
`plugins/core/src/ui/api/harness-api.service.spec.ts` (add): the path, the body and the two headers.

## Checks

```bash
npm --prefix plugins/board run build
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/api/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/own-texts.test.ts tests/integration/server/board-columns.test.ts   # all pass
git grep -n "statusToColumn" -- plugins   # prints nothing
```

## Documentation in the same change

README of the board page: columns, the drop, the plugin titles. `PARITY.md`.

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

- A second board, or a change of the look of the columns.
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
3. Write `workdocs/ai/reports/REPORT-board-columns-2.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
