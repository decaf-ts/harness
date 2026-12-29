# Implementer, slice 15: the graph of the work

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 14 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The page has a view "Graph": the tasks and what each waits for, the longest path, what each branch costs; the person starts a ready one, and plans again seeing the difference before it is applied.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 91 to 95 and 163, and the table "New components".
2. `plugins/projects/src/ui/components/graph-canvas/`: component, html, theme, README, spec. `plugins/core/src/ui/undrawn/graph-layout.ts`: `subtreeOf`, `computeLayers`, `layoutGraph`.
3. `src/backend/core/task/TaskService.ts`, `graph` and `plan`; `types.ts`, `TaskGraphNode` and `TaskGraphView`; `graph.ts`, `findCycle`; `cost.ts` of slice 14.
4. Slots: `plugins/board/src/ui/slots.ts` (slice 11 made it), `plugins/providers/src/ui/components/tabs/` (component, html, registry), `plugins/usage/src/ui/panels.ts`.
5. `src/backend/core/task/TaskFlowService.ts`, `plan` and its checks; `src/backend/core/tools/builtin/task.tools.ts`.

## Server

- `TaskGraphNode` gains `agentProfileId?`, `sessionId?`, `waiting?`, `cost?: CostLine` (its own rows) and `treeCost?: CostLine` (with everything below), `ready: boolean`, `openNeeds: string[]`, `estimate?: number` (minutes). `ready`: status `todo`, with an agent, no holder and no open need. `openNeeds`: the titles of the needs that are not `done`, read over **all** the tasks, also the ones the filter leaves out.
- `TaskGraphView` gains `critical: string[]`: the longest chain of needs among the tasks that are not ended, counted in tasks, from the first to be done to the last; empty when the longest has one task. Of two equal, the one whose last task was created first, and then the lower id. A function `criticalPath(nodes: { id: string; status: TaskStatus; createdAt: number }[], edges: TaskGraphEdge[]): string[]` in `graph.ts`, which looks only at the `depends` edges. Such an edge goes **from the task to its need**: do not read `order` as an order of work.
- `TaskService.graph` and `GET /graph` take `workspaceId`, `sessionId` (as `list` since slice 6) and `rootId` (that task and all below; it wins over the others). The costs are filled in `board.controller.ts`, with `CostService.all()`, `rowsOfTree` and `sumCost` of slice 14: `TaskService` does not know the cost. A task with no call has neither field.
- `estimate`: `Task` gains `@prop() estimateMinutes?: number`, which each item of `task_plan` takes as `estimateMinutes?` (a whole number from 1 to 10,080, else refused). Shown as the agent gave it.

**Plan again.** `src/backend/core/task/replan.ts` (new), pure:

```ts
export interface PlanTask {
  /** Task it speaks of. Absent: the present one with the same title, else a new one. */
  id?: string;
  title: string;
  /** Id of an agent profile. */
  agentProfileId?: string;
  description?: string; acceptance?: string[]; kind?: "code" | "work"; writes?: string[];
  priority?: TaskPriority; estimateMinutes?: number;
  /** Titles of other tasks of the list, or of a task that is kept. */
  needs?: string[];
}
export interface PlanDiff {
  add: PlanTask[];
  /** Only the fields that differ. */
  change: { id: string; title: string; before: Partial<PlanTask>; after: Partial<PlanTask> }[];
  cancel: { id: string; title: string }[];
  /** Ids that stay as they are. */
  keep: string[];
  token: string;
}
export function diffPlan(current: (TaskView & { needs: string[] })[], proposed: PlanTask[]): PlanDiff
```
- `current` are the direct subtasks of the task, without the cancelled ones; `needs` are titles.
- A subtask is **kept**, whatever the proposal says of it, when it ended, has a `runId` or a `holder`, has subtasks of its own, or is `in_progress` or `in_review`. A proposal that leaves it out keeps it.
- Any other: in the proposal and different → `change`, where an absent field keeps what it was; in the proposal and equal → `keep`; left out → `cancel`.
- A new one needs a title, a description and an agent.
- `token`: the SHA-1 of the ids, the revisions **and the needs** of `current`, sorted by id: a change of the needs does not raise a revision.

**`TaskFlowService.previewPlan(taskId, tasks)` and `applyPlan(taskId, { tasks, token }, order)`**. Both make the checks of `plan` of slice 5 with one shared function: 1 to `maxChildren` open tasks, unique titles, an agent under the one of the task when it has a team (else any that exists), needs that exist, no circle. A refusal is `422` with its reason; no list, an empty one, or a field of the wrong type is `400`; a task that ended is `409`.
`applyPlan` calls the new `TaskService.replan(taskId, token, tasks, owner, ...args)`, **one change inside `enqueue`**: it reads the subtasks again, makes the difference again there, refuses with `409` when the token is not the present one, and then writes: the new ones as `TaskService.plan` writes them (the needs first, with the requester, the team and the folders of the main task), then the changed ones, then the cancelled ones, which get `notice: "due"` when they have a requester. A changed one that was `blocked` by a cancelled need goes to `todo` when its new needs have none. When a write fails, it puts back what this call wrote, in the inverse order, and throws. After it: a row `status` in the thread of the task, `facts: { step: "plan" }`; the `waiting` of an open proposal (below) leaves; a main task that was `in_review` or `blocked` goes back to `in_progress` when something was added; `next()`; `wake` of the requester; then, for the main task of a lead that rests with no subtask open, item 9 of slice 5W again.

Routes, in `tasks.controller.ts`: `POST /tasks/:id/plan/preview` `{ tasks }` → the difference, nothing stored: `201`, `400`, `401`, `404`, `409`, `422`. `POST /tasks/:id/plan/apply` `{ tasks, token }` → the subtasks: the same, and `409` for an old token. Both `403` to a limited device. Neither asks for the PIN: a subtask is never wider than the conversation that asked, and the program does not start a wide agent of a card with no requester (slice 3).

**The lead may propose.** `task_plan` gains `replace?: true`: the list is the whole new plan. The tool turns call names into ids and keys into titles, makes the checks and the difference, changes nothing, and answers `{ "proposed": "<id of the row>", "note": "The person decides. End your turn." }`. The proposal is a row `status` of the task, author the agent, `text` = one line for each task (title, agent, needs), `facts: { plan: <the list as JSON text> }`. Never a row `message`: those are told to the agent at its next end. The task keeps its status and gets `waiting: { on: "person", who: "person", why: "A new plan waits for you: open the view Graph and use Plan again" }`, with no `messageId`: that field is the sign of a question (slices 12 and 13), and this is none. A proposal is **open** while no row with `step: "plan"` came after its row. A task with an open proposal is not finished: item 9 of "The notice and the wake" of slice 5W, and `finished` for an agent on a task, leave it `in_progress` with this waiting, or the end of the same turn would send it to review. The description of the tool gains: "With replace, the list is the whole new plan of the tasks that did not start; the person sees the difference and decides."

`HarnessUiApi`: `graph(projectId?, workspaceId?, sessionId?, rootId?)`, the same order as `board`, so its callers of today do not change; `previewTaskPlan(id, tasks)`; `applyTaskPlan(id, tasks, token)`. The new types go in `plugins/core/src/ui/api/types.ts`, there with every new field of the graph **optional**: `subtreeOf` and the fixtures make such objects. `subtreeOf` passes `critical` on, with only the ids it keeps.

## Screen

The view is the canvas that exists, `ngx-decaf-harness-graph-canvas`, with new inputs. One new component, the window "Plan again": it is in the table "New components" of `plan.md`.

**`graph-canvas`** (projects plugin), new inputs and outputs, all optional, so that who uses it today sees no change:

```ts
/** Given by the slot `orchestration.view`. With one that is not `undefined` the canvas is the view: it reads that graph and draws its two lines. */
readonly workspaceId = input<string | null | undefined>(undefined);
readonly sessionId = input<string | null | undefined>(undefined);
readonly filter = input<"all" | "blocked" | "ready" | "done">("all");
readonly actions = input(false);
/** Name of each agent by its id. */
readonly agentNames = input<Readonly<Record<string, string>>>({});
readonly runNow = output<string>();
readonly openTask = output<string>();
```
- `filter` leaves in the drawing only its nodes and the edges between them. `blocked`: status `blocked`, or not ended with an open need. `ready`: `ready`. `done`: status `done`.
- `critical`: the canvas has no mark for it. New slots in its `theme.ts`: `edgeCritical: 'fill-none stroke-[2.5] stroke-primary-500 dark:stroke-primary-400'`, for an edge `depends` between two neighbours of the path, with `data-critical="true"`; `nodeCritical: 'fill-white stroke-[2.5] stroke-primary-500 dark:fill-white/[0.03] dark:stroke-primary-400'`, for its nodes that are neither picked nor focused; and `legendLineCritical: 'inline-block h-0 w-7 border-t-2 border-solid border-primary-500 dark:border-primary-400'`. The legend shows it, with `harness.projects.graph.critical`, only when the path is not empty.
- The panel of the chosen node (`graph-canvas-inspector`) also shows agent, cost, cost of the branch and estimate, as the `dt` and `dd` it already draws, each only when it is there. They come from the node of `effectiveView()`: the laid-out node does not have them.
- With `actions`, at the end of that panel, a row **aligned to the right**: `ngx-decaf-button` "Open the task" (`data-testid="graph-canvas-open"`), then "Run now" (`color="primary"`, `data-testid="graph-canvas-run"`), `[disabled]` when `ready` is false; above them the reason, in the slot `inspectorState`: `waits` when there are open needs, `noAgent` when it has no agent, else nothing. To choose a node only opens the panel: it never leaves the view, or nobody could reach "Run now".

**The view.** `readonly asView = computed(() => this.workspaceId() !== undefined);`. As a view, the canvas keeps the filter in a signal of its own that begins with `filter()`, `actions` counts as `true`, `agentNames` comes from the profiles, and `height` is 520. Its data and actions are in `plugins/projects/src/ui/services/orchestration-graph.service.ts` (new, `DcfHarnessProjectsOrchestrationGraphService`, in `providers` of the canvas, and idle when it is no view).

## Map of the screen

Base: no image has the graph. The text is 5.5 of `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`; the closest arrangement is `images/workflow.png` and `mockups/workflow.html`: a line over the canvas, the canvas, the legend, and the chosen thing at the right.

| Part of the base, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| line over the canvas, left: what to show | `ngx-decaf-label` + `ngx-decaf-select`, four options | `[disableClear]="true"`, `data-testid="graph-filter"` | new slot `viewBar: 'flex flex-wrap items-center gap-2'` | `show`, `all`, `blocked`, `ready`, `done` | `plugins/agents/src/ui/components/teams/pane.component.html`, `hierarchy-delivery` |
| right: "Export" and its menu | `ngx-decaf-button` + `ngx-decaf-harness-menu` (`@decaf-ts/harness-core/ui/menu`), "Mermaid" and "JSON" | `type="button" fill="outline" size="small"`, `data-testid="graph-export"` | `viewActions: 'ms-auto flex flex-wrap justify-end gap-2'` | `export` | `plugins/files/src/ui/components/tab/tab.component.html:29` |
| right, last: "Plan again" | `ngx-decaf-button` | `type="button" color="primary" size="small"`, `data-testid="graph-replan"`, off when there is no task to plan | the same | `replan` | the same |
| failure of the reading (with Retry) or of an action | `ngx-decaf-alert` | `color="danger" [closable]="false" [animated]="false"`, the text of `harnessErrorMessage`; `ngx-decaf-button fill="outline" size="small"` `settings.retry` | - | - | `MOULD.md`, "failure" |
| question of a wide agent | `ngx-decaf-harness-approval-question` (`@decaf-ts/harness-core/ui`) | `testId="graph-approval"`: "Run now" answers `401` for a wide agent | - | of the core | `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html` |
| zoom, fit, legend | what the canvas has, with the line of the critical path | - | as today, and `legendLineCritical` | `critical` | the canvas |
| nodes and edges | what the canvas has | - | as today, `edgeCritical`, `nodeCritical` | - | the canvas |
| chosen node, at the right: agent, state, cost, cost of the branch, estimate, what it waits for | the panel of the canvas | `data-testid="graph-canvas-inspector"` | as today | below | the canvas |
| its actions, last, at the right: "Open the task", "Run now" | `ngx-decaf-button`, twice | written above | `viewActions` | `open`, `run` | the canvas |
| in the text, made by slice 15B: sort by priority, cost projection, the change of the task above | - | - | - | - | - |
| in the text, not drawn: collapse of a branch, the hand-made order of the nodes | the filter and `rootId` show a part of the graph; the drawing orders the nodes by itself | - | - | - | - |

| State | What is drawn |
| --- | --- |
| reading | `ngx-decaf-spinner name="crescent" color="primary"` |
| no task | the empty state that the canvas has, with the text `empty` |
| no result in the filter | the same, with `noResult`, and the line over the canvas stays |
| no orchestration open | the graph of the workspace; "Plan again" is off |
| limited device | `403` in the alert, for "Run now" and "Apply" |

"Run now" calls `HarnessUiApi.startTask`; `runNow` and `openTask` are also emitted, for who draws the canvas by itself.

- It reads `HarnessUiApi.graph(null, workspaceId, sessionId)` at the start, when an input changes, and again at each `BOARD_UPDATES`; an old answer never replaces a newer one, as in `load` of the board page. With no `sessionId` it is the graph of the workspace.
- "Open the task" goes to `?task=<id>&view=` with no view (`queryParams: { task: id, view: null }`, `queryParamsHandling: "merge"`): the drawer is drawn only by the view Board.
- **The task to plan**: the main task of the orchestration that is not ended (the node with no `parentId`, with this `sessionId`); with none, there is nothing to plan.
- **The window**, new component `plugins/projects/src/ui/components/replan/`, `DcfHarnessProjectsReplanComponent`, `ngx-decaf-harness-projects-replan`: a `ngx-decaf-harness-modal` (`size="large"`), inputs `open`, `task`, `agents`, `current`, `kept`; outputs `closeEvent`, `appliedEvent`. First page: one block for each present subtask that may change, with title (`ngx-decaf-input`), agent (`ngx-decaf-select`; the agents of the team, `HarnessUiApi.hierarchy(teamId)` without its root, with the `teamId` of the `orchestration` of that conversation in `HARNESS_WORKSPACE_PAGE.sessions()`), what has to be done (`ngx-decaf-text-area`), needs (`ngx-decaf-multi-select`, `[options]` = the other titles, `[(selected)]`) and "Remove"; then the titles of the kept ones, as text, under "Not changed"; "Add task"; footer (`dcfModalFooter`, no class): Cancel, "See the difference" (`color="primary"`). Each block is a `ngx-decaf-harness-settings-card` with the title of the task; "Remove" is a `ngx-decaf-button fill="clear" size="small"` at its right; "Add task" is `fill="outline" size="small"`. Order of the parts, for the spec: `replan-task-<n>`, `replan-kept`, `replan-add`, `replan-cancel`, `replan-difference`. It opens filled with the present subtasks, or with the last row of the thread that has `facts.plan` when no row with `step: "plan"` came after it.
- **Second page**: three lists (added, changed, cancelled), each only when it has something, with title, agent and needs, and for a change the value before and after; with the three empty, `nothing`, and "Apply" only when a proposal of the lead is open (it closes it); footer the same way: Back, "Apply" (`color="primary"`), as `plugins/board/src/ui/components/new-task/new-task.component.html` closes its window. Order: `replan-added`, `replan-changed`, `replan-cancelled`, `replan-back`, `replan-apply`. A `409` at "Apply" goes back to the first page with `stale` and keeps what was written. Another refusal shows its reason in the window.

Export: Mermaid by a function `graphToMermaid(view: TaskGraphView): string` in `plugins/projects/src/ui/helpers/export.ts`: `flowchart TD`; one line for each node, `t<index>["<title>"]`, with the index in `nodes` and never the id; `t<a> --> t<b>` for a task and its subtask, `t<need> -.-> t<task>` for a need. In a title: `#` → `#35;`, `"` → `#quot;`, `<` → `#lt;`, `>` → `#gt;`, a backtick → `#96;`, a line break → a space, in this order. The file is given as `downloadUsage` of `plugins/usage/src/ui/helpers/export.ts` does: read it and write ours, `harness-graph-<date>.mmd` or `.json`.

**The slot.** Board plugin: `orchestration.view` in `plugins/board/src/ui/slots.ts`, with a registry `components/orchestration/views.registry.ts` like `tabs.registry.ts`; `DcfHarnessBoardViewsComponent` shows one tab for each view (Board first, id `board`, then by `order`) and draws the chosen one as `plugins/providers/src/ui/components/tabs/tabs.component.html` does, with the states of loading and of failure, and with `[ngComponentOutletInputs]="{ workspaceId, sessionId }"`: every view of this slot declares these two inputs, or it throws; say it in the README. They are the values the board gets. The chosen view goes in the address, `?view=<id of the panel>`, with the other parameters kept; none, or one that is not there, is Board. Projects plugin: `plugins/projects/src/ui/panels.ts` with `@panel({ id: "projects.orchestration-graph", pluginId: "projects", slot: "orchestration.view", title: "harness.projects.graph.view", order: 20, component: "GraphCanvas" })` (the class that exists, in `graph-canvas.component.ts`); the class in `plugin.ts` gets `texts` and `panels`.
`DEFAULT_ENABLED_PLUGINS` gains `@decaf-ts/harness-projects`, with the tests that list the defaults (`grep -rln 'harness-board"' tests` shows them), as slice 1 did for the board. Turned off, the tab is not there.

| Key (`plugins/projects/src/ui/i18n`, new) | en | pt |
| --- | --- | --- |
| `harness.projects.graph.view` | Graph | Grafo |
| `harness.projects.graph.show` | Show | Mostrar |
| `harness.projects.graph.empty` | No task here yet. | Ainda não há tarefas aqui. |
| `harness.projects.graph.noResult` | No task with this filter. | Nenhuma tarefa com este filtro. |
| `harness.projects.graph.all` | All | Todas |
| `harness.projects.graph.blocked` | Blocked | Bloqueadas |
| `harness.projects.graph.ready` | Ready | Prontas |
| `harness.projects.graph.done` | Done | Concluídas |
| `harness.projects.graph.critical` | Critical path | Caminho crítico |
| `harness.projects.graph.open` | Open the task | Abrir a tarefa |
| `harness.projects.graph.run` | Run now | Executar agora |
| `harness.projects.graph.waits` | Waits for {names} | Espera por {names} |
| `harness.projects.graph.noAgent` | Choose an agent first. | Escolha um agente primeiro. |
| `harness.projects.graph.agent` | Agent | Agente |
| `harness.projects.graph.cost` | Cost | Custo |
| `harness.projects.graph.treeCost` | Cost of this branch | Custo deste ramo |
| `harness.projects.graph.priceUnknown` | price not known | preço desconhecido |
| `harness.projects.graph.estimate` | Estimate | Estimativa |
| `harness.projects.graph.minutes` | {n} min | {n} min |
| `harness.projects.graph.export` | Export | Exportar |
| `harness.projects.graph.replan` | Plan again | Replanejar |
| `harness.projects.graph.name` | Title | Título |
| `harness.projects.graph.description` | What has to be done | O que tem de ser feito |
| `harness.projects.graph.needs` | Starts after | Começa depois de |
| `harness.projects.graph.add` | Add task | Adicionar tarefa |
| `harness.projects.graph.remove` | Remove | Remover |
| `harness.projects.graph.kept` | Not changed: they already started | Não mudam: já começaram |
| `harness.projects.graph.cancel` | Cancel | Cancelar |
| `harness.projects.graph.back` | Back | Voltar |
| `harness.projects.graph.difference` | See the difference | Ver a diferença |
| `harness.projects.graph.apply` | Apply | Aplicar |
| `harness.projects.graph.added` | Added | Adicionadas |
| `harness.projects.graph.changed` | Changed | Alteradas |
| `harness.projects.graph.cancelled` | Cancelled | Canceladas |
| `harness.projects.graph.nothing` | Nothing changes. | Nada muda. |
| `harness.projects.graph.stale` | The tasks changed meanwhile. Look at the difference again. | As tarefas mudaram entretanto. Veja a diferença de novo. |

"Mermaid" and "JSON" are names, given to the menu with `literal: true`. A cost whose `priceKnown` is false is not shown as if it were whole: the amount only when it is above 0, followed by `harness.projects.graph.priceUnknown`.

## Tests first

`tests/unit/core/task/graph.test.ts` (add): "the critical path": a chain, a diamond, two equal, with ended tasks left out, one task alone.
`tests/unit/core/task/replan.test.ts`: "adds, changes and cancels"; "never touches one that ran", with a table of what keeps a task; "a new title is a new task"; "an absent field keeps what it was"; "the token changes with any revision and with any need".
`tests/integration/core/task/task-plan.test.ts` (add): "the preview stores nothing"; "an old token gets 409 and stores nothing"; "two applies of one token at the same time: one is stored, the other gets 409"; "a write that fails leaves everything as it was"; "the cost of a branch is the sum below"; "a proposal of the lead changes nothing, waits for the person and is not told back to the agent"; "a main task with an open proposal is not finished, and goes on after it is applied"; "a need outside the filter is still named".
`graph-canvas.component.spec.ts` (add): "run now only on a ready node, else it says what it waits for"; "filters"; "marks the critical path"; "with no new input nothing changed".
The same spec, for the view: "the view has the parts of its map in order", with and without a chosen node; "starts a node"; "a wide agent asks for the PIN";  "reads nothing but its own graph"; "exports a title with quotes".
`plugins/projects/src/ui/components/replan/replan.component.spec.ts` (new): "shows the difference before applying"; "a conflict asks to look again and keeps what was written"; "opens with the plan of the lead"; "the two pages have their parts in order".
`plugins/board/src/ui/components/orchestration/views.component.spec.ts` (add): "shows a tab for a view of another plugin and keeps it in the address"; "a view that is not there shows the board"; "with only the board there is no strip of tabs".

The new routes also get their rows in the table "every route of the orchestration asks who calls" of `tests/integration/server/orchestration-lead.test.ts`, and "`GET /graph` gives the cost of a task and of its branch" goes there too.

## Checks

```bash
npm --prefix plugins/projects run build && npm --prefix plugins/board run build && npm run build
npx vitest run tests/unit/core/task tests/integration/core/task tests/integration/server/orchestration-lead.test.ts tests/integration/server/orchestration-board.test.ts tests/unit/server/boot-config.test.ts   # all pass
npm run test:frontend -- '../../../plugins/projects/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/undrawn/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/projects/src/ui/components/graph-canvas plugins/projects/src/ui/components/replan plugins/board/src/ui/components/orchestration --include=*.html   # prints nothing
```
Run also each other test file that you changed for the list of the default plugins.

## Documentation in the same change

README of the canvas (also as a view), of `replan` and of `orchestration` (the slot and its two inputs); `plugins/projects/README.md` and `plugins/projects/AGENTS.md`; `workdocs/ai/skills/harness-plugin/SKILL.md` where the slots are listed (`orchestration.view`); root `AGENTS.md`, the default plugins; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `harness-ui` (the menu); `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- Another library of graphs, or a second canvas.
- Applying a plan that the person did not see.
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
3. Write `workdocs/ai/reports/REPORT-teams-15.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
