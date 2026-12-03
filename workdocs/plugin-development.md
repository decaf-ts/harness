# Plugin Development

This is the developer-facing plugin API for `@decaf-ts/harness`. It covers the
package manifest, the authoring SDK, `BundleContext`, the extension points, the
lifecycle, and the panel/slot model. For the surrounding architecture read
[`workdocs/architecture.md`](./architecture.md); for code-adjacent invariants
read `src/plugins/AGENTS.md` and `PARITY.md` §4.3.

## What a plugin is

A harness plugin is an npm package whose `package.json` declares a
`decaf.harness.plugin` manifest. The package exports a module (the `entry`) that
the loader scans for decorator contributions, plugin definitions, and bundle
objects. The loader activates only packages that are allowlisted, and every
registration a plugin makes is reversible.

Version 2 is the standard manifest:

```json
{
  "name": "@acme/harness-notes",
  "version": "1.0.0",
  "type": "module",
  "main": "./lib/esm/index.js",
  "decaf": {
    "harness": {
      "plugin": {
        "apiVersion": 2,
        "id": "notes",
        "capabilities": ["panels", "models", "tools", "services", "events"],
        "entry": "./lib/esm/index.js"
      }
    }
  }
}
```

| Field | Required | Meaning |
|:--|:--|:--|
| `apiVersion` | v2 | `2` selects the entry-scan path. |
| `id` | v2 | Stable id used by the contribution catalog and `BundleContext.pluginId`. |
| `entry` | v2 | Module scanned for contributions and bundles. Defaults to the package entry. |
| `capabilities` | no | Declared capability set; recorded on the status and used to restrict the bundle context. |
| `dependsOn` | no | Dependency ranges. Recorded but **not** used for ordering or activation gating. |
| `bundles` | v1 | Legacy list of imperative bundle entrypoints. Supported as an escape hatch. |

The six shipped plugins under `plugins/*` are working v2 examples. All use
`apiVersion: 2` and `entry: "./lib/esm/index.js"`.

## Authoring SDK

`@decaf-ts/harness-plugin-sdk` lives at `harness/harness-plugin-sdk`. It is
self-contained: it depends only on the standalone plugin API packages
(`@decaf-ts/ui-decorators/plugin` and `@decaf-ts/integrations/plugins`), never
on the harness runtime.

```text
@decaf-ts/harness-plugin-sdk
├── .                 definePlugin / defineBundle / registerContributions + @panel/@page/@flow/@theme/@locale
├── ./shared          contribution models, catalog types, key/dedupe helpers
├── ./testing         mock context and assertions for unit tests
└── ./backend         type pass-through for backend plugin contracts
```

- `definePlugin({ id, contributions, setup? })` scans decorated sources,
  registers their contributions, then runs optional imperative wiring.
- `defineBundle({ name, contributions, plugins?, register? })` groups
  decorator contributions and nested plugin definitions under one bundle and
  runs the optional `register` last.
- `registerContributions(ctx, contributions)` registers a list through
  `ctx.effect`, so the host unwinds them in reverse.
- `./testing` provides `createMockBundleContext`/assertions, so a plugin's
  contributions and helpers can be tested without booting the harness.

Decorator metadata is always the source of truth. The SDK wrappers never create
a second definition path.

## Two registration styles

### 1. Decorator-first (preferred for UI and models)

Decorate decaf model classes and let the v2 entry scan collect them:

```ts
import { model, pk, prop } from "@decaf-ts/decorator-validation";
import { uimodel, uielement } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";

@panel({
  id: "notes.settings",
  slot: "sidebar",
  order: 60,
  weight: 1,
  width: "md",
  props: { modelId: "notes" },
})
@uimodel("ngx-decaf-notes-settings")
@model()
export class NotesSettings {
  @pk()
  id!: string;

  @prop()
  @uielement("ngx-decaf-crud-field")
  enabled!: boolean;
}
```

The loader's v2 scan finds `@panel` on the class and registers a
`PanelContribution`. No imperative call is needed.

### 2. Bundle (preferred for tools, services, routes, events)

Export a `{ name, register }` bundle object from the entry:

```ts
import { defineBundle } from "@decaf-ts/harness-plugin-sdk";
import { NotesSettings } from "./shared/notes-settings.model";
import { NotesTool } from "./backend/notes.tool";

export const notesBundle = defineBundle({
  name: "notes",
  contributions: [NotesSettings],
  async register(ctx) {
    ctx.effect(ctx.tools.register(new NotesTool()));
    ctx.effect(
      ctx.bus.register("tools/post-execute", "serial", async (payload) => {
        // observe tool results
        return payload;
      })
    );
  },
});

export const bundles = [notesBundle];
```

Every registration must be reversible. `ctx.effect(disposer)` is the only
containment mechanism on disable/uninstall.

## BundleContext

`register(ctx)` receives the live service graph plus an effect collector.

| Field | Purpose |
|:--|:--|
| `context` | decaf `Context` for the registration. |
| `bus` | `EventBus` — reversible event handlers. |
| `registry` | `HarnessRegistry` capability locator. |
| `sessions` | append-only session log. |
| `tools` | tool registry (reversible `register`). |
| `prompts` | prompt sections and tool schemas. |
| `skills` | skill-provider registry. |
| `skillCatalog` | optional `SkillCatalogPublisher`. |
| `agents` | turn/step loop. |
| `llm` | LLM provider selector. |
| `plugins` | optional live `PluginLoaderService`. |
| `plugin` | `InstalledPlugin` identity. |
| `pluginId` / `apiVersion` | manifest identity and negotiated API version. |
| `contributions` | optional server-plane `ContributionRegistry`. |
| `effect(disposer)` | collect a reversible effect. |
| `registerModel(Model)` | flavour a persisted model before the Nest module is built. |
| `registerController(controller)` | mount a plugin Nest controller before the Nest module is built. |
| `enableSse()` | mount the SSE bridge for plugins that stream frames. |
| `registerPanel/Page/FlowStep/Theme/LocaleNamespace(contribution)` | register a declarative contribution imperatively. |
| `registerLlmProvider(contribution)` | register an LLM provider with `LlmSelector` and the catalog. |
| `registerService(key, service)` | register a plugin-provided service value. |

## Extension points

| Surface | How to extend |
|:--|:--|
| Tools | Subclass `Tool` and `ctx.tools.register(...)`; push the disposer through `ctx.effect`. |
| Prompt sections / tool schemas | `ctx.prompts.section(...)` / `ctx.prompts.tools(...)`. |
| Events | `ctx.bus.register(channel, mode, handler)`; dispose via `ctx.effect`. |
| Session event types | `sessionEventTypes.register(definition)`; set `messageRole`/`messageField` to make it message-producing. |
| Persisted models + REST | `ctx.registerModel(Model)` before the Nest module is built; `for-nest` generates the routes. |
| Controllers / routes | `ctx.registerController(Controller)` before the Nest module is built. |
| Skill providers | Implement `discover`/`load` (optional `save`/`watch`) and `ctx.skills.registerProvider(...)`. |
| LLM providers | `@llmProvider({ id, models })` on a service class, or `ctx.registerLlmProvider(...)`. |
| UI panels/pages/flows | `@panel`/`@page`/`@flow` decorators or `ctx.registerPanel`/`Page`/`FlowStep`. |
| Themes / locales | `@theme`/`@locale` decorators or `ctx.registerTheme`/`registerLocaleNamespace`. |
| Services | decaf `@service("key")` on the class, or `ctx.registerService(key, value)`. |
| Assets | Resolve `shared:`/`ui:`/`backend:`/`assets:`/`theme:`/`locale:` references through `PluginAssetResolver`. |

## Panels, slots, and dynamic rendering

A panel targets a host slot through `PanelContribution.slot`. The v1 vocabulary
is frozen at `sidebar`, `dock`, `chat-region`, `pages`, and `desktop.overlay`.
A dotted target resolves to its root outlet. The app mounts `sidebar` and `dock`
in the shell, `chat-region` in the chat page, `pages` through
`decaf-page-outlet`, and the desktop overlay at the app root.

There is no `@slot` decorator, no slot registry, and no `DynamicModelBuilding`
class. The panel body is a decorated decaf model rendered through:

`@uimodel`/`@uilayout`/`@uielement`/`@uilayoutprop` → `ModelRendererComponent`
→ `Renderable.render` → `RenderingEngine` → `NgxRenderingEngine`.

Ordering uses `order` (server and client) and `weight` (client only). Width uses
a preset or CSS width. Layer/stacking controls (`layer`, `z`, `position`,
`pointerEvents`) apply to the desktop overlay. Same-plugin keys replace;
different plugins partition by `pluginId`, so two plugins can ship the same
`kind:id` without either disappearing. See `PARITY.md` §4.3 for the exact
precedence and known gaps.

## Lifecycle

1. **Discover.** The loader scans configured roots and reads manifests.
2. **Allowlist.** Only `plugins.enabled` packages activate; `plugins.disabled`
   wins. Discovery alone never runs a plugin.
3. **Activate.** Entry modules are imported through `ObjectLoader`; decorator
   contributions and LLM providers register; definitions and bundles run
   `register(ctx)`. A failure unwinds the pending effects and previously
   registered bundles and raises `PluginLoadError`.
4. **Disable / enable.** Disposers unwind in reverse order; enabling
   re-registers. Tools, prompts, events, LLM providers, and UI contributions are
   live-reversible; model routes are not.
5. **Install / remove / update.** Available only through the approval-gated
   `harness_plugins` tool. Install never activates.

## Testing a plugin

The harness test layout is `tests/unit/**` and `tests/integration/**` with
`.test.ts` suffixes. Plugins are tested against the real loader and real
bundles, not mocks:

- Build the plugin before the test (`npm run build:plugins`).
- Load the real `PluginLoaderService` over the plugin's `package.json` and
  built entry.
- Boot a real server with the plugin allowlisted and assert its effects end to
  end.
- Use `@decaf-ts/harness-plugin-sdk/testing` for isolated contribution and
  helper tests.

The first-party plugins also keep parity fixtures under
`tests/parity/fixtures/plugins.json`; update the fixture when a panel id,
component, REST route, or upstream transcript source changes.

## Trust and safety

Enabling a plugin grants it full process-level trust: it runs in the harness
process with the service graph, environment (including LLM credentials), the
persistence root, and network access. `effect()` disposers are containment for
reversible registrations, not a sandbox. Only run plugins you trust as much as
the harness itself. `harness_plugins` requires approval on every action because
enable and install are trust-boundary changes. There is no plugin-market browsing
surface and no vm-based runner.

## Reference

- `PARITY.md` §1 — upstream admission mapping.
- `PARITY.md` §4.3 — validated extension surfaces, panel/slot model, precedence.
- `src/plugins/AGENTS.md` — loader, manifest, `BundleContext`, lifecycle,
  trust model, and testing rules.
- `harness-plugin-sdk/src/**` — SDK source and examples.
- `plugins/terminal`, `plugins/workflow`, `plugins/files`, `plugins/gen-ui`,
  `plugins/memory`, `plugins/modlens` — shipped plugin packages.
