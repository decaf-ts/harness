# @decaf-ts/harness-workspaces

Workspaces surface for the decaf harness. The plugin adds the page where a
person browses and switches project workspaces, plus the workspace file tree in
the session inspector.

## What it does

A **harness workspace** is a folder on the computer that an agent can browse and
work in. It is not an npm workspace and it is not a plugin-loading root. This
plugin contributes the browsing surfaces; the workspace registry, the files API,
and branch coordination live in harness core, so registered workspaces remain
usable when the plugin is disabled.

## What it contributes

- **Workspaces page** at `/workspaces` — browse, select, and switch the
  workspaces registered to a project.
- **Workspace Files inspector tab** — a file tree for the selected workspace,
  scoped to workspace sessions. Selecting files feeds the workspace explorer and
  the `@path` reference flow.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

The plugin reads no environment variables. Workspace roots and allowed-root
policy are enforced by the core workspace registry, not by this package.

## Enable and disable

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest. Build it, then allowlist it at boot:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-workspaces node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/workspaces` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. Disabling the plugin
removes the page and inspector tab; registered workspaces and files stay in
core. See [plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the core workspace registry and files API.
- At least one workspace registered to the active project before the page has
  anything to show.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Workspaces page is missing** — the plugin is not enabled. Add its
  package name to `PLUGINS__ENABLED__N` and reboot, or enable it from Extensions.
- **The file tree is empty** — the selected session has no workspace, or the
  workspace has not been browsed/registered yet.
- **A path is rejected** — the core workspace policy rejected it
  (`WORKSPACE_FORBIDDEN_ROOT`/`WORKSPACE_PATH_NOT_ALLOWED`); choose a path inside
  an allowed root.
