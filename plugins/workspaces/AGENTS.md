# AGENTS.md - workspaces

`@decaf-ts/harness-workspaces`: the Workspace page slots, its chat and the workspace settings (v2 plugin, id `workspaces`, always on: `LOCKED_PLUGINS`).

## Boundaries

- `src/shared/models/WorkspaceSettings.ts` is the only settings model: the stored row (`harness_workspace_settings`) and
  the form of the Workspace group. A new option is a field of it, its default (`DEFAULT_WORKSPACE_SETTINGS`) and its
  reader in `src/shared/settings.ts`. `deleteConversations` (off by default) gates deleting a conversation for good;
  `WorkspaceSettingsService.conversationsDeletable()` answers it for the core, and an older row without the field reads as off.
- `src/backend/`: `WorkspaceSettingsService` (`harness-workspace-settings`) validates, merges and stores the row and
  copies the old `workspace` group of `harness-settings` once; a failed read of it throws and stores nothing.
  `WorkspaceSettingsController` serves `/workspace-settings`. The bundle closes the generated routes.
- The approval PIN is off by default. The same service keeps it: its hash is in the secret vault (`harness-secret-store`),
  five wrong ones pause the checks, and the server approval check reads it. `/workspace-settings/pin` never answers the hash.
- `src/ui/slots.ts`: the slots of the Workspace page (top bar action, right panel tabs and their titles, branch seat, composer
  microphone, bottom part, and the two places of the session info box) are this plugin's; `WorkspacesPlugin` (`src/ui/plugin.ts`) registers them. The light entry is
  `@decaf-ts/harness-workspaces/ui/shell`, which imports no component.
- `src/ui/components/info/`: `ngx-decaf-harness-workspaces-info`, the icon of the `actions` region and its floating box;
  `info.registry.ts` keeps what it draws and imports no component. `info-entries/` draws one place of it,
  `environment/`, `connectors/`, `tasks/` and `conversation/` are its own groups (`src/ui/panels.ts`), and the shared group is
  `ngx-decaf-harness-info-group` of `plugins/core`. `src/ui/transport/` reads the session info routes.
- `src/ui/components/chat/`: `ngx-decaf-harness-workspaces-chat` places the chat of `plugins/chat` and binds it to the
  workspace (see its README). `components/approval-pin/` holds the PIN rows.
- `src/ui/helpers/settings-section.ts` (`WORKSPACE_SECTION`): the group under the general settings. The plugin class has
  no settings section of its own. Its load asks the editors of this computer with `OpenInAppClient`
  (`@decaf-ts/harness-open-in-app/ui/shell`, optional peer); a failed or absent plugin gives an empty list.

## What stays outside

- The workspace registry (`src/backend/core/workspace`) and the files API (`src/backend/server`, `plugins/files`).
- The workspaces page, the sidebar, `WorkspaceService` and the hosts and registries the slots feed: `src/ui/harness/workspaces`
  and `src/ui/harness`.
- `src/frontend` mounts the chat on the page and the group in the settings (`plugin-settings.registry.ts`).

## Tests

`tests/unit/plugins/workspaces` and the specs in `src/ui` with
`npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts'`.
