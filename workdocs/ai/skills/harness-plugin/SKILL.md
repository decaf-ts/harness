---
name: harness-plugin
description: Create, wire and enable a v2 plugin in the decaf harness (backend services/tools/controllers plus client UI contributions). Use when adding a new capability to the harness as a plugin, deciding where backend and frontend files go, attaching a panel/page to a UI slot, or registering a tool, model, controller or LLM provider. Uses plugins/dummy as the reference model.
---

# Harness plugin: create and use

A plugin is an npm package under `plugins/<name>/` (workspace) with a
`package.json#decaf.plugin` manifest. One package holds both the server side and
the client contribution. Reference model: `plugins/dummy` (smallest plugin:
one `@panel` plus one Nest controller). Always copy its layout; do not invent
a new one.

Authoritative docs (read before non-trivial work):
`src/plugins/AGENTS.md`, `workdocs/plugin-development.md`, `PARITY.md` §1, §4.1, §4.3,
`src/client/AGENTS.md`.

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
and identifiers. Place the package in `plugins/<id>/` and add it to the root
workspaces and the `build:plugins` script.

## 2. Layout (copy from dummy)

```
plugins/<id>/
  package.json        decaf.plugin manifest, exports, scripts
  tsconfig.json  eslint.config.js  jest.config.cjs
  AGENTS.md           boundaries (copy dummy's, adjust names)
  src/
    shared/           decorated models + pure types, imported by BOTH sides
      <name>.model.ts   @panel / @page / @flow / @locale / @theme metadata
      plugin.ts         defineBundle({ name, contributions, register })
      index.ts
    backend/          server only: services, controllers, tools, models
      index.ts
      <name>.controller.ts
    ui/               client only: components, outlets (re-export models here)
      index.ts
    index.ts          re-exports shared + backend
  theme/<id>.css      CSS-only theming (optional)
  assets/             images, fonts, locale files
  skills/             skills shipped with the plugin
  tests/unit/         *.test.ts only (no .spec.ts, no tests under src/)
```

Rules from `plugins/dummy/AGENTS.md`:

- Do not import host internals. Use `@decaf-ts/ui-decorators/plugin`,
  `@decaf-ts/integrations/plugins`, `@decaf-ts/integrations/plugins/sdk`.
- Every registration must be disposable through the host context.
- Theming is CSS-first; never generate a theme class or wrapper.
- Failures are `BaseError` subclasses; never raw `Error`, never `console.*`.
- Services use core `@service("<key>")` with trailing contextual args resolved
  via `logCtx(...)` (see `src/core/AGENTS.md`).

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
- `capabilities` and `dependsOn` are informational. The host fails closed on
  unknown capabilities, duplicate ids and bad dependencies.
- v1 `bundles` list is still supported as an escape hatch.
- The package `exports` should expose `.`, `./shared`, `./backend`, `./ui`
  (see `plugins/terminal/package.json`) so each side imports only its part.
- Entry path differs between packages (`./dist/index.js` in dummy,
  `./lib/esm/index.js` in terminal): follow the build output of the package.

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
| Session event type | `sessionEventTypes.register(def)` (`src/core/session/models.ts`) |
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

## 5. Frontend side: how UI is attached

The client does not host plugin apps. Plugins contribute metadata; the shell
renders it.

Flow: decorators -> loader v2 scan -> server `ContributionRegistry` ->
`GET /plugins/ui-contributions` (+ SSE `plugin.catalog`) -> client
`ContributionRegistry` -> `<decaf-slot>` / `<decaf-page-outlet>` mount it.

### Slots (fixed, not model-driven)

Vocabulary is frozen in `src/client/app/plugins/slot-vocabulary.ts`:
`sidebar`, `dock`, `chat-region`, `pages`, `desktop.overlay`. Dotted
sub-slots (`sidebar.right.pane.tab`) resolve to their root. A contribution
with an unknown root is silently not mounted.

Outlets are hard-coded in client templates:

| Slot | Outlet |
|:--|:--|
| `sidebar` | `src/client/app/shell/app-shell.component.html` |
| `dock` | `src/client/app/shell/app-shell.component.html` |
| `desktop.overlay` | `<decaf-desktop-overlay />` in the shell |
| `chat-region` | `src/client/app/pages/chat/chat.page.html` |
| `pages` | `<decaf-page-outlet>` via `/plugins/pages/:pageId` |

The plugin only chooses `slot: "..."` in `@panel`/`@page`. There is no `@slot`
decorator and no slot registry. A new root slot needs: an outlet in a client
template, a name in `PLUGIN_V1_SLOTS`, and a minor `apiVersion` bump.

### Panel body: two options

1. Decorated model (no Angular code): `@panel({...})` + `@uimodel(...)` +
   `@uielement(...)` on a `@model()` class. Rendered by `ModelRendererComponent`
   -> `NgxRenderingEngine`. Example: `plugins/terminal/src/shared/models/terminal-settings.model.ts`.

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
   APIs (microphone, canvas, ...). The component ships in `src/ui/` and is loaded
   by the client `PluginUiModuleLoader` from `/plugins/<id>/ui/index.js`
   (or `HARNESS_PLUGIN_UI_BASE`). Loading is best-effort: restrictive CSP,
   `HARNESS_PLUGIN_UI_DYNAMIC=false`, a missing route or a rejected import fall
   back to model rendering. Components using `@Dynamic()` must be pinned in
   `src/client/app/dynamic-components.ts`, or production tree-shaking drops them.

Ordering: `order` (server + client) and `weight` (client only). Width: preset
or CSS. Layer/z/position/pointerEvents only for the desktop overlay.
Same-plugin key replaces; different plugins partition by `pluginId`.

### Themes, locales, assets

- `@theme({ name, stylesheets })` -> `<link data-plugin data-theme>`; only
  allowlisted token families (`--dsw-alias-*`, `--dsh-*`) may be overridden;
  scope under `:root[data-decaf-plugin-theme="<id>"]` and
  `[data-plugin-id="<id>"]`; private tokens `--ds-plugin-<id>-*`.
- `@locale({ namespace, files })` -> merged via `TranslateService`.
- Asset references (`shared:`, `ui:`, `backend:`, `assets:`, `theme:`,
  `locale:`) resolve through `PluginAssetResolver` to
  `/plugins/<id>/<root>/<path>`.

## 6. Build, enable, verify

```bash
npm run build:plugins                 # builds the first-party plugin workspaces
npm --prefix plugins/<id> run build   # single plugin
npm --prefix plugins/<id> run test:unit
```

Activation is allowlist-only. Install does not activate.

- Config: `PLUGINS__ENABLED__0=<package-name>` (`plugins.enabled`);
  `plugins.disabled` always wins.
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
2. Put decorated models in `src/shared/`, server code in `src/backend/`,
   client code in `src/ui/`.
3. Pick the slot from the fixed vocabulary; add `component` only if needed.
4. Register everything through `ctx.effect(...)`.
5. Add the package to the workspaces and `build:plugins`.
6. Build, add to `plugins.enabled`, check `/plugins` and `/plugins/ui-contributions`.
7. Update `PARITY.md` (harness-change rule) and the plugin's `AGENTS.md`.

## Not verified when this skill was written

- How a string `component` name in `@panel` is resolved to a class at runtime
  (read `src/client/app/plugins/contribution-renderer.component.ts` and
  `PluginUiModuleLoader`).
- Where exactly the `chat-region` outlet sits inside the chat page relative to
  the composer.
- Whether the workspaces/`build:plugins` lists need manual edits for a new
  package (check root `package.json`).
