# Plugin loading modes, harness workspaces, and `mmpm`

This page records the distinction between three different "workspace" concepts
and the two supported plugin loading modes. It is the reference for the plugin
loader (`src/plugins/PluginLoaderService.ts`) and the boot path
(`src/server/bootstrap.ts`).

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

## Creator mode gating

Creator mode is only available in **`source`** loading mode, because creator
scaffolding works against plugin source folders.

- In `npm` mode the `@decaf-ts/harness-creator` bundle is never registered: no
  creator skills, no creator theme, no creator bundle. Boot activation skips it
  with an informational log and does **not** fail.
- An explicit `enable("@decaf-ts/harness-creator")` in `npm` mode raises a
  `PluginLoadError` so the caller gets a clear reason; this never happens during
  boot.
- In `source` mode creator mode behaves as before and still degrades
  gracefully when the gated decaf subset is locked.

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
MMPM_PLUGIN_MODE=npm npm run mmpm   # npm-module mode, creator unavailable
```

## Verification

- `npx tsc -p tsconfig.json --noEmit`
- `npm run test:unit -- plugin-loading-modes`
- Boot with `npm run mmpm` and read the printed plugin status table.
