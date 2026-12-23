---
name: harness-plugin
description: Create, wire and enable a v2 plugin in the decaf harness (backend services/tools/controllers plus client UI contributions). Use when adding a new capability to the harness as a plugin, deciding where backend and frontend files go, attaching a panel/page to a UI slot, or registering a tool, model, controller or LLM provider. Uses plugins/dummy as the reference model.
---

# Harness plugin: create and use

A plugin is an npm package under `plugins/<name>/` (workspace) with a
`package.json#decaf.plugin` manifest. The package owns its whole capability:
`src/shared` (isomorphic models and contracts), `src/backend` (server side and
registration) and `src/ui` (its Angular components, in `src/ui/components/<name>/`;
folder rules, naming and wiring in skill `harness-ui-components`; component folder and file names never
repeat `harness` or the plugin name: its section File and folder names). Reference model: `plugins/dummy` (smallest plugin:
one `@panel` plus one Nest controller). Always copy its layout; do not invent
a new one.

## What to create, and where to read how

| You are about to | Create | Read first |
|:--|:--|:--|
| Add a capability with server and screen | one plugin that owns both | [feature-end-to-end](./references/feature-end-to-end.md) |
| Extend something that exists | nothing new: change the plugin that owns it | its `AGENTS.md` and README |
| Keep settings | a field of the plugin's one settings model | [persistence](./references/persistence.md) |
| Keep a list of records | one `@table` model, one row per record | [persistence](./references/persistence.md) |
| Share data between server, screen or plugins | one model or type in the owner's `src/shared` | [feature-end-to-end](./references/feature-end-to-end.md) |
| Draw a screen, panel, menu or dialog | often nothing: reuse or wrap | skill `harness-ui-components` |
| Draw a settings form | a decorated model, no component | skill `harness-ui-components`, `references/screen-from-model.md` |
| Draw a settings screen with parts that work together | a layout, in `src/ui/layout/` of the plugin | skill `harness-ui-components`, `references/screen-with-layout.md` |
| Bring a feature from another application | the same behaviour in our structure | [porting](./references/porting.md) |

**A feature with data and a screen needs both skills, this one and `harness-ui-components`.** Load the
two before writing the first file: with only one of them the model ends up written twice.

Authoritative docs (read before non-trivial work):
`src/backend/plugins/AGENTS.md`, `workdocs/plugin-development.md`, `workdocs/architecture.md`,
`PARITY.md` §1, §4.1, §4.3.

## 1. Scaffold

Preferred: the scaffolder shipped by `@decaf-ts/integrations`.

```bash
npx decaf-plugin my-plugin --description "..."            # id derived from name
npx decaf-plugin @decaf-ts/notes --id notes --dir notes --offline
```

Options: `-d/--dir`, `--id`, `--template-source`, `--template-path`,
`--template-ref`, `--offline`, `--dry-run`, `--cache-dir`. Use `--dry-run` first.
`plugins/dummy/.decaf-scaffold.json` records an example run (template
`plugin/v2`, `pluginApiVersion: 2`).

Manual alternative: copy `plugins/dummy` and rename package, `decaf.plugin.id`
and identifiers. Place the package in `plugins/<id>/` (the root workspaces already take
`plugins/*`) and add it to the list of the `build:plugins` script.

## 2. Layout (copy from dummy)

```
plugins/<id>/
  package.json        decaf.plugin manifest, exports, scripts
  tsconfig.json  eslint.config.js  jest.config.cjs
  AGENTS.md           boundaries (copy dummy's, adjust names)
  src/
    shared/           decorated models + pure types, imported by BOTH sides
      models/<Name>.ts     decorated models: settings, @panel / @page / @flow metadata
      constants/tables.ts  table names, prefixed with harness_
      plugin.ts         defineBundle({ name, contributions, register })
      index.ts
    backend/          server only: services, controllers, tools, models
      index.ts
      <name>.controller.ts
    ui/               client entry (./ui): components/<name>/, transport/, helpers/; never imports backend/
      public-api.ts     (or index.ts)
    index.ts          re-exports shared + backend
  theme/<id>.css      CSS-only theming (optional)
  assets/             images, fonts, locale files
  skills/             skills shipped with the plugin
  tests/unit/         *.test.ts only; Angular specs (*.spec.ts) stay beside their source in src/ui
```

Rules from `plugins/dummy/AGENTS.md`:

- Do not import host internals. Use `@decaf-ts/ui-decorators/plugin`,
  `@decaf-ts/integrations/plugins`, `@decaf-ts/integrations/plugins/sdk`.
- Every registration must be disposable through the host context.
- Theming is CSS-first; never generate a theme class or wrapper.
- Failures are `BaseError` subclasses; never raw `Error`, never `console.*`.
- **State goes through the decaf persistence. No exceptions.** Everything the
  server keeps (settings, switches, maps, imports, trust, history) is a `@table`
  model used through `ModelService`/`Repository`, so the configured adapter
  decides between file and database. Never write a JSON file by hand for it,
  even when the feature you are porting does: port the contract and the logic,
  the storage is ours. Reference: `plugins/files/src/backend/models/SessionQuotes.ts`
  with `services/FileQuotesService.ts` (`@expose("never")` when no generated CRUD
  route may reach the record). Not state: the user's own files, a project's own
  files, downloads.
- **The models come first.** Before any service, route or screen, list everything the
  plugin remembers and where each item goes:
  - **settings: one model per plugin.** A new option is a field of the settings model the plugin
    already has (`FilesSettings`, `GitSettings`, `BrowserSettings`...), never a second model. A plugin
    with settings and no settings model gets its one;
  - **a list of records** (hooks of the user, trusted files, open tabs) is its own model, one row per
    record;
  - **nothing** for what does not have to come back: see the table in
    [persistence](./references/persistence.md).

  A plugin with something to remember and no model is not started, however complete its routes and
  screens are. Before writing a model, say its name and what each row is; if that repeats one that
  exists, it is a field.
- **Settings are drawn from the model** (`@uimodel`, `@uielement`): the renderer draws the form. An
  `interface XSettings` with a hand-made form, client and transport is wrong, also when the feature
  being ported does it that way. `ctx.config` and `POST /plugins/:id/config` are for the deployment and
  give the initial value; what the user edits on a screen is saved in the row. Reference:
  `plugins/webhook/src/shared/models/WebhookSettingsForm.ts` with
  `src/backend/services/WebhookSettingsService.ts`.
- **A name used once.** A model is registered by its class name: grep `plugins` and `src` before naming a
  class, a table or a service key. The files plugin already uses `AtFile*`.
- **Export each service from `src/backend/index.ts`.** Imported only as a type, it is never registered and
  the plugin does not activate.
- Services use core `@service("<key>")` with trailing contextual args resolved
  via `logCtx(...)` (see `src/backend/core/AGENTS.md`).

## 3. Manifest (`package.json`)

```json
"decaf": { "plugin": {
  "apiVersion": 2,
  "id": "<id>",
  "capabilities": ["panels", "controllers"],
  "entry": "./dist/index.js"
}}
```

- `entry` is scanned by the loader (v2): exported classes are read for
  `@panel`/`@page`/`@flow`/`@theme`/`@locale`/`@generator` (from
  `@decaf-ts/ui-decorators/plugin`) and `@llmProvider` (from `@decaf-ts/harness`),
  plus exported `{ name, register }` bundles (array, default or named exports).
- `capabilities` is validated against `PLUGIN_CAPABILITIES`; unknown names are
  rejected. `dependsOn` is **enforced** for activation ordering: semver ranges
  are validated, activation follows deterministic topological order, missing
  dependencies leave the plugin `pending` (`missingDependencies`), and cycles
  fail with the cycle path. The host also fails closed on duplicate ids and bad
  manifest/dependency metadata.
- v1 `bundles` list is still supported as an escape hatch.
- The package `exports` should expose `.`, `./shared`, `./backend`, `./ui`
  (see `plugins/terminal/package.json`) so each side imports only its part. With
  an Angular `src/ui`, the plugin `tsconfig.json` excludes that folder and `./ui`
  serves the `shared` build until the ng-packagr build exists; the client compiles
  the component from source (wiring in `harness-ui-components`).
- `dependencies` holds only what `src/shared` imports. Packages used only by
  `src/backend` or only by `src/ui` are optional `peerDependencies`.
- No root shims: `src/index.ts` is the only file at the root of `src/`.
- Entry path differs between packages (`./dist/index.js` in `browser`, `creator`,
  and `dummy`; `./lib/esm/index.js` in most others): follow the build output of
  the package.

## 4. Backend side

`register(ctx)` receives a `BundleContext`. Push every disposer through
`ctx.effect(...)`; an unpushed registration leaks on disable.

| Need | API |
|:--|:--|
| Model-facing tool | `ctx.tools.register(new MyTool())` (`Tool` subclass) |
| Prompt section / tool schema | `ctx.prompts.section(...)` / `ctx.prompts.tools(...)` |
| Event listener | `ctx.bus.register(event, mode, handler)` |
| REST controller | `ctx.registerController(Controller)` |
| Persisted model + generated REST | `ctx.registerModel(Model)` |
| Live SSE frames | `ctx.enableSse()` |
| Skill provider | `ctx.skills.registerProvider(provider)` |
| Session event type | `sessionEventTypes.register(def)` (`src/shared/session/models.ts`) |
| LLM provider | `@llmProvider({ id, models })` on a class, or `ctx.registerLlmProvider(...)` |
| Panel/page/flow/theme/locale | decorators (preferred) or `ctx.registerPanel/Page/FlowStep/Theme/LocaleNamespace` |

Boot-time limit: models and controllers must be registered before the Nest
module is built. Tools, skills, prompts, handlers, providers and UI
contributions are reversible at runtime.

Minimal bundle (dummy):

```ts
export const dummyBundle = defineBundle({
  name: "dummy",
  contributions: [DummyPingPanel],
  register(ctx) {
    ctx.effect(ctx.registerController(DummyController));
  },
});
export default dummyBundle;
```

Controller (dummy): plain Nest `@Controller("dummy") @Get("ping")`.

Heavier backend example: `plugins/terminal/src/backend/` (services with
`@service(...)`, tool, controller, SSE, persisted model, `bundle.ts`).

### Rules of the server side

- **A tool that writes, moves or deletes files** calls `assertSandboxWrite` (`assertSandboxMkdir` for a new folder) from
  `src/backend/core/tools/sandboxWrite.ts` before it changes anything. Never a copy of that decision; a change of several files is
  refused whole.
- **A process** (shell, browser, runner): reserve its id and its place in the limit before it starts, so that two calls at once
  do not pass the limit. End it when its tab or session closes, when the session is archived, when the plugin is turned off and
  when the server stops, also when the end arrives while it is still starting. Example:
  `plugins/terminal/src/backend/services/TerminalLiveService.ts`.
- **A live stream** ends with the plugin and with the server, and drops a reader that stopped reading. Test the stop with a real
  process and an open stream.
- **A child process never receives** the harness's own variables nor the keys of the model providers, declared names included.
  Example: `plugins/terminal/src/backend/pty/environment.ts`.

## 5. Frontend side: how UI is attached

The merged client shell (`src/frontend`) does not host plugin apps or mount
generic plugin panel/page outlets. Plugins contribute metadata; the server
publishes it and the merged client consumes it through explicit registries.

Flow: decorators -> loader v2 scan -> server `ContributionRegistry` ->
`GET /plugins/ui-contributions` (+ SSE `plugin.catalog`) -> client
`ContributionCatalog` (`src/frontend/src/app/runtime/contributions/catalog.ts`)
and the Workspace right-panel registry
(`src/ui/harness/right-panel/harness-right-panel/right-panel.registry.ts`).

### Host slots and plugin vocabulary

The plugin v1 vocabulary published in the server catalog is `sidebar`, `dock`,
`chat-region`, `pages`, `desktop.overlay`; dotted sub-slots (for example
`sidebar.right.pane.tab`) resolve to their root. The merged client shell has no
plugin panel/page/overlay outlet, so those catalog slots are not mounted
generically. There is no `slot-vocabulary.ts` file in the merged tree.

The merged host shell has its own framework-neutral slot registry in
`src/ui/slots` (`@harness/slots`, kinds `single`, `keyed`, `list`, `chain`,
`hoc`) with shell regions `shell.top`, `shell.main`, `shell.bottom`,
`shell.footer`, `shell.right`, and `shell.absolute`. Page models fill them with
`@uislot(Component, slot?, props?, options?)`
(`src/ui/slots/layout-model.ts`) through `PageSlotsService`
(`src/frontend/src/app/services/page-slots.service.ts`), rendered by
`SlotOutletComponent`. This is not a plugin slot API.

The Workspace right panel is a separate ordered, signal-reactive registry
(`registerRightPanelEntry` in `src/ui/harness/right-panel/harness-right-panel/right-panel.registry.ts`).
**The plugin declares what it adds; the application names no plugin.**

- One class per plugin, `plugins/<id>/src/ui/plugin.ts`, that extends `HarnessPlugin` (`@decaf-ts/harness-core/ui/shell`) and
  is exported from the plugin's light `ui/shell` entry. It states `id`, `settings`, `panels`, `texts`, `providers` and `start()`,
  and overrides `loadSettings`/`saveSettings` only when `GET`/`PUT /<id>/settings` does not serve. Reference:
  `plugins/terminal/src/ui/plugin.ts`.
- `npm run plugin-list` writes the list of the application (also run by `npm start`, the builds and `test:frontend`). On and off
  follow the server: off, the screens leave and the injector of the plugin is destroyed; the texts and the dimmed card of the
  right panel stay.
- A service of the plugin is a plain `@Injectable()` listed in `providers`: with `providedIn: "root"` it outlives the plugin.

- One light class per panel, with `@panel` and a static `components` map from the component name to its own
  `import()`, exported from the plugin's `ui/shell`. Never a static import of a component.
- A slot without a host is ignored (`plugins/core/src/ui/plugin/panels.ts`).
- Git still works the older way, with `registerPluginPanels(...)` in `WorkspacePageModel` and its own `provide...()` in
  `app.config.ts`: do not copy that.

| Slot | Host | `props` |
|:--|:--|:--|
| `sidebar.right.pane.tab` | card and tab of the right panel | `icon`, `hostInputs`, `showInLauncher`, `settingsKey` |
| `sidebar.right.pane.tab.title` | after the title of that tab | `tab`: id of the tab |
| `chat-region.footer.branch` | branch seat under the chat | `hostInputs` |

The settings section needs no panel class: it is `settings` of the plugin, and the `@panel` of the model gives title and order.

A tab that needs functions (one tab per item, limit, close, menu, badge, restore) carries them in one static `hooks` of its
class: `plugins/terminal/src/ui/panels.ts`.

These classes live in `src/ui`, so the server never publishes them and they need no capability. Files and
browser still register by hand in `src/frontend/src/app/plugins/*-panel.registration.ts`: do not copy that.

What an entry of the right panel can do (several tabs, end of a tab, menu entries, unsaved mark, badge,
`restore`) is in `src/ui/harness/right-panel/harness-right-panel/README.md`: read it before adding one.

A plugin that is off registers no route. Its settings section must open anyway, with the switch that turns it on, and load its
values only when it is on (`src/frontend/src/app/pages/settings/plugin-settings.registry.ts`).

The plugin only chooses `slot: "..."` in `@panel`/`@page`. There is no `@slot`
decorator and no plugin slot registry. A new root slot needs a server-side
vocabulary change and a client outlet/consumer; in the merged shell that
consumer must be wired explicitly.

### Panel body: two options

1. Decorated model (no Angular code): `@panel({...})` + `@uimodel(...)` +
   `@uielement(...)` on a `@model()` class. Rendered by `ModelRendererComponent`
   -> `Renderable.render` -> `RenderingEngine` -> `NgxRenderingEngine`.
   Example: `plugins/terminal/src/shared/models/TerminalSettings.ts`.

   ```ts
   @panel({ id: "x.settings", slot: "sidebar", title: "X", order: 60 })
   @uimodel("ngx-decaf-crud-form")
   @model()
   export class XSettings extends Model {
     @prop() @uielement("ngx-decaf-crud-field", { label: "Enabled", type: "boolean" })
     enabled = true;
   }
   ```

2. Custom component: set `component: "<ComponentName>"` on the panel (dummy:
   `slot: "dock"`, `component: "DummyPluginPanelComponent"`). Needed for browser
   APIs (microphone, canvas, ...). The component lives in the plugin,
   `plugins/<id>/src/ui/components/<name>/`, exported from the plugin `ui` entry
   and imported by the client as `@decaf-ts/harness-<id>/ui` (see
   `harness-ui-components`; reference: `plugins/terminal/src/ui`, imported as
   `@decaf-ts/harness-terminal/ui`; `plugins/browser/src/ui` predates that layout). In
   the merged shell there is no generic `PluginUiModuleLoader` or
   `contribution-renderer`: the component is drawn only in the slots of the table above, through the loader
   its class carries; a component drawn by name through `@Dynamic()` needs a static import, or tree-shaking
   drops it.

Ordering: `order` (server catalog sorts by `order`, then `id`) and client
metadata fields (`weight`, `width`, `layer`, `z`, `position`, `pointerEvents`)
that have no consumer in the merged shell until the pre-merge panel outlet is
ported. Same-plugin key replaces; different plugins partition by `pluginId`.

### Themes, locales, assets

- `@theme({ name, stylesheets })` publishes theme metadata in the server
  catalog and serves the CSS at `GET /plugins/:id/theme/:file` with a realpath
  containment check. The pre-merge client theme pipeline
  (`PluginAssetResolver`, `ThemeService`, token policy) is not ported into the
  merged shell; the app theme is `src/frontend/src/app/app.theme.ts` plus
  per-component Tailwind class maps.
- `@locale({ namespace, files })` publishes locale contributions in the server
  catalog; the pre-merge client namespace merge is not ported, while core
  en/pt i18n remains wired in `app.config.ts`.
- Plugin asset URLs are served under `/plugins/:id/...`
  (`GET /plugins/:id/ui/index.js`, `GET /plugins/:id/theme/:file`); plugins with
  their own assets serve them from their controllers.

## 6. Build, enable, verify

```bash
npm run build:plugins                 # builds the first-party plugin workspaces
npm --prefix plugins/<id> run build   # single plugin
npm --prefix plugins/<id> run test:unit
```

Activation is allowlist-only. Install does not activate. The plugins of
`DEFAULT_ENABLED_PLUGINS` (`src/backend/core/config.ts`) are on in every boot, and the ones of `LOCKED_PLUGINS`
(same file) can never be turned off; a new one in either needs the owner's word.

- Config: `PLUGINS__ENABLED__0=<package-name>` (`plugins.enabled`);
  `plugins.disabled` always wins, except over `LOCKED_PLUGINS`.
- Runtime: `POST /plugins/<id>/enable` / `disable`, or the approval-gated model
  tool `harness_plugins` (`list|enable|disable|install|remove|update`).
- Discovery roots: `plugins.roots` (`PLUGINS__ROOTS__N`), `process.cwd()/node_modules`,
  `~/.decaf-harness/plugins`.
- Verify: `GET /plugins` (status, `trustModel: "process"`) and
  `GET /plugins/ui-contributions` (catalog revision includes the panel).

Trust: an enabled plugin runs in-process with the full service graph,
environment (LLM credentials) and network. No sandbox. Enable/install are
trust-boundary changes.

## 7. Tests

Tests live in the harness `tests/unit` + `tests/integration` (and the plugin's
own `tests/unit`), `.test.ts`, using `@decaf-ts/utils/tests` reporting helpers.
Prefer the real `PluginLoaderService` over a built plugin; run
`npm run build:plugins` first. The SDK provides `createMockBundleContext` in
`@decaf-ts/integrations/plugins/sdk/testing` for contribution-level tests.

## 8. Checklist for a new plugin

1. Scaffold or copy `plugins/dummy`; set name, `id`, `capabilities`, `entry`.
   Then write the list of what the plugin remembers: which items are fields of its settings model,
   which are a list of records, which are not kept. Put it in the plan or the report. "Nothing" is an
   answer to write down, not to assume.
2. Put decorated models in `src/shared/`, server code in `src/backend/`, and
   UI components in the plugin's `src/ui/components/<name>/`; `src/ui` never
   imports `src/backend`.
3. Pick the slot from the fixed plugin v1 vocabulary; add `component` only if
   needed, and wire a custom component into the merged client explicitly (for
   example the Workspace right-panel registry).
4. Register everything through `ctx.effect(...)`.
   State: each `@table` model registered with `ctx.registerModel(...)`; no second settings model;
   search your
   diff for `writeFile`, `.json`, `localStorage`, `ctx.config` and `interface .*Settings`
   before reporting done. Then prove it: save, restart the server, read it back.
5. Add the package to `build:plugins`.
6. Build, add to `plugins.enabled`, check `/plugins` and `/plugins/ui-contributions`.
7. Update `PARITY.md` (harness-change rule) and the plugin's `AGENTS.md`.

## Not verified when this skill was written

- Where exactly the pre-merge `chat-region` outlet sat inside the chat page
  relative to the composer: the merged shell does not port the plugin panel
  outlet; the workspace chat is composed in `WorkspacePageModel` with
  `@harness/agent`.
