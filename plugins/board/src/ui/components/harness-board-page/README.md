# HarnessBoardPage (`ngx-decaf-harness-board-page`)

Guide for LLM agents using this component. Read this before writing consumer code or
touching the component internals.

## What it is

Task board page of the board plugin (`plugins/board/src/ui/components/harness-board-page`, entry
`@decaf-ts/harness-board/ui`). It renders a page bar (title, scope chip, label, agent, source and text filters, the shown
select, the cost of today, the Sync menu or Connect a source and New task), the workspace- or
project-scoped kanban columns and a right-hand task drawer with, in the order of its map: head
(identifier, priority, state, close), title, meta, why it waits or was stopped, description,
criteria, assigned agent (with who is above and a live badge while it runs), the agent/workflow
pickers of a card with no team, subtask graph, what changed, checks and reviews, the run of its
workflow when the card has `workflowId` and `runId` (`board-drawer-workflow`: state — `paused` draws
with the warning tone — and one block badge per `results` entry with kind, status and cost when any;
read once with the thread, never on a timer; a failed read draws no blocks), the pull request section (`board-drawer-pull-request`, only
when the task has `pullRequest`, right after "What changed" and before the evidence), the activity
thread by page, tokens/cost/cap with the rounds,
the message to the agent and the actions (menu, Open conversation, Open the workflow
`board-action-workflow` — only while plugin `studio.workflows` is active, navigating to
`/studio/workflows/<workflowId>` — and the main button last). A task of a workflow has no Stop
the agent action; the server refuses it too. A card also shows the one line of `taskReason` under its
meta line (`board-card-reason`). The second budget block and the Close button at the foot are
gone: the head carries Close. The filters (label, agent, source, text and the shown select
`board-shown`) are applied by the server and live in the address (`agent`, `source`, `label`, `q`,
`shown`), read through `ActivatedRoute.queryParamMap` and written with
`router.navigate([], { queryParams, queryParamsHandling: "merge", replaceUrl: true })`; the text
filter is sent 250 ms after the last key. The agent filter offers every agent profile and `none` is
the cards with no agent. The label filter is drawn only with `labels` in the answer; the source
filter only with two sources or more. The cost of today comes from `costToday` of the answer. A card
shows its labels (`board-card-labels`, first three then `+n`), its subtask progress from
`task.subtasks`, its start while running (`harness.board.card.elapsed`) or its import
(`harness.board.card.imported`), and Divide (`board-card-divide`) when it is in backlog or todo with
no agent, no workflow and no subtask: Divide opens the new-task window with `parent`. A column head
shows its `total`, offers Show more (`board-column-more-<column id>`,
`harness.board.column.more`) while it has more than the cards on screen and its menu carries "Put
the finished away" before Hide for columns holding done or cancelled (asks with
`harness.board.putAway.question` and the column total, read unfiltered when filters are active, then
`boardArchive` with the column and the scope). With Put away shown the kanban is disabled and the drawer offers Bring back
(`board-action-bringBack`, `boardArchive` with `archived: false`) in place of its actions. A board
update reads again with the filters and, for each column, as many cards as are on screen (`limit`
is the largest, up to 200; columns with more ask `boardColumnTasks` again). The bar, filters, card
badges, progress, action alert, failure alert and clear-filters state are the kit pieces
(`ngx-decaf-select`, `ngx-decaf-badge`, `ngx-decaf-button`, `ngx-decaf-progress`,
`ngx-decaf-alert`, `ngx-decaf-harness-settings-card` with
`ngx-decaf-harness-settings-empty`); the board itself hosts the already-ported kanban entry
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

A card shows the standing the server wrote (`task.standing`) and the time it worked (`task.workedMs`): a card in
`backlog` or `todo` with `costEstimate` and no cost of its own draws the estimate badge (`board-card-estimate`,
`ngx-decaf-badge color="primary" fill="light" size="small"`, text `harness.board.card.estimate`, title
`harness.board.card.estimateFrom`); a finished card says `harness.board.card.took` from `workedMs` in its meta line; a card
with `comments` above 0 adds `harness.board.card.comments` to the meta line; a card in `in_review` or `done` with
`standing.checks` draws `board-card-checks` (`success` when all passed, `error` else; text `harness.board.card.checks`) and
with `standing.reviews` draws `board-card-reviews` (`warning` with changes asked, `success` else; text
`harness.board.card.reviewsOpen` or `harness.board.card.reviewsDone`). Only a running card (`isRunning`) draws the
`ngx-decaf-spinner` mark `board-card-running` (`aria-hidden="true"`) on its first line before the state badge.

The bar offers the buttons other plugins give through the slot `board.toolbar` (`toolbar.registry.ts`,
`boardToolbarEntries`): between Sync and New task, by `order`, the first three are created in the injector of their plugin
and given the inputs the panel declares in `props.hostInputs` (`projectId`, `workspaceId`, `sessionId`); the others go in
`ngx-decaf-harness-menu` (`board-toolbar`, `testId="board-toolbar"`) opened by the `...` button (`board-toolbar-more`,
`harness.board.toolbar.more`), with `props.menu.title` as the text of the row, and the chosen component opens under the
bar (`board-toolbar-panel`). A component that throws while it is made is left out with one warning in
`Logging.for("harness-board")` and the bar stays; a plugin that is off gives no injector and no button, and an opened panel
closes when its plugin goes off.

With the focus on a card, Cmd on a Mac (else Ctrl) and ArrowUp or ArrowDown moves the card to the column before or after
through `onMoved`, the same path as a drop (the cancel-column question, the `board-alert` refusal, the focus kept on the
card), and says `harness.board.card.movedTo` in `board-live` (`role="status" aria-live="polite"`) only once the server
accepts the move (nothing is said when the question is answered No or the server refuses). At the first and the last
column nothing happens; the keys of the kanban (Space, arrows, Enter) go on, and `preventDefault` is called only when the
target of the key is a card.

The bar reads `boardSourceSettings` with the project of the board, again when the `projectId`
input changes, and again after each `Board` update that follows the answer of a sync of its own. With no source connected (on, binding enabled and key saved) it draws
`board-sync-connect` ("Connect a source", to `/settings/board-sources`); otherwise
`board-sync`, whose label is `harness.board.toolbar.syncOne` with the source title or
`harness.board.toolbar.syncMany` and whose tooltip is the last sync (`toolbar.lastSync`, else
`sources.never`). The button opens `ngx-decaf-harness-menu` (`board-sync-menu`): one row per
connected source (`board-sync-sync:<sourceId>`, or `board-sync-sync` with one source, "Sync now")
then "Bring by address" (`board-sync-links`). A sync calls `boardIntake` with the source and the
project of the page; a result with refused tickets sets `board-alert` to
`harness.board.sources.refused` with the count. "Bring by address" opens `ngx-decaf-harness-modal`
(`board-links`, small): one address per line in `ngx-decaf-text-area` (`board-links-text`), Cancel
and Bring (`board-links-bring`, disabled while busy or blank). `boardLinks` carries the links with
the project, else the workspace; when all enter the window closes and the board reads again; else
it stays, lists `<address>: <reason>` (`board-links-refused-row`) and leaves only the refused
addresses in the text. A refused save or action shows in `board-alert`.

Each column head is the template `ngx-decaf-kanban-column-header`: its name in an `h2` (slot
`columnName`), the total in an `ngx-decaf-badge`, Show more for a column with more cards than the
ones on screen and, at the right, the button `...`
(`data-testid="board-column-menu-<column id>"`, `harness.board.columnMenu.label` with the column
name) that opens one `ngx-decaf-harness-menu` of the page (`testId="board-column-menu"`). Its rows,
in order: Rename (`rename`, opens `/settings/board?edit=<id>&projectId=<project>`), Move left
(`left`, disabled in the first column), Move right (`right`, disabled in the last column), Put the
finished away (`putAway`, only for a column holding done or cancelled), Hide (`hide`) and All
columns (`all`, goes to `/settings/board`). Hide sends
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
| `selectedTaskId` | `null` | Input; task whose drawer opens when set. A selected id not among the cards reads `HarnessUiApi.task(id)` once for each id; a `404` shows `harness.board.taskGone` in `board-alert` and drops `task` from the address. |
| `scope` | `"workspace"` | Signal; `conversation` sends only `sessionId`, `workspace` sends only `workspaceId`, `project` sends only the project of the tasks shown (`knownProjectId`). |
| `agentFilter` | `""` | Signal; agent filter of the bar, sent as `agentId`: `""` all, `none` the cards without an agent, else a profile id; lives in the address `agent`. |
| `sourceFilter` | `""` | Signal; source filter of the bar, sent as `source`: `""` all, else a source id; lives in the address `source`. |
| `labelFilter` | `""` | Signal; label filter of the bar, sent as `label`; lives in the address `label`. |
| `textFilter` | `""` | Signal; text typed in the bar, sent as `text` 250 ms after the last key; lives in the address `q`. |
| `shown` | `"onBoard"` | Signal; `onBoard` reads the cards on the board, `putAway` sends `archived: true`; lives in the address `shown`. |
| `divideParent` | `null` | Signal; parent card of the subtask the new-task window adds; `null` creates a main task. |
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
| `actionError` | `null` | Signal; sync/new-task/transition/move failure or refused sync count (renders the action alert). |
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
| `sourceSettings` | `[]` | Signal; settings of the board sources of the project (`BoardSourceSettingsView[]`). |
| `linksOpen` | `false` | Signal; whether the Bring by address window is open. |
| `linksText` | `""` | Signal; addresses typed in the Bring by address window, one per line. |
| `linksRefused` | `[]` | Signal; addresses refused by the last Bring and why. |
| `linksBusy`, `linksError` | `false`, `""` | Signal; a Bring in flight and failure of the last Bring. |
| `connectedSources` | Computed | Sources on, binding enabled and key saved, offered by the Sync menu. |
| `columns` | Computed | Board columns. |
| `tasks` | Computed | Every task of every column; the kanban takes it in `[items]`. |
| `agentFilterOptions` | Computed | All, No agent, and every profile of `agentProfiles()`. |
| `sourceFilterOptions` | Computed | All, and each source of `sources()`, by their `harness.board.source.*` keys. |
| `sourceFilterVisible` | Computed | Whether the source select is drawn (two sources or more). |
| `labels` | Computed | Labels of the answer, before the filters. |
| `labelFilterOptions`, `labelFilterVisible` | Computed | All labels then each label; drawn only with labels in the answer. |
| `shownOptions` | Computed | On the board and Put away. |
| `filtersActive`, `filtersLeaveNone` | Computed | Whether a filter is on, and whether it leaves no card while not loading; the clear-filters state takes the kanban's place. |
| `costTodayText` | Computed | Text of the cost-of-today badge from `view().costToday`: the amounts joined by ` · `, `Price not known` after them when `priceKnown === false`, `0` when nothing was spent, by `harness.board.filter.today`. |
| `kanbanConfig` | Computed | Kanban id/title/status/columns config; `status` is the column the server placed the card in (`columnOfTask`), else the task status, and each column title comes from `columnTitle`. |
| `selectedTask` | Computed | Task behind `selectedId` among the cards, else the one read with `HarnessUiApi.task(id)`, or `null`. |
| `showMore(columnId)` | method | Reads the next page of the column with `boardColumnTasks` and joins it by id; a refusal shows in `board-alert` and keeps the cards on screen. |
| `bringBack(task)` | method | Calls `boardArchive({ archived: false, taskIds: [task.id] })` and reads the board again. |
| `divide(task, event)` | method | Stops the card click and opens the new-task window with `divideParent` set to the card. |
| `columnTotal/columnShown/columnHasMore` | methods | Numbers of a column on screen and before the cut. |
| `clearFilters()` | method | Clears `agent`, `source`, `label` and `q` in the address and reads the board again. |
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
| `toolbarEntries`, `toolbarMain`, `toolbarExtra`, `openedToolbar` | Computed/signal | Entries of the slot `board.toolbar` whose plugin is on; the first three drawn in the bar, the others offered in the `...` menu; `openedToolbar` is the extra button open under the bar. |
| `movedMessage` | `""` | Signal; sentence of the last card moved by the keyboard, said in the live region `board-live`. |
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

The bar filters (`agent`, `source`, `label`, `q`, `shown`) live in the address and are applied by
the server: selecting one writes it with `router.navigate([], { queryParams, queryParamsHandling:
"merge", replaceUrl: true })` and reads the board again; the address is read from
`ActivatedRoute.queryParamMap` (snapshot first) and a change there reads again. The text filter
sends 250 ms after the last key (`onTextFilterInput`). `clearFilters` clears `agent`, `source`,
`label` and `q` and reads again. The cost-of-today badge reads `view().costToday` from the server
(amounts joined by ` · `, `harness.board.budget.priceUnknown` after them when `priceKnown` is
false, `0` when none). A board update (`reload`) sends the filters and `limit` equal to the largest
number of cards on screen, up to 200; a column with more on screen than the answer asks
`boardColumnTasks` for its next page. `showMore` reads the next page of a column and joins by id;
its failure sets `actionError` and keeps the cards. The failure alert draws its Retry button inside
the alert; closing the action alert clears `actionError`.

`selectedTask` falls back to `HarnessUiApi.task(id)` once for each selected id not among the cards;
a `404` sets `harness.board.taskGone` in the alert and removes `task` from the address.
`newTask` opens the new-task window (`ngx-decaf-harness-board-new-task`) with the workspace, the
agent profiles and `parent: null`; `divide` opens it with `parent: task` (stops the card click);
`onCreated` keeps the window open while a subtask is being added and reads the board again. The
column menu's `putAway` asks with `confirmBoard` (`harness.board.putAway.question` with the column
total, read unfiltered when filters are active) and calls `boardArchive` with `archived: true` and the column and scope; with `putAway`
shown the kanban is disabled and the drawer offers `bringBack` (`action.bringBack`) instead of its
actions. `chatAboutTask` routes the task to `chat` and, like `openSession`, navigates to
`/workspace/<workspace>?sessionId=<id>` where the workspace is `task.workspaceId ?? workspaceId()`;
when neither exists it sets `routeError` to `harness.board.route.noWorkspace`.

## i18n keys

`harness.board.*` and `harness.common.*` are resolved through `DcfTranslatePipe` /
`TranslateService.instant`. The new keys (`harness.board.scope.*` (`conversation` included), `harness.board.topbar.*`, `harness.board.lead.*`, `harness.board.card.needs`,
`harness.board.card.{estimate,estimateFrom,took,checks,reviewsOpen,reviewsDone,comments,movedTo}`, `harness.board.toolbar.more`,
`harness.board.route.noWorkspace`, `harness.board.view.board`, `harness.board.filter.*`,
`harness.board.budget.{priceUnknown,usd,tokens,save,help}`, `harness.board.waiting.*`, `harness.board.action.*`,
`harness.board.question.*`, `harness.board.topbar.waiting`, `harness.board.topbar.waitingNone`,
`harness.board.cancel.question`) live in `plugins/board/src/ui/i18n`; the older `harness.board.*`
keys stay in the application catalogue.

## data-testid contract (do not regress)

Static: `board-page`, `board-title`, `board-new-task`, `board-label-filter`, `board-agent-filter`,
`board-source-filter`, `board-text-filter`, `board-shown`, `board-cost-today`, `board-no-result`,
`board-filter-clear`, `board-card-labels`, `board-card-labels-more`, `board-card-divide`,
`board-action-bringBack`, `board-column-more-<column id>`, `board-new-task-labels`,
`board-new-task-added`,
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
`board-pr-retry`, `board-card-estimate`, `board-card-checks`, `board-card-reviews`, `board-card-running`,
`board-toolbar-more`, `board-toolbar-panel`, `board-live`.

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

Dynamic: `board-sync-connect`, `board-sync`, `board-sync-sync:<sourceId>`, `board-sync-links`, `board-card-<taskId>`, `board-action-<name>` (main and menu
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
- **The bar buttons of other plugins (`board.toolbar`).** The buttons are created with
  `ViewContainerRef.createComponent(..., { environmentInjector: entry.injector })` rather than
  `[ngComponentOutlet]`, so a component that throws while it is made is caught, left out with one
  warning in `Logging.for("harness-board")` and the bar stays (do not regress). Every panel of the
  slot declares `projectId`, `workspaceId` and `sessionId` in `props.hostInputs`; only names the
  component declares as inputs are set (an entry without `hostInputs` gets the three it declares;
  `setInput` throws on an undeclared input), and the bar and the opened panel follow a change of
  the three inputs. More than three entries go in the `...` menu and open in `board-toolbar-panel`;
  `openedToolbar` is cleared when its plugin goes off. The estimate badge uses `[attr.title]`
  because `ngx-decaf-badge` has no `title` input. A running card (`in_progress` with `startedAt`)
  says `card.elapsed` before `card.took`, also when a previous run left `workedMs`.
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
through the DOM, the `IDecafComponent` surface, the dark palette reaction and WCAG A/AA; the card estimate, worked time,
checks, reviews and comments; the running mark of a running card only; the slot `board.toolbar` (order, inputs,
the `...` menu and the panel under the bar, off when the plugin is off, a throwing button leaving the bar
whole); and the Cmd/Ctrl arrows move of the focused card with its live region.
