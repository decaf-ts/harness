# @decaf-ts/harness-workspaces

Workspaces surface for the decaf harness. The plugin adds the page where a
person browses and switches project workspaces, plus the workspace file tree in
the session inspector.

## What it does

A **harness workspace** is a folder on the computer that an agent can browse and
work in. It is not an npm workspace and it is not a plugin-loading root. This
plugin contributes the browsing surfaces; the workspace registry, the files API,
and branch coordination live in harness core.

## What it contributes

- **Workspaces page** at `/workspaces` — browse, select, and switch the
  workspaces registered to a project.
- **Workspace Files inspector tab** — a file tree for the selected workspace,
  scoped to workspace sessions. Selecting files feeds the workspace explorer and
  the `@path` reference flow.

- **Workspace settings** — the Workspace group of Settings > General. `GET /workspace-settings` answers every
  field; `PUT /workspace-settings` saves the fields of the body and keeps the others. An invalid field answers 400 with
  a message that starts with it. The values are one row, `harness_workspace_settings`, with no generated route; until it
  exists, the `workspace` group an earlier version kept in the harness settings is copied to it once. The one model is
  `src/shared/models/WorkspaceSettings.ts`; a new option is a field of it, and a default (`DEFAULT_WORKSPACE_SETTINGS`) and a reader in `src/shared/settings.ts`.

- **Slots of the Workspace page** — `src/ui/slots.ts` declares where the panels of other plugins go: the tabs of the right
  panel, the branch seat under the chat and the bottom part. `WorkspacesPlugin` (`src/ui/plugin.ts`) registers them.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

The plugin reads no environment variables. Workspace roots and allowed-root
policy are enforced by the core workspace registry, not by this package.

## Always on

The plugin is one of the `LOCKED_PLUGINS` of `src/backend/core/config.ts`: it is enabled on every boot and can not be turned off
or removed. Build it with the others:

```bash
# from harness/
npm run build
npm run build:plugins
```

See [plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the core workspace registry and files API.
- At least one workspace registered to the active project before the page has
  anything to show.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Workspaces page is missing** — the package is not built. Run `npm run build:plugins` and restart.
- **The file tree is empty** — the selected session has no workspace, or the
  workspace has not been browsed/registered yet.
- **A path is rejected** — the core workspace policy rejected it
  (`WORKSPACE_FORBIDDEN_ROOT`/`WORKSPACE_PATH_NOT_ALLOWED`); choose a path inside
  an allowed root.
