# Implementer, board-columns slice 4: the page of the columns, and the menu of a column

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 3 of this spec is approved and merged in your base, and `plugins/core/src/ui/components/settings/rows/rows.component.ts` has the inputs `total` and `moreError`. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person arranges the columns in Settings, Board, and does the quick changes in the "..." of a column on the board.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/board.png` with `workdocs/ui-ux-proposal/mockups/board.html` for the "..." of a column; the settings page is in no image and takes the arrangement of `workdocs/ai/reports/settings-standard/MOULD.md` and of the page Commands. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `harness-settings`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `plugins/commands/src/ui/`: `layout/CommandsLayoutModel.ts`, `handlers/heading.handler.ts`, `handlers/filter.handler.ts`, `services/state.service.ts`, `components/list/`, `components/form/`, `plugin.ts`; `plugins/commands/src/shared/models/CommandForm.ts`. These are what you copy the structure from.
2. `plugins/core/src/ui/components/menu/README.md`; `plugins/agents/src/ui/components/pane/pane.component.html:67`, a menu opened by a button.
3. `plugins/board/src/ui/plugin.ts`, `src/frontend/src/app/pages/settings/plugin-settings.registry.ts` and its spec.

## New component

`DcfHarnessBoardColumnsComponent`, `ngx-decaf-harness-board-columns`, in `plugins/board/src/ui/components/columns/` (`columns.component.ts|html|scss|spec.ts`, `theme.ts`, `README.md`). It joins the ready pieces of the map; the plan has its row in "New components". No other one.

## Map of the settings page

| Part | Region | Component and exact props | Style | Text | Copy of |
| --- | --- | --- | --- | --- | --- |
| title | `top`, first line, `top` | `ngx-decaf-card-title`, `{ ...harnessSettingsHeading.title, content }` | of the kit | `harness.board.settings.title` | `CommandsLayoutModel.ts:46` |
| refresh | `top`, first line, `main` | `ngx-decaf-icon`, `harnessSettingsHeading.refresh`, `@uionclick` | of the kit | `nameRefreshButton` with `harness.board.settings.refresh` | `CommandsLayoutModel.ts:53` |
| new column | `top`, first line, `right` | `ngx-decaf-button`, `{ ...harnessSettingsHeading.primary, label }`, `@uionclick` | of the kit | `harness.board.settings.new` | `CommandsLayoutModel.ts:57` |
| scope | `top`, second line, `left`, `col: 1` | `ngx-decaf-select`, `required: true`: "All projects", then each project | of the kit | `harness.board.settings.scope`, `harness.board.settings.allProjects` | `CommandsLayoutModel.ts:76` |
| number | second line, `main`, `col: 1` | `ngx-decaf-card-description` | of the kit | `harness.board.settings.count` | `CommandsLayoutModel.ts:84` |
| card | `main` | `ngx-decaf-harness-settings-card`, `[loading]`, `[error]`, `errorTitle="harness.board.settings.failed"`, `(retryEvent)` | of the kit | - | `MOULD.md`, component skeleton |
| one column | row | `ngx-decaf-harness-settings-rows #list [rows]`, `ngx-decaf-harness-settings-item [theme]="harnessSettingsRowTheme" [literal]="true" [label]="title"` | `harnessSettingsRowTheme` | - | `plugins/commands/src/ui/components/list/list.component.html:36` |
| status it holds, source, project | row, `itemText`, one muted line | text, parts joined by " · " | `theme.muted`: copy the slot `muted` of the list of Commands | `harness.board.settings.holds`, `harness.board.settings.receives` | the same, `:52` |
| origin | row, controls | `ngx-decaf-badge size="small" shape="rounded" fill="light" color="light"` | of the kit | `harness.board.settings.origin.<core, plugin, person>` | the same, `:81` |
| visible | row, controls | `ngx-decaf-checkbox [switcher]="true" [checked]="!hidden"` | `theme.rowToggle` copied from the same list | `harness.board.settings.visible` | the same, `:93` |
| Move up, Move down, Edit, Delete or Reset | row, last control | one button `...` (`ngx-decaf-button type="button" fill="outline" color="default" size="small" [className]="rowButtonClass"`, `rowButtonClass = harnessSettingsRowButtonClass`) that opens `ngx-decaf-harness-menu [open] [anchor] label [items] (selectEvent) (closeEvent)` | of the kit | the four keys below | `plugins/agents/src/ui/components/pane/pane.component.html:67` |
| window New, Edit | over the page | `ngx-decaf-harness-modal [(open)] [title] size="small"`, `ngx-decaf-harness-modal-section`, `ngx-decaf-renderer [model] [globals]`, footer `<div dcfModalFooter>`: Cancel (`fill="outline" size="small"`), Save (`color="primary" size="small"`) | of the kit | below | `plugins/commands/src/ui/components/form/form.component.html:1` |
| question of Delete | over the page | `presentModalConfirm` as `plugins/board/src/ui/helpers/confirm.ts`, `role: "delete"`, `buttonColor: "error"` | of the kit | below | `plugins/board/src/ui/helpers/confirm.ts:20` |

States: loading, failure with Retry (the card); empty cannot happen (six base columns); no permission: a `403` shows its text over the list, by `ngx-decaf-alert color="danger" [closable]="true"`, as `plugins/usage/src/ui/components/attribution/attribution.component.html:46`; plugin off: only the switch, which the settings page draws by itself.

## Map of the board

| Part of the base | Region | Component and exact props | Style | Text | Copy of |
| --- | --- | --- | --- | --- | --- |
| name and number of a column | head of the column | `<ng-template ngx-decaf-kanban-column-header let-column let-count="count">`: the name in an `h2`, the number in `ngx-decaf-badge color="light" size="small"` | new slots `columnHead`, `columnName` of the theme of the page: `flex items-center gap-2 px-1 pb-2` and the classes of the slot `cardTitle` | as slice 2 | base, `.col__head` |
| `...` | head, at the right | `ngx-decaf-button type="button" fill="outline" color="default" size="small" [className]="harnessSettingsRowButtonClass" [ariaLabel]`, `ngx-decaf-icon name="dots" size="small"`, and one `ngx-decaf-harness-menu` for the page, `[anchor]` the pressed button | of the kit | `harness.board.columnMenu.label` with `{ name }` | `plugins/agents/src/ui/components/pane/pane.component.html:60` |

Rows of the menu, in order: `rename`, `left`, `right`, `hide`, `all` (with `separatorBefore`). `left` is disabled in the first column and `right` in the last. A limited device receives `403` and sees the reason in `board-alert`.

## Build

- `HarnessUiApi`: `boardColumns(projectId?)`, `createBoardColumn(body)`, `changeBoardColumn(id, body)`, `orderBoardColumns(body)`, `removeBoardColumn(id, projectId?)`; the types beside `BoardColumnView`.
- `plugins/board/src/shared/models/BoardColumnForm.ts` (new folder `shared`, with `index.ts`): `@uimodel("ngx-decaf-crud-form")`, fields `title` (text, required, `maxlength: 60`), `status` (select, required, the seven statuses with their names, hidden in an update with `@hideOn(OperationKeys.UPDATE)`), `source` (select: "Any", Local, and one for each line of `HarnessUiApi.boardSources()`, by its title). The options are given when the window opens, as `CommandForm.ts` gives the ones of its scope with `setScopeOptions`: copy that function and the call in `form.component.ts`. A source of the column that is not in the answer, its plugin being off, stays as one more option with its id. Copy `CommandForm.ts`. Wire `@decaf-ts/harness-board/shared` in the three `tsconfig` files that `harness-ui-components`, "Wiring", names.
- `plugins/board/src/ui/services/columns.service.ts`, `DcfHarnessBoardColumnsService`, `@Injectable({ providedIn: "root" })`: rows, scope, loading, error, open form; it reads again after each change and when `BOARD_UPDATES` tells. It keeps the text typed when a save is refused and shows the reason in the window.
- `plugins/board/src/ui/layout/BoardLayoutModel.ts` with `BoardHeadingModel`, `BoardFilterModel`, `BoardTopModel`, `BoardLayoutModel` (`static readonly ownCard = true`, `ngxProviders`), and `handlers/columns.handler.ts`, as the skeleton of `MOULD.md`.
- `plugin.ts`: `@panel({ id: "board.settings", pluginId: "board", slot: "sidebar.settings", title: "harness.board.settings.menu", order: 30 })`, `settingsGroup = "agents"`, `layout = () => import("./layout/BoardLayoutModel").then((m) => m.BoardLayoutModel)`. The address is `/settings/board`. The text `settings.off.about.board` goes in the application catalogue (`src/frontend/src/assets/i18n`), beside the others.
- The window has the title `settings.newTitle` or `settings.editTitle`, its fields the labels `settings.fieldTitle`, `settings.fieldStatus` (help `settings.fieldStatusHelp`) and `settings.fieldSource` (first option `settings.anySource`), and the footer `settings.cancel` and `settings.save`; the question of Delete is `settings.deleteQuestion`.
- Each change of a column sends the `revision` it was read with as `expectedRevision`; a `409` reads the list again and shows the reason.
- A row with `forced` (slice 3) has the help `settings.forced` under its name.
- Move up and down send the whole new list to `orderBoardColumns`.
- On the board: `rename` opens `/settings/board?edit=<id>&projectId=<project>`, whose page opens the window of that column. `left`, `right` and `hide` send their request with the project of the board (`knownProjectId()`), or with none. `all` goes to `/settings/board`.

| Key (`plugins/board/src/ui/i18n`, under `harness.board`) | en | pt |
| --- | --- | --- |
| `settings.menu` | Board | Quadro |
| `settings.title` | Board columns | Colunas do quadro |
| `settings.refresh` | Read the columns again | Ler as colunas de novo |
| `settings.new` | New column | Nova coluna |
| `settings.forced` | Shown while no other column holds these cards. | Mostrada enquanto nenhuma outra coluna recebe estes cartões. |
| `settings.scope` | Project | Projeto |
| `settings.allProjects` | All projects | Todos os projetos |
| `settings.count` | {n} columns | {n} colunas |
| `settings.failed` | The columns could not be read | Não foi possível ler as colunas |
| `settings.holds` | Holds: {status} | Guarda: {status} |
| `settings.receives` | Receives the cards of {source} | Recebe os cartões de {source} |
| `settings.origin.core` | Base | Base |
| `settings.origin.plugin` | Plugin | Plugin |
| `settings.origin.person` | Yours | Sua |
| `settings.visible` | Visible | Visível |
| `settings.up` | Move up | Mover para cima |
| `settings.down` | Move down | Mover para baixo |
| `settings.edit` | Edit | Editar |
| `settings.delete` | Delete | Excluir |
| `settings.reset` | Back to the original | Voltar ao original |
| `settings.more` | More actions for {name} | Mais ações de {name} |
| `settings.newTitle` | New column | Nova coluna |
| `settings.editTitle` | Edit {name} | Editar {name} |
| `settings.fieldTitle` | Name | Nome |
| `settings.fieldStatus` | What a card there is | O que é um cartão ali |
| `settings.fieldStatusHelp` | A card dropped there takes this state. "In progress" starts its agent. | O cartão solto ali passa a este estado. "Em andamento" inicia o agente. |
| `settings.fieldSource` | Cards that enter by themselves | Cartões que entram sozinhos |
| `settings.anySource` | Any | Qualquer um |
| `settings.save` | Save | Salvar |
| `settings.cancel` | Cancel | Cancelar |
| `settings.deleteQuestion` | Delete the column "{name}"? Its cards stay on the board, in the first column of the same state. | Excluir a coluna "{name}"? Os cartões ficam no quadro, na primeira coluna do mesmo estado. |
| `columnMenu.label` | Actions of the column {name} | Ações da coluna {name} |
| `columnMenu.rename` | Rename | Renomear |
| `columnMenu.left` | Move left | Mover para a esquerda |
| `columnMenu.right` | Move right | Mover para a direita |
| `columnMenu.hide` | Hide | Ocultar |
| `columnMenu.all` | All columns | Todas as colunas |
| `status.cancelled` | Cancelled | Cancelada |

`settings.off.about.board` (application catalogue): en "Gives agents tasks on a board, with your own columns.", pt "Dá tarefas aos agentes num quadro, com as suas próprias colunas.". A key above that is already in a catalogue keeps the text it has.

## Tests first

`plugins/board/src/ui/components/columns/columns.component.spec.ts`: "lists the columns and does each action" (one request each, its body checked); "draws the parts of the map in order"; "a refusal keeps what was typed and says why"; "asks before deleting, and offers the original for a base column"; "opens the column named by the address"; "offers every source the server answers, and keeps one whose plugin is off"; "says why a hidden column is shown".
`plugins/board/src/ui/layout/BoardLayoutModel.spec.ts`: copy `plugins/agents/src/ui/layout/AgentsLayoutModel.spec.ts`.
`harness-board-page.component.spec.ts` (add): "the menu of a column changes it for the project of the board"; "the first and the last column cannot go further".
`src/frontend/src/app/pages/settings/plugin-settings.registry.spec.ts` (add): "the board sections show only the switch while the plugin is off".

## Checks

```bash
npm run plugin-list && npm --prefix plugins/board run build
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts' 'src/app/pages/settings/*.spec.ts'   # all pass
npx vitest run tests/unit/structure tests/unit/plugins/board-bundles.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components/columns   # prints nothing
```

## Documentation in the same change

README of the component and of the board page; `plugins/board/README.md` and `AGENTS.md` (settings, `shared`); `workdocs/ai/skills/harness-settings/SKILL.md`, the line of the group AI and agents; `PARITY.md`.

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
3. Write `workdocs/ai/reports/REPORT-board-columns-4.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
