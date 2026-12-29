# Implementer, workflow-triggers slice 14: the canvas: zoom, fit, small map, what a block costs, and the agents

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 13 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person sees the whole workflow, comes near one part and finds his place in it; each block says what it usually costs; the agents are at hand in the list and in the inspector.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/workflow.png` with `workdocs/ui-ux-proposal/mockups/workflow.html` ("fit"), and `workdocs/ui-ux-proposal/images/studio.png` with `workdocs/ui-ux-proposal/mockups/studio.html` (small map at the right, below; agents at the left; "~$0.03", "2.1k avg tok"). The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `plugins/studio-workflows/src/ui/components/harness-workflow-canvas/` whole; `workflow-stage.ts` (`WorkflowStageView`: `width`, `height`, `nodes`, `edges`).
2. `plugins/projects/src/ui/components/graph-canvas/graph-canvas.component.html`, `data-testid="graph-canvas-zoom"`, and in its `.ts` `zoomIn`, `zoomOut`, `resetZoom`, `onViewportKey`: the model of the control. It is of another plugin and draws a graph of tasks: read it, do not import it.
3. `plugins/core/src/ui/undrawn/run-graph-mini/` whole, `plugins/core/src/ui/undrawn/README.md`, `graph-layout.ts` (`GraphLayout`).
4. `WorkflowService.listRunsPage`, `costByBlock` of a run; `src/backend/server/controllers/workflows.controller.ts`.
5. `LlmUsage`; `AgentProfileView` (`plugins/core/src/ui/api/types.ts`) and `HarnessUiApi.agents()`, which the canvas already reads.

What the ready canvases give: the one of the workflows only scrolls; the graph of tasks has zoom in steps and no small map; the editor of the library (`@decaf-ts/for-angular/diagrams`) has zoom and fit, but draws its own shapes and keeps its own document. So the zoom enters in our canvas, and the small map is the mini graph of the core, which nobody draws today.

## Zoom and fit

`workflow-stage.ts` gains pure functions: `fitZoom(stage, box): number` = the smaller of `box.width / stage.width` and `box.height / stage.height`, between 0.25 and 1, two decimals; `stepZoom(zoom, direction): number`, the next of 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2.
- The canvas has `zoom = signal(1)`; the positioned stage gets `[ngStyle]` with `zoom` beside `width` and `height`: the CSS property `zoom` scales the drawing, the scroll box and the clicks together, with no arithmetic in the page. It is the one more value in the `[ngStyle]` that the stage already has, and no other style is written that way. The box of the scroll keeps its size.
- Zoom keeps the point in the middle of the box: `scrollLeft` and `scrollTop` are set again after the drawing (`afterNextRender`).
- "fit" sets `fitZoom` and scrolls to 0. A workflow that is opened starts at 1, or at `fitZoom` when the stage is wider or higher than the box. A block that is added or chosen outside what is seen is scrolled into view.
- Keyboard, with the focus on the box: `+`, `-`, `0` (fit); the arrows go on scrolling. Not with `Ctrl` or `Cmd`: they are of the browser.

## The small map

`git mv plugins/core/src/ui/undrawn/run-graph-mini plugins/core/src/ui/components/run-graph-mini`, and change the paths that name it: `git grep -ln "undrawn/run-graph-mini"`. The export of `plugins/core/src/ui/public-api.ts` stays. New inputs of `RunGraphMini`, all optional, so that who uses it sees no change:
- `drawing = input<GraphLayout | null>(null)`: a drawing that is ready; with it nothing is read from the server and nothing is laid out again.
- `plain = input(false)`: with no title, no text in the blocks and no border of its own; the blocks are filled.
- `frame = input<{ x: number; y: number; width: number; height: number } | null>(null)`: a rectangle over the drawing, `data-slot="frame"`.
- `marked = input<string | null>(null)`: the id of the block that is chosen.
- output `pointEvent`: `{ x, y }` of a click or of a drag, in the measures of the drawing.
In its `theme.ts` four slots: `plainNode: 'fill-gray-300 dark:fill-gray-600'`, `plainNodeMarked: 'fill-primary-500 dark:fill-primary-400'`, `plainEdge: 'fill-none stroke-gray-300 dark:stroke-gray-600'`, `frame: 'fill-primary-500/10 stroke-primary-500 stroke-2 dark:stroke-primary-400'`.
In the canvas: the drawing is made from `stage()` by a function `miniOf(stage)` in `workflow-stage.ts`; the frame follows the scroll and the zoom of the box; a click takes the middle of the box there. It is `aria-hidden="true"` and has no focus: the box itself is scrolled by keyboard. It is drawn when the stage at 100% is wider or higher than the box, whatever the zoom is now, so that it does not come and go; not under `md`.

## What a block usually costs

`WorkflowService.averages(id, ...args): Promise<Record<string, { runs: number; cost?: { amount: number; currency: string }; tokens: number; price?: { inputPerMillion: number; currency: string } }>>`, by block: of the last 20 runs of that workflow that ended `succeeded`, the average of `costByBlock` and of its tokens, only over the runs where that block called a model. `cost` is absent when some price was not known, or when the runs have two currencies. `price` is the one of `priceSnapshot` of the newest cost row of that block, when it has one. Nothing with fewer than 3 runs. Route `GET /workflows/:id/averages`, a reading, in `device-routes.ts` beside the one of the runs. `HarnessUiApi.workflowAverages(id)`. The page reads it when a workflow is chosen and when one of its runs ends.

## Map of the page

| Part of the base | Region | Component and exact props | Style | Text (`harness.workflow.*`) | Copy of |
| --- | --- | --- | --- | --- | --- |
| "⌖ fit" | bar over the canvas, right, last | `ngx-decaf-button type="button" fill="outline" size="small"`, `data-testid="workflow-fit"` | of the kit | `zoom.fit` | "+ node" of slice 7 |
| - (zoom in steps) | canvas, in the line of the legend, right | `role="group"`; three `ngx-decaf-button type="button" fill="clear" color="default" size="small"`: less, the percentage (back to 100%), more; less and more `[disabled]` at the ends | a new slot `zoom: 'ml-auto inline-flex items-center gap-1'` | `zoom.group`, `zoom.out`, `zoom.reset`, `zoom.in` | `graph-canvas.component.html:94` |
| small map | canvas, over the box, right, below | `ngx-decaf-harness-run-graph-mini [drawing] [plain]="true" [frame] [marked] (pointEvent)`, `data-testid="workflow-mini"` | a new slot `mini: 'absolute right-3 bottom-3 hidden h-24 w-36 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-theme-xs md:block dark:border-gray-700 dark:bg-gray-900'`, inside a `relative` box that holds only the scroll | - | - |
| "~$0.004", "~$0.42" | block, in `nodeIo`, right, when no run is open | text | `theme.nodeIo` | `stage.usualCost` | `harness-workflow-canvas.component.html:252` |
| "2.1k avg tok" | the same, left | text | the same | `stage.usualTokens` | the same |
| "$0.80/M in" | inspector, in the line of the model that is in effect | text, only with `price` | `theme.routeValue` | `inspector.routing.price` | slice 12 |
| "Agents": initials, name, what it does | left column, between the filter and the workflows | the title and one line for each agent of `agents()` that the filter keeps, name and description cut in one line; a click goes to `/settings/agents` with the router. Up to 5, then `list.moreAgents` with the same way | `theme.list`, `theme.chip`, `theme.chipMeta` | `list.agents`, `list.moreAgents` | the list of the workflows of slice 7 |
| agent, model, "max tokens", tools, persona of an agent block | inspector, after the agent | `dl` of the routes of today with model, limit of output, mode and number of tools; the persona cut at 300 characters; a `ngx-decaf-button fill="outline" size="small"` that opens `/settings/agents`. Only to read: they are changed in the page of the agent | `theme.routes`, `theme.route`, `theme.routeLabel`, `theme.routeValue` | `inspector.agentFacts.*` | `harness-block-inspector.component.html:62` |
| switches of the tools | - | not drawn as switches: the tools are of the agent, in its page (product plan 5.6.1), and one block would change every use of it | - | - | - |
| "valid" | inspector, beside the kind | `ngx-decaf-badge size="small"`: `success` with no problem of this block, `error` with the number | of the kit | `inspector.valid`, `inspector.problems` | `:12` |
| "last run passed" | bar, right, before "held" | `ngx-decaf-badge size="small"` with the state of the newest run: `success`, `error`, `light` | of the kit | `lastRun.succeeded`, `lastRun.failed`, `lastRun.other` | slice 7 |
| "saved 12s ago" | beside the button of the versions | text, from `updatedAt` of the workflow, with the relative time of the pages of the core | `theme.meta` | `savedAgo` | slice 7 |
| "This workflow may call models, agents and humans..." | left column, last | text, one of two by the mix | `theme.toolbarHint` | `note.models`, `note.commands` | `:166` |

States: the averages or the agents cannot be read → their part is not drawn, and nothing else changes; no agent → no title; one block → no small map.

| Key (application catalogue, under `harness.workflow`) | en | pt |
| --- | --- | --- |
| `zoom.fit` / `zoom.group` | Fit / Zoom | Ajustar / Ampliação |
| `zoom.in` / `zoom.out` / `zoom.reset` | Closer / Farther / Back to 100% | Aproximar / Afastar / Voltar a 100% |
| `stage.usualCost` / `stage.usualTokens` | ~{amount} / ~{n} tokens | ~{amount} / ~{n} tokens |
| `inspector.routing.price` | {price} for a million tokens read | {price} por milhão de tokens lidos |
| `list.agents` / `list.moreAgents` | Agents / All the agents | Agentes / Todos os agentes |
| `inspector.agentFacts.model` / `inspector.agentFacts.output` / `inspector.agentFacts.mode` / `inspector.agentFacts.tools` | Model / Most output / Mode / Tools | Modelo / Máximo de saída / Modo / Ferramentas |
| `inspector.agentFacts.open` | Open the agents | Abrir os agentes |
| `inspector.valid` / `inspector.problems` | valid / {n} to fix | válido / {n} a corrigir |
| `lastRun.succeeded` / `lastRun.failed` / `lastRun.other` | last run passed / last run failed / last run: {state} | última execução passou / última execução falhou / última execução: {state} |
| `savedAgo` | saved {time} ago | salvo há {time} |
| `note.models` | It may call models and agents, and wait for you, only where a block says so. | Pode chamar modelos e agentes, e esperar por você, só onde um bloco o diz. |
| `note.commands` | It calls no model: each step is a command you could run yourself. | Não chama nenhum modelo: cada passo é um comando que você mesmo poderia correr. |

## Tests first

`workflow-stage.spec.ts` (add), tables: `fitZoom`, `stepZoom`, `miniOf`.
`run-graph-mini.component.spec.ts` (add): "draws what it is given and asks the server nothing"; "says where it was pointed"; "with no new input nothing changed".
`harness-workflow-canvas.component.spec.ts` (add): "zooms in steps, by button and keyboard, and fits"; "the small map shows the place and leads to another"; "a small workflow has no map"; "each block says what it usually costs"; "lists the agents and the last run"; "says whether it calls a model".
`harness-block-inspector.component.spec.ts` (add): "shows the facts of the agent, only to read"; "says whether the block is valid".
`tests/integration/core/workflow/workflow-averages.test.ts` (new): "the average of a block needs three runs and known prices" (a table: 2 runs, a price not known, two currencies, a block that was skipped).
`tests/integration/server/workflow-triggers.test.ts` (add): the route of the averages in the table of statuses.

## Checks

```bash
npm --prefix plugins/core run build && npm --prefix plugins/studio-workflows run build
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/components/run-graph-mini/*.spec.ts'   # all pass
npx vitest run tests/unit/structure tests/unit/frontend/harness-ui tests/integration/core/workflow/workflow-averages.test.ts tests/integration/server/workflow-triggers.test.ts   # all pass
git grep -n "undrawn/run-graph-mini"   # prints nothing outside workdocs
```

## Documentation in the same change

README of the canvas, of the inspector and of `run-graph-mini`; `plugins/core/src/ui/undrawn/README.md` (one line less); the line of `run-graph-mini` in the root `AGENTS.md`; `workdocs/ai/skills/harness-ui/INDEX.md` where it is listed; `PARITY.md`: the workflows are complete against the product plan, but for "Open in prompt evaluation", which waits for the spec `evals-page`.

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

- A new component. The editor of the library in the place of our canvas. A block moved by the mouse: the product plan does not ask for it.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/workflow-triggers/plan.md`, "Who owns each decision".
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-14.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
