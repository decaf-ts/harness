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
- Has no inputs or outputs of its own beyond the `IDecafComponent` surface.

Spec: `views.component.spec.ts`.
