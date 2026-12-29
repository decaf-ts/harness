# Implementer, slice 3: the page of settings

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 2 of this spec is approved and in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** In Settings, Checks, a person sees the checks of a workspace, accepts a suggestion, changes them, approves or writes the file, runs them and reads their logs.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. A symbol said to be "of teams N" was made by slice N of `workdocs/ai/specs/features/teams/plan.md`. Note `git rev-parse HEAD` before your first change: it is the base commit of the report.

## Read first

1. Load, as the first step and in this order, from `workdocs/ai/skills/`: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-code-smells` before the commit; and the global `accessibility-audit`. And `harness-settings` with `references/layout.md`, `saving.md` and `components.md`, and `references/updates.md` of `harness-plugin`.
2. `workdocs/ai/specs/features/teams/SCREENS.md`, whole. This screen is in no image: it takes the arrangement of the page of settings, whose rule is a file that is not versioned, `workdocs/ai/reports/settings-standard/MOULD.md` of the main copy. The orchestrator puts it in the worktree; its parts are also written in the map below. Then open `workdocs/ui-ux-proposal/images/integrations.png` with `workdocs/ui-ux-proposal/mockups/integrations.html`: cards with their heading above, main action at the right.
3. `workdocs/ai/specs/features/workspace-checks-screen/plan.md`: criteria 13 to 21, "Screens".
4. The delivered page to copy, file by file: `plugins/workspaces/src/ui/layout/ProjectsLayoutModel.ts`, `plugins/git/src/ui/layout/WorktreesLayoutModel.ts` (a button with click and render), `plugins/git/src/ui/handlers/worktrees-section.handler.ts`, `plugins/workspaces/src/ui/components/projects/` (component, template, theme, spec, README).
5. The README of `card`, `rows`, `item`, `empty` and `preview` in `plugins/core/src/ui/components/settings/`; `components/harness-modal/README.md`; `components/menu/README.md`.
6. `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.ts`, `requestWithApproval` (1038) and its use of `DcfHarnessApprovalService` and `ngx-decaf-harness-approval-question`: how a `401` is asked.

## What to build

**`HarnessUiApi`** (`plugins/core/src/ui/api/`), with the types of the answers beside `TaskView`: `workspaceChecks(id)`, `saveWorkspaceChecks(id, body, approval?)`, `approveWorkspaceChecks(id, hash, approval?)`, `suggestWorkspaceChecks(id)`, `writeWorkspaceChecks(id, approval?)`, `runWorkspaceChecks(id, names?, approval?)`, `stopWorkspaceChecks(id)`, `lastWorkspaceChecks(id)`, `workspaceCheckRuns(id, { page, limit, taskId? })`, `workspaceCheckLog(id, runId)`.

**The section**: in `sections` of `plugins/workspaces/src/ui/plugin.ts`, first of the list: `{ key: "checks", title: "settings.menu.checks", icon: "ti-checklist", order: 55, group: "agents", layout: () => import("./layout/ChecksLayoutModel").then((m) => m.ChecksLayoutModel) }`. The order places it after Hooks: the expected list of `src/frontend/src/app/pages/settings/plugin-settings.registry.spec.ts` (line 266) becomes `..., 'commands', 'hooks', 'checks', 'memory', ...`(Hooks has 50 and Memory 60). Add the row of `key: "checks"` to `tests/unit/structure/settings-section-icons.test.ts`, as `archived` has.

**`plugins/workspaces/src/ui/layout/ChecksLayoutModel.ts`** and **`handlers/checks-section.handler.ts`** (new), and the one new component of this spec, **`plugins/workspaces/src/ui/components/checks/`**: `DcfHarnessWorkspacesChecksComponent`, `ngx-decaf-harness-workspaces-checks`, exported by `public-api.ts`. Inputs: `place: "settings" | "panel"`, `"panel"` by default, and the layout gives the other one: `@uislot(DcfHarnessWorkspacesChecksComponent, { place: "settings" })`, as `ArchivedLayoutModel.ts` gives props to a component (here both places draw what this page says; slice 4 makes the panel its own); `workspaceId?: string`, which wins over every other choice of a workspace; and the four of `IDecafComponent` as in `projects.component.ts`.

## Map of the screen

**Title line**, `ChecksHeadingModel` (`@uilayout("ngx-decaf-section", true)`), copy of `ProjectsHeadingModel`:

| Position | Component | Exact props | Text |
| --- | --- | --- | --- |
| `top` | `ngx-decaf-card-title` | `...harnessSettingsHeading.title` | `settings.menu.checks` |
| `left` | `ngx-decaf-button` | `...harnessSettingsHeading.secondary`; one `@uion({ handleClick, render })`, as `WorktreesLayoutModel.ts:51`; disabled while the file rules or no workspace is chosen | `...suggest` |
| `main` | `ngx-decaf-icon` | `...harnessSettingsHeading.refresh`, `@uionclick`; named by `nameRefreshButton` | `...refresh` |
| `right` | `ngx-decaf-button` | `...harnessSettingsHeading.primary`; one `@uion({ handleClick, render })`; disabled as `left`, and with 10 checks | `...add` |

**Filter line**, `ChecksFilterModel` (`@uilayout("ngx-decaf-section", 4)`), with no search: there are 10 checks at most.

| Position | Component | Exact props | Text |
| --- | --- | --- | --- |
| `left` | `ngx-decaf-select` | `required: true, disableClear: true, col: 2`, `@uionrender`, tied by `bindSettingsFilter` (`scope`) | the titles of the workspaces of `workspaceBaseline()`, not translated; placeholder `...workspace` |
| `main` | `ngx-decaf-card-description` | `content: "", col: 2`, `@uionrender` | `settings.menu.checks` and the number |

`ChecksTopModel` puts them as `top` and `bottom`, and `ChecksLayoutModel` has `static readonly ownCard = true`, `ngxProviders` with the parts drawn by name, `top` and `main`, as `ProjectsLayoutModel.ts:75` to the end.

**Content**, `checks.component.html`: a `div` with `harnessSettingsCardsClass` and three cards. The theme has only `hint`, `meta`, `modalBody`, `field`, `fieldError`, copied from `plugins/workspaces/src/ui/components/projects/theme.ts` (`meta`, `modalBody`, `fieldError`), from `worktrees/theme.ts` (`hint`), and `field: "flex flex-col gap-1.5"`.

| Part | Component | Exact props | Text | Delivered one |
| --- | --- | --- | --- | --- |
| line over the cards | `p` | `hint`; with checks of the main copy, a second one `role="status"` | `...about`; `...fromMain` | `worktrees.component.html:2` |
| card of the checks | `ngx-decaf-harness-settings-card` | `[loading]`, `[error]`, `errorTitle="harness.workspaces.checks.loadError"`, `(retryEvent)`, `data-testid="checks-card"` | - | `projects.component.html:1` |
| rows | `<ul [class]="harnessSettingsRowsClass">` with `<li role="listitem" data-testid="checks-row">`: there is more than one card, so not `-rows` | - | - | `plugins/workspaces/src/ui/components/archived/archived.component.html:48` |
| one check | `ngx-decaf-harness-settings-item` | `[theme]="harnessSettingsRowTheme" [literal]="true" [label]="check.name" [helperText]="check.run"` | - | `projects.component.html:14` |
| its facts | `<p itemText [class]="theme.meta">` with one `span` each | - | `...minutes`; `...ran` with the date as `projects` writes it, or `...never` | `projects.component.html:20` |
| its last result | `ngx-decaf-badge` | `size="small" shape="rounded" fill="light"`, `color` by the table below, `role="status"`, `data-testid="checks-result"`; absent when it never ran | `...result.<result>` | `plugins/voice/src/ui/components/models/models.component.html:29` |
| its menu | `ngx-decaf-button` with `ngx-decaf-icon name="dots-vertical"`, and `ngx-decaf-harness-menu` | exactly those of `projects.component.html`, 36 to 61 | `...menu`; items `run` (`player-play`, `...run`), `log` (`file-text`, `...log`, only with a last run), `edit` (`pencil`, `...edit`), `remove` (`trash`, `...remove`, `danger: true, separatorBefore: true`); with the file ruling, only `run` and `log`; while they run, no `run` | the same |
| Run all, or Stop while they run | a `div` with the new slot `actions: "flex flex-wrap justify-end gap-2"`, after the `ul`, inside the card | `ngx-decaf-button type="button" size="small"`, `color="primary"` for Run all, `fill="outline"` for Stop; `data-testid="checks-run-all"`, `checks-stop` | `...runAll`, `...stop` | `plugins/core/src/ui/components/settings/card/card.component.html`, its button |
| no check | `ngx-decaf-harness-settings-empty` | `icon="checklist"`, `[title]`, `subtitle`, `data-testid="checks-empty"` | `...empty`, `...emptyHelp`; with no workspace at all `...noWorkspace` and no subtitle | `projects.component.html:66` |
| card of the preparation | `ngx-decaf-harness-settings-card title="harness.workspaces.checks.setup"` with one item: label `...setup`, helper `...setupHelp`, `itemText` with the command in `code` when there is one and `...minutes`, and an `Edit` button `fill="outline" color="default" size="small"`; no button with the file ruling | `data-testid="checks-setup"` | above | `projects.component.html:14` |
| card of the file | `ngx-decaf-harness-settings-card title="harness.workspaces.checks.file"` with one item, `[literal]="true"`, label `.harness/checks.json`, helper by the state | `data-testid="checks-file"` | by the table below | the same |

| Result | color | | State of the file | Helper | Button at the right |
| --- | --- | --- | --- | --- | --- |
| `running` | `primary` | | absent | `...fileNone` | `...fileWrite`, `fill="outline"`, disabled with nothing stored |
| `pass` | `success` | | there, approved | `...fileApproved` | none |
| `fail` | `error` | | there, not approved | `...filePending`, and its commands, setup first, one `<code>` for each line, in `itemText` | `...approve`, `color="primary"` |
| `timeout` | `warning` | | there, wrong | `...fileWrong`, `role="alert"` | none |
| `stopped` | `light` | | | | |

While the file is approved the first card draws its checks with the hint `...fromFile`. While it waits or is wrong, the first card draws the stored ones, which do not run: the button Run all and the item `run` are disabled.

**Windows**, all `ngx-decaf-harness-modal` with their content in `ngx-decaf-harness-modal-section`, and `<div dcfModalFooter>` with Cancel (`fill="outline" size="small"`, text `settings.cancel`) and the action last (`color="primary" size="small"`), as `projects.component.html:80` to its end:

| Window | Content |
| --- | --- |
| a check, `size="small"`, title `...editTitle`, `data-testid="checks-edit"` | three fields, each a `div` with the slot `field`: `ngx-decaf-label` with `[for]`, then `ngx-decaf-input` (`type="text"` for name and command, `type="number"` with `min` 1 and `max` 60 for the time), `[error]`, `[ariaDescribedBy]`, and under it the message with the slot `fieldError` and `role="alert"`, as `plugins/workspaces/src/ui/components/rename-dialog/rename-dialog.component.html`. Labels `...name`, `...command`, `...time`; `...nameHelp` under the name. The messages: name not `/^[a-z0-9-]{1,40}$/` → `...nameWrong`; the name of another check → `...nameTaken`; no command, or above 2,000 characters → `...commandWrong`; the time out of its limits, or not whole → `...timeWrong` with the limit. The action is `...save`; Enter does it. For the setup the same window without the name, title `...setup`, minutes 1 to 120, and an empty command allowed: it takes the setup away |
| the suggestion, `size="default"`, title `...suggestTitle`, `data-testid="checks-suggest"` | the setup and each check as `ngx-decaf-harness-settings-item` in a `ul` as above, with no control; `...suggestReplace` when there are checks now; nothing found: `ngx-decaf-harness-settings-empty` with `...suggestNone`, and only `settings.cancel` in the footer. Action `...suggestUse` |
| the log | `ngx-decaf-harness-settings-preview` with `[open]`, `[heading]` = `...logTitle`, `[path]` = the command, and `...logCut` after it when it was cut, `[content]` = the log or `...logEmpty`, `closeLabel="harness.workspaces.checks.close"`, `testId="checks-log"`, `(closed)`: as `plugins/commands/src/ui/components/list/list.component.html:136` |
| remove | `presentModalConfirm`, by a token, as `confirmBoardCancel` of `plugins/board/src/ui/helpers/confirm.ts`, with `role: "delete"`, title `...remove`, message `...removeQuestion` |

**States**: loading, failure with Retry and empty are above. No permission: a `403` or `409` of an order → `ngx-decaf-alert color="danger" [closable]="false" [animated]="false"` in the card, after the actions, with `...failed` and the reason of the server; it goes away at the next order. Plugin off: it cannot be: `workspaces` is in `LOCKED_PLUGINS` (`src/backend/core/config.ts`).

| Key (`plugins/workspaces/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `settings.menu.checks` | Checks | Verificações |
| `harness.workspaces.checks.suggest` | Suggest | Sugerir |
| `harness.workspaces.checks.add` | Add check | Adicionar verificação |
| `harness.workspaces.checks.refresh` | Refresh the checks | Atualizar as verificações |
| `harness.workspaces.checks.workspace` | Workspace | Workspace |
| `harness.workspaces.checks.about` | The commands that prove the work. They run before a review, in the folder of each task, and you can run them here. | Os comandos que provam o trabalho. Eles rodam antes de uma revisão, na pasta de cada tarefa, e você pode rodá-los aqui. |
| `harness.workspaces.checks.loadError` | The checks could not be loaded. | Não foi possível carregar as verificações. |
| `harness.workspaces.checks.empty` | No checks yet | Nenhuma verificação ainda |
| `harness.workspaces.checks.emptyHelp` | Use Suggest to start from the scripts of the project. | Use Sugerir para começar pelos scripts do projeto. |
| `harness.workspaces.checks.noWorkspace` | No workspace yet | Nenhum workspace ainda |
| `harness.workspaces.checks.fromFile` | From the file .harness/checks.json. Change them there. | Vêm do arquivo .harness/checks.json. Mude-as nele. |
| `harness.workspaces.checks.fromMain` | From the main copy of the repository: {name} | Vêm da cópia principal do repositório: {name} |
| `harness.workspaces.checks.setup` | Prepare the folder | Preparar a pasta |
| `harness.workspaces.checks.setupHelp` | It runs once in the folder of each task, before the agent. Empty: the install of the lock file. | Roda uma vez na pasta de cada tarefa, antes do agente. Vazio: a instalação do arquivo de lock. |
| `harness.workspaces.checks.minutes` | at most {n} min | no máximo {n} min |
| `harness.workspaces.checks.never` | Never ran here | Nunca rodou aqui |
| `harness.workspaces.checks.ran` | {date}, {n} s | {date}, {n} s |
| `harness.workspaces.checks.result.running` | Running | Rodando |
| `harness.workspaces.checks.result.pass` | Passed | Passou |
| `harness.workspaces.checks.result.fail` | Failed | Falhou |
| `harness.workspaces.checks.result.timeout` | Out of time | Passou do tempo |
| `harness.workspaces.checks.result.stopped` | Stopped | Parada |
| `harness.workspaces.checks.menu` | Actions of {name} | Ações de {name} |
| `harness.workspaces.checks.run` | Run | Rodar |
| `harness.workspaces.checks.runAll` | Run all | Rodar todas |
| `harness.workspaces.checks.stop` | Stop | Parar |
| `harness.workspaces.checks.log` | See the log | Ver o log |
| `harness.workspaces.checks.logTitle` | Log of {name} | Log de {name} |
| `harness.workspaces.checks.logCut` | The beginning was cut: only the last part is kept. | O início foi cortado: só a última parte fica guardada. |
| `harness.workspaces.checks.logEmpty` | It printed nothing. | Não imprimiu nada. |
| `harness.workspaces.checks.edit` | Edit | Editar |
| `harness.workspaces.checks.remove` | Remove | Remover |
| `harness.workspaces.checks.removeQuestion` | Remove the check {name}? | Remover a verificação {name}? |
| `harness.workspaces.checks.editTitle` | Check | Verificação |
| `harness.workspaces.checks.name` | Name | Nome |
| `harness.workspaces.checks.nameHelp` | Small letters, digits and hyphens. | Letras minúsculas, números e hífens. |
| `harness.workspaces.checks.command` | Command | Comando |
| `harness.workspaces.checks.time` | Minutes at most | Minutos no máximo |
| `harness.workspaces.checks.save` | Save | Salvar |
| `harness.workspaces.checks.nameWrong` | Use 1 to 40 small letters, digits or hyphens. | Use de 1 a 40 letras minúsculas, números ou hífens. |
| `harness.workspaces.checks.nameTaken` | There is already a check with this name. | Já existe uma verificação com esse nome. |
| `harness.workspaces.checks.commandWrong` | Write a command of up to 2,000 characters. | Escreva um comando de até 2.000 caracteres. |
| `harness.workspaces.checks.timeWrong` | From 1 to {n} minutes. | De 1 a {n} minutos. |
| `harness.workspaces.checks.full` | There are 10 checks, the most allowed. | Já são 10 verificações, o máximo permitido. |
| `harness.workspaces.checks.suggestTitle` | Use these checks? | Usar estas verificações? |
| `harness.workspaces.checks.suggestReplace` | They replace the ones you have now. | Elas substituem as que você tem agora. |
| `harness.workspaces.checks.suggestNone` | Nothing was found in the files of this project. | Nada foi encontrado nos arquivos deste projeto. |
| `harness.workspaces.checks.suggestUse` | Use them | Usar |
| `harness.workspaces.checks.file` | File of the repository | Arquivo do repositório |
| `harness.workspaces.checks.fileNone` | Write the checks in .harness/checks.json, to share them with who uses this repository. | Grave as verificações em .harness/checks.json para compartilhá-las com quem usa este repositório. |
| `harness.workspaces.checks.fileWrite` | Write the file | Gravar o arquivo |
| `harness.workspaces.checks.fileApproved` | Approved. A change in it asks for a new approval. | Aprovado. Uma mudança nele pede uma nova aprovação. |
| `harness.workspaces.checks.filePending` | It waits for your approval. Nothing of it runs before that. | Espera a sua aprovação. Nada dele roda antes disso. |
| `harness.workspaces.checks.fileWrong` | The file is wrong: {reason} | O arquivo está errado: {reason} |
| `harness.workspaces.checks.fileChanged` | The file changed. Look at it again and approve. | O arquivo mudou. Olhe de novo e aprove. |
| `harness.workspaces.checks.approve` | Approve | Aprovar |
| `harness.workspaces.checks.close` | Close | Fechar |
| `harness.workspaces.checks.changedMeanwhile` | The checks changed in another place. Look at them and save again. | As verificações mudaram em outro lugar. Olhe de novo e salve outra vez. |
| `harness.workspaces.checks.failed` | It was not done: {reason} | Não foi feito: {reason} |

**Behaviour**
- The workspace at start: the one of `?workspace=` in the address when it is in the list; else the active one of the baseline; else the first. A choice writes nothing.
- It reads `workspaceChecks` and `lastWorkspaceChecks` together, and again at each `changed` of `inject(HARNESS_UPDATES).observe(WORKSPACE_CHECKS_UPDATES, id, ...)`. Another workspace: observe the new one before leaving the old one; a late answer of the old one is dropped. A reading never closes a window nor changes what was typed in it.
- Each change saves the whole list with `saveWorkspaceChecks`: the present checks, setup and minutes, with the one change over what was read last, and the `updatedAt` that was read. A `409` reads again, keeps the window and what was typed, and shows `...changedMeanwhile` in it: a second Save puts the change over the new list. The window closes only when it was saved; a `400` is said beside the field that it names, by its name in the message (`name`, `run`, `minutes`), else under the fields.
- `approve` sends the `hash` that is on the screen; a `409` reads again and shows `...fileChanged` as the alert.
- Every order with a check of the person goes by the pattern of `requestWithApproval`; the question component of the core is drawn once in the template.
- The buttons of the title line are turned off by the handler, as `WorktreesSectionHandler` does with its own. With 10 checks a second line with the slot `hint` says `...full`.

## Tests first

`plugins/workspaces/src/ui/components/checks/checks.component.spec.ts` (false `HarnessUiApi` and false `HARNESS_UPDATES`): "the parts are in the order of the map"; "shows each check with its command, its time and its last result" (one row for each result and its colour); "no check leads to the suggestion, and no workspace says so"; "a failure is said, and Retry reads again"; "saves a new check, and says what is wrong beside its field and saves nothing" (one row for each rule); "ten checks turn Add off"; "removes only after the question"; "a suggestion is stored only when it is confirmed, and says that it replaces"; "with the file, the checks are only read"; "a file that waits shows its commands and is approved with its hash"; "a file that changed is shown again and not approved"; "writes the file"; "runs one, runs all, and shows Stop while they run"; "a check that ends is shown with no action of the person"; "the log is whole, says that it was cut, and says when it is empty"; "a window keeps what was typed when the checks change"; "a saving over a list that changed is refused, and saved again over the new one"; "another workspace drops the late answer"; "a 401 asks the credential and repeats the order"; "a refusal is said with its reason"; "opens the workspace of the address".
`plugins/workspaces/src/ui/layout/ChecksLayoutModel.spec.ts`, as `ProjectsLayoutModel.spec.ts`: "title, buttons, selector and count are of the layout, and no part is drawn twice"; "Suggest and Add are off while the file rules".

## Checks

```bash
npm --prefix plugins/core run build && npm --prefix plugins/workspaces run build && npm run plugin-list
npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts' 'src/app/pages/settings/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/settings-section-icons.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/tags-held.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/workspaces/src/ui/components/checks --include=*.html   # prints nothing
```

## Documentation in the same change

README of the component; `plugins/workspaces/README.md` and `AGENTS.md`; the menu list of `workdocs/ai/skills/harness-settings/SKILL.md` (AI and agents gains `checks`); `workdocs/5-HowToUse.md`, "Checks of a repository"; door 3 to `STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- `workdocs/ai/specs/features/teams/SCREENS.md` is the rule; read it whole before the first line of the screen.
- Kit only: the components of the map, with the props of the map. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a component, a part or a state that the map does not name. Never a class name of your own as a styling hook, never `[unstyled]` with a class string of your own, never a `className` of look on a select or an input.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), with the slots that the map names. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string. Text contrast of 4.5:1 or more in light and dark.
- Action buttons are aligned to the RIGHT, with the main action last. In a window they go in `<div dcfModalFooter>` with no class.
- Everything works by keyboard; at 390 px nothing is cut and no row scrolls sideways.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- A second new component: the list, the windows and the log are of the kit.
- A search, a page of its own, a tab inside the page.
- Saving by a button for the whole page: each change saves itself.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A connection or an event stream of your own, or a page that asks the server on a timer.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Code that may be taken

None: the screens of the other repository are of another library. Only their behaviour serves, and it is written here.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call the real `gh`.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-workspace-checks-screen-3.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, written in `workdocs/ai/specs/STATE.md` with the next free number; The map of the screen, one line for each part, with `same` or `differs - <why>`. anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
