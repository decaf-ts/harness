# Plugin Development

This is the developer-facing plugin API for `@decaf-ts/harness`. It covers the
package manifest, the authoring SDK, `BundleContext`, the extension points, the
lifecycle, and the panel/slot model. For the surrounding architecture read
[`workdocs/architecture.md`](./architecture.md); for code-adjacent invariants
read `src/backend/plugins/AGENTS.md` and `PARITY.md` §4.3.

## What a plugin is

A harness plugin is an npm package whose `package.json` declares a
`decaf.plugin` manifest. The package exports a module (the `entry`) that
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
    "plugin": {
      "apiVersion": 2,
      "id": "notes",
      "capabilities": ["panels", "models", "tools", "services", "events"],
      "entry": "./lib/esm/index.js"
    }
  }
}
```

| Field | Required | Meaning |
|:--|:--|:--|
| `apiVersion` | v2 | `2` selects the entry-scan path. |
| `id` | v2 | Stable id used by the contribution catalog and `BundleContext.pluginId`. |
| `entry` | v2 | Module scanned for contributions and bundles. Defaults to the package entry. |
| `capabilities` | no | Declared capability set, validated against `PLUGIN_CAPABILITIES` (`panels`, `models`, `tools`, `services`, `controllers`, `events`, `skills`, `llm`, `generator`, `commands`; singular/shorthand aliases are normalized). Unknown names are rejected. |
| `dependsOn` | no | Dependency ranges; **enforced** for ordering and activation gating. Semver ranges are validated, activation follows deterministic topological order, missing dependencies leave the plugin `pending` (`missingDependencies`), and cycles report the cycle path. Service `inject` is reactive. |
| `compatibility` | no | `compatibility.harness` (or `engines.harness`) semver range checked against the running harness alongside `apiVersion` `1\|2`; failures are reported in status and block activation/placement. |
| `config` | no | JSON-schema-style config declaration (bounded JSON: depth/node/key/array/string limits); runtime values arrive as `ctx.config` and update via `updateConfig`/`onConfigChange`. |
| `settings` | no | `{ id, title, description?, order? }`, a copy of the `@panel` of the settings model. Lists the settings section of the plugin in the settings page, on or off. |
| `onboarding` | no | `{ order?, optional?, selected?, title: { en, pt? }, description?: { en, pt? } }`: how the onboarding window's plugin step lists the plugin. No `optional` means information only, no `selected` means not ticked; absent means not listed. `title.en` is required (at most 40 characters), a description at most 80; an invalid block is ignored with one warning. |
| `reference` | no | `true` marks an example to copy. Scanning a folder skips it, so it is never installed or listed; only a directory given in `pluginDirs` loads it. A copy must remove it. |
| `bundles` | v1 | Legacy list of imperative bundle entrypoints. Supported as an escape hatch. |

The shipped packages under `plugins/*` are working v2 examples. They split
into the six parity capability ports (`terminal`, `workflow`, `files`, `gen-ui`,
`memory`, `modlens`), the merged `creator` skill plugin, the backend-only
`office` tools plugin, extension surfaces (`audit`, `inbox`, `projects`,
`workspaces`, `usage`, `runners`, `studio-agents`, `studio-workflows`, `evals`,
`extensions-marketplace`, `board`, `board-github`, `board-jira`), AI-plane and
session plugins (`browser`, `providers`, `rewind`, `session-auto-resume`,
`sandbox-bwrap`, `voice`), the `chat`, `core`, `git`, `commands`, `skills`,
`hooks`, `webhook` and `open-in-app` plugins, and `dummy`, a reference to copy that is never installed (`reference`). All use `apiVersion: 2`; most
point at `entry: "./lib/esm/index.js"`, while `browser`, `creator`, and `dummy`
build to `entry: "./dist/index.js"`. For what each package adds and how to
enable it, see the [plugin catalog](./plugin-catalog.md).

## Loading modes and activation

The loader is not tied to npm workspaces. `PLUGINS__MODE` selects how packages
are resolved:

- `source` imports the built package from `plugins/<name>` in place, so a plain
  checkout works after `npm run build && npm run build:plugins`.
- `npm` imports npm-installed modules from a configured `plugins.roots` root
  (default `process.cwd()/node_modules`) or the install root.
- `auto` (default) resolves to `source` when compiled-source roots or plugin
  directories are configured, otherwise `npm`.

Activation is still allowlist-only in every mode with disabled-wins
precedence: the effective boot allowlist is
`(plugins.enabled ∪ patch.plugins.enable) − plugins.disabled − patch.plugins.disable`,
folded before `activateAll()`. Add the package name to `PLUGINS__ENABLED__<n>`
(or the patch overlay's `plugins.enable`), and remember both `plugins.disabled`
and the patch overlay's `plugins.disable` win. `npm run mmpm`
boots every built plugin from source with a clean data directory, which is the
fastest way to exercise the whole catalog. Source roots can be scoped with
`PLUGINS__SOURCE_ROOTS__<n>`; optional file watching is opt-in via
`PLUGINS__WATCH=true` (debounced by `PLUGINS__WATCH_DEBOUNCE_MS`, default 150ms)
and ignores loader-internal paths. Creator mode is decoupled from loading mode
(D5): the creator console and skills work in `source`, `npm`, and `auto`.

Read [plugin loading modes](./plugin-loading-modes.md) for the full matrix and
creator/workspace rules.

## Authoring SDK

The generic authoring SDK lives in `@decaf-ts/integrations/plugins/sdk`. It
depends only on the standalone plugin API packages
(`@decaf-ts/ui-decorators/plugin` and `@decaf-ts/integrations/plugins`), never
on the harness runtime.

`@decaf-ts/harness-plugin-sdk@0.3.0` at `harness/harness-plugin-sdk` is a thin
harness adapter: it re-exports `@decaf-ts/integrations/plugins/sdk` and adds the
harness-specific pieces below. It still never depends on the harness runtime,
so plugin packages can be type-checked and tested without booting the server.

`@decaf-ts/integrations@1.1.0` removed the generic `./plugins/sdk/skills`
surface; the canonical `BundledSkillProvider` now lives in the harness SDK at
`./skills` and is re-exported from the SDK root. Import it from
`@decaf-ts/harness-plugin-sdk/skills`, never from the integrations SDK.

```text
@decaf-ts/integrations/plugins/sdk
├── .                 definePlugin / defineBundle / registerContributions + @panel/@page/@flow/@theme/@locale
├── ./shared          contribution models, catalog types, key/dedupe helpers
├── ./testing         generic mock context and assertions
└── ./backend         backend plugin contracts (type-only)
                      (no ./skills since 1.1.0 — use the harness SDK)

@decaf-ts/harness-plugin-sdk
├── .                 re-exports the generic SDK (incl. the ./skills provider)
├── ./shared          endpoint-shaped catalog re-exports + redaction helpers
├── ./testing         harness BundleContext mock + harness assertions
├── ./backend         re-exports @decaf-ts/integrations/plugins (and its SDK)
└── ./skills          canonical BundledSkillProvider / createBundledSkillProvider
```

Both the SDK root and `./shared` also export the shared secret-redaction
helpers the harness and the creator console use: `redactSecrets`, `redactDeep`,
`secretReferences`, `scanSecretKinds`, `collectSecretEnvironmentValues`, and the
`REDACTED` placeholder. They replace well-known token shapes, secret-named
environment values, assigned secrets (`name: value` / `name=value`), and
URL-userinfo credentials with `[REDACTED]` while preserving `${env:NAME}` /
`secret://path` references. Environment names match only as whole or
`_`-delimited segments (`KEY`, `SECRET`, `TOKEN`, `PASSWORD`/`PASSWD`,
`CREDENTIAL`, `PRIVATE`, `AUTH`, `DSN`, `CONNECTION`), so benign names such as
`AUTHOR`, `DATABASE_URL`, `HARNESS_URL`, `OAUTH_ISSUER`, `TOKENIZER`, and
`MONKEY` are not treated as secrets.

### Scaffolding a plugin

The creator console scaffolds a plugin in the current structure, without a screen (`plugins/creator/README.md`). For a
plugin with a screen, copy `plugins/dummy`. The command-line scaffolder below still writes the older structure.

`@decaf-ts/integrations/plugins/cli` ships the `create-decaf-plugin` /
`decaf-plugin` bins. They resolve the v2 plugin template and write a package
that already carries the `decaf.plugin` manifest:

```bash
npx decaf-plugin my-plugin --description "My harness plugin"
npx decaf-plugin @decaf-ts/notes --id notes --dir notes --offline
```

| Option | Meaning |
|:--|:--|
| `-d, --dir <path>` | Target directory (default: the unscoped package name) |
| `--id <id>` | Explicit plugin id (default: derived from the name) |
| `--template-source <s>` | Local directory, `.tar.gz`, or `github:owner/repo#ref` |
| `--template-path <p>` | Subdirectory inside a GitHub template repository |
| `--template-ref <r>` | Template tag or commit sha (default: the CLI pin) |
| `--offline` | Use the template cache or the embedded fallback |
| `--dry-run` | Print the files that would be written |
| `--cache-dir <path>` | Template cache root (default: `~/.cache/decaf/plugin-templates`) |

The default source is `github:decaf-ts/decaf-plugin-templates#v2.0.0` at path
`plugin/v2`; the embedded fallback ships under
`integrations/templates/plugin/v2`. The dedicated template repository is an
open release item recorded in `workdocs/release-order.md` §9.

Every template carries a `template.json` manifest (schema
`decaf.plugin.template.v2`) and a SHA-256 tree digest recorded in
`integrity.json`. The resolved ref, digest, `pluginApiVersion`, and `sdkRange`
land in the generated `.decaf-scaffold.json`; the pinned/default ref and the
embedded copy are verified against their recorded digest, and a mismatch is a
hard `PluginError`, never a silent fallback. Fetched trees cache under
`~/.cache/decaf/plugin-templates/<owner>/<repo>/<ref>` (override with
`--cache-dir` or `DECAF_PLUGIN_TEMPLATE_CACHE`), so `--offline` bootstraps from
the cache or the embedded copy without touching the network.

Template rendering is confined to the resolved template root: an absolute
source path, a `..` segment, or a symlink whose real path escapes the root is
rejected before any read, and a missing source fails loudly instead of emitting
outside the tree. A template is inert data; nothing in it executes.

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
import { pk, table } from "@decaf-ts/core";
import { Model, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uimodel, uielement } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";

@panel({
  id: "notes.settings",
  slot: "sidebar",
  title: "Notes",
  description: "Configure notes storage and synchronization.",
  order: 60,
  weight: 1,
  width: "md",
  props: { modelId: "notes" },
})
@table("harness_notes_settings")
@uimodel("ngx-decaf-crud-form")
@model()
export class NotesSettings extends Model {
  @pk()
  id!: string;

  @prop()
  @uielement("ngx-decaf-crud-field")
  enabled!: boolean;
}
```

The loader's v2 scan finds `@panel` on the class and registers a
`PanelContribution`. No imperative call is needed for the panel. The table is a
persisted model: register it with `ctx.effect(ctx.registerModel(NotesSettings))`
and save it through a service. A plugin has one settings model; a new option is
a field of it.

Every contribution — decorator or bundle — must declare a human
`title`/`label` and a `description`. The engine auto-renders all of them in the
plugin README; a contribution without a description is kept and marked
explicitly, never dropped.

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

Every registration must be reversible. `ctx.effect(disposer, options?)` is the
only containment mechanism on disable/uninstall. The disposer may be
synchronous or return a promise: unwinding awaits each disposer in reverse
registration order before continuing, bounded per disposer by
`PluginLoaderConfig.effectDisposeTimeoutMs` (default `30000` ms; `0` or
`Infinity` waits indefinitely). A disposer that throws, rejects, or times out is
logged once and recorded in `PluginStatus.unwindErrors` without blocking the
remaining disposers. Optional `{ label, group }` metadata feeds the plugin's
`PluginStatus.effects` diagnostics; both are secret-redacted, control/ANSI
stripped, and truncated to 128 characters, while recorded unwind messages are
sanitized the same way and truncated to 500 characters.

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
| `secrets` | Encrypted provider-credential store (`ProviderSecretStoreLike`: `store`, `retrieve`, `exists`, `delete`), gated by the `services` capability; lets a plugin provision, rotate, or delete provider API keys without receiving stored values back. |
| `installer` | Optional installer (`ExternalInstaller`), gated by the `services` capability: fixed plans registered in code and started by id, into `<harness home>/externals`. |
| `gpu` | Optional graphics card drivers (`GpuDrivers`), gated by the `services` capability: `card()`, and `attach(consumer)` to install the CUDA/Vulkan packs the consumer declares, with load check and fallback. |
| `commandEnvironment` | Optional builders of the environment of a command (`CommandEnvironment`), gated by the `services` capability: `childEnvironment(entries)` for Node's `spawn` and a PTY, `isolatedEnvironment(childEnvironment(entries))` for a packaged runner that spreads what it receives over `process.env`. |
| `plugins` | optional live `PluginLoaderService`. |
| `plugin` | `InstalledPlugin` identity. |
| `pluginId` / `apiVersion` | manifest identity and negotiated API version. |
| `contributions` | optional server-plane `ContributionRegistry`. |
| `config` | current validated, bounded plugin configuration object. |
| `onConfigChange(listener)` | subscribe to runtime config updates; returns a disposer. |
| `services` | `provide(key, impl)`, `resolve(key)`, `require(key)`, `replace(key, impl)` for service registration and allowed core-seam replacement. |
| `inject` | reactive service access; re-resolves when a provider changes. |
| `scope` | optional logical `ServiceScope` (`extend`, `isolate`); isolated keys raise `serviceIsolationError`. Logical scope is **not** OS isolation. |
| `effect(disposer, options?)` | collect a reversible effect; sync or async `disposer` awaited under the dispose timeout, optional redacted/truncated `{ label, group }` diagnostics (128-char cap). |
| `registerModel(Model)` | register a persisted model; the gateway mounts its generated REST routes live at any point in the plugin lifecycle (disable/enable/update are live). |
| `registerController(controller)` | mount a plugin Nest controller live through `PluginHttpRegistry`; disabling the plugin (including its `disabling` transition) makes its routes answer `404` on the next request. |
| `registerRoute(descriptor)` | mount a plain `{ method, path, handler }` HTTP route live; it can be added or removed at runtime, and disabling the plugin (including while its effects unwind) makes it answer `404`. |
| `enableSse()` | mount the SSE bridge for plugins that stream frames. Not for new code: register a source of updates in `harness-update-sources`. |
| `registerPanel/Page/FlowStep/Theme/LocaleNamespace(contribution)` | register a declarative contribution imperatively. |
| `registerLlmProvider(contribution)` | register an LLM provider with `LlmSelector` and the catalog. |
| `registerService(key, service)` | register a plugin-provided service value. |

Every surface registered through `ctx` is attributed to the owning plugin id
inside the engine (tools, skills, prompt sections/contexts/variables, services,
controllers, routes, models, and event handlers, in addition to the declarative
contributions). This attribution is what feeds the generated plugin README, so
no plugin needs to describe its own surfaces twice.

**HTTP route auth and reserved prefixes.** `registerRoute` and
`registerController` are both served by `PluginHttpRegistry`
(`src/backend/plugins/PluginHttpRegistry.ts`), which runs before the Nest router. The
harness owns `/host`, `/sse`, and `/events`: an exact reserved root is rejected
at registration (`PluginRouteError`, `400`), and a route under a reserved prefix
is authenticated by the middleware because the REST guard exempts `/host` and
the stream guard owns `/sse`/`/events`. Accepted credentials are a bearer
`HARNESS__AUTH__TOKEN` or `HARNESS__HOST__TOKEN`; on a reserved path the desktop
secret (`x-harness-desktop-secret`, from `HARNESS__HOST__DESKTOP_SECRET` /
`HARNESS__HOST__DESKTOP__SECRET`) is also accepted. With no token configured
and a loopback bind, non-reserved routes are open, but a reserved path requires
the desktop secret as soon as one is configured; a non-loopback bind without a
token rejects every plugin route with `401`. A browser CORS preflight (`OPTIONS`
with no registered route) passes through to CORS, while an explicit plugin
`options` route is a real handler and must authenticate. Disabling a plugin
starts a `disabling` transition before effects unwind; `isEnabled` already
returns `false` during the transition, so the runtime route and gated controller
answer `404` on the next request without a restart while unwinding, not only
after it finishes. The controller gate matches paths case-insensitively so a
mixed-case prefix cannot bypass it. Push the disposer returned by either method
through `ctx.effect(...)`.

## Extension points

| Surface | How to extend |
|:--|:--|
| Tools | Subclass `Tool` and `ctx.tools.register(...)`; push the disposer through `ctx.effect`. |
| Prompt sections / tool schemas | `ctx.prompts.section(...)` / `ctx.prompts.tools(...)`. |
| Events | `ctx.bus.register(channel, mode, handler)` to observe any channel; `dispatch`/`emit`/`observable` are confined to the plugin's own `plugin:<id>/*` namespace (`PluginChannelError` otherwise). Dispose via `ctx.effect`. |
| Session event types | `sessionEventTypes.register(definition)`; set `messageRole`/`messageField` to make it message-producing. |
| Persisted models + REST | `ctx.registerModel(Model)`; the gateway mounts the generated for-nest routes live (no `@routePrefix`; not in the static OpenAPI document). |
| Controllers / routes | `ctx.registerController(Controller)` or `ctx.registerRoute({ method, path, handler })`; both mount through `PluginHttpRegistry` live and answer `404` while the owning plugin is disabled (see [HTTP route auth and reserved prefixes](#bundlecontext)). |
| Skill providers | Implement `discover`/`load` (optional `save`/`watch`) and `ctx.skills.registerProvider(...)`. |
| LLM providers | `@llmProvider({ id, models })` on a service class, or `ctx.registerLlmProvider(...)`. |
| UI panels/pages/flows | `@panel`/`@page`/`@flow` decorators or `ctx.registerPanel`/`Page`/`FlowStep`. |
| Themes | Register a `ThemeContribution` as data (`@theme` for compatibility, or `ctx.registerTheme`); the visuals live in CSS (see [Theming](#theming-data--css)). |
| Locales | `@locale` decorator or `ctx.registerLocaleNamespace`. |
| Services | decaf `@service("key")` on the class, `ctx.services.provide(key, value)`, or `ctx.registerService(key, value)`. Allowed core seams (`tools`, `prompts`, `llm`, `sessions`, `agents`) can be replaced reversibly with `ctx.services.replace(...)`; protected seams are refused. |
| Config | Declare a manifest `config` schema; read `ctx.config` and subscribe with `ctx.onConfigChange(listener)`. Runtime updates use `harness_plugins update_config` or `POST /plugins/:id/config`. For the deployment only: what the user edits on a screen is a field of the plugin's settings model. |
| Message actions | Register a `message-action` contribution (`MESSAGE_ACTION_KIND`) with `messageActionKindDefinition()`; the host renders it in the per-message overflow menu and emits the selected action. See [`user-guide/rewind.md`](./user-guide/rewind.md#message-action-contribution-contract-plugin-authors). |
| Assets | Server-served plugin UI/theme assets: `GET /plugins/:id/ui/index.js` and `GET /plugins/:id/theme/:file`; plugins with own assets serve them from their controllers. The pre-merge client `PluginAssetResolver` (`shared:`/`ui:`/`backend:`/`assets:`/`theme:`/`locale:` resolution) is not ported into the merged shell. |

## Theming: data + CSS

A theme is **data plus CSS**, not a model or wrapper class. The contribution is
just `{ kind: "theme", id, name, stylesheets: string[] }`. There is no
`ThemeModel`/`createThemeModel` and no generated `*-theme.model.ts` — the
`@theme` decorator and `ctx.registerTheme` remain for compatibility, while the
imperative or decorator-free data path is the default:

```ts
// src/backend/index.ts
import type { BackendPluginContext } from "@decaf-ts/integrations/plugins";

export function registerBackend(context: BackendPluginContext): void {
  context.effect(
    context.registerTheme({
      kind: "theme",
      id: "creator",
      name: "creator",
      stylesheets: ["./theme/creator.css"],
    })
  );
}
```

All visual work is in `theme/<id>.css`, which the plugin `package.json` ships
under `"files"`. The server publishes registered themes in the contribution
catalog (`GET /plugins/ui-contributions`) and serves each referenced stylesheet
through `GET /plugins/:id/theme/:file`, resolved inside the plugin's `theme/`
directory with a realpath containment check so a traversal attempt cannot read
outside the plugin. The scaffold generates this layout (`theme/<id>.css`, no
theme model).

**Not ported into the merged shell.** The pre-merge client theme pipeline —
`PluginAssetResolver` (`shared:`/`ui:`/`backend:`/`assets:`/`theme:`/`locale:`
resolution and `resolveStylesheet` origin checks), the client `ThemeService`
(`activateTheme`/`setActiveTheme`/`deactivateTheme` and
`html[data-harness-plugin-theme]` switching), `theme-token-policy.ts`
(`HOST_THEME_TOKEN_FAMILIES`/`HOST_THEME_TOKEN_ALLOWLIST`,
`validateThemeCss`, and the unscoped-root/non-allowlisted-token findings), and
the cross-origin CSS fetch-and-validate flow are not part of the merged
`src/frontend` shell. The merged app theme is
`src/frontend/src/app/app.theme.ts` plus per-component Tailwind class maps over
Tailwind 4 tokens (dark mode via the `.dcf-palette-dark` class); plugin theme
stylesheets are published in the server catalog and served from
`/plugins/:id/theme/:file` but are not loaded by the client. See `PARITY.md`
§4.3 for the authoritative gap list.

## Panels, slots, and dynamic rendering

A panel targets a host slot through `PanelContribution.slot`. The v1 slot
vocabulary published in the server catalog is `sidebar`, `dock`, `chat-region`,
`pages`, and `desktop.overlay`; dotted targets resolve to their root. In the
merged shell there is no plugin panel outlet (`decaf-slot`), page outlet
(`decaf-page-outlet`), `/plugin-demo` page, or desktop overlay
(`decaf-desktop-overlay`) — those pre-merge client surfaces were not ported.
The merged client routes are the fixed `AppRoutes` set (`/login`, `/home`,
`/workspace`, `/usage`, `/settings`, `/settings/:plugin`), and the host shell slots
(`shell.top|main|bottom|footer|right|absolute` in `@decaf-ts/harness-core/ui/slots`, sources in `plugins/core/src/ui/slots`) are filled
by `@uislot` page models through `PageSlotsService` and rendered by
`DcfHarnessSlotOutletComponent`. Plugin catalog contributions are consumed by
`ContributionCatalog` and the side panel registry (`plugins/side-panel/src/ui/registry.ts`); a contributed
component payload has no generic client renderer yet in the merged shell.

In the browser a slot belongs to the plugin that owns the page, which declares it with
`registerPanelSlots`; the skill `harness-plugin`, "Where each side registers", has both
sides with examples (`plugins/workspaces/src/ui`, `plugins/dummy/src/ui`). A plugin owns
its UI under its own `src/ui` (`plugin.ts`, `panels.ts`, the light `shell.ts` entry and the
`./ui` export), as `plugins/voice/src/ui` and `plugins/open-in-app/src/ui` do. What every
plugin takes besides settings comes from `@decaf-ts/harness-core/ui/common`
(`plugins/core/src/ui/common.ts`); settings components and the full core UI come from
`@decaf-ts/harness-core/ui`; the plugin class is in `@decaf-ts/harness-core/ui/shell`.

There is no `@slot` decorator and no `DynamicModelBuilding`
class. The panel body is a decorated decaf model rendered through:

`@uimodel`/`@uilayout`/`@uielement`/`@uilayoutprop` → `ModelRendererComponent`
→ `Renderable.render` → `RenderingEngine` → `NgxRenderingEngine`.

Ordering uses `order` (server catalog sorts by `order`, then `id`); `weight`,
`width`, `layer`, `z`, `position`, and `pointerEvents` were consumed by the
pre-merge client panel outlet and desktop overlay, which are not ported into
the merged shell. Same-plugin keys replace; different plugins partition by
`pluginId`, so two plugins can ship the same `kind:id` without either
disappearing. See `PARITY.md` §4.3 for the exact precedence and known gaps.

## Plugin detail and the generated contribution catalogue

The Installed tab's per-plugin detail panel is driven entirely by the plugin
package, with no extra wiring. `GET /plugins/:id/detail` (keyed by package name)
reads the package's own `README.md` and `CHANGELOG.md` as bounded text (256 KiB,
truncated with a flag), reads the manifest's declared `capabilities`, redacts
the manifest description, README, CHANGELOG, and any load error through the
shared redaction helper.

The engine also enumerates **everything the plugin currently registers** and
composes a generated `## What this plugin adds` section after the package
README. The catalogue is live-state only: a disabled or uninstalled plugin
returns an empty catalogue, so there are never stale entries. Entries are
grouped by surface (panels, pages, flows, themes, locales, generators, commands,
settings tabs, widgets, tools, skills, prompts, agents, services, controllers,
routes, models, event handlers, LLM providers) and each carries:

```ts
{
  surface: string;      // e.g. "tool", "panel", "event-handler"
  id: string;           // stable contribution id / tool name / route
  label: string;        // human title, label, or deterministic fallback
  description: string;  // prose, or an explicit missing-description marker
  location: string;     // route path, slot, command/tool/skill name, API path
  type: string;         // surface-specific subtype
}
```

Ownership is recorded automatically through the plugin-scoped
`BundleContext`/`ContributionRegistry` seam for tools, skills, prompts,
services, controllers, routes, models, event handlers, and open contributions
(commands, settings tabs, widgets), so a plugin does not maintain a duplicate
list anywhere. The returned `catalogue` array and the generated `readme` /
`generatedReadme` markdown share one normalized shape, and every text field is
secret-redacted and size-bounded.

**Author rule:** every contribution must declare a human `title`/`label` and a
`description`. New first-party contributions must set both. Legacy
contributions that omit a description still appear, but the engine records the
explicit `No description provided by the plugin.` marker instead of dropping
them. Do **not** hand-maintain a contribution list in the package README — the
engine renders it.

The `description` is what a person reads in the Installed tab, so make it
explain the outcome, not the identifier. Compare:

```ts
// Weak: restates the id and tells the reader nothing.
@tool({ name: "files_search", description: "Search files." })

// Strong: names the boundary, the result, and what the model never receives.
@tool({
  name: "files_search",
  description:
    "Find workspace paths by exact or regex file name, returning only path " +
    "and kind; file content is never read or sent to the model.",
})
```

The same rule applies to panels, pages, tools, skills, settings tabs, and
widgets. A package README should explain the package's purpose, configuration,
and usage; the generated catalogue supplies the exhaustive contribution list.
Use [the plugin catalog](./plugin-catalog.md) for the cross-package view.

## Automatic control surfaces (dcp-1 plugin authors)

When the `control` plugin is enabled, `plugins/control` mirrors the live
`ContributionRegistry` into one inferred dcp-1 surface per enabled plugin (plus
the harness-core `harness` surface for built-in bundle registrations). A plugin
gets catalogue discovery, panel/page/route/form/action enumeration, navigation
(`panel.open`/`panel.focus`/`route.goto`) and generic invocation paths without
writing a surface descriptor; disabling, reloading or uninstalling the plugin
removes/refreshes the surface automatically, and the surface emits
`catalog.changed` on catalogue revisions.

Authors still **must declare control metadata** when they register
contributions. Use `package.json#decaf.plugin.control`, a `kind: "control"`
contribution, or a `control` surface entry (merged; later overrides earlier):

```jsonc
"control": {
  "title": "Notes",
  "tags": ["notes"],
  "commands": { "notes.export": { "risk": "read", "tier": "read", "requiresApproval": false } },
  "tools": { "notes_search": { "risk": "read", "tier": "app" } },
  "skills": ["notes-guide"],
  "forms": { "notes.editor": { "fields": ["title", "body"] } },
  "ops": { "notes.form.submit": { "risk": "write", "tier": "app", "requiresApproval": true } },
  "actions": { "notes.refresh": { "commandId": "notes.export" } }
}
```

Rules:

- Every contribution must keep a human title/label and description so the
  inferred catalogue and control surface are useful.
- Declare forms (fields/schema on panel/page/form contributions or in `control.forms`)
  and allowlist only the commands, tools, skills and actions the control surface
  may invoke. Unlisted items stay closed; unclassified mutations default to
  `risk: guarded`, `tier: admin`, `requiresApproval: true` (fail-closed under the
  default policy).
- Classify risk/tier/approval/phrases/backing explicitly; no blind auto-exposure
  of arbitrary controller or service methods, no credential value access, no
  approval bypass. `disabled: true`/`closed: true` closes the whole inferred
  surface; `ops.<name>.enabled: false` closes one inferred op.
- Explicit `ctx.control.registerSurface(...)` (declared `control` capability)
  remains supported; a surface with the same id is merged (explicit entries win)
  without duplicate surface ids.

## Lifecycle

1. **Discover.** The loader scans `plugins.roots` and `plugins.sourceRoots`,
   reads manifests, and validates compatibility (`compatibility.harness` /
   `engines.harness` range and `apiVersion` 1\|2), entry, and capabilities.
   Stale entries whose directory disappeared are pruned under the per-plugin
   lifecycle lock; an enabled stale plugin is first unwound (awaited, bounded
   disposer timeouts) under a `disabling` transition before removal.
2. **Allowlist.** The effective boot allowlist is
   `(plugins.enabled ∪ patch.plugins.enable) − plugins.disabled − patch.plugins.disable`,
   excluding uninstalled names, folded into the loader's trust state before
   `activateAll()`; boot `plugins.disabled` is the immutable kill-switch and
   wins over every enable source. Discovery alone never runs a plugin.
3. **Activate.** Lifecycle operations (`activate`/`enable`, `disable`,
   `setEnabled`, `update`, `updateConfig`, `remove`, and discovery prune) are
   serialized per plugin. Dependencies are resolved first (`dependsOn` semver,
   topological order); missing dependencies leave the plugin `pending` with
   `missingDependencies`, missing services appear in `missingServices`, and a
   cycle fails with the cycle path. Entry modules are imported through
   `ObjectLoader`; decorator contributions and LLM providers register;
   definitions and bundles run `register(ctx)` under an `activating`
   transition. Effect labels/groups are redacted, control/ANSI-stripped, and
   truncated to 128 characters when collected. A failure unwinds the pending
   effects and previously registered bundles with awaited, timeout-bounded
   disposal and sanitized diagnostics, and raises `PluginLoadError`.
4. **Disable / enable.** `disable()` enters a `disabling` transition so
   `isEnabled` returns `false` and plugin routes/controllers answer `404` while
   unwinding. Disposers unwind in reverse order (dependent-stop order), awaiting
   each async disposer up to `PluginLoaderConfig.effectDisposeTimeoutMs`
   (default `30000` ms; `0` or `Infinity` waits indefinitely) and continuing
   past throw, rejection, and timeout failures, which are logged once with
   sanitized labels/messages (truncated to 128/500 characters) and recorded in
   `PluginStatus.unwindErrors`. Enabling re-registers under an `activating`
   transition. Models, controllers/routes, tools, prompts, events, services,
   LLM providers, and UI contributions are live-reversible.
5. **Install / remove / update / config.** Exposed through `harness_plugins`
   (`list` is read-only and free; every mutating action is approval-gated) and,
   for config, `POST /plugins/:id/config`. Install validates manifest/
   compatibility before placement and never activates. Source plugins support a
   logical uninstall (`uninstalled` status); managed copies are removed from the
   install root. Update is transactional: a versioned full-package snapshot is
   installed under `plugins/module-cache/<name>/<digest>`, the whole module
   graph is reloaded (multi-file ESM/CJS), and on activation/verification
   failure the previous snapshot is restored (`PluginManagementError` reports
   both original and restore failures). `update_config` merges (default) or
   replaces config, persists it, and notifies `onConfigChange` listeners.
6. **Watch (opt-in).** With `PLUGINS__WATCH=true`, `PluginWatcherService`
   debounces source changes and reloads affected plugins under the lifecycle
   lock, ignoring `node_modules`, `upstream`, `module-cache`, backups, and
   in-flight staging paths. Off by default.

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
reversible registrations, not a sandbox; their awaited disposal is bounded by
the configurable timeout (and bootstrap bundle unwinders by a fixed 30000 ms
bound), and their labels/groups/unwind diagnostics are redacted and truncated,
but that containment still does not isolate plugin code. Only run plugins you
trust as much as the harness itself. `harness_plugins` gates every mutating
action (enable/disable/install/remove/update/update_config) through
`requiresApprovalFor`; read-only `list` needs no approval. Guarded-tool approval
decisions route through the approval broker by default (`GET /approvals`,
`GET /approvals/:id`, `POST /approvals/session`, `POST /approvals/:id`, SSE
`/sse/approvals/stream`); when the terminal plugin is enabled it replaces the
guard's approval handler, so guarded-tool approvals use approval-kind
`POST /terminal/interactions/:id/answer` and `/cancel` instead. Creator
`approve`/`apply`/`rollback` use the dedicated
`POST /creator/requests/:id/approve|apply|rollback` routes. All approval
mutation paths require a verified human credential (static token in
`x-harness-approval-token` or `Authorization: Bearer`, or the configured desktop
secret in `x-harness-desktop-secret`) or a single-use session nonce minted by
`POST /approvals/session`, derive the actor server-side, and fail closed with
`401` on loopback when no credential is configured; approval-kind terminal
cancellation follows the same rule. `approvalChannel` is `interactive` when
guard mode is `ask` with a configured human approval handler, otherwise
`unavailable`.
Plugin event dispatch is
confined to the plugin's own `plugin:<id>/*` channel namespace; subscriptions
may observe any channel and are disposed with the plugin. Logical scopes and
creator sandbox limits reduce reach inside the process but are **not** OS
isolation. The optional `extensions.marketplace` plugin serves a curated
first-party catalog; it is not a public registry browser and has no REST
install route, and the dynamic vm runner was intentionally dropped (D8) —
runtime improvement goes through approved plugin packages and confined creator
builds.

## Reference

- `PARITY.md` §1 — upstream admission mapping.
- `PARITY.md` §4.3 — validated extension surfaces, panel/slot model, precedence.
- `PARITY.md` §8 — Cordis gap-closure traceability (G-01…G-17, matrix rows 1–25).
- `src/backend/plugins/AGENTS.md` — loader, manifest, `BundleContext`, lifecycle,
  trust model, and testing rules.
- `harness-plugin-sdk/src/**` — SDK source and examples.
- [Plugin catalog](./plugin-catalog.md) — every first-party package and what it
  adds.
- [Plugin loading modes](./plugin-loading-modes.md) — `source`/`npm`/`auto`,
  creator gating, and `mmpm`.
- `plugins/terminal`, `plugins/workflow`, `plugins/files`, `plugins/gen-ui`,
  `plugins/memory`, `plugins/modlens` — the parity capability packages.
- `plugins/office` — standalone backend-only Office document tools plugin.
- `plugins/creator` — merged creator skill plugin.
- `plugins/extensions-marketplace`, `plugins/inbox`, `plugins/audit` — curated
  catalog, attention inbox, and append-only audit.
- `plugins/board*`, `plugins/projects`, `plugins/workspaces`, `plugins/usage`,
  `plugins/runners`, `plugins/studio-*`, `plugins/evals` — extension and
  AI-plane surfaces.
- `plugins/providers`, `plugins/rewind`, `plugins/session-auto-resume`,
  `plugins/sandbox-bwrap` — providers, rewind, restart recovery, and OS
  sandboxing.
- `plugins/chat` — the chat, on and locked: components, services and tokens;
  no table, route or tool.
- `plugins/voice` — voice dictation for the chat composer, off by default.
