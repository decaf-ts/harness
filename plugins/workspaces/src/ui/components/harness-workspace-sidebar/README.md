# HarnessWorkspaceSidebarComponent

Left part of the Workspace page (`ngx-decaf-harness-workspace-sidebar`): a thin wrapper around
`ngx-decaf-harness-workspace-sessions-list` that gives the list the active workspace/session, the
workspace choices of its header selector and the handlers of its outputs through `WorkspaceService`.

## API

- `toggleSearch()` — toggles the search box of the list.
- `refresh()` — reloads workspaces and sessions through the list.
- `newSession()` — starts a new session in the active workspace.
- The list outputs `sessionSelected`, `newSession`, `workspaceSelected` and `sessionArchived` reach
  `openSession`, `newSession`, `selectWorkspace` and `forgetArchivedSession` of the page service.
- `ngOnInit` calls `WorkspaceService.init()` once; a change of `sessions()` reads the list again.
