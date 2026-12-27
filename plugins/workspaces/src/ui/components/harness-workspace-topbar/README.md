# harness-workspace-topbar

`HarnessWorkspaceTopbarComponent` (`ngx-decaf-harness-workspace-topbar`): top part of the Workspace page.

## Behaviour

- Draws the open conversations of the page (`WorkspaceService.openTabs`) as tab items of `ngx-decaf-tab`, an empty
  title shown as `harness.workspace.sidebar.untitled`; the tab of `WorkspaceService.activeSessionId` is active.
  Activating a tab opens its conversation with `WorkspaceService.openSession(sessionId, title)`.
- The `+` button (`workspace-topbar-new`) starts a new conversation (`WorkspaceService.newSession`).
- Projects page actions (for example the open-in-app split button) after the `+` button.
- Keeps the active tab in view: a `ResizeObserver` on the host and a scroll into view once the tab list updates.
- Wrapper `workspace-topbar` around the row; classes come from `harnessWorkspaceTopbarTheme` (`theme.ts`).

Spec: `harness-workspace-topbar.component.spec.ts`.
