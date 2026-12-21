# WorkspaceTopbarHostComponent

App-side host of the Workspace page `top` slot (`WorkspacePageModel`). It renders
`ngx-decaf-harness-workspace-topbar` and projects every registered topbar action from the
`workspaceTopbarEntries` signal registry after the new-session button.

## Behavior

- Reads `workspaceId` and `workspacePath` from `WorkspaceService` (`activeWorkspaceId`,
  `activeWorkspace`), `defaultEditor` from `HarnessPreferencesService.workspace()`, the API base
  URL from `HARNESS_UI_API_BASE` (fallback `resolveHarnessApiBase()`) and the optional bearer
  token from `resolveHarnessApiToken()`.
- Forwards only the host inputs named in each entry's `hostInputs` (`workspaceId`,
  `workspacePath`, `defaultEditor`, `apiBaseUrl`, `apiToken`), merged over its static `data`.
- The root wrapper is `display: contents` so the projected actions stay direct children of the
  topbar action row.
- The open-with plugin registers `OpenWithButtonComponent` as `open-with.action`
  (`src/frontend/src/app/plugins/open-with.registration.ts`).
