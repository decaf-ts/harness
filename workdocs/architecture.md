# Harness Architecture

`@decaf-ts/harness` is the first-party full-stack AI agent application built on
decaf-ts. It is a client-server product — a `for-nest` backend, a `for-angular`
web client, pure-TS contracts shared by both, and a framework-free, back-end-only
core runtime — plus a plugin engine that extends all of them. This document describes
how the package is put together and how a plugin participates in it. It is kept
current in place.

This is the architecture view. The code-adjacent details live in:

- `PARITY.md` — upstream-to-decaf transformation map; §4.3 is the validated
  extension-surface / panel / slot model.
- `src/backend/core/AGENTS.md`, `src/backend/server/AGENTS.md`, `src/backend/plugins/AGENTS.md` —
  module maps and invariants for each layer.
- `plugins/core/src/ui/slots/README.md`, `plugins/core/src/ui/undrawn/README.md`, `plugins/core/src/ui/styles/README.md` — the shared UI slot
  registry/outlet, the undrawn components and the token stylesheets.
- [`workdocs/plugin-development.md`](./plugin-development.md) — the developer
  plugin API with examples.

The vendored `upstream/deepseek` tree is reference-only; no runtime, build, or
source dependency points at it.

## Shared contracts, three layers, and one extension seam

| Layer | Location | Responsibility |
|:--|:--|:--|
| Shared contracts | `src/shared` | Pure TypeScript shared by every layer: `HarnessError` hierarchy, `Session`/`SessionEvent` models and event-type registry, token/statistics projections, and `@llmProvider` decoration. No `node:*`, `@nestjs/*` or `@angular/*` imports; published at `@decaf-ts/harness/shared`. |
| Core runtime | `src/backend/core` | Framework-free, back-end-only runtime (server, CLI, SDK and plugin back ends): event bus, capability locator, append-only session log and state/projection folds, LLM seam, tool contract/registry/guarded pipeline, system-prompt assembly, agent turn/step loop, and the skill registry. |
| Server | `src/backend/server` | `for-nest` application layer: HTTP routing, request-scoped decaf contexts, persistence boot order, SSE bridge, settings, plugin/profile/patch composition, and the `PluginHttpRegistry` gateway (live plugin controllers, runtime routes, and generated model routes). |
| Client | `src/frontend`, `plugins/*/src/ui`, `src/ui` | `for-angular` Angular CLI application (`src/frontend`, outside the library program) over the slot contract of the core plugin (`@decaf-ts/harness-core/ui/slots`), its shared entry (`@decaf-ts/harness-core/ui/common`), the plugin UI (`@decaf-ts/harness-<id>/ui`) and what belongs to no plugin in `src/ui` (`@harness/agent`, `@harness/stories/*`, `@harness/testing/*`): root shell regions, `@uislot` page models, workspace page (tabs, sidebar, chat/composer, tabbed right panel), settings page, `AgentChatTransport` implementation, and plugin contribution plumbing. |
| Plugins | `src/backend/plugins`, `plugins/*`, `harness-plugin-sdk` | Manifest types, the loader with `source`/`npm`/`auto` resolution, the contribution catalog, built-in profile bundles, the 27 first-party packages under `plugins/*` (see the [plugin catalog](./plugin-catalog.md)), and the harness adapter over `@decaf-ts/integrations/plugins/sdk` (which also owns the canonical `./skills` `BundledSkillProvider`). |

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#e8f1fb','primaryTextColor':'#17324d','primaryBorderColor':'#8bb8e8','lineColor':'#5b7f9e','secondaryColor':'#f6eefb','tertiaryColor':'#eaf7ef'}}}%%
graph TD
  subgraph Client["Client · for-angular (src/frontend + src/ui)"]
    Shell["Root shell · @uislot pages · transport"]
    CReg["ContributionCatalog<br/>plugins · theme · locale · panels"]
  end
  subgraph Server["Server · for-nest (src/backend/server)"]
    Boot["bootstrapHarnessServer"]
    Nest["HarnessServerModule<br/>controllers · SSE · settings"]
  end
  subgraph Core["Core · framework-free (src/backend/core)"]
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
    Gateway["PluginHttpRegistry<br/>live controllers · routes · models"]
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
  Loader --> Gateway
  Gateway --> Nest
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

`bootstrapHarnessServer()` in `src/backend/server/bootstrap.ts` performs an explicit,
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
    Boot->>Boot: Repository.forModel(HARNESS_SERVER_MODELS, adapter.alias)
    Boot->>+Svc: Service.boot()
    Svc-->>-Boot: services registered
    Boot->>Boot: SessionLogService.initialize
    Boot->>+Profile: register base / web-app bundles
    Profile-->>-Boot: reversible effects collected
    Boot->>+Patch: read harness.patch.json
    Patch-->>-Boot: plugin enable/disable + settings/prompt payload
    Boot->>+Loader: initialize(roots, enabled, disabled, patchEnable, patchDisabled) + activateAll()
    Loader-->>-Boot: effective-allowlisted plugins activated
    Boot->>+Patch: apply settings, plugin overlay, prompt sections
    Patch-->>-Boot: reversible effects collected
    Boot->>+Nest: createHarnessServerModule(snapshot models, extra controllers)
    Nest-->>-Boot: DynamicModule
    Boot->>Boot: NestFactory.create + host/write guards + listen()
```

1. **Persistence first.** The adapter is constructed and initialized with
   `DecafCoreModule.bootPersistence` (`FilesystemAdapter` by default, `RamAdapter`
   when configured). The same adapter alias is then reused by
   `SessionLogService.initialize` and by every server and plugin model.
2. **Models and services.** The four server models (`Session`, `SessionEvent`,
   `Settings`, `SkillRecord`) are attached to the adapter first via
   `Repository.forModel` (`HARNESS_SERVER_MODELS`) because the credential
   resolver reads `CredentialBinding` during `Service.boot()`. `Service.boot()`
   then registers the decorated core services, and `SessionLogService.initialize`
   attaches the session log to the same adapter.
3. **Built-in bundles.** The selected profile (`base` or `web`) registers its
   bundles through the same `BundleContext` a plugin receives. Built-ins are not
   special-cased after this point.
4. **Plugins.** The boot patch overlay (`~/.decaf-harness/harness.patch.json`)
   is read first and its `plugins.enable`/`plugins.disable` lists are folded
   into the effective boot allowlist
   `(plugins.enabled ∪ patch.plugins.enable) − plugins.disabled − patch.plugins.disable`,
   excluding uninstalled names, before `activateAll()`. Boot
   `plugins.disabled` (config/env/CLI) is the immutable operator kill-switch and
   wins over every enable source; the patch `plugins.disable` list is folded
   into the loader's trust state before activation, so a disabled package is
   never resolved, imported, or registered. The loader then discovers packages
   according to `PLUGINS__MODE` (`source` reads built packages in `plugins/*` in
   place, `npm` reads installed module trees, `auto` prefers source when source
   roots are configured), validates manifest compatibility/entry/capabilities,
   orders effective-allowlisted ids by their `dependsOn` semver graph, and
   registers each plugin's declarative and imperative contributions. See
   [plugin loading modes](./plugin-loading-modes.md).
5. **Patch overlay payload.** The overlay's prompt sections, settings values,
   and plugin configuration are applied after activation; its plugin
   enable/disable lists were already folded into the effective allowlist in
   step 4.
6. **Nest.** `createHarnessServerModule` snapshots the built-in flavoured
   models and custom controller list, then Nest is created and the Host-header,
   CORS/write-request, and `PluginHttpRegistry` gateway middleware are applied.

The order is load-bearing for the built-in models: `Session`, `SessionEvent`,
`Settings`, and `SkillRecord` must be attached to the adapter before the Nest
model snapshot is taken. Plugin controllers, runtime routes, and plugin-model
generated routes are not part of that static snapshot — the gateway mounts and
unmounts them live at any point in the plugin lifecycle (`enable`, `disable`,
`update`), so a plugin installed after boot still gets its REST surface.

## Core runtime

Core is framework-free and back-end only: the server, the CLI, the SDK and the
back end of the plugins use it, and no front-end file imports it. What both sides
use is `src/shared`. Every capability
is a decaf `@service("key")` and is located through `HarnessRegistry` or the
service-key convention.

| Capability | Service key | Module |
|:--|:--|:--|
| Event bus | `harness-event-bus` | `src/backend/core/events/EventBus.ts` |
| Capability locator | `harness-registry` | `src/backend/core/registry/HarnessRegistry.ts` |
| Session log | `harness-sessions` | `src/backend/core/session/SessionLogService.ts` |
| Tools | `harness-tools` | `src/backend/core/tools/ToolRegistry.ts` |
| Skills | `harness-skills` | `src/backend/core/skills/SkillRegistryService.ts` |
| Skill catalog publisher | `harness-skill-catalog` | `src/backend/core/skills/SkillCatalogPublisher.ts` |
| Prompts | `harness-prompts` | `src/backend/core/prompt/SystemPromptService.ts` |
| Agents | `harness-agents` | `src/backend/core/agent/AgentLoopService.ts` |
| LLM | `harness-llm` | `src/backend/core/llm/LlmSelector.ts` |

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
- **Tool filesystem/process confinement follows the session workspace.** Before
  a tool runs, `ToolRegistry` resolves the session's `workspaceId` through
  `WorkspaceRegistry.requireRoot()` (canonical `realpath` plus allowed/forbidden
  root checks) and passes that root to every tool; unscoped sessions use
  `harness.tools.workspaceRoot`. Unknown, deleted, or symlink-swapped workspace
  bindings fail closed before tool execution, and every built-in file/process
  tool (`fs`, `glob`, `grep`, `shell`, `str_replace`, `apply_patch`,
  `bash_persistent`, `pty`, `job_create`) enforces the resolved root.
- **The LLM is a service seam, not an adapter.** `BaseLlmService extends
  ClientBasedService<LlmClient, LlmServiceConfig>`; `LlmSelector` picks the service.
  The one adapter, `ChatCompletionsLlmService`, belongs to `@decaf-ts/harness-providers`;
  core keeps only `MockLlmService`, and plugins add providers through the same seam.
- **Errors are decaf `BaseError` subclasses** from `src/backend/core/errors.ts`
  (`HarnessError`, `SessionNotFoundError`, `ToolExecutionError`,
  `LlmServiceError`, `PluginLoadError`); no raw `Error` escapes a service
  boundary and there is no `console.*`.

## LLM credential scoping

An LLM provider key configured as a `${credential:KEY}` reference is resolved per
request through the credential-binding hierarchy. `BaseLlmService.stream` passes
the request's `LlmCredentialScope` to `PerRequestScopedCredentialResolver`
(`src/backend/core/scoping/ScopedCredentialResolver.ts`), which walks project →
workspace → organization inside the request's tenant and hands the winning
binding's `secretRef` to the secret store. The resolved key is used for that
call only and never logged. Bindings are managed by `CredentialBindingService`
(`harness-credential-bindings`) and exposed at `/credentials`,
`/projects/:projectId/credentials`, `/workspaces/:workspaceId/credentials`, and
`/scoping/effective/credential/:key`; a binding stores a `secretRef` token,
never a secret value.

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#e8f1fb','primaryTextColor':'#17324d','primaryBorderColor':'#8bb8e8','lineColor':'#5b7f9e','secondaryColor':'#f6eefb','tertiaryColor':'#eaf7ef'}}}%%
sequenceDiagram
    autonumber
    participant Req as AgentLoop / AgenticRun
    participant Llm as BaseLlmService
    participant Pr as PerRequestScopedCredentialResolver
    participant Eff as EffectiveBindingResolver
    participant Sec as Secret store

    Req->>+Llm: stream(request + credentialScope)
    Llm->>+Pr: resolveScoped("${credential:KEY}", scope)
    Pr->>+Eff: resolveCredential(project → workspace → org, KEY)
    Eff-->>-Pr: winning binding (secretRef, effectiveScope)
    Pr->>+Sec: resolve(secretRef)
    Sec-->>-Pr: secret value
    Pr-->>-Llm: resolved key for this call
    Llm->>Llm: use the resolved request key (plain keys use the boot-time key)
    Llm-->>-Req: LlmResponse
```

A request scope comes from `AgentTurnOptions` / `AgenticRunRequest`
(`projectId`, `workspaceId`, `organizationId`); `TaskRoutingService` forwards a
task's `projectId` into the agentic run. Without a scope the process-wide
default-org resolver is used. An unknown project or workspace inside the default
tenant falls back to that default-org resolver, but a request for another
organization fails closed. A missing binding or unreadable secret
(`BINDING_NOT_FOUND`) is not an unknown scope, so it fails closed too
(`LlmCredentialError`) instead of borrowing another key. Boot resolves a
`${credential:...}` key against the default organization once, but an absent
binding or secret (`BINDING_NOT_FOUND` / `CREDENTIAL_NOT_FOUND`) is deferred to
per-request resolution instead of aborting the boot: the server starts on both
`fs` and RAM persistence (the model repositories are attached to the active
adapter before `Service.boot()`), and each request fails closed until the secret
resolves. A genuine configuration error still fails at boot. An organization
binding (or a plain, non-reference key) gives unscoped requests a baseline
before per-project/workspace overrides apply. A plain (non-reference) `apiKey`
bypasses scoped resolution.

`organizationId` on these routes is caller-asserted: it scopes credential
selection but is not an authentication or multi-tenant authorization boundary.

## Delivered capability surfaces (Phases 0–6)

Beyond the shared contracts, three runtime layers, and plugin seam above, the delivered harness adds the following
capabilities. Each is a decaf service/plugin under the module named here; the
architecture is unchanged — they compose through the same `HarnessRegistry`,
`EventBus`, `BundleContext`, and persistence seams.

| Capability | Module | Notes |
|:--|:--|:--|
| Auth / remote-method guard, credentials | `src/backend/server/auth/remote-method.guard.ts`, `src/backend/core/credentials/` | Bearer/loopback authorization for remote methods; credential references only (values stay external) |
| Attachments | `src/backend/core/attachment/` (`AttachmentService`, `AttachmentStore`), `src/backend/server/controllers/attachments.controller.ts` | Content-addressed durable attachments, upload route, image normalization, request projection |
| Deliverables (`present`) | `src/backend/core/deliverables/` (`DeliverableService`, `ledger.ts`) | Deliverable model plus workspace-change ledger |
| Plan mode, goal, schedule, presets | `src/backend/core/plan/`, `src/backend/core/goal/`, `src/backend/core/schedule/`, `src/backend/core/preset/` | Logged plan state + tools, event-sourced same-session goal, durable host-wide schedules, per-agent presets |
| Workspace registry | `src/backend/core/workspace/` (`WorkspaceRegistry`, `WorkspaceFiles`, `WorkspaceDirectoryPicker`), `src/backend/server/controllers/workspace*.controller.ts` | Durable host-wide workspaces with canonical `realpath` and allowed/forbidden-root policy (`HARNESS__WORKSPACES__ROOTS`; `403` on protected, outside, or symlink-escaped paths), a bounded picker that defaults to the first allowed root, bounded browse, and a raster-only raw preview endpoint (`415` for SVG/other types) with hardened headers; SVG renders as code/text in the UI |
| Session lifecycle | `src/backend/core/session/` (`SessionQueryService`, `titles.ts`, `projections.ts`, `checkpoints.ts`, `working-directory.ts`, `CompactionService`) | Query/stats, titles, projection cache, semantic checkpoints, durable cwd, and compaction |
| Execution: sandbox, subprocess, jobs | `src/backend/core/tools/SandboxPolicy.ts`, `src/backend/core/tools/SubprocessService.ts`, `src/backend/core/tools/builtin/job.service.ts`, `src/backend/server/controllers/jobs.controller.ts` | Per-call sandbox policy, managed process seam, background-job registry with HTTP observation |
| MCP, LSP, web | `src/backend/core/tools/McpToolBridge.ts`, `src/backend/core/tools/builtin/lsp.tool.ts`, `src/backend/core/tools/builtin/web-*.ts` | MCP tool bridge, LSP navigation, and the unified web tools |
| Subagents and teams | `src/backend/core/subagent/`, `src/backend/core/team/` | Spawn/fork providers with depth caps, and the agent-team task DAG |
| Context loaders, interactions | `src/backend/core/context/`, `src/backend/core/interaction/` | Instructions/file-reference/time/snapshot precedence, ask-user and permission presets |
| ACP and SDK | `src/backend/acp/` (`protocol`/`server`/`client`), `src/backend/sdk/` (`protocol`/`server`/`client`) | Agent-client protocol bridge and the public programmatic SDK |
| CLI and host shell | `src/backend/cli/` + `bin/harness.cjs` + `apps/cli`, `src/backend/server/host/` | `harness serve/web/run/session/model/skills/plugin/config`; host shell, static serving, plugin inventory, open-in-app |
| Plugins | `plugins/*`, `harness-plugin-sdk` | First-party plugins (parity capabilities, extension surfaces, AI-plane Providers/Runners/Usage, Studio agents/workflows, evals, board/integrations, projects, workspaces), the backend-only `office` tools plugin, and the merged `creator` skill plugin |
| Runtime plugin HTTP routes | `src/backend/plugins/PluginHttpRegistry.ts` | Pre-router `registerRoute` mounting, disabled-plugin controller gating, reserved `/host`/`/sse`/`/events` auth |
| Evals and prompt comparison | `src/backend/core/eval/`, `src/backend/server/controllers/evals.controller.ts`, `plugins/evals/` | Suites, frozen datasets, `POST /evals/:id/run` and `/evals/prompt/compare`, per-case graders, run/compare caps (including the combined invocation cap and time budget), ReDoS-safe regex grading (pre-flight unsafe-pattern rejection plus bounded worker-thread execution with a 50 ms per-test timeout), and redacted errors |
| AI budget and caps | `src/backend/server/controllers/budget.controller.ts`, `src/backend/server/services/BudgetService.ts`, `src/backend/server/models/budget.model.ts`, `plugins/usage/src/ui` (cost/usage surfaces) | Persisted company/project spend limit, currency, warning/hard-stop thresholds, and per-provider caps via `GET`/`PUT /ai/budget` |
| Extension surfaces (marketplace, creator console, inbox, audit) | `plugins/extensions-marketplace`, `plugins/inbox`, `plugins/audit`, `plugins/creator/src/backend/console/` | Curated catalog with installed fallback, approval-gated creator request → plan → sandbox → diff → approve → apply/rollback pipeline with secret-reference redaction, attention inbox, and append-only audit trail; the merged client shell renders workspace/home/settings routes and does not yet mount the old deep-link surface pages |
| Board intake and project attribution | `src/backend/core/board/` (`BoardService`, `BoardSourceRegistry`), `plugins/board*` | Project/workspace-scoped Jira and GitHub intake resolves the effective enabled integration, stamps the scope project on imported tasks, and reconciles legacy unscoped rows without overwriting an existing attribution |

## Board intake and project attribution

`BoardService.intake(sourceId, scope)` (`src/backend/core/board/BoardService.ts`) pulls
external rows from a registered board source and upserts them by
`(source, externalId)`. A call is scoped only when it supplies at least one of
`organizationId`, `projectId`, or `workspaceId` (for example
`GET /board?projectId=…` or `POST /board/intake/:sourceId?projectId=…`); an
unscoped call passes no scope and the provider keeps its global environment
settings.

For a scoped call, `BoardService` resolves the effective integration binding
most-specific-first (project → workspace → organization), skips bindings with
`enabled: false`, and fails with `BINDING_NOT_FOUND` when no level supplies an
enabled binding — there is no global fallback. The provider builds its client
from that binding's config. Imported rows are attributed to the selected
project:

- A direct `projectId` selects that project as-is.
- A workspace-only scope attributes the rows to the workspace's sole project; a
  workspace with zero or several projects, or an organization-only scope,
  imports rows without a project.
- On create, the resolved project is stamped on the task as `projectId`.
- On re-run, an existing `(source, externalId)` row is refreshed and gets the
  project only when it had none; an existing attribution is never overwritten.

This attribution is what makes a project-scoped `/board?projectId=…` and
`GET /tasks?projectId=…` render the imported Jira/GitHub cards. Previously the
rows were created with `projectId: null`, so they were invisible on the project
board that ran the intake. Regression coverage:
`tests/integration/core/board/board-service-project-attribution.test.ts`.

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#e8f1fb','primaryTextColor':'#17324d','primaryBorderColor':'#8bb8e8','lineColor':'#5b7f9e','secondaryColor':'#f6eefb','tertiaryColor':'#eaf7ef'}}}%%
sequenceDiagram
    autonumber
    participant UI as Board UI
    participant BC as BoardController
    participant BS as BoardService
    participant Eff as EffectiveBindingResolver
    participant Prov as Board source provider
    participant TS as TaskService

    UI->>+BC: POST /board/intake/jira?projectId=P
    BC->>+BS: intake("jira", { projectId: P })
    BS->>+Eff: resolveIntegration(project → workspace → org, "jira")
    Eff-->>-BS: enabled binding
    BS->>BS: intakeProjectId(scope) → P (or the sole workspace project)
    BS->>+Prov: intake(scope)
    Prov-->>-BS: ExternalTaskInput[]
    BS->>+TS: create / update rows with projectId=P
    TS-->>-BS: imported tasks
    BS-->>-BC: BoardIntakeResult
    BC-->>-UI: imported rows
```

## Server layer

`src/backend/server` is a `for-nest` application, not a second runtime. It owns HTTP,
request context, persistence composition, and the SSE bridge.

- `src/backend/core/config.ts` defines the immutable `Environment.accumulate` shape, grouped as
  `harness` (including `harness.llm`), top-level `llm`, `persistence`, `logging`,
  and `plugins`, with `GROUP__KEY` overrides (`HARNESS__PORT`, `LLM__MODEL`,
  `PERSISTENCE__ADAPTER`, `PLUGINS__ENABLED__0`, …). `HARNESS__APPROVAL__BROKER`
  is read as raw env by the web-app bundle (`src/backend/plugins/builtin/web-app.bundle.ts`),
  `creator.console` is the separate `CreatorEnvironment`
  (`plugins/creator/src/backend/console/config.ts`), and
  `pluginStylesheetOrigins` is a client env field
  (`src/frontend/src/environments/types.ts`).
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
  redacts the description, README, CHANGELOG, and load error, and appends a
  generated `## What this plugin adds` section listing the contributions the
  plugin owns in the live catalog; a `:id/ui/index.js` probe answers an empty ES
  module for plugins that ship no client bundle. The intent-level counterpart
  is the [plugin catalog](./plugin-catalog.md); the authoring rules are in
  [plugin development](./plugin-development.md#plugin-detail-and-the-generated-contribution-catalogue).
- Plugin HTTP routes: `PluginHttpRegistry` (`src/backend/plugins/PluginHttpRegistry.ts`)
  mounts `ctx.registerRoute` descriptors and gates plugin-owned controllers
  before the Nest router. The harness reserves `/host`, `/sse`, and `/events`:
  an exact reserved root cannot be registered, a route under a reserved prefix
  is authenticated by the registry middleware (bearer auth/host token, plus the
  desktop session secret on the reserved surface), and a disabled plugin's
  route or controller answers `404` on the next request without a restart. The
  controller gate matches prefixes case-insensitively, and only a route-less
  `OPTIONS` request is treated as an unauthenticated CORS preflight.
- Transport security: CORS is disabled by default; a Host-header guard rejects
  DNS-rebinding attempts; write requests require an allowed Origin and JSON
  content type. `HARNESS__AUTH__TOKEN` gates REST and live event streams when
  set, and a non-loopback bind fails closed (`401`) without it. Binding to a
  non-loopback host is an explicit opt-in and still requires network isolation.

## Client layer

`src/frontend` is a standalone Angular CLI application built on `for-angular`
(outside the root `tsconfig.json` library program; it is type-checked and built
with its own `tsconfig.app.json`). The harness-owned UI libraries live in the plugins
(`plugins/*/src/ui`) and, for what belongs to no plugin, in `src/ui` (`agent/`, `stories/` and
`testing/`); they are imported through path aliases:

- `@decaf-ts/harness-core/ui/slots` (`plugins/core/src/ui/slots`) — framework-neutral `SlotRegistry`
  (kinds `single`, `keyed`, `list`, `chain`, `hoc`) plus the Angular
  `DcfHarnessSlotOutletComponent` that resolves and mounts the payload of a slot key.
- `@decaf-ts/harness-core/ui/common` (`plugins/core/src/ui/common.ts`) — what every plugin
  takes from the core besides settings: API types, attachments, mentions, lazy loading and
  active plugins, preferences, theme services, workspace contracts, modal, resize handle,
  theme mode, artifact diff and code block. `@decaf-ts/harness-core/ui`
  (`plugins/core/src/ui/public-api.ts`) adds the components and re-exports `common`.
- Screen and panel components are in the plugin that owns them (`plugins/<id>/src/ui`, imported as
  `@decaf-ts/harness-<id>/ui`) or in the shared core plugin (`plugins/core/src/ui`).
- `@harness/agent` (`src/ui/agent`) — frozen components no screen draws.
- `@decaf-ts/harness-genui/ui` (`plugins/gen-ui/src/ui`) — generated-UI building blocks.

The module invariants are in the plugin and `src/ui` READMEs; the Angular app
composes these libraries and owns routing, shell layout, and transport.

- `app/app.config.ts` wires Ionic, the decaf rendering engine, the HTTP client
  (`harnessApiBaseInterceptor` resolves server-relative roots and attaches a
  bearer token when configured), `provideDecafRoutes(AppRoutes, ...)`, decaf
  i18n (en/pt), menu/dynamic-component plumbing, the shell slot declarations,
  and the `AgentChatService`/`HarnessAgentChatTransport` binding.
- **Routes (`app/AppRoutes.ts`).** Each page is a lazy `@uipage` whose `model`
  loads a `DcfPageComponent`; `AppRoutes` is an `@uiroutes` class:
  `/` redirects to `/login`; `/login` renders `LoginForm`
  (`showMenu`/`showHeader` off); `/home` renders `HomePageModel`;
  `/workspace` renders `WorkspacePageModel`; `/settings` and
  `/settings/:plugin` both render `SettingsPageModel`. `HomePageModel` and
  `SettingsPageModel` are menu entries; the workspace page is the full
  three-region workspace shell. Note that the login form's submit handler and
  the logout action are placeholders in this merge snapshot — the app
  currently authenticates REST/SSE via the configured `HARNESS_API_TOKEN`
  interceptor.
- **`@uislot` page models and shell regions.** A page model declares its page
  parts with `@uislot(Component, slot?, props?, options?)`
  (`plugins/core/src/ui/slots/layout-model.ts`). Five region names map onto the root shell:
  `top`, `left`, `main`, `right`, `bottom` (plus `footer`/`absolute` on the
  shell itself). For `main`, the decorator writes `@uielement` (or `@uichild` for
  a model), with the width in its props, so the decaf rendering engine draws the
  page body; the other regions are recorded and published at runtime by
  `PageSlotsService` (`app/services/page-slots.service.ts`), which reads the
  active routed model on `NavigationEnd`, registers each component into
  `SLOT_REGISTRY` under `shell.<region>`, publishes a `left` part through
  `MenuService` (expanding/fixing the shell menu while the page is active), and
  disposes every registration on `NavigationStart`. `AppComponent` renders each
  shell region with `DcfHarnessSlotOutletComponent` and hides regions with no entries.
- **Workspace page.** `WorkspacePageModel` composes the root shell through
  `@uislot`: topbar, sidebar, `main` chat, and right panel. The topbar is the
  session tab bar (`WorkspaceTopbarComponent`); the sidebar hosts the session
  list; `WorkspaceChatComponent` projects `AgentChatService` into the chat plugin's conversation/composer
  and hosts model/reasoning/approval
  selectors and the `@` file-reference picker; the right panel is the tabbed
  host of `plugins/side-panel` (mounted from `@decaf-ts/harness-side-panel/ui`),
  fed by `rightPanelEntries()` in `plugins/side-panel/src/ui/registry.ts` (ordered, signal-reactive entries);
  the Workspaces plugin registers the page the panel follows, and the plugins register their panels in `/ui/shell`.
  The session info is not a tab: an icon of the top bar, between its two buttons
  (region `actions`), opens a floating box of `plugins/workspaces`. Shared page
  state lives in `WorkspacePageService`.
- **Home and settings pages.** `HomePageModel` renders the
  `@decaf-ts/harness-workspaces/ui` workspaces list under `main`; `SettingsPageModel` binds `left`
  to `SettingsMenuComponent` and `main` to `MainComponent`, which selects a
  settings model from the static `PLUGIN_SETTINGS` registry
  (`pages/settings/plugin-settings.registry.ts` — plugin key, decorated settings
  model, and enable/disable persistence) and renders it through the decaf
  renderer. `/settings/:plugin` deep-links the same page to a plugin's entry.
- **Transport.** `app/transport/` implements `AgentChatTransport`; the client
  transport keeps the AI-SDK-compatible message/stream vocabulary while SSE frames
  stay internal. A conversation is followed through the `Session` item of the
  updates entry (`HarnessSessionFollower`,
  `src/frontend/src/app/transport/session.follower.ts`): it observes with
  `{ hidden: true }`, reads `GET /sessions/:id/history?after=<last seq>` on each
  change, and hands each durable event once and each text piece once (the text
  found in `partial` included); the chat folds them into the for-angular
  vocabulary. `send` posts the message at once and folds the turn whose durable
  `turn/start` carries its message id; `replay` keeps its log, its overlapping
  turns and the calls of other turns out; an idle conversation is not followed,
  and `HARNESS_SESSION_FOLLOWER` (`@decaf-ts/harness-core/ui/common`) binds
  `WorkspaceService` to the core contract, where it follows a drawn action's turn.
  Plugin catalog changes are surfaced through the same client
  (`HarnessApiClient.pluginsUiContributions` / `GET /plugins/ui-contributions`).
- **Plugin UI plane.** The server publishes the revisioned contribution catalog
  (`@panel`/`@page`/`@flow`/`@theme`/`@locale` metadata) from
  `src/backend/plugins/contributions/ContributionRegistry.ts` through
  `GET /plugins/ui-contributions` (with revision comparison via `?rev=`). The
  client mirrors the declaration/contribution model in
  `app/runtime/contributions/` (`ContributionCatalog`: ordered registration,
  priority shadowing/dedupe, nested anchors, theme isolation); the side panel
  registry lives in `plugins/side-panel/src/ui/registry.ts`. Anything rendered dynamically is
  registered through the Angular dynamic-component plumbing so production
  tree-shaking keeps the constructors.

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
| `capabilities` | Declared capability set validated against `PLUGIN_CAPABILITIES` (`panels`, `models`, `tools`, `services`, `controllers`, `events`, `skills`, `llm`, `generator`, `commands`; singular/shorthand aliases normalize, unknown names are rejected) and recorded on the plugin status. |
| `dependsOn` | Dependency ranges keyed by plugin id. **Enforced**: semver ranges are validated, activation follows a deterministic topological order, unresolved dependencies leave the plugin `pending` with `missingDependencies`, and cycles fail with the cycle path. |
| `compatibility` | Optional `decaf.plugin.compatibility.harness` (or `engines.harness`) semver range checked against the running harness version alongside `apiVersion`; mismatches surface in `PluginStatus.compatibility`/`harnessVersion`. |
| `config` | Optional bounded JSON config schema; values arrive as `ctx.config` and update at runtime via `harness_plugins update_config` or `POST /plugins/:id/config` (`onConfigChange`). |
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
2. **Allowlist** applies disabled-wins precedence to the effective boot
   allowlist `(plugins.enabled ∪ patch.plugins.enable) − plugins.disabled − patch.plugins.disable`,
   excluding uninstalled names. Boot `plugins.disabled` is an immutable
   operator kill-switch that wins over every enable source (boot allowlist,
   patch overlay, and runtime enable); the patch overlay `plugins.disable`
   list is folded into the loader's trust state before `activateAll()`, so a
   disabled package is never resolved, imported, or registered. The patch
   `plugins.disable` list is lifted only by an explicit operator runtime
   enable that persists the name as enabled while it is not boot-disabled. A
   transitive dependency that ships a manifest is discovered but never
   auto-executed.
3. **Activation** validates the manifest compatibility, entry, and capabilities,
   orders the allowlisted ids by their `dependsOn` semver graph, resolves and
   imports each entry through the `@decaf-ts/integrations/loader` `ObjectLoader`,
   collects decorator contributions and definitions, and runs each bundle's
   `register(ctx)` with a fresh effect collector. A failure unwinds pending and
   already-applied effects (sync and async disposers, awaited in reverse order)
   and raises `PluginLoadError`. Per-plugin lifecycle operations are serialized.
4. **Disable / enable** unwinds every registered disposer in reverse order;
   `enable` re-activates. Tool, prompt, event, LLM-provider, UI, model, and
   controller effects apply or unwind live: the `PluginHttpRegistry` gateway
   mounts and unmounts plugin controllers, runtime routes, and generated model
   REST routes at any point in the lifecycle (`{ always: true }` keeps a
   settings controller/model reachable while the plugin is disabled).
5. **Self-management** is exposed only through the approval-gated
   `harness_plugins` tool: `install` stages a package, re-validates the
   manifest, and rolls back on failure; `remove` disables before deleting and
   refuses built-ins; `update` reinstalls while preserving the enable state via
   versioned multi-file module snapshots with rollback; `update_config` merges
   schema-validated config and broadcasts it through `onConfigChange`.
   Installation never activates — the allowlist and an explicit `enable` remain
   the only activation paths.

### Loader and contribution collection

`PluginLoaderService` is the `harness-plugins` decaf service. For a v2 entry it
collects three kinds of exports:

- **Decorator contributions** from `@panel`, `@page`, `@flow`, `@theme`, and
  `@locale` (`@decaf-ts/ui-decorators/plugin`) plus `@llmProvider`
  (`@decaf-ts/harness`), via `collectModuleContributions` and
  `collectLlmProviderContributions` in `src/backend/plugins/contributions/context.ts`.
- **Plugin definitions** created with `definePlugin` / `defineBundle`.
- **Bundle objects** exporting `{ name, register }`, as a `bundles` array, a
  default export, or named exports.

Imperative registrations use `BundleContext` (see
[plugin development](./plugin-development.md)). Every registration must push its
disposer through `ctx.effect(...)`; an unpushed registration leaks on disable.

### Contribution registry, catalog, and slots

`ContributionRegistry` (`src/backend/plugins/contributions/ContributionRegistry.ts`) is
the server-plane catalog. It stores panels, pages, flow steps, themes, locale
namespaces, and LLM-provider descriptors, assigns a monotonic
`catalogRevision`, and publishes a delta on the `plugin.catalog` EventBus
channel.

- `GET /plugins/ui-contributions` serves the revision snapshot (with a
  `catalogRevision` short-circuit for clients that are already current).
- `GET /sse/events/stream` (or `/events/stream`) forwards `plugin.catalog`
  frames to the client.
- The client `ContributionCatalog` (`src/frontend/src/app/runtime/contributions/`)
  reconciles by revision and remounts only what changed; the Angular shell also
  keeps the side panel registry (`plugins/side-panel/src/ui/registry.ts`) for
  workspace tabs.

Keys and precedence:

| Plane | Key | Behaviour |
|:--|:--|:--|
| Server catalog | `${pluginId}:${kind}:${id}` | Same-plugin re-registration replaces; different plugins partition and both survive. Sorted by `order`, then `id`. |
| SDK / client | `kind:id` | Same de-duplication rule at the SDK boundary; the client catalog supports priority shadowing/dedupe and nested anchors. |

LLM providers and session event types are globally keyed and **do** replace the
previous value, restoring it on dispose. Duplicate tool, prompt-section, and
skill-provider names throw rather than override.

**Slots are a host vocabulary.** Plugin panels target a host slot through their
`slot: string` field; there is no plugin `@slot` decorator and no
`SlotContribution` type. The host has two slot systems: the plugin v1
vocabulary (`sidebar`, `dock`, `chat-region`, `pages`, `desktop.overlay`;
dotted targets resolve to the root outlet) and the framework-neutral
`SlotRegistry` in `plugins/core/src/ui/slots` (`@decaf-ts/harness-core/ui/slots`, kinds `single`, `keyed`,
`list`, `chain`, `hoc`) whose root shell regions are `shell.top`, `shell.main`,
`shell.bottom`, `shell.footer`, `shell.right` (a `list` slot), and
`shell.absolute`. Page models bind components into those shell regions with
the `@uislot(Component, slot?, props?, options?)` decorator
(`plugins/core/src/ui/slots/layout-model.ts`), rendered through
`DcfHarnessSlotOutletComponent`. The workspace right panel is a separate ordered,
signal-reactive registry (`registerRightPanelEntry`).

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
| Reorder | `order` (server catalog sorts by `order`, then `id`); no imperative reorder API. The pre-merge client `weight` tie-break is not ported. |
| Width | Declared in contribution metadata (`width: "sm" \| "md" \| "lg" \| <CSS width>`); the pre-merge client outlet that mapped presets to CSS is not ported into the merged shell. |
| Weight | Numeric contribution metadata; the pre-merge client outlet's CSS `flex-grow` mapping is not ported (no plugin panel outlet in the merged shell). |
| Layer / stacking | `layer`, `z`, `position`, `pointerEvents` pertained to the pre-merge desktop overlay, which is not ported into the merged shell; no `decaf-slot` outlet or z-index buckets exist in the merged shell. |

### Plugins extending plugins

Composition is explicit, not manifest inheritance. The manifest has no
`extends`/`overrides` field, and `dependsOn` orders activation and gates
readiness rather than merging contributions. The supported mechanisms are:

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

There is no plugin `@slot` decorator (page models use `@uislot`) and no
imperative reorder API for the plugin v1 panel vocabulary, no cross-plugin
panel override, no nested slot/tab model, and no plugin panel outlet in the
merged shell: the pre-merge `decaf-slot`, `decaf-page-outlet`, and
`decaf-desktop-overlay` outlets (including `/plugin-demo`) are not ported.
`movable` is unused and `collapsible` is attribute-only; `weight`, `width`,
`layer`, `z`, `position`, and `pointerEvents` have no client consumer in the
merged shell.
Plugin models and controllers mount live through the `PluginHttpRegistry`
gateway (the built-in `Session`/`SessionEvent`/`Settings`/`SkillRecord` models
must still be attached before the Nest module snapshot). The
`extensions.marketplace` plugin serves a **curated first-party catalog**, not a
public registry browser, and has no REST install route; installs still go
through the approval-gated `harness_plugins` tool or the creator console. The
vm-based dynamic runner remains dropped; plugins run in-process. All of this is
recorded with code references in `PARITY.md` §4.3 and `src/backend/plugins/AGENTS.md`.

### Trust model

`PLUGIN_TRUST_MODEL = "process"`. An enabled plugin runs inside the harness
process with the complete service graph, the process environment (including LLM
credentials), the persistence root, and unrestricted network access. The sandbox
boundary is the OS process, not `BundleContext`; `effect()` disposers provide
containment for reversible registrations, not isolation. `GET /plugins` reports
`trustModel: "process"`, and every activation or state change emits a structured
audit log. Because enable, disable, install, remove, update, and
`update_config` are trust-boundary changes, `harness_plugins` sets
`requiresApproval: true` and `requiresApprovalFor = args?.action !== "list"`,
so every mutating action requires approval while the read-only `list` action is
exempt.

## How plugins rely on decaf

Plugins are ordinary consumers of the decaf-ts framework. They do not get a
parallel runtime.

- **Services and DI.** Core capabilities are decaf `@service("<key>")` classes.
  A plugin service follows the same convention and is resolved with
  `Service.get` or `HarnessRegistry`; dependencies are `@service` properties.
  `BundleContext` exposes the already-constructed capability services.
- **Decorated models and persistence.** Plugin state is a decaf `Model`
  (`@model`, `@pk`, `@prop`, …) persisted through `ModelService`/`Repository`
  over the harness adapter. `ctx.registerModel(Model)` flavours the model and
  the `PluginHttpRegistry` gateway mounts its generated REST routes live
  (`{ always: true }` keeps a settings model reachable while disabled); no
  `@routePrefix` is required.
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
- **HTTP and SSE.** `ctx.registerController(ControllerClass, { always? })`
  mounts a plugin Nest controller live through the `PluginHttpRegistry` gateway
  and shares the `for-nest` request pipeline; `ctx.registerRoute(...)` adds a
  plain route at runtime through the same gateway (pre-router, removable while
  running, `404` while disabled). `/host`, `/sse`, and `/events` are reserved
  and authenticated by the registry middleware. `ctx.enableSse()` mounts the SSE
  bridge for plugins that stream live frames. Not for new code: what arrives by
  itself is a source of `harness-update-sources`.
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
| Boot order, persistence, transport guards | `harness/src/backend/server/bootstrap.ts`, `harness/src/backend/server/AGENTS.md` |
| Core services and invariants | `harness/src/backend/core/AGENTS.md`, `harness/src/backend/core/**` |
| Client app, shell, routes, page slots | `harness/src/frontend/src/app/AppRoutes.ts`, `harness/src/frontend/src/app/slots/**`, `harness/src/frontend/src/app/services/page-slots.service.ts` |
| Shared UI libraries (slots, core common, undrawn components, remaining screens) | `plugins/core/src/ui/slots/README.md`, `plugins/core/src/ui/undrawn/README.md`, `plugins/core/src/ui/styles/README.md`, `plugins/core/src/ui/**`, `harness/src/ui/**` |
| Client contribution plane and side panel registry | `harness/src/frontend/src/app/runtime/contributions/**`, `harness/plugins/side-panel/src/ui/registry.ts` |
| Manifest, loader, lifecycle, trust | `harness/src/backend/plugins/types.ts`, `harness/src/backend/plugins/PluginLoaderService.ts`, `harness/src/backend/plugins/AGENTS.md` |
| Plugin HTTP routes, reserved prefixes, route auth | `harness/src/backend/plugins/PluginHttpRegistry.ts`, `harness/src/backend/server/bootstrap.ts` |
| Catalog, keys, slots, precedence | `harness/src/backend/plugins/contributions/ContributionRegistry.ts`, `harness/PARITY.md` §4.3 |
| Per-plugin detail + settings | `harness/src/backend/server/controllers/plugin-detail.ts`, `harness/src/frontend/src/app/pages/settings/plugin-settings.registry.ts` |
| Developer plugin API | `harness/workdocs/plugin-development.md`, `integrations/src/plugins/sdk/**`, `integrations/src/plugins/cli/**`, `harness/harness-plugin-sdk/src/**` |
