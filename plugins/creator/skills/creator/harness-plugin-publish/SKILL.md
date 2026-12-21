---
name: harness-plugin-publish
description: Scaffold, build, test, install, verify, update, and publish a v2 decaf harness plugin package. Use when packaging a contribution as an npm plugin, running a local install against a harness, or cutting a plugin release.
---

# Publish a harness plugin

Use this when a plugin must move from source to a running harness, or from a
working package to an installable/publishable artifact.

A plugin is an npm package with a `decaf.plugin` v2 manifest. Loader v2
does not import a bundle list for decoration: it imports the package entry and
scans exported classes for `@panel`/`@page`/`@flow`/`@theme`/`@locale` and
`@llmProvider` metadata, then registers the imperative bundles the entry also
exports. Decorator metadata is authoritative; `defineBundle` is the thin
convenience, not a second definition path.

> Install does not activate. Enable is a separate, explicit, approval-gated
> step with process-level trust (full service graph, environment, secrets,
> network).

## 1. Scaffold

The v2 scaffolder ships as the `create-decaf-plugin` / `decaf-plugin` bins in
`@decaf-ts/integrations`; the former root `create-decaf-plugin` package is
retired. From the umbrella repository:

```bash
npx create-decaf-plugin @acme/notes --dir packages/notes
```

Without a global install (or when the bin is not on `PATH`), run it through the
package:

```bash
npx --package @decaf-ts/integrations create-decaf-plugin @acme/notes --dir packages/notes
npx --package @decaf-ts/integrations decaf-plugin @acme/notes --id notes --offline
```

Use `--dry-run` to list files, `--id notes` to pin the plugin id, and `-f` only
to overwrite.

The generated layout follows the v2 standard:

```text
packages/notes/
  package.json          # decaf.plugin (apiVersion 2)
  tsconfig.json  jest.config.cjs  eslint.config.js
  src/
    shared/             # decorated models + pure types used by both sides
    backend/            # services, controllers, tools, provider services
    ui/                 # client-only components
  theme/                # scoped plugin stylesheets
  assets/               # images, fonts
  skills/               # skills shipped with the plugin
  tests/                # unit/integration (tests/unit/**/*.test.ts)
```

`src/shared/` is imported by both `src/backend/` and `src/ui/`; backend-only and
client-only modules never cross.

## 2. Manifest (the contract)

```jsonc
{
  "name": "@acme/notes",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "files": ["dist", "theme", "assets", "skills"],
  "decaf": {
    "plugin": {
      "apiVersion": 2,
      "id": "notes",
      "capabilities": ["panels", "models", "skills", "services", "events"],
      "dependsOn": {}
    }
  }
}
```

- `id` matches `^[a-z0-9][a-z0-9._-]*$`; it scopes ids, events, theme tokens,
  assets, and skill names.
- `capabilities` is validated against `PLUGIN_CAPABILITIES`: `panels`,
  `models`, `tools`, `services`, `controllers`, `events`, `skills`, `llm`,
  `generator`, `commands`. Shorthand aliases normalize (`page`/`route`/`theme`
  → plural, `llm-provider` → `llm`); unknown names are rejected.
- `dependsOn` maps plugin ids to semver ranges and is **enforced**: activation
  is topologically ordered, missing dependencies leave the plugin `pending`
  (`missingDependencies`), cycles report the cycle path, and service `inject`
  is reactive.
- `compatibility.harness` (or `engines.harness`) declares the supported harness
  range; `apiVersion` must be `1` or `2`; incompatibility blocks activation and
  is reported in `PluginStatus.compatibility`/`harnessVersion`.
- Optional `config` declares the runtime config schema (bounded JSON); read it
  as `ctx.config` and subscribe with `ctx.onConfigChange`.
- Legacy bundle-only fields are not needed; keep `main`/`exports` pointing at
  the built entry.
- `files` must include everything the runtime loads (`dist`, `theme`, `assets`,
  `skills`).

### Contribution metadata (required)

Every contribution the plugin registers — panels, pages, flows, themes,
locales, generators, commands, settings tabs, widgets, tools, skills, prompts,
agents, services, controllers, routes, models, and event handlers — must carry a
human `title`/`label` and a `description`. The harness engine enumerates the
plugin's live registrations and auto-renders a `## What this plugin adds`
section in the plugin README; you must not maintain a duplicate contribution
list in the package README. Missing descriptions are kept with an explicit
marker, but first-party plugins must supply real prose so the README is
complete. Set `location` only when the kind-specific fields (route path, slot,
tool/skill name, phase) do not already convey how to reach it.

```ts
@panel({
  id: "notes.sidebar",
  slot: "sidebar",
  title: "notes.title",
  description: "Lists notes and opens the selected note.",
})
```

## 3. Build and test

From the package directory:

```bash
npm install
npm run build          # tsc -> dist
npm run test:unit      # or the harness tests, see below
npm run lint
npx tsc -p tsconfig.json --noEmit
```

In-tree plugins (`harness/plugins/*`) use the harness tree instead:
`npm run build:plugins`, then the harness suites `npm run test:unit` /
`npm run test:integration`, `npm run lint`. Non-UI tests live in
`tests/unit/**/*.test.ts`; never a sibling `test/`, never `.spec.ts`.

Use the SDK's in-memory harness for authoring checks:

```ts
import {
  assertContribution, createMockPluginContext, runBundle,
} from "@decaf-ts/harness-plugin-sdk/testing";

const context = createMockPluginContext({ pluginId: "notes" });
const { catalog } = await runBundle(notesBundle, context);
assertContribution(catalog, { kind: "panel", id: "notes.sidebar" });
context.disposeAll();
```

## 4. Package

```bash
npm pack                 # inspect the tarball contents
npm publish --access public
```

Before publish: no source maps to secrets, no `.env`/`.with-ai`/token files, no
hard-coded keys, `files` covers every runtime asset, version bumped, and the
manifest still parses. Scoped packages need `--access public`.

## 5. Install, enable, verify, remove

Use the model-facing tool (`list` is read-only and free; every mutating action
is approval-gated) or the REST surface.

```jsonc
// install a built local package directory, or an npm spec
{ "action": "install", "target": "/abs/path/packages/notes" }
{ "action": "install", "target": "@acme/notes" }

{ "action": "list" }                       // read-only, no approval; disabled by default
{ "action": "enable", "target": "@acme/notes" }
{ "action": "disable", "target": "@acme/notes" }
{ "action": "update", "target": "@acme/notes" }   // transactional; preserves enable state
{ "action": "remove", "target": "@acme/notes" }   // disable, then remove/uninstall
{ "action": "update_config", "target": "@acme/notes", "config": { } }  // merge default; merge:false replaces
```

Local install accepts a package directory (validate manifest/compatibility,
copy, roll back on failure) or an npm spec (fetched with `npm install` from the
configured registries). It never activates. `update` installs a versioned
full-package snapshot, reloads the whole module graph, and restores the previous
snapshot on failure. `remove` deletes managed copies; source plugins are
logically uninstalled (`uninstalled` status) without deleting source files.
REST equivalents: `GET /plugins`, `POST /plugins/:id/enable`,
`POST /plugins/:id/disable`, `POST /plugins/:id/config`, and the catalog at
`GET /plugins/ui-contributions`. Plugin models, controllers, and routes mount
and unmount live through the HTTP gateway (they are not in the static OpenAPI
document).

Verify after enable:

1. `harness_plugins list` -> enabled, no `error`, `trustModel: "process"`, and expected `compatibility`.
2. `harness_inspect` with no args, or `{ "provider": "plugins" }` / `{ "provider": "routes" }` -> expected model/routes/tools/skills/prompt sections present.
3. `GET /plugins/ui-contributions` -> the new panels/pages/theme/locales/
   llmProviders with the plugin id.
4. Disable -> contributions and routes gone within one catalog revision (routes `404`).

## 6. Example prompt and result

Prompt: *"Package the Notes panel and install it in my harness."*

Scaffold/write the package, `npm run build`, `npm pack`, then
`harness_plugins install target=<dir>`, `enable @acme/notes`, and confirm the
panel appears in `/plugins/ui-contributions`. The package directory sits under
the managed plugin root (`~/.decaf-harness/plugins` unless configured) and the
enable is the only activation path.

## 7. Checklist

- [ ] Manifest parses (`parsePluginManifest`) with `apiVersion: 2` and known
      capabilities.
- [ ] Entry exports every decorated contribution and any imperative bundle.
- [ ] Build, typecheck, lint, and the scoped tests pass.
- [ ] Every registration in an imperative bundle is pushed through
      `ctx.effect(...)`; disable unwinds it.
- [ ] Every contribution declares a human `title`/`label` and a `description`;
      the generated plugin README is complete without a hand-maintained list.
- [ ] No secret value in source, manifest, tests, or package files.
- [ ] `files` includes `dist`, `theme`, `assets`, `skills`.
- [ ] Install leaves the plugin disabled; enable is explicit and approved.
- [ ] One commit, no branches or PRs, no agent-attribution trailers.

## 8. Upstream reconcile checklist (every phase exit)

A port is not "done" at a phase boundary until the vendored upstream is
re-checked. Run this before closing every phase, not only when an upstream bump
is announced:

- [ ] Re-read all eight pins and diff them against `UPSTREAM_REFS.md`:
      `for p in deepseek plugins/sidebar plugins/memory plugins/gen-ui
      plugins/workflow plugins/terminal plugins/modlens plugins/files; do
      git -C "$HARNESS/upstream/$p" rev-parse HEAD; done`.
- [ ] Confirm every tree is clean: `git -C upstream/<repo> status --porcelain`
      prints nothing. Never edit vendored content; re-vendor as a fresh
      checkout at the pinned hash.
- [ ] If a pin moved, diff the delta (`git -C upstream/<repo> log --oneline
      <old>..<new>` and `git diff --stat <old>..<new>`) and classify each
      changed file against the ported surface in `PARITY.md` §4.1.
- [ ] Reconcile any change that touches a ported capability; record deliberate
      divergences instead of copying blindly.
- [ ] Re-run the parity gates (`npm run parity:all` or the scoped `parity:*`
      gate) and the plugin build/tests (`npm run build:plugins`, scoped suites).
- [ ] Re-pin `UPSTREAM_REFS.md` to the actual HEADs and add a dated entry to its
      Refresh record (old → new, commit count, clean state, outcome).
- [ ] Mirror the outcome in `PARITY.md` §7 and archive raw evidence under
      `harness/workdocs/parity/<date>-<topic>.md`.
- [ ] A moved pin with no dated refresh entry is an incomplete phase exit.

## 9. Gotchas

- `install` is not `enable`; a plugin that "does nothing" is usually installed
  but not allowlisted.
- Model and controller routes mount live through `PluginHttpRegistry` (disable/
  enable/update are live); they are not in the static OpenAPI document.
- Reinstalling with `install` fails when the target exists; use `update`
  (transactional, preserves enable state, restores the prior snapshot on failure).
- `remove` deletes managed copies; source plugins are logically uninstalled
  (`uninstalled` status) without deleting source files; built-ins are refused.
- Logical scopes and the creator sandbox are not OS isolation; a plugin runs
  with process trust.
- Runtime config changes use `update_config` (merge default; `merge:false`
  replaces) or `POST /plugins/:id/config`; boot-time env is read once.
- Changing `apiVersion` or adding capabilities is an upgrade gate; fail closed
  rather than partially registering.

Token budget: sections 1-5 cover packaging and install; read 6-9 only to verify
or debug. Stay under ~1.6k tokens of skill context per release.
