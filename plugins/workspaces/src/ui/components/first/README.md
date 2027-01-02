# first

`DcfHarnessWorkspacesFirstComponent` (`ngx-decaf-harness-workspaces-first`): what a page that needs a workspace
draws while none exists. No inputs or outputs. The Orchestration entry (`/orchestration`) draws it.

## Behaviour

- Shows "Create your first workspace to get started" and opens `ngx-decaf-harness-new-workspace-dialog` at once.
- After Cancel the screen stays; the button opens the dialog again.
- A created workspace loads `/orchestration/<workspaceId>` with a full page load.
