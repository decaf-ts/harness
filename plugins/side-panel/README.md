# @decaf-ts/harness-side-panel

The side panel of the harness: tabs, launcher and split panes, as a plugin of its own, on and locked
(`DEFAULT_ENABLED_PLUGINS` and `LOCKED_PLUGINS`).

A page gives it its session, workspace and folder with `registerRightPanelPage` (`src/ui/registry.ts`);
the Workspaces plugin registers the Workspace in its `start()`. `src/ui` imports only
`@decaf-ts/harness-side-panel/ui/registry`; plugins and the application import `/ui/shell`, and the
Workspace page model mounts the component from `/ui`.

Its three settings (`closedTabs`, `openInNewConversation`, `closeWithLastTab`) live in
`SidePanelSettings` (`src/shared/models/SidePanelSettings.ts`) and are served at `/side-panel/settings`.
