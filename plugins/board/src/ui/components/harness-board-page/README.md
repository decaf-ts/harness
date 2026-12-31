# HarnessBoardPage (`ngx-decaf-harness-board-page`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Task board page of the board plugin (`plugins/board/src/ui/components/harness-board-page`, entry
`@decaf-ts/harness-board/ui`). It renders a page bar (title, scope chip, agent and source filters,
the cost of today, one Sync button for each source and New task), the workspace- or
project-scoped kanban columns and a right-hand task drawer with, in the order of its map: head
(identifier, priority, state, close), title, meta, why it waits or was stopped, description,
criteria, assigned agent (with who is above and a live badge while it runs), the agent/workflow
pickers of a card with no team, subtask graph, what changed, checks and reviews, the run of its
workflow when the card has `workflowId` and `runId` (`board-drawer-workflow`: state and one block
badge per `results` entry with kind, status and cost when any; read once with the thread, never on a
timer; a failed read draws no blocks), the pull request section (`board-drawer-pull-request`, only
when the task has `pullRequest`, right after "What changed" and before the evidence), the activity
thread by page, tokens/cost/cap with the rounds,
the message to the agent and the actions (menu, Open conversation, Open the workflow
`board-action-workflow` — only while plugin `studio.workflows` is active, navigating to
`/studio/workflows/<workflowId>` — and the main button last). A task of a workflow has no Stop
the agent action; the server refuses it too. A card also shows the one line of `taskReason` under its
meta line (`board-card-reason`). The second budget block and the Close button at the foot are
gone: the head carries Close. The agent and source filters act on the
cards in the browser only. The bar, filters, card badges, progress, action alert, failure alert
and clear-filters state are the kit pieces (`ngx-decaf-select`, `ngx-decaf-badge`,
`ngx-decaf-button`, `ngx-decaf-progress`, `ngx-decaf-alert`, `ngx-decaf-harness-settings-card`
with `ngx-decaf-harness-settings-empty`); the board itself hosts the already-ported kanban entry
(`ngx-decaf-kanban-board` with the `ngx-decaf-kanban-card` template) by tag. Styling comes from
`harnessBoardPageTheme` (`theme.ts`); the component implements `IDecafComponent`, carries
`@Dynamic()` and OnPush, and follows the media service's dark palette. It follows the `Board`
update item through `HARNESS_PAGE_UPDATES` and reads the board again when a task changes, keeping
the columns already on screen. The page draws every column the server answers, in its order, and
draws each card in the column the server put it in (`columnOfTask`), also when two columns hold
one status. A column of `origin: "core"` reads its title from the `harness.board.column.<id>` key
(falling back to the server title); any other column gives the title of the answer to
`translate.instant`, so a plugin may give a key or plain text. Dropping a card, by drag or
keyboard, sends the column id through `moveTaskToColumn` (`POST /tasks/:id/column`), never the
status; a column that holds `cancelled` asks first with the Cancel task question, and No reloads
and sends nothing. The server owns the move, so a refusal surfaces
as the `moveRejected` alert (or the action alert) and the board reloads. The drawer agent/workflow pickers and the scope
select are `ngx-decaf-select` controls; the drawer pickers are labelled by linked
`ngx-decaf-label` elements with uid-derived ids, and the scope and filter selects carry their
accessible name in `[placeholder]` (the select's fallback for its combobox `aria-label`, since it
declares no `ariaLabel` input). The action and failure alerts are `ngx-decaf-alert` regions with
their own live roles. When the drawer shows a task waiting on its checks file
(`waiting.on = "checks"`, `waiting.who = "person"`) it draws
`board-approve-checks`; that button opens the checks window
(`ngx-decaf-harness-modal` with `ngx-decaf-harness-chat-code-block` rows) that
shows the setup and the checks of `.harness/checks.json` before approving them.
A waiting badge whose `waiting.who` is `person` says `harness.board.waiting.person`
whatever `waiting.on` is. A card whose `waiting.on` is `paused` says `harness.board.waiting.paused`
(`data-testid="board-card-waiting"`), and the drawer keeps Approve as the main button for a
review waiting for a paused reviewer (its condition takes `paused` as it takes `person`). When the thread of the open task has a `question` row
(`questionRow`, the newest with a question) the drawer draws the shared decision card
(`ngx-decaf-harness-decisions`, `data-testid="board-question"`) between the meta line and the
waiting section: kind `question` ("Decision needed"), options as a radiogroup and the main
approve button (`data-testid="chat-decision-approve-<row id>"`) that sends the marked option
through `answerTaskQuestion`. While the question is open (`questionOpen`) a free-answer
section follows (`board-question-answer`, textarea `board-question-text`, send
`board-question-send`, disabled while `questionBusy` or the text is blank), and when it has a
`followAt` a line reads `harness.board.question.follow` with the time
(`board-question-follow`). `discussQuestion` focuses the free-answer textarea. An answered
question renders the card read-only and hides the answer row. The cost block of the drawer draws, in order: tokens (`board-cost-tokens`), cost
so far (`board-cost-spent`) with the `ngx-decaf-badge` `board-price-unknown`
(`color="warning" fill="light" size="small"`, `harness.board.budget.priceUnknown`)
when a row of the card has `priceKnown === false`, the cap (`board-cost-cap`,
`budgetUsd` as money then `budgetTokens`, else `harness.board.drawer.noBudget`),
the bar (`ngx-decaf-progress`, `board-cost-bar`, only with a cap: the larger
share of money and tokens, 0 to 100), for a task not ended the left-to-spend row
(`board-cost-left`, `theme.costRow`: `harness.board.budget.left` with
`leftCostText(left)` when the `taskCostLeft` projection is known, else
`harness.board.budget.leftUnknown`; absent while the read is null, failed or the
task ended), the review rounds
(`board-drawer-rounds`, text `harness.board.drawer.rounds`, only when
`task.rounds` is above 0), then for a task not ended two `ngx-decaf-label` +
`ngx-decaf-input` fields (`board-budget-usd`, `board-budget-tokens`,
`type="number"`, `min="0"`, empty sends `null`) with `harness.board.budget.help`
and Save (`board-budget-save`, off while nothing changed, in `theme.rowEnd`).
`saveBudget` sends `PATCH /tasks/:id` (`HarnessUiApi.updateTask`) with only the
changed limits; a refusal sets `actionError` (the page alert) and keeps what was
typed; an ended task shows the lines and neither fields nor Save. For a code
task with a folder of its own that is not ended (`afterMergeVisible`), between
the cost block and the message to the agent, the drawer draws the "After the
merge" select (`board-after-merge`, `ngx-decaf-label` + `ngx-decaf-select`
with `[disableClear]="true"`): four options, first `""` ("As in the settings",
`harness.board.folder.setting`) then `remove`, `keep-branch` and `keep`
(`harness.board.folder.after`, `.remove`, `.keep-branch`, `.keep`). Changing it
sends `PATCH /tasks/:id` with `afterMerge` (the first option sends `null`); a
refusal (including `403` of a limited device) sets `actionError` and puts the
stored choice back. In the summary of a finished task, `board-folder-kept`
(`theme.drawerText`) says what was kept: `harness.board.folder.kept` with the
path for `folderKept: "folder"`, `harness.board.folder.branchKept` with the
branch for `branchKept`. For `folderKept: "folder"` the actions menu carries
"Remove the folder" (`board-action-remove-folder`, `danger: true`,
`harness.board.action.removeFolder`) before Cancel: it calls
`DELETE /tasks/:id/folder` (`HarnessUiApi.removeTaskFolder`); a refusal (`409`
with its reason, `403` of a limited device) is the page alert.

Each column head is the template `ngx-decaf-kanban-column-header`: its name in an `h2` (slot
`columnName`), the count in an `ngx-decaf-badge` and, at the right, the button `...`
(`data-testid="board-column-menu-<column id>"`, `harness.board.columnMenu.label` with the column
name) that opens one `ngx-decaf-harness-menu` of the page (`testId="board-column-menu"`). Its rows,
in order: Rename (`rename`, opens `/settings/board?edit=<id>&projectId=<project>`), Move left
(`left`, disabled in the first column), Move right (`right`, disabled in the last column), Hide
(`hide`) and All columns (`all`, goes to `/settings/board`). Hide sends
`changeBoardColumn` with `hidden: true` and `expectedRevision` (the column revision read with) and
Move sends the whole new list of visible ids to `orderBoardColumns`, both scoped to
`knownProjectId()` when the board has one; a refusal or `403` shows in `board-alert` and the board
reads again.

## Consumer API

```html
<ngx-decaf-harness-board-page
  [projectId]="projectId()"     <!-- string | null; default null; intake and workflow catalog scope -->
  [workspaceId]="workspaceId()" <!-- string | null; default null; workspace scope of the board -->
  [sessionId]="sessionId()"     <!-- string | null; default null; conversation scope when set -->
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
| `sessionId` | `null` | Input; orchestration conversation the board reads when its scope is `conversation`; a new value sets that scope, and `null` returns it to `workspace`. |
| `selectedTaskId` | `null` | Input; task whose drawer opens when set. |
| `scope` | `"workspace"` | Signal; `conversation` sends only `sessionId`, `workspace` sends only `workspaceId`, `project` sends only the project of the tasks shown (`knownProjectId`). |
| `agentFilter` | `""` | Signal; agent filter of the bar, browser only: `""` all, `none` the cards without an agent, else a profile id; never sent to the server. |
| `sourceFilter` | `""` | Signal; source filter of the bar, browser only: `""` all, else a source id; never sent to the server. |
| `knownProjectId` | `null` | Signal; while the scope is `workspace` or `conversation`, the project of the first task shown that has one (`null` when none does), reset to `null` when `workspaceId` changes. |
| `creating` | `false` | Signal; whether the new-task window (`ngx-decaf-harness-board-new-task`) is open. |
| `checksOpen` | `false` | Signal; whether the checks window is open. |
| `checksTaskId` | `null` | Signal; task whose checks are in the window. |
| `checksLoading` | `false` | Signal; the checks of the task are being read (spinner in place of the commands). |
| `checksApproving` | `false` | Signal; the approval of the checks is in flight (approve button disabled). |
| `checksError` | `null` | Signal; failure of the last checks read or approval (alert over the commands, with Retry). |
| `checksView` | `null` | Signal; the `ChecksView` of the folder of the task. |
| `checkLogOpen` | `false` | Signal; whether the window with the whole log of a check run is open. |
| `checkLogHeading` | `""` | Signal; heading of the log window (`harness.board.checks.log`). |
| `checkLogPath` | `undefined` | Signal; path line of the log window: `logCut` or `logGone`. |
| `checkLogContent` | `""` | Signal; text of the log window. |
| `checkLogBusy` | `null` | Signal; run whose log is being read (its button is disabled). |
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
| `shownTasks` | Computed | Tasks of `tasks()` that pass both filters; the kanban takes it in `[items]`, while subtask progress and the drawer read `tasks()`. |
| `agentFilterOptions` | Computed | All, No agent, and each profile of `agentProfiles()` that some card of `tasks()` has. |
| `sourceFilterOptions` | Computed | All, and each source of the cards of the board, by their `harness.board.source.*` keys. |
| `sourceFilterVisible` | Computed | Whether the source select is drawn (cards of two sources or more). |
| `filtersLeaveNone` | Computed | Whether the board has tasks, is not loading and the filters leave no card; the clear-filters state takes the kanban's place. |
| `todayCost` | Computed | `summarizeCostRows` of the cost rows created today (local day) that belong to a task of the board, one total for each currency. |
| `costTodayText` | Computed | Text of the cost-of-today badge: the amounts joined by ` · `, `Price not known` after an amount with `priceKnown === false`, `0` when nothing was spent, by `harness.board.filter.today`. |
| `kanbanConfig` | Computed | Kanban id/title/status/columns config; `status` is the column the server placed the card in (`columnOfTask`), else the task status, and each column title comes from `columnTitle`. |
| `selectedTask` | Computed | Task behind `selectedId`, or `null`. |
| `nextActions` | Computed | Legacy board actions of the selected status for a card with no team: move to `todo`, `in_progress` (named `in_review`, label `harness.board.action.toReview`). |
| `actions` | Computed | `taskActions(task, own)` (`helpers/actions.ts`): the main action and the menu rows of the open card. |
| `menuItems` | Computed | Rows of `ngx-decaf-harness-menu`: the card actions, Chat about this task for a card with no team, Clear routing when routed, Cancel last. |
| `menuOpen`, `changesOpen`, `changesText`, `changesBusy`, `messageText` | signals | State of the actions menu, the "What has to change?" window and the message to the agent. |
| `conversationOpen`, `conversationSessionId` | signals | State of the read-only conversation window of the slot `orchestration.conversation`. |
| `questionText`, `questionBusy` | signals | Free answer typed for the open question and whether its answer is in flight (disables the card and the send button). |
| `questionRow` | Computed | Newest `question` row of the thread with a question, or `null`. |
| `questionOpen` | Computed | The question row has no `answer` yet. |
| `questionDecisions` | Computed | `HarnessDecision[]` of the question row (kind `question`, options, recommendation, chosen/status/decidedBy). |
| `questionFollowAt` | Computed | `followAt` of the open question when present, else `null`. |
| `conversations`, `conversationEntry`, `conversationType`, `conversationInputs` | Computed | Entries of the slot `orchestration.conversation`, the one whose plugin is on, its loaded component and `{ sessionId }`. |
| `checksFile` | Computed | The checks file state of the view (`null` when there is none). |
| `checksSetup` | Computed | Setup command of the window: the file's, else the stored one. |
| `checksSetupMinutes` | Computed | Minutes of the setup shown in the window (default 30). |
| `checksList` | Computed | Checks of the window: the file's, else the stored ones. |
| `checksOnlyCancel` | Computed | Whether the window can only be cancelled (no file to approve or a wrong file with `file.error`). |
| `agentSelectOptions` | Computed | Drawer agent select options: `chooseAgent` placeholder plus each agent profile. |
| `scopeOptions` | Computed | Scope select options: `conversation` when `sessionId` is set, `workspace` always and `project` when `knownProjectId` is known, by their `harness.board.scope.*` keys. |
| `scopeVisible` | Computed | Whether the scope select is offered (two options or more). |
| `workflowSelectOptions` | Computed | Drawer workflow select options: `chooseWorkflow` placeholder plus each workflow. |
| `uid` | Generated | `dcf-harness-board-page-<random>` instance id. |
| `locale` | `''` | Shared `IDecafComponent` locale model. |
| `refreshing` | `false` | Shared `IDecafComponent` refresh model. |
| `className` | `''` | Caller classes appended to the root theme slot. |
| `elementClass` | Computed | Root slot plus caller classes. |
| `enableDarkMode` | `true` | Toggles `AngularEngineKeys.DARK_PALETTE_CLASS` on the host from the media signal. |

Public methods: `columnTitle`, `columnTitleFor`, `shortId`, `initials`, `priorityCode`,
`priorityColor`, `statusColor`, `childTasks`, `subtaskProgress`, `cardMeta`, `reasonText`,
`relativeTime`, `formatTime`, `isRunning`, `statusLabel`, `statusGlyph`, `drawerChildren`,
`underName`, `routeSectionVisible`, `messageVisible`, `messageHelp`,
`conversationButtonVisible`, `authorLabel`, `reviewSession`, `resultColor`, `verdictColor`,
`failedCheck`, `verdictLabel`, `summaryText`, `summaryFiles`, `summaryMore`, `changeTooLarge`,
`costForTask`, `tokenSummary`, `needsText`, `waitingKey`, `waitingText`, `onScopePick`,
`onAgentFilterPick`, `onSourceFilterPick`, `clearFilters`, `onCreated`, `reload`, `load`,
`taskPriceUnknown`, `budgetCapText`, `budgetBarValue`, `leftCostText`, `taskEnded`, `saveBudget`,
`answerQuestion`, `sendQuestionText`, `discussQuestion`, `routeLabel`, `routeKind`, `fieldId`, `valueOf`, `onAgentPick`, `onWorkflowPick`,
`routeWithAgent`, `routeWithWorkflow`, `chatAboutTask`, `openConversation`, `openSession`,
`openReview`, `closeConversation`, `clearRoute`, `newTask`, `intake`, `transition`, `runAction`,
`onMenuSelect`, `openChanges`, `closeChanges`, `sendChanges`, `sendMessage`, `askCancel`,
`onMoved`, `onMoveRejected`, `openChecks`, `loadChecks`, `closeChecks`, `approveChecks`.
The helpers `shortId` and `relativeTime` live in `helpers/format.ts`; `taskReason`
(`helpers/reason.ts`) gives the one-line reason of a card and `taskActions`
(`helpers/actions.ts`) the main action and the menu rows by state.

## Data flow

All reads and writes go through `HarnessUiApi`: `board(projectId, workspaceId, sessionId)` (the scope picks
which one is sent), `aiCostRows()`, `agents()`, `workflows(projectId)`, `taskCostLeft(id)` for the reads, and
`createTask`, `moveTaskToColumn`, `transitionTask`, `startTask`, `approveTask`, `retryTask`, `cancelTask`, `routeTask`, `unrouteTask`, `updateTask`, `boardIntake` for the writes, and `taskChecks(id)` / `approveTaskChecks(id, hash)` for the checks window. The checks window opens from the drawer button when a task waits on its checks file for the person; it shows the setup and each check from the file before approving (a wrong file shows `file.error` and only Cancel), reads the file once at opening, asks the shared approval question on `401`, and on `409` reads the file again keeping the reason in the alert. Dropping a card (by drag or keyboard) sends `moveTaskToColumn(id, columnId)` through the same approval question as `submitRoute`; a `cancelled` column asks first with `confirmBoard`. The drawer buttons still name a status: to `in_progress` asks `startTask` with the same approval question, `in_review` asks
`approveTask`, `blocked` asks `retryTask` with the same approval question as a start, and Cancel asks `confirmBoardCancel`
(`presentModalConfirm`) before `cancelTask`. Every write guards on `busy()`/`routeBusy()`, sets
its feedback signal and reloads the board on success. A card and the drawer show for whom a task
waits (`waiting.on`, or a waiting tool approval through `approvalWaiting`) with the
`harness.board.waiting.*` texts. `reload()` keeps the loading state off while a board is already on screen, so the
columns stay visible during a reload from the `Board` update item. The route selection syncs the
drawer pickers through an effect guarded by `lastRoutedSelectionId`. The drawer reads through `DcfHarnessBoardTaskService`
(`services/task.service.ts`, provided in the component `providers`): `open(task)` reads the newest
50 rows of the thread (`taskThread(id, { limit: 50 })`) and the evidence (`taskEvidence(id)`) when a
task opens and again when its `revision` or `noteAt` changes, keeping the older pages already read;
`earlier()` reads the page before (`before` = first loaded row id) and prepends it; `retry()` reads
again; an answer for a task that is no longer open is thrown away. `checkLog(run)` reads the whole log
of one kept run of a check (`workspaceCheckLog` of the open task's workspace) for the button
`board-check-log` after the badge of a check of the evidence that has its `run`: the window
(`ngx-decaf-harness-settings-preview`, `board-check-log-text`) opens with the log or `logEmpty`, `[path]`
says `logCut` when the beginning was cut; a `404` opens it with the last lines of the thread row and
`logGone`, another failure goes to `board-alert`; another task opens closes the window and drops a late
answer. Each open reads `taskCostLeft(id)`
into the `left` signal (the same `projectCost` projection the graph shows; a failed read sets `null`
and draws no line). The actions are `stopTask`,
`reviewTask` and `requestTaskChanges` (both asking the shared approval question on `401`),
`messageTask` for the message to the agent, `answerTaskQuestion(taskId, rowId, { option } | { text })`
for the question card and the free answer (a failure sets `actionError` and reads the thread
again), and `approveTask`/`retryTask`/`cancelTask` as before.
The page persists nothing locally (no `localStorage`).

The bar filters are browser only: `shownTasks` feeds the kanban and is never sent to the server
nor kept in the address. A chosen filter value that is no longer an option after a board read
returns to all. The cost-of-today badge sums the rows of `costRows()` created on the present local
day that match a task of the board (`taskId`, or the task's `sessionId`/`runId`), one amount for
each currency joined by ` · `, and appends the `harness.board.budget.priceUnknown` text to an
amount that has a `priceKnown === false` row; with nothing spent it reads `0`. The failure alert
draws its Retry button inside the alert; closing the action alert clears `actionError`.

`newTask` opens the new-task window (`ngx-decaf-harness-board-new-task`) with the workspace and
the agent profiles; `onCreated` closes it and reads the board again. `chatAboutTask` routes the
task to `chat` and, like `openSession`, navigates to
`/workspace/<workspace>?sessionId=<id>` where the workspace is `task.workspaceId ?? workspaceId()`;
when neither exists it sets `routeError` to `harness.board.route.noWorkspace`.

## i18n keys

`harness.board.*` and `harness.common.*` are resolved through `DcfTranslatePipe` /
`TranslateService.instant`. The new keys (`harness.board.scope.*` (`conversation` included), `harness.board.topbar.*`, `harness.board.lead.*`, `harness.board.card.needs`,
`harness.board.route.noWorkspace`, `harness.board.view.board`, `harness.board.filter.*`,
`harness.board.budget.{priceUnknown,usd,tokens,save,help}`, `harness.board.waiting.*`, `harness.board.action.*`,
`harness.board.question.*`, `harness.board.topbar.waiting`, `harness.board.topbar.waitingNone`,
`harness.board.cancel.question`) live in `plugins/board/src/ui/i18n`; the older `harness.board.*`
keys stay in the application catalogue.

## data-testid contract (do not regress)

Static: `board-page`, `board-title`, `board-new-task`, `board-agent-filter`,
`board-source-filter`, `board-cost-today`, `board-no-result`, `board-filter-clear`,
`board-alert`, `board-retry`, `board-error`, `board-columns`,
`board-card-progress`, `board-card-cost`, `board-card-reason`, `board-drawer`, `board-drawer-close`,
`board-drawer-state`, `board-drawer-title`, `board-drawer-meta`, `board-drawer-assignee`,
`board-drawer-live`, `board-drawer-route-kind`, `board-drawer-description`,
`board-drawer-acceptance`, `board-drawer-graph`, `board-drawer-change`, `board-drawer-patch`,
`board-summary`, `board-summary-files`, `board-summary-none`, `board-drawer-evidence`,
`board-check-log`, `board-check-log-text`,
`board-drawer-activity`, `board-thread-earlier`, `board-drawer-cost`, `board-cost-tokens`,
`board-cost-spent`, `board-cost-cap`, `board-cost-bar`, `board-price-unknown`,
`board-budget-usd`, `board-budget-tokens`, `board-budget-save`, `board-drawer-rounds`,
`board-after-merge`, `board-folder-kept`,
`board-drawer-agent-select`, `board-route-agent`, `board-drawer-workflow-select`,
`board-route-workflow`, `board-route-chat`, `board-open-session`, `board-route-clear`,
`board-route-status`, `board-route-error`, `board-scope`, `board-card-needs`,
`board-card-waiting`, `board-drawer-waiting`, `board-message`, `board-message-input`,
`board-message-send`, `board-actions-more`, `board-actions-menu`, `board-changes`,
`board-changes-text`, `board-changes-send`, `board-conversation`, `board-question`,
`board-question-answer`, `board-question-text`, `board-question-send`,
`board-question-follow`, `board-card-note`, `board-card-model`, `board-drawer-model`,
`board-drawer-now`, `board-conversation-model`, `board-card-pull-request`,
`board-drawer-pull-request`, `board-pr-badge`, `board-pr-link`, `board-pr-url`,
`board-pr-failed`, `board-pr-check-link`, `board-pr-read`, `board-pr-unsent`, `board-pr-send`,
`board-pr-more`, `board-pr-actions`, `board-pr-finish`, `board-pr-check`, `board-pr-error`,
`board-pr-retry`.

**Pull request of a task.** A card whose task has `pullRequest` draws one pill right after
`board-card-needs` (`board-card-pull-request`, `ngx-decaf-badge` `size="small" fill="light"`),
coloured and worded by `pullRequestTone(number, pullRequestNow)` (`helpers/pull-request.ts`):
merged (`success`), closed (`error`), conflict (`error`), checks fail (`error`), checks pending
(`warning`), changes asked (`warning`), approved (`success`), else open (`primary`). The drawer
section between "What changed" and the evidence draws the label, the state badge with the link
to the pull request only when it is https on the pull request's host (else the address as text),
one row per failed check (`name`, `conclusion`, and its address as a link for any https
address), the read line (`board-pr-read`, `role="status"`: the problem code when there is one,
else the read time, else "Not read yet"), one block per kept row (`board-pr-unsent`: who from,
the Markdown text, Send to the agent through `requestWithApproval`) and the count of older ones
(`board-pr-more`), then Finish without waiting (asks first with `HARNESS_BOARD_PR_FINISH`) and
Check now (`checkTaskPullRequest`), both disabled while one is on its way or while an agent holds
the task (`task.holder`; the section only shows then). The three orders go
to the server; a failure reads in `board-alert` or in the section alert (`board-pr-error` with
Retry). `DcfHarnessBoardTaskService` reads `taskPullRequest` when a task with a pull request
opens and when its `revision` or `pullRequestNow` changes, dropping a late answer of another
task; a task with no pull request draws no pill and no section.

Dynamic: `board-intake-<sourceId>`, `board-card-<taskId>`, `board-action-<name>` (main and menu
rows: `todo`, `in_progress`, `in_review`, `approve`, `retry`, `stop`, `changes`, `review`,
`remove-folder`, `cancel`), `board-thread-review-<rowId>`.

Card and drawer anatomy hooks stay as attributes: `data-slot` values `card-id`, `card-title`,
`card-meta`, `avatar`, `card-assignee`, `status-pill`, `graph-node` and `cost-row` mark the
card/drawer elements; `data-priority` and `data-source` sit on the priority and source badges of
the card, and the drawer route chip carries `data-route` with
`data-testid="board-drawer-route-kind"`. A card shows exactly one state badge at the right of its
first line: the waiting badge (`board-card-waiting`, `waitingText`) when `waitingKey(task)` has
something (a task waiting `external` for `pull-request` or `program` shows `harness.board.waiting.pullRequest`;
one whose `who` is `person` shows `harness.board.waiting.person`), else the status badge
(`data-slot="status-pill"`, `statusLabel`) coloured by `statusColor`. The source badge is drawn only when the
source is not `local`. `taskActions` offers Approve when `waiting.on` is `external` and `waiting.who` is
`person` (never when `waiting.who` is `pull-request` or `program`), and Ask for changes also while
`waiting.who` is `pull-request`.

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
  `nodeTone` and `nodeIcon` entries are complete class sets and the template picks one
  (`tone || base`); `routeTone`/`tlTone` carry only the colour over a base stripped of that
  family. Concatenating a tone over a base that paints the same property leaves the winner to the
  compiled Tailwind order and the neutral base wins in both palettes (B1 review finding,
  2026-12-16). The spec asserts the exclusivity through `expectToneExclusive`. `priority`,
  The dead pill and action slots were removed when the drawer took the kit buttons; the route
  chip keeps its colour only through `routeTone`.
- **Card meta and reserve.** A card whose task carries `activity` shows the command
  (`harness.board.card.tool`), silence (`harness.board.card.silent`) or the last activity
  (`harness.board.card.activity`); one without `activity` but with `lastActivityAt` keeps the
  last activity in place of "updated"; with
  `attempts` above 0 of a task not ended it adds `harness.board.card.attempt`
  (`n = attempts + 1`, at most 3); with `reserve` it shows the reserve model badge
  (`board-card-reserve`, `harness.board.card.reserve`) before the cost. None of the
  three is stored: the server fills them from memory. The note, the note age and the
  model are in `TaskView.note`/`noteAt`/`model`/`agentModel`, also from memory and the last
  request header.
- **Palette only.** No off-palette hex and no `color-mix` literal; every colour class
  carries its `dark:` counterpart in `theme.ts`. Fill-based primary buttons keep
  `text-white` in light and `dark:text-gray-950` in dark, because the dark primary token is
  near-white; keep that pair on every primary fill.

## Spec

```bash
npm run test:fast -- --include='**/harness-board-page*.spec.ts'
```

`harness-board-page.component.spec.ts` proves the load/error/empty states of the kit, the bar
parts in order, the filters (narrowing, clear, reset when an option leaves, source select hidden
with one source, subtask progress kept whole), the cost of today (today only, tasks of the board
only, unknown price, two currencies, `0`), the intake and new-task writes, the `Board` update
reload that keeps the columns, the scope select, the open-needs badge, the workspace navigation,
the new-task window, the transition flow, the drop and the keyboard move that send the column
(and the refusal and the approval question), the `cancelled` column question, the cards drawn in
the column the server gave, the plugin column titles, the card parts in order (badges and progress of the
kit, one state badge when a card waits), the drawer routing actions with their feedback, the
move-rejected alert, the em-dash guards, every remaining theme slot and keyed record entry
through the DOM, the `IDecafComponent` surface, the dark palette reaction and WCAG A/AA.
