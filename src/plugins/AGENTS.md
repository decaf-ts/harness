# AGENTS.md — `src/plugins`

Plugin subsystem of the harness: the manifest contract, the loader, the
built-in profile bundles, and the server contribution catalog. A harness plugin
is an npm package whose `package.json` declares a `decaf.plugin`
manifest (v2: `apiVersion: 2`, `id`, `entry`, `capabilities`; the v1 `bundles`
entrypoint list stays supported as the escape hatch); this module owns the
manifest types, the v2 entry scan, discovery, allowlist-gated activation, and
reverse unwinding. User-facing usage examples live in `workdocs/5-HowToUse.md`
§Plugins; the upstream→decaf admission mapping lives in `PARITY.md` §1.

## Module map

| Path | Responsibility |
|:--|:--|
| `types.ts` | `HarnessPluginManifest` (v2 `apiVersion`/`id`/`entry`/`capabilities`/`dependsOn` plus the v1 `bundles` list), `BundleContext`, `HarnessBundle`, `HarnessProfile`, `InstalledPlugin`, `PluginStatus`, `PLUGIN_TRUST_MODEL` (`"process"`), `BUNDLE_CONTEXT_SERVICE_KEYS`, and the `isHarnessBundle`/`isHarnessProfile` guards. |
| `PluginLoaderService.ts` | Decaf service `harness-plugins`. Disk discovery, manifest validation, `ObjectLoader` bundle resolution, the v2 entry scan (decorator contributions, definitions, `@llmProvider` exports, allowlist-gated activation, per-effect collection, reverse unwind on disable, `PluginStatus` reporting, and model-facing self-management: `install` (npm spec or local directory, staged placement under the install root, manifest re-validation, rollback), `remove` (disable-then-remove; built-ins refused), and `update` (reinstall preserving the enable state). |
| `contributions/` | Server plane of the v2 plugin API: `ContributionRegistry` (revisioned catalog served by `GET /plugins/ui-contributions` with `plugin.catalog` SSE frames) and the entry-scan helpers (`collectModuleContributions`, `collectLlmProviderContributions`) that turn `@panel`/`@page`/`@flow`/`@theme`/`@locale`/`@generator` (from `@decaf-ts/ui-decorators/plugin`) and `@llmProvider` (from `@decaf-ts/harness`) metadata into reversible catalog registrations. |
| `tools/harness-plugins.tool.ts` | Approval-gated model tool `harness_plugins` exposing the six loader actions (`list`/`enable`/`disable`/`install`/`remove`/`update`); `requiresApproval` on every call because enable/install are trust-boundary changes. |
| `tools/harness-inspect.tool.ts` | Read-only model tool `harness_inspect`: registered capabilities, event channels, session event types, tools, skills, prompt sections, plugin status, and effective configuration with secret-shaped keys redacted. |
| `builtin/` | First-party profile bundles (`base`, `web-app`, profiles) registered through the same `BundleContext` as plugin bundles. |

## Plugin manifest

V2 is the standard (`apiVersion: 2`; no legacy fields required):

```json
{
  "decaf": {
    "plugin": {
      "apiVersion": 2,
      "id": "my-plugin",
      "capabilities": ["panels", "tools"],
      "entry": "./lib/esm/index.js"
    }
  }
}
```

- `entry` is the v2 scan target: the loader resolves it from the plugin
  directory with `require.resolve` and imports it through
  `integrations-loader`'s `ObjectLoader`. The scan collects decorator
  contributions from `@panel`/`@page`/`@flow`/`@theme`/`@locale`/`@generator`
  (`@decaf-ts/ui-decorators/plugin`) and `@llmProvider` (`@decaf-ts/harness`),
  the plugin definitions, and any exported `{ name, register }` bundle objects —
  as a `bundles` array, a default export, or named exports
  (`collectBundles` accepts all three). The collected metadata registers
  through the `ContributionRegistry` and is published at
  `GET /plugins/ui-contributions` with `plugin.catalog` SSE frames; disabling
  the plugin removes it on the next catalog revision.
- `capabilities` and `dependsOn` are recorded on the plugin status; `dependsOn`
  is informational. A manifest declares capability only. Activation is
  allowlist-only: `plugins.enabled` / `plugins.disabled` (config or the
  `harness.patch.json` patch overlay; `disabled` wins). A discovered,
  non-allowlisted plugin stays inactive until `enable()` or
  `POST /plugins/:id/enable`.
- The v1 `bundles` field stays supported: package-relative specifiers or
  absolute paths, each imported through `ObjectLoader`, each exporting one or
  more `{ name, register }` bundle objects. It is the imperative escape hatch
  for registrations that are not model metadata; a v2 manifest may also export
  the same bundle objects directly from `entry`.

## BundleContext contract

`register(ctx)` receives the services the bundle may extend plus the effect
collector:

| Field | Service key | Purpose |
|:--|:--|:--|
| `context` | — | decaf `Context` for the registration |
| `bus` | `harness-event-bus` | `EventBus` — reversible handler registration on live channels |
| `registry` | `harness-registry` | capability locator |
| `sessions` | `harness-sessions` | append-only session log |
| `tools` | `harness-tools` | tool registry (reversible `register`) |
| `prompts` | `harness-prompts` | prompt sections and tool schemas |
| `skills` | `harness-skills` | skill provider registry |
| `skillCatalog` | `harness-skill-catalog` | optional: `SkillCatalogPublisher`, for bundles that republish skill-catalog changes into active sessions |
| `agents` | `harness-agents` | turn/step loop |
| `llm` | `harness-llm` | provider selector |
| `plugins` | `harness-plugins` | optional: the live `PluginLoaderService`, present only when the harness booted with plugin management |
| `plugin` | — | `InstalledPlugin` identity (name, version, directory, manifest) |
| `enableSse()` | — | optional: mount the SSE bridge for plugins that stream live frames |
| `registerController(c, options?)` | — | optional: mount a plugin Nest controller before the Nest module is built; `{ always: true }` keeps it reachable while the plugin is disabled (used by the bundle's `registerAlways` hook for settings routes) |
| `registerModel(M)` | — | register a persisted model with the active adapter flavour so the server generates its REST routes (models must register before the module is built) |
| `registerPanel(c)` / `registerPage(c)` / `registerFlowStep(c)` | — | optional: register client-plane panel/page/flow-step contributions through the revisioned `ContributionRegistry` (the v2 entry scan reaches the same paths from `@panel`/`@page`/`@flow` metadata) |
| `registerTheme(c)` / `registerLocaleNamespace(c)` | — | optional: register a plugin stylesheet theme and a locale namespace (`@theme`/`@locale` metadata reaches the same paths) |
| `registerGenerator(c)` | — | optional: register a build-time generator contribution (`@generator` metadata reaches the same path; the host runs the handler at the declared phase) |
| `contributions` | — | optional: the server-plane `ContributionRegistry` when the loader mounted the catalog (`pluginId` and `apiVersion` carry the manifest id and negotiated version) |
| `registerLlmProvider(c)` | — | optional: register an LLM provider/model contribution with `LlmSelector` and the revisioned provider catalog; v2 entry modules can instead decorate a service class with `@llmProvider({ id, models })` |
| `effect(disposer)` | — | collect a reversible effect |

Reversibility is the core invariant: disabling a bundle unwinds its effects in
reverse order, so **every** registration a bundle performs must push its
disposer through `effect(...)`; an unpushed registration leaks on disable.
A bundle may also expose `registerAlways(ctx)`, which the loader runs for every
discovered plugin and keeps mounted across disable/enable toggles (the plugin
settings controller, model, and service imports); regular `register(ctx)` stays
gated by the live enabled state.

## Extension points

- **Tools** — implement a `Tool` subclass and `ctx.tools.register(...)`. The
  base bundle registers `harness_plugins` (only when `ctx.plugins` is present)
  and `harness_inspect` unconditionally.
- **Prompt sections / tool schemas** — `ctx.prompts.section(...)` /
  `ctx.prompts.tools(...)`.
- **Event listeners** — `ctx.bus.register(event, mode, handler)`; dispose via
  `ctx.effect`.
- **Session event types** — `sessionEventTypes.register(definition)` from
  `src/shared/session/models.ts`. The registry is open and advisory: `append`
  accepts any type, and a definition's `messageRole`/`messageField` make the
  type message-producing in `deriveMessages` (see `PARITY.md` §2).
- **Persisted models + REST** — `ctx.registerModel(Model)`; generated routes
  exist only for models registered before the Nest module is built.
- **Skill providers** — implement the `SkillProvider` contract
  (`discover`/`load`, optional `save`/`watch`) and
  `ctx.skills.registerProvider(...)`.
- **SSE / controllers** — `ctx.enableSse()` and `ctx.registerController(...)`
  for live frames and plugin HTTP surfaces.
- **LLM providers** — either call
  `ctx.registerLlmProvider({ kind: "llm-provider", id, models, service? })`
  or, for a v2 manifest, export a class decorated with
  `@llmProvider({ id, models, settings? })` from `@decaf-ts/harness`; the loader
  v2 entry scan collects it, registers it with `LlmSelector`, and publishes the
  provider descriptor (never the API key) to `GET /plugins/ui-contributions`.
  `LlmSelector.providers()/models()/selectProvider()` then list and switch
  providers/models. `deepseek` and `mock` stay built in; `llm-provider` is the
  first in-box contributed provider.

## Lifecycle

1. **Discovery** — `discover()` scans the configured `plugins.roots` (plus
   `process.cwd()/node_modules` and `~/.decaf-harness/plugins` by default),
   reads every `package.json` carrying the manifest field, and de-duplicates
   by package name.
2. **Allowlist** — `activateAll()` activates only packages listed in
   `plugins.enabled`; `plugins.disabled` is the kill-switch and wins.
   Non-allowlisted plugins stay installed and inactive.
3. **Activate** — each bundle entrypoint resolves, imports, and runs
   `register(ctx)` with a fresh effect collector. A registration failure
   unwinds the pending effects and the already-registered bundles, records the
   error on the plugin status, and raises `PluginLoadError`.
4. **Disable / enable** — `disable()` (or `POST /plugins/:id/disable`) pops
   the plugin's disposers in reverse order; `enable()` re-activates. Tool,
   prompt, and event effects apply or unwind immediately; model routes exist
   only for models registered before boot.
5. **Self-management** — `install(spec)` stages the package under the install
   root (`~/.decaf-harness/plugins` or the configured root), re-validates the
   manifest after placement, and rolls back on failure; `remove(name)` disables
   then deletes (built-in packages are refused); `update(name)` reinstalls the
   original spec (or `name@latest`) while preserving the enable state. All
   three are exposed only through the approval-gated `harness_plugins` tool —
   installation never activates; the allowlist and explicit `enable` stay the
   only activation paths.

## Panels, slots, and cross-plugin extension

The full validated model with code references is `PARITY.md` §4.3; this is the
short contract.

- **No `@slot` decorator.** A panel targets a host slot through
  `PanelContribution.slot` (`@decaf-ts/ui-decorators/plugin` types). The host
  vocabulary is frozen at `sidebar`, `dock`, `chat-region`, `pages`,
  `desktop.overlay` (`src/frontend/src/app/plugins/slot-vocabulary.ts`); dotted
  targets resolve to the root outlet, and only `sidebar`/`dock`/the overlay are
  mounted by the shell.
- **Panel body = decorated model.** `@uimodel`/`@uilayout`/`@uielement`/
  `@uilayoutprop` metadata is rendered by `ModelRendererComponent` →
  `Renderable.render` → `NgxRenderingEngine`. There is no `DynamicModelBuilding`
  class; components contributed with a `component` are mounted directly through
  `NgxRenderingEngine.createComponent`.
- **Control = contribution control.** Add/replace/remove via
  `registerPanel`/disposers; order via `order` (server + client) and `weight`
  (client only); width via the `width` preset/CSS; layer/z/position/
  pointerEvents only through the desktop overlay. There is no imperative
  reorder API and no slot registry.
- **Precedence.** Server key `${pluginId}:${kind}:${id}`; same-plugin
  re-registration replaces, different plugins partition (both entries survive).
  LLM providers and session event types are globally keyed and *do* replace,
  restoring the prior value on dispose. Duplicate tool/prompt/skill names throw.
- **Plugins extending plugins** is explicit composition, not manifest
  inheritance: `defineBundle({ plugins })` runs nested setups
  (`harness/harness-plugin-sdk/src/define.ts`), and decorated subclasses inherit
  base contributions. `dependsOn` is recorded but not used for ordering.
- **Boot-time limit.** Models/controllers must exist before the Nest module is
  built; tools, skills, prompts, event handlers, LLM providers, and UI
  contributions are reversible at runtime.

## Auto-generated plugin README catalogue

`GET /plugins/:id/detail` enumerates every surface an installed plugin currently
registers and renders a generated `## What this plugin adds` section after the
package README. The catalogue is live-state only (disabled/uninstalled -> empty)
and is grouped by surface: panels, pages, flows, themes, locales, generators,
commands, settings tabs, widgets, tools, skills, prompts, agents, services,
controllers, routes, models, event handlers, and LLM providers. Each entry
carries `{ surface, id, label, description, location, type }`; the same list is
returned as `catalogue` and folded into `readme`/`generatedReadme`, redacted and
size-bounded.

Ownership is recorded by `createPluginContext` (`contributions/context.ts`)
through the per-plugin seam for every non-catalog registration:

- tools (`ToolRegistry.register`), skill providers
  (`SkillRegistryService.registerProvider`), prompt
  sections/contexts/variables (`SystemPromptService`), event handlers
  (`EventBus.register`), services (`registerService`), controllers
  (`registerController`), routes (`registerRoute`), and models
  (`registerModel`) become `PluginSurfaceEntry` records on the shared
  `ContributionRegistry` via `registerSurface(entry, { pluginId })`;
- panels/pages/flows/themes/locales/generators and open kinds (commands,
  settings tabs, widgets, board/status/etc.) already flow through the
  revisioned contribution catalog and carry the same metadata.

Rules for authors:

- **Every contribution declares a human `title`/`label` and a `description`.**
  New first-party contributions must supply both. A legacy contribution that
  omits a description is still listed with the explicit
  `No description provided by the plugin.` marker — never dropped, never a
  thrown error.
- Set `location` when the kind-specific fields cannot convey reachability; the
  engine derives a route path, panel slot, theme/locale name, phase, tool/skill
  name, or command id otherwise.
- Do **not** hand-maintain a contribution list in the package README; the
  engine renders it from the live registry. Package docs cover intent and
  usage; the generated section covers the surface catalogue.
- Secret-shaped text in labels/descriptions/locations is redacted and the whole
  section is bounded to the document size cap, so never rely on this endpoint to
  expose credentials.

## Trust model

`PLUGIN_TRUST_MODEL = "process"`: an enabled plugin runs inside the harness
process with the complete service graph, the process environment (including
LLM credentials), the persistence root, and unrestricted network access. The
sandbox boundary is the OS process, not `BundleContext`; `effect()` disposers
provide containment for reversible registrations, not isolation. Only run
plugins trusted as much as the harness itself; `GET /plugins` reports
`trustModel: "process"` per entry, and each activation or state change emits a
structured audit log. Because enable/install are trust-boundary changes, the
`harness_plugins` tool sets `requiresApproval: true` on every action — the
guard pipeline decides each call, and there is no market discovery surface
(a deliberate gap pending a user decision).

## Errors, logging, conventions

- All failures are `BaseError` subclasses — loader failures raise
  `PluginLoadError`; never raw `Error`, never `console.*`.
- The loader's methods are core `@service(...)` with trailing contextual args
  resolved via `logCtx(...)`; any harness-side service a plugin ships follows
  the same decaf service conventions (see `src/core/AGENTS.md`).

## Testing

Tests live in the harness `tests/unit` + `tests/integration` tree (never
inside `src/plugins/`), with `.test.ts` suffixes and `@decaf-ts/utils/tests`
reporting helpers. They load the real `PluginLoaderService` over a real plugin
`package.json` plus its built bundle (run `npm run build:plugins` first), boot
real servers with the plugin allowlisted, and exercise effects end to end; the
loader and the bundle context are not mocked.

The per-plugin parity/demo gates complement these tests: `npm run
parity:transcript`, `npm run parity:contract` and `npm run parity:ui` exercise
all six first-party plugins and write per-plugin evidence under
`workdocs/parity/evidence/` (`PARITY.md` §4.2). Every plugin must keep its
fixture entry in `tests/parity/fixtures/plugins.json` accurate when it changes
its panel id/component, REST routes or upstream transcript source.

## Parity maintenance

`PARITY.md` §1 records the upstream→decaf admission mapping (upstream
`dsh.plugin.json` + `cordis.yml`/`cordis.patch.yml` → this manifest +
`PluginLoaderService` allowlist + the patch overlay). Keep that row, the §2
event-vocabulary table, and `UPSTREAM_REFS.md` current when this module
changes.
