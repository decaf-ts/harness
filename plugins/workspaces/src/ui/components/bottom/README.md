# DcfHarnessWorkspacesBottomComponent

`ngx-decaf-harness-workspaces-bottom`: the bottom part of the Workspace page, mounted in the shell `footer` region by
`WorkspacePageModel`. The shell owns the region: the button of the top bar, the height, the resize handle and what is
remembered after a reload. This component only draws what a plugin registered for it.

## Filling it

A plugin declares a panel with `slot: "workspace.dock.bottom"` (see `plugins/terminal/src/ui/panels.ts`); the workspaces
plugin, which owns the slot (`plugins/workspaces/src/ui/slots.ts`), hands it to `registerWorkspaceBottomEntry`. There is one seat: a second entry replaces the first.

| Host input | Value |
| --- | --- |
| `workspaceId` | workspace the component was created for |
| `sessionId` | conversation on screen, or the id of the one not started yet |
| `apiBaseUrl`, `apiToken` | address and token of the server |
| `instanceKey` | `bottom.<workspaceId>` (`WORKSPACE_BOTTOM_KEY`) |
| `takeFocus` | whether the part was opened with its button, and not by a reload |

The only input of the host itself is `theme`.

## Contracts (do not regress)

- The shell builds a hidden region too, and a terminal starts its shell as soon as it is mounted. Nothing is loaded or
  mounted until the part has a size.
- Hiding the part does not destroy the component. A change of conversation does not either; a change of workspace
  creates another one, only when the part is shown.
- While the plugin is off, the part shows the "Enable to use" link of the right panel.

Tests: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/components/bottom/*.spec.ts'`.
