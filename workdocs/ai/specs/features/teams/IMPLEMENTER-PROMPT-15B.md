# Implementer, slice 15B: order by priority, what is left to spend, and another task above

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 15 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** In the view Graph a person puts the most urgent first, sees about how much the whole work and each branch will cost, and moves a task that did not begin under another one, by dragging it or by a menu.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 177 to 182. `workdocs/ui-ux-proposal/stage-2-ui-ux-proposal.md`, 5.5.
2. `plugins/projects/src/ui/components/graph-canvas/` whole (component, html, theme, README, spec) and `services/orchestration-graph.service.ts` (slice 15); `plugins/core/src/ui/undrawn/graph-layout.ts`, `computeLayers` (208).
3. `src/backend/core/task/`: `TaskFlowService.ts` (`plan`, `applyPlan`, `wake`), `TaskService.ts` (`replan`, `enqueue`, the private `write`), `graph.ts` (`findCycle`), `cost.ts` (slice 14); `src/backend/server/controllers/board.controller.ts`, where slice 15 fills the costs of `GET /graph`.
4. `plugins/core/src/ui/components/menu/README.md`: `searchable`, `anchor`.

## Part 1: order by priority

The canvas gains `readonly sort = input<"order" | "priority">("order");`, and as a view keeps it in a signal of its own. `computeLayers(view, sort?)`: with `priority`, the nodes of **one layer** are ordered by priority (critical, high, medium, low, none), and equal ones stay as they were. A node never changes its layer: the layers say what waits for what. With `order`, or with no second argument, nothing changes.

## Part 2: what is left to spend

One pure function and no other calculation, in `src/backend/core/task/cost.ts`; whoever shows this number calls it:

```ts
export interface CostProjection {
  /** False when no open task has an agent with a finished one to compare with, or with two currencies. */
  known: boolean;
  /** What the branch spent, `sumCost` of `rowsOfTree`. */
  spent: number;
  /** About what the open tasks still spend. */
  left?: number;
  currency?: string;
  /** Open tasks with a mean to compare with, and without one. */
  counted: number; uncounted: number;
}
export function projectCost(taskId: string, tasks: readonly TaskView[], rows: readonly CostRow[], now: number): CostProjection
```
- The open tasks at and below `taskId`: every status but `done` and `cancelled`; a task divided in others counts only its own calls, as any task.
- For each agent, the mean of what its tasks `done` in the last 30 days cost (their own rows; only the ones whose prices are all known).
- `left` is the sum, for each open task whose agent has a mean, of the mean less what that task already spent, never under 0. No other data and no call of a model.
- A branch with no open task: `known: true`, `left: 0`.
`TaskGraphNode` and `TaskGraphView` gain `projection?: CostProjection`: of the branch of each node; of the view, the sum over the nodes with no parent (`known` false when one of them is not known, or with two currencies). Filled in `board.controller.ts` with the rows that slice 15 already reads. In `types.ts` of the core plugin the two fields are optional.

## Part 3: another task above

**`src/backend/core/task/moveTask.ts`** (new), pure: `parentRefusal(input: { task: TaskView; parent: TaskView | null; tasks: readonly TaskView[]; edges: readonly TaskGraphEdge[]; under?: readonly string[] }): string | undefined`, the reason, or nothing. In this order:
| Refused when | Reason |
| --- | --- |
| the task, or one below it, began: a `runId`, a `holder`, a folder, a `workflowId` with a run, or a status that is not `backlog`, `todo` nor `blocked` | `It already began: its branch comes from the task above it now` |
| it is the main task of a conversation | `This is the main task of a conversation` |
| the new one is the present one | `It is already there` |
| the new one is the task itself, or is below it | `A task cannot be under itself` |
| the new one ended, or is `in_review` (a main task `in_review` or `blocked` is taken) | `"<title>" does not take more work` |
| another project or another workspace | `"<title>" is of another project` |
| of a team: `parent` is `null`, or is not of the same main task | `It belongs to another request` |
| of a team: the new one has no conversation yet | `"<title>" did not begin: nobody there can receive the result` |
| of a team: its agent is not in `under`, the agents under the one of the new task | `<agent> does not work under <agent of the new task>` |
| the needs and "a task waits for the ones below it" together make a circle (`findCycle` over `depends` and the new line) | `They would wait for each other` |

**`TaskFlowService.moveUnder(taskId, parentId: string | null, order: TaskOrder & { revision: number }, ...args): Promise<TaskView>`**: `under` comes from `rulesOf(teamId).under(<agent of the new task>)`; then the new `TaskService.setParent(taskId, parentId, { revision, requesterSessionId }, check, ...args)`, **one change inside `enqueue`**: it reads every task again, asks `parentRefusal` again (`409` with the reason), and refuses with `409` a revision that is not the present one. The requester becomes the conversation of the new task above; for a card with no team there is none. A row `status` in the thread, `facts: { step: "parent" }`, `Moved under "<title>"`, or `Moved to the top`. Then, as `applyPlan`: a task above of kind `work` that receives a `code` one becomes `code`, up to the main one; a main task that was `in_review` or `blocked` waiting for the person goes back to `in_progress`; `next()`; `wake` of the requester of before and item 9 of "The notice and the wake" of slice 5W for it, since it may have nothing more to wait for. No task that works is touched, and the text already said to an agent does not change.
A task with an open proposal of a plan above it is not refused: the token of "Plan again" is made of the present subtasks, so an old proposal gets `409` as with any change.
`TaskFlowService.parentsOf(taskId): Promise<{ id: string; title: string }[]>`: every task that `parentRefusal` lets, and `{ id: "", title: "" }` first for a card with no team that has a task above.

Routes, in `tasks.controller.ts`, both `403` to a limited device: `GET /tasks/:id/parents` (`200`, `401`, `404`); `POST /tasks/:id/parent` `{ parentId: string | null, revision: number }` (`201`, `400`, `401`, `404`, `409`). `HarnessUiApi`: `taskParents(id)`, `moveTaskUnder(id, parentId, revision)`. `TaskGraphNode` gains `movable?: boolean` (the first two rows of the table) and `revision?: number`.

## Part 4: the canvas

- With `actions`, a node with `movable` may be dragged with the main button: it begins after 6 pixels, so a click still chooses. At the start `taskParents` is asked, and the nodes it answers take `data-drop="true"` and the slot `nodeDrop`; a node dropped on one of them calls `moveTaskUnder`; anywhere else, or Escape, does nothing. The drawing does not move: only the pointer has the slot `nodeDragged` on the node that goes. The answer of the server is what is drawn, after `BOARD_UPDATES`.
- **The same by keyboard, by touch and by menu**: in the panel of the chosen node, before "Open the task", a button "Move under..." opens the `ngx-decaf-harness-menu`, `searchable`, with what `taskParents` answers. It is there only for a node that is `movable`.
- New slots in its `theme.ts`: `nodeDrop: 'fill-primary-50 stroke-2 stroke-primary-500 dark:fill-primary-500/15 dark:stroke-primary-400'`, `nodeDragged: 'cursor-grabbing opacity-60'`.
- Moved: the live region of the canvas says `moved` with the two titles. Refused: the alert of the view, with the reason of the server; the graph is read again.

## Map of the screen

Base: the text 5.5 of the product plan ("priority sort", "Drag to re-parent (with cycle prevention)", "Cost projection for the whole graph and per subtree"); the arrangement of `workdocs/ui-ux-proposal/images/workflow.png` and `mockups/workflow.html`, as slice 15. No component is new.

| Part of the base, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| line over the canvas, after the filter: order | `ngx-decaf-label` + `ngx-decaf-select`, two options | `[disableClear]="true"`, `data-testid="graph-sort"` | `viewBar` | `sort`, `sortOrder`, `sortPriority` | the filter of slice 15 |
| the same line, before "Export": about how much the whole work costs | `ngx-decaf-badge` | `color="light" shape="rounded" fill="light" size="small"`, `data-testid="graph-projection"`; absent with no task | `viewActions` | `projection`, `projectionUnknown` | `plugins/usage/src/ui/components/attribution/attribution.component.html:21` |
| panel of the chosen node, after the cost of the branch: about how much the branch costs in the end | `dt` and `dd` of the panel | `data-testid="graph-node-projection"` | the ones of those `dt` and `dd` | `branchProjection`, `estimated`, `projectionUnknown` | the panel, `treeCost` |
| nodes: the ones that take the dragged one | the node of the canvas | `data-drop` | `nodeDrop`, `nodeDragged` | - | `nodeCritical` of slice 15 |
| actions of the panel, first: "Move under..." and its menu | `ngx-decaf-button` + `ngx-decaf-harness-menu` | `type="button" fill="outline" size="small"`, `data-testid="graph-canvas-move"`; `searchable`, `testId="graph-move-menu"` | `viewActions` | `move` | `plugins/files/src/ui/components/tab/tab.component.html:29` |

| State | What is drawn |
| --- | --- |
| no finished task to compare with | `projectionUnknown`, never an amount |
| some open tasks with no mean | the amount and `partial` after it |
| no task takes the chosen one | the button is off, with `noParent` as its `title` |
| refused, or changed meanwhile (`409`) | the alert of the view, with the reason; the graph is read again |
| limited device | no node is `movable` for it; a request answers `403` |

The amount is `spent` and `left` together, always with "about" and "estimate": it is a mean of what was, and no promise.

| Key (`plugins/projects/src/ui/i18n`, all under `harness.projects.graph.`) | en | pt |
| --- | --- | --- |
| `sort` | Order | Ordem |
| `sortOrder` | As they are done | Como são feitas |
| `sortPriority` | Most urgent first | Mais urgentes primeiro |
| `projection` | About {amount} in the end (estimate) | Cerca de {amount} no fim (estimativa) |
| `projectionUnknown` | Cost in the end: no finished task to compare with | Custo no fim: nenhuma tarefa concluída para comparar |
| `branchProjection` | This branch in the end | Este ramo no fim |
| `estimated` | about {amount} (estimate) | cerca de {amount} (estimativa) |
| `partial` | without {n} tasks that have nothing to compare with | sem {n} tarefas que não têm com o que comparar |
| `move` | Move under... | Mover para baixo de... |
| `top` | No task above | Nenhuma tarefa acima |
| `noParent` | No other task takes it. | Nenhuma outra tarefa a aceita. |
| `moved` | "{title}" is now under "{parent}". | "{title}" agora está abaixo de "{parent}". |

## Decisions already taken

- Only a task that did not begin moves, with everything below it: the folder, the branch and the conversation of one that began come from the task above it.
- The estimate is of the work of before, by agent. The minutes that an agent estimated do not enter: nothing says what a minute costs.

## Tests first

`tests/unit/core/graph-layout.test.ts`, or the spec that tests `computeLayers` today (add): "by priority, inside a layer only".
`tests/unit/core/task/cost.test.ts` (add): "about what is left, from the finished tasks of the same agents" (by hand; one that spent more than the mean counts 0; one older than 30 days does not enter); "nothing to compare with, or two currencies, is not known"; "the sum of the branches is the one of the graph".
`tests/unit/core/task/move-task.test.ts` (new): "each refusal has its reason", the table; "a need and the new place that wait for each other are refused".
`tests/integration/core/task/task-move.test.ts` (new; real `TaskService` on RAM, fake `runs`): "a task that did not begin goes under another, and its result wakes that one"; "one that begins meanwhile is not moved" (the claim between the reading and the write); "two moves at once: one is stored, the other gets 409"; "the task above of before, with nothing left, ends".
`tests/integration/server/orchestration-lead.test.ts` (add): the rows of the two routes in "every route of the orchestration asks who calls"; "`GET /graph` gives the projection of each branch and of the whole".
`graph-canvas.component.spec.ts` (add): "orders by priority"; "says about how much, or that it is not known"; "drags a task under another, and a click still chooses"; "the menu moves it with the keyboard"; "a refusal shows its reason and reads again"; "the new parts are in the places of the map"; "with no new input nothing changed".

## Checks

```bash
npm run build && npm --prefix plugins/projects run build
npx vitest run tests/unit/core/task tests/integration/core/task tests/integration/server/orchestration-lead.test.ts   # all pass
npm run test:frontend -- '../../../plugins/projects/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/undrawn/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure   # all pass
grep -rln 'projectCost' src/backend --include=*.ts   # src/backend/core/task/cost.ts and board.controller.ts
```

## Documentation in the same change

README of the canvas (order, estimate, moving, the keys); `src/backend/core/AGENTS.md` (`task/`); `workdocs/5-HowToUse.md`, four lines; `PARITY.md`.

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

- Moving a task that began, or stopping one to move it.
- Another calculation of what is left, in the browser or in a second service.
- A library of drag, or a second way of drawing the graph.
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
3. Write `workdocs/ai/reports/REPORT-teams-15B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
