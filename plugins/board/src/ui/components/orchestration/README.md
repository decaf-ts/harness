# orchestration

`DcfHarnessBoardViewsComponent` (`ngx-decaf-harness-board-views`): the views of the orchestration
page. In this slice there is one view, the board (`ngx-decaf-harness-board-page`), and with one view
the strip of tabs is not drawn; with more views the views are drawn with `ngx-decaf-tab`.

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
- Switching `[task]` (a new `task` in the address) puts the view back on the board tab;
  staying in the same task does not change the active view.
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
