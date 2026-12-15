# Plugin Development

This is the developer-facing plugin API for `@decaf-ts/harness`. It covers the
package manifest, the authoring SDK, `BundleContext`, the extension points, the
lifecycle, and the panel/slot model. For the surrounding architecture read
[`workdocs/architecture.md`](./architecture.md); for code-adjacent invariants
read `src/plugins/AGENTS.md` and `PARITY.md` §4.3.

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
| `capabilities` | no | Declared capability set; recorded on the status and used to restrict the bundle context. |
| `dependsOn` | no | Dependency ranges. Recorded but **not** used for ordering or activation gating. |
| `bundles` | v1 | Legacy list of imperative bundle entrypoints. Supported as an escape hatch. |

The 26 shipped packages under `plugins/*` are working v2 examples. They split
into the six parity capability ports (`terminal`, `workflow`, `files`, `gen-ui`,
`memory`, `modlens`), the merged `creator` skill plugin, the backend-only
`office` tools plugin, extension surfaces (`audit`, `inbox`, `projects`,
`workspaces`, `cost`, `runners`, `studio-agents`, `studio-workflows`, `evals`,
`extensions-marketplace`, `board`, `board-github`, `board-jira`), AI-plane and
session plugins (`providers`, `rewind`, `session-auto-resume`, `sandbox-bwrap`),
and the `dummy` acceptance demo. All use `apiVersion: 2`; the capability plugins
point at `entry: "./lib/esm/index.js"` while `creator` builds to
`entry: "./dist/index.js"`. For what each package adds and how to enable it, see
the [plugin catalog](./plugin-catalog.md).

## Loading modes and activation

The loader is not tied to npm workspaces. `PLUGINS__MODE` selects how packages
are resolved:

- `source` imports the built package from `plugins/<name>` in place, so a plain
  checkout works after `npm run build && npm run build:plugins`.
- `npm` imports npm-installed modules from a configured `plugins.roots` root
  (default `process.cwd()/node_modules`) or the install root.
- `auto` (default) resolves to `source` when compiled-source roots or plugin
  directories are configured, otherwise `npm`.

Activation is still allowlist-only in every mode: add the package name to
`PLUGINS__ENABLED__<n>`, and remember `plugins.disabled` wins. `npm run mmpm`
boots every built plugin from source with a clean data directory, which is the
fastest way to exercise the whole catalog. Creator mode is available only in
`source` mode; in `npm` mode its bundle is skipped at boot and an explicit
enable raises `PluginLoadError`. Read
[plugin loading modes](./plugin-loading-modes.md) for the full matrix and the
creator-gating rules.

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
import { model, pk, prop } from "@decaf-ts/decorator-validation";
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
| `secrets` | Encrypted provider-credential store (`ProviderSecretStoreLike`: `store`, `retrieve`, `exists`, `delete`), gated by the `services` capability; lets a plugin provision, rotate, or delete provider API keys without receiving stored values back. |
| `plugins` | optional live `PluginLoaderService`. |
| `plugin` | `InstalledPlugin` identity. |
| `pluginId` / `apiVersion` | manifest identity and negotiated API version. |
| `contributions` | optional server-plane `ContributionRegistry`. |
| `effect(disposer)` | collect a reversible effect. |
| `registerModel(Model)` | flavour a persisted model before the Nest module is built. |
| `registerController(controller)` | mount a plugin Nest controller before the Nest module is built; disabling the plugin makes its routes answer `404` on the next request. |
| `registerRoute(descriptor)` | mount a plain `{ method, path, handler }` HTTP route before the framework router; it can be added or removed at runtime, and disabling the plugin makes it answer `404`. |
| `enableSse()` | mount the SSE bridge for plugins that stream frames. |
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
(`src/plugins/PluginHttpRegistry.ts`), which runs before the Nest router. The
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
makes its runtime route and gated controller answer `404` on the next request
without a restart, and the controller gate matches paths case-insensitively so
a mixed-case prefix cannot bypass it. Push the disposer returned by either
method through `ctx.effect(...)`.

## Extension points

| Surface | How to extend |
|:--|:--|
| Tools | Subclass `Tool` and `ctx.tools.register(...)`; push the disposer through `ctx.effect`. |
| Prompt sections / tool schemas | `ctx.prompts.section(...)` / `ctx.prompts.tools(...)`. |
| Events | `ctx.bus.register(channel, mode, handler)`; dispose via `ctx.effect`. |
| Session event types | `sessionEventTypes.register(definition)`; set `messageRole`/`messageField` to make it message-producing. |
| Persisted models + REST | `ctx.registerModel(Model)` before the Nest module is built; `for-nest` generates the routes. |
| Controllers / routes | `ctx.registerController(Controller)` before the Nest module is built, or `ctx.registerRoute({ method, path, handler })` for a runtime route; both answer `404` while the owning plugin is disabled (see [HTTP route auth and reserved prefixes](#bundlecontext)). |
| Skill providers | Implement `discover`/`load` (optional `save`/`watch`) and `ctx.skills.registerProvider(...)`. |
| LLM providers | `@llmProvider({ id, models })` on a service class, or `ctx.registerLlmProvider(...)`. |
| UI panels/pages/flows | `@panel`/`@page`/`@flow` decorators or `ctx.registerPanel`/`Page`/`FlowStep`. |
| Themes | Register a `ThemeContribution` as data (`@theme` for compatibility, or `ctx.registerTheme`); the visuals live in CSS (see [Theming](#theming-data--css)). |
| Locales | `@locale` decorator or `ctx.registerLocaleNamespace`. |
| Services | decaf `@service("key")` on the class, or `ctx.registerService(key, value)`. |
| Message actions | Register a `message-action` contribution (`MESSAGE_ACTION_KIND`) with `messageActionKindDefinition()`; the host renders it in the per-message overflow menu and emits the selected action. See [`user-guide/rewind.md`](./user-guide/rewind.md#message-action-contribution-contract-plugin-authors). |
| Assets | Resolve `shared:`/`ui:`/`backend:`/`assets:`/`theme:`/`locale:` references through `PluginAssetResolver`. |

## Theming: data + CSS

A theme is **data plus CSS**, not a model or wrapper class. The contribution is
just `{ kind: "theme", id, name, stylesheets: string[] }`. Same-origin
stylesheets are applied as ordered `<link data-plugin data-theme data-plugin-id
data-theme-id rel="stylesheet">` elements after the core token layer;
cross-origin stylesheets are fetched and validated first and attached as
`<style>` elements with the same identity metadata once they pass. There is no
`ThemeModel`/`createThemeModel` and no generated `*-theme.model.ts` — the
`@theme` decorator and `ctx.registerTheme` remain for compatibility, but the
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
under `"files"` and `PluginAssetResolver` maps from `theme:` to
`/plugins/<id>/theme/...`.

### Active theme and token allowlist (security boundary)

A theme may restyle the host only while it is the active theme. The client
`ThemeService` sets `html[data-harness-plugin-theme="<themeId>"]` through
`activateTheme(id)` (or `setActiveTheme(id | name)`); `deactivateTheme()` clears
it and switching replaces it, so exactly one theme's host-token overrides apply
at a time. A compliant stylesheet:

- scopes every host-token override under
  `:root[data-harness-plugin-theme="<themeId>"]` and never emits an unscoped
  `:root` block;
- overrides only the allowlisted host token families `--dsw-alias-*` and
  `--dsh-*`;
- keeps plugin-private tokens (`--ds-plugin-<id>-*`) and plugin-owned DOM rules
  under `[data-plugin-id="<id>"]`.

`theme-token-policy.ts` owns that policy: `HOST_THEME_TOKEN_FAMILIES` /
`HOST_THEME_TOKEN_ALLOWLIST`, the activation-selector helpers
(`activeThemeRootSelector`, `isActiveThemeRootSelector`), and
`validateThemeCss(css, { themeId, pluginId? })`, which returns deterministic
`unscoped-root`, `non-allowlisted-token`, and
`host-token-outside-active-selector` findings. Run it before shipping a theme.

The stylesheet URL is a second boundary. `PluginAssetResolver.resolveStylesheet`
accepts only an `http`/`https` URL on the harness or document origin, a
root-relative URL, or an origin listed in the comma-separated
`HARNESS_PLUGIN_STYLESHEET_ORIGINS` global; `data:`, `javascript:`, and
third-party origins resolve to an empty string and are skipped. Author-time
validation is advisory, so `ThemeService` also re-runs `validateThemeCss` on a
same-origin sheet's readable `cssRules` on `load` and detaches the link
immediately when it finds an unscoped `:root`, a non-allowlisted
`--dsw-alias-*`/`--dsh-*` token, or unreadable rules (fail-closed). A
cross-origin sheet (document origin differs from the stylesheet origin, for
example the creator theme served from the API origin under a dev client) is
never attached as a `<link>` before validation: `ThemeService` fetches the CSS
once with CORS (`mode: "cors"`, `credentials: "omit"`, `cache: "no-store"`, 10s
timeout), validates that exact text, and only then attaches it as a `<style>`
element with the same identity metadata; a fetch failure, timeout, or policy
violation attaches nothing.

```css
/* theme/creator.css — host tokens only while this theme is active */
:root[data-harness-plugin-theme="creator"] {
  --dsw-alias-bg-base: #0f1115;
  --dsw-alias-label-primary: #f4f6fb;
  --dsw-alias-border-l3: #2a2f3a;
}

/* Plugin-owned DOM and plugin-private tokens */
[data-plugin-id="creator"] {
  --ds-plugin-creator-accent: #7c5cff;
}
[data-plugin-id="creator"] .creator-card {
  border: 1px solid var(--dsw-alias-border-l3);
}
```

The scaffold generates exactly this layout (`theme/<id>.css`, no theme model).
Because CSS can restyle the whole shell, treat the active-theme selector and the
token allowlist as security boundaries, not just style conventions.

## Panels, slots, and dynamic rendering

A panel targets a host slot through `PanelContribution.slot`. The v1 vocabulary
is frozen at `sidebar`, `dock`, `chat-region`, `pages`, and `desktop.overlay`.
A dotted target resolves to its root outlet. The `/plugin-demo` page mounts the
`sidebar` and `dock` outlets (the shell renders no global dock); `chat-region`
mounts in the chat page (and on `/plugin-demo`), `pages` through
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
enable and install are trust-boundary changes. The optional
`extensions.marketplace` plugin serves a curated first-party catalog; it is not
a public registry browser and has no REST install route, and there is no
vm-based runner — plugins run in-process.

## Reference

- `PARITY.md` §1 — upstream admission mapping.
- `PARITY.md` §4.3 — validated extension surfaces, panel/slot model, precedence.
- `src/plugins/AGENTS.md` — loader, manifest, `BundleContext`, lifecycle,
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
- `plugins/board*`, `plugins/projects`, `plugins/workspaces`, `plugins/cost`,
  `plugins/runners`, `plugins/studio-*`, `plugins/evals` — extension and
  AI-plane surfaces.
- `plugins/providers`, `plugins/rewind`, `plugins/session-auto-resume`,
  `plugins/sandbox-bwrap` — providers, rewind, restart recovery, and OS
  sandboxing.
