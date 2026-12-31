# HarnessWorkflowCanvas (`ngx-decaf-harness-workflow-canvas`)

Guide for LLM agents using this component. Read this before writing consumer code or touching the
component internals.

## What it is

The workflow editor page of the harness (`plugins/studio-workflows/src/ui/components/harness-workflow-canvas`, entry
`@decaf-ts/harness-studio-workflows/ui`). It loads the workflow list, the agent profiles and the
trigger state, edits one `WorkflowDocument` through the stage, the edge editor and the block
inspector, and drives validate/save/publish/run/resume/restore and the trigger switch against
`HarnessUiApi`. Styling comes from `harnessWorkflowCanvasTheme` (`theme.ts`); the component
implements `IDecafComponent`, carries `@Dynamic()` and OnPush, and follows the media service's
dark palette.

The body has three regions in order, stacked below `md` with the list first: `side`
(`data-testid="workflow-side"`: the `Workflows` list with its search filter and trigger kind, then
`Runs`), `canvas` (`workflow-canvas-region`: name field, project select (`workflow-project-select`,
"No project" plus every project of `HarnessUiApi.projects()`; Save sends `projectId`, `null`
when none is chosen), the bar with the meta line, the trigger
switch, held and `+ node` controls, stage, connections, validation and run) and `inspector`
(`workflow-inspector-region`, the block inspector). The header shows the workflow name (`h1`), the
mix badge, and, to the right, the versions button, New, Save, Validate, Run test and Publish last.
Run test starts the draft with the run input under the canvas; the start button no longer sits
beside the field. Errors are `ngx-decaf-alert color="danger"` with a `workflow-retry` button.

## Consumer API

```html
<ngx-decaf-harness-workflow-canvas />
```

The canvas has **no component-specific inputs and no outputs**: it reads the workflow list, agents,
triggers, runs and versions from `HarnessUiApi` and auto-selects the workflow to edit. It carries
only the shared `IDecafComponent` surface (`className`, `elementClass`, `uid`, `locale`,
`refreshing`, `enableDarkMode`).

Public signals: `loading`, `error`, `message`, `workflows`, `agents`, `projects`, `projectId`,
`selected`, `doc`, `name`,
`selectedNodeId`, `addMenuOpen`, `versions`, `versionsMenuOpen`, `triggers`, `waitingRuns`,
`triggerView`, `savingTrigger`, `boardColumns`, `boardSources`, `listsFailed`,
`runsTotal`, `listFilter`, `creating`, `validation`, `run`, `live`, `runs`, `runInput`, `starting`,
`cancelling`, `pausing`, `streaming`, `edgeFrom`, `edgeTo`, `edgeBranch`, `averages`, `zoom`. Computed: `mix`, `selectedNode`, `selectedAverage`, `selectedProblems`, `filteredAgents`, `shownAgents`, `moreAgents`, `lastRunBadge`, `savedAgoText`, `miniDrawing`, `miniVisible`, `miniFrame`, `canZoomIn`, `canZoomOut`, `zoomLabel`,
`stage`, `meta`, `liveRun`, `blocks`, `logEntries`, `status`, `isActive`, `canPause`, `canGoOn`, `canCancel`, `elapsedMs`,
`sortedVersions`, `latestVersion`, `draftOver`, `draftUnsaved`, `versionsKey`, `versionsParams`,
`versionItems`, `filteredWorkflows`, `noWorkflows`, `heldCount`, `heldRun`, `edgeFromOptions`,
`edgeToOptions`, `triggerSwitch`, `canToggleTrigger`, `hasPublished`, `selectedBlockResult`,
`projectOptions`, `selectedProjectName`, `capField`, `selectedFailureTarget`. Readonly array: `palette`,
`blockMenuItems`, `edgeBranchOptions`. Public methods:
`ngOnInit`, `ngOnDestroy`, `select`, `choose`, `reloadRuns`, `loadMoreRuns`, `openRun`,
`openHeldRun`, `restoreVersion`, `restoreFromMenu`, `retry`, `triggerKind`, `causeLabel`,
`formatTime`, `formatClock`, `formatDuration`, `durationOf`, `blockTokens`, `blockCost`,
`newWorkflow`, `addBlock`, `addBlockFromMenu`, `fieldId`, `valueOf`, `setEdgeBranch`, `setCapUsd`, `patchBlock`,
`removeBlock`, `addEdge`, `removeEdge`, `save`, `validate`, `publish`, `runWorkflow`, `pauseRun`,
`cancelRun`, `resume`, `statusText`, `toggleTrigger`, `saveTriggerLimits`, `nodeTriggerText`, `refreshBox`, `handleStageScroll`, `chooseNode`, `zoomIn`, `zoomOut`, `resetZoom`, `fit`, `handleStageKey`, `handleMiniPoint`, `usualTokens`, `usualCost`, `agentInitials`, `openAgents`.

## Auto-selection order and address

On load the canvas reads the route `workflowId` param, then the id remembered in local storage,
then the first saved workflow, and selects the first match through `select()`. The id is written to
`localStorage` under `decaf.harness.workflow.last` behind `try`/`catch` guards, so restricted
browsing contexts still select. `ngOnInit` follows the route `paramMap`: a new id that is not the
selected one sets `requestedId` and loads the workflows again. `choose(workflow)` calls `select`
then puts `/studio/workflows/<id>` in the address with `replaceUrl: true`; `save` does the same when
it created a workflow. An address of no workflow resets the editor and shows
`harness.workflow.error.notFound`.

## List, triggers, runs and versions

- The left list filters by name (`listFilter`); a filter with no result shows `list.none`. Each chip
  shows the workflow name and its trigger kind (`trigger.kind.<kind>`, `manual` when unknown).
- `workflowTriggers()` is read at start and at each `WORKFLOWS_UPDATES` item `all`. When
  `waitingRuns` is not empty the bar shows `workflow-held` with the count and `held`; a click opens
  the oldest waiting run: its workflow is chosen (the address follows) and `openRun` opens it at
  its gate.
- Runs are read through `workflowRunsPage(id, 1)`; `loadMoreRuns` reads the next page and joins it
  by id (`runs.more` shows `{shown} of {total}` while more remain). At each update the first page is
  read again and joined by id with the rows already loaded. Each row shows its id, a `runs.test`
  badge when `draft` is true, status, clock time, cost and duration, and `cause.text` or
  `cause.<kind>`.
- The versions button shows `versions.never`, `versions.published` or `versions.draft` (draft
  differs from the newest published document). Its menu (`versions.menu`) lists the published
  versions newest first (`versions.row`), the published revision checked. Row labels are rebuilt
  when the active language or catalogue changes (`onLangChange`/`onDefaultLangChange`/`onTranslationChange`). Choosing one asks
  through `HARNESS_WORKFLOW_CONFIRM` (`presentModalConfirm`, `versions.question`) when the draft is
  unsaved or differs from the newest published version, calls `restoreWorkflowVersion`, reads the
  workflow again and reports `versions.restored`.
- The `+ node` menu lists the nine `BLOCK_PALETTE` entries in order plus one row after `agent`
  (`agent-cards`, text `toolbar.addCards`) that adds an `agent` block with that label and
  `config: { makesCards: true }`; the other rows add the chosen kind; a trigger block becomes the
  entry when the document has none. The stage node footer shows the model and the output limit
  (`node-model`, `node-max-out` with `stage.maxOut { n }`, `maxOutText` as `2k`/`500`) when the
  block has no cost yet, `stage.makesCards` in `data-slot="node-makes-cards"` for an agent with
  `config.makesCards === true`, and `stage.form` in `data-slot="node-form"` when an `llm`/`agent`
  block has a text `config.schema` (`hasForm`; the form words it may hold are in the inspector
  README).
  `HarnessBlockPalette` stays exported from `src/ui/undrawn/` and is drawn by nobody.
- **Trigger on the page.** `workflowTrigger(id)` is read when a workflow is selected and again at
  each `WORKFLOWS_UPDATES` (`all`) and after Publish (`select(fresh)`). When the trigger is not
  `manual`, the bar shows `workflow-trigger-switch` (`ngx-decaf-checkbox [switcher]="true"`,
  label `trigger.switch`, checked from `on`, disabled while the workflow was never published or a
  save is in flight) and `workflow-trigger-badge` (`trigger.paused` warning, `trigger.on` success,
  `trigger.off` light). A toggle sends `setWorkflowTrigger(id, { on, atOnce, perHour })`; a `401`
  opens the shared approval question (`workflow-approval`) and repeats the same body with the
  chosen credential; any other failure lands in `workflow-alert`. Limits changed in the inspector
  emit `limits` and take the same path keeping `on`. The trigger block on the stage shows its
  sentence in `node-says` (`nodeTriggerText`, from `triggerSentence` of `block-mix.ts`).
- When the first block (`kind === "trigger"`) is selected, the canvas reads `boardColumns(projectId)`
  and `boardSourceSettings(projectId)` once per workflow/project and feeds them to the inspector as
  `columns`/`sources`; a failure of either clears both and sets `listsFailed`, which the inspector
  reports with `trigger.listsFailed`. Switching workflow or resetting clears the trigger view, lists
  and flags.
- The inspector's `openRun` output calls `openRun(runId)`, opening the run an event started.
Under the output of a block in the run detail, the cards it made are drawn as one
`ngx-decaf-button type="button" fill="clear" size="small"` per card (`workflow-card-<id>`, first
10, `workflow-cards-more` with `run.moreCards { n }` beyond that) inside `workflow-cards-<nodeId>`;
a click (`openCard`) navigates to `/orchestration?task=<id>`. With the board plugin off
(`isPluginActive("board")`) the group is not drawn, while the cards are made all the same.
- A `command` node shows its command cut to one line in the stage node footer (`nodeCommand`), in
  `nodeIo`. The inspector receives `result` (the selected block's result of the open run,
  `selectedBlockResult`) and `projectName` (the selected project's name, `selectedProjectName`);
  a projects read that fails leaves an empty list and the open workflow's project still in the
  select. It also receives `formProblem` (`selectedFormProblem`): the `answer.form` validation
  issue of the selected block, shown under the answer form.

## Run lifecycle

`runWorkflow()` posts `{ input, wait: false }` (the draft), seeds the live state from the returned
run and follows the `WorkflowRun` item through `HARNESS_PAGE_UPDATES` when the run is not terminal.
At each `changed()` it reads `GET /workflows/runs/:id/events?after=<lastSeq>` and applies the events
that waited meanwhile; `applyWorkflowRunEvent` ignores what it already has. A failed read shows its
reason and tries again, a refusal ends the follow, and a terminal status stops the ticker and
streaming and reconciles against `workflowRun`; a run at a human gate goes on. `pauseRun()` calls
`pauseWorkflowRun`, keeps the Pause button disabled with `run.pausing` until the block at work
ends, and lands in `workflow-alert` on refusal; a run status `paused` draws Go on (`resume()` with
no decision, `resumeWorkflowRun(runId)`) and the state text `run.paused`. `cancelRun()` calls
`cancelWorkflowRun` and reconciles (also for a paused run); `resume(decision, nodeId)` follows the
run again and calls `resumeWorkflowRun(runId, decision, nodeId)` for a gate,
`resumeWorkflowRun(runId)` for a paused run; a refusal shows its reason in `workflow-alert` and
reads the run again (`reconcileRun`); `openRun(id)` loads a recorded run and follows it, the first
read replaying its event history. Each gate of `pendingNodeIds` draws its own group
(`workflow-run-pending-<id>`, label of the block) with one button per option
(`workflow-run-resume-<id>-<option>`), also while other paths of the run go on, and none while
the run is `paused` (Go on resumes it); the stage marks every gate that waits as held. A gate of
`run.gates` adds its time and approvals: with a due time, a `light` `ngx-decaf-badge`
(`workflow-gate-due-<id>`, `run.gateDue` with the time left) or, once late, a `warning` one
(`workflow-gate-late-<id>`, `run.gateLate` with the time since due); with 2 or more approvals,
`workflow-gate-approvals-<id>` (`run.gateApprovals` with `{ done, needed, names }`). The time
left comes from `Date.now()` when the template reads it, at each run read and run event, with no
timer of its own. When the viewer already approved (`gate.mine`) every approving option is
disabled and `workflow-gate-mine-<id>` (`run.gateMine`) says to approve on another device; a
refusal (409) keeps its reason in `workflow-alert` and re-reads the run. A gate block on the stage
shows its deadline (`stage.deadline` with `{ n }`, `data-slot="node-deadline"`) at the left and
its approval count (`stage.approvals`, `data-slot="node-approvals"`) only when 2 or more. Events for
another run
are ignored. Validation draws `warnings` (`validation.warnings`, list
`workflow-validation-warnings`) after the issues without blocking Publish.

## API calls

`workflows`, `agents`, `projects`, `workflow`, `createWorkflow`, `updateWorkflow`, `validateWorkflowDocument`,
`publishWorkflow`, `workflowVersions`, `restoreWorkflowVersion`, `workflowRunsPage`, `workflowRun`,
`workflowRunEvents`, `workflowTriggers`, `workflowTrigger`, `setWorkflowTrigger`, `boardColumns`,
`boardSourceSettings`, `runWorkflow`, `pauseWorkflowRun`, `cancelWorkflowRun` and
`resumeWorkflowRun`, with the request bodies the component declares. The canvas never fetches
directly; the `HarnessUiApi` token supplies the client, and `HARNESS_PAGE_UPDATES` the updates
entry. `HARNESS_WORKFLOW_CONFIRM` (`confirm.ts`) is the restore question, overridden in tests.
`setWorkflowTrigger` rides the same approval flow as `runWorkflow` (`DcfHarnessApprovalService`),
carrying the pin/token headers only when present.

## i18n

Every rendered label resolves through `DcfTranslatePipe` under the `harness.workflow.*` namespace
(title, badge, meta, action, field, stage, edges, validation, run, runs, list, versions, cause,
trigger.*, held, error), including `toolbar.addCards`, `stage.makesCards`, `stage.deadline`,
`stage.approvals`, `run.cards`/`run.moreCards`, `run.pause`/`run.pausing`/`run.goOn`/`run.paused`,
`run.gateDue`/`run.gateLate`/`run.gateApprovals`/`run.gateMine` and
`validation.warnings`. The keys live in `src/frontend/src/assets/i18n/{en,pt}.json`.

## data-testid contract

- Static: `studio-workflows-page`, `workflow-heading`, `workflow-side`, `workflow-list`,
  `workflow-list-filter`, `workflow-list-none`, `workflow-canvas-region`, `workflow-inspector-region`,
  `workflow-versions-button`, `workflow-new`, `workflow-save`, `workflow-validate`,
  `workflow-run-start`, `workflow-publish`, `workflow-retry`, `workflow-canvas-bar`,
  `workflow-meta`, `workflow-meta-cap`, `workflow-cap-input`, `workflow-held`, `workflow-add-block`,
  `workflow-empty`, `workflow-empty-new`, `workflow-stage-scroll-hint`, `workflow-add-edge`,
  `workflow-run-input`, `workflow-run-pause`, `workflow-run-go-on`, `workflow-run-cancel`, `workflow-run-live`, `workflow-runs`,
  `workflow-runs-reload`, `workflow-runs-empty`, `workflow-runs-more`, `workflow-run-detail`,
  `workflow-run-id`, `workflow-run-status`, `workflow-run-elapsed`, `workflow-run-total`,
  `workflow-run-error`, `workflow-run-cap-unknown`, `workflow-run-blocks`, `workflow-run-logs`,
  `workflow-mix`, `workflow-name-input`, `workflow-alert`, `workflow-status`, `workflow-validation`, `workflow-validation-warnings`,
  `workflow-stage-scroll`, `workflow-stage-legend`, `workflow-edges`, `workflow-remove-edge`,
  `workflow-node-selected`, `workflow-trigger-switch`, `workflow-trigger-badge`.
- Dynamic: `workflow-run-<id>`, `workflow-run-pending-<gateId>`, `workflow-run-resume-<gateId>-<option>`, `workflow-block-<nodeId>`,
  `workflow-log-entry-<seq>`, `workflow-log-<nodeId>`, `workflow-log-output-<nodeId>`,
  `workflow-log-error-<nodeId>`, `workflow-node-<id>`, `workflow-chip-<id>`,
  `workflow-edge-<index>`, `workflow-block-attempts-<nodeId>`, `workflow-run-test-badge`, `workflow-versions-<revision>`,
  `workflow-add-block-menu-<kind>`, `workflow-gate-due-<gateId>`, `workflow-gate-late-<gateId>`,
  `workflow-gate-approvals-<gateId>`, `workflow-gate-mine-<gateId>`.

The menu rows are the buttons themselves: query `[data-testid="workflow-add-block-menu-<kind>"]`
(the row also carries `data-row`). Query node cards with `li[data-testid^="workflow-node-"]`: the
selected badge carries `data-testid="workflow-node-selected"`. The selected workflow chip carries
`data-selected="true"`; node cards expose `data-state` (`selected` / `held`) plus `data-block-kind`
and `data-tone`; node anatomy uses `data-slot` values `node-kind`, `node-status`, `node-gate`,
`node-io`, `node-says`, `node-deadline`, `node-approvals`, `port-in` and `port-out`; the legend swatches use `data-slot="swatch"`, the mix badge
`data-slot="badge"`, the run chip id `data-slot="run-chip-id"`, the run cause
`data-slot="run-chip-cause"` and error log lines `data-slot="log-line-error"`.

## Gotchas

- **Do not regress the stage accessibility contract.** The stage region keeps `role="region"` and
  `tabindex="0"`; nodes are `li[role="button"]` with `aria-pressed` and Enter/Space activation; the
  node list is `role="presentation"`; the error state is `ngx-decaf-alert` (`workflow-alert`) with
  `role="alert"`, the live indicator `role="status"` with `aria-live="polite"`, the gate
  `role="group"` and the page `aria-busy`. The filter is a `ngx-decaf-input type="search"` with
  `harnessInnerAria`; no dropdown selects a node, the stage cards are the keyboard controls.
- **No workflow yet** shows `ngx-decaf-harness-settings-empty` inside `ngx-decaf-harness-settings-card`
  (`workflow-empty`, texts `list.empty` / `list.emptyHint`) with the New button (`workflow-empty-new`);
  the library `ngx-decaf-empty-state` is refused there by `settings-empty-state.test.ts`. New from
  the header shows the editor of an unsaved default document (`creating`).
- **Library controls own the inner native element.** The edge `ngx-decaf-select` hosts expose the
  comboboxes and options; the name/run/filter `ngx-decaf-input` hosts expose the inner inputs;
  `workflow-run-start` carries `aria-busy` on the inner button through `harnessInnerAria`. Only
  the root keeps a non-BEM `dcf-harness-workflow-canvas` hook.
- **The document is cloned before editing** (`clone()`), so inspector and edge edits never mutate
  the selected workflow row in place.
- **An empty branch omits `branch`** from the appended edge; `removeBlock` also removes every edge
  that referenced the removed node.
- **Edge branch `failed`** is the third option of the edge branch select (`edges.failed`); its wire
  uses `theme.wire.failed`, the classes of `false`.
- **The run cap is `doc().capUsd`.** The bar field `workflow-cap-input` (`ngx-decaf-input
  type="number"`, label `field.cap`) writes it through `setCapUsd` (empty removes the key);
  `capField` reads `doc().capUsd`, else the legacy `variables.cap`/`perRunCap`/`budgetCap` or the sum
  of the node config caps, and `save()` writes that legacy value into `capUsd` when present. A
  document with a value out of range shows the `limits.capUsd` validation issue. The cap is asked
  before each try: with n paths at work the run may pass it by one call of each path.
- **The try badge and the unknown price.** In the run block table a block with `attempts >= 2`
  shows `ngx-decaf-badge color="light" size="small"` (`workflow-block-attempts-<nodeId>`,
  `run.attempts { n }`); a run with `capUnknown` shows the warning `ngx-decaf-alert`
  (`workflow-run-cap-unknown`, `run.capUnknown`) in the run detail. The inspector receives
  `failureTarget` = the label or id of the block the selected block's `failed` edge leads to.
- **The `.scss` holds only the `:host` layout block**; the narrow layout comes from the `md:` grid
  of `theme.body`. The per-block cost table stays native (sr-only caption, column `scope`).
- **The selected node's kind tag uses `theme.nodeKindActive`**; the muted `theme.nodeKind` falls
  below 4.5:1 on the selected tint and stays for unselected nodes.
- **The trigger switch stays off the bar for `manual` triggers and is disabled until the workflow
  has a published version** (`canToggleTrigger`); never enable it on an unpublished draft just
  because the server would refuse it. A `401` of `setWorkflowTrigger` must go through
  `approval.request` and repeat the same `{ on, atOnce, perHour }`; a non-`401` failure belongs in
  the `workflow-alert` area, never swallowed.
- **Trigger lists are read only when the trigger block is selected, with `forkJoin`, and failures
  leave both lists empty with `listsFailed` true** so the inspector keeps the values named by the
  document and says the lists could not be read.
- **Gate time comes from `run.gates`, never from a timer of the gate.** `gateLeft` and
  `gateLateFor` format `due - Date.now()` / `Date.now() - due` when the template reads them (at
  each run read and event); the existing ticker only drives `elapsedMs`. `mine` is computed by
  the server for the viewer; the canvas never compares approver ids. Refusal options stay enabled
  when `mine` is true — only the approving options are disabled.

## Spec and gates

Scoped run:

```bash
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts' 'src/app/guards/*.spec.ts'
```

The spec proves the auto-selection guards, the address changes and not-found state, the page map in
order (header, list, bar, canvas, inspector), the nine kinds from the `+ node` menu, the runs with
their causes and pages, the held runs, the versions menu and restore question, the empty state, the
document mutations, validation, save/publish, the run lifecycle, the history replay, the trigger
switch (one PUT, publish-first notice, 401 approval retry, re-read on `WORKFLOWS_UPDATES`, paused
badge/note, trigger events paged by `moreEvent` and opening their run), every theme slot and record
entry through the DOM, and the dark palette reaction.


## Zoom, small map, usual cost and the left column

- **Zoom.** `zoom` signal, ladder `0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2` (`stepZoom`/`fitZoom` of `workflow-stage.ts`); the stage `[ngStyle]` carries `width`, `height` and `zoom` (CSS `zoom`; the scroll box keeps its size). The legend line has the zoom group (`role="group"`, `theme.zoom`): `workflow-zoom-out` (−), `workflow-zoom-reset` (percentage, back to 100%) and `workflow-zoom-in` (+), disabled at the ladder ends (`canZoomOut`/`canZoomIn`). The bar has `workflow-fit` (`zoom.fit`, outline small, last on the right). Zoom buttons and `+`/`-` keep the point in the middle of the box (`afterNextRender` sets `scrollLeft`/`scrollTop`); `0`/Fit sets `fitZoom` and scrolls to 0. A workflow opened starts at 100% or at `fitZoom` when the stage at 100% is wider or higher than the box (`startView`). Keyboard on the box (`workflow-stage-scroll`): `+`/`=`, `-`/`_`, `0`, arrows scroll by 48; Ctrl/Cmd combinations are left to the browser. A block added or chosen (`chooseNode`) outside the visible box is scrolled into view.
- **Small map.** `[data-testid="workflow-mini"]` is `ngx-decaf-harness-run-graph-mini` with `theme.mini`, `[drawing]="miniDrawing()"` (`miniOf(stage)` in `workflow-stage.ts`), `[plain]="true"`, `[frame]="miniFrame()"`, `[marked]="selectedNodeId()"`, `(pointEvent)="handleMiniPoint($event)"`, `aria-hidden="true"` and no focus; it lives inside the relative `workflow-stage-box` that holds only the scroll. The frame follows scroll and zoom (`miniMappingOf(stage)`), a click or drag centers the box at that point, and it is drawn only when the stage at 100% is wider or higher than the box (whatever the zoom now) and there is more than one block; `theme.mini` hides it under `md` (`hidden md:block`).
- **Usual cost and tokens.** `averages` is read by `workflowAverages(id)` when a workflow is chosen and again when one if its runs ends (reconcile); a failed read hides only that part. With no live run open, each node footer shows `stage.usualTokens` (`~{n} tokens`, left, `2.1k`) and `stage.usualCost` (`~{amount}`, right, `$0.004`) from the block average.
- **Agents, last run, saved and note.** Left column, between the filter and the workflows: `workflow-agents` (`list.agents`) lists up to five `filteredAgents` kept by `listFilter` (`workflow-agent-<id>`: initials, name, description cut in one line), then `workflow-agents-more` (`list.moreAgents`) when there are more; both navigate to `/settings/agents`. No agent hides the section and its title. The bar shows `workflow-last-run`, a `size="small"` badge of the newest run (`lastRun.succeeded` success, `lastRun.failed` error, `lastRun.other { state }` light), before the held button. `workflow-saved-ago` (`savedAgo { time }`, `12s`/`2m`/`3h`/`1d` from `updatedAt`) sits beside the versions button. The left column ends with `workflow-note`, `note.models` when the mix has an LLM block else `note.commands` (`theme.toolbarHint`).
- **Inspector.** Receives `[average]="selectedAverage()"` and `[problems]="selectedProblems()"` (validation issues with the selected `nodeId`).
