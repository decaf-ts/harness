# Plugin loading modes, harness workspaces, and `mmpm`

This page records the distinction between three different "workspace" concepts
and the two supported plugin loading modes. It is the reference for the plugin
loader (`src/backend/plugins/PluginLoaderService.ts`) and the boot path
(`src/backend/server/bootstrap.ts`).

## Three things that are not the same

| Concept | What it is | Where it lives |
|:--|:--|:--|
| **Harness workspace** | A folder on the computer that an agent can browse and work in. Created by the user inside a project. | Persisted through `WorkspaceRegistry` (`harness_workspaces`); unrelated to plugin code. |
| **npm workspaces** | The `workspaces` field in `package.json` (`["harness-plugin-sdk", "plugins/*"]`) that lets one `npm install` link sibling packages into `node_modules`. | `package.json`; a developer/build convenience only. |
| **Plugin loading mode** | How the loader resolves plugin packages at boot. | `PLUGINS__MODE` (`source` \| `npm` \| `auto`). |

A harness workspace is **never** used to find plugin code, and the harness does
**not** require npm workspaces to boot. An npm-workspace checkout happens to
symlink `plugins/*` into `node_modules`, but that is not required: the loader
can read the built plugin packages from their own folders.

## Loading modes

`PLUGINS__MODE` (also `pluginLoadingMode` in `HarnessBootstrapOptions`):

- **`source`** — load each plugin from its compiled package folder in place,
  for example `harness/plugins/<name>` after `npm run build:plugins`. The
  package's own `decaf.plugin` manifest entry is imported directly. Nothing is
  copied and no `node_modules` tree or npm-workspace link is needed.
- **`npm`** — load plugins from npm-installed module trees: a configured
  `plugins.roots` root (default `process.cwd()/node_modules`) or the install
  root (`~/.decaf-harness/plugins`).
- **`auto`** (default) — resolve to `source` when compiled-source roots or
  individual plugin directories are configured, otherwise `npm`.

Source roots are configured with `PLUGINS__SOURCE_ROOTS__<n>` (folders whose
children are plugin packages) or the source-aware `install(dir, { inPlace: true })`
path. `discover()` scans compiled-source packages first, so an in-place build
wins over an npm copy of the same package name. Every plugin status reports its
`loadingMode`.

### Module snapshots and reloads

Managed reloads never import over the previous files. `update()` installs a
versioned, full-package snapshot under
`plugins/module-cache/<name>/<digest>/` (multi-file ESM and CJS entries,
including nested required modules) and switches atomically; if activation or
verification fails, the previous snapshot is restored and
`PluginManagementError` reports both the update and rollback failures. A
successful update discards the backup snapshot.

### Source vs managed uninstall

- **Managed** (installed under the install root or a managed snapshot): `remove`
  disables the plugin (awaited, bounded unwind) and deletes the managed copy and
  its module-cache snapshots.
- **Source** (loaded in place from a development checkout): the loader never
  deletes source files. `remove` performs a logical uninstall and reports the
  plugin as `uninstalled`, so it stays out of discovery/activation until
  re-installed. Built-in packages are always refused.

### Watcher (opt-in)

File-watch hot reload is available but **off by default**. Set
`PLUGINS__WATCH=true` (or `HARNESS__PLUGINS__WATCH=true`) and optionally
`PLUGINS__WATCH_DEBOUNCE_MS` (default `150`). `PluginWatcherService` watches
`watchRoots()`, ignores loader-internal paths (`node_modules`, `upstream`,
`module-cache`, backups, in-flight staging), and serializes reloads under the
per-plugin lifecycle lock. A watcher reload failure is recorded on the plugin
status without stopping the server.

Before unwinding a running plugin, `PluginLoaderService.reload()` computes the
plugin's source-tree digest under the same lifecycle lock and compares it with
the digest of the last successfully resolved source (seeded when the module
snapshot is resolved and cleared when the plugin's module snapshots are
removed, including `remove()`). If the digest is unchanged, the current plugin
status is returned with no teardown or reactivation; a changed or uncomputable
digest runs the full unwind, re-resolve, re-activate, and smoke-verify path.
The reload attempt itself never records the attempted digest: a successful
reload records the new digest when the fresh snapshot is resolved (so
same-digest skips still apply to later unchanged reloads), while a failed
reload restores the previous snapshot's digest (or deletes the entry when there
was no previous snapshot) in a `finally` block, so an unchanged-source retry
re-attempts the reload.

### Configuration is boot-time from env; runtime via config updates

Environment variables (mode, roots, enabled/disabled, registries, watcher,
sandbox limits) are read once at boot and are immutable for the process. Runtime
changes use a plugin's manifest `config` schema through
`harness_plugins { action: "update_config" }` or `POST /plugins/:id/config`,
which validates/merges (or replaces), persists, and notifies `onConfigChange`
listeners. `harness.patch.json` remains the boot-time overlay for prompt
sections, settings, and plugin enable/disable.

### Harness profiles vs Cordis row trees

Harness profiles (`base`, `web`) are compiled `BUILTIN_PROFILES`/bundle lists,
not Cordis `cordis.yml` row trees; there is no row/patch expression compiler
(no `!!js`). The practical equivalent is the patch overlay + manifest config
schema + runtime config updates. Row-level composition would require a
dedicated `plugins.entries` patch design and is intentionally not implemented.

## Creator mode gating

Creator skills and the creator console are loading-mode independent: the
`@decaf-ts/harness-creator` plugin activates in both `source` and `npm` loading
modes.

- In `npm` mode the creator plugin boots and can be enabled like any other
  plugin; its skills, theme, console controller, models, and `harness_improve`
  tool register normally (D5).
- Creator workspaces default to the persistent
  `<HARNESS__HOME>/creator-sandbox` root (`CREATOR__CONSOLE__SANDBOX_ROOT`
  override), with retention (`RETAIN_APPLIED_DAYS`, `MAX_WORKSPACES`) and boot
  reconciliation (D7). Dependency installation and network stay off by default
  (`ALLOW_DEPENDENCY_INSTALL=false`, D4).
- Local `source` proposals still require the path to be inside the configured
  creator source roots (`confineSource`); outside paths fail with a clear
  `CreatorSandboxError`.
- `files` proposals, scaffolded proposals, and registry packages work in npm
  mode without a local source directory.

## `mmpm`

`mmpm` was referenced by the user but does not exist anywhere in the umbrella
or harness. Its documented equivalent lives at **`harness/bin/mmpm.cjs`** and is
wired as **`npm run mmpm`**.

It boots the clean harness with every built plugin enabled:

- wipes and uses a dedicated data directory (`MMPM_DATA_DIR`, default
  `.harness/mmpm`) unless `MMPM_KEEP_DATA=1`;
- enables every built plugin package discovered under `plugins/*`;
- defaults to `PLUGINS__MODE=source` (compiled source in place); set
  `MMPM_PLUGIN_MODE=npm` to boot the npm-module mode instead;
- prints the loading mode, data dir, enabled list, and the post-boot
  `status()` of every plugin (enabled/disabled, loading mode, error).

```bash
npm run build            # build the harness
npm run build:plugins    # build the plugins
npm run mmpm             # source mode, all plugins enabled, clean data dir
MMPM_PLUGIN_MODE=npm npm run mmpm   # npm-module mode
```

## Verification

- `npx tsc -p tsconfig.json --noEmit`
- `npm run test:unit -- plugin-loading-modes`
- Boot with `npm run mmpm` and read the printed plugin status table.
