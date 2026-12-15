# @decaf-ts/harness-extensions-marketplace

Extensions marketplace for the decaf harness. The plugin adds the Extensions page
and the read-only catalog controller that lists installable first-party plugins
alongside their live installed and enabled state.

## What it does

The marketplace serves a curated catalog of the packages under `harness/plugins`,
not a public registry browser. Each entry describes what the plugin does, gives
its npm spec and source path, and is merged at request time with the loader's
installed/enabled status. Installing is deliberately **not** a raw REST call: the
page hands an approval-gated `harness_plugins` install action to the tool plane,
and installation never auto-enables the plugin.

## What it contributes

- **Extensions page** at `/extensions` — browse and manage installable harness
  plugins.
- **Catalog controller** at `/marketplace` — `GET /marketplace/catalog` returns
  the catalog with live state, and `GET /marketplace/catalog/:id` returns one
  entry.
- **Curated catalog data** — every first-party plugin package, its name,
  description, category, tags, npm spec, source path, and detail path.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

The plugin reads no environment variables. The catalog is curated in package
data (`MARKETPLACE_CATALOG_ENTRIES`) and carries its own revision. Installed and
enabled state comes from the live plugin loader.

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
PLUGINS__ENABLED__0=@decaf-ts/harness-extensions-marketplace node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/extensions-marketplace` in place and needs no npm-workspace
symlink. `PLUGINS__MODE=npm` loads npm-installed modules instead. Disabling the
plugin removes the page and the `/marketplace` controller; the core installed
list at `GET /plugins` and per-plugin detail remain. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the core plugin loader.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Extensions page is missing** — this plugin is not enabled. Add its
  package name to `PLUGINS__ENABLED__N` and reboot, or enable it from Extensions.
- **An installed plugin is not listed** — the catalog is curated first-party
  data; third-party packages are managed through the core Installed list.
- **Install does nothing from the page** — installs are approval-gated and run
  through the `harness_plugins` tool, not the catalog controller.
