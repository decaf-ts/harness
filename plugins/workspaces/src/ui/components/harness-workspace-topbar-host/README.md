# HarnessWorkspaceTopbarHostComponent

Host of the Workspace page `top` slot (`WorkspacePageModel`). It renders
`ngx-decaf-harness-workspace-topbar` and projects every registered topbar action from the
`workspaceTopbarEntries` signal registry after the new-session button.

## Behavior

- Reads `workspaceId` and `workspacePath` from `WorkspaceService` (`activeWorkspaceId`,
  `activeWorkspace`), `defaultEditor` from `HarnessPreferencesService.workspace()`, the API base
  URL from `HARNESS_UI_API_BASE` and the optional bearer token from the
  `HARNESS_UI_API_TOKEN` reader (both provided by the app).
- Each entry carries a loader (`loadComponent`) and the injector of its plugin (`injector`). An
  `effect` asks for each one with `requestComponent`; the template draws the component once
  `componentOf(entry)` has it, with `[ngComponentOutletEnvironmentInjector]="entry.injector"`.
  While it loads, or when the load fails, nothing is drawn in its place.
- Forwards only the host inputs named in each entry's `hostInputs` (`workspaceId`,
  `workspacePath`, `defaultEditor`, `apiBaseUrl`, `apiToken`).
- The root wrapper is `display: contents` so the projected actions stay direct children of the
  topbar action row.
- The open-in-app plugin gives its button to the slot `workspace.topbar.action` (`plugins/open-in-app/src/ui/panels.ts`),
  and `plugins/workspaces/src/ui/slots.ts` hands the panel to this registry.
