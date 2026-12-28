# view

`DcfHarnessWorkspacesViewComponent` (`ngx-decaf-harness-workspaces-view`): the other view of the side menu of the
Workspace, drawn by the list in place of the Sessions section. It draws the component registered for the slot
`workspace.sidebar.view` (`../list/view.registry.ts`), the file tree of the files plugin today.

## Inputs

- `entry` (required): the registered `WorkspaceSidebarViewEntry`.
- `workspaceId` (required), `workspacePath`: the workspace shown; the component is created again for another one.
- `theme`: `root`, `message`.

The mounted component gets, of `workspaceId`, `workspacePath` and `treeOnly: true`, the ones its `hostInputs` name.
While it loads there is a line, and a failed load offers Retry. It takes the height left in the list (at least
12 rem) and scrolls inside itself.
