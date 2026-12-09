# Harness Architecture

`@decaf-ts/harness` is the first-party full-stack AI agent application built on
decaf-ts. It is a client-server product — a `for-nest` backend, a `for-angular`
web client, and a framework-free core runtime shared by both — plus a plugin
engine that extends all three layers. This document describes how the package is
put together and how a plugin participates in it. It is kept current in place.

This is the architecture view. The code-adjacent details live in:

- `PARITY.md` — upstream-to-decaf transformation map; §4.3 is the validated
  extension-surface / panel / slot model.
- `src/core/AGENTS.md`, `src/server/AGENTS.md`, `src/client/AGENTS.md`,
  `src/plugins/AGENTS.md` — module maps and invariants for each layer.
- [`workdocs/plugin-development.md`](./plugin-development.md) — the developer
  plugin API with examples.

The vendored `upstream/deepseek` tree is reference-only; no runtime, build, or
source dependency points at it.

## Three layers and one extension seam

| Layer | Location | Responsibility |
|:--|:--|:--|
| Core runtime | `src/core` | Framework-free runtime shared by server and client: event bus, capability locator, session models and append-only log, LLM seam, tool contract/registry/guarded pipeline, system-prompt assembly, agent turn/step loop, and the skill registry. |
| Server | `src/server` | `for-nest` application layer: HTTP routing, request-scoped decaf contexts, persistence boot order, SSE bridge, settings, and plugin/profile/patch composition. |
| Client | `src/client` | `for-angular` standalone application: app shell, chat/settings/plugins pages, the plugin-backed extensions surfaces (marketplace, creator console, inbox, audit), the `AgentChatTransport` implementation, and the client contribution plane. |
| Plugins | `src/plugins`, `plugins/*`, `harness-plugin-sdk` | Manifest types, the loader, the contribution catalog, built-in profile bundles, the six parity capability plugins, the standalone backend-only `office` plugin, and the single merged `creator` skill plugin as npm workspaces, and the harness adapter over `@decaf-ts/integrations/plugins/sdk` (which also owns the canonical `./skills` `BundledSkillProvider`). |

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#e8f1fb','primaryTextColor':'#17324d','primaryBorderColor':'#8bb8e8','lineColor':'#5b7f9e','secondaryColor':'#f6eefb','tertiaryColor':'#eaf7ef'}}}%%
graph TD
  subgraph Client["Client · for-angular (src/client)"]
    Shell["App shell · pages · transport"]
    CReg["ContributionRegistry<br/>slots · theme · locale · pages"]
  end
  subgraph Server["Server · for-nest (src/server)"]
    Boot["bootstrapHarnessServer"]
    Nest["HarnessServerModule<br/>controllers · SSE · settings"]
  end
  subgraph Core["Core · framework-free (src/core)"]
    Bus["EventBus"]
    Reg["HarnessRegistry"]
    Sess["SessionLogService"]
    Tools["ToolRegistry"]
    Prompts["SystemPromptService"]
    Skills["SkillRegistryService"]
    Agents["AgentLoopService"]
    LLM["LlmSelector"]
  end
  subgraph Plugins["Plugin engine"]
    Manifest["manifest v2<br/>(package.json)"]
    Loader["PluginLoaderService"]
    Cat["ContributionRegistry<br/>revisioned catalog"]
    SDK["@decaf-ts/harness-plugin-sdk"]
    Bundles["built-in bundles + plugins/*"]
  end
  DB[("fs / RAM adapter")]
  LLMProv["LLM providers"]

  Shell --> CReg
  CReg -->|"GET /plugins/ui-contributions + plugin.catalog SSE"| Cat
  CReg -->|"render via NgxRenderingEngine"| Shell
  Boot --> Core
  Boot --> Loader
  Boot --> Nest
  Loader --> Manifest
  Loader --> Bundles
  Loader --> Cat
  SDK --> Bundles
  Bundles --> Core
  Bundles --> Cat
  Nest --> Core
  Nest --> DB
  Sess --> DB
  LLM --> LLMProv
```

The dependency direction is one-way at runtime: plugins and the server extend
the core services; the client consumes the server's REST and SSE surface. Core
never imports `for-nest`, `for-angular`, or `upstream/`.

## Boot and runtime topology

`bootstrapHarnessServer()` in `src/server/bootstrap.ts` performs an explicit,
ordered boot. There is no implicit dependency injection across layers: the
loader, the profile bundles, and the patch overlay each receive the already
constructed service graph.

```mermaid
sequenceDiagram
    autonumber
    participant Boot as bootstrapHarnessServer
    participant Persist as DecafCoreModule
    participant Svc as decaf Service.boot
    participant Profile as profile bundles
    participant Loader as PluginLoaderService
    participant Patch as harness.patch.json
    participant Nest as createHarnessServerModule

    Boot->>+Persist: bootPersistence(adapter, alias)
    Persist-->>-Boot: adapter
    Boot->>+Svc: Service.boot()
    Svc-->>-Boot: services registered
    Boot->>Boot: SessionLogService.initialize + server models
    Boot->>+Profile: register base / web-app bundles
    Profile-->>-Boot: reversible effects collected
    Boot->>+Loader: initialize(roots, enabled, disabled) + activateAll()
    Loader-->>-Boot: allowlisted plugins activated
    Boot->>+Patch: apply settings, plugins, prompt sections
    Patch-->>-Boot: reversible effects collected
    Boot->>+Nest: createHarnessServerModule(snapshot models, extra controllers)
    Nest-->>-Boot: DynamicModule
    Boot->>Boot: NestFactory.create + host/write guards + listen()
```

1. **Persistence first.** The adapter is constructed and initialized with
   `DecafCoreModule.bootPersistence` (`FilesystemAdapter` by default, `RamAdapter`
   when configured). The same adapter alias is then reused by
   `SessionLogService.initialize` and by every server and plugin model.
2. **Services.** `Service.boot()` registers the decorated core services.
   `SessionLogService` and the four server models (`Session`, `SessionEvent`,
   `Settings`, `SkillRecord`) are attached to the adapter.
3. **Built-in bundles.** The selected profile (`base` or `web`) registers its
   bundles through the same `BundleContext` a plugin receives. Built-ins are not
   special-cased after this point.
4. **Plugins.** The loader discovers packages, activates only allowlisted ids,
   and registers each plugin's declarative and imperative contributions.
5. **Patch overlay.** `~/.decaf-harness/harness.patch.json` appends prompt
   sections, merges settings, and enables/disables plugins.
6. **Nest.** `createHarnessServerModule` snapshots the flavoured models and
   controller list, then Nest is created and the Host-header and write-request
   guards are applied.

The order is load-bearing: a model or controller registered by a plugin after
the Nest module is built has no generated REST route.

## Core runtime

Core is framework-free and safe to import from both processes. Every capability
is a decaf `@service("key")` and is located through `HarnessRegistry` or the
service-key convention.

| Capability | Service key | Module |
|:--|:--|:--|
| Event bus | `harness-event-bus` | `src/core/events/EventBus.ts` |
| Capability locator | `harness-registry` | `src/core/registry/HarnessRegistry.ts` |
| Session log | `harness-sessions` | `src/core/session/SessionLogService.ts` |
| Tools | `harness-tools` | `src/core/tools/ToolRegistry.ts` |
| Skills | `harness-skills` | `src/core/skills/SkillRegistryService.ts` |
| Skill catalog publisher | `harness-skill-catalog` | `src/core/skills/SkillCatalogPublisher.ts` |
| Prompts | `harness-prompts` | `src/core/prompt/SystemPromptService.ts` |
| Agents | `harness-agents` | `src/core/agent/AgentLoopService.ts` |
| LLM | `harness-llm` | `src/core/llm/LlmSelector.ts` |

Key invariants:

- **EventBus** supports the five Cordis-compatible dispatch modes (`emit`,
  `parallel`, `serial`, `waterfall`, `bail`) with reversible `register(...)`
  disposers. One mode per channel; handlers are snapshotted per dispatch.
- **Sessions are an append-only event log.** `SessionEvent.id` is
  `${sessionId}:${seq}`; rows are never updated or deleted. `deriveMessages`
  projects events into LLM messages; plugins can register their own
  message-producing event types.
- **Tools run through a guarded pipeline.** `tools/pre-execute` is a `bail`
  channel and `tools/post-execute` is `serial`; guard modes are `auto`, `ask`,
  and `never`, with `ask` failing closed when no approval handler exists. A
  denial still appends a failed `tool/result`.
- **The LLM is a service seam, not an adapter.** `BaseLlmService extends
  ClientBasedService<LlmClient, LlmServiceConfig>`; `DeepSeekLlmService` and
  `MockLlmService` are product providers selected through `LlmSelector`, and
  plugins add providers through the same seam.
- **Errors are decaf `BaseError` subclasses** from `src/core/errors.ts`
  (`HarnessError`, `SessionNotFoundError`, `ToolExecutionError`,
  `LlmServiceError`, `PluginLoadError`); no raw `Error` escapes a service
  boundary and there is no `console.*`.

## Delivered capability surfaces (Phases 0–6)

Beyond the four layers above, the delivered harness adds the following
capabilities. Each is a decaf service/plugin under the module named here; the
architecture is unchanged — they compose through the same `HarnessRegistry`,
`EventBus`, `BundleContext`, and persistence seams.

| Capability | Module | Notes |
|:--|:--|:--|
| Auth / remote-method guard, credentials | `src/server/auth/remote-method.guard.ts`, `src/core/credentials/` | Bearer/loopback authorization for remote methods; credential references only (values stay external) |
| Attachments | `src/core/attachment/` (`AttachmentService`, `AttachmentStore`), `src/server/controllers/attachments.controller.ts` | Content-addressed durable attachments, upload route, image normalization, request projection |
| Deliverables (`present`) | `src/core/deliverables/` (`DeliverableService`, `ledger.ts`) | Deliverable model plus workspace-change ledger |
| Plan mode, goal, schedule, presets | `src/core/plan/`, `src/core/goal/`, `src/core/schedule/`, `src/core/preset/` | Logged plan state + tools, event-sourced same-session goal, durable host-wide schedules, per-agent presets |
| Workspace registry | `src/core/workspace/` (`WorkspaceRegistry`, `WorkspaceFiles`, `WorkspaceDirectoryPicker`), `src/server/controllers/workspace*.controller.ts` | Durable host-wide workspaces with bounded browse/pick |
| Session lifecycle | `src/core/session/` (`SessionQueryService`, `titles.ts`, `projections.ts`, `checkpoints.ts`, `working-directory.ts`, `CompactionService`) | Query/stats, titles, projection cache, semantic checkpoints, durable cwd, and compaction |
| Execution: sandbox, subprocess, jobs | `src/core/tools/SandboxPolicy.ts`, `src/core/tools/SubprocessService.ts`, `src/core/tools/builtin/job.service.ts`, `src/server/controllers/jobs.controller.ts` | Per-call sandbox policy, managed process seam, background-job registry with HTTP observation |
| MCP, LSP, web | `src/core/tools/McpToolBridge.ts`, `src/core/tools/builtin/lsp.tool.ts`, `src/core/tools/builtin/web-*.ts` | MCP tool bridge, LSP navigation, and the unified web tools |
| Subagents and teams | `src/core/subagent/`, `src/core/team/` | Spawn/fork providers with depth caps, and the agent-team task DAG |
| Context loaders, interactions | `src/core/context/`, `src/core/interaction/` | Instructions/file-reference/time/snapshot precedence, ask-user and permission presets |
| ACP and SDK | `src/acp/` (`protocol`/`server`/`client`), `src/sdk/` (`protocol`/`server`/`client`) | Agent-client protocol bridge and the public programmatic SDK |
| CLI and host shell | `src/cli/` + `bin/harness.cjs` + `apps/cli`, `src/server/host/` | `harness serve/web/run/session/model/skills/plugin/config`; host shell, static serving, plugin inventory, open-in-app |
| Plugins | `plugins/*` | Six parity capability plugins, the standalone `office` tools plugin, and the merged `creator` skill plugin |
| Extension surfaces (marketplace, creator console, inbox, audit) | `plugins/extensions-marketplace`, `plugins/inbox`, `plugins/audit`, `plugins/creator/src/backend/console/`, `src/client/app/pages/plugins/surfaces.page.ts` | Curated catalog with installed fallback, approval-gated creator request → plan → sandbox → diff → approve → apply/rollback pipeline with secret-reference redaction, attention inbox, append-only audit trail, and the deep-link UI routes |

## Server layer

`src/server` is a `for-nest` application, not a second runtime. It owns HTTP,
request context, persistence composition, and the SSE bridge.

- `env.ts` defines the immutable `Environment.accumulate` shape, grouped as
  `harness`, `persistence`, `logging`, and `plugins`, with `GROUP__KEY`
  overrides (`HARNESS__PORT`, `PERSISTENCE__ADAPTER`, `PLUGINS__ENABLED__0`, …).
- `module.ts` builds `DecafCoreModule.forRoot` plus the flavour-specific model
  module. `createHarnessServerModule` snapshots `Adapter.models(flavour)` and
  attaches generated model controllers and custom controllers.
- `bootstrap.ts` owns the boot order in the previous section.
- `events/sse.ts` merges session events and live agent channels into one hot
  stream; it is disabled until the `web-app` profile enables it.
- `controllers/*` exposes `/sessions`, `/settings`, `/skills`, `/plugins`,
  `/plugins/:id/detail`, `/plugins/ui-contributions`, and the SSE stream. Models
  decorated by plugins get generated routes through `for-nest`'s
  `FromModelController`. The `PluginsController` `:id/detail` route reads the
  installed package's own `README.md`/`CHANGELOG.md` (bounded and truncated),
  redacts the description, README, CHANGELOG, and load error, and lists the
  contributions it owns in the live catalog; a `:id/ui/index.js` probe
  answers an empty ES module for plugins that ship no client bundle.
- Transport security: CORS is disabled by default; a Host-header guard rejects
  DNS-rebinding attempts; write requests require an allowed Origin and JSON
  content type. Binding to a non-loopback host is an explicit opt-in.

## Client layer

`src/client` is a standalone Angular application built on `for-angular`.

- `app/app.config.ts` wires Ionic, the rendering engine, HTTP, router, decaf
  i18n, `AGENT_CHAT_TRANSPORT`, and a pinned list of dynamic components.
- `app/shell/` is the app shell (sessions, plugin status, settings/plugins/
  language actions); `app/pages/` holds chat, settings, plugins, terminal, the
  plugin demo, and the plugin-backed extension surfaces (see below).
- `app/transport/` implements `AgentChatTransport`; the raw harness SSE frames
  stay internal and are folded into the for-angular chat vocabulary.
- `app/plugins/` is the client contribution plane: the revisioned
  `ContributionRegistry`, the dynamic `PluginUiModuleLoader` (`/plugins/:id/ui/index.js`),
  the frozen slot vocabulary, the `decaf-slot` / `decaf-page-outlet` /
  `decaf-desktop-overlay` outlets, `ThemeService`, and `PluginI18nService`.
- **Theming is data + CSS.** A `ThemeContribution` is `{ kind: "theme", id,
  name, stylesheets }` applied as ordered `<link>` stylesheets; no theme model
  class or `ThemeModel`/`createThemeModel` wrapper is required. `ThemeService`
  activates exactly one theme at a time via
  `html[data-harness-plugin-theme="<themeId>"]`, so only that theme's
  `:root[data-harness-plugin-theme="<id>"]` rules can override host tokens.
  `theme-token-policy.ts` restricts host overrides to the `--dsw-alias-*` /
  `--dsh-*` allowlist, keeps plugin-private `--ds-plugin-<id>-*` tokens under
  `[data-plugin-id="<id>"]`, and `validateThemeCss` rejects unscoped `:root`
  rules. `PluginAssetResolver.resolveStylesheet` further limits a sheet to the
  harness/document origin, a root-relative URL, or an origin listed in
  `HARNESS_PLUGIN_STYLESHEET_ORIGINS`, and `ThemeService` re-runs the token
  check on a loaded same-origin sheet and detaches it on violation. The
  active-theme selector, token allowlist, and origin allowlist are a security
  boundary, not just a style convention.

The client has two plugin-UI paths:

1. **Contribution plane (v2).** Decorated model contributions are published by
   the server and mounted by the outlets.
2. **Build-time components.** A plugin can ship Angular components as a
   `@decaf-ts/for-angular/<name>` subpath. Anything rendered dynamically must be
   pinned in `app/dynamic-components.ts` through
   `HARNESS_DYNAMIC_COMPONENTS_TOKEN`, or production tree-shaking drops the
   self-registering `@Dynamic()` constructors.

### Extension surfaces (web)

Four plugin-backed surfaces are also first-class client pages, so a link,
bookmark, or browser back/forward works without routing through `/plugins`
first. `app/pages/plugins/surfaces.page.ts` hosts each panel full-page, and
`app.routes.ts` maps the deep links:

| Route | Panel | Backing plugin | Enabled-only API |
|:--|:--|:--|:--|
| `/extensions` | Marketplace | `extensions.marketplace` | `GET /marketplace/catalog` |
| `/creator` | Creator console | `@decaf-ts/harness-creator` (console mounted) | `/creator/requests…` |
| `/inbox` | Inbox | `@decaf-ts/harness-inbox` | `GET /inbox…` |
| `/audit` | Audit | `@decaf-ts/harness-audit` | `GET /audit…` |

On `/plugins` the same panels render as in-page tabs: **Installed** always, plus
**Marketplace**, **Creator**, **Inbox**, and **Audit**, each only while its
plugin is enabled. `PluginsPage.tabs` derives the tab set from the live plugin
list and reconciles the active tab after every reload, so enabling a plugin adds
its tab and disabling one removes exactly that tab and nothing else. The shell's
sidebar links and command-palette entries for these routes are gated the same
way (`hasMarketplace`/`hasCreator`/`hasInbox`/`hasAudit`). The Installed tab
always renders the first-run **onboarding** panel, which links to all four
surfaces even when a plugin is disabled.

Every panel degrades instead of failing when its plugin is off. The marketplace
panel falls back to the core installed-plugin list (`GET /plugins`) after a
`404`; the creator console shows a disabled banner. Both detect the disabled
state through `isNotFound()` (a mapped `HarnessError` with `code === 404`),
because `HarnessApiClient` re-wraps every HTTP failure rather than surfacing a
raw `HttpErrorResponse`.

**Per-plugin detail.** An installed-plugin card has an **Open** action that
loads `GET /plugins/:id/detail` (`src/server/controllers/plugin-detail.ts`) and
renders the plugin's own README through a safe markdown subset (no raw HTML),
its **contribution map** grouped by kind, and an info tab with declared
capabilities, bundles, versions, trust model, and any load error. The payload
carries only manifest metadata and package-shipped documentation, redacted for
secrets, bounded to 256 KiB with `readmeTruncated`/`changelogTruncated` flags.

The marketplace's Install action has no REST install route: it navigates to
`/creator?action=install&target=<package>&prompt=…`, prefilling the creator
console so the install stays on the same approval-gated
request → plan → sandbox → diff → approve → apply/rollback pipeline.

## Plugin mechanism

### Manifest v2

A harness plugin is an npm package whose `package.json` carries
`decaf.plugin`. Version 2 is the standard:

```json
{
  "name": "@acme/harness-notes",
  "version": "1.0.0",
  "type": "module",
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

| Field | Meaning |
|:--|:--|
| `apiVersion` | `2` selects the v2 entry-scan path. |
| `id` | Stable plugin id; the contribution catalog and `BundleContext.pluginId` use it. |
| `entry` | Module scanned for decorator contributions, plugin definitions, and exported `{ name, register }` bundles. Defaults to the package entry when omitted. |
| `capabilities` | Declared capability set, recorded on the plugin status and used to restrict the bundle context. Informational for activation. |
| `dependsOn` | Dependency ranges keyed by plugin id. **Recorded, not enforced**: the loader neither topologically sorts nor gates activation on it. |
| `bundles` (v1) | Legacy imperative entrypoint list. Still supported as the escape hatch; each module is imported directly and decorator metadata is not scanned. |

The six parity capability plugins (`terminal`, `workflow`, `files`, `gen-ui`,
`memory`, `modlens`) use `apiVersion: 2` and `entry: "./lib/esm/index.js"`. The
standalone `office` plugin (`@decaf-ts/harness-office`, id `office`) uses the
same manifest shape and entry; it is backend-only (three model-facing Office
tools plus services), absent-safe, and built with
`npm --prefix plugins/office run build` rather than the parity
`build:plugins` script. The merged `@decaf-ts/harness-creator` skill plugin uses
the same manifest shape with `entry: "./dist/index.js"` and contributes bundled
skill providers plus a theme. It packs the five first-party `skills/creator`
trees, `theme`, and the gated encrypted `content/decaf` payload; the dev-only
decaf plaintext snapshot is git-ignored, regenerated locally by
`npm --workspace @decaf-ts/harness-creator run materialize`, and excluded from
the package tarball.

### Discovery, allowlist, lifecycle

1. **Discovery** scans `plugins.roots`, `process.cwd()/node_modules`, and
   `~/.decaf-harness/plugins`, reads every `package.json` with the manifest
   field, and de-duplicates by package name.
2. **Allowlist** activates only packages listed in `plugins.enabled`.
   `plugins.disabled` wins. A transitive dependency that ships a manifest is
   discovered but never auto-executed.
3. **Activation** resolves and imports the entry through the
   `@decaf-ts/integrations/loader` `ObjectLoader`, collects decorator
   contributions and definitions, and runs each bundle's `register(ctx)` with a
   fresh effect collector. A failure unwinds pending and already-applied effects
   and raises `PluginLoadError`.
4. **Disable / enable** unwinds every registered disposer in reverse order;
   `enable` re-activates. Tool, prompt, event, LLM-provider, and UI effects
   apply or unwind immediately; generated model routes exist only for models
   registered before boot.
5. **Self-management** is exposed only through the approval-gated
   `harness_plugins` tool: `install` stages a package, re-validates the
   manifest, and rolls back on failure; `remove` disables before deleting and
   refuses built-ins; `update` reinstalls while preserving the enable state.
   Installation never activates — the allowlist and an explicit `enable` remain
   the only activation paths.

### Loader and contribution collection

`PluginLoaderService` is the `harness-plugins` decaf service. For a v2 entry it
collects three kinds of exports:

- **Decorator contributions** from `@panel`, `@page`, `@flow`, `@theme`, and
  `@locale` (`@decaf-ts/ui-decorators/plugin`) plus `@llmProvider`
  (`@decaf-ts/harness`), via `collectModuleContributions` and
  `collectLlmProviderContributions` in `src/plugins/contributions/context.ts`.
- **Plugin definitions** created with `definePlugin` / `defineBundle`.
- **Bundle objects** exporting `{ name, register }`, as a `bundles` array, a
  default export, or named exports.

Imperative registrations use `BundleContext` (see
[plugin development](./plugin-development.md)). Every registration must push its
disposer through `ctx.effect(...)`; an unpushed registration leaks on disable.

### Contribution registry, catalog, and slots

`ContributionRegistry` (`src/plugins/contributions/ContributionRegistry.ts`) is
the server-plane catalog. It stores panels, pages, flow steps, themes, locale
namespaces, and LLM-provider descriptors, assigns a monotonic
`catalogRevision`, and publishes a delta on the `plugin.catalog` EventBus
channel.

- `GET /plugins/ui-contributions` serves the revision snapshot (with a
  `catalogRevision` short-circuit for clients that are already current).
- `GET /sse/events/stream` (or `/events/stream`) forwards `plugin.catalog`
  frames to the client.
- The client `ContributionRegistry` reconciles by revision and remounts only
  what changed.

Keys and precedence:

| Plane | Key | Behaviour |
|:--|:--|:--|
| Server catalog | `${pluginId}:${kind}:${id}` | Same-plugin re-registration replaces; different plugins partition and both survive. Sorted by `order`, then `id`. |
| SDK / client | `kind:id` | Same de-duplication rule at the SDK boundary; the Angular client additionally uses `weight` as a tie-break. |

LLM providers and session event types are globally keyed and **do** replace the
previous value, restoring it on dispose. Duplicate tool, prompt-section, and
skill-provider names throw rather than override.

**Slots are a host vocabulary, not a decorator.** There is no `@slot` decorator
and no `SlotContribution` type. A panel targets a host slot through its
`slot: string` field. The frozen v1 vocabulary is `sidebar`, `dock`,
`chat-region`, `pages`, and `desktop.overlay`; a dotted target such as
`sidebar.right.pane.tab` resolves to the root outlet. The app mounts `sidebar`
and `dock` in the shell, `chat-region` in the chat page, `pages` through
`decaf-page-outlet`, and the desktop overlay at the app root.

**A panel body is a decorated model.** `@uimodel`/`@uilayout`/`@uielement`/
`@uilayoutprop` metadata is rendered by `ModelRendererComponent` →
`Renderable.render` → `RenderingEngine` → `NgxRenderingEngine`. There is no
`DynamicModelBuilding` class or symbol; dynamic model building is the decorated
model metadata plus the runtime renderer. Components contributed with a
`component` are mounted directly through `NgxRenderingEngine.createComponent`.

Slot control is contribution control, not a slot registry:

| Operation | Developer action |
|:--|:--|
| Add | `@panel({ id, slot, ... })`, `ctx.registerPanel(...)`, or a v2 entry scan. |
| Replace (same plugin) | Re-register the same `kind:id`. |
| Remove | Dispose the registration, disable the plugin, or `clear()`. |
| Reorder | `order` (server and client) then `weight` (client only); no imperative reorder API. |
| Width | `width: "sm" \| "md" \| "lg" \| <CSS width>`; the outlet maps presets and sets `width`/`flex`. |
| Weight | Numeric; the client outlet sets CSS `flex-grow`. |
| Layer / stacking | `layer`, `z`, `position`, `pointerEvents` on the desktop overlay; two z-index buckets on `decaf-slot`. |

### Plugins extending plugins

Composition is explicit, not manifest inheritance. The manifest has no
`extends`/`overrides` field and `dependsOn` is informational. The supported
mechanisms are:

- `defineBundle({ plugins: [...] })` in
  `@decaf-ts/harness-plugin-sdk` runs each nested plugin's `setup` and unwinds
  them in reverse.
- Decorated subclass inheritance: an undecorated subclass inherits its base
  contributions; a decorated subclass accumulates them.
- Name-scoped replacement: same-plugin re-registration replaces; LLM providers
  and session event types are globally keyed and replace; cross-plugin UI
  contributions with the same `kind:id` **partition** by `pluginId` and both
  survive.
- Locale namespaces are the exception: they merge last-wins.

### Known limits (do not overclaim)

There is no `@slot` decorator or slot registry, no imperative reorder, no
cross-plugin panel override, no nested slot/tab model, and no panel outlet on
`pages`. `movable` is unused and `collapsible` is attribute-only. `z`,
`position`, and `pointerEvents` are honored only by the desktop overlay. Models
and controllers must register before the Nest module is built. The
`extensions.marketplace` plugin serves a **curated first-party catalog**, not a
public registry browser, and has no REST install route; installs still go
through the approval-gated `harness_plugins` tool or the creator console. The
vm-based dynamic runner remains dropped; plugins run in-process. All of this is
recorded with code references in `PARITY.md` §4.3 and `src/plugins/AGENTS.md`.

### Trust model

`PLUGIN_TRUST_MODEL = "process"`. An enabled plugin runs inside the harness
process with the complete service graph, the process environment (including LLM
credentials), the persistence root, and unrestricted network access. The sandbox
boundary is the OS process, not `BundleContext`; `effect()` disposers provide
containment for reversible registrations, not isolation. `GET /plugins` reports
`trustModel: "process"`, and every activation or state change emits a structured
audit log. Because enable and install are trust-boundary changes, every
`harness_plugins` action sets `requiresApproval: true`.

## How plugins rely on decaf

Plugins are ordinary consumers of the decaf-ts framework. They do not get a
parallel runtime.

- **Services and DI.** Core capabilities are decaf `@service("<key>")` classes.
  A plugin service follows the same convention and is resolved with
  `Service.get` or `HarnessRegistry`; dependencies are `@service` properties.
  `BundleContext` exposes the already-constructed capability services.
- **Decorated models and persistence.** Plugin state is a decaf `Model`
  (`@model`, `@pk`, `@prop`, …) persisted through `ModelService`/`Repository`
  over the harness adapter. `ctx.registerModel(Model)` flavours the model before
  the server snapshots `Adapter.models(flavour)`, so `for-nest` generates its
  REST routes.
- **UI decorators and dynamic model building.** Panels, pages, forms, and list
  surfaces are decorated model classes using `@uimodel`, `@uilayout`,
  `@uielement`, `@uilayoutprop`, and `@uion` from `@decaf-ts/ui-decorators`.
  The host renders them through the for-angular `NgxRenderingEngine`. There is
  no `DynamicModelBuilding` symbol; the dynamic path is decorator metadata plus
  the renderer. Plugin contribution decorators (`@panel`, `@page`, `@flow`,
  `@theme`, `@locale`) come from `@decaf-ts/ui-decorators/plugin`.
- **Integrations loader.** The loader imports plugin entry modules and v1
  bundle entrypoints through `ObjectLoader` from
  `@decaf-ts/integrations/loader`.
- **HTTP and SSE.** Plugin controllers are registered before the Nest module is
  built and share the `for-nest` request pipeline. `ctx.enableSse()` mounts the
  SSE bridge for plugins that stream live frames.
- **Environment and errors.** Plugin config uses `Environment.accumulate` with
  grouped `GROUP__KEY` variables; failures are decaf `BaseError` subclasses and
  are logged through the contextual logger, never `console.*`.
- **SDK isolation.** The generic authoring SDK is
  `@decaf-ts/integrations/plugins/sdk`; the scaffolder is
  `@decaf-ts/integrations/plugins/cli`. `@decaf-ts/harness-plugin-sdk@0.3.0` at
  `harness/harness-plugin-sdk` is a thin adapter that re-exports the generic SDK
  and adds the canonical `./skills` `BundledSkillProvider` /
  `createBundledSkillProvider` (moved out of `@decaf-ts/integrations` in
  `1.1.0`), the shared secret-redaction helpers, the harness `BundleContext`
  mock, endpoint-shaped catalog re-exports, and harness assertions. Neither
  package depends on the harness
  runtime, so plugin packages can be type-checked and tested without booting the
  server.
- **Plugin scaffolder.** `@decaf-ts/integrations/plugins/cli` renders a pinned
  template as data: a `template.json` manifest (`decaf.plugin.template.v2`) plus
  rendered files, with a SHA-256 tree digest recorded in `integrity.json`.
  `--template-ref` pins a tag or commit, fetched trees cache under
  `~/.cache/decaf/plugin-templates/<owner>/<repo>/<ref>`, and the CLI falls back
  to the embedded `templates/plugin/v2` copy offline. Template sources are
  confined to the resolved template root — absolute paths, `..` traversal, and
  symlinks that escape the root are rejected — so the renderer cannot read or
  write outside the tree.

## Source-of-truth map

| Topic | Authoritative file |
|:--|:--|
| Boot order, persistence, transport guards | `harness/src/server/bootstrap.ts`, `harness/src/server/AGENTS.md` |
| Core services and invariants | `harness/src/core/AGENTS.md`, `harness/src/core/**` |
| Client and contribution plane | `harness/src/client/AGENTS.md`, `harness/src/client/app/plugins/**` |
| Manifest, loader, lifecycle, trust | `harness/src/plugins/types.ts`, `harness/src/plugins/PluginLoaderService.ts`, `harness/src/plugins/AGENTS.md` |
| Catalog, keys, slots, precedence | `harness/src/plugins/contributions/ContributionRegistry.ts`, `harness/PARITY.md` §4.3 |
| Extension surfaces + per-plugin detail | `harness/src/client/app/pages/plugins/**`, `harness/src/client/app/app.routes.ts`, `harness/src/server/controllers/plugin-detail.ts` |
| Developer plugin API | `harness/workdocs/plugin-development.md`, `integrations/src/plugins/sdk/**`, `integrations/src/plugins/cli/**`, `harness/harness-plugin-sdk/src/**` |
