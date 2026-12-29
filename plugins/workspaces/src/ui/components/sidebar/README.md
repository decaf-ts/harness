# sidebar

`DcfHarnessWorkspacesSidebarComponent` (`ngx-decaf-harness-workspaces-sidebar`): host of the Workspace page left
part, the side menu of the Workspace. It joins the former `workspace-sidebar-host` and
`harness-workspace-sidebar`: one component that gives the page to the list and registers the header actions.

## Behaviour

- Draws `ngx-decaf-harness-workspaces-sessions-list` with `workspaceId`, `activeSessionId` and `workspaceOptions` of
  `WorkspaceService`, `showOrchestration` from `orchestrationOn()` (`isPluginActive("board")`), `headerActions` off
  (the actions are the three menu actions) and the page handlers of its outputs: `sessionSelected` -> `openSession`,
  `newSession` -> `newSession`, `workspaceSelected` -> `selectWorkspace`, `orchestrationClick` -> the Router at
  `/orchestration/<workspaceId>`, `sessionArchived` -> `forgetArchivedSession`, `sessionDeleted` ->
  `forgetDeletedSession`.
- A chosen conversation goes to the page with the row the list read (`keepSession`), so its title and model show at once.
- On init registers three actions through `registerMenuAction` (`components/actions`):
  - `search` (`ti-search`, order 1, `harness.sessionsList.search.sessions.aria`) calls `toggleSearch()`;
  - `refresh` (`ti-refresh`, order 2, `harness.sessionsList.actions.refresh.aria`) calls `refresh()`;
  - `new-session` (`ti-message-circle-plus`, order 3, `harness.workspace.sidebar.newSession`) calls `newSession()`.
  On destroy it runs the three disposers, leaving the registry with the seeded Home action.
- `ngOnInit` calls `WorkspaceService.init()` once; `sessionsRead()` of the page service, which changes after an answer, reads the
  list again (`refresh()`).
- On destroy the host part leaves the registry with the seeded Home action.
- The wrapper `data-testid="workspace-sidebar-host"` is `display: contents`; `workspace-sidebar` is the
  shrinkable column (`theme.root`) around the list and `theme.list` (`min-h-0 flex-1`) is the list's own class,
  so the bounded sidebar scrolls it as before. The shell does not mount the page left part in the collapsed rail,
  so the rail shows Home only.

Spec: `sidebar.component.spec.ts`.
