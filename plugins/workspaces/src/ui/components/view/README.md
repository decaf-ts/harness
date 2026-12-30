# view

`DcfHarnessWorkspacesViewComponent` (`ngx-decaf-harness-workspaces-view`): the other view of the side menu of the
Workspace, drawn by the list in place of the Sessions section. It draws the component registered for the slot
`workspace.sidebar.view` (`../list/view.registry.ts`), the file tree of the files plugin today.

## Inputs

- `entry` (required): the registered `WorkspaceSidebarViewEntry`.
- `workspaceId` (required), `workspacePath`: the workspace shown; the component is created again for another one.
- `title`: the repository name, passed to the component as `treeTitle` so the first line draws it once.
- `focusRequest`: sequence that asks the tree to open its search field; `null` on load, and raised only by the
  toggle button of the list.
- `theme`: `root`, `message`, `actions`.

## Outputs

- `closeEvent`: emitted when the mounted component's `closeEvent` fires (the `x` of the tree) or when Close is
  pressed on the loading or failure message. The view listens through the component instance of its outlet.

The mounted component gets, of `workspaceId`, `workspacePath`, `treeOnly: true`, `treeTitle` and
`focusRequest`, the ones its `hostInputs` name. While it loads there is a line with Close, and a failed load
offers Retry and Close. It takes the height left in the list (at least 12 rem) and scrolls inside itself.
