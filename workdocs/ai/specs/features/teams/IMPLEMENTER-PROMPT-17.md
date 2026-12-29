# Implementer, slice 17: the page of the workflows

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 15 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The editor of workflows, ready and drawn by nobody, gets its page and its item in the side menu; a card given to a workflow moves when the workflow ends.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 99, 100 and 167, doors 10 and 11.
2. `plugins/studio-workflows/src/ui/components/harness-workflow-canvas/`: component (`ngOnInit`, `loadWorkflows`, `select`, `save`, `newWorkflow`), README, spec.
3. `src/frontend/src/app/AppRoutes.ts` (`orchestrationEntry`, `teamRun`, `teamRunById`), `src/frontend/src/app/guards/orchestration.guard.ts` and its spec, `src/frontend/src/app/pages/team-run/TeamRunPage.ts`, `plugins/board/src/ui/plugin.ts`.
4. `plugins/agents/src/ui/components/run/run.component.ts`, `ngOnInit`: how a component reads the id of the address at start and follows it afterwards.
5. `src/backend/core/task/TaskRoutingService.ts`, `routeToAgent` and `routeToWorkflow`; `src/backend/core/task/TaskFlowService.ts`, `runStart`, `cancelNow`, `next`, `recover`.
6. `src/backend/core/workflow/WorkflowService.ts`: `run`, `resume`, `cancelRun`, `execute`, `appendCancelledEvents`.

## Screen: the page

- `src/frontend/src/app/pages/workflows/WorkflowsPage.ts`: copy `TeamRunPage.ts`, not the usage page: the canvas draws its own title. `main` = `HarnessWorkflowCanvas` from `@decaf-ts/harness-studio-workflows/ui`; `@uilayout` as `TeamRunPage.ts` has it now, with no `className`.
- `tests/unit/structure/plugin-list.test.ts` refuses a plugin named in a page that it does not know. Add, beside `AGENTS_TEAM_RUN_CONTRACT` and in the same chain of `replace`, exactly this one: `/** The Workflows page mounts the canvas of the studio-workflows plugin. */ const WORKFLOWS_CONTRACT = /^import \{ HarnessWorkflowCanvas \} from ["']@decaf-ts\/harness-studio-workflows\/ui["'];$/gm;`. It is the only line of a structure test that you add.
- Routes, after `orchestration`, both lazy with `isCrud: false`, `title: "menu.workflows"`, `page: { fullscreen: true, card: "blank" }` and `@uicanactivate(workflowsGuard)`: `studio/workflows` (with `menu: { label: "menu.workflows", icon: "ti-route" }`) and `studio/workflows/:workflowId` (no `menu`).
- `src/frontend/src/app/guards/workflows.guard.ts`: `workflowsGuard`, a copy of `orchestrationGuard` with the plugin id `studio.workflows`. One more line in `PLUGIN_PATHS` of `src/frontend/src/app/app.config.ts`: `"studio/workflows": "studio.workflows"`.
- `plugins/studio-workflows/src/ui/plugin.ts`: `start()` leaves the page when the plugin is turned off, as `BoardPlugin`, with `/^\/studio\/workflows(?:[/?#]|$)/`. Its comment "no route and no slot draws its screens today" says what is true now.
- `DEFAULT_ENABLED_PLUGINS` (`src/backend/core/config.ts`) gains `@decaf-ts/harness-studio-workflows` after `@decaf-ts/harness-projects`, in the two comments that list the defaults also; `tests/unit/server/boot-config.test.ts` gains it in each list that has `@decaf-ts/harness-projects`. `LOCKED_PLUGINS` does not change.

| Key (`src/frontend/src/assets/i18n`) | en | pt |
| --- | --- | --- |
| `menu.workflows` | Workflows | Fluxos de trabalho |

## Screen: the canvas and its address

Its arrangement takes the one of the base (map below), with the parts it has: nothing of its behaviour changes for that. In `theme.ts` of the canvas, `body` becomes `'grid grid-cols-1 items-start gap-3 lg:grid-cols-[15rem_minmax(0,1fr)_18rem]'`, with three regions: `side` (list, runs), `canvas` (as today, with the palette over it) and `inspector`. Under the size `lg` they stand one over the other in this order.
- `ngOnInit` goes on reading the snapshot, and then follows `this.route?.paramMap?.` as `run.component.ts` does, with both `?.`: a spec that exists gives only the snapshot. A new id that is not the one of `selected()`: set `requestedId` and `loadWorkflows()`. The id of `selected()`, or no id: do nothing.
- `loadWorkflows` prefers `requestedId`, which today never changes: after a person chose another workflow, or saved a new one, the next reading would go back to the one of the address. So `select(workflow)` sets `requestedId` to `workflow.id`, and `newWorkflow()` sets it to `undefined`.
- New private `openAddress(id)`: `void this.router?.navigate(["/studio/workflows", id], { replaceUrl: true })`, with `inject(Router, { optional: true })`, and nothing when the snapshot already has that id. It is called when the person clicks another workflow in the list (a new method `choose(workflow)`: `select`, then `openAddress`; the template calls it in place of `select`) and in `save()` when it created one. The first choice the canvas makes by itself, `publish()` and `newWorkflow()` do not touch the address: from `studio/workflows` the change of address makes the page again, and a new workflow not saved yet would be lost.
- An id that no workflow has: the canvas stays with the empty document, as today, and `error` takes the text of the new key `harness.workflow.error.notFound` by `TranslateService.instant`: en "This workflow does not exist.", pt "Este fluxo não existe.", in `src/frontend/src/assets/i18n`, where the other keys `harness.workflow.*` are.

## Map of the screen

Base: `workdocs/ui-ux-proposal/images/workflow.png` and `studio.png`, with `mockups/workflow.html`. Every part is of `plugins/studio-workflows/src/ui/components/harness-workflow-canvas/harness-workflow-canvas.component.html`, which exists: it is moved, never made again, and keeps its `data-testid`.

| Part of the base, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| head: title, mix of blocks, state of the version; at the right New, Save, Validate, Publish (main, last) | the head of the canvas; its buttons are `ngx-decaf-button` with `type="button" fill="outline" size="small"`, and Publish `color="primary" size="small"`, with no `[unstyled]` | the test ids of today | `header`, `heading` | as today | `MOULD.md`, "Text button" |
| **left:** list of the workflows, the chosen one marked | the chips of today, one under the other | `data-testid="workflow-side"` on the region | `side: 'flex min-w-0 flex-col gap-3'`, `chip`, `chipActive` | as today | the canvas |
| left, under it: the runs, with state and cost, and "Load" | the block of the runs of today | the test ids of today | `runs`, `runList`, `runChip` | as today | the canvas |
| **middle:** the palette, over the canvas | `ngx-decaf-harness-block-palette` | - | `canvas` | as today | the canvas |
| middle: the canvas with its nodes and edges, zoom, legend | as today | `data-testid="workflow-canvas-region"` on the region | `canvasframe`, `stage` | as today | the canvas |
| middle, under it: validation, and the run that is open (gate, costs, log) | as today | the test ids of today | as today | as today | the canvas |
| **right:** the chosen block | `ngx-decaf-harness-block-inspector` | `data-testid="workflow-inspector-region"` on the region | `inspector: 'min-w-0'` | as today | the canvas, line 663 |
| right, with no block chosen | `p` | - | `empty` | `harness.workflow.inspector.empty` | the canvas |
| in the base, not drawn: the agents in the list, the program of a block, triggers | the agents are in the settings; the program is of the agent; triggers are of the spec `workflow-triggers` | - | - | - | - |

The drawer (base `board.png`): the state of the run and its blocks come after the evidence and before the activity; "Open the workflow" is the button before the main one, in the place of "Open conversation", which such a task does not have. States: reading, empty, failure and an address of no workflow are the ones the canvas has, with `error` in `ngx-decaf-alert color="danger" [closable]="false" [animated]="false"`; plugin off, the guard leads to Home.

`harness.workflow.inspector.empty`, in `src/frontend/src/assets/i18n` beside the others: en "Choose a block to see it here.", pt "Escolha um bloco para vê-lo aqui.".

## Server: a card given to a workflow

**`WorkflowService`**, the only change of the engine: `onRunState(listener: (run: WorkflowRunView, taskId?: string) => void): () => void`. `taskId` is `state.variables.taskId` of the row, when it is a text. It is called, inside a `try` so that a listener never breaks a run:
- in `execute`, after each of its two `emit(WORKFLOW_RUN_END_EVENT, ...)`, with the view of the row that was stored (`persisted`);
- in `appendCancelledEvents`, after its `emit(WORKFLOW_RUN_END_EVENT, ...)`;
- in `resume`, after `recordRunStart`, with the row `running`: no other signal says that a gate was answered.
The statuses it gives are `running` (only from `resume`), `awaiting_human`, `succeeded`, `failed`, `blocked` and `cancelled`; the end event is emitted at a gate too. A cancel may give the same end twice. Also `isActive(runId): boolean`, which reads `activeRuns`.

**`TaskFlowDependencies`** gains `workflows?: Pick<WorkflowService, "run" | "getRun" | "cancelRun" | "isActive" | "onRunState">`, given in `bootstrap.ts` with `Service.get("harness-workflows")`; `initialize` listens and its disposer stops.

**A stop** (slice 5B) of a task whose run is of a workflow is refused with `409`: "A workflow is not stopped: cancel the task, or the run in the workflow"; the menu of slice 11 does not offer it for a task with a `workflowId`.

**Whose run is it.** A task has one `runId`, of an agent or of a workflow. The id of a run of an agent begins with `agentic-` (`AgenticRunService.start`), the one of a workflow never does. One private `stopRun(task, reason)` asks this and calls `runs.cancel` or `workflows.cancelRun`, after it put the id in `cancelledByFlow`. `cancelNow`, for the task and for each one below it, and `start` with `force` use it: today a card taken from a workflow and given to an agent would leave the workflow running.

**`TaskFlowService.startWorkflow(taskId, order: TaskOrder & { force?: boolean; workflowId?: string; input?: string; variables?: Record<string, unknown>; provider?: string; model?: string; agentProfileId?: string }, ...args): Promise<TaskView>`** enters the queue of the task and calls the private `startWorkflowNow`:
1. what `runStart` does before the run, in one private function that both use: open needs, the budget (slice 14), `force`, and the `claim`;
2. `tasks.setRoute(id, { workflowId, agentProfileId: null, runId: null, sessionId: null })`;
3. `workflows.run(workflowId, { input, variables: { ...variables, taskId }, provider, model, agentProfileId, wait: false }, { approve })`: `taskId` is the last one, so that no variable of the request replaces it; `approve` by `approveFor`, as for an agent. Never without `wait: false`: it would hold the queue until the end, and the end waits for the queue;
4. `settle` with `runId` and `status: "in_progress"`. A failure ends as rule 1 of slice 3 says: a person sees it and the card goes back; the program leaves it `blocked` with the reason.
`input` absent: `taskContext(task)` (move it from `TaskRoutingService` to `src/backend/core/task/context.ts`, and use it from both), then the criteria as `promptOf` writes them, then the text of the rows `message` of the thread, the oldest first, all of it cut at 20,000 characters keeping the last ones.

**Who calls it**
- `routeToWorkflow`, when there is a `flow` and `request.wait` is not `true`: inside `serializeTask`, with the task read again, after every validation of today and the answer `linked`. It answers the same `TaskRouteView`, with `runStatus` `running`: the run is not waited for any more. `wait: true`, or no flow, keeps the path of today, and that card does not move by itself.
- `start` of a task with a `workflowId` and no agent, so also `retry` and a drag to "In progress": always a new run, from the first block. `next()` takes such a task as one with an agent, and so does `ready` of `TaskGraphNode` (slice 15), so that "Run now" and the reason beside it are right.
- `tell` for a task with a `workflowId`: there is no conversation to continue, so the row is in the thread and a new run starts, whose input has it. This is what "Ask for changes" does. `message` only stores the row, and the next run has it.

**The state of a run** arrives by `onRunState`. The listener returns at once; with a `taskId` it enters the queue of that task and reads it. A task with another `runId`, with no holder, or ended → nothing: this also makes an end count once.

| State | What happens, each in one `settle` |
| --- | --- |
| `awaiting_human` | `in_review`, `waiting: { on: "person", who: "person", why: 'The workflow waits at "<pendingNodeId>"' }`. **The holder stays**: Approve and "Ask for changes" do not apply (slice 11), and `approveNow` of a task with a `workflowId` and a holder is refused with `409` "The workflow waits for an answer: give it in the workflow" |
| `running` | `in_progress`, `waiting: null` |
| `succeeded` | first the row `report`, id `report-<run id>`, author `program`, with the output, or "The workflow ended with no output."; then `in_review`, no holder, `attempts: 0`, `waiting: { on: "person", who: "person", why: "Ready for approval" }` |
| `failed`, `blocked` | `blocked`, no holder, `waiting: { on: "external", who: "person", why: <error, or "The workflow failed"> }` |
| `cancelled` | the id is in `cancelledByFlow` → nothing. Else `blocked`, no holder, `waiting: { on: "person", who: "person", why: "The workflow was cancelled" }`, as a conversation that somebody stopped (slice 3): Try again starts it again |

**`recover`** (slice 13), after rule 0: rule 2 no longer leaves a task with a `workflowId`. In its place, for one whose holder is not of this start and whose run is not `isActive`:
- a holder and no `runId` → free it and `startWorkflowNow` with `by: "program"`;
- `getRun` finds nothing → `blocked`, `runId: null`, no holder, waiting for the person, "The run of this workflow is gone";
- `running` or `pending` → nobody runs it any more: `workflows.cancelRun(runId, "The server stopped")`, and `blocked`, no holder, waiting for the person, "The server stopped while the workflow ran. Try again starts it from the first block.". It is never started by itself: its blocks may have done something;
- any other state, with a holder → the table above, with that view. With no holder → leave it.

**Routes**, `tasks.controller.ts`: `POST /tasks/:id/route` with `target` `agent` or `workflow` gives `403` to a limited device (`assertTasksComputerOnly`): it starts a run, and `start` already refuses it; `chat` stays allowed. `DELETE /tasks/:id/route` of a task with a holder is refused with `409` "Cancel the task first": it would leave a run that nobody follows.

## Screen: the drawer

In the drawer of `plugins/board/src/ui/components/harness-board-page/`, after the evidence, for a task with a `workflowId` and a `runId`:

| Part | Component that exists | What it shows |
| --- | --- | --- |
| state of the run | `ngx-decaf-badge`, `size="small" fill="light"` (running `primary`, awaiting `warning`, succeeded `success`, failed and blocked `error`, else `light`), `data-testid="board-drawer-workflow-state"` | the text of its status |
| its blocks, under the label `harness.board.workflow.blocks` | one `ngx-decaf-badge` with the same props for each entry of `results`, `data-testid="board-drawer-workflow-block"` | the name of its kind (`harness.workflow.palette.<kind>.label`, a text the application has), its status, and `costByBlock[nodeId].totalCost` with its currency when there is one |
| "Open the workflow", in the row of the actions, before the main one | `ngx-decaf-button`, `type="button" fill="outline" size="small"`, `data-testid="board-action-workflow"` | `router.navigate(["/studio/workflows", task.workflowId])`; not drawn while `isPluginActive("studio.workflows")` is false |

It reads `HarnessUiApi.workflowRun(runId)` when the drawer reads the thread (at the opening and at each new `revision`), and never on a timer: while the run works the blocks may be old, and the page of the workflow is the one that follows them. A reading that fails draws no blocks and keeps the rest.

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.workflow.open` | Open the workflow | Abrir o fluxo |
| `harness.board.workflow.blocks` | Blocks | Blocos |
| `harness.board.workflow.status.pending` | Not started | Não iniciado |
| `harness.board.workflow.status.running` | Running | Em curso |
| `harness.board.workflow.status.awaiting_human` | Waits for an answer | Espera uma resposta |
| `harness.board.workflow.status.succeeded` | Done | Concluído |
| `harness.board.workflow.status.skipped` | Skipped | Pulado |
| `harness.board.workflow.status.failed` | Failed | Falhou |
| `harness.board.workflow.status.blocked` | Blocked | Bloqueado |
| `harness.board.workflow.status.cancelled` | Cancelled | Cancelado |

## Decisions already taken

- A workflow answers for the whole card: its end waits for the person, with no checks, reviewer or merge.
- The gate is answered on the page of the workflow, where it is answered today: the drawer leads there and has no second way.

## Tests first

`src/frontend/src/app/guards/workflows.guard.spec.ts`: "leads to Home while the plugin is off", "opens the page while it is on".
`harness-workflow-canvas.component.spec.ts` (add; `Router` is spied as in `harness-board-page.component.spec.ts`): "a new address loads its workflow"; "choosing another one changes the address"; "saving after choosing another one stays on it"; "a new workflow that is not saved keeps the address"; "an address of no workflow says so"; "draws the nine kinds of block" (the palette and a document with the nine); "the page has the regions of its map in order", at the wide size and at 390 px (the order of the document is the same).
`tests/integration/core/task/task-workflow.test.ts` (new; real `TaskService` on RAM, a fake `workflows` that ends a run when told): "done goes to review with its output"; "a failure blocks with the reason"; "a gate waits for the person and goes on"; "a task at a gate is not approved"; "cancelling the task cancels the run"; "a run cancelled from its page waits for the person"; "the end of an old run changes nothing"; "a run that ends before its id is stored still finishes its task"; "the same end twice counts once"; "asking for changes starts a new run with the text"; "given to an agent, the workflow stops"; "after a restart: a gate goes on waiting, an end that was missed is handled, a run that was cut waits for the person" (three tasks).
`tests/unit/core/workflow/run-state.test.ts` (new): "the listener hears a gate, the answer to it and the end, with the task", "a listener that throws breaks no run".
`tests/integration/server/orchestration-board.test.ts` (add): "a limited device cannot give a card to an agent or a workflow"; "a card with a run at work is not unassigned".
`plugins/board/src/ui/components/harness-board-page/harness-board-page.component.spec.ts` (add): "shows the run of a workflow and leads to it"; "with the plugin of the workflows off there is no link".
The tests of the workflows (`tests/integration/core/workflow`, `tests/unit/core/workflow`), of the callers (`tests/integration/core/studio/agent-callers.test.ts`) and of the routes (`tests/integration/server/task-routing-commands.test.ts`) pass unchanged.

## Checks

```bash
npm run build && npm --prefix plugins/studio-workflows run build && npm --prefix plugins/board run build
npx vitest run tests/integration/core/task tests/unit/core/task tests/integration/core/workflow tests/unit/core/workflow tests/unit/server/boot-config.test.ts tests/unit/structure   # all pass
npx vitest run tests/integration/core/studio/agent-callers.test.ts tests/integration/server/task-routing-commands.test.ts tests/integration/server/orchestration-board.test.ts   # all pass
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts' 'src/app/guards/*.spec.ts'   # all pass
git diff <base>..HEAD -- plugins/studio-workflows/src/ui plugins/board/src/ui | grep -E '^\+.*<(input|select|textarea|button)[ >]'   # prints nothing
```

## Documentation in the same change

`plugins/studio-workflows/README.md` and `AGENTS.md`; README of the canvas (its regions) and of the board page; root `AGENTS.md`, the default plugins and the entry of `studio-workflows/`; `src/backend/core/AGENTS.md`, `task/` and `workflow/`; doors 10 and 11 to `STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `decaf-angular-pages`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- A new editor, a new kind of block, a trigger by an event of a task: spec `workflow-triggers`.
- Changing the engine of the workflows, apart from `onRunState` and `isActive`.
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
3. Write `workdocs/ai/reports/REPORT-teams-17.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
