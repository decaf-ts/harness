# HarnessBoardPage (`ngx-decaf-harness-board-page`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Task board page of the board plugin (`plugins/board/src/ui/components/harness-board-page`, entry
`@decaf-ts/harness-board/ui`). It renders a page toolbar (scope select, source intake, new task),
the workspace- or project-scoped kanban columns and a right-hand task drawer with the assignee,
route kind, subtask graph, activity timeline, budget and routing actions. The board hosts the
already-ported kanban entry (`ngx-decaf-kanban-board` with the `ngx-decaf-kanban-card` template)
by tag. Styling comes from `harnessBoardPageTheme` (`theme.ts`); the component implements
`IDecafComponent`, carries `@Dynamic()` and OnPush, and follows the media service's dark palette.
It follows the `Board` update item through `HARNESS_PAGE_UPDATES` and reads the board again when a
task changes, keeping the columns already on screen. The server owns transition validation, so a
rejected move surfaces as the `moveRejected` alert and the board reloads. Every action button is an
unstyled `ngx-decaf-button` (`(clickEvent)`), the drawer agent/workflow pickers and the scope
select are `ngx-decaf-select` controls labelled by linked `ngx-decaf-label` elements with
uid-derived ids, and the status/alert regions carry one explicit `aria-live`.

## Consumer API

```html
<ngx-decaf-harness-board-page
  [projectId]="projectId()"     <!-- string | null; default null; intake and workflow catalog scope -->
  [workspaceId]="workspaceId()" <!-- string | null; default null; workspace scope of the board -->
  [selectedTaskId]="task()"     <!-- string | null; default null; opens the drawer of that card -->
  [className]="extra"           <!-- appended to the root slot -->
  [enableDarkMode]="true"       <!-- follows NgxMediaService.isDarkModeSignal() when true -->
></ngx-decaf-harness-board-page>
```

Selector `ngx-decaf-harness-board-page`; **no outputs**. The page navigates through the router
instead (see below). It injects `HARNESS_PAGE_UPDATES` (from `@decaf-ts/harness-core/ui/common`)
and observes the `Board` item `all`.

| Member | Default | Contract |
| --- | --- | --- |
| `projectId` | `null` | Input; scopes the intake and the workflow catalog requests; the board reads it only when its scope is `project`. |
| `workspaceId` | `null` | Input; workspace the board reads when its scope is `workspace`. |
| `selectedTaskId` | `null` | Input; task whose drawer opens when set. |
| `scope` | `"workspace"` | Signal; `workspace` sends only `workspaceId` to `board()`, `project` sends only the project of the tasks shown (`knownProjectId`). |
| `knownProjectId` | `null` | Signal; while the scope is `workspace`, the project of the first task shown that has one (`null` when none does), reset to `null` when `workspaceId` changes; the scope select is drawn only when it is known. |
| `creating` | `false` | Signal; whether the new-task window (`ngx-decaf-harness-board-new-task`) is open. |
| `loading` | `false` | Signal; board request in flight. |
| `error` | `null` | Signal; board load failure (renders the error state with retry). |
| `actionError` | `null` | Signal; intake/new-task/transition/move failure (renders the action alert). |
| `busy` | `false` | Signal; a board write is in flight (disables the write controls). |
| `view` | `null` | Signal; the fetched `BoardView`. |
| `selectedId` | `null` | Signal; id of the task whose drawer is open. |
| `costRows` | `[]` | Signal; `HarnessCostRow[]` from `aiCostRows` (feature-detected). |
| `agentProfiles` | `[]` | Signal; agents offered by the drawer picker. |
| `workflows` | `[]` | Signal; workflows offered by the drawer picker. |
| `routingAgentId` | `''` | Signal; selected agent of the drawer. |
| `routingWorkflowId` | `''` | Signal; selected workflow of the drawer. |
| `routeBusy` | `false` | Signal; a route/unroute request is in flight. |
| `routeStatus` | `null` | Signal; success feedback of the last route action. |
| `routeError` | `null` | Signal; failure feedback of the last route action. |
| `sources` | Computed | Source descriptors of the board. |
| `columns` | Computed | Board columns. |
| `tasks` | Computed | Every task of every column. |
| `kanbanConfig` | Computed | Kanban id/title/status/columns config. |
| `selectedTask` | Computed | Task behind `selectedId`, or `null`. |
| `nextActions` | Computed | Drawer actions of the selected status: move to `todo`/`in_review`, `retry` on `blocked`, `approve` on `in_review`. |
| `canCancel` | Computed | Whether Cancel is offered (every status but `done` and `cancelled`). |
| `agentSelectOptions` | Computed | Drawer agent select options: `chooseAgent` placeholder plus each agent profile. |
| `scopeOptions` | Computed | Scope select options: `workspace` and `project`, by their `harness.board.scope.*` keys. |
| `scopeKnown` | Computed | Whether the scope select is offered (`knownProjectId` is set). |
| `workflowSelectOptions` | Computed | Drawer workflow select options: `chooseWorkflow` placeholder plus each workflow. |
| `uid` | Generated | `dcf-harness-board-page-<random>` instance id. |
| `locale` | `''` | Shared `IDecafComponent` locale model. |
| `refreshing` | `false` | Shared `IDecafComponent` refresh model. |
| `className` | `''` | Caller classes appended to the root theme slot. |
| `elementClass` | Computed | Root slot plus caller classes. |
| `enableDarkMode` | `true` | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

Public methods: `columnTitle`, `columnTitleFor`, `shortId`, `initials`, `priorityCode`,
`childTasks`, `subtaskProgress`, `cardMeta`, `relativeTime`, `formatTime`, `isRunning`,
`statusLabel`, `statusTone`, `statusGlyph`, `drawerChildren`, `costForTask`,
`tokenSummary`, `activityFor`, `needsText`, `waitingKey`, `waitingText`, `onScopePick`, `onCreated`, `reload`, `load`, `routeLabel`, `routeKind`,
`fieldId`, `valueOf`, `onAgentPick`, `onWorkflowPick`, `routeWithAgent`, `routeWithWorkflow`, `chatAboutTask`,
`openSession`, `clearRoute`, `newTask`, `intake`, `transition`, `runAction`, `askCancel`, `onMoved`,
`onMoveRejected`.

## Data flow

All reads and writes go through `HarnessUiApi`: `board(projectId, workspaceId)` (the scope picks
which one is sent), `aiCostRows()`, `agents()`, `workflows(projectId)` for the reads, and
`createTask`, `transitionTask`, `startTask`, `approveTask`, `retryTask`, `cancelTask`, `routeTask`, `unrouteTask`, `boardIntake` for the writes. Moving a task to `in_progress` (by drag or
button) asks `startTask` with the same approval question as `submitRoute`; `in_review` asks
`approveTask`, `blocked` asks `retryTask` with the same approval question as a start, and Cancel asks `confirmBoardCancel`
(`presentModalConfirm`) before `cancelTask`. Every write guards on `busy()`/`routeBusy()`, sets
its feedback signal and reloads the board on success. A card and the drawer show for whom a task
waits (`waiting.on`, or a waiting tool approval through `approvalWaiting`) with the
`harness.board.waiting.*` texts. `reload()` keeps the loading state off while a board is already on screen, so the
columns stay visible during a reload from the `Board` update item. The route selection syncs the
drawer pickers through an effect guarded by `lastRoutedSelectionId`. The page persists nothing
locally (no `localStorage`).

`newTask` opens the new-task window (`ngx-decaf-harness-board-new-task`) with the workspace and
the agent profiles; `onCreated` closes it and reads the board again. `chatAboutTask` routes the
task to `chat` and, like `openSession`, navigates to
`/workspace/<workspace>?sessionId=<id>` where the workspace is `task.workspaceId ?? workspaceId()`;
when neither exists it sets `routeError` to `harness.board.route.noWorkspace`.

## i18n keys

`harness.board.*` and `harness.common.*` are resolved through `DcfTranslatePipe` /
`TranslateService.instant`. The new keys (`harness.board.scope.*`, `harness.board.card.needs`,
`harness.board.route.noWorkspace`, `harness.board.view.board`) live in `plugins/board/src/ui/i18n`;
the older `harness.board.*` keys stay in the application catalogue.

## data-testid contract (do not regress)

Static: `board-page`, `board-new-task`, `board-alert`,
`board-alert-dismiss`, `board-retry`, `board-error`, `board-columns`,
`board-card-progress`, `board-drawer`, `board-drawer-close`, `board-drawer-assignee`,
`board-drawer-route-kind`, `board-drawer-graph`, `board-drawer-activity`,
`board-drawer-cost`, `board-drawer-agent-select`, `board-route-agent`,
`board-drawer-workflow-select`, `board-route-workflow`, `board-route-chat`,
`board-open-session`, `board-route-clear`, `board-route-status`, `board-route-error`,
`board-drawer-dismiss`, `board-scope`, `board-card-needs`, `board-card-waiting`,
`board-drawer-waiting`.

Dynamic: `board-intake-<sourceId>`, `board-card-<taskId>`, `board-action-<name>`
(`todo`, `in_progress`, `in_review`, `approve`, `retry`, `cancel`).

Card and drawer anatomy hooks stay as attributes: `data-slot` values `card-id`, `card-title`,
`avatar`, `card-assignee`, `status-pill`, `graph-node` and `cost-row` mark the card/drawer
elements; `data-priority` and `data-source` remain the priority/source attributes, and the
drawer route chip carries `data-route` with `data-testid="board-drawer-route-kind"`.

`board-alert` and `board-error` are additive hooks: they replace the old BEM-class
selectors of the story plays and the demo page spec.

## Gotchas

- **Kanban column widths live on the `board` slot.** The ported kanban column exposes no
  fixed width, so the page forces `flex/min-w/max-w` through
  `min-[641px]:[&_ngx-decaf-kanban-column]:*` arbitrary variants. Keep them when editing
  the theme; the horizontal scroll above 641 px depends on it.
- **The demo app page carries its own `board-page` testid** (`board.page.html`), so an
  app-level query must scope to the hosted component when it means the board's root.
- **No localStorage.** The board derives everything from `HarnessUiApi`; a drawer
  selection is in-memory state.
- **`board-alert` renders only while `actionError` is set**, and the selection-sync effect
  clears `routeStatus`/`routeError` when the selection changes; write feedback after the
  selection when a spec needs both.
- **Do not rename the `on*` handlers.** `onAgentPick`, `onWorkflowPick`, `onMoved` and
  `onMoveRejected` are the upstream contract names, even though new methods use the
  `handle*` prefix. `onAgentPick` and `onWorkflowPick` accept the library select event
  detail (`{ value }`) or a bare value and normalize it through `valueOf`.
- **Tone slots never stack over a neutral base colour (do not regress).** `priorityTone`,
  `sourceTone`, `pillTone`, `nodeTone` and `nodeIcon` entries are complete class sets and the
  template picks one (`tone || base`); `routeTone`/`tlTone` carry only the colour over a base
  stripped of that family. Concatenating a tone over a base that paints the same property leaves
  the winner to the compiled Tailwind order and the neutral base wins in both palettes (B1 review
  finding, 2026-12-16). The spec asserts the exclusivity through `expectToneExclusive`.
- **Palette only.** No off-palette hex and no `color-mix` literal; every colour class
  carries its `dark:` counterpart in `theme.ts`. Fill-based primary buttons keep
  `text-white` in light and `dark:text-gray-950` in dark, because the dark primary token is
  near-white; keep that pair on every primary fill.

## Spec

```bash
npm run test:fast -- --include='**/harness-board-page*.spec.ts'
```

`harness-board-page.component.spec.ts` proves the load/error/empty states, the toolbar
and intake writes, the `Board` update reload that keeps the columns, the scope select and the
workspace filter, the open-needs badge, the workspace navigation, the new-task window, the
transition flow, the card anatomy, the drawer routing actions
with their feedback, the move-rejected alert, the em-dash guards, every theme slot and
keyed record entry through the DOM, the `IDecafComponent` surface, the dark palette
reaction and WCAG A/AA.
