# Implementer, slice 1: the board on a page of its own, with the real tasks

> Delivered. This page is the record of what was asked then, and it is not run again. What holds today about the screens, the code to take and the numbers of the slices is in `plan.md` and `SCREENS.md`. What it draws is corrected by slice 4C (bar, card, window) and by slice 11 (drawer).

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** None: start from the tip of the branch you were given.

**Goal.** A person opens "Orchestration" in the side menu and sees the tasks of the workspace on the board that already exists, updated by itself, and creates one with a small form.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first, in this order

1. Skills: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md` and `references/updates.md`; `workdocs/ai/skills/harness-ui-components/SKILL.md`; `workdocs/ai/skills/decaf-angular-pages/SKILL.md`; `workdocs/ai/skills/decaf-angular-testing/SKILL.md`.
2. `plugins/board/src/ui/components/harness-board-page/` (component, html, theme, README, spec): the board and its drawer are ready.
3. `src/frontend/src/app/pages/team-run/TeamRunPage.ts`, `src/frontend/src/app/AppRoutes.ts` (`home`, `workspaceEntry`, `workspace`, `teamRun`), `src/frontend/src/app/guards/usage.guard.ts`, `src/frontend/src/app/guards/workspace-entry.guard.ts`.
4. `src/backend/server/updates/RunSources.ts` and `src/backend/server/bootstrap.ts`, the block that starts with `const updateSources = Service.get<UpdateSourceService>("harness-update-sources")`.
5. `plugins/usage/src/ui/plugin.ts`: how a plugin with a page leaves it when it is turned off.

## Server

**`src/backend/core/task/models.ts`**, class `Task`: add after `projectId`

```ts
  /** Workspace the task belongs to, inside its project. */
  @prop()
  @column()
  workspaceId?: string;
```

**`src/backend/core/task/types.ts`**: `workspaceId?: string` in `CreateTaskRequest`, `UpdateTaskRequest` and `TaskView`; `openNeeds?: number` in `TaskView` ("Needs of the task that are not done").

**`src/backend/core/task/TaskService.ts`**
- `create`, `update`, `view`: carry `workspaceId` as `projectId` is carried (`optionalText(..., "workspaceId", 120)`).
- `create`: when `workspaceId` is given and `projectId` is not, take the project of the workspace: `Service.get<ProjectService>("harness-projects").listByWorkspace(workspaceId, ...args)`; exactly one project gives its id, none or more than one leaves it empty. When both are given and the project has another `workspaceId`, throw `new TaskRouteReferenceError("The workspace belongs to another project")` (it is `422`). `update` makes the same test on the pair that results from the change (the new value of each field, or the stored one), before it writes.
- `decompose`: the children take the `workspaceId` of the parent.
- `list`, `columns`, `graph`: accept `workspaceId` in the filter, as `projectId`.
- `list`: fill `openNeeds` with the number of needs whose status is not `done`, reading the dependencies once.
- Changes: `private readonly listeners = new Set<() => void>()`; `onChange(listener: () => void): () => void` returns how to stop; call every listener after each successful create, update, route, transition and dependency write. A listener that throws never breaks the write.

**`src/shared/updates.ts`**, after `AGENTIC_RUN_UPDATES`:

```ts
/** Update item of the board; the item is always `all`. A page reads its own filter again. */
export const BOARD_UPDATES = "Board";
```

**`src/backend/server/updates/BoardSource.ts`** (new), class `BoardSource`, the shape of `AgenticRunSource` in `RunSources.ts`: `name = BOARD_UPDATES`; `check(id)` resolves for `all` and rejects any other with `new HarnessError("Unknown board item", "UpdateSourceError", 404)`; `open(_id, changed)` returns `tasks.onChange(() => void changed())`. Its constructor takes `Pick<TaskService, "onChange">`. Many changes in one tick send one: keep a `setImmediate` pending flag.

**`src/backend/server/bootstrap.ts`**: register it beside `unregisterAgenticRunSource`, and undo it where that one is undone.

**`src/backend/server/controllers/board.controller.ts`** (`view`, `graph`) and **`tasks.controller.ts`** (`list`): add `@Query("workspaceId") workspaceId?: string` and pass it. `BoardService.view` takes it in its filter.

**`src/backend/core/config.ts`**, `DEFAULT_ENABLED_PLUGINS` (line 289): add `"@decaf-ts/harness-board"` at the end, and its name in the comment above. **Not** in `LOCKED_PLUGINS`. Update the tests that list the defaults: `grep -rln "harness-agents\"" tests` shows them; add the name to each list of defaults, nothing else.

## Screen

**`plugins/core/src/ui/api/types.ts`**: `workspaceId?: string` and `openNeeds?: number` in `TaskView`; `workspaceId?: string` in `CreateTaskRequest`.
**`plugins/core/src/ui/api/harness-api.service.ts`**: `board(projectId?: string | null, workspaceId?: string | null)`, with `withParam` twice.

**`plugins/board/src/ui/components/harness-board-page/`**
- New input `readonly workspaceId = input<string | null>(null);`. `load` sends both. The scope: `readonly scope = signal<"workspace" | "project">("workspace")`; with `workspace` send only `workspaceId`; with `project` send only the project of the tasks shown (`tasks()[0]?.projectId`, kept in a signal when found).
- The span `board-project-chip` becomes `ngx-decaf-select`, `data-testid="board-scope"`, with two options, `harness.board.scope.workspace` and `harness.board.scope.project`, drawn only when a project is known.
- Follow the changes: `inject(HARNESS_PAGE_UPDATES)` (`@decaf-ts/harness-core/ui/common`) and `observe(BOARD_UPDATES, "all", () => this.reload())` in the constructor, stopped in `destroyRef.onDestroy`. `BOARD_UPDATES` comes from `@decaf-ts/harness/shared`. `reload()` must not show the loading state when a board is already on screen: set `loading` only when `view()` is null.
- The card shows `openNeeds` when it is above 0: `ngx-decaf-badge`, `color="warning"`, `[content]` = the text of `harness.board.card.needs` with `{ n }`, `data-testid="board-card-needs"`.
- `chatAboutTask` and `openSession` navigate to `/chat/<id>`, which does not exist. Change both to `this.router.navigate(["/workspace", workspace], { queryParams: { sessionId } })`, where `workspace` is `task.workspaceId ?? this.workspaceId()`; with none, set `routeError` to the text of `harness.board.route.noWorkspace`.
- `newTask()` opens the form below instead of creating a task with a default title.

**New component** `plugins/board/src/ui/components/new-task/` (`new-task.component.ts|html|scss|spec.ts`, `theme.ts`, `README.md`): `DcfHarnessBoardNewTaskComponent`, selector `ngx-decaf-harness-board-new-task`. Copy the structure of `plugins/agents/src/ui/components/create/create.component.*`. It is made only of kit pieces:

| Part, in order | Component and selector | Inputs it receives |
| --- | --- | --- |
| window | `DcfHarnessModalComponent`, `ngx-decaf-harness-modal` (`@decaf-ts/harness-core/ui/common`) | `[(open)]`, `[title]`, `(closeEvent)` |
| title | `ngx-decaf-label` + `ngx-decaf-input` | `type="text"`, `[for]`, `[name]`, `[value]`, `(inputEvent)` |
| description | `ngx-decaf-label` + `ngx-decaf-text-area` | the same attributes and events as the text area in `plugins/agents/src/ui/components/run/run.component.html` |
| criteria, one in each line | the same as description | the same |
| agent | `ngx-decaf-label` + `ngx-decaf-select` | as `board-drawer-agent-select` in `harness-board-page.component.html` |
| footer, aligned to the right: Cancel, then Create task | `ngx-decaf-button` twice, inside `<div dcfModalFooter>` with `justify-end` | `fill="outline"` and `color="primary"`, `[disabled]`, `(clickEvent)`; copy the footer of `plugins/agents/src/ui/components/notes/notes.component.html` |

Inputs: `open = model(false)`, `workspaceId = input<string | null>(null)`, `agents = input<readonly AgentProfileView[]>([])`. Output: `createdEvent = output<TaskView>()`. It calls `HarnessUiApi.createTask`, then, when an agent was chosen, `updateTask` is **not** used: send `agentProfileId` in the create body (add it to `CreateTaskRequest` on both sides and store it in `TaskService.create` after `AgentProfileService.getStored(id)` answers; unknown is `422` with `TaskRouteReferenceError`). Criteria go in the description under a line `Acceptance criteria:` in this slice; slice 2 gives them a field. An empty title shows `harness.board.form.titleRequired` beside the field and sends nothing. A failure keeps what was typed and shows the reason in the window.

**New component** `plugins/board/src/ui/components/orchestration/`: `DcfHarnessBoardViewsComponent`, selector `ngx-decaf-harness-board-views`. It draws `ngx-decaf-tab` with the views and, in this slice, one view: Board, which is `ngx-decaf-harness-board-page [workspaceId]`. Copy how `plugins/core/src/ui/components/settings/tabs/tabs.component.html` uses `ngx-decaf-tab`. With one view the strip of tabs is not drawn. The workspace comes from the address: a signal filled from `Router` at start and at each `NavigationEnd`, by the exported function `orchestrationAddress(url: string): { workspaceId: string | null; sessionId: string | null; task: string | null; view: string | null }` in `plugins/board/src/ui/helpers/address.ts`. `task` opens the drawer of that card: new input `selectedTaskId` of the board page.

**`plugins/board/src/ui/plugin.ts`**: texts `{ en, pt }` from new files `plugins/board/src/ui/i18n/{en,pt}.json`; `start()` leaves the page when the plugin is turned off, copied from `plugins/usage/src/ui/plugin.ts` with the pattern `/^\/orchestration(?:[/?#]|$)/`. New keys go in these two files, under `harness.board`. The keys that exist stay where they are.

**`src/frontend/src/app/pages/orchestration/OrchestrationPage.ts`** (new): copy `UsagePage.ts`; `@uilayout("ngx-decaf-section", true, 1, { body: "blank" })`, no `top`, and `@uislot(DcfHarnessBoardViewsComponent) override main!: string;`, with the component in `ngxProviders`.

**`src/frontend/src/app/guards/orchestration.guard.ts`** (new), two functions copied from `usageGuard` and `workspaceEntryGuard`:
- `orchestrationGuard`: waits `DcfHarnessNoticesService.ready`; `isPluginActive("board")` or `/home`.
- `orchestrationEntryGuard`: the same wait and test, then the workspace: `HARNESS_WORKSPACE_PAGE.activeWorkspaceId()`, else the first of `firstValueFrom(inject(HarnessUiApi).workspaces())`, else `/home`. Returns the tree of `/orchestration/<id>`. Call every `inject()` before the first `await`.

**`src/frontend/src/app/AppRoutes.ts`**, after `workspace`:

```ts
  @uipage<DcfPageComponent>({
    path: "orchestration",
    pathMatch: "full",
    menu: { label: "menu.orchestration", icon: "ti-sitemap" },
  })
  @uicanactivate(orchestrationEntryGuard)
  orchestrationEntry!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "orchestration/:workspaceId",
    runGuardsAndResolvers: "paramsChange",
    model: () =>
      import("./pages/orchestration/OrchestrationPage").then((m) => m.OrchestrationPage),
    isCrud: false,
    title: "menu.orchestration",
    page: { fullscreen: true, card: "blank" },
  })
  @uicanactivate(orchestrationGuard)
  orchestration!: IDcfUiRouteConfig;
```

The item of the menu does not show while the plugin is off. The one place that makes the list is `menuConfig` in `src/frontend/src/app/app.config.ts` (line 59):
- a constant beside it, `const PLUGIN_PATHS: Record<string, string> = { orchestration: "board" };` (first path of the page → id of its plugin);
- `build: (routes) => menu.items() ?? builMenu(routes.filter((route) => isPluginActive(PLUGIN_PATHS[route.path ?? ""])))`; `isPluginActive(undefined)` is true;
- `refresh`: subscribe also to a change of the active plugins, with `toObservable(computed(() => Object.values(PLUGIN_PATHS).map((id) => isPluginActive(id)).join()))`, created in the body of `menuConfig` (it is in an injection context), and stop both.
If the list that `builMenu` takes has not the field `path`, filter by the field that holds the path in its type, in the same line.

### Texts

| Key | en | pt |
| --- | --- | --- |
| `menu.orchestration` (app catalogue, `src/frontend/src/assets/i18n`) | Orchestration | Orquestração |
| `harness.board.scope.label` | Tasks of | Tarefas de |
| `harness.board.scope.workspace` | This workspace | Este workspace |
| `harness.board.scope.project` | Whole project | Projeto inteiro |
| `harness.board.card.needs` | waits for {n} | espera por {n} |
| `harness.board.route.noWorkspace` | This task has no workspace, so its conversation cannot be opened. | Esta tarefa não tem workspace, por isso a conversa não pode ser aberta. |
| `harness.board.form.title` | New task | Nova tarefa |
| `harness.board.form.name` | Title | Título |
| `harness.board.form.description` | What has to be done | O que tem de ser feito |
| `harness.board.form.acceptance` | How to know that it is done, one in each line | Como saber que está feito, um por linha |
| `harness.board.form.agent` | Agent | Agente |
| `harness.board.form.create` | Create task | Criar tarefa |
| `harness.board.form.titleRequired` | Write a title. | Escreva um título. |
| `harness.board.form.failed` | The task was not created: {reason} | A tarefa não foi criada: {reason} |
| `harness.board.view.board` | Board | Quadro |

A key that begins with `menu` goes in the application catalogue because the menu reads it before the plugin loads.

## Decisions already taken

- The page has no split and no conversation in this slice.
- The board keeps its own title and toolbar.
- Moving a card still only changes its status here; slice 3 makes it start an agent.
- The keyboard of the board is the one of the library (Space picks, arrows move, Enter drops). Do not write another.

## Tests first

`tests/integration/core/task/task-service.test.ts` (exists; add): "a task of a workspace takes its only project"; "a workspace of another project is refused with 422"; "the filter of the workspace leaves the others out"; "a change tells the listeners once, and a listener that throws breaks nothing"; "needs that are not done are counted".
`tests/integration/server/orchestration-board.test.ts` (new; boot as `tests/integration/server/updates.test.ts` does): "a page that follows Board is told when a task is created by the route"; "`GET /board?workspaceId=` answers only its tasks"; "the board plugin is on by default and can be turned off".
`plugins/board/src/ui/components/harness-board-page/harness-board-page.component.spec.ts` (add): "reads again when the board changes and keeps the columns on screen"; "offers the scope only with a project"; "shows the needs of a card"; "opens the conversation in the workspace".
`plugins/board/src/ui/components/new-task/new-task.component.spec.ts`: "refuses an empty title beside the field"; "creates with the agent and the workspace"; "keeps the text when the server refuses".
`plugins/board/src/ui/components/orchestration/views.component.spec.ts`: "gives the workspace of the address to the board"; "opens the card named by the address".
`src/frontend/src/app/guards/orchestration.guard.spec.ts`: "leads to Home while the plugin is off"; "opens the last workspace, else the first, else Home".

## Checks

```bash
npx vitest run tests/integration/core/task tests/integration/core/board tests/integration/server/orchestration-board.test.ts tests/unit/server/boot-config.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts' 'src/app/guards/orchestration.guard.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/tags-held.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components/new-task plugins/board/src/ui/components/orchestration   # prints nothing
grep -rn '"/chat"' plugins/board/src/ui   # prints nothing
```

Build the plugin before the server test: `npm --prefix plugins/board run build`.

## Documentation in the same change

`README.md` of the three components; `plugins/board/README.md` and `plugins/board/AGENTS.md` (the page, on by default); root `AGENTS.md`: the line of `board/` in the module map and the list of default plugins; `PARITY.md`: one line for the page.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- Changing the Workspace page, its side menu or its services.
- A second board, a second drawer, a panel in the right region of the Workspace.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-1.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
