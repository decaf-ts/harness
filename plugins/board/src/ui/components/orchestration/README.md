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
- Has no inputs or outputs of its own beyond the `IDecafComponent` surface.

Spec: `views.component.spec.ts`, `../../services/orchestration.service.spec.ts`.
