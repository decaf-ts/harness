# Implementer, slice 15: the graph of the work

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 14 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The page has a view "Graph": the tasks and what each waits for, the longest path, what each branch costs; the person starts a ready one, and plans again seeing the difference before it is applied.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. Skills: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular-component`, `decaf-angular-testing`.
2. `plugins/projects/src/ui/components/graph-canvas/`: component, html, theme, README, spec. `plugins/core/src/ui/undrawn/graph-layout.ts`: `subtreeOf`, `computeLayers`, `layoutGraph`.
3. `src/backend/core/task/TaskService.ts`, `graph` (546); `types.ts`, `TaskGraphNode` (294); `graph.ts`, `findCycle`, `topologicalOrder`.
4. Slots: `plugins/providers/src/ui/slots.ts`, `plugins/providers/src/ui/components/tabs/`, `plugins/usage/src/ui/panels.ts`.
5. `src/backend/core/task/TaskFlowService.ts`, `plan` and its checks.

## Server

- `TaskGraphNode` gains `agentProfileId?`, `waiting?`, `cost?: { totalCost: number; currency?: string }` (its own), `treeCost?` (with everything below), `ready: boolean` (`todo` or `blocked` by nothing open, with an agent), `openNeeds: string[]` (titles), `estimate?`.
- `TaskGraphView` gains `critical: string[]`: the longest chain of needs among the tasks that are not ended, counted in tasks; the first by `createdAt` when two are equal. A function `criticalPath(nodes, edges)` in `graph.ts`. A `depends` edge goes **from the task to its need**: do not read `order` as an order of work.
- `GET /graph` takes `workspaceId`, `sessionId` and `rootId` (that task and all below), as `list`.
- `estimate`: `Task` gains `@prop() estimateMinutes?: number`, which `task_plan` takes as `estimateMinutes?` (1 to 10,080). Shown as the agent gave it.
- **Plan again.** `src/backend/core/task/replan.ts` (new), a pure function `diffPlan(current: TaskView[], proposed: PlanTask[]): PlanDiff`, with `PlanDiff = { add: PlanTask[]; change: { id; before; after }[]; cancel: { id; title }[]; keep: string[]; token: string }`. The match is by `id` when given, else by the exact title. A task that ran (`runId` present) or ended is never changed nor cancelled: a proposal that leaves it out keeps it. `token` is the SHA-1 of the ids and revisions of the present subtasks.
  `POST /tasks/:id/plan/preview` `{ tasks }` → the diff, nothing stored: `201`, `400`, `404`, `422` for a circle or an unknown agent. `POST /tasks/:id/plan/apply` `{ tasks, token }` → applies it in one go: `409` when the token is not the present one. Both `personCheck(headers)` and `403` to a limited device.
  Who proposes: `POST /tasks/:id/plan/preview` with no `tasks` → `400`. The proposal comes from the person, who edits it in the window below, or from the lead: the tool `task_plan` gains `replace?: true`, which stores the proposal as a `message` row with `facts: { plan: true }` and waits for the person instead of applying it.

## Screen

**`graph-canvas`** (projects plugin), new inputs and outputs, all optional, so that who uses it today sees no change:

```ts
readonly filter = input<"all" | "blocked" | "ready" | "done">("all");
readonly actions = input(false);
readonly runNow = output<string>();
readonly picked = output<string | null>();
```
- `critical`: the edges and the nodes of the path take the mark that the canvas uses for the selected relation, plus the text "critical path" in the legend.
- With `actions`, in the panel of the chosen node (`graph-canvas-inspector`), in a row **aligned to the right**: `ngx-decaf-button` "Run now", `data-testid="graph-canvas-run"`, `[disabled]` when `ready` is false, and beside it the text of what it waits for.
- The panel also shows agent, cost, cost of the branch and estimate, as the facts it already draws.

**The view**, new component in the projects plugin, `plugins/projects/src/ui/components/orchestration-graph/`, `DcfHarnessProjectsOrchestrationGraphComponent`, `ngx-decaf-harness-projects-orchestration-graph`, inputs `workspaceId`, `sessionId`:

| Part, in order | Component that exists | Inputs |
| --- | --- | --- |
| filter | `ngx-decaf-label` + `ngx-decaf-select` | four options |
| "Export", "Plan again", at the right | `ngx-decaf-harness-menu` (`@decaf-ts/harness-core/ui/menu`) for Export with "Mermaid" and "JSON"; `ngx-decaf-button` | - |
| graph | `ngx-decaf-harness-graph-canvas` | `[graph]`, `[filter]`, `[actions]="true"`, `[height]="520"`, `(runNow)` → `HarnessUiApi.startTask` |
| window "Plan again" | `DcfHarnessModalComponent`, `size="large"` | one row for each subtask: title and agent with `ngx-decaf-input` and `ngx-decaf-select`, needs as a text of titles; "Add task"; footer at the right: Cancel, "See the difference"; then the difference in three lists (added, changed, cancelled) and the footer Back, "Apply" |

It reads with `HarnessUiApi.graph({ workspaceId, sessionId })` and again when `BOARD_UPDATES` changes. A click on a node changes the address to `?task=<id>`, which opens the drawer of the board.
Export: Mermaid (`flowchart TD`, one line for each node and need, titles escaped: quotes, brackets and line breaks) by a function `graphToMermaid` with its own test; the file is given as `plugins/usage/src/ui/helpers/export.ts` does: read it and write ours in `plugins/projects/src/ui/helpers/export.ts`.

**The slot.** Board plugin: `orchestration.view` in `plugins/board/src/ui/slots.ts` with a registry like `tabs.registry.ts`; `DcfHarnessBoardViewsComponent` shows one tab for each view (Board first, then by `order`) and draws the chosen one as `plugins/providers/src/ui/components/tabs/tabs.component.html` does, giving `workspaceId` and `sessionId`. The chosen view goes in the address, `?view=<id>`. Projects plugin: `plugins/projects/src/ui/panels.ts` with `@panel({ id: "projects.orchestration-graph", pluginId: "projects", slot: "orchestration.view", title: "harness.projects.graph.view", order: 20, component: "DcfHarnessProjectsOrchestrationGraphComponent" })`; the class in `plugin.ts` gets `texts` and `panels`.
`DEFAULT_ENABLED_PLUGINS` gains `@decaf-ts/harness-projects`, with the tests that list the defaults, as slice 1 did for the board. Turned off, the tab is not there.

| Key (`plugins/projects/src/ui/i18n`, new) | en | pt |
| --- | --- | --- |
| `harness.projects.graph.view` | Graph | Grafo |
| `harness.projects.graph.show` | Show | Mostrar |
| `harness.projects.graph.all` | All | Todas |
| `harness.projects.graph.blocked` | Blocked | Bloqueadas |
| `harness.projects.graph.ready` | Ready | Prontas |
| `harness.projects.graph.done` | Done | Concluídas |
| `harness.projects.graph.critical` | Critical path | Caminho crítico |
| `harness.projects.graph.run` | Run now | Executar agora |
| `harness.projects.graph.waits` | Waits for {names} | Espera por {names} |
| `harness.projects.graph.treeCost` | Cost of this branch | Custo deste ramo |
| `harness.projects.graph.estimate` | Estimate | Estimativa |
| `harness.projects.graph.export` | Export | Exportar |
| `harness.projects.graph.replan` | Plan again | Replanejar |
| `harness.projects.graph.difference` | See the difference | Ver a diferença |
| `harness.projects.graph.apply` | Apply | Aplicar |
| `harness.projects.graph.added` | Added | Adicionadas |
| `harness.projects.graph.changed` | Changed | Alteradas |
| `harness.projects.graph.cancelled` | Cancelled | Canceladas |
| `harness.projects.graph.stale` | The tasks changed meanwhile. Look at the difference again. | As tarefas mudaram entretanto. Veja a diferença de novo. |

## Tests first

`tests/unit/core/task/graph.test.ts` (add): the critical path in a chain, a diamond, two equal, with ended tasks left out.
`tests/unit/core/task/replan.test.ts`: "adds, changes and cancels"; "never touches one that ran"; "a new title is a new task"; "the token changes with any revision".
`tests/integration/core/task/task-plan.test.ts` (add): "the preview stores nothing"; "an old token gets 409 and stores nothing"; "the cost of a branch is the sum below".
`graph-canvas.component.spec.ts` (add): "run now only on a ready node, else it says what it waits for"; "filters"; "with no new input nothing changed".
`plugins/projects/src/ui/components/orchestration-graph/orchestration-graph.component.spec.ts`: "starts a node"; "shows the difference before applying"; "a conflict asks to look again"; "exports a title with quotes".
`plugins/board/src/ui/components/orchestration/views.component.spec.ts` (add): "shows a tab for a view of another plugin and keeps it in the address"; "with only the board there is no strip of tabs".

The new routes also get their rows in the table "every route of the orchestration asks who calls" of `tests/integration/server/orchestration-lead.test.ts`.

## Checks

```bash
npm --prefix plugins/projects run build && npm --prefix plugins/board run build
npx vitest run tests/unit/core/task tests/integration/core/task tests/unit/server/boot-config.test.ts   # all pass
npm run test:frontend -- '../../../plugins/projects/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/projects/src/ui/components/orchestration-graph plugins/board/src/ui/components/orchestration   # prints nothing
```

## Documentation in the same change

README of the canvas, of the view and of `orchestration`; `plugins/projects/README.md`; `workdocs/ai/skills/harness-plugin/SKILL.md` where the slots are listed (`orchestration.view`); root `AGENTS.md`, the default plugins; `PARITY.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- Another library of graphs, or a second canvas.
- Applying a plan that the person did not see.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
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
3. Write `workdocs/ai/reports/REPORT-teams-15.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
