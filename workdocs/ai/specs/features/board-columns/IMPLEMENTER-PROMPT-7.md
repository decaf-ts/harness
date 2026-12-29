# Implementer, board-columns slice 7: the sources on the screen

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 6B of this spec is approved and merged in your base, `HarnessPlugin` (`plugins/core/src/ui/plugin/plugin.ts`) has the member `sections`, and the settings rows have the inputs `total` and `moreError`. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person connects Jira and GitHub in the settings, maps status and fields, sees what was done, and brings tickets from the bar of the board.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/integrations.png` with `workdocs/ui-ux-proposal/mockups/integrations.html` for the settings page (the image ends before the last card, which is in the mockup); `workdocs/ui-ux-proposal/images/board.png` with `workdocs/ui-ux-proposal/mockups/board.html` for the bar. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `harness-settings`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. What slice 4 of this spec made: `plugins/board/src/ui/layout/BoardLayoutModel.ts`, `handlers/columns.handler.ts`, `services/columns.service.ts`, `components/columns/`, `plugin.ts`.
2. `plugins/core/src/ui/components/settings/tabs/tabs.component.html` (`ngx-decaf-tab`); `plugins/providers/src/ui/components/pane/pane.component.html` (switch, Test connection with its spinner); `plugins/commands/src/ui/components/form/` (a model drawn by `ngx-decaf-renderer`).
3. `src/backend/server/controllers/board-sources.controller.ts` and `src/backend/core/board/sources.ts` (slices 6 and 6B).
4. `plugins/core/src/ui/services/notices.service.ts`, `setPluginEnabled(id, enabled)`; `isPluginActive`.

## New component

`DcfHarnessBoardSourcesComponent`, `ngx-decaf-harness-board-sources`, in `plugins/board/src/ui/components/sources/`. It joins the ready pieces of the map; the plan has its row in "New components". No other one.

## Map of the settings page

| Part of the base | Region | Component and exact props | Style | Text (`harness.board.sources.*`) | Copy of |
| --- | --- | --- | --- | --- | --- |
| "Integrations" | `top`, first line, `top` | `ngx-decaf-card-title`, `harnessSettingsHeading.title` | of the kit | `title` | `BoardLayoutModel.ts` of slice 4 |
| "Last sync 2m ago" | first line, `main` | `ngx-decaf-card-description`, by the handler | of the kit | `last`, `never`, `lastFailed` | the same |
| "Test connection" | first line, `left` | `ngx-decaf-button`, `harnessSettingsHeading.secondary`; disabled with no binding | of the kit | `test` | the same |
| "Save changes" | first line, `right` | `ngx-decaf-button`, `harnessSettingsHeading.primary`; disabled with nothing changed | of the kit | `save` | the same |
| scope User, Project | second line, `left` | `ngx-decaf-select`, `required: true`: "All projects", then each project | of the kit | `harness.board.settings.scope` | the same |
| list at the left: Jira, GitHub | `main`, on top | `ngx-decaf-tab [items] [(activeIndex)]`, one tab for each source. Slice 11, which brings the third source, turns it into the list at the left of the base | of the kit | title of the source | `plugins/core/src/ui/components/settings/tabs/tabs.component.html` |
| Linear, Zendesk, GitLab, Slack | - | drawn by slices 11, 12 and 13 | - | - | - |
| search of integrations | - | drawn by slice 11, with the list at the left | - | - | - |
| "Connected", on, off | first row of the first card | `ngx-decaf-harness-settings-item [label]`; `ngx-decaf-badge size="small" shape="rounded" fill="light"`, `color` `success`, `light` or `danger`; `ngx-decaf-checkbox [switcher]="true"` | `harnessSettingsRowTheme` | `state.on`, `state.off`, `state.failed`, `enabled` | `plugins/providers/src/ui/components/pane/pane.component.html:29` |
| card "Connection" | `main`, card 1 | `ngx-decaf-harness-settings-card title`, `ngx-decaf-renderer [model]="connection"` | of the kit | `connection` | `plugins/commands/src/ui/components/form/form.component.html:19` |
| Site URL, Account email; repository for GitHub | card 1 | fields of the model `BoardJiraConnectionForm` or `BoardGithubConnectionForm` | of the kit | `baseUrl`, `username`; `owner`, `repo`, `githubBaseUrl` | `CommandForm.ts` |
| API token, "Replace" | card 1, after the form | `ngx-decaf-harness-settings-item`; with a key saved: the text `keySaved` and `ngx-decaf-button fill="outline" size="small"` "Replace"; else, or after Replace: `ngx-decaf-input type="password" autocomplete="off"` | of the kit | `key`, `keyHelp`, `keySaved`, `replace` | `plugins/providers/src/ui/components/pane/pane.component.html`, the field of its key |
| card "Sync rules" | card 2 | `settings-card`, `ngx-decaf-renderer [model]="rules"` | of the kit | `rules` | the same |
| Project keys, JQL filter | card 2 | text fields; the keys separated by commas. Only Jira | of the kit | `projectKeys`, `jql` | - |
| Direction | card 2 | a select with three options in place of the three buttons joined: the form of the kit has no such control | of the kit | `direction`, `both`, `pull`, `push` | - |
| - (how often) | card 2 | number, 0 to 1440 | of the kit | `everyMinutes`, `everyMinutesHelp` | - |
| Create tasks from new issues | card 2 | switch | of the kit | `createTasks` | - |
| Write status back; Push run evidence | card 2 | drawn by slice 8, with what they do | - | - | - |
| card "Status mapping": status, column, action | card 3 | `settings-card`; one `settings-item` for each row, `[label]` the status, with two `ngx-decaf-select` (column, action) and a button `...` with Remove; under them a row with `ngx-decaf-input`, whose list comes from `statuses`, and `ngx-decaf-button fill="outline" size="small"` "Add". **Differs**: rows in place of a table, as every list of the settings | `harnessSettingsRowTheme` | `statusMap`, `column`, `action`, `action.none`, `action.run`, `action.stop`, `action.archive`, `addStatus` | `plugins/board/src/ui/components/columns/columns.component.html` of slice 4 |
| pause | card 3 | not drawn: a stopped agent keeps its conversation, so pause is `stop` (plan, "Assumptions") | - | - | - |
| card "Field mapping" | card 4 | `settings-card`, `ngx-decaf-renderer [model]="fields"`; only Jira | of the kit | `fieldMap`, `field.title`, `field.description`, `field.priority`, `field.labels`, `field.sprint` | the same as card 1 |
| externalId ← key | card 4 | not drawn: the id of a ticket is not a choice | - | - | - |
| rows "pull", "push", "skip" | card 5 | `settings-card`, `ngx-decaf-harness-settings-rows #list [rows] [total] [moreError] (moreEvent)`; `settings-item [literal]="true" [label]="text"`; `ngx-decaf-badge size="small" shape="rounded" fill="light"`: `created` and `written` `success`, `updated` `primary`, `skipped` and `pending` `warning`, `failed` `danger`; the relative time | `harnessSettingsRowTheme` | `log`, `outcome.*` | `MOULD.md`, section 4 |
| remove the connection | first card, last row | `ngx-decaf-button color="danger" fill="outline" size="small"`, with a question | of the kit | `forget`, `forgetQuestion` | `plugins/board/src/ui/helpers/confirm.ts` |

States: loading and failure with Retry in the first card; not connected: the cards 3 to 5 are not drawn and the first says `notConnected`; empty log: `ngx-decaf-harness-settings-empty icon="history" [title]`; plugin of the source off: only the first card, with "Off" and the switch, which calls `setPluginEnabled("@decaf-ts/harness-board-<jira, github>", true)`; limited device: the reason of the `403` in `ngx-decaf-alert`; refused save: the reason under its field, the rest as typed.

## Map of the bar of the board

| Part of the base | Region | Component and exact props | Style | Text | Copy of |
| --- | --- | --- | --- | --- | --- |
| "Sync Jira" | the bar, right, 2 | one `ngx-decaf-button type="button" fill="outline" size="small"` with one source connected; with more, the same button "Sync" opens `ngx-decaf-harness-menu` with a row for each. `[title]` has the last time | of the kit | `harness.board.toolbar.syncOne`, `syncMany`, `lastSync` | slice 4, the menu of a column |
| none connected | the same place | the same button, "Connect a source", to `/settings/board-sources` | of the kit | `harness.board.toolbar.connect` | - |
| paste ticket addresses (product plan 5.4) | row of that menu and of the button's own menu: "Bring by address" | the window: `ngx-decaf-harness-modal size="small"`, `ngx-decaf-label` + `ngx-decaf-text-area [rows]="6"`, `<div dcfModalFooter>` Cancel, Bring | of the kit | `harness.board.links.*` | `plugins/board/src/ui/components/new-task/new-task.component.html` |

With one source connected the button also opens the menu, with "Sync now" and "Bring by address": the button always opens the menu when a source is connected.

## Build

- `HarnessUiApi`: `boardSourceSettings`, `saveBoardSource`, `forgetBoardSource`, `testBoardSource`, `boardSourceLog`, `boardLinks`; the types beside `BoardSourceDescriptor`.
- `plugins/board/src/shared/models/`: `BoardJiraConnectionForm`, `BoardGithubConnectionForm`, `BoardSourceRulesForm`, `BoardFieldMapForm`, `@uimodel("ngx-decaf-crud-form")` with the fields of the map; they are fields of a form, no table.
- `plugins/board/src/ui/services/sources.service.ts`, layout `BoardSourcesLayoutModel` and handler `sources.handler.ts`, as the ones of slice 4.
- `plugin.ts`: `sections = [{ key: "board-sources", title: "harness.board.sources.menu", order: 31, group: "agents", layout: () => import("./layout/BoardSourcesLayoutModel").then((m) => m.BoardSourcesLayoutModel) }]`.
- After Test: `sources.testOk` or `sources.testFailed` in an `ngx-decaf-alert [closable]="true"` over the cards; after Save `sources.saved`, the same way. The help of the mapping is `sources.statusMapHelp`; with the plugin of the source off the first card says `sources.pluginOff`; the empty log says `sources.logEmpty`; the row of the menu of the bar that reads is `toolbar.syncNow`.
- One Save sends the whole config with one request: `config` is built from the four forms and the mapping over the config that was read, so a field of slice 8 is not lost. The typed key leaves the memory of the page after the answer.
- The board reads `boardSourceSettings` once, and again at each `BOARD_UPDATES` that follows a sync of its own. `intake(source.id)` of today becomes `sync`, with the project of the board. After a sync with refused tickets, `board-alert` says `harness.board.sources.refused` with the number and the way to the settings.
- The window of the addresses: one address in each line; when all entered it closes; else it stays and lists `<address>: <reason>`, and the ones that entered leave the text.

| Key (`plugins/board/src/ui/i18n`, under `harness.board`) | en | pt |
| --- | --- | --- |
| `sources.menu` / `sources.title` | Board sources / Board sources | Origens do quadro / Origens do quadro |
| `sources.last` / `sources.never` | Last sync {time} ago / Not read yet | Última leitura há {time} / Ainda não foi lida |
| `sources.lastFailed` | The last sync failed: {why} | A última leitura falhou: {why} |
| `sources.test` / `sources.testOk` | Test connection / The connection answers. | Testar ligação / A ligação responde. |
| `sources.testFailed` | It did not answer: {why} | Não respondeu: {why} |
| `sources.save` / `sources.saved` | Save changes / Saved. | Salvar alterações / Salvo. |
| `sources.state.on` / `sources.state.off` / `sources.state.failed` | Connected / Off / Failing | Ligada / Desligada / Com falha |
| `sources.enabled` | Read and write this source | Ler e escrever nesta origem |
| `sources.notConnected` | Fill the address and the key, then save. | Preencha o endereço e a chave e salve. |
| `sources.pluginOff` | This source is turned off. | Esta origem está desligada. |
| `sources.connection` / `sources.rules` | Connection / Reading rules | Ligação / Regras de leitura |
| `sources.baseUrl` / `sources.username` | Address of the site / Account e-mail | Endereço do site / E-mail da conta |
| `sources.owner` / `sources.repo` | Owner / Repository | Dono / Repositório |
| `sources.githubBaseUrl` | Address, only for a server of your own | Endereço, só para um servidor próprio |
| `sources.key` / `sources.replace` | Access key / Replace | Chave de acesso / Substituir |
| `sources.keyHelp` | Kept in the vault. It is never shown again. | Guardada no cofre. Nunca volta a ser mostrada. |
| `sources.keySaved` | A key is saved. | Há uma chave salva. |
| `sources.projectKeys` / `sources.jql` | Project keys, separated by commas / Your own filter (JQL) | Chaves dos projetos, separadas por vírgulas / Filtro próprio (JQL) |
| `sources.direction` | Direction | Direção |
| `sources.both` / `sources.pull` / `sources.push` | Read and write / Only read / Only write | Ler e escrever / Só ler / Só escrever |
| `sources.everyMinutes` | Read every (minutes) | Ler a cada (minutos) |
| `sources.everyMinutesHelp` | 0 reads only when you ask. | 0 lê só quando você pede. |
| `sources.createTasks` | Make a card of each new ticket | Criar um cartão para cada ticket novo |
| `sources.statusMap` / `sources.column` / `sources.action` | Status / Column / Agent | Estados / Coluna / Agente |
| `sources.statusMapHelp` | With no line here the column is guessed. With lines, a status that is not here is left out. | Sem nenhuma linha a coluna é deduzida. Com linhas, um estado que não esteja aqui fica de fora. |
| `sources.action.none` / `sources.action.run` / `sources.action.stop` / `sources.action.archive` | Nothing / Start / Stop / Put away | Nada / Iniciar / Parar / Guardar |
| `sources.addStatus` / `sources.add` / `sources.remove` | Status in the source / Add / Remove | Estado na origem / Adicionar / Remover |
| `sources.fieldMap` | Fields of the ticket | Campos do ticket |
| `sources.field.title` / `sources.field.description` / `sources.field.priority` | Title / Description / Priority | Título / Descrição / Prioridade |
| `sources.field.labels` / `sources.field.sprint` | Labels / Sprint | Etiquetas / Sprint |
| `sources.log` / `sources.logEmpty` | What was done lately / Nothing was done yet. | O que foi feito há pouco / Ainda nada foi feito. |
| `sources.outcome.created` / `sources.outcome.updated` / `sources.outcome.skipped` | new / changed / left out | novo / alterado / de fora |
| `sources.outcome.failed` / `sources.outcome.pending` / `sources.outcome.written` | failed / to write / written | falhou / por escrever / escrito |
| `sources.forget` | Remove the connection | Remover a ligação |
| `sources.forgetQuestion` | Remove the connection with {name}? The key is deleted. The cards stay. | Remover a ligação com {name}? A chave é apagada. Os cartões ficam. |
| `sources.refused` | {n} tickets were left out. See why in the settings. | {n} tickets ficaram de fora. Veja o motivo nas configurações. |
| `toolbar.syncOne` / `toolbar.syncMany` / `toolbar.syncNow` | Sync {name} / Sync / Sync now | Sincronizar {name} / Sincronizar / Sincronizar agora |
| `toolbar.lastSync` / `toolbar.connect` | Last sync {time} ago / Connect a source | Última leitura há {time} / Ligar uma origem |
| `links.menu` / `links.title` | Bring by address / Bring tickets | Trazer por endereço / Trazer tickets |
| `links.field` / `links.bring` | Addresses, one in each line / Bring | Endereços, um por linha / Trazer |
| `links.refused` | These did not enter: | Estes não entraram: |

(Where a row has more than one key, the texts are in the same order.)

## Tests first

`plugins/board/src/ui/components/sources/sources.component.spec.ts`: "draws the parts of the map for each source"; "never shows the key"; "a source whose plugin is off can be turned on"; "one save sends the whole config and keeps the fields it does not draw"; "a refused save keeps what was typed"; "a mapped status can be added, changed and removed"; "the log asks its next page"; "removing asks first".
`harness-board-page.component.spec.ts` (add): "the bar offers the connected sources"; "brings tickets by address"; "says how many were left out".
`plugins/board/src/ui/layout/BoardSourcesLayoutModel.spec.ts`, as slice 4.

## Checks

```bash
npm run plugin-list && npm --prefix plugins/board run build
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts' 'src/app/pages/settings/*.spec.ts'   # all pass
npx vitest run tests/unit/structure tests/integration/server/board-sources.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components/sources   # prints nothing
git diff <base>..HEAD -- plugins/board/src/ui | grep -E "^\\+.*(localStorage|sessionStorage)"   # prints nothing
```

## Documentation in the same change

README of the component and of the board page; READMEs of `plugins/board-jira` and `plugins/board-github` (the settings page in place of the variables); `workdocs/ai/skills/harness-settings/SKILL.md`, the list of sections; `PARITY.md`.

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
3. Write `workdocs/ai/reports/REPORT-board-columns-7.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
