---
name: harness-plugin-publish
description: Build, test, install, enable, update and remove a v2 decaf harness plugin package. Use when packaging a plugin, installing it into a running harness or cutting a release. To write the plugin itself, see creator-mode.
---

# Publish a harness plugin

> Install does not activate. Enable is a separate, approval-gated step with process-level trust (full service graph,
> environment, secrets, network).

## Layout

The one of `plugins/dummy`: `src/shared/`, `src/backend/` (`bundle.ts`), `src/ui/` (`plugin.ts`, `shell.ts`,
`components/`), `tests/unit/`, `package.json` with `decaf.plugin` (`apiVersion: 2`, `id`, `capabilities`, `entry`,
and `settings` when it has a settings model). Do not use `npx create-decaf-plugin`: it writes an older structure.

`capabilities` are checked against `PLUGIN_CAPABILITIES`; unknown names are refused. `dependsOn` (plugin id to semver
range) orders activation. Declare `decaf.plugin.control` (or a `kind: "control"` contribution) with the plugin's
allowlisted commands/tools/skills/actions, form schemas and risk/tier/approval classifications so the automatically
inferred dcp-1 control surface exposes them safely; unclassified mutations stay fail-closed.

## Build and test

```bash
npm run build        # in the plugin folder
npm test
```

In the repository, also add the plugin to `build:plugins`; it needs no install there. A folder outside it needs the
harness packages in a `node_modules` above it. Tests are `tests/unit/**/*.test.ts`.

## Install, enable, remove

`harness_plugins`; `list` is free, every other action asks approval.

```jsonc
{ "action": "install", "target": "/abs/path/notes" }   // or an npm spec
{ "action": "enable", "target": "harness-notes" }
{ "action": "disable", "target": "harness-notes" }
{ "action": "update", "target": "harness-notes" }      // keeps the enable state, restores on failure
{ "action": "remove", "target": "harness-notes" }
```

`harness_plugins update` of a console scaffold fails (its source is gone) and restores it; the creator links it again
while it is on. Change it through the console. One that was off may need turning on again after the next restart.

REST: `GET /plugins`, `POST /plugins/:id/enable`, `POST /plugins/:id/disable`, `GET /plugins/ui-contributions`.

`install` copies the package out of the repository and links no harness package: one that imports `@decaf-ts/*`, Nest
or `reflect-metadata` fails on enable unless those resolve above the install folder. Only a scaffold applied by the
creator console gets that link. Screens of an installed package are never drawn: they are compiled with the
application.

## Verify

1. `list`: enabled, no `error`.
2. Its routes answer; its tool is listed by `harness_inspect`.
3. Disable: its routes answer `404` (settings routes registered in `registerAlways` stay).

## Release

`npm pack`, check the tarball (`dist`, and `theme`, `assets`, `skills` if the plugin has them; no `.env`, token or key),
then `npm publish --access public`.
