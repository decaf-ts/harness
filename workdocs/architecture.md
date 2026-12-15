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
| Plugins | `src/plugins`, `plugins/*`, `harness-plugin-sdk` | Manifest types, the loader with `source`/`npm`/`auto` resolution, the contribution catalog, built-in profile bundles, the 26 first-party packages under `plugins/*` (see the [plugin catalog](./plugin-catalog.md)), and the harness adapter over `@decaf-ts/integrations/plugins/sdk` (which also owns the canonical `./skills` `BundledSkillProvider`). |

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
4. **Plugins.** The loader discovers packages according to `PLUGINS__MODE`
   (`source` reads built packages in `plugins/*` in place, `npm` reads installed
   module trees, `auto` prefers source when source roots are configured),
   activates only allowlisted ids, and registers each plugin's declarative and
   imperative contributions. See
   [plugin loading modes](./plugin-loading-modes.md).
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
- **Tool filesystem/process confinement follows the session workspace.** Before
  a tool runs, `ToolRegistry` resolves the session's `workspaceId` through
  `WorkspaceRegistry.requireRoot()` (canonical `realpath` plus allowed/forbidden
  root checks) and passes that root to every tool; unscoped sessions use
  `harness.tools.workspaceRoot`. Unknown, deleted, or symlink-swapped workspace
  bindings fail closed before tool execution, and every built-in file/process
  tool (`fs`, `glob`, `grep`, `shell`, `str_replace`, `apply_patch`,
  `bash_persistent`, `pty`, `job_create`) enforces the resolved root.
- **The LLM is a service seam, not an adapter.** `BaseLlmService extends
  ClientBasedService<LlmClient, LlmServiceConfig>`; `DeepSeekLlmService` and
  `MockLlmService` are product providers selected through `LlmSelector`, and
  plugins add providers through the same seam.
- **Errors are decaf `BaseError` subclasses** from `src/core/errors.ts`
  (`HarnessError`, `SessionNotFoundError`, `ToolExecutionError`,
  `LlmServiceError`, `PluginLoadError`); no raw `Error` escapes a service
  boundary and there is no `console.*`.

## LLM credential scoping

An LLM provider key configured as a `${credential:KEY}` reference is resolved per
request through the credential-binding hierarchy. `BaseLlmService.stream` passes
the request's `LlmCredentialScope` to `PerRequestScopedCredentialResolver`
(`src/core/scoping/ScopedCredentialResolver.ts`), which walks project →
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
| Workspace registry | `src/core/workspace/` (`WorkspaceRegistry`, `WorkspaceFiles`, `WorkspaceDirectoryPicker`), `src/server/controllers/workspace*.controller.ts` | Durable host-wide workspaces with canonical `realpath` and allowed/forbidden-root policy (`HARNESS__WORKSPACES__ROOTS`; `403` on protected, outside, or symlink-escaped paths), a bounded picker that defaults to the first allowed root, bounded browse, and a raster-only raw preview endpoint (`415` for SVG/other types) with hardened headers; SVG renders as code/text in the UI |
| Session lifecycle | `src/core/session/` (`SessionQueryService`, `titles.ts`, `projections.ts`, `checkpoints.ts`, `working-directory.ts`, `CompactionService`) | Query/stats, titles, projection cache, semantic checkpoints, durable cwd, and compaction |
| Execution: sandbox, subprocess, jobs | `src/core/tools/SandboxPolicy.ts`, `src/core/tools/SubprocessService.ts`, `src/core/tools/builtin/job.service.ts`, `src/server/controllers/jobs.controller.ts` | Per-call sandbox policy, managed process seam, background-job registry with HTTP observation |
| MCP, LSP, web | `src/core/tools/McpToolBridge.ts`, `src/core/tools/builtin/lsp.tool.ts`, `src/core/tools/builtin/web-*.ts` | MCP tool bridge, LSP navigation, and the unified web tools |
| Subagents and teams | `src/core/subagent/`, `src/core/team/` | Spawn/fork providers with depth caps, and the agent-team task DAG |
| Context loaders, interactions | `src/core/context/`, `src/core/interaction/` | Instructions/file-reference/time/snapshot precedence, ask-user and permission presets |
| ACP and SDK | `src/acp/` (`protocol`/`server`/`client`), `src/sdk/` (`protocol`/`server`/`client`) | Agent-client protocol bridge and the public programmatic SDK |
| CLI and host shell | `src/cli/` + `bin/harness.cjs` + `apps/cli`, `src/server/host/` | `harness serve/web/run/session/model/skills/plugin/config`; host shell, static serving, plugin inventory, open-in-app |
| Plugins | `plugins/*`, `harness-plugin-sdk` | First-party plugins (parity capabilities, extension surfaces, AI-plane Providers/Runners/Usage, Studio agents/workflows, evals, board/integrations, projects, workspaces), the backend-only `office` tools plugin, and the merged `creator` skill plugin |
| Runtime plugin HTTP routes | `src/plugins/PluginHttpRegistry.ts` | Pre-router `registerRoute` mounting, disabled-plugin controller gating, reserved `/host`/`/sse`/`/events` auth |
| Evals and prompt comparison | `src/core/eval/`, `src/server/controllers/evals.controller.ts`, `plugins/evals/` | Suites, frozen datasets, `POST /evals/:id/run` and `/evals/prompt/compare`, per-case graders, run/compare caps (including the combined invocation cap and time budget), ReDoS-safe regex grading (pre-flight unsafe-pattern rejection plus bounded worker-thread execution with a 50 ms per-test timeout), and redacted errors |
| AI budget and caps | `src/server/controllers/budget.controller.ts`, `src/server/services/BudgetService.ts`, `src/server/models/budget.model.ts`, `src/client/app/pages/usage/` | Persisted company/project spend limit, currency, warning/hard-stop thresholds, and per-provider caps via `GET`/`PUT /ai/budget`; `/usage` feeds its budget meter and provider limits from the persisted view and offers an editor whose fallback action opens the `/routing` editor |
| Extension surfaces (marketplace, creator console, inbox, audit) | `plugins/extensions-marketplace`, `plugins/inbox`, `plugins/audit`, `plugins/creator/src/backend/console/`, `src/client/app/pages/plugins/surfaces.page.ts` | Curated catalog with installed fallback, approval-gated creator request → plan → sandbox → diff → approve → apply/rollback pipeline with secret-reference redaction, attention inbox, append-only audit trail, and the deep-link UI routes |
| Board intake and project attribution | `src/core/board/` (`BoardService`, `BoardSourceRegistry`), `plugins/board*` | Project/workspace-scoped Jira and GitHub intake resolves the effective enabled integration, stamps the scope project on imported tasks, and reconciles legacy unscoped rows without overwriting an existing attribution |

## Board intake and project attribution

`BoardService.intake(sourceId, scope)` (`src/core/board/BoardService.ts`) pulls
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
  redacts the description, README, CHANGELOG, and load error, and appends a
  generated `## What this plugin adds` section listing the contributions the
  plugin owns in the live catalog; a `:id/ui/index.js` probe answers an empty ES
  module for plugins that ship no client bundle. The intent-level counterpart
  is the [plugin catalog](./plugin-catalog.md); the authoring rules are in
  [plugin development](./plugin-development.md#plugin-detail-and-the-generated-contribution-catalogue).
- Plugin HTTP routes: `PluginHttpRegistry` (`src/plugins/PluginHttpRegistry.ts`)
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

`src/client` is a standalone Angular application built on `for-angular`.

- `app/app.config.ts` wires Ionic, the rendering engine, HTTP, router, decaf
  i18n, `AGENT_CHAT_TRANSPORT`, and a pinned list of dynamic components.
- `app/shell/` is the app shell (icon rail, topbar, chat-only sessions context
  sidebar, inspector); `app/pages/` holds the first-open provider gate (`/` →
  `FirstProviderPage`), chat, the standalone settings page, plugins, terminal,
  the plugin demo, and the plugin-backed extension surfaces (see below).
- **Shell navigation and gated surfaces.** The topbar carries the breadcrumb,
  the chat-only sessions-sidebar toggle (truthful `aria-expanded`/`aria-controls`),
  live cost, the always-visible EN/PT language toggle, and the command-palette
  trigger. The sessions context sidebar mounts only on `/chat` routes (hidden
  elsewhere), closes via its close button/backdrop/Escape, and acts as a
  default-closed overlay drawer below 768px. The chat inspector defaults to
  **Run** and shows the **Graph** tab plus the toolbar workflow panel/graph link
  only when the session involves workflows or agent teams. Session-specific
  settings render only inside the session panel — the project/workspace/task
  scope plus only allowlisted non-secret scalar `label`, `model`, and `priority`
  entries, never secret-bearing keys or secret-like values — and the panel
  appears only when the session is running or carries state; settings
  (`/settings`) is a standalone
  page whose model selector reads the persisted default provider before falling
  back. The shell renders no global dock: plugin `sidebar` and `dock` slots mount
  only on `/plugin-demo`.
- `app/transport/` implements `AgentChatTransport`; the raw harness SSE frames
  stay internal and are folded into the for-angular chat vocabulary.
- **First-open and workspace context.** The empty route renders
  `FirstProviderPage`, which redirects to `/chat` when the `providers` plugin is
  unavailable or a provider already exists and otherwise drives the prefilled
  `pdm.ai` setup (raw API key accepted once, encrypted server-side; only
  `credentialRef`/`hasCredential` returned) and sets the default provider/model.
  `/chat` reuses an empty draft session for the same project/workspace/provider/
  model, exposes the session context selector backed by
  `POST /sessions/:id/context` (switching or clearing a workspace detaches the
  previous workspace attachment), remembers the workspace explorer open/closed
  preference per workspace in `localStorage`, and previews markdown, code/text,
  and raster images (`GET /workspaces/:workspaceId/files/raw`; SVG is treated as
  code/text and non-raster raw requests return `415`) through a safe markdown
  renderer that rejects unsafe links (including protocol-relative and
  backslash-leading targets) in the workspace explorer and chat sidebar file
  tree. File-tree rows put `role="treeitem"` on the `<li>` (`aria-level`,
  folder `aria-expanded`, `aria-selected`) with roving-tabindex keyboard
  navigation and labelled 24 px action targets, provider fields expose inline
  errors via `aria-invalid`/`role="alert"`, and the first-open/explorer/preview
  surfaces are covered by a baseline-free zero-violation axe-core gate
  (`tests/e2e/saa-4622-first-open-flow.e2e.ts`). Session-scoped `@` references
  (realpath-confined, escape tokens left as prose) and all built-in file/process
  tools resolve and enforce the workspace folder from the session's
  `workspaceId`, failing closed when the workspace binding is unknown, deleted,
  or symlink-swapped.
- `app/plugins/` is the client contribution plane: the revisioned
  `ContributionRegistry`, the dynamic `PluginUiModuleLoader` (`/plugins/:id/ui/index.js`),
  the frozen slot vocabulary, the `decaf-slot` / `decaf-page-outlet` /
  `decaf-desktop-overlay` outlets, `ThemeService`, and `PluginI18nService`.
- **Theming is data + CSS.** A `ThemeContribution` is `{ kind: "theme", id,
  name, stylesheets }`; no theme model class or `ThemeModel`/`createThemeModel`
  wrapper is required. `ThemeService` applies same-origin stylesheets as
  ordered `<link data-plugin data-theme>` elements and re-runs the token check
  on their readable `cssRules` on `load`, detaching the link immediately on a
  violation or unreadable rules (fail-closed). Cross-origin stylesheets (for
  example a static client on a different origin than the API) are never
  attached before validation: the service fetches the CSS once with CORS,
  omitted credentials, `no-store`, and a 10s timeout, validates that exact text
  against the same policy, and only then attaches it as a `<style>` element
  carrying the same identity metadata; a fetch failure, timeout, or violation
  attaches nothing. `ThemeService` activates exactly one theme at a time via
  `html[data-harness-plugin-theme="<themeId>"]`, so only that theme's
  `:root[data-harness-plugin-theme="<id>"]` rules can override host tokens.
  `theme-token-policy.ts` restricts host overrides to the `--dsw-alias-*` /
  `--dsh-*` allowlist, keeps plugin-private `--ds-plugin-<id>-*` tokens under
  `[data-plugin-id="<id>"]`, and `validateThemeCss` rejects unscoped `:root`
  rules. `PluginAssetResolver.resolveStylesheet` further limits a sheet to the
  harness/document origin, a root-relative URL, or an origin listed in
  `HARNESS_PLUGIN_STYLESHEET_ORIGINS`. The active-theme selector, token allowlist,
  and origin allowlist are a security boundary, not just a style convention.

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

### Phase-2 harness-ui destinations

The Phase-2 surfaces are presentational pages in
`@decaf-ts/for-angular/harness-ui`, composed by thin host pages under
`src/client/app/pages/`. Each plugin-contributed route is gated by
`pluginRouteGuard`, so disabling its owning plugin redirects the route to
`/chat` instead of rendering a placeholder. Core `/chat`, `/settings`, and
`/plugins` are never gated.

| Route(s) | harness-ui surface | Backing plugin / gate |
|:--|:--|:--|
| `/workspaces`, `/workspaces/:workspaceId` | `HarnessWorkspacesPage` | `harness-workspaces` |
| `/projects`, `/projects/:projectId` | `HarnessProjectsPage` | `harness-projects` |
| `/board`, `/board/:taskId` | `HarnessBoardPage` | `harness-board` |
| `/graph`, `/graph/:rootTaskId` | `pages/graph/graph.page.ts` → `GraphCanvas` | `harness-board` |
| `/studio`, `/studio/agents`, `/studio/agents/:agentId` | `HarnessAgentLibrary` | `harness-studio-agents` (or `harness-studio-workflows` at `/studio`) |
| `/studio/workflows`, `/studio/workflows/:workflowId` | `HarnessWorkflowCanvas` | `harness-studio-workflows` |
| `/providers` | `HarnessProvidersPage` | `harness-providers` |
| `/runners` | `HarnessRunnersPage` | `harness-runners` |
| `/usage` | `HarnessCostAttributionPage` + `HarnessBudgetEditorComponent` via `UsagePage` | `harness-cost` |
| `/evals`, `/evals/:suiteId`, `/evals/runs/:runId`, `/evals/runs/:runId/results`, `/evals/prompt` | `HarnessEvalsPage`, `HarnessEvalRunPage`, `HarnessEvalResultsPage`, `HarnessPromptEvalPage` | `harness-evals` |
| `/integrations` | `HarnessIntegrationsPage` | `harness-extensions-marketplace` or `harness-board-jira` |
| `/terminal`, `/terminal/:sessionId` | `TerminalPage` (host page) | `harness-terminal` |

The evals host pages drive the real `/evals` API; the user-guide screenshots
use deterministic seeded fixtures so the captures are reproducible without a
live provider run.

The `/usage` host (`src/client/app/pages/usage/usage.page.ts`) loads attribution
rows from `GET /ai/cost` and the effective budget from `GET /ai/budget`, then
feeds the attribution page's budget meter and provider limits from that
persisted view. `HarnessBudgetEditorComponent` edits the spend limit, currency,
warning/hard-stop thresholds, and per-provider caps and persists them through
`PUT /ai/budget`, re-populating both the editor and the meter from the server's
recomputed response. Model fallback is not duplicated on `/usage`: the editor's
fallback action navigates to the UI-119 `/routing` editor. The budget `state`
(`unset` | `ok` | `warning` | `hard-stop`) is derived from persisted spend
against the thresholds and is reported in the UI, not enforced as a model-call
gate on this surface.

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
  built and share the `for-nest` request pipeline; `ctx.registerRoute(...)` adds
  a plain route at runtime through `PluginHttpRegistry` (pre-router, removable
  while running, `404` while disabled). `/host`, `/sse`, and `/events` are
  reserved and authenticated by the registry middleware. `ctx.enableSse()`
  mounts the SSE bridge for plugins that stream live frames.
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
| Plugin HTTP routes, reserved prefixes, route auth | `harness/src/plugins/PluginHttpRegistry.ts`, `harness/src/server/bootstrap.ts` |
| Catalog, keys, slots, precedence | `harness/src/plugins/contributions/ContributionRegistry.ts`, `harness/PARITY.md` §4.3 |
| Extension surfaces + per-plugin detail | `harness/src/client/app/pages/plugins/**`, `harness/src/client/app/app.routes.ts`, `harness/src/server/controllers/plugin-detail.ts` |
| Developer plugin API | `harness/workdocs/plugin-development.md`, `integrations/src/plugins/sdk/**`, `integrations/src/plugins/cli/**`, `harness/harness-plugin-sdk/src/**` |
