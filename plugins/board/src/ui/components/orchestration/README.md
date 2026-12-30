# orchestration

`DcfHarnessBoardViewsComponent` (`ngx-decaf-harness-board-views`): the views of the orchestration
page. The board (`ngx-decaf-harness-board-page`) is always first (id `board`); other plugins add a
view to the slot `orchestration.view` (`plugins/board/src/ui/slots.ts` with
`views.registry.ts`), ordered by `panel.order`; the **History** (id `history`, title
`harness.board.history.view`) is the last view, drawn by this component itself, after the ones of
the slot. With more than one view they are drawn with `ngx-decaf-tab` (the board and the history are
two, so the strip is always there).

## The slot `orchestration.view`

- A plugin declares a class with `@panel({ id, pluginId, slot: "orchestration.view", title, order,
  component })` in its `src/ui/panels.ts` and lists it in `panels` of its plugin class
  (example: `plugins/projects/src/ui/panels.ts`, id `projects.orchestration-graph`, title
  `harness.projects.graph.view`, order 20, component `GraphCanvas`). While the plugin is off the
  board gets no injector and the tab is not there.
- The chosen view is `?view=<id of the panel>` in the address, keeping the other parameters; a tab
  click merges that parameter in (the board clears it with `view: null`). None, or an id that is
  not registered, draws the board.
- **History** reads `HarnessUiApi.orchestrations(workspaceId, page, limit)` with
  `HARNESS_SETTINGS_ROWS_PAGE` (60) per page, when its tab opens and again at each `BOARD_UPDATES`
  update; an old answer never replaces a newer one. The card `harness.board.history.title` draws the
  loading spinner while it reads, its alert with Retry when it fails (keeping the rows), the empty
  state `harness.board.history.empty` when the workspace has none, and otherwise the rows
  (`ngx-decaf-harness-settings-rows` with `[total]`, `[moreError]` and `(moreEvent)` so the scroll
  asks the next page once): each row (`board-history-<sessionId>`) has the title, the team and start
  date under it (`harness.board.history.under`), and at the right the tasks done
  (`harness.board.history.done`), the cost (with `harness.ai.usage.priceUnknown` when a price is not
  known), the state badge (archived `light` `archived`; else open `primary`, waits `warning`, done
  `success`) and the "Open" button (`board-history-open-<sessionId>`) that goes to
  `/orchestration/<workspaceId>?sessionId=<sessionId>`, also for an archived one.
- The view is loaded the first time it is opened; while it loads the board shows a spinner and a
  failed load shows an alert with Retry.
- Every view of this slot receives the same inputs the board gets:
  `[ngComponentOutletInputs]="{ workspaceId, sessionId }"` (`sessionId` is `null` unless the
  conversation has `orchestration`). **A view must declare the two inputs `workspaceId` and
  `sessionId`, or Angular throws** when the view is created.

## Behaviour

- The workspace and the task come from the address (`/orchestration/<workspaceId>?task=<id>`),
  read at start and again at each `NavigationEnd`, through `orchestrationAddress` of
  `helpers/address.ts`.
- The board receives `[workspaceId]`; a `task` in the address becomes the board's
  `[selectedTaskId]`, so its card opens in the drawer.
- Its constructor calls `DcfHarnessBoardOrchestrationService.enter()` and `DestroyRef` calls
  `leave()`: while the page lives the service holds `registerNewSessionCreator` and
  `registerNewSessionIsolation`, reads the teams (`HarnessUiApi.hierarchies()`), keeps the team
  choice of the workspace in `localStorage` (`dcf-harness-orchestration-team:<workspaceId>`), and
  opens the approval question of a wide lead. Leaving releases both registrations and refuses a
  message that waited for the credential.
- Above the views it draws the shared approval question (`testId="orchestration-approval"`) while
  the service asks, and, when the team list was read, is not failed and is empty, a settings card
  with `ngx-decaf-harness-settings-empty` (`data-testid="orchestration-no-team"`, icon `sitemap`,
  title `harness.board.lead.noTeam`) and the "Create a team" button (`data-testid="orchestration-create-team"`)
  that goes to `/settings/agents`.
- The conversation of the address is passed as `[sessionId]` to the board only when that
  conversation has `orchestration` in `HARNESS_WORKSPACE_PAGE.sessions()`; an ordinary conversation
  passes `null` and the board falls back to the workspace scope.
- Switching `[task]` (a new `task` in the address) puts the view back on the board tab (clearing
  `view` in the address when another view was shown); staying in the same task does not change the
  active view. The drawer is drawn only by the board, so "Open the task" of the graph navigates to
  `?task=<id>&view=`.
- The bar of the orchestration page (`OrchestrationTeamModel`, `right`) draws the waiting
  count button: `DcfHarnessBoardOrchestrationService.waitingTasks` holds the open tasks of the
  scope that wait on the person (a question with `waiting.messageId` first, then the others),
  kept while the page lives by reading the board once on `enter()` and again on the `Board`
  update item (`BOARD_UPDATES`, `all`) through `HARNESS_PAGE_UPDATES`, dropped on `leave()`.
  `waitingText()` reads `harness.board.topbar.waiting` (`{n}`) or
  `harness.board.topbar.waitingNone`; the button is disabled with none waiting, and
  `openNextWaiting()` goes to the next waiting task after the one in the address, wrapping
  around, merging `?task=<id>` into the current URL. `OrchestrationWaitingHandler` draws the
  text and the disabled state into the engine-created `ngx-decaf-button`.
- Has no inputs or outputs of its own beyond the `IDecafComponent` surface. The
  `DcfHarnessBoardOrchestrationService` unit expectations in `views.component.spec.ts` boot the
  real router for `openNextWaiting()`.
- The bar also has the model line of the team (`OrchestrationTeamModel.main`, a
  `ngx-decaf-card-description` handled by `OrchestrationTeamHandler` with `bindSettingsFilter`,
  `text(position)` answering `service.leadModelText()`): `DcfHarnessBoardOrchestrationService`
  keeps `lead` from `BoardView.lead` while the page lives (cleared on `leave()`), and the line
  reads `harness.board.drawer.modelDiffers` with the lead model and the agent model when they
  differ, else `harness.board.drawer.model` with the model in use; nothing while no lead
  model is known or the team panel is closed.

Spec: `views.component.spec.ts`, `../../services/orchestration.service.spec.ts`.
