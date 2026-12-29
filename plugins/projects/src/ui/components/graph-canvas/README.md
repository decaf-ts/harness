# GraphCanvas (`ngx-decaf-harness-graph-canvas`)

## What it is

The harness task-graph canvas: renders a `TaskGraphView` projection as a layered,
directed SVG graph with arrowed `decomposes`/`depends` edges, a legend, a zoom
group, keyboard help, the cycle banner and a node inspector. It is also the view
"Graph" of the orchestration page, given by the slot `orchestration.view` (panel
`projects.orchestration-graph`): with a `workspaceId` that is not `undefined` the
canvas reads its own graph and draws the filter bar, the export menu, "Plan again"
and the task actions. It implements the repository component contract: external
template and styles, `theme.ts` class slots, `IDecafComponent`, `@Dynamic()` and
the media-service dark palette.

Files: `graph-canvas.component.ts` (logic only), `graph-canvas.component.html`,
`graph-canvas.component.scss` (the `:host` block only), `theme.ts` (the 54 scalar
slots plus the `nodeBox` and `priorityAccent` records) and
`graph-canvas.component.spec.ts`. The view data and actions live in
`services/orchestration-graph.service.ts` (`DcfHarnessProjectsOrchestrationGraphService`,
in the component `providers` and idle until `load` is called); the exports in
`helpers/export.ts` (`graphToMermaid`, `graphJson`, `downloadGraph`).

## Consumer API

| Member | Type | Default | Behavior |
| --- | --- | --- | --- |
| `projectId` | `string \| null` | `null` | Project whose task graph is loaded through `HarnessUiApi.graph` when no `graph` is supplied (not the view) |
| `rootTaskId` | `string \| null` | `null` | Restricts the canvas to that task's `decomposes` subtree; an unknown root renders the empty state |
| `graph` | `TaskGraphView \| null` | `null` | Pre-supplied graph; takes precedence over loading and re-triggers validation (not the view) |
| `height` | `number` | `420` | Declared pixel height of the scrollable viewport; the view always uses 520 |
| `autoSelect` | `boolean` | `false` | Picks the first laid-out node on load so the inspector opens |
| `workspaceId` | `string \| null \| undefined` | `undefined` | Given by the slot `orchestration.view`; with one that is not `undefined` the canvas is the view |
| `sessionId` | `string \| null \| undefined` | `undefined` | Orchestration conversation of the view; `null` reads the graph of the workspace |
| `filter` | `"all" \| "blocked" \| "ready" \| "done"` | `"all"` | Which nodes stay: `blocked` is status `blocked` or not ended with an open need; `ready` is `ready`; `done` is status `done`. The view keeps its own filter signal that begins with this input |
| `actions` | `boolean` | `false` | Ends the inspector with the reason and the actions Open the task / Run now (always on in the view) |
| `agentNames` | `Record<string, string>` | `{}` | Name of each agent by its id; the view takes it from the profiles |
| `runNow` (output) | `string` | - | Id of the task to run now; the service calls `HarnessUiApi.startTask` and asks for the PIN/credential on a `401` |
| `openTask` (output) | `string` | - | Id of the task to open; the view also navigates to `?task=<id>&view=` (merging params) |
| `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` | as the `IDecafComponent` surface | - | - |

## Data flow

- Outside the view: `HarnessUiApi.graph(projectId)` returns the `TaskGraphView`;
  `reload()` re-requests it (or re-validates the supplied `graph`).
- As the view: `DcfHarnessProjectsOrchestrationGraphService` reads
  `HarnessUiApi.graph(null, workspaceId, sessionId)` at start, when an input
  changes, and at each `BOARD_UPDATES` update; an old answer never replaces a
  newer one. It also reads the agent profiles once (`agentNames`) and holds the
  approval owner of the view.
- `subtreeOf(view, rootTaskId)` narrows the graph; the filter keeps only its nodes
  and the edges between them; `layoutGraph(...)` assigns layers, wraps titles to
  two lines and computes node/edge geometry; `orderOverride` feeds the keyboard
  reorder back into the layout.
- `HarnessUiApi.validateGraph(edges)` runs on every load and on the Validate
  button; a `hasCycle` report renders the `role="alert"` cycle banner.
- Critical path: `view.critical` (filtered to kept ids) marks its nodes
  (`nodeCritical`, `data-critical="true"`), its `depends` edges between neighbours
  (`edgeCritical`) and adds `legendLineCritical` to the legend when non-empty.
- Inspector: the metadata comes from the picked node of `effectiveView()` (the
  layout node carries no agent, cost or estimate): agent, cost, cost of the
  branch and estimate, each only when present. A cost whose `priceKnown` is false
  shows the amount only when above 0, followed by `priceUnknown`.
- "Run now" is off unless the node is `ready`; above the actions the inspector
  names the open needs (`waits`) or that the task has no agent (`noAgent`).
- "Plan again" opens `ngx-decaf-harness-projects-replan` for the main task of the
  conversation's orchestration (node with no `parentId` and this `sessionId` that
  did not end); with none it is off.
- The export menu downloads `harness-graph-<date>.mmd` (Mermaid) or `.json`;
  `graphToMermaid` names nodes `t<index>` by position and escapes titles (`#`,
  `"`, `<`, `>`, backtick, line break).
- The canvas persists nothing and accepts no free-form input.

## data-testid contract

`graph-canvas`, `graph-canvas-viewport`, `graph-canvas-svg`,
`graph-canvas-legend`, `graph-canvas-cycle`, `graph-canvas-alert`,
`graph-canvas-state`, `graph-canvas-validate`, `graph-canvas-reload`,
`graph-canvas-help-toggle`, `graph-canvas-help`, `graph-canvas-focus-title`,
`graph-canvas-zoom`, `graph-canvas-zoom-out`, `graph-canvas-zoom-reset`,
`graph-canvas-zoom-in`, `graph-canvas-inspector` and
`graph-canvas-inspector-close`. The view adds `graph-view-bar`, `graph-filter`,
`graph-export`, `graph-export-menu` (rows `-mermaid` / `-json`), `graph-replan`,
`graph-approval`, `graph-canvas-retry`, `graph-canvas-actions`,
`graph-canvas-reason`, `graph-canvas-open`, `graph-canvas-run`,
`graph-canvas-agent`, `graph-canvas-cost`, `graph-canvas-tree-cost` and
`graph-canvas-estimate`. The node hooks stay as attributes: `data-graph-node`,
`data-status`, `data-priority` and `data-critical` (`true` on the critical path).
The legend lines expose `data-slot="legend-line"`, `data-slot="legend-line-dashed"`
and `data-slot="legend-line-critical"`; the node box exposes `data-state="picked"`
or `data-state="focused"`. The project-authored ids derive from `uid`:
`markerId()`, `helpId()` and `helpVisibleId()`. Runtime geometry uses `ngStyle`.

## Keyboard map

- `Space` picks a node (second `Space` releases it) under the `role="button"` node.
- `ArrowUp`/`ArrowDown` reorders a picked node inside its layer; on an unpicked
  node they move focus between layer siblings. Edge moves announce the edge.
- `ArrowLeft`/`ArrowRight` move focus to the nearest node of the previous/next layer.
- `Enter` drops the picked node.
- On the focusable viewport itself the arrows scroll by 48 px and `+`/`-` zoom.
- Every gesture updates the `aria-live="polite"` announcement.

## i18n

Graph drawing copy comes from `harness.graph.*` (`title`, `canvas`, `validate`,
`cycle`, `loading`, `empty`, `help`, `helpToggle`, `fullTitle`, `nodeLabel`,
`status.*`, `priority.*`, `legend.*`, `zoom.*`, `inspector.*`, `announce.*`) in
core i18n plus `harness.common.retry`. The view adds `harness.projects.graph.*`
(`view`, `show`, `empty`, `noResult`, `all`, `blocked`, `ready`, `done`,
`critical`, `open`, `run`, `waits`, `noAgent`, `agent`, `cost`, `treeCost`,
`priceUnknown`, `estimate`, `minutes`, `export`, `replan`) in
`plugins/projects/src/ui/i18n/{en,pt}.json`; the retry of the view alert is
`settings.retry`.

## Gotchas

- Do not regress the 13 px node-title floor: `theme.nodeTitle` carries
  `text-[length:calc(var(--dcf-font-size)*13/14)]`.
- Zoom steps are 0.25 within 100-250%, the auto-fit is capped at 150% and never
  shrinks below 100%, and the overall scale never exceeds 300%.
- The inspector collapses below 900 px through
  `max-[900px]:grid-cols-[minmax(0,1fr)]` on `theme.stageInspector`; the root pads
  to `p-2` below 480 px.
- Edge kinds render as `[attr.stroke-dasharray]` (`6 5` for `depends`, absent for
  solid `decomposes`); Tailwind has no stroke-dasharray utility, so never move
  the pattern back into CSS.
- The node accent and box records are keyed by `TaskStatus`/`TaskPriority`, so a
  new union member fails compilation until it gets a theme entry. Every record
  entry repeats the base classes it composes.
- No off-palette colour: the brand blue is `primary-*`, statuses use
  `success-*`/`primary-*`/`warning-*`/`error-*`/`gray-*`.
- Motion is covered by the global `a11y.scss` guard; do not add a component
  reduced-motion block.
- The view never filters away the line over the canvas: with no task for the
  filter it keeps the view bar and draws `noResult`.

## Spec

`graph-canvas.component.spec.ts`: 31 tests (states, edges, titles,
keyboard, zoom, cycle, actions of a ready node, filters, critical path, the view
map order, its filter, its start, PIN, own-graph read and export, axe) plus the
theme-contract walk (every slot and record entry through the DOM from the theme
constant), the `IDecafComponent` surface and the dark-palette test. Run:

```bash
npm run test:frontend -- '../../../plugins/projects/src/ui/components/graph-canvas/graph-canvas.component.spec.ts'
```
