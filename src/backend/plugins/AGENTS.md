# AGENTS.md — `src/backend/plugins`

Plugin subsystem of the harness: the manifest contract, the loader, the
built-in profile bundles, and the server contribution catalog. A harness plugin
is an npm package whose `package.json` declares a `decaf.plugin`
manifest (v2: `apiVersion: 2`, `id`, `entry`, `capabilities`; the v1 `bundles`
entrypoint list stays supported as the escape hatch); this module owns the
manifest types, the v2 entry scan, discovery, allowlist-gated activation, and
reverse unwinding. Before creating or changing a plugin, load the project skill
`harness-plugin` (`workdocs/ai/skills/harness-plugin/SKILL.md`). User-facing usage examples live in `workdocs/5-HowToUse.md`
§Plugins; the upstream→decaf admission mapping lives in `PARITY.md` §1.

## Module map

| Path | Responsibility |
|:--|:--|
| `types.ts` | `HarnessPluginManifest` (v2 `apiVersion`/`id`/`entry`/`capabilities`/`dependsOn`/`config` schema plus the v1 `bundles` list), `BundleContext` (with `services`, `effect`, `onConfigChange`, `config`, `scope`), `EffectDisposer`/`EffectOptions`/`EffectRecord`/`PluginUnwindFailure`/`PluginEffectSummary`, `HarnessBundle`, `HarnessProfile`, `InstalledPlugin`, `PluginStatus` (including redacted, bounded `effects`/`unwindErrors` diagnostics, `compatibility`, `harnessVersion`, `uninstalled`, `managed`, `config`, `missingDependencies`, `missingServices`), `PLUGIN_TRUST_MODEL` (`"process"`), `BUNDLE_CONTEXT_SERVICE_KEYS`, and the `isHarnessBundle`/`isHarnessProfile` guards. |
| `capabilities.ts` | Canonical `PLUGIN_CAPABILITIES` enum (`panels`, `models`, `tools`, `services`, `controllers`, `events`, `skills`, `llm`, `generator`, `commands`), singular/shorthand aliases (`theme`/`page`/`route`→plural, `llm-provider`→`llm`), and validation that rejects unknown capability names. |
| `config.ts` | Bounded JSON-compatible plugin configuration helpers: `clonePluginConfig` / `mergePluginConfig` enforce depth, node, key, array, and string limits and reject non-JSON values with `PluginLoadError`. |
| `scope.ts` | `ServiceScope` / `PluginServiceScope` logical scopes with `extend(overrides)` and `isolate(keys)`; isolated keys fail lookup with `serviceIsolationError`. Logical scope, **not** OS isolation. |
| `PluginHttpRegistry.ts` | Plugin HTTP gateway: owns mounted plugin controllers, routes, and runtime-generated model routes; resolves runtime invocation (guards, route gates, DI/request context), collision/ownership rules, and `404` while a plugin is disabling/disabled. Controller routes match by specificity (more literal segments, then fewer parameters), so a fixed route such as `/agents/rules` answers as itself before `/agents/:id` whatever the mount order. |
| `PluginWatcherService.ts` | Opt-in (`plugins.watch`, default off) source-plugin file watcher over `watchRoots()`, debounced (`watchDebounceMs`, default 150ms), ignoring node_modules/upstream/module-cache/backup paths and serializing reloads with the loader lock. |
| `PluginLoaderService.ts` | Decaf service `harness-plugins`. Disk discovery, manifest + compatibility validation (`decaf.plugin.compatibility.harness` or `engines.harness`, `apiVersion` 1\|2, entry/capability pre-placement checks), `ObjectLoader` bundle resolution, the v2 entry scan, `dependsOn` semver graph with deterministic topological activation order, cycle-path errors, reactive `inject`/service re-resolution, logical scopes, awaited reverse-order sync+async unwind with bounded per-disposer timeouts, per-plugin lifecycle serialization, `updateConfig` (schema-validated merge/replace persisted and broadcast via `onConfigChange`), transactional `update` with versioned multi-file module snapshots and rollback, source vs managed uninstall semantics, `PluginStatus` reporting, and self-management (`install`, `remove`, `update`, `updateConfig`). |
| `contributions/` | Server plane of the v2 plugin API: `ContributionRegistry` (revisioned catalog served by `GET /plugins/ui-contributions` with `plugin.catalog` SSE frames) and the entry-scan helpers (`collectModuleContributions`, `collectLlmProviderContributions`) that turn `@panel`/`@page`/`@flow`/`@theme`/`@locale`/`@generator` (from `@decaf-ts/ui-decorators/plugin`) and `@llmProvider` (from `@decaf-ts/harness`) metadata into reversible catalog registrations; `createPluginContext` stamps contribution `pluginId`, enforces contribution ownership, namespaces the plugin event bus, and tracks surface ownership. |
| `inspect/` | Read-only `harness_inspect` query providers (`services`, `events`, `plugins`, `tools`, `skills`, `prompts`, `routes`, `config`, `api`, `all`) with bounded `id`/`detail` queries and secret redaction. |
| `tools/harness-plugins.tool.ts` | Model tool `harness_plugins` exposing seven loader actions (`list`/`enable`/`disable`/`install`/`remove`/`update`/`update_config`). `requiresApprovalFor` gates every mutating action; read-only `list` needs no approval. |
| `tools/harness-inspect.tool.ts` | Read-only model tool `harness_inspect`: omit arguments for the backward-compatible redacted snapshot, or pass `provider` + optional `id` and `detail` (`summary`\|`full`) for a bounded query. |
| `builtin/` | First-party profile bundles (`base`, `web-app`, profiles) registered through the same `BundleContext` as plugin bundles. |

### Control surface metadata (`decaf.plugin.control`)

When the `control` plugin is enabled, every plugin's normal contribution
registrations automatically become a control surface through the
contribution-backed adapter in `plugins/control` (one inferred surface per
enabled plugin, plus the `harness` surface for built-in bundle registrations).
New plugins must still consider and declare their control metadata in
`decaf.plugin.control` (or a `kind: "control"` contribution): titles/descriptions
on contributions, form fields/schemas, command/tool/skill/action allowlists, and
risk/tier/approval/phrases/backing classifications. The loader exposes the
declaration synchronously via `pluginControlMetadata()` and on `PluginStatus.control`;
the full plugin-authoring rules are in `workdocs/ai/skills/harness-plugin` and
`workdocs/plugin-development.md`.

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
- `capabilities` is validated against `PLUGIN_CAPABILITIES` (aliases from
  `capabilities.ts` are normalized); an unknown capability name is rejected.
- `settings` (`{ id, title, description?, order? }`) declares the settings section of the plugin, a copy of the
  `@panel` of its settings model with the same `id`. `settingsSections()` publishes it in the `settings` list of
  `GET /plugins/ui-contributions` also while the plugin is off, without loading its code; the
  registered panel wins while it is on. A block without `id` or `title` is ignored.
- `onboarding` (`{ order?, optional?, selected?, title: { en, pt? }, description?: { en, pt? } }`) says how the onboarding
  window's plugin step lists the plugin. No `optional` means information only, no `selected` means not ticked at first; an
  absent block means not listed. `title.en` is required (at most 40 characters), a description at most 80; an invalid or
  empty block is ignored with one warning that names the plugin, and the plugin still loads. `GET /plugins` carries the
  block (also while the plugin is off), as it does `settings`.
- `reference: true` marks an example to copy (`plugins/dummy`): every scan of a folder skips it, and only a directory
  given in `pluginDirs` loads it.
- `dependsOn` is enforced, not informational: semver ranges are validated and
  the loader orders activation deterministically (topological order), reports
  missing dependencies as `missingDependencies` (leaving the plugin `pending`),
  and fails cycles with the cycle path. `inject`/service dependencies are
  reactive: when a provider enables, disables, or replaces a service, consumers
  re-resolve it rather than keeping a stale instance.
- Compatibility: `decaf.plugin.compatibility.harness` (or `engines.harness`) is
  checked against the running harness version and `apiVersion` must be `1` or
  `2`; entry and capability validation runs before placement. Failures are
  reported in `PluginStatus.compatibility` / `harnessVersion`.
- A manifest declares capability only. Activation is allowlist-only with
  strict disabled-wins precedence: effective boot allowlist is
  `(plugins.enabled ∪ patch.plugins.enable) − plugins.disabled − patch.plugins.disable`,
  excluding `uninstalled`. Boot config/env/CLI `plugins.disabled` is the
  immutable operator kill-switch and wins over every enable source (boot
  `plugins.enabled`, patch overlay `plugins.enable`, and runtime `enable()` /
  `POST /plugins/:id/enable` / `setEnabled(name, true)`); a name in that list
  never resolves, imports, or registers at boot and cannot be enabled at
  runtime. The `harness.patch.json` overlay `plugins.disable` is a persisted
  boot kill-switch folded into the loader's trust state before `activateAll()`,
  so it wins over boot `plugins.enabled` and patch `plugins.enable` without
  resolving or importing the package; it is lifted only by an explicit operator
  runtime enable that moves the name from `plugins.disable` to
  `plugins.enable` and persists, while the name is not boot-disabled. A
  discovered, non-allowlisted or disabled plugin stays inactive.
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
| `serverPort()` | — | optional (capability `services`): the TCP port this server bound to, after `listen`; `undefined` before listening |
| `commandEnvironment` | — | optional (capability `services`): the builders of the environment of a command. `childEnvironment` for Node's `spawn` and a PTY, `environmentWithoutInternalNames` for a terminal tab that takes the whole server environment minus internal names, `isolatedEnvironment` for a packaged runner that spreads what it receives over `process.env`; `refreshFilter` rereads the stored command filter before a command starts. Only the core plugin, which owns the settings row, gets `configureFilter` and `configureFilterRefresh`. A plugin that starts a command uses them, never its own list |
| `plugins` | `harness-plugins` | optional: the live `PluginLoaderService`, present only when the harness booted with plugin management |
| `plugin` | — | `InstalledPlugin` identity (name, version, directory, manifest) |
| `enableSse()` | — | optional: mount the SSE bridge for plugins that stream live frames. Not for new code: use a source of `harness-update-sources` |
| `registerController(c, options?)` | — | optional: mount a plugin Nest controller live through the `PluginHttpRegistry` gateway; disabling unmounts it (`404`); `{ always: true }` keeps it reachable while the plugin is disabled for explicitly trusted plugins (used by the bundle's `registerAlways` hook for settings routes) |
| `registerModel(M, options?)` | — | register a persisted model with the active adapter flavour; the gateway mounts its generated REST routes live at any point in the plugin lifecycle (disable/enable/update are live, no `@routePrefix` needed); `{ always: true }` keeps a settings model reachable while disabled for explicitly trusted plugins |
| `config` | — | current validated plugin configuration object (read-only view) |
| `onConfigChange(listener)` | — | subscribe to runtime config updates (`updateConfig` / `POST /plugins/:id/config`); returns a disposer |
| `services` | — | `provide(key, impl)`, `resolve(key)`, `require(key)`, `replace(key, impl)` for service registration/replacement |
| `inject` | — | reactive service access; re-resolves when the provider changes |
| `scope` | — | optional logical `ServiceScope` (`extend`, `isolate`); isolated keys throw `serviceIsolationError` |
| `registerPanel(c)` / `registerPage(c)` / `registerFlowStep(c)` | — | optional: register client-plane panel/page/flow-step contributions through the revisioned `ContributionRegistry` (the v2 entry scan reaches the same paths from `@panel`/`@page`/`@flow` metadata) |
| `registerTheme(c)` / `registerLocaleNamespace(c)` | — | optional: register a plugin stylesheet theme and a locale namespace (`@theme`/`@locale` metadata reaches the same paths) |
| `registerGenerator(c)` | — | optional: register a build-time generator contribution (`@generator` metadata reaches the same path; the host runs the handler at the declared phase) |
| `contributions` | — | optional: the server-plane `ContributionRegistry` when the loader mounted the catalog (`pluginId` and `apiVersion` carry the manifest id and negotiated version) |
| `registerLlmProvider(c)` | — | optional: register an LLM provider/model contribution with `LlmSelector` and the revisioned provider catalog; v2 entry modules can instead decorate a service class with `@llmProvider({ id, models })` |
| `effect(disposer, options?)` | — | collect a reversible effect; `disposer` may be sync or async, awaited with a per-disposer timeout, and `options` may carry `{ label, group }` diagnostics |

Reversibility is the core invariant: disabling a bundle unwinds its effects in
reverse order, awaiting each sync or async disposer before running the next, so
**every** registration a bundle performs must push its disposer through
`effect(...)`; an unpushed registration leaks on disable. Each disposer await is
bounded by `PluginLoaderConfig.effectDisposeTimeoutMs` (default 8000ms, the
`PLUGIN_STOP_BUDGET_MS` value; `0`/`Infinity` waits indefinitely). A throwing, rejecting, or timed-out disposer
is logged once and recorded in `PluginStatus.unwindErrors` with sanitized
diagnostics, but does not stop the remaining disposers; diagnostic failures also
cannot abort the stack. Optional `{ label, group }` metadata is redacted with
`redactSecrets`, stripped of control/ANSI characters, and truncated to 128
characters before being grouped into `PluginStatus.effects` (and exposed through
`harness_inspect`); unwind messages are sanitized the same way and truncated to
500 characters.

Per-plugin lifecycle operations (`activate`/`enable`, `disable`, `setEnabled`,
`update`, `remove`, and discovery prune) are serialized through a reentrant
per-plugin lock, so concurrent toggles cannot interleave. While a plugin is in
its `activating` or `disabling` transition, `isEnabled` returns `false`, keeping
its runtime routes and gated controllers non-routable; during disable this
starts before effects unwind rather than waiting for completion.
A bundle may also expose `registerAlways(ctx)`, which the loader runs only for
currently trusted and authorized plugins (never every discovered plugin; see
**Trust model** below) and keeps mounted across disable/enable toggles while
that grant holds (the plugin settings controller, model, and service imports);
regular `register(ctx)` stays gated by the live enabled state. Discovery alone
never imports a plugin module or runs `registerAlways`, and both disabled
sources (boot `plugins.disabled` and patch overlay `plugins.disable`) always
win.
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
  mount live through the gateway and are removed when the plugin disables or
  uninstalls. Plugin routes are not part of the static OpenAPI/Swagger document.
- **Controllers / routes** — `ctx.registerController(...)` mounts through the
  gateway (`PluginHttpRegistry`); it is owned by the plugin and unmounted on
  disable.
- **Skill providers** — implement the `SkillProvider` contract
  (`discover`/`load`, optional `save`/`watch`) and
  `ctx.skills.registerProvider(...)`.
- **SSE / controllers** — `ctx.enableSse()` and `ctx.registerController(...)`
  for live frames and plugin HTTP surfaces. `enableSse` is not for new code (`harness-update-sources`).
- **Events** — `ctx.bus` is a namespaced view: `dispatch`/`emit`/`observable` are
  confined to the plugin's own channel namespace (`plugin:<id>` and
  `plugin:<id>/*`, plus `.`/`/` variants) and throw `PluginChannelError`
  otherwise. `register`/`on` may subscribe to any channel, and subscriptions
  are disposed with the plugin; `clear()` is not exposed.
- **Config** — declare a manifest config schema; receive the validated config as
  `ctx.config` and react to runtime changes with `ctx.onConfigChange(...)`.
- **LLM providers** — either call
  `ctx.registerLlmProvider({ kind: "llm-provider", id, models, service? })`
  or, for a v2 manifest, export a class decorated with
  `@llmProvider({ id, models, settings? })` from `@decaf-ts/harness`; the loader
  v2 entry scan collects it, registers it with `LlmSelector`, and publishes the
  provider descriptor (never the API key) to `GET /plugins/ui-contributions`.
  `LlmSelector.providers()/models()/selectProvider()` then list and switch
  providers/models. `mock` and the environment-only `custom` are the built-in
  ones. A plugin that only runs providers registers
  `ctx.llm.registerAdapter(id | "*", ctor)`, which lists nothing, and builds the
  class on `ctx.llmCore` (capability `llm`).

## Lifecycle

1. **Discovery** — `discover()` scans the configured `plugins.roots` (plus
   `process.cwd()/node_modules` and `~/.decaf-harness/plugins` by default;
   `plugins.sourceRoots` scopes source-mode roots), reads every `package.json`
   carrying the manifest field, de-duplicates by package name, and validates
   manifest, compatibility, entry, and capabilities.
2. **Allowlist** — `activateAll()` activates only packages in the effective
   boot allowlist `(plugins.enabled ∪ patch.plugins.enable) − plugins.disabled − patch.plugins.disable`,
   excluding uninstalled names. Both disabled sources win, and the patch overlay
   `plugins.disable` list is folded into the loader's trust state before
   `activateAll()` so no module resolution, import, `registerAlways`, or
   `register` happens for those packages. Boot `plugins.disabled` is immutable
   and also wins at runtime. Non-allowlisted and disabled plugins stay installed
   and inactive; `registerAlways` never runs for them at boot, `activateAll`,
   `update`, or `reload`.
3. **Activate** — runs under the per-plugin lifecycle lock with an
   `activating` transition until registration completes. Dependencies are
   resolved first (`orderForActivation`, topological); a plugin with missing
   dependencies stays `pending` and reports `missingDependencies`; a cycle fails
   with the cycle path; missing services are reported in `missingServices`.
   Each bundle entrypoint resolves, imports, and runs `register(ctx)` with a
   fresh effect collector. A registration failure unwinds the pending effects
   and already-registered bundles with awaited, timeout-bounded disposal and
   sanitized diagnostics, records the error on the plugin status, and raises
   `PluginLoadError`.
4. **Disable / enable** — runs under the per-plugin lifecycle lock.
   `disable()` (or `POST /plugins/:id/disable` via `setEnabled(false)`) enters a
   `disabling` transition so `isEnabled` returns `false` and plugin
   routes/controllers answer `404` while unwinding, then pops effect records in
   reverse order (or `dependentStopOrder`) and awaits each disposer within
   `effectDisposeTimeoutMs` (default 8000ms; `0`/`Infinity` waits
   indefinitely). Interactive switches (`setEnabled`) share `PLUGIN_SWITCH_ANSWER_MS`
   (2000ms) and server shutdown shares `PLUGIN_STOP_BUDGET_MS` (8000ms, below the
   20 s desktop server limit), stopping process-owning plugins first and all
   plugins concurrently so a hung disposer never keeps another from ending.
   Throw, rejection, and timeout failures are logged once with
   redacted, control/ANSI-stripped labels/messages, surfaced in
   `PluginStatus.unwindErrors` (truncated to 128/500 characters), and never skip
   the remaining disposers. Both `disable()` and dependent stops clear the
   entry's live `trusted` grant; operator `setEnabled(name, false)` also
   persists the name to `harness.patch.json` `plugins.disable` (removing it from
   `plugins.enable`) so the next boot stays disabled. `setEnabled(name, true)`
   lifts a patch-overlay disable (adding the name to `plugins.enable` and
   persisting) only when the name is not boot-disabled; it never overrides the
   immutable boot `plugins.disabled` kill-switch. `enable()` re-activates an
   authorized plugin. Tools, prompts, events, services, models, and routes
   apply or unwind live.
5. **Self-management** — `install(spec)` validates manifest/compatibility/entry
   before placement, stages the package under the install root
   (`~/.decaf-harness/plugins` or the configured root) or a managed copy, and
   rolls back on failure. Source-developed plugins may be logically uninstalled
   (reported `uninstalled`); managed copies are removed from the install root.
   `remove(name)` disables (awaited, bounded unwind) then removes; built-in
   packages are refused. `update(name)` is transactional: it installs a
   versioned full-package snapshot, reloads the whole module graph (multi-file
   ESM/CJS) for trusted enabled plugins, swaps atomically, and restores the
   previous snapshot on activation/verification failure while preserving the
   enable state. Updating a disabled (boot kill-switch or patch overlay) or
   non-allowlisted plugin never resolves or imports its modules, never runs
   `registerAlways` or `register`, and never runs inactive smoke verification:
   `disable()` and dependent stops clear trust, so stale grants are not carried
   into the replacement.
   The module cache is shared between processes: each snapshot records the pids
   using it (`.users/<pid>`) and a staging folder carries its pid. The prune
   keeps every folder of another live process; a folder of a dead or unnamed
   owner goes only after one hour without a change.
   `updateConfig(target, config, merge)` validates against the manifest config
   schema, persists the result, and notifies dependents via `onConfigChange`.
   All operations run under the per-plugin lifecycle lock and are exposed
   through `harness_plugins` (mutations approval-gated) or the plugin HTTP
   config route — installation never activates; the allowlist and explicit
   `enable` stay the only activation paths.
6. **Watch (opt-in)** — with `plugins.watch` (`PLUGINS__WATCH` /
   `HARNESS__PLUGINS__WATCH`, default off), `PluginWatcherService` debounces
   source changes (`watchDebounceMs`, default 150ms) and reloads affected
   plugins under the lifecycle lock; loader-internal paths (`node_modules`,
   `upstream`, `module-cache`, backups, in-flight staging) are ignored.

## Panels, slots, and cross-plugin extension

The full validated model with code references is `PARITY.md` §4.3; this is the
short contract.

- **No `@slot` decorator.** A panel targets a host slot through
  `PanelContribution.slot` (`@decaf-ts/ui-decorators/plugin` types). The plugin
  v1 vocabulary published in the server catalog is `sidebar`, `dock`,
  `chat-region`, `pages`, `desktop.overlay` (dotted targets resolve to their
  root); the merged client shell has no plugin panel outlet, so the pre-merge
  `decaf-slot`/`decaf-page-outlet`/`decaf-desktop-overlay` outlets are not
  ported. The host shell slots (`shell.top|main|bottom|footer|right|absolute`
  in `plugins/core/src/ui/slots`, imported as `@decaf-ts/harness-core/ui/slots`)
  are filled through `@uislot` page models and
  `PageSlotsService` (`plugins/core/src/ui/slots/layout-model.ts`,
  `src/frontend/src/app/services/page-slots.service.ts`), and the workspace
  side panel is the separate `registerRightPanelEntry` registry of the
  `plugins/side-panel` plugin (`@decaf-ts/harness-side-panel/ui/registry` for `src/ui`,
  `/ui/shell` for plugins and the application).
- **Panel body = decorated model.** `@uimodel`/`@uilayout`/`@uielement`/
  `@uilayoutprop` metadata is rendered by `ModelRendererComponent` →
  `Renderable.render` → `NgxRenderingEngine`. There is no `DynamicModelBuilding`
  class; components contributed with a `component` are mounted directly through
  `NgxRenderingEngine.createComponent`. A contributed component payload has no
  generic client renderer in the merged shell yet.
- **Control = contribution control.** Add/replace/remove via
  `registerPanel`/disposers; order via `order` (the server catalog sorts by
  `order`, then `id`); `weight`, `width`, `layer`, `z`, `position`, and
  `pointerEvents` have no client consumer in the merged shell because the
  pre-merge panel outlet and desktop overlay are not ported. There is no
  imperative reorder API and no plugin slot API.
- **Precedence.** Server key `${pluginId}:${kind}:${id}`; same-plugin
  re-registration replaces, different plugins partition (both entries survive).
  LLM providers and session event types are globally keyed and *do* replace,
  restoring the prior value on dispose. Duplicate tool/prompt/skill names throw.
- **Plugins extending plugins** combines explicit composition and declarative
  ordering: `defineBundle({ plugins })` runs nested setups
  (`harness/harness-plugin-sdk/src/define.ts`), decorated subclasses inherit
  base contributions, and `dependsOn` orders activation deterministically
  (semver-gated, cycle-checked, reverse order on stop).
- **Runtime mounting.** Models, controllers, routes, tools, skills, prompts,
  event handlers, LLM providers, services, commands, generators, and UI
  contributions are all reversible at runtime; plugin HTTP/model routes mount
  and unmount through the gateway with the plugin lifecycle.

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
`harness_plugins` tool uses `requiresApprovalFor`: read-only `list` needs no
approval, every mutating action requires approval, and there is no market
discovery surface (a deliberate gap pending a user decision). Logical scopes
(`ServiceScope`) and creator sandbox limits constrain service/file reach inside
the process but are **not** OS isolation; only run plugins trusted as much as
the harness itself.

### Always-registration trust list

Discovery never grants trust, and `registerAlways` never runs for every
discovered plugin. Module resolution, import, `registerAlways(ctx)`, and
inactive update smoke verification require current authorization and live trust:
the plugin name is in the effective allowlist (boot `plugins.enabled` or
persisted patch `plugins.enable`, minus both disabled sources) or was explicitly
enabled by the operator (`enable` / `setEnabled(name, true)`), and it is not
disabled by the boot or patch kill-switch. Boot `plugins.disabled` is checked
first and always wins; a patch-overlay disable is lifted only by an explicit
operator runtime enable that updates and persists the overlay while the name is
not boot-disabled. `disable()` and dependent stops clear `trusted`, so a
disabled entry never retains a stale module-execution grant. `PluginLoaderConfig.always`
is an optional explicit operator-approved trust list for always-served surfaces:
when present, only names in that list that are also currently authorized and
not disabled may run `registerAlways`. `registerAlways` re-checks this trust
gate before `ensureResolved`, so a defense-in-depth failure cannot import an
untrusted package. Always-registered effects run with the full process-level
privilege of an enabled plugin; listing a plugin for always registration grants
that same process-level trust.

## Errors, logging, conventions

- All failures are `BaseError` subclasses — loader failures raise
  `PluginLoadError`; never raw `Error`, never `console.*`. `describeError`
  safely stringifies arbitrary thrown values for diagnostics, and effect
  labels/groups/unwind messages pass through secret redaction, control/ANSI
  stripping, and truncation (128 characters for labels/groups, 500 for unwind
  messages) before logging or `PluginStatus` export.
- The loader's methods are core `@service(...)` with trailing contextual args
  resolved via `logCtx(...)`; any harness-side service a plugin ships follows
  the same decaf service conventions (see `src/backend/core/AGENTS.md`).

## Testing

Tests live in the harness `tests/unit` + `tests/integration` tree (never
inside `src/backend/plugins/`), with `.test.ts` suffixes and `@decaf-ts/utils/tests`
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
`PluginLoaderService` allowlist + the patch overlay). §8 maps the SAA-4800
Cordis gap-closure report (G-01…G-17 and behavior-matrix rows 1–25) to the
implementation. Keep those rows, the §2 event-vocabulary table,
`UPSTREAM_REFS.md`, and the bundled creator skills (capability names, lifecycle
rules) current when this module changes; the WP8.3 skill/PARITY freshness check
verifies the documented capability set matches `PLUGIN_CAPABILITIES`.
