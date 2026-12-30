# HarnessWorkflowCanvas (`ngx-decaf-harness-workflow-canvas`)

Guide for LLM agents using this component. Read this before writing consumer code or touching the
component internals.

## What it is

The workflow editor canvas of the harness workspace (`plugins/studio-workflows/src/ui/components/harness-workflow-canvas`, entry
`@decaf-ts/harness-studio-workflows/ui`). It loads the workflow list and the agent profiles, edits one
`WorkflowDocument` through the block palette, the stage, the edge editor and the block inspector,
and drives validate/save/publish/run/resume against `HarnessUiApi`. Styling comes from
`harnessWorkflowCanvasTheme` (`theme.ts`); the component implements `IDecafComponent`, carries
`@Dynamic()` and OnPush, and follows the media service's dark palette. The page has three regions
in order: `side` (workflow chips and the recorded runs, `data-testid="workflow-side"`), `canvas`
(the palette over the editor, `data-testid="workflow-canvas-region"`) and `inspector` (the block
inspector, `data-testid="workflow-inspector-region"`); under `lg` they stack in that order. Header
actions are `ngx-decaf-button` (`fill="outline" size="small"`, Publish `color="primary" size="small"`)
and errors render through `ngx-decaf-alert color="danger"`. Other action buttons and chips are
unstyled `ngx-decaf-button` hosts (`(clickEvent)`), the name/run fields are `ngx-decaf-input`
with linked `ngx-decaf-label` elements, the toolbar and edge pickers are `ngx-decaf-select`
controls with uid-derived ids, and runtime stage geometry uses `ngStyle`.

## Consumer API

```html
<ngx-decaf-harness-workflow-canvas />
```

The canvas has **no component-specific inputs and no outputs**: it reads the workflow list and
agents from `HarnessUiApi` and auto-selects the workflow to edit. It carries only the shared
`IDecafComponent` surface.

| Member | Default | Contract |
| --- | --- | --- |
| `className` | `''` | Caller classes appended to the root theme slot. |
| `elementClass` | Computed | Root slot plus caller classes; bound on the rendered `<section>`. |
| `uid` | Generated | Unique instance id (`dcf-harness-workflow-canvas-*`). |
| `locale` | `''` | Shared `IDecafComponent` locale model. |
| `refreshing` | `false` | Shared `IDecafComponent` refresh model. |
| `enableDarkMode` | `true` | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from `NgxMediaService.isDarkModeSignal()`. |

Public signals: `loading`, `error`, `message`, `workflows`, `agents`, `selected`, `doc`, `name`,
`selectedNodeId`, `addBlockKind`, `palette`, `validation`, `run`, `live`, `runs`, `runInput`,
`starting`, `cancelling`, `streaming`, `edgeFrom`, `edgeTo`, `edgeBranch`. Plain readonly array:
`edgeBranchOptions`. Computeds: `mix`, `selectedNode`, `stage`, `meta`, `liveRun`, `blocks`,
`logEntries`, `status`, `isActive`, `canCancel`, `elapsedMs`, `addBlockOptions`,
`nodeSelectOptions`, `edgeFromOptions`, `edgeToOptions`. Public methods: `ngOnInit`, `ngOnDestroy`, `select`, `choose`, `reloadRuns`,
`openRun`, `formatTime`, `formatDuration`, `durationOf`, `blockTokens`, `blockCost`, `newWorkflow`,
`addBlock`, `addSelectedBlock`, `fieldId`, `valueOf`, `setAddBlockKind`, `setEdgeBranch`,
`selectNodeById`, `patchBlock`, `removeBlock`, `addEdge`,
`removeEdge`, `save`, `validate`, `publish`, `runWorkflow`, `cancelRun`, `resume`.

## Auto-selection order and address

On load the canvas reads the route `workflowId` param, then the id remembered in local storage,
then the first saved workflow, and selects the first match through `select()`. The id is written to
`localStorage` under `decaf.harness.workflow.last` behind `try`/`catch` guards, so restricted
browsing contexts still select. Because guards run before resolvers, a lazy route cannot hand the
canvas a resolved model; the canvas reads the raw param.

`ngOnInit` follows the route `paramMap`: a new id that is not the selected one sets `requestedId`
and loads the workflows again; the id of the selected one or no id does nothing. `select` sets
`requestedId` to its workflow id and `newWorkflow` clears it; `loadWorkflows` prefers it. Choosing
a workflow from the list calls `choose(workflow)` (`select`, then `openAddress(id)`, navigating to
`/studio/workflows/<id>` with `replaceUrl: true` unless the snapshot already has that id); `save`
does the same when it created a workflow. The automatic first choice, `publish` and `newWorkflow`
do not touch the address. An address of no workflow resets the editor to an empty document and
shows `harness.workflow.error.notFound`.

## Run lifecycle

`runWorkflow()` posts `{ input, wait: false }`, seeds the live state from the returned run and
follows the `WorkflowRun` item through `HARNESS_PAGE_UPDATES` when the run is not terminal. At each
`changed()` it reads `GET /workflows/runs/:id/events?after=<lastSeq>` and applies the events that
waited meanwhile; `applyWorkflowRunEvent` ignores what it already has. A failed read shows its
reason and tries again, a refusal ends the follow, and a terminal status stops the ticker and
streaming and reconciles against `workflowRun`; a run at a human gate goes on. `cancelRun()` calls
`cancelWorkflowRun` and reconciles; `resume(decision)` follows the run again and calls
`resumeWorkflowRun`; `openRun(id)` loads a recorded run and follows it, the first read replaying
its event history. Events for another run are ignored.

## API calls

`workflows`, `agents`, `workflow`, `createWorkflow`, `updateWorkflow`, `validateWorkflowDocument`,
`publishWorkflow`, `workflowRuns`, `workflowRun`, `workflowRunEvents`, `runWorkflow`,
`cancelWorkflowRun` and `resumeWorkflowRun`, with the request bodies the component declares. The
canvas never fetches directly; the `HarnessUiApi` token supplies the client, and
`HARNESS_PAGE_UPDATES` the updates entry.

## i18n

Every rendered label resolves through `DcfTranslatePipe` under the `harness.workflow.*` namespace
(62 keys: title, badge, meta, action, field, toolbar, stage, edges, validation, run and runs).
The keys already exist in `src/lib/i18n/data/{en,pt}.json`; this component adds none.

## data-testid contract

- Static: `studio-workflows-page`, `workflow-side`, `workflow-canvas-region`, `workflow-inspector-region`, `workflow-meta`, `workflow-meta-cap`, `workflow-new`,
  `workflow-save`, `workflow-validate`, `workflow-publish`, `workflow-canvas-toolbar`,
  `workflow-add-block-kind`, `workflow-add-block`, `workflow-select-node`, `workflow-canvas-hint`,
  `workflow-stage-scroll-hint`, `workflow-add-edge`, `workflow-run-input`, `workflow-run-start`,
  `workflow-run-cancel`, `workflow-run-live`, `workflow-runs`, `workflow-runs-reload`,
  `workflow-runs-empty`, `workflow-run-detail`, `workflow-run-id`, `workflow-run-status`,
  `workflow-run-elapsed`, `workflow-run-total`, `workflow-run-pending`, `workflow-run-error`,
  `workflow-run-blocks`, `workflow-run-logs`, `workflow-mix`, `workflow-name-input`,
  `workflow-alert`, `workflow-status`, `workflow-validation`, `workflow-stage-scroll`,
  `workflow-stage-legend`, `workflow-edges`, `workflow-remove-edge`, `workflow-node-selected`.
- Dynamic: `workflow-run-<id>`, `workflow-run-resume-<option>`, `workflow-block-<nodeId>`,
  `workflow-log-entry-<seq>`, `workflow-log-<nodeId>`, `workflow-log-output-<nodeId>`,
  `workflow-log-error-<nodeId>`, `workflow-node-<id>`, `workflow-chip-<id>`,
  `workflow-edge-<index>`.

Query node cards with `li[data-testid^="workflow-node-"]`: the selected badge carries
`data-testid="workflow-node-selected"`, so a bare `[data-testid^="workflow-node-"]` also matches it.
The selected workflow chip carries `data-selected="true"`; node cards expose `data-state`
(`selected` / `held`) plus `data-block-kind` and `data-tone`; node anatomy uses `data-slot`
values `node-kind`, `node-status`, `node-gate`, `node-io`, `port-in` and `port-out`; the legend
swatches use `data-slot="swatch"`, the mix badge `data-slot="badge"`, the run chip id
`data-slot="run-chip-id"` and error log lines `data-slot="log-line-error"`.

## Gotchas

- **Do not regress the stage accessibility contract.** The stage region keeps `role="region"` and
  `tabindex="0"`; nodes are `li[role="button"]` with `aria-pressed` and Enter/Space activation; the
  node list is `role="presentation"` (interactive `li` children would fail axe
  `aria-required-children` under `role="list"`); the error state is `ngx-decaf-alert` (`workflow-alert`)
  with `role="alert"` on its inner block, the live indicator `role="status"` with `aria-live="polite"`, the gate
  `role="group"` and the page `aria-busy`. Headings run `h1` (page) -> `h2` (edges, run) -> `h3`
  (recorded runs, logs). The per-block cost table stays native (flagged: rich per-row active state
  and status pills do not fit the model-driven `ngx-decaf-table`) with a sr-only caption and
  column `scope`.
- **Library controls own the inner native element.** The toolbar/edge `ngx-decaf-select` hosts
  expose the comboboxes and options; the name/run `ngx-decaf-input` hosts expose the inner inputs;
  `workflow-run-start` carries `aria-busy` on the inner button through `harnessInnerAria`. Only
  the root keeps a non-BEM `dcf-harness-workflow-canvas` hook.
- **The document is cloned before editing** (`clone()`), so palette, inspector and edge edits never
  mutate the selected workflow row in place.
- **An empty branch omits `branch`** from the appended edge; `removeBlock` also removes every edge
  that referenced the removed node.
- **`state[data-status]`, `node[data-tone]` and the log-entry `data-event` attributes are now
  style-only markers** — the colours come from the keyed `theme.ts` records selected in the
  template, not from `.scss` attribute rules.
- **The `.scss` holds only the `:host` layout block**; there is no component class rule, media
  query or keyframes. The pulse is `animate-pulse` and the narrow layout comes from the `lg:` grid
  of `theme.body`.
- **The selected node's kind tag uses `theme.nodeKindActive`** (full-contrast ink in dark mode);
  the muted `theme.nodeKind` falls below 4.5:1 on the selected tint and stays for unselected nodes.

## Spec and gates

Scoped run:

```bash
npm run test:fast -- --include='**/harness-workflow-canvas*.spec.ts' --include='**/workflow/i18n.spec.ts'
```

The spec (`harness-workflow-canvas.component.spec.ts`) proves the auto-selection guards, the
address changes and not-found state, the nine block kinds, the three regions in order at wide and
narrow sizes, the toolbar/palette node gestures, the document mutations, validation, save/publish,
the run lifecycle, the history replay, every theme slot and record entry through the DOM, and the
dark palette reaction.
