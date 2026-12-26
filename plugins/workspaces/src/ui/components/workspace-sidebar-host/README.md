# WorkspaceSidebarHostComponent

Selector `ngx-decaf-harness-workspaces-sidebar-host`. It goes away when the sidebar host and the sidebar component become one component.

App-side host of the Workspace page `left` slot (`WorkspacePageModel`). It renders
`ngx-decaf-harness-workspace-sidebar` and owns the sessions-list actions shown on the shell
actions row in the middle of the menu (icons or list mode), which keeps Home in the collapsed
rail.

## Behavior

- On init registers three actions through `registerMenuAction` (`shell-menu-actions`):
  - `search` (`ti-search`, order 1, `harness.sessionsList.search.sessions.aria`) calls
    `HarnessWorkspaceSidebarComponent.toggleSearch()`;
  - `refresh` (`ti-refresh`, order 2, `harness.sessionsList.actions.refresh.aria`) calls
    `HarnessWorkspaceSidebarComponent.refresh()`;
  - `new-session` (`ti-message-circle-plus`, order 3, `harness.workspace.sidebar.newSession`)
    calls `HarnessWorkspaceSidebarComponent.newSession()`.
- On destroy it runs the three disposers, leaving the registry with the seeded Home action.
- The shell does not mount the page left part in the collapsed rail, so the rail shows Home
  only and the disposers run when the sidebar collapses.
- The root wrapper is `display: contents` so the sidebar stays the direct layout child of the
  middle of the menu.
