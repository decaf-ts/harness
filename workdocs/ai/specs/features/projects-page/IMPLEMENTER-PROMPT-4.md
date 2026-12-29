# Implementer, slice 4: the page Projects

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 3 is approved and in your base (`workdocs/ai/reports/REPORT-projects-page-3.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person opens Projects in the side menu and sees the regions of the base with the numbers of the server, creates a project with its folders, and pauses one with a switch.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/projects-page/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

**Load these skills before the first line of code. This is a step, not advice.** They are in `workdocs/ai/skills/<name>/SKILL.md`: `harness-ui-components`; `harness-plugin` with `references/decorators.md` and `references/updates.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`; `decaf-angular-pages`; and, before the commit, `decaf-code-smells` over your own difference. Name them in the report.

## Read first

1. **The base, before the first line of code, in this order**: `workdocs/ui-ux-proposal/images/projects.png`, then `workdocs/ui-ux-proposal/mockups/projects.html`. Regions, their order and what each part shows come from there; colour, font, size, radius and spacing never do.
2. `workdocs/ai/specs/features/teams/SCREENS.md` whole, and `workdocs/ai/reports/settings-standard/MOULD.md`, the tables of the card, the row, the button and the window.
3. `plugins/projects/src/ui/components/harness-projects-page/` whole: component, template, theme, README, spec. It is the page, and it is changed, not made again.
4. `plugins/usage/src/ui/components/attribution/` (template and `theme.ts`): tiles, bars and table as they are delivered.
5. `src/shared/projects.ts`; `plugins/core/src/ui/api/page-updates.ts`; `plugins/core/src/ui/components/harness-modal/README.md`; `plugins/core/src/ui/components/folder-field/README.md`; `plugins/projects/src/ui/components/harness-workspace-picker/README.md`; `plugins/core/src/ui/components/approval-question/README.md`.
6. `src/frontend/src/app/AppRoutes.ts` (`usage`, `orchestrationEntry`), `src/frontend/src/app/guards/usage.guard.ts`, `src/frontend/src/app/pages/usage/UsagePage.ts`, `src/frontend/src/app/app.config.ts` (`PLUGIN_PATHS`), `plugins/board/src/ui/plugin.ts` and `plugins/board/src/ui/helpers/address.ts`.

## The page in the application

- `src/frontend/src/app/pages/projects/ProjectsPage.ts` (new): copy `UsagePage.ts`, class `ProjectsPage`, no `top`, `@uilayout("ngx-decaf-section", true, 1, { body: "blank" })`, `@uislot(HarnessProjectsPage) override main!: string;`, the component in `ngxProviders`.
- `src/frontend/src/app/guards/projects.guard.ts` (new), `projectsGuard`: copy `usageGuard` with the id `projects`.
- `AppRoutes.ts`, after `orchestration`: `path: "projects"`, `title: "menu.projects"`, `menu: { label: "menu.projects", icon: "ti-folders" }`, `page: { fullscreen: true, card: "blank" }`, `isCrud: false`, `@uicanactivate(projectsGuard)`, member `projects`.
- `PLUGIN_PATHS` gains `projects: "projects"`.
- `plugins/projects/src/ui/plugin.ts`: `start()` leaves the page when the plugin is turned off, copied from `plugins/board/src/ui/plugin.ts` with the pattern `/^\/projects(?:[/?#]|$)/`.
- `plugins/projects/src/ui/helpers/address.ts` (new): `projectsAddress(url: string): { projectId: string | null; view: string | null; project: string | null }`; `projectId` from `/projects/<id>`, `view` and `project` from the query; the shape of `orchestrationAddress`.
- `plugins/projects/src/index.ts`: the contribution `page` stays; the `settingsSection` contribution is removed (the settings of a project are in its page, slice 6), and the line of `plugins/projects/README.md` about it. The tests that list what the plugin contributes lose that row and nothing else: `tests/unit/plugins/board-bundles.test.ts` (line 110) and `tests/integration/server/fixtures/p9v-plug-rows.ts` (`PLUG-projects-85`); where a test counts the rows, the count goes down by one.

## The data

Two signals. **`overview`** is `HarnessUiApi.projectsOverview()` with no filter: it feeds the tiles, the list, the cards and the inspector, always of the month. **`activity`** feeds only the table: the same object while no period or agent is chosen, else a second reading, `projectsOverview({ days, agentId })`. Each has its own counter against late answers. Both are read at the start, and again when the item `Project` or `Board` changes (`inject(HARNESS_PAGE_UPDATES).observe(...)`, stopped on destroy) and after an action of its own. An older answer never replaces a newer one, as `load` of `harness-board-page.component.ts`. `workspaces()` is read when the window opens. Remove `tasks`, `costRows`, `loadTasks`, `loadCosts`, `loadWorkspaces` in the constructor, and every `computed` and method that added tasks or calls (`summary`, `totalSpend`, `runningByProject`, `blockedByProject`, `openByProject`, `spendFor`, `agentsFor`, `topAgent`, `healthTone`, `healthLabel`, `workspaceLabel`). While a reading after the first runs, what is on screen stays.
The chosen project is `?project=<id>`, else the first line; choosing writes the address with `replaceUrl: true`.
Money: `formatMoney` of a new `plugins/projects/src/ui/helpers/format.ts`, with `Intl.NumberFormat` in the current language; more than one currency are written one after the other with ` + `; with `priceUnknown` the text of `harness.projects.priceUnknown` follows. In the same file `ago(at: number, now: number, language: string): string` with `Intl.RelativeTimeFormat`.

## The map of the screen

`root` keeps the grid of three regions (`theme.layout`). In `theme.ts`, these slots take the class strings of `harnessUsageAttributionTheme`, copied: `summary` ← `tiles`, `metricLabel` ← `tileLabel`, `metricValue` ← `tileValue`, `statSub` ← `tileNote`, `tableWrap`, `table`, `tableHead` ← `headCell`, `tableCell` ← `cell`, new `numeric` ← `numeric`. The slots `metric`, `button`, `buttonGhost`, `link`, `inspectorAction`, `search`, `overlay`, `dialog`, `form*`, `confirm*`, `field*`, `seg*`, `pill*`, `cardFacts`, `fact*`, `state*` leave with the parts that used them. In the slots that stay, `text-[length:calc(...*N/14)]` becomes `text-xs` when N is under 13 and `text-sm` from 13 on, `rounded-[0.875rem]` and `rounded-[0.625rem]` become `rounded-md`, `text-gray-500 dark:text-gray-400` becomes `text-[var(--dcf-harness-fg-muted)]`, and `border-gray-200 dark:border-gray-700` becomes `border-[var(--dcf-harness-color-border)]`.

| Region, in order | Part of the base | Component of the kit and its props | Theme slot | Text key | Drawn already at |
| --- | --- | --- | --- | --- | --- |
| title line | "Projects" | `h1` | `title` | `harness.projects.title` | `plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html:3` |
| title line | "All projects" | not drawn: the list at the left chooses, and slice 5 puts the field here for one project | - | - | - |
| title line | "This month" | text: the spend is always of the month; the period of the table has its own field | `inspectorSub` | `harness.projects.month` | - |
| title line | spend of budget chip | not drawn: the third and fourth tiles say it | - | - | - |
| title line | "Export" | slice 7 | - | - | - |
| title line, last | "New project" | `ngx-decaf-button` `type="button" color="primary" size="small"`, `data-testid="projects-new"` | - | `harness.projects.new` | `plugins/providers/src/ui/layout/ProvidersLayoutModel.ts` (the primary button of the title) |
| left | search | `ngx-decaf-label` `className="sr-only"` + `ngx-decaf-input` `type="search"`, no `className` | - | `harness.projects.search` | `plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html:60` |
| left | "Pinned", then its rows | `ngx-decaf-button` `[unstyled]="true"` with the slots `navItem`, `navItemActive` that the list has; it is a row of navigation, not a button of action | `navSection`, `nav`, `navItem*` | `harness.projects.sidebar.pinned` | `plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html:76` |
| left | "All projects", then its rows | the same | the same | `harness.projects.sidebar.all` | the same |
| left | archived projects | `ngx-decaf-checkbox` "Show archived" under the rows; on, the section with their rows | `navSection` | `harness.projects.sidebar.showArchived`, `harness.projects.sidebar.archived` | - |
| left | "Views" and its three rows | slice 5; the dead rows and the slot `navItemStatic` leave now | - | - | - |
| left, foot | "5 projects · 1 paused" | text | `sidebarFoot` | `harness.projects.sidebar.foot` | `plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html:118` |
| left, foot | "New" | not drawn: the same action is in the title line | - | - | - |
| centre 1 | four tiles | `ngx-decaf-harness-settings-card` with no title, and the tiles in it | `summary`, `metric*`, `statSub` | below | `plugins/usage/src/ui/components/attribution/attribution.component.html:25` |
| centre 2 | project card: mark, name, folder, "current" or "paused" | `li` with `harnessSettingsCardSurfaceClass`; `ngx-decaf-badge` `size="small" shape="rounded" fill="light"`, `color="primary"` for current, `color="warning"` for paused, `color="light"` for archived | `card`, `cardActive`, `cardHit`, `projHead`, `mark`, `projIdentity`, `itemName`, `projRepo` | `harness.projects.card.current`, `harness.projects.card.paused`, `harness.projects.card.archived` | `plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html:172` |
| centre 2 | three small numbers: folders, open tasks, spend | text | `kpis`, `mini*` | `harness.projects.card.folders`, `harness.projects.card.openTasks`, `harness.projects.card.spend` | `plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html:223` |
| centre 2 | budget: text and bar | `ngx-decaf-progress` `size="small" [value] [max]="100" [ariaLabel]`; drawn only with a budget | `rowline` | `harness.projects.card.budget` | `plugins/workspaces/src/ui/components/conversation/conversation.component.html:77` |
| centre 2 | health: dot and text | text | `health`, `healthDot` | `harness.projects.health.*`, `harness.projects.card.running` | `plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html:243` |
| centre 2, last | dashed card "New project" | `li` with the slot `cardNew`, and in it `ngx-decaf-button` `type="button" fill="outline" size="small"` | `cardNew` (new): the string of `card` with `border-dashed items-center justify-center` | `harness.projects.new`, `harness.projects.card.newHint` | - |
| centre 3 | "Cross-project activity" and two fields | `ngx-decaf-harness-settings-card` with `title`; two `ngx-decaf-select` `[disableClear]="true"`, no `className` | `activityHead` | `harness.projects.activity.title`, `harness.projects.activity.period`, `harness.projects.activity.agent` | `plugins/agents/src/ui/components/run/run.component.html:24` |
| centre 3 | table: project, running, blocked, spend / budget, top agent, last run, health | native `table` in the scrolling region, as the usage draws it (reason in `plugins/usage/src/ui/components/attribution/README.md`); bar and badge as above | `tableWrap`, `table`, `tableHead`, `tableCell`, `numeric`, `dot` | `harness.projects.table.*` | `plugins/usage/src/ui/components/attribution/attribution.component.html:281` |
| right | name and subtitle | `h2` | `inspectorHead`, `cardTitle`, `inspectorSub` | `harness.projects.inspector.subtitle` | `plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html:332` |
| right | chips: folders, tasks, agents | `ngx-decaf-badge` `size="small" shape="rounded" fill="light" color="light"` | `chipRow` | `harness.projects.inspector.folders`, `.tasks`, `.agentsCount` | - |
| right | "Members": people | not drawn: the program has one person and no accounts | - | - | - |
| right | "Members": agents | the avatar and name that are drawn, with the number of open tasks | `fieldBlock`, `member*`, `avatar` | `harness.projects.inspector.members`, `harness.projects.inspector.unassigned` | `plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html:353` |
| right | "Credentials scope" | not drawn as a switch: the scope is always the project, then the folder, then the general one; slice 6 gives the line that leads to the keys | - | - | - |
| right | "Defaults" | slice 6 | - | - | - |
| right | "Monthly budget" | label, "alert at 80%" and amount; "No budget" when absent | `rowline*` | `harness.projects.inspector.budget`, `harness.projects.inspector.noBudget` | `plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html:411` |
| right | "Paused" and the switch | `ngx-decaf-checkbox` `[switcher]="true" [checked]`; for an archived project the button "Restore", `fill="outline" size="small"`, in its place | `rowline*` | `harness.projects.inspector.paused`, `harness.projects.inspector.pausedHint`, `harness.projects.restore` | `plugins/commands/src/ui/components/list/list.component.html:60` |
| right | pin | a line as the one above, with a switch | `rowline*` | `harness.projects.inspector.pinned` | the same |
| right, last | "Open project overview" | slice 5 | - | - | - |
| right | blue note about the address | not drawn: it explains the drawing | - | - | - |

Tiles, in order: active of total, with "{paused} paused · {archived} archived"; open tasks, with "{running} running · {blocked} blocked"; spend this month, with the text of the unknown price when it holds; budget left, with "across {count} projects with a budget". "12% under projection" of the base is not drawn here: the projection is of the usage page.

**Under 1280 px** the inspector goes below, and under 1024 px the list goes on top, as `theme.layout` and `theme.sidebar` do today.

## The windows

**New project**: the hand-made overlay (`theme.overlay`, `onOverlayClick`, `onDialogKey`, `rememberTrigger`, `restoreTrigger`) leaves; `ngx-decaf-harness-modal` `[(open)]`, `size="default"`, draws it and owns focus and Escape. The mode `edit` of the present form leaves too: editing is in slice 6, and the "Edit" button of the card with it.

| Part, in order | Component | Notes |
| --- | --- | --- |
| failure | `ngx-decaf-alert` `color="danger" [closable]="false" [animated]="false"` | what the server said; what was typed stays |
| Name, Key | `ngx-decaf-label` + `ngx-decaf-input` | the key is filled from the name while the person has not typed in it: letters and digits, capital, at most 12. A `409` of the key shows beside the field |
| Description | `ngx-decaf-label` + `ngx-decaf-text-area` | - |
| Folders | the chosen ones, one line each with an icon button to take it out; `ngx-decaf-harness-workspace-picker` to choose a registered one; `ngx-decaf-harness-folder-field` for one that is not registered, with a button "Add folder" | a folder from the disk is registered with `createWorkspace({ path })` when the button is pressed; its failure shows under the field (`errorText`) |
| Branch | `ngx-decaf-label` + `ngx-decaf-input` | - |
| footer | `<div dcfModalFooter>`: Cancel `fill="outline" size="small"`; Create project `color="primary" size="small"`, disabled while saving or with no name or key | one request for one press |

It sends `createProject({ name, key, description, defaultBranch, workspaceIds })`. A folder of another project is the `409` of the server, in the alert.

**Pause**: turning the switch on opens `ngx-decaf-harness-modal` `size="small"` with the text and three buttons in the footer: Cancel (`fill="outline"`), "Pause and stop what runs" (`color="danger"`, only with something running), Pause (`color="primary"`). Turning it off calls `resumeProject`; a `401` goes to `DcfHarnessApprovalService` and `ngx-decaf-harness-approval-question`, as `harness-board-page.component.ts` does; tasks in `failed` show in an alert with their reasons. Under the text of the window, always, the line `harness.projects.pause.workflow`. While the answer is awaited the switch is disabled and shows the stored state.

## States

Loading and failure: `ngx-decaf-harness-settings-card` of the tiles, `[loading]`, `[error]`, `(retryEvent)`; the other regions are not drawn. No project: `ngx-decaf-harness-settings-empty` in that card, `icon="folders"`, title, subtitle, and the button New project under it. No result of the search: the same component in the place of the cards. A limited remote device: the readings work, and a refused action shows its reason in the alert. Plugin off: Home.

| Key (`plugins/projects/src/ui/i18n; `menu.projects` in src/frontend/src/assets/i18n`) | en | pt |
| --- | --- | --- |
| `menu.projects` | Projects | Projetos |
| `harness.projects.month` | Spend of this month | Gasto deste mês |
| `harness.projects.priceUnknown` | price not known for some calls | preço desconhecido em algumas chamadas |
| `harness.projects.restore` | Restore | Restaurar |
| `harness.projects.sidebar.pinned` | Pinned | Fixados |
| `harness.projects.sidebar.archived` | Archived | Arquivados |
| `harness.projects.sidebar.showArchived` | Show archived | Mostrar arquivados |
| `harness.projects.sidebar.foot` | {total} projects · {paused} paused | {total} projetos · {paused} pausados |
| `harness.projects.tile.active` | Active projects | Projetos ativos |
| `harness.projects.tile.activeNote` | {paused} paused · {archived} archived | {paused} pausados · {archived} arquivados |
| `harness.projects.tile.open` | Open tasks | Tarefas abertas |
| `harness.projects.tile.openNote` | {running} running · {blocked} blocked | {running} em execução · {blocked} bloqueadas |
| `harness.projects.tile.spend` | Spend this month | Gasto no mês |
| `harness.projects.tile.left` | Budget left | Orçamento restante |
| `harness.projects.tile.leftNote` | across {count} projects with a budget | em {count} projetos com orçamento |
| `harness.projects.card.paused` | paused | pausado |
| `harness.projects.card.archived` | archived | arquivado |
| `harness.projects.card.folders` | folders | pastas |
| `harness.projects.card.budget` | Budget | Orçamento |
| `harness.projects.card.newHint` | Folders, budget and keys | Pastas, orçamento e chaves |
| `harness.projects.health.paused` | Paused, starts nothing | Pausado, não inicia nada |
| `harness.projects.health.archived` | Archived | Arquivado |
| `harness.projects.reason.blocked` | blocked tasks | tarefas bloqueadas |
| `harness.projects.reason.waiting` | waits for you | espera por você |
| `harness.projects.reason.checks` | checks failed | verificações falharam |
| `harness.projects.reason.budget` | budget near or over the limit | orçamento perto ou acima do limite |
| `harness.projects.reason.no-folder` | no folder | sem pasta |
| `harness.projects.activity.period` | Period | Período |
| `harness.projects.activity.month` | This month | Este mês |
| `harness.projects.activity.days7` | 7 days | 7 dias |
| `harness.projects.activity.days30` | 30 days | 30 dias |
| `harness.projects.activity.agent` | Agent | Agente |
| `harness.projects.activity.allAgents` | All agents | Todos os agentes |
| `harness.projects.table.spendBudget` | Spend / budget | Gasto / orçamento |
| `harness.projects.table.lastRun` | Last run | Última execução |
| `harness.projects.inspector.folders` | {count} folders | {count} pastas |
| `harness.projects.inspector.tasks` | {count} tasks | {count} tarefas |
| `harness.projects.inspector.agentsCount` | {count} agents | {count} agentes |
| `harness.projects.inspector.budget` | Monthly budget | Orçamento mensal |
| `harness.projects.inspector.budgetAlert` | {limit} · alert at {percent}% | {limit} · alerta em {percent}% |
| `harness.projects.inspector.noBudget` | No budget | Sem orçamento |
| `harness.projects.inspector.paused` | Paused | Pausado |
| `harness.projects.inspector.pausedHint` | Starts no new work | Não inicia trabalho novo |
| `harness.projects.inspector.pinned` | Pinned | Fixado |
| `harness.projects.folder.add` | Add folder | Adicionar pasta |
| `harness.projects.folder.disk` | Folder on this computer | Pasta neste computador |
| `harness.projects.folder.remove` | Take out {name} | Retirar {name} |
| `harness.projects.pause.title` | Pause {name} | Pausar {name} |
| `harness.projects.pause.text` | Nothing new starts until you resume. {count} tasks are at work and go on to their review. | Nada novo começa até você retomar. {count} tarefas estão em andamento e seguem até a revisão. |
| `harness.projects.pause.workflow` | A card whose workflow is stopped here starts again from the first block. A workflow started by hand does not start again. | Um cartão cujo fluxo é parado aqui volta a começar do primeiro bloco. Um fluxo iniciado à mão não volta a começar. |
| `harness.projects.pause.confirm` | Pause | Pausar |
| `harness.projects.pause.stop` | Pause and stop what runs | Pausar e parar o que está em execução |
| `harness.projects.resume.failed` | These tasks did not start again: {names} | Estas tarefas não voltaram a iniciar: {names} |

The percentage of the alert comes from `warningThreshold`: add `alertAt: number` (0.8 is `80`) to `budget` of `ProjectLine` in `src/shared/projects.ts` and fill it in `ProjectOverviewService`. The keys that exist under `harness.projects` in the application catalogue and are used go on being used; the ones that nothing uses any more are removed from it in both languages, in the same commit (`tests/unit/structure/own-texts.test.ts` tells).

## Tests first

`plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.spec.ts`: rewrite the tests of what left and add: "draws the regions of the base in order" (left, tiles, cards, table, inspector, by `data-testid`, each with its component); "the tiles show the numbers of the server"; "two currencies and an unknown price are written"; "pinned come first and archived only when asked"; "the search filters list, cards and table"; "choosing keeps the project in the address and fills the inspector"; "creates with a registered folder and one from the disk, once"; "a key in use shows beside the field and keeps what was typed"; "the switch asks, and pauses with or without stopping"; "a resume that needs the PIN asks it"; "the period and the agent read the table again"; "the card and the inspector keep the spend of the month while the table is filtered"; "an older answer does not replace a newer one"; "loading, failure with Retry, no project and no result"; "no accessibility violation, light and dark".
`plugins/projects/src/ui/helpers/address.spec.ts` and `format.spec.ts`: tables of cases.
`src/frontend/src/app/guards/projects.guard.spec.ts`: "leads to Home while the plugin is off".

## Checks

```bash
npm --prefix plugins/projects run build && npm run build
npm run test:frontend -- '../../../plugins/projects/src/ui/**/*.spec.ts' 'src/app/guards/projects.guard.spec.ts'   # all pass
npx vitest run tests/unit/structure tests/unit/plugins/board-bundles.test.ts tests/unit/server/plugin-detail-catalogue.test.ts tests/unit/server/boot-config.test.ts tests/integration/server/p9v-plugin-contributions-live.test.ts tests/integration/server/p9m-catalogue-live.test.ts tests/integration/server/projects-overview.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/projects/src/ui/components/harness-projects-page   # prints nothing
grep -n "unstyled" plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.html   # only the rows of the list and the hit area of the card
```

## Documentation in the same change

README of the page (what it is now, the map, the test ids); `plugins/projects/README.md` and `AGENTS.md`; root `AGENTS.md`, the line of `projects/`; `workdocs/ai/skills/harness-ui/api.json` by the script that writes it (`node workdocs/ai/skills/harness-ui/scripts/check.mjs` tells when it is old); `PARITY.md`.

### Rules of a screen (all of them, always)

- `workdocs/ai/specs/features/teams/SCREENS.md` holds whole. The map above is the screen: nothing outside it is drawn.
- No new component. Only the components named in the map, from the library, the core plugin and this plugin.
- Style only in the `theme.ts` of the component, as Tailwind utilities and `var(--dcf-harness-*)` tokens of `plugins/core/src/ui/styles/TOKENS.md`, with the `dark:` pair in the same string. No literal colour, no size by hand, no `style`, no BEM or semantic class, no `[unstyled]` button of action, no `className` of look on a select or an input. A slot that nothing uses any more is removed from the interface and the map.
- Action buttons at the right, the main one last. In a window they go in `<div dcfModalFooter>`, with no class.
- Every text is a key, in `en` and in `pt`, written here. No raw text in a template.
- Contrast of 4.5:1 or more in light and dark; every action by keyboard; it holds at 390 px.
- No browser, development server, Storybook or Playwright. In the report write "not seen in a browser".
- Specs render the real component with `TestBed`, select by role, `data-testid` or data attribute, and never replace a component of the kit by a mock.

## Refused

- Another component for the page, a card, a tile or a window.
- A number added up in the browser.
- A section "Projects" in the settings: that name is taken by the list of folders of the workspaces plugin.
- A second model, service, route or setting for something that exists. The owner of each decision is in `plan.md`.
- A connection, an event stream or a timer that asks the server for a state.
- A looser rule or a longer list in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>`, then `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product. The texts in Portuguese are only in the `pt` catalogues.
- One test run at a time. Run only the files named here, not the whole suite.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes; `npx tsc -p tsconfig.json --noEmit` and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` print nothing; `npx eslint <the files you changed>` prints no error.
2. Write `workdocs/ai/reports/REPORT-projects-page-4.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`. Then the map of the screen again, each row with `same` or `differs - why`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
