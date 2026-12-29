# Implementer, slice 5: the views and one project

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 4 is approved and in your base (`workdocs/ai/reports/REPORT-projects-page-4.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The page lists the open tasks and what needs attention of all projects, and shows one project at an address of its own.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/projects-page/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

**Load these skills before the first line of code. This is a step, not advice.** They are in `workdocs/ai/skills/<name>/SKILL.md`: `harness-ui-components`; `harness-plugin` with `references/decorators.md` and `references/updates.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`; `decaf-angular-pages`; and, before the commit, `decaf-code-smells` over your own difference. Name them in the report.

## Read first

1. **The base, before the first line of code, in this order**: `workdocs/ui-ux-proposal/images/projects.png`, then `workdocs/ui-ux-proposal/mockups/projects.html`. Regions, their order and what each part shows come from there; colour, font, size, radius and spacing never do.
2. `workdocs/ai/specs/features/teams/SCREENS.md` whole, and `workdocs/ai/reports/settings-standard/MOULD.md`, the tables of the card, the row, the button and the window.
3. `plugins/projects/src/ui/components/harness-projects-page/` as slice 4 left it, and `plugins/projects/src/ui/helpers/address.ts`.
4. `src/shared/projects.ts`: `ProjectDetail`, `ProjectTaskRow`. `HarnessUiApi.projectTasks` and `projectDetail`.
5. `plugins/core/src/ui/plugin/plugin-activity.ts`, `isPluginActive`. `plugins/usage/src/ui/components/summary/summary.component.html`, lines 88 to 105: "Show more" and its failure.
6. `plugins/core/src/ui/undrawn/`: nothing there lists tasks of many projects; the table of the page does.

The page of one project and the lists of tasks are in no image. They take the arrangement of `projects`: the list at the left and the inspector at the right stay; only the centre changes.

## The addresses

`/projects?view=tasks` and `/projects?view=attention`: the centre is the list of tasks of all projects. `/projects/:projectId` with `view=overview` (absent is the same) or `view=tasks`: the centre is of that project. Route `path: "projects/:projectId"` in `AppRoutes.ts`, the same model, guard and page options as `projects`, no `menu`, member `project`. The component reads `projectsAddress(router.url)` at the start and at each `NavigationEnd`, as `views.component.ts` of the board plugin. An unknown `view` is the default one.
Choosing a project in the list of the left: on `/projects` it fills the inspector, as today; on `/projects/:projectId` it goes to that project with the same `view`. With `view=tasks` or `view=attention` on `/projects`, choosing filters the list by that project, and choosing it again takes the filter away.

## The map of the screen

| Region, in order | Part | Component of the kit and its props | Theme slot | Text key | Drawn already at |
| --- | --- | --- | --- | --- | --- |
| left, after the projects | "Views" | heading | `navSection` | `harness.projects.sidebar.views` | slice 4, the headings of the list |
| left | "All projects" view, which goes back | `ngx-decaf-button` as the rows of the list | `navItem*` | `harness.projects.sidebar.portfolio` | the rows of the list |
| left | "Portfolio spend" | the same, with `ngx-decaf-icon name="chart-bar" size="small"`; goes to `/usage`; drawn only while `isPluginActive("usage")` | `navItem` | `harness.projects.sidebar.spend` | the same |
| left | "All open tasks" | the same, `name="list-check"` | `navItem*` | `harness.projects.sidebar.openTasks` | the same |
| left | "Needs attention" and its number | the same, `name="flag"`, the number `totals.attention` at the end | `navItem*`, `navTrail` | `harness.projects.sidebar.attention` | the same |
| title line, for one project | field with the projects | `ngx-decaf-select` `[disableClear]="true"`, no `className`, options of the overview | `header` | `harness.projects.field.project` | `plugins/agents/src/ui/components/run/run.component.html:24` |
| title line, for one project, last | "Overview", "Tasks", and "Settings" from slice 6 | `ngx-decaf-button` `size="small"`, `fill="solid"` for the present one and `fill="outline"` for the others, `[ariaPressed]`, in a `role="group"` | new slot `group` ← `group` of `harnessUsageAttributionTheme` | `harness.projects.view.overview`, `harness.projects.view.tasks` | `plugins/usage/src/ui/components/attribution/attribution.component.html:145` |
| centre, list of tasks | heading and total | `ngx-decaf-harness-settings-card` with `title`; `ngx-decaf-badge` `color="light" size="small"` with the total | `activityHead` | `harness.projects.sidebar.openTasks`, `harness.projects.sidebar.attention` | `plugins/usage/src/ui/components/summary/summary.component.html:29` |
| centre, list of tasks | table: task, project, agent, state, waits for, changed | the native table of the page; the title is `ngx-decaf-button` `fill="clear" size="small"`; the state is `ngx-decaf-badge` `size="small" shape="rounded" fill="light"`, `color="primary"` running, `"warning"` in review, `"error"` blocked, `"light"` others | `tableWrap`, `table`, `tableHead`, `tableCell` | `harness.projects.tasks.*` | `plugins/usage/src/ui/components/attribution/attribution.component.html:281` |
| centre, list of tasks, last | "Show more" and its failure | `ngx-decaf-button` `fill="outline" size="small"`; the text of the failure under the rows | `inspectorSub` | `harness.projects.more`, `harness.projects.moreFailed` | `plugins/usage/src/ui/components/summary/summary.component.html:88` |
| centre, overview of one project | four tiles: open tasks, waits for you, spend this month, budget left | the tiles of the page | `summary`, `metric*` | keys of slice 4 and `harness.projects.tile.waiting` | slice 4 |
| centre, overview | "Folders" | settings card with `title`; one line each: title, path, "main", and for one that is gone the warning; a link to `/workspace/<id>` with `ngx-decaf-button` `fill="clear" size="small"` | `rowline*` | `harness.projects.detail.folders`, `.main`, `.gone` | the lines of the inspector |
| centre, overview | "Last tasks" | the table above with 8 rows and no project column; the button "See all" goes to `view=tasks` | the same | `harness.projects.detail.tasks`, `harness.projects.detail.all` | above |
| centre, overview | "Last conversations" | settings card with `title`; one line each: title, folder, when; opens `/workspace/<folder>?sessionId=<id>` | `rowline*` | `harness.projects.detail.conversations` | the lines of the inspector |
| centre, overview | "Integrations" | settings card with `title`; one `ngx-decaf-badge` `color="light"` each; none → "No integration" | `chipRow` | `harness.projects.detail.integrations`, `harness.projects.detail.noIntegration` | the chips of the inspector |
| right, last | "Open project overview" | `ngx-decaf-button` `type="button" fill="outline" size="small"`, on `/projects` only | - | `harness.projects.inspector.open` | `plugins/projects/src/ui/components/harness-projects-page/README.md` |

A task opens `/orchestration/<folder>?task=<id>` when it has a folder and the board plugin is on; else the row has no button, and its title has the `title` of `harness.projects.tasks.noFolder` as text beside it.
The lists read 50 rows for a page and add the next one by "Show more"; a row already on screen, by its id, is not repeated. When `Board` changes, what is on screen is read again in one request, with `limit` = the rows on screen, at most 100, and the rest is dropped.

## States

List of tasks: loading and failure with Retry of the card; none → `ngx-decaf-harness-settings-empty` with `harness.projects.tasks.none` or `harness.projects.attention.none`. An unknown project (`404`): the settings card with that component, `harness.projects.detail.unknown`, and the button "See all projects". A project with no task, conversation or folder: each card has its own empty text.

| Key (`plugins/projects/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.projects.sidebar.portfolio` | Portfolio | Portfólio |
| `harness.projects.view.overview` | Overview | Visão geral |
| `harness.projects.view.tasks` | Tasks | Tarefas |
| `harness.projects.more` | Show more | Mostrar mais |
| `harness.projects.moreFailed` | Could not read more: {reason} | Não foi possível ler mais: {reason} |
| `harness.projects.tasks.task` | Task | Tarefa |
| `harness.projects.tasks.agent` | Agent | Agente |
| `harness.projects.tasks.state` | State | Estado |
| `harness.projects.tasks.waits` | Waits for | Espera por |
| `harness.projects.tasks.changed` | Changed | Alterada |
| `harness.projects.tasks.none` | No open task. | Nenhuma tarefa aberta. |
| `harness.projects.tasks.noFolder` | This task has no folder, so it has no page to open. | Esta tarefa não tem pasta, por isso não há página para abrir. |
| `harness.projects.tasks.status.backlog` | Backlog | Backlog |
| `harness.projects.tasks.status.todo` | To do | A fazer |
| `harness.projects.tasks.status.in_progress` | In progress | Em andamento |
| `harness.projects.tasks.status.in_review` | In review | Em revisão |
| `harness.projects.tasks.status.blocked` | Blocked | Bloqueada |
| `harness.projects.tasks.status.done` | Done | Concluída |
| `harness.projects.tasks.status.cancelled` | Cancelled | Cancelada |
| `harness.projects.attention.none` | Nothing needs you now. | Nada precisa de você agora. |
| `harness.projects.tile.waiting` | Waits for you | Espera por você |
| `harness.projects.detail.folders` | Folders | Pastas |
| `harness.projects.detail.main` | main | principal |
| `harness.projects.detail.gone` | This folder is not registered any more. | Esta pasta não está mais registrada. |
| `harness.projects.detail.noFolders` | This project has no folder. | Este projeto não tem pasta. |
| `harness.projects.detail.tasks` | Last tasks | Últimas tarefas |
| `harness.projects.detail.all` | See all | Ver todas |
| `harness.projects.detail.conversations` | Last conversations | Últimas conversas |
| `harness.projects.detail.noConversations` | No conversation in its folders yet. | Ainda não há conversas nas pastas dele. |
| `harness.projects.detail.integrations` | Integrations | Integrações |
| `harness.projects.detail.noIntegration` | No integration | Nenhuma integração |
| `harness.projects.detail.unknown` | This project does not exist. | Este projeto não existe. |
| `harness.projects.detail.back` | See all projects | Ver todos os projetos |

## Tests first

`plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.spec.ts` (add): "the views lead to their address and the present one is marked"; "without the usage plugin its row is not there"; "lists 50, then 50 more, none repeated, and keeps the rows when the next page fails"; "a task opens its card in the page of orchestration, and one with no folder says why not"; "one project shows tiles, folders, tasks and conversations in order"; "a folder that is gone says so"; "changing the project keeps the view"; "an unknown project says so and leads back"; "a change of the board reads again what is on screen in one request"; "no accessibility violation in each view".
`plugins/projects/src/ui/helpers/address.spec.ts` (add): the two forms of address and an unknown view.

## Checks

```bash
npm run test:frontend -- '../../../plugins/projects/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/projects/src/ui/components/harness-projects-page   # prints nothing
```

## Documentation in the same change

README of the page (addresses, views); `plugins/projects/README.md`; `PARITY.md`.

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

- A second page component, a second table.
- A board drawn here: the task opens the one that exists.
- A link to another plugin in the code: addresses only (`tests/unit/structure/plugin-links.test.ts`).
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
2. Write `workdocs/ai/reports/REPORT-projects-page-5.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`. Then the map of the screen again, each row with `same` or `differs - why`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
