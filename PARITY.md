# PARITY.md — upstream→decaf parity / transformation map

`upstream/deepseek` — the vendored DeepSeek harness, pinned at its own git
checkout — is the reference this port was built from; `AGENTS.md` states the
reference-only rule. This document records the exact transformation between the
two so that, when the upstream deepseek version is updated, an LLM can diff the
new upstream against the tables below and identify quickly and cheaply exactly
what/where must change to maintain parity.

**Maintenance rule:** update this document in the same change as any harness
modification — replaced upstream concepts, new/dropped decaf services or files,
changed conventions. Latest state only; overwrite in place, no changelog.

Authoritative context referenced here, not duplicated:

- Binding decisions: parent plan SAA-1744, document `plan`, rev 3, §0 —
  in-repo at `../workdocs/ai/project/plan.md`.
- Target module layout: same plan, §1.
- Per-area decaf detail: `AGENTS.md` (root) plus `src/backend/core/AGENTS.md`,
  `src/backend/server/AGENTS.md`, `src/backend/plugins/AGENTS.md`, and the module READMEs under
  `plugins/core/src/ui/` (`plugins/core/src/ui/slots/README.md`, `plugins/core/src/ui/undrawn/README.md`, `plugins/core/src/ui/styles/README.md`) and what remains under `src/ui/`.
- Upstream side: `upstream/deepseek/AGENTS.md` ("Repository layout"),
  `upstream/deepseek/packages/README.md`, and `upstream/deepseek/docs/`
  (architecture, cordis-primer).

## 1. Architecture-level transformations

The decaf source is split into enforced layers: `src/shared/` holds the pure
contracts (harness errors, session models, event-type registry, projections,
`@llmProvider`) and imports no `node:*`, Nest or Angular; `src/backend/core/` imports
only `src/shared`; `src/backend/plugins/` imports core; `src/backend/server/` imports plugins and
core; `src/backend/sdk/` imports server/plugins/core; `src/backend/acp/` imports only the SDK and
shared; `src/backend/cli/` imports server/sdk/acp/shared; and the Angular application
lives under `src/` in `src/frontend/`, importing only
`@decaf-ts/harness/shared`, plugin `shared`/`ui` entries and
`@decaf-ts/harness-plugin-sdk`. One `no-restricted-imports` block per folder in
`eslint.config.js` enforces this, proven by
`tests/unit/structure/import-boundaries.test.ts`. The package root exports
`./shared` plus the plugin context types; `@decaf-ts/harness/shared` is the
public shared subpath.

The port replaces the upstream's Cordis-based architecture (vendored under
`upstream/deepseek/vendor/`; primer at `upstream/deepseek/docs/cordis-primer.md`)
with decaf-ts services, decorated models, and explicit boot sequencing.

| Cordis/upstream concept | decaf replacement | Notes |
|:--|:--|:--|
| Plugin = `Service` with `inject` + `apply(ctx)` | npm package with `package.json#decaf.plugin` manifest; `HarnessBundle.register(BundleContext)`; loaded by `PluginLoaderService` (plan §0.4) | `src/backend/plugins/types.ts`, `src/backend/plugins/PluginLoaderService.ts` |
| Plugin admission: `dsh.plugin.json` manifest + `cordis.yml`/`cordis.patch.yml` overlay composition | `package.json#decaf.plugin` manifest (v2 `apiVersion`/`id`/`entry`, v1 `bundles`) + `PluginLoaderService` discovery/allowlist + the `harness.patch.json` patch overlay `plugins.enable`/`plugins.disable` | `src/backend/plugins/types.ts`, `src/backend/plugins/PluginLoaderService.ts`, `src/backend/server/patch.ts`; manifest schema below |
| Context = service repository; capability via `ctx.<key>` (`ctx.tools`, `ctx.llm`, …) | `HarnessRegistry` capability locator + core `@service("<key>")` wiring | `src/backend/core/registry/HarnessRegistry.ts`; service keys in `src/backend/core/AGENTS.md` |
| Declarative `inject` dependency resolution | Explicit boot order (adapter init → `Service.boot()` → built-in bundles → plugin bundles → patch overlay → Nest) plus manifest `dependsOn` semver/topological ordering and reactive `inject`/service re-resolution (`PluginLoaderService`, `BundleContext.services`/`inject`) | `src/backend/server/bootstrap.ts`; `src/backend/plugins/PluginLoaderService.ts`; `src/backend/plugins/contributions/context.ts`; WP2 |
| Typed events with five dispatch modes (`emit`/`waterfall`/`parallel`/`serial`/`bail`) | `EventBus` with the same five modes, reversible `register(...)` disposers, `observable(event)` live stream | `src/backend/core/events/EventBus.ts` (plan §3.1); event vocabulary mirrors upstream (`turn/start`, `step/start`, `agent/pre-step`, `agent/request`, `llm/stream`, `tools/*`, `session/event`, …) |
| `ctx.effect()` / `ctx.on()` reversible registrations | `BundleContext.effect(disposer, options?)` with sync/async `EffectDisposer`, optional `{ label, group }` diagnostics, awaited reverse-order unwind, plus reversible `register(...)` on every capability service | `src/backend/plugins/types.ts`; `src/backend/plugins/PluginLoaderService.ts`; each `src/backend/core/**` service |
| Loader `!!js` expressions and overlays | `integrations-loader` `ObjectLoader` + JSON patch overlay `~/.decaf-harness/harness.patch.json` + env profile selection | `src/backend/server/patch.ts`, `src/backend/core/config.ts` |
| Isolated realms / per-plugin contexts (client `script-realm`, `script-realm-iframe`) | **Divergent by decision (D1)** — one shared service graph; logical `ServiceScope` (`extend`/`isolate`) and replaceable allowed core seams only; the OS process remains the trust boundary and OS-level isolation is not provided | plan §0.4; `src/backend/plugins/scope.ts`; `src/backend/core/registry/ReplaceableService.ts`; trust model in `src/backend/server/AGENTS.md` |
| `core/scope` per-agent isolated scopes | **Logical scopes supported** via `PluginServiceScope` (`extend`, `isolate`) per plugin; not per-agent realm isolation | `src/backend/plugins/scope.ts` (WP5) |
The v2 plugin manifest (`apiVersion: 2` plus a stable `id` and an `entry`
module) is the standard; the v1 `bundles` field stays supported as the imperative
escape hatch. Entrypoint resolution, the decorator-contribution scan, and the
bundle export shapes are specified in `workdocs/5-HowToUse.md` §Plugins and the
developer guide in `src/backend/plugins/AGENTS.md`:

| Manifest field | Type | Meaning |
|:--|:--|:--|
| `decaf.plugin.apiVersion` | `number` | `2` — switches the loader to the v2 entry-scan path. |
| `decaf.plugin.id` | `string` | Stable plugin id; the contribution catalog and the bundle-context `pluginId` use it. |
| `decaf.plugin.entry` | `string` | The entry module whose exports are scanned for decorator contributions (`@panel`/`@page`/`@flow`/`@theme`/`@locale`/`@llmProvider`), plugin definitions, and `{ name, register }` bundle exports; defaults to the package `main`/`exports` root when omitted. |
| `decaf.plugin.capabilities` | `string[]` | Declared capability set, validated against `PLUGIN_CAPABILITIES` (singular/shorthand aliases normalize; unknown names are rejected) and recorded on the plugin status. |
| `decaf.plugin.dependsOn` | `Record<string, string>` | Dependency ranges keyed by plugin id. **Enforced**: semver ranges are validated, activation follows deterministic topological order, missing dependencies leave the plugin `pending` (`missingDependencies`), cycles report the cycle path, and service `inject` is reactive (`PluginLoaderService`). |
| `decaf.plugin.compatibility` | `{ harness?: string }` | Optional `decaf.plugin.compatibility.harness` (or `engines.harness`) semver range checked against the running harness version alongside `apiVersion` `1\|2`; failures surface in `PluginStatus.compatibility`/`harnessVersion`. |
| `decaf.plugin.config` | `object` | Optional bounded JSON config schema; values arrive as `ctx.config` and update at runtime through `harness_plugins update_config` or `POST /plugins/:id/config` (`onConfigChange`). |
| `decaf.plugin.bundles` (v1) | `string[]` | Bundle entrypoints (package-relative specifiers or absolute paths), resolved from the plugin directory and imported through `ObjectLoader`; each module exports one or more `{ name, register }` bundles (a `bundles` array, a default export, or named exports). A v2 manifest may omit it and declare only `entry`. A manifest declares capability only — activation is allowlist-only (`plugins.enabled`; `plugins.disabled` wins), via config or the patch overlay. |

The loader v2 scan registers the collected contributions through the server
`ContributionRegistry` and publishes the revisioned client-plane catalog at
`GET /plugins/ui-contributions` and `plugin.catalog` SSE frames on the merged stream; §4.1 records
each ported plugin's decorator contribution.

Cordis runtime lifecycle parity is tracked against the SAA-4800 comparison
matrix (report §3). The rows closed by async effect lifecycle work are:

| # | Behavior | Status | Harness implementation |
|:--|:--|:--|:--|
| 8 | Runtime unload | **Supported** | `disable()` unwinds registered effects in reverse order and awaits each disposer before resolving. Per-plugin lifecycle operations (`activate`/`enable`, `disable`, `setEnabled`, `update`, `remove`, and discovery prune) are serialized; a `disabling` transition makes `isEnabled` — and therefore plugin routes and controllers — non-routable while unwinding. `PluginStatus.effects` reports the active effect tree with redacted, control/ANSI-stripped labels/groups truncated to 128 characters. |
| 9 | Cleanup ordering / partial failure | **Supported** | Effects carry optional `label`/`group` metadata (`EffectRecord`); a throwing, rejecting, or timed-out disposer is logged once with sanitized diagnostics and recorded in `PluginStatus.unwindErrors` while remaining disposers still run. Labels/groups are secret-redacted, control/ANSI-stripped, and capped at 128 characters; unwind messages are sanitized and capped at 500 characters. Activation failure unwinds pending and registered stacks by object identity with no leaked effects. |
| 10 | Async cleanup / awaited disposers | **Supported** | `EffectDisposer = () => void \| Promise<void>`; activation, disable, discovery prune, update, and bootstrap bundle unwinders await reverse-order disposal (sync `() => void` disposers remain assignable). Plugin disposers are bounded by `PluginLoaderConfig.effectDisposeTimeoutMs` (default 30000ms; `0`/`Infinity` waits indefinitely), bootstrap bundle unwinders use a fixed 30000ms bound, and a timeout is recorded as an unwind failure while remaining disposers continue. `server.close()` awaits bounded bundle unwinds and secret-redacts failure details before logging without aborting the remaining unwinds. |

G-16 (no effect labels/tree diagnostics; cleanup errors swallowed after
logging) is addressed with security-remediated diagnostics: sanitized,
redacted, bounded labels/groups appear in `PluginStatus.effects` (and therefore
`harness_inspect`), and sanitized, redacted, bounded unwind failures (including
timeout failures) surface in `PluginStatus.unwindErrors` as well as logs;
diagnostic failures cannot abort the remaining disposers.

Session persistence and the LLM seam are replaced at the same level:

| Upstream | decaf replacement | Notes |
|:--|:--|:--|
| `session/session-persistence-jsonl`, `session-persistence-sqlite`, `session/session-format-*` versioned formats + migrations | decaf `ModelService` over the `SessionEvent` decorated model; fs adapter default, RAM for unit tests, CouchDB switchable (plan §0.3) | Append-only log, ids `${sessionId}:${seq}`; format versioning replaced by decaf adapter storage; the `deriveMessages` projection is reimplemented in `SessionLogService` |
| `util/atomic-write` `withFileLock` + `takeOverExitedLock`, and the kernel leases of `session-persistence-jsonl/src/lease.ts` | `src/backend/core/persistence/persistenceLock.ts` + `lockOwner.ts` (`HarnessPersistenceLock`), installed by `HarnessFilesystemAdapter` in place of the library lock | One lock file per table that carries its owner; a dead owner's lock is taken over under an exclusive claim after a second look, as upstream. Differs: the record adds token, start time, host, boot id, pid namespace and a hash of the machine id, so a reused process id is taken over, a lock from before a reboot is taken over only on the same machine, outside containers and on a local file system (upstream compares the pid alone), and another host or container is waited for instead of being unsupported; a claim left by a dead process is taken over too; release checks the token; the limit is 5 s for one lock file (upstream 2 s) and 60 s behind busy servers; without hard links, or for a delete on a full disk, the lock is written in place. No kernel lock: it needs a native module |
| `llm/llm` provider abstraction, `llm-deepseek`, `deepseek-llm-api-extensions` | `BaseLlmService extends ClientBasedService<LlmClient, LlmServiceConfig>` — decaf `Adapter`s are persistence-only (plan §0.2); `MockLlmService`, `LlmSelector`, and one adapter by protocol, `ChatCompletionsLlmService` (chat-completions wire with `reasoning_content`, prefix completion, logprobs, FIM). The formats `openai-responses`, `anthropic-messages` and `google-generative-ai` are ported over `@ai-sdk/{openai,anthropic,google}` in `plugins/providers/src/backend/llm`, with model listing by format | `src/backend/core/llm/` (seam and selection), `plugins/providers/src/backend/adapters.ts` (adapter, on by default). Upstream has a built-in vendor provider; here nothing is listed until the user registers a provider in Settings or the operator sets `HARNESS__LLM__PROVIDER`, `BASE_URL` and `MODEL`. There is no migration: a user with only a vendor key variable adds the provider in Settings; `llm-retry` and `token-meter` are ported (`LlmRetryPolicy.ts`, `TokenMeterService.ts`), while `llm-pi-ai`, `llm-deepseek-account`, and `llm-deepseek-api-key` remain dropped with the account/identity surface. Multi-provider/model registration is a plugin contribution (`@llmProvider` / `registerLlmProvider`, plan §10.2). A `mock` turn skips the routing chain and streams through mock even when the selector booted another client; `POST /sessions/:id/messages` honours a `provider` pick into or out of mock (picks between real providers: TICKET-20-12-2026-01) |
| `core/agent-loop`, `core/agent` | `AgentLoopService` (`harness-agents`) + `Agent` model class | Same turn/step flow and event ordering (plan §3.7) |
| Settings catalog (`settings/settings`, `docs/config-catalog`) | `Environment.accumulate` nested `__` groups, immutable at runtime (plan §0.6); user-tunable subset as the decorated `Settings` model (`GET/PUT /settings`) | `src/backend/core/config.ts`, `src/backend/server/models/settings.model.ts` |

## 2. Upstream package → decaf mapping

Upstream layout is `packages/<group>/<pkg>` npm workspaces (`@deepseek-ai/dsh-*`)
per `upstream/deepseek/AGENTS.md`. Only ported areas map to decaf code; the rest
is dropped (§3).

| Upstream (group/pkg) | decaf equivalent | What replaced what |
|:--|:--|:--|
| `core/session`, `session/session-log-deepseek` | `src/shared/session/models.ts`, `src/backend/core/session/SessionLogService.ts` (`harness-sessions`) | `Session`/`SessionEvent` decorated models + append-only log (a taken `seq` is skipped, never overwritten, also across processes); `SessionEventTypeRegistry` ≈ upstream `SessionEventMap`; a delegated conversation (subagent, agentic or workflow) created without its own workspace inherits its parent's `workspaceId`, and `AgenticRunService.start` validates a requested workspace through `WorkspaceRegistry.requireRoot` (`404` when unknown) and stores it on the root conversation; delegated origins never appear as side-menu rows |
| `core/agent`, `core/agent-loop` | `src/backend/core/agent/Agent.ts`, `src/backend/core/agent/AgentLoopService.ts` (`harness-agents`) | Turn/step loop, model-selection snapshot, durable-event appends. A stopped message is stored once as `user/message` before the turn leaves, even during prompt preparation or before the turn begins; an aborted stream stores the visible text/reasoning already received as an `assistant/message` with `interrupted: true` (no tool call), its usage counted once, replayed in the next request and shown with its interrupted state after a reload. A turn may name `reserves`: the chain is the primary model then each reserve in order without repeats, each tried on a client of its own (`clientFor`, never `selectProvider`, so other conversations keep their provider); an abort or a `noFallback` error ends the chain at once. `maxTokens` reaches every request of the turn, keeping a smaller limit already on the request; `wrapClient` wraps every client the turn uses |
| `core/agent-default-model` | Model selection snapshot on `Agent` + `LlmSelector` env resolution | `src/backend/core/llm/LlmSelector.ts` |
| `core/agent-tool-presentation` | Tool/reasoning rendering by the agent chat components from the event envelope | `@decaf-ts/harness-chat` (`plugins/chat`) + `src/frontend/src/app/transport/` |
| `core/tools`, `core/tool-executor-native` | `src/backend/core/tools/` — `Tool.ts`, `ToolRegistry.ts` (`harness-tools`), `pipeline.ts` | Guarded pre/post-execute pipeline, batch execution, result identity/timing/persistence; `tool-executor-ptc` dropped |
| `fs/tool-fs`, `fs/fs-local`, `fs/fs-sandbox` | `src/backend/core/tools/builtin/fs.tool.ts` | Workspace-rooted path guard; confinement is process/tool-level, not an fs-sandbox package |
| `shell/*` (local shell providers) | `src/backend/core/tools/builtin/shell.tool.ts` | argv allowlist, no shell expansion, per-session cwd, environment from the one `childEnvironment()` (every server variable except the internal names and the editable command environment filter, default `KEY`, `PASSWORD`, `SECRET`, `TOKEN` and editable in Settings > General; then explicit caller entries); the command runs in its own process group (`detached` on POSIX, `taskkill /T /F` on Windows), and a stop or timeout sends `SIGTERM` to the whole group then `SIGKILL` after the 3 s grace period (`graceMs`), also under the bwrap sandbox runner |
| `shell/tool-bash-persistent` (persistent Bash) | `bash_persistent` tool (`src/backend/core/tools/builtin/bash.tool.ts`, `PersistentBashTool`) over the retained `shell` service state | One confined interactive shell per session; cwd and exported environment persist across calls. A timeout sends `SIGINT` to the whole shell process group, abandons that session, and the next call spawns a fresh shell that restores the retained cwd/exported environment, so a late interrupt cannot land on the next command; a write to a shell that died between the liveness check and the write (for example `EPIPE`) is recovered once by discarding and respawning that session instead of failing the whole call. Diverges deliberately from upstream `tool-bash-persistent` "reset, never repair": decaf restores retained cwd/env rather than resetting to a fresh workspace state. `reset` discards the session explicitly (`bash_persistent reset`). |
| `terminal/*` (persistent PTY capability family), `experimental/tool-terminal` | `pty` tool (`src/backend/core/tools/builtin/pty.tool.ts`, `PtyTool`) + `HarnessPtyService` (`src/backend/core/tools/builtin/pty.service.ts`) | Owner-isolated persistent interactive shell/REPL sessions: `open`/`write`/`read`/`screen`/`signal`/`resize`/`close`/`list`, bounded newest-relative scrollback pages, and signals delivered to the foreground process group. Sessions are in-process only and do not survive a restart. Distinct from the third-party `plugins/terminal` dsh-tui port in §4.1. |
| `todo/tool-todo` | `src/backend/core/tools/builtin/todo.tool.ts` | `todo_write`/`todo_read` built-in tools |
| `experimental/hook-protocol`, `experimental/hooks-claude-code`, `experimental/hooks-codex` | `plugins/hooks` (`@decaf-ts/harness-hooks`) — shared protocol (`src/shared/protocol/*`), `HookBridgeService`, `HookTrustStore`, sandboxed runner | Seven Claude Code events (`SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStart`, `SubagentStop`) and five Codex events, command handlers only with the other handler types skipped, matcher/substitution/merge rules, exit-code and JSON codec, per-workspace sha256 trust and the door 5 environment allowlist; settings section in `plugins/hooks/src/ui` |
| `experimental/webhook`, `experimental/webhook-github` | `plugins/webhook` (`@decaf-ts/harness-webhook`) — `WebhookRuntimeService`, `GithubWebhookController` | Fire-and-forget rule runtime and the signed `POST /webhooks/github/<segment>` ingress: HMAC-SHA256 over the raw body before JSON parse, bounded body, 202 first, `hook/*` trust-bound session creation; settings section in `plugins/webhook/src/ui` |

| `web/tool-web`, `web/web-fetch-http` | `src/backend/core/tools/builtin/web-fetch.tool.ts` | Host allowlist; `web-search-deepseek` dropped |
| `skill/tool-skill`, skill loading | `src/backend/core/skills/` — `SkillRegistryService.ts` (`harness-skills`), `SkillFsProvider.ts`, `SkillCatalogPublisher.ts` (`harness-skill-catalog`), `SkillInvocationService.ts` (`harness-skill-invocation`), `BundledSkillProvider.ts`, `tools/builtin/skill.tool.ts` | Five ranked filesystem roots (`project` 100 `<workspace>/.harness/skills` and `<projectRoot>/.harness/skills`, `project-agents` 200 `.agents/skills`, `custom` 300 `skills.customRoots`, `user` 400 `~/.decaf-harness/skills`, `user-agents` 500 `~/.agents/skills`; bundled providers keep their own rank), `SKILL.md` frontmatter with invocation keys `disable-model-invocation` and `user-invocable` (omitted = invocable), skip of files over 256 KiB, escaping symlinks and non-kebab names with one warning, `complete` discovery snapshot and incomplete-discovery warning, live `values.skills` preferences (`catalogDescriptionMaxLength`, `excludedSkills`, `customRoots`, `watch`), self-update `save()`. Catalog invalidation is mutation-triggered: `SkillFsProvider` watches each root, covering a not-yet-existing root with a watcher on its nearest existing ancestor that is promoted once the root appears, and the base bundle observes `tools/post-execute` for `fs_write`/`fs_edit` inside skill roots (`observeMutation`), so a first-time `SKILL.md` written by a tool refreshes the catalog without a restart. `SkillCatalogPublisher` mirrors the upstream available-skills replacement in-session: it appends one initial `skills/catalog-update` (user-role message carrying the model-invocable catalog, capped descriptions, completeness) before the first request of each agent session, then durable replacement catalogs whenever the digest changes. `SkillInvocationService` resolves a leading `/name` naming a user-invocable, non-excluded skill (and no host command) by appending a durable `developer/message` with the rendered `<skill_content>` block |
| Settings > Skills (installed-skill library and import) | `src/backend/core/skills/SkillLibrary.ts`, `GET/POST/DELETE /skills/library*` (`skills.controller.ts`), `plugins/skills/src/ui` | List of the global folder (`~/.decaf-harness/skills`), search, switch, preview, import from Claude Code, Codex CLI and OpenCode (copy or link), rescan and broken-link repair. Differences: a switch writes `excludedSkills` and never deletes the folder; a delete button removes one entry of that folder, never a link that leaves it; copy sources are `SkillImport` rows (decaf persistence) instead of a cached catalog; importing again switches a skill on; a rescan writes only over folders an import created; a linked user skill is never saved through; a link in a user root may point into the three import folders The skills preferences are one `SkillSettings` row (`harness_skill_settings`, no generated route), still served as the `skills` group of `/settings`; a group an earlier version left in the general row is moved there once. |
| `core/system-prompt` | `src/backend/core/prompt/SystemPromptService.ts` (`harness-prompts`) | Ordered sections (a section provider may be asynchronous and is awaited), dynamic contexts, tool-schema admission/ordering, waterfall assemble |
| `guard/timeout-policy`, `guard/repeat-tool-reminder` | Guard contract in `src/backend/core/tools/pipeline.ts` (`auto`/`ask`/`never`) | Approval/guard modes only; timeout policy and repeat reminders dropped in phase 1 |
| `settings/settings` | `src/backend/server/models/settings.model.ts`, `src/backend/server/services/SettingsService.ts` (`harness-settings`) | Decorated model + REST merge instead of settings catalog services |
| `bundle/sdk-minimal`, profile bundles | `src/backend/plugins/builtin/` — `base.bundle.ts`, `web-app.bundle.ts`, `profiles.ts` | Profiles `base` and `web`; bundles register tools/skills/prompt sections/SSE |
| `boot/plugin-manager` | `src/backend/plugins/PluginLoaderService.ts` + `harness_plugins` tool (`src/backend/plugins/tools/harness-plugins.tool.ts`) | Root discovery, manifest validation, allowlist-gated activation, reverse unwind on disable, plus model-facing self-management: `install` (npm spec or local directory, staged placement, manifest re-validation, rollback), `remove` (disable-then-remove, built-ins refused), and `update` (reinstall preserving the enable state) — installation never activates; activation stays allowlist-gated |
| `extensions/tool-cordis` (`cordis_inspect`) | `harness_inspect` tool (`src/backend/plugins/tools/harness-inspect.tool.ts`) | Read-only runtime snapshot: registered capabilities/services, event channels, session event types, tools, skills, prompt sections, plugin status, and effective configuration with secret-shaped keys redacted. Upstream serves a generated cordis API catalog; decaf reads the live registries instead |
| `api/gateway`, `api/session-controller`, `api/settings-controller` (remote BFF) | `src/backend/server/` — `module.ts`, `controllers/*`, `services/*` | for-nest `FromModelController` routes generated from decorated models replace hand-written controllers (plan §4); jobs and workspace surfaces are provided by `jobs.controller.ts` / `workspace*.controller.ts`, while `api/remote-access`, `api/remotes`, and `api/terminal-controller` remain dropped |
| `client/web` shell + `apps/web` (`dsh web`) | `src/frontend/` (Angular CLI app) + `plugins/*/src/ui` shared libraries | Merged shell routes `/login`, `/home`, `/workspace` (topbar, sidebar, chat/composer, tabbed right panel), `/settings`, `/settings/:plugin`; workspace chat renders tool/reasoning content through `@decaf-ts/harness-chat/ui` (`plugins/chat/src/ui`) |
| `client/ui-chat`, `ui-conversation`, `ui-sidebar`, `ui-settings`, `ui-session-panel`, `ui-plugin-manager`, … | `plugins/chat` (`@decaf-ts/harness-chat`), `plugins/core/src/ui` (`@decaf-ts/harness-core/ui/common` and `@decaf-ts/harness-core/ui`), `plugins/core/src/ui/slots` (`@decaf-ts/harness-core/ui/slots`), `plugins/gen-ui/src/ui` (`@decaf-ts/harness-genui/ui`) | Shared UI sources live in this repo under `plugins/*/src/ui` (what every plugin takes in `plugins/core/src/ui/common.ts`, `@decaf-ts/harness-core/ui/common`) and what remains under `src/ui` (imported via the `@harness/*` aliases), never from stale `for-angular/harness-ui` entries; settings renders decorated models through the decaf renderer. Non-human `user/message` sources (`goal`, `schedule`) render as collapsible turn-trigger notices (source title, clock, explanation and model content on expand) instead of user bubbles; the durable message, model transcript, export, fork and rewind stay unchanged |
| `client/connection`, `client/store` | `src/frontend/src/app/transport/HarnessAgentChatTransport.ts` + SSE bridge (`src/backend/server/events/sse.ts`) | `AgentChatTransport` implementation; SSE frames stay harness-internal (plan §0.12). Opening a session loads the transcript from the durable log (`harness-session-transcript.ts`). `GET /sessions/:id` tells `running` (`TurnTrackingService`, attached by the base bundle) and `pendingMessages`: a turn that the log leaves open and does not run is shown as interrupted, and one that runs, or an accepted message that waits for its turn, is followed by the chat as one it sent: `replay` of the transport folds the turn from its `turn/start` and goes on through the `Session` item of the updates entry (`HarnessSessionFollower`: reads `GET /sessions/:id/history?after=<last seq>` on each change, hands each durable event once and each text piece once, the text found in `partial` included) until `turn/end`; `send` posts the message at once and folds the turn whose durable `turn/start` carries its message id, and a cut is repaired by the next read. Leaving the session closes the follower and cancels nothing. A finished session with no message waiting is not followed. `workspace-conversation-state.ts` describes the states of the open conversation (loading, idle, answering, following): as in the reference, a read belongs to the opening that asked for it, a late log is joined by sequence with what is known, and what happens during a read is looked up after it; two turns that overlap are told apart by their id (`eventTurnId`), and one drawn as interrupted that ends later is loaded again |
| `ui-theme` dsw design system | `src/frontend/src/app/app.theme.ts` + per-component `theme.ts` class maps over Tailwind 4 tokens (dark mode via the `.dcf-palette-dark` class) | App theme and component class maps use Tailwind utility tokens instead of copied `--dsw-*` SCSS; there is no client `ThemeService` in the merged shell — plugin `@theme` stylesheets are published in the server catalog and served from `/plugins/:id/theme/:file`, with client-side theme loading not yet ported |
| `context/*` request contexts (agent-instructions, file-reference, time-context, …) | `src/backend/core/context/` — `instructions.ts`, `file-references.ts`, `time-context.ts`, `prompt-snapshot.ts`, `precedence.ts`, `wiring.ts` | Context loaders feed `SystemPromptService` sections with a fixed precedence; instruction files are loaded per conversation folder on each assembly and the same loader answers the session info box; `telemetry`-only contexts remain dropped; the instruction prompt and `Workspace root:` use the same conversation folder and only `SessionNotFoundError` falls back; files, terminal and hooks only fall back on a missing session; delegated session birth and agentic project lookup propagate non-not-found reads |
| `context/latest-reminder` (`@deepseek-ai/dsh-latest-reminder`) | `src/backend/core/context/latest-reminder.ts` — `LatestReminderService`, `registerLatestReminderEventType`; wired by `registerContextLoaders` (`wiring.ts`) on the dedicated `agent/request-context` channel (dispatched after `agent/request`, so a `waterfall` `agent/request` handler coexists) | Opt-in durable reminder line for the newest user message: date, weekday, platform and language, appended once per `(session, message)` as a `context/latest-reminder` system-role event and re-projected into the request as a `system`-role message. Language from `HARNESS__LATEST_REMINDER__LANGUAGE` or the `latestReminder` wiring options; zone/platform overridable; idempotent across restarts by hydrating recorded ids from history |
| Workspace chat composer contract (`plugins/chat/src/ui`: theme-input contract + `mergeTheme` on composer, preview, input and selector; `[chatComposerTop]` card slot; `background`/`placeholder` inputs; single-panel model selector with provider marks, favourites, Fast mode and Auto-compact; context meter ring; mic button; four-mode approval selector) | Upstream's composer is a single monolith; the port splits the shared pieces (now in `plugins/chat/src/ui`), lets callers restyle through `theme` inputs merged by `mergeTheme`, and gives the harness workspace its own override in `harness-workspace-chat/theme.ts`. Provider marks and UI glyphs are copied into `src/frontend/src/assets/harness/icons/` (served at `assets/harness/icons/`) and rendered as images or CSS masks; tokens live in `plugins/core/src/ui/styles/tokens.css` (`--dcf-harness-*`) with rows in `DESIGN.md` (spec `harness-chat-pixel-parity`, AD-003/AD-006) |
| Workspace side menu (`plugins/workspaces/src/ui/components`: `actions`, `sidebar`, `folder`, `filter`, `pinned`, `conversations`, `row`, `archive-dialog`, `list`; `services/session-list.store.ts`), workspaces card, top bar and its host, bottom part, new-workspace dialog, approval selector, `WorkspaceService`, the page state helpers and `undrawn/` (`plugins/workspaces/src/ui`; the plugins drawn in the page ask it by `HARNESS_WORKSPACE_PAGE` of `plugins/core/src/ui/workspace/workspace-page.ts`, bound to the service in `app.config.ts`) | The workspace route mounts `DcfHarnessWorkspacesSidebarComponent` (`ngx-decaf-harness-workspaces-sidebar`) in the middle of the menu of the library shell (`menuMain` of `ngx-decaf-shell`); it registers search, refresh and new session through `registerMenuAction` (inline limit 4) and disposes them on destroy, and draws `DcfHarnessWorkspacesListComponent` (`ngx-decaf-harness-workspaces-list`) with `headerActions` off so the folder selector takes the full row, a full-name `title` and a dropdown as wide as the selector row. The list's state lives in `DcfHarnessWorkspacesListStore` (one for each list), the sections and rows are their own components, the actions entry `@decaf-ts/harness-workspaces/ui/menu` is light for the first load, and the rows of the conversation menu come from `helpers/conversation-menu.ts`. The list reads `GET /sessions/page`: the 10 most recent of the workspace, Show more and then the scroll by pages of 60 (`services/session-pages.ts`, shared with Archived), pinned apart, never an archived one, with the search in the server. The top of the menu (logo row, collapse button) is the library's on every page; the middle holds the actions row (icons or list mode) and then the workspace selector and the list, and the collapsed rail keeps Home only; the library handlers are no longer neutralised, and how the menu opens is `GeneralSettings.sideMenu`; the workspaces card "Start Session" uses the harness primary token pair (spec `workspace-sidebar-fixes`) The side menu's separator group titles (`separatorHeading` and `separatorButton`) are the library's (`@decaf-ts/for-angular` 1.7.2 at `dade7939`): one type step down (`text-xs`) and `mt-3` above every group except the first entry of its list; the harness carries no correction of its own (`rootShellTheme.settingsMenuTitles` and `RootShellComponent.menuTitlesClass` removed). |
| Workspace conversation body parity (`plugins/chat/src/ui`: `theme` inputs on message/conversation/actions/code block/tool/thinking/greeting, `ngx-decaf-harness-markdown` of `plugins/core`, tool-row `variant` with folded groups and expanded bodies, inline thinking row, greeting and jump-to-latest) | `ConversationWidthControls` (two drag handles, remembered width) is ported as the shell resize handle on both sides of the workspace chat column (default stays 768 px, range 640 px to region minus 96 px and never under 768 px, handles from a 832 px region, keyboard operable). Upstream timeline items render bubbles, avatars, raw timestamps and tool JSON cards; the port restyles the shared chat components through AD-003 theme overrides and opt-in inputs whose defaults keep the original DOM, renders assistant markdown through the one reader of the harness (§ Markdown reader), with Angular templates and no HTML injection, folds consecutive tool calls into "Ran N tool calls", hides inline reasoning, and keeps hover/focus action rows, copy controls and timestamps in the workspace chat theme, sizes short user bubbles to their text, renders the streaming caret inline and clears it on stop, fades in only the text added while streaming and draws inline syntax still open at its end as closed (`completeMarkdown`), keeps markdown paragraphs free of template whitespace, parses JSON-string tool arguments with visible targets and failed-state labels, stacks the jump-to-latest button in its own seat below the transcript so it never overlaps text, aligns the `ion-menu` box with the 240/48 sidebar tokens and widens the sessions rows, caps and scrolls the top tab strip, tracks per-step reasoning/text parts and live tool statuses, renders failed/interrupted turns with an in-turn Retry block, queues composer messages while a turn runs (Stop always cancels), keeps assistant action buttons visible at rest on every completed turn with configurable `timestampMode`/`actionsMode` visibility inputs (`always`/`hover`/`never`), and mono code-block headers/diff counts. Tokens stay `--dcf-harness-*` (light and dark) (spec `conversation-body-parity`; the per-turn timer, failed-turn durability, injected-context panel and navigation rail are delivered by `chat-screen-adjustments`; the approval dock is delivered by `group-3-workspace-chat-session-and-actions`; the workspace file preview `ngx-decaf-harness-file-preview` draws with the same reader and safe-link policy and the moved at-file components import the chat plugin entry instead of the library agent entry, delivered by `group-5-file-components-and-test-setup`) |
| Workspace chat screen adjustments (`src/frontend/src/global.scss`, `harness-workspace-chat`, `chat-telemetry` turn variant, `chat-navigation`, `WorkspaceService`, `workspace.controller.ts`, `WorkspaceRegistry`, `AgentLoopService`, `src/shared/session/projections.ts`) | Upstream has fixed chat layout, a masked attach glyph, no workspace footer, no turn timer/injected-context panel and no navigation rail; the port makes the workspace route fill the shell main region (transcript the only scroller, composer/footer fixed), renders the Tabler plus attach icon, adds the composer footer (folder and git branch from `GET /workspaces/:workspaceId/branch` via `WorkspaceRegistry` + lazy `GitService`), records additive `system/message.sections` and a durable failed `turn/end` with live frame `ts`, folds `projectSessionTurns` in shared projections for live and reopened turns, adds the `turn` variant to `ngx-decaf-chat-telemetry` (timer header, injected-context group, expandable producer bodies; the chat draws the one failure row of a failed turn, with Retry) and adds the reusable `ngx-decaf-chat-navigation` rail with preview cards and top-area active tracking (spec `chat-screen-adjustments`) |
| New conversation screen (`plugins/chat`, `plugins/workspaces`, `plugins/git`, `plugins/core/src/ui/workspace` (`workspace-new-session.registry.ts`), `plugins/workspaces/src/ui/services` (`workspace-worktree.registry.ts`, `WorkspaceService`), `DcfHarnessGitWorktreeToggleComponent`, greeting) | Upstream has no separate empty-conversation layout nor a worktree choice before the first send: the port centres greeting and composer stack on an empty conversation, hides the footer, and puts workspace, branch and worktree controls in a strip behind the composer card (existing tokens through `color-mix`, card overlaps by the composer radius, focus border only on the card). The worktree checkbox follows `autoIsolate` per conversation; the first message creates the managed worktree through the registered `NewSessionIsolationProvider` before the session (draft, attachments, model, mode and queue kept), and a failure keeps the draft and shows the reason with no send. The busy state belongs to one conversation and ends when it is left; choosing another workspace in the strip moves text, attachments and chips to its new conversation, as upstream does. Unsent text stays with its conversation and survives a reload (see the next row), and each unsent conversation keeps its own workspace. `heroHeadline`/`heroBadge` drive the greeting; empty falls back to `harness.workspace.greeting.title` and the setting placeholder uses that default without persisting it. | Every new-session entry (`+`, workspace Start Session, home) shares the first-message decision; git off hides the branch and worktree seats and leaves the workspace selector (closes BUG-23-12-2026-05) |
| Workspace chat session scope and actions (`LlmSelector`, `src/shared/llm`, `HarnessAgentChatTransport`, `HarnessApiClient`, `WorkspaceService`, sidebar/chat components, `GenuiActionEvents`, `chat-approval`, `chat-message-actions`, `chat-icon`, `POST /sessions/:id/fork`, `workspace-queue-state.ts`) | New workspace chat sessions carry the active `workspaceId`, the sidebar reads its page again when the open conversations were read (`page.sessionsRead()`), `newSession`/first send mirror `?sessionId=` and reload reopens, `custom` lists only its configured/overridden/default-selected model with an `active: true` descriptor marker, accepted GenUI actions stream their `[genui-action]` turn live, pending approvals answer from a dock above the composer with `DcfChatApprovalComponent`, assistant rows offer Roll back to here (`/sessions/:id/rewind`) and Fork (new unarchived `POST /sessions/:id/fork`, `origin: "fork"`), and queued messages persist per session in `localStorage` `dcf-harness-workspace-queue:<sessionId>`. The sidebar nests a fork below its source with a fork icon and opening it adds a tab; a rewind child takes the row and the tab of its archived source; both actions name a live message by the durable id read from its `session/event` frame, and a roll back retracts the first user message stored after it in the session log (spec `group-3-workspace-chat-session-and-actions`, AD-015/AD-016/AD-017) |
| Unsent drafts after a reload (`workspace-draft-state.ts`, `WorkspaceService.noteComposerDraft`/`takeComposerDraft`/`keepDraft`/`forgetWorkspaceDrafts`, `HarnessChatHost.draftChanged`, `slash.controller.ts` claim restore, `workspace-removed` notice, i18n `harness.workspace.composer.attachmentsUnavailable`) | Upstream persists each Session's draft in `localStorage` (`dsh.conversation.<sessionId>`, `ui-conversation/stores.ts` and the `draft.ts` snapshot with its `command.token`) and marks lost attachments at `pagehide` (`input/hub.ts`). The port stores one draft per conversation under `dcf-harness-workspace-draft:<workspaceId>:<conversationId>` (workspace included, so the unstarted workspace draft and `+` tabs never collide), debounced 300 ms and flushed on hide, with a `WORKSPACE_DRAFT_LIMIT` of 100 texts; newer `updatedAt` wins across tabs, an untouched tab writes nothing and a malformed value is overwritten by the next save. The record keeps an optional `command` claim token; a stored command restores as a chip with its arguments once the catalogue resolves, removing the chip stores the arguments as plain text (a bare chip stores nothing), and a legacy line opening with a leading-input `/command` is re-claimed. Cleared on send, empty, delete/archive, and workspace deletion clears every draft and attachment mark of that workspace from the list's delete success and the `workspace-removed` notice; a `workspace-removed` notice naming the open workspace also leaves the page at once for `/home` with a removed notice, through the same conversation cleanup as an archived open conversation on another tab (`session-removed`). A workspace list that is loading, failed or empty for a moment never drops a draft, never stops a new one from being saved and never leaves the page; only an explicit removal (the removal notice, or this tab's own delete) erases a draft and leaves the page at once. A workspace merely missing from a list never erases a draft nor leaves the page, list answers older than the latest applied one are ignored, and an address of a workspace truly gone while the tab was closed leads to `/home` as at `609071c3` with its draft kept; old drafts are cleaned only by explicit removal. The composer scope falls back to the route workspace while the list is still pending. `noteComposerDraft` ignores a removed workspace so no key comes back, until the workspace reappears in a later successful list. Secret question/approval inputs are never stored; lost attachments show the kit error toast. Restored `@path` mentions colour once the index loads. A sent message marks its stored draft `pending` until the server stores it (`onUserMessageStored`) or refuses it: acceptance clears the draft only when it still holds the sent text (newer text stays), refusal clears the marker and keeps the text for the next reload, and a reload compares the marker with the conversation log and drops the draft only when the server already stored that message, keeping it otherwise (BUG-27-12-2026-02). |
| Send target and refused messages (`AgentChatService.send`/`forgetSession`/`AgentChatConversationGoneError`/`AgentChatSendOutcome`, Workspace conversation send and delete, `chat.component.ts` `sendChatMessage`/`mergeIntoComposer`, `slash.controller.ts` gone restore, `workspace-draft-state.ts` pending-send helpers) | Upstream reads the conversation after the upload and loses a refused text after a reload. The port reads the conversation id, chat, model choice, knowledge ids and attachments once at send time in `AgentChatService.send` (and the choice, attachments and target in the Workspace send), so a file still uploading reaches the conversation it was written in, with the model and attachments chosen then, and a custom command, model choice or attachment follows the same snapshot. A conversation deleted while the upload is on its way marks itself gone (`forgetDeletedSession` calls `forgetSession`): nothing is sent and `AgentChatConversationGoneError` gives the text back to the composer, merged after what was typed later, never over it; the chat clears the composer only when it still holds what was sent. A refused or never-stored message keeps its stored draft until the server answers. |
| Session archive and job, schedule and subagent stop on archive (`WorkspaceRegistry.archiveSession`; `WorkspaceError.activity`; `registerJobArchiveAdmission`; `registerScheduleArchiveAdmission`; `registerSubagentArchiveAdmission`; `registerSessionArchiveAdmission`; `server/exception-filter.ts`; `HarnessWorkspaceSessionsList`/`HarnessWorkspaceSidebar`; `WorkspaceService.forgetArchivedSession`) | Upstream keeps the session row local `...` menu (`ui-workspace/session-actions`), hides archived rows by default, offers a view filter, asks before archiving running work and stops jobs, schedules and running sub-agents; the port adds `workspace/session-activity` providers for owned running/stopping jobs (`jobArchive.ts`, labels and job item lines; a failing kill logs), active schedules targeting the session (`schedule/archiveAdmission.ts`, labels as scheduled reminders, deleted on stop) and running subagent descendants from the running turns and their session-header ancestry (`session/archiveAdmission.ts`, any producer at every depth including workflow/pstack children and grandchildren, named from the header title and stopped through their turn controllers, one shared descendant/schedule/subagent index per workspace activity scope (`WorkspaceActivityScope` in `workspace/types.ts`) with liveness rechecked after header reads and waits and `isActive` filtering the cached subagent entries on lookup, stop repeated in bounded passes until nothing is left, and `agent/pre-step` refusing a step below an archived ancestor without touching forks or normal conversations, with `subagent/archiveAdmission.ts` as the fallback seam for a producer a header cannot show), beside turns/other, returns `409` with `reason` and `activity`, shows the row menu Archive/Unarchive action (the three-dot button hidden until hover/focus/open menu/coarse pointer, takes its own flow space while visible so the title truncates before it, and the row keeps its `609071c3` rest geometry), the view options filter (Hide archived, All conversations (show archived), Archived only), unreachable archived rows and the stop-and-archive confirmation modal, calls `forgetArchivedSession` on success and on another tab's `session-removed` notice (right panel tab, draft, queue, topbar tab, new conversation); unarchive is offered from the archived row |
| Conversation menu acts and permanent delete (`SessionDeletionService`, `SessionLogService.deleteSession`, `SessionsApiService.rename`/`deleteSession`/`forkSession`, `WorkspaceRegistry.markUnread`/`markRead`/`forgetSession`, `WorkspaceSettings.deleteConversations`, `workspace/session-deleted`, `session-deleted`; screen: `plugins/workspaces/src/ui/helpers/conversation-menu.ts`, `services/session-list.store.ts`, `components/rename-dialog`, `components/delete-dialog`, `HarnessUiApi.workspaceBaseline`/`pinSession`/`unpinSession`/`markSessionUnread`/`markSessionRead`/`renameSession`/`forkSession`/`deleteSession`, `HarnessWorkspaceApi.exportSession`/`markSessionRead`, `IHarnessMenuItem.key`) | Upstream has only Archive in the conversation row menu and no permanent delete; the port adds pin/unread/rename/fork-at-end/export and, behind the off-by-default workspace setting, delete for good: the archived conversations are read by page through `GET /sessions/archived` (rows, total and workspaces of the filter) and their ids through `GET /sessions/archived/ids` and their totals by workspace through `GET /sessions/archived/groups`, and `DELETE /sessions/:id?archivedOnly=true` refuses `409` a conversation no longer archived; `DELETE /sessions/:id?stopActivity=true` is computer only, establishes the conversation and its delegated descendants, archives and stops each one, waits up to 10 s, records exactly these ids in `WorkspaceRegistryState.deletingSessions` and closes them (`DeletedSession`, a one-way hash, so a late write is `404` after a restart too), then removes them leaves-first: calls the core and plugin owners (attachments bytes before records, the spill folder, interaction rows, deliverables, schedules, caches, and plugin rows), removes the safe session folder, removes events in bounded groups and the row (the one exception to the append-only log), forgets the registry marks and the record last, in one write, and announces `session-deleted` (a retry goes on from the record, and the next start drops the marks of a recorded conversation whose row is confirmed gone; a conversation the delete does not name is never touched); an append never opens a missing conversation; during a delete a new fork, a new child and an id with the same folder name are refused `409`, and a fork that already runs is waited for; `PATCH /sessions/:id` pins a user title; `POST /sessions/:id/fork` without `messageId` forks after the last finished turn (`409` with none); unread marks live in `WorkspaceRegistryState.unreadSessionIds`; pins and unread tell pages through `session-marks`; forks, rewinds, user files, cost and audit stay. Screen rows: Open in (New window and the installed applications from the open-in-app plugin, only while it is active; the applications are asked again after a failed call and a conversation of no workspace says why), Pin/Unpin, Mark as unread/read (a refused mark undoes only its own conversation), Rename (dialog, 120-byte server cut; the `session-title` notice updates the list and the open tab at once), Fork (opens the child through the page, one in flight and a late answer dropped after the person moved on), Export (the one `exportSession` function of `HARNESS_WORKSPACE_API` shared with `/export`), Archive and Delete after a separator while `HarnessPreferencesService.workspace().deleteConversations` is on (question names the conversation, says that in the open conversation the typed and unsent text moves to a new one, starts on Cancel, first press without `stopActivity`, `409` shows the activity, moves the focus to Cancel, changes the label and makes the next press a new act — the second click of a double click never counts; a `404` takes the row away; one list focus helper gives the focus after a row moves or leaves). Every row carries a `key` (O, N, P, U, R, F, E, A, D) drawn at the end of the row with `aria-keyshortcuts` and run by the shared menu at the level of the focus. The list loads `GET /workspaces/baseline` (workspaces, pins, unread) and `GET /sessions/page`, fills Pinned, draws the unread dot in place of the state and the title in semibold, tells the host of a deleted conversation (`sessionDeleted`) and `WorkspaceService` has one way for a conversation that is gone (`forgetDeletedSession`), used by the notice, by the delete answer and by a `404` of the open conversation when the connection comes back, only when the server has shown that id to this page (any other conversation keeps its draft, queue, tab and attachments); what was typed, queued and attached in the open conversation goes to the new one that takes its place; the list's focus helper gives the focus only when it was lost (`body` or a removed element), never out of an open window or a field; a `session-title` notice keeps the same `sessions` and `openTabs` arrays when the title did not change; an opened conversation is marked as read (refusal silent) (spec `conversation-menu` doors 1 to 6) |
| Workspace settings and branding (`WorkspaceSettings` of `plugins/workspaces`; the asset versions of `settings.branding` in the `global` settings row; branding texts in `GeneralSettings` of `plugins/core`; `src/shared/settings/*`; `SettingsService` validation + `updateBrandingAssetVersion`; `BrandingAsset` (`harness_branding_assets`) + `BrandingService` + `/branding/:target`; `HarnessPreferencesService` + `plugin-settings.registry.ts` entries; shell hidden/list modes and logo/title/favicon readers; `chat-greeting` badge) | Upstream stores workspace/branding preferences in its settings code with raw uploads; the port stores the workspace settings in the row of the workspaces plugin and the branding texts in the row of the core plugin, each validated by its plugin, exposes JSON-base64 `GET`/`PUT`/`DELETE /branding/:target` behind the host guard, persists one `BrandingAsset` row per target through `ModelService`, and drives every reader from one root service signal store | `harness_workspace_settings`; `harness_general_settings`; caps 512 KB logo / 256 KB favicon; allowed media types PNG/SVG/WebP (+ ICO for favicon); work folder relative-path rule default `workdocs/ai`; server-owned asset versions; favicon link and document title effects; no reference application name/path is recorded |
| Settings pages and visual polish (`plugin-settings.registry.ts`, `settings-menu.component.ts`, `main.component.*`, `PageService`, `WorkflowPlugin`, `global.scss`) | Upstream's settings shell showed raw workflow preference keys, hung on loading for unknown sections/providers, and relied on library primary/switch styles that lost contrast in dark; the port translates the four workflow fields, loads/saves `restrictSubagentModels` and nested `checkpoint` through `GET`/`PUT /workflow/settings`, mounts the Providers section (`ProvidersLayoutModel` of `@decaf-ts/harness-providers/ui`: the `CustomProvider` form and the list), publishes loading/not-found/error states with Retry through `PageService`, keeps the form mounted after a save and refreshes only its values, tokenizes library primary solid buttons in `global.scss` (switches and settings labels keep the library theme), gives every settings section edge-to-edge rows in the one `MainComponent` card, and leaves the header and its menu toggle to the library shell (`ShellHeaderComponent` no longer exists). The model providers section draws its own title and card (`static ownCard` on its layout model): tabs per provider in two layout positions, the forms drawn from `CustomProvider` and `CustomProviderModel`, no save button. A provider may have no model; it is offered only with an enabled one. The autosave of the settings and of this section is one queue, `DcfHarnessSettingsSaveQueueService` of the core plugin. | `settings.menu.providers` and the four `harness.workflow.preferences.*` keys in both locales; `settings.notFound`/`notFoundHint`/`loadError`/`retry` reused; no API, schema or token value change; library untouched |
| Per-session auto-compact and fast-tier catalogue and Fast mode | `settings.autoCompact` (`auto`/`200k`/`1m`) validated by `SessionsApiService.setSettings` and honoured by `CompactionService.decisionFor` (`min(200000\|1000000, contextWindow)`); `LlmProviderDescriptor.fastModels` declared by `@llmProvider` or detected from a custom provider's `/models` (`service_tiers` id `priority`/`fast` or name `fast`, `additional_speed_tiers` `fast`, `supportsFastMode: true`) and stored on the providers plugin row; Fast mode is requested per message (`fastMode` on `POST /sessions/:id/messages` and `AgentTurnOptions`), re-gated for every provider/model selection against `fastModels` (`LlmSelector.supportsFast`), never persisted on the server and never inherited by sub-agents, goal rounds or scheduled turns; the workspace composer keeps the choice per conversation in `sessionStorage` (`workspace-fast-state.ts`, `dcf-harness-workspace-fast-mode:<conversationId>`) so it survives a page reload and never shifts to another conversation, a waiting message keeps the `modelSelection` it was written with, and restoring the queue syncs the switch to that message so both agree; each protocol maps it to its own wire field (`openai-completions` and `openai-responses`: `service_tier: priority`; `anthropic-messages`: `speed: fast` with the `fast-mode-2026-02-01` beta; `google-generative-ai`: `serviceTier: priority`) in `LlmService.buildOpenAiRequestBody` and providers `SdkClient`; the served tier is parsed into `LlmUsage.serviceTier`, stored on `CostRow.serviceTier`, priced with `#fast` rows (`priceKey`/`priceTierOf`) for fast or priority or left `priceKnown: false` and shown as price unknown on the usage screens, while every other served tier (`flex`, `batch`, `scale`, unknown names) uses the model's base price as before; the OpenAI base rows price cached input (GPT-5 $0.125, GPT-5 mini $0.025 per 1M) and the fast rows leave cached input unset because the current provider fast pricing does not list those models; every aggregate holding an unknown-price call marks itself incomplete instead of showing a plain total; the workspace composer shows the Fast mode row only for a model with `supportsFast`, links its hint through `aria-describedby` and disables the switch natively when disabled (spec `harness-chat-pixel-parity`, AD-001/AD-004/AD-005) |
| `workspace/workspace` | `src/backend/core/workspace/` — `WorkspaceRegistry`, `WorkspaceFiles`, `WorkspaceDirectoryPicker`; `src/backend/server/controllers/workspace*.controller.ts` | Durable host-wide workspace registry + bounded file browse/pick surface; per-session working directory also lives in `src/backend/core/session/working-directory.ts` |
| `interaction/tool-ask-user` | `src/backend/core/interaction/` — `InteractionService`, `PermissionPresetService`, `tools.ts`; `src/backend/server/controllers/interactions.controller.ts` | Ask-user/permission interactions are a core service plus the tool guard `ask` mode (plan §3.6/§3.8); `ask_user` (hidden alias `ask_user_question`, canonicalized before guards/hooks and resolved in `toolNames`) and `exit_plan_mode` reach the screen through the always-mounted `/interactions` routes. Pending rows record their waiter with the owner identity of the persistence locks; a server lists only the rows it waits for, settles on the way the ones whose waiter is proven dead or whose limit passed, and answers `409` for any other before secret capture. A question has no default limit, an approval has 5 minutes. A question or approval is shown once its event is in the session log, which is tried for 5 s; after that it ends and the agent is told that nobody answered (upstream asks the screen directly and logs nothing first). With no surface that can answer (`harness run`, SDK, ACP) a question fails at once with `NO_PROVIDER`, as upstream, and a plan review with `PLAN_REVIEW_UNAVAILABLE`; sub-agents are refused with `DELEGATED_CALLER`. Literal root SSE streams register before `:id` interaction routes. |
| `plan/plan-mode`, `goal`, `schedule`, `preset` | `src/backend/core/plan/`, `src/backend/core/goal/`, `src/backend/core/schedule/`, `src/backend/core/preset/` | Ported in Phases 4.4–4.7: logged plan state + tools, event-sourced same-session goal, durable host-wide schedules (kept across a restart; one scheduler per data root, chosen by a lease file, delivers them), and the per-agent preset registry. Goal changes read, validate and append inside the session's append queue, and a goal round message commits its guard and `user/message` inside the same queue; a round message written after a clear folds as no goal; an already corrupt log is cleared by `/goal clear` through a recovery tombstone without deleting events. `GoalRoundDriverService` runs automatic rounds per session on goal change and turn end: one driver, rounds at idle only (human turns finish first), cap block at `maxGoalRounds` (256 default), max-tokens/error disarm (`max-steps` continues to the next round), host pause and Stop cancel the live round and pause the goal (Stop without a message id also pauses an active goal between rounds, when no turn runs, and a named Stop that names a goal round of the active goal or the turn that has just ended pauses the goal and stops the goal round that runs), durable goal changes and activation-only changes (arm/disarm) are announced as a `session-goal` notice carrying only the session id over the existing notice stream so the visible tab showing that session reads its goal once, a cancelled own round pauses via its revision fence, a cancelled or failed foreign turn disarms, archiving pauses the goal and blocks archived sessions (each archived check reads only that session from the workspace registry snapshot), and a fresh agent does not disarm a goal created before it existed; after a restart goals stay disarmed until resume. Schedule delivery with an agent loop refuses archived targets (the refusal does not consume a bounded retry, so an overdue schedule runs after unarchiving), skips a busy conversation without holding the worker (the row stays due for a later pass), re-checks the row and `widerThan` boundary through `inputGuard`, dedups a stored `messageId`, persists a reserved Session identity before creating it for `new_once`/`new` targets so repeated failures reuse one Session instead of creating one per attempt, merges only delivery fields so concurrent pause/edit/delete wins, and falls back to storing the message when the turn cannot start; missed occurrences catch up once on boot. ACP maps `max-steps` to `max_turn_requests`, and the inbox warns about both `max-tokens` and `max-steps` turns. |
| `session/message-quotes`, `session/session-title-*`, `session/session-stats`, `session/session-projection(-cache)`, `session/checkpoint-policy`, `session/working-directory` | `src/backend/core/session/` — `SessionQueryService.ts`, `titles.ts`, `projections.ts`, `checkpoints.ts`, `working-directory.ts` | Session title/query/projection/stats, semantic checkpoints and the durable working-directory event are ported; the projection/State-Map seam is `stateMap.ts` + `projectionRegistry.ts` + `sessionData.ts` (§2.1); `session-telemetry(-otel)` and `session-turn-outline` remain dropped |
| `core/session-data`, `session/session-projection`, `session/session-projection-cache`, `session/session-data-persisted` | `src/backend/core/session/stateMap.ts`, `projectionRegistry.ts`, `sessionData.ts`; `SessionLogService.sessionData` | Decaf-native State Map, projection drive/publication, and provider-owned session data seam; no line-for-line port (§2.1) |
| `session/fork`, `session/rewind` (retract the last user message and fork the completed work before it) | `src/backend/core/session/fork.ts` — `findRewindBoundary`, `SESSION_END_SEED_EVENT`, `SESSION_REWIND_EVENT`; `SessionLogService.forkSession`/`forkBeforeMessage`; `plugins/rewind` (`@decaf-ts/harness-rewind`) — `POST /sessions/:id/rewind`; additive `SessionsController.fork` / `SessionsApiService.forkSession` — `POST /sessions/:id/fork` | Inclusive completed-turn fork: the child copies the prefix, records `parentSessionId`/`origin`/`inheritedEventCount`, and gets a `session/end-seed` boundary; the source stays readable and records `session/rewind` when archived through rewind. The plugin is idempotent per `(session, retracted message)`, cancels running source turns, and is absent when disabled. The additive fork route resolves a durable message id to the closing `turn/end` boundary (or the message seq), forks with `origin: "fork"` and leaves the source active and listed (AD-017). A new child inherits the source's `workspaceId`/`projectId`, and a workspace-scoped fork child is attached to its workspace A rewind child is attached to the workspace of its source, also when the recorded rewind is replayed. |
| Session turn cancel and tool signal (`POST /sessions/:id/turns/current/cancel`; `ConcurrencyLimits.signal`; `HarnessAgentChatTransport.cancel`) | `SessionsController.cancelTurn`, `SessionsApiService.cancelTurn` (delegates to `SessionLogService.cancelRunningTurns` and returns `{ sessionId, cancelled }` without appending `turn/end`), `ToolRegistry.execute`/`runOne`/`invoke`, `ToolExecutionContext.signal`, frontend `HarnessApiClient.cancelTurn` and transport cancel-before-abort | Decaf-only addition on the existing per-session `AbortController` registry: cancel with `messageId` cancels only that message's turn, whoever started it (running: aborted; queued: stored once in the log before it leaves, never run); without it, it aborts only the currently running turn (or stops the next queued one when none runs) and its in-flight/flight-pending tools (`ToolCancelledError` 499 for unstarted calls; `ToolExecutionContext.signal` combines timeout, deadline and batch signals) while keeping queued turns; the agent loop records `step/end` cancelled and `turn/end` `cancelled`/`aborted`; the transport's `cancel` treats the server call as best effort and still settles the local `workflow.cancelled` terminal, while the Stop button (`stop`) waits for the server to confirm the end. The agent loop registers every turn, so a goal, schedule, webhook, recovery or sub-agent is stopped too; a stop also ends the sub-agents of the session, its question or approval, and pauses its active goal even between rounds when no turn runs, as upstream does; background jobs go on, as upstream. Escape twice is Stop, as upstream |
| `attachment/*` (attachment service/store/normalize/projection) | `src/backend/core/attachment/` — `AttachmentService` (`harness-attachments`), `AttachmentStore`, `normalize.ts`, `projection.ts`, `request.ts`, `paths.ts`; `src/backend/server/controllers/attachments.controller.ts`; `bootstrap.ts` (`POST /attachments` 27 MB body limit with Host/Origin/auth checked before the body); `SessionsApiService.sendMessage`; `AgentLoopService.resolveAttachmentBlocks` (per-turn attachment cache); `LlmService.messageContent`; `plugins/providers/src/backend/llm/prompt.ts`; `fs.tool.ts`/`glob`/`grep`/`str_replace`/`patch` attachment real-target and ancestry policy; `ToolRegistry.ts`/`Tool.ts` (`attachmentSessionIds` for delegated sub-agents); `Base` bundle archive cleanup; `plugins/core/src/ui/attachments/image-normalize.ts`; frontend `HarnessAgentChatTransport.uploadAttachments`, `AgentChatService.uploadAttachments`, `workspace-queue-state.ts`, `harness-session-transcript.ts` | Durable content-addressed attachments and the chat attachment flow: the browser uploads bytes through `POST /attachments` (20 MiB file limit, larger files refused in the composer with clear text; only that route gets the larger parser and its Host/Origin/auth check precedes the read), refusing images that cannot be decoded at the composer from any intake path (picker, drop, or a paste in the composer's own editable field) with clear text and sending nothing; PNG/JPEG/WebP images are reduced in the browser to 2048 px and 4 MiB while keeping format, transparency and orientation, EXIF-rotated images are re-encoded upright, a GIF or animated WebP within the limits passes as is and above them becomes a still image within the limits; then only `{ id }` travels on `POST /sessions/:id/messages`; queued messages upload before queueing and persist only the server reference, and an old queued entry without bytes moves into the composer marked by the visible attachment-loss error and is never sent alone; `composeUserMessage` validates owner and stores durable `image`/`file` reference blocks in `user/message`; `AgentLoopService` expands those blocks after the `request/header` snapshot, so the log and live stream keep references and never bytes: image data URL for vision models (text-only placeholder when the provider declares `vision: false`), textual files up to 32 KiB inline, larger text files and PDFs/other files as a handle naming name, size and a read-only path under the conversation's own attachment view (`attachments/sessions/<hash>/<id>/<file>`, a reflink-or-copy view never hard-linked to the stored original, whose mode stays as before; the view copy is kept across turns while its size and modification time still match the blob (copies carry the blob's time) and is remade from the original only when changed or removed, and the view leaves the archived conversation; the handle carries the reference delegation sentence and a delegated sub-agent at every depth may open its ancestors' views while another conversation cannot; no file tools is said honestly); default and ancestor `glob`/`grep`/`fs_list` do not enter the attachment tree while `fs_read`/`fs_list`/`fs_meta` check the real target so workspace links cannot bypass; the shell stays as it was and can read workspace attachments like the reference and Claude Code; each stored file is read once per turn, not per step; all four provider formats write their native image block; `sessionTranscript` rebuilds `metadata.attachments` from the log (and old payload projections) for reload, attachment-only messages included; a failed upload rejects with the draft kept, file tools refuse writes to attachment paths in every approval mode and the confined sandbox keeps the attachment root read-only, and message attachments are owner-checked (Phase 5.1) |
| `deliverables` (`present` tool + workspace-change ledger) | `src/backend/core/deliverables/` — `DeliverableService`, `ledger.ts`, `normalize.ts`, `projection.ts` | `present` tool, Deliverable model and workspace-change ledger (Phase 5.2) |
| `document` (`office-kit`, `tool-document`, `skill-office`) | `plugins/office` (`@decaf-ts/harness-office`) | Three model-facing Office tools (`office_render`/`office_convert`/`office_recalculate`) over a sandboxed external engine; upstream native bindings replaced by a pluggable sandbox runner (Phase 5.3) |
| `storage`, `spill` | `src/backend/core/attachment/AttachmentStore.ts`, `src/backend/core/tools/SpillStore.ts`, `src/backend/core/tools/SpillPolicy.ts` | Content-addressed storage plus the token-budgeted spill store/retrieval policy |
| `sandbox`, `subprocess`, `jobs` | `src/backend/core/tools/SandboxPolicy.ts`, `src/backend/core/tools/SubprocessService.ts`, `src/backend/core/tools/builtin/job.service.ts` + `src/backend/server/controllers/jobs.controller.ts` | Sandbox seam/policy, managed subprocess seam, and the background-job registry with HTTP observation (Phases 2.1–2.10). One write decision (`tools/sandboxWrite.ts`) covers every file-changing tool and follows links to places that do not exist yet; `job_create` is confined like `shell`. Every command environment comes from `childEnvironment()` with the editable filter (one filter for every preset, through `BundleContext.commandEnvironment` for plugins); the packaged job runner and the packaged PTY (`bash_persistent`, `pty`) receive every other server variable as `undefined` (`isolatedEnvironment(childEnvironment(...))`) built right before the start; the terminal tabs of the right panel, the user's and `terminal_create`, receive the whole environment minus the internal names, not the filter |
| `util/bwrap` + the `sandbox-local` runner chain (`SANDBOX_RUNNERS`: `bwrap`, `landlock`, `seatbelt`, `windows-acl`) | `plugins/sandbox-bwrap` (`@decaf-ts/harness-sandbox-bwrap`) — `BwrapSandboxProvider`, `bwrapProfileArgs`/`bwrapRunnerArgv`, denial/failure classification; core `SandboxPolicyService.registerProvider(...)` seam (`src/backend/core/tools/SandboxPolicy.ts`) | P2-5 port of the Bubblewrap runner only. The plugin registers one `bwrap` provider through the reversible `registerProvider` seam and is **disabled by default** (allowlist activation); `landlock`/`seatbelt`/`windows-acl` are not ported. Profile construction mirrors upstream `util/bwrap` (read-only host root, fresh `/dev`, private PID `/proc`, `--die-with-parent`; `workspace-write` adds tmpfs `/tmp` plus writable binds). With the plugin disabled or absent the core policy stays **logical-only** (`loadLogicalOnlySandboxProvider`, `enforcement: partial`) and never claims OS enforcement. The runner confines the filesystem only — it is not a network sandbox |
| `mcp`, `lsp` | `src/backend/core/tools/McpToolBridge.ts`, `src/backend/core/tools/builtin/lsp.tool.ts` | MCP tool bridge and the LSP navigation tool (Phase 3.5/3.6) |
| `subagent`, `team` | `src/backend/core/subagent/`, `src/backend/core/team/` | Subagent service (spawn/fork, depth caps) and the agent-team task DAG (Phases 3.1–3.3) |
| `subagent-continuable-provider` (continuable child mode + continue-a-child) | `src/backend/core/subagent/` — `SubagentProvider.continuable`, `SubagentService.continue(...)`, `SubagentContinueRequest`, `SubagentErrorCode.CHILD_BUSY` | Continues an existing child session in place with another turn instead of spawning a duplicate: validates the target is a child of a `continuable` provider (`spawn`/`fork` both declare it), reuses the recorded child model, appends `subagent/end` with `continued: true`, and rejects a busy child with `CHILD_BUSY` (HTTP 409) and a non-continuable provider with `UNSUPPORTED_CAPABILITY` |
| `compaction` | `src/backend/core/session/CompactionService.ts`, `src/backend/core/session/BasicCompactionService.ts`; `src/backend/core/llm/TokenMeterService.ts` | Token meter, compaction contract and basic summarizer, LLM retry (Phases 1.1–1.5) |
| `credentials` | `src/backend/core/credentials/` — `CredentialReference`, `types.ts`; `src/backend/server/auth/remote-method.guard.ts` | Credential references plus the remote-method authorization guard; `identity`/`account` and `telemetry` remain dropped |
| `acp`, `sdk` | `src/backend/acp/` (`protocol/server/client`), `src/backend/sdk/` (`protocol/server/client`) | ACP bridge and the public SDK surface (Phases 5.4+); ACP `session/cancel` and `session/close` stop the session's running turns and pause its active goal, a step-limited prompt reports `max_turn_requests`, and the SDK runtime exposes the goal surface for that. |
| `bundle/sdk-preset` (`packages/bundle/sdk-preset`, Web preset roster copied for the SDK) | `src/backend/core/preset/builtins.ts` (`WEB_PRESETS`, `WEB_PRESET_IDS`) + `src/backend/sdk/server.ts` (`HarnessSdkPresetRuntime`, `composeAgentPreset`) | The SDK profile registers the Web-equivalent preset roster (standard, chat, ptc, minimal, cordis), so an SDK host exposes the same preset ids as the Web bundle. Selection comes from `HarnessSdkRuntimeOptions.preset`, `initialize({preset})`, or `SdkStdioOptions.preset`; the composed id is pinned per session through the `sdk/session-preset` event and echoed in `InitializeResult.preset`/`SessionPromptResult.preset` |
| `host`, `apps/cli`, `apps/web` | `src/backend/server/host/` (`HostController`, `HostShellController`, `PluginInventoryService`, `StaticShellService`, `open-in-app`), `src/backend/cli/` (`bin.ts` is the executable entry), `src/frontend/` | Host shell/static serving and the `harness` CLI (`serve`/`web`/`run`/`session`/`model`/`skills`/`plugin`/`config`); desktop/desktop-host/desktop-publisher remain dropped |
| `interaction/commands`, `client/ui-commands`, `client/ui-input-trigger` (slash menu and dispatch kinds) | `src/shared/commands/` (`types.ts`, `parse-command.ts`, `builtin.ts`), `src/backend/plugins/commands/` (`CommandRegistry.ts`, `errors.ts`, `handlers/`), `src/backend/plugins/builtin/commands.bundle.ts`, `src/backend/server/services/CommandDispatcherService.ts`, `GET/POST /sessions/:id/commands` (`sessions.controller.ts`); client `plugins/chat/src/ui/components/slash-commands/` (`command-menu.ts`, `DcfChatSlashCommandsComponent`), `plugins/chat/src/ui/components/command-popup-select/`, `plugins/chat/src/ui/components/command-claim-chip/`, `plugins/chat/src/ui/services/harness-command-directory.service.ts`, `src/frontend/src/app/transport/harness-agent-command.transport.ts` | Door-2 descriptors carry `name`, optional `definitionId` and `input { hint, attachments? }` sorted by name; first-party definitions `harness.command.<name>` with `en`/`pt` aliases resolved by `definitionId` (exact name wins, AD-041). A typed line is bounded (8000 chars, 10 attachments), parsed, resolved, refused when attachments are undeclared, then appends `command/run` and `command/done` around a timeout-bounded handler (10 s default, 30 s cap, 120 s for `compact`); handler errors settle as `{ kind: 'error' }` with HTTP 200. The client menu follows the dsh layout: Add (File, Goal, Plan, Feedback) and Commands (Compact, Permission, Model, Export), plugin rows by name, user-invocable skills as the Skills section, fuzzy subsequence matching with prefix first, four dispatch kinds (`popupSelect`, `action`, `leadingInput`, `execute`), combobox keyboard model with `aria-activedescendant` on the textarea, popup select for `/model` and `/permission`, claim chip for leading-input rows, `/feedback` dialog, transcript command rows folded by `projectSessionCommands` with linked `feedback/record`/`session/compacted` presentations, `/model` selector mirror and `/export` blob download. The legacy `command/dispatch`, `command/result`, `command/error` events are dropped (OD-2, AD-040) |
| Custom command files, Settings > Commands, import; `client/ui-commands` popup and client commands; `/context` | plugin `plugins/commands` (`@decaf-ts/harness-commands`, on by default, can be turned off): files, rules, records (`CustomCommandRecord`), `/custom-commands` routes and expansion (`CustomCommandService`) and the screen (`plugins/commands/src/ui`); the dispatcher stays in core and reads them through the service `command-source` (`src/backend/server/services/commandSource.ts`), empty while the plugin is off; client commands: `DcfHarnessClientCommandsService`. Differences: folders `<harness home>/commands` and `<workspace>/.harness/commands`; the global and the project command of one name are both usable (`global:<name>`, `project:<workspaceId>:<name>`), each conversation lists its own workspace; only files created here are edited or deleted; imports go to the user folder; custom commands are not contributions, the dispatcher lists them per session; the web chat sends the expanded prompt itself; `/context` focuses the context meter |
| `goal/command-goal` | `src/backend/plugins/commands/handlers/goal.command.ts` over `GoalService` | `/goal` grammar: bare shows the goal or usage, `<objective>` creates, `edit <objective>` edits, `pause`/`resume`/`clear` call `GoalService` with a `GoalRef`; control words count only as the whole input; attachments are checked before the mutation and appended as one user follow-up built by `AttachmentService.composeUserMessage` |
| `client/ui-goal` (`GoalBar`, `GoalDock`, `slots.ts`, `locales.ts`) | `src/shared/goal.ts`, `GET /sessions/:id/goal`, `POST /sessions/:id/goal/{edit,pause,resume,clear}` (`sessions.controller.ts`, `SessionsApiService`), `plugins/chat/src/ui/components/goal-bar/` (`DcfHarnessChatGoalBarComponent`), `WorkspaceService.goal` and its four verbs over `HarnessWorkspaceApi` | Goal strip docked above the composer: phase label (Ongoing/Inactive/Paused/Blocked), truncated objective, edit/clear/pause-or-resume actions, inline multi-line edit and inline errors, nothing for absent/complete/cleared goals; `/goal` keeps creation and command input rows. Activation comes from the read route (`GoalView.activation`); durable `goal/change` frames and turn ends refresh it through the existing session stream, with the quiet workspace poll for idle tabs (no new connection). The routes share `RemoteMethodGuard` and the session check of `/goal`; `GoalError` answers with its `reason` and `code`. Upstream `useProjection('goal')` and `goal/activation-changed` are replaced by the read + refresh model; texts in `goal.*` (en/pt) |
| `compaction/command-compact` | `createCompactCommandHandler` in `src/backend/plugins/commands/handlers/session.commands.ts` over `CompactionService.compact({ reason: 'manual' })` | `/compact` reports the replaced item count and estimated tokens saved, links the compaction event as `sourceEventSeq`, and keeps the three dsh texts (no arguments, no compactable history, busy agent); its 120 s handler bound sits above the 30 s host cap (OD-6) |
| `feedback/command-feedback`, `client/ui-message-feedback` (feedback dialog) | `src/backend/core/session/feedback.ts` (`recordFeedback`), `createFeedbackCommandHandler` and `recordSessionFeedback`, `POST /sessions/:id/feedback`, `plugins/chat/src/ui/components/feedback-dialog/` (`DcfHarnessChatFeedbackDialogComponent`) | `/feedback <text>` records one `feedback/record` with `source: 'command'` after trimming and redacting; the bare `/feedback` (menu or send) opens the dialog with the seven fixed categories and an optional description, which posts through the feedback route with `source: 'dialog'`, shows a toast and adds no command row. The per-message Like/Dislike pair (`feedback/message-feedback`) stays dropped |
| `session-query/session-log-export` | `src/backend/server/services/SessionExportService.ts`, `GET /sessions/:id/export` (`sessions.controller.ts`), client `downloadSessionExport` + `/export` command | ZIP named `harness-session-<id>.zip` (OD-7, AD-045) holding `session.jsonl` (events redacted with `redactDeep`), `subagents/<id>.jsonl` per `subagent/child` child (no fork or rewind child) and `attachments/<sha256>` for referenced attachments; built with `fflate`, an optional peer loaded lazily (501 `SessionExportUnavailableError` without it); over 200 MiB uncompressed answers 413 before any byte; entry names are fixed or content hashes. The browser fetches the archive with the client's bearer token and saves the blob |
| `interaction/permission-presets`, `client/ui-permission-presets` (command surface) | `createPermissionCommandHandler` over `PermissionPresetService`; the `/permission` popup select lists the four composer approval modes through `WorkspaceService.selectApprovalMode`, which the server applies (`GET`/`POST /sessions/:id/permission`; presets `read-only`, `ask`, `workspace-write`, `auto`, `danger-full-access`; widening needs the human approval credential; `GET /sessions/:id/approvals` feeds the approval dock). A confined mode never writes the persistence root or the harness home (`protectedRoots`), by a file tool or by a sandboxed command; an agent terminal opened in another sandbox mode is closed instead of typed into; a schedule a session wrote never reaches a wider conversation; without a usable sandbox runner a confined command stays refused, and `shell` or `job_create` may ask with `sandbox_permissions` and `justification` to run that one call wider, which always prompts the user (`core/tools/escalation.ts`); a write of one file that a link takes out of the workspace asks too, showing the link and the real place, and Allow covers that place for that call (`judgeLinkedWrite`, `core/tools/sandboxWrite.ts`) | `/permission <preset>` applies a server preset, rejects unknown ids listing the valid ones and, on the web surface, refuses a wider one; the bare menu row opens the composer popup select (AD per REPORT decision) |
| `client/ui-model-selection` (command surface) | `createModelCommandHandler` over `LlmSelector` + `SessionLogService.updateSession`; `/model` popup select over `WorkspaceService.models`/`selectModel` | `/model <id>` validates the id against registered providers, updates the session's provider/model and answers `Model: <provider>/<model>`, which the client mirrors into the selector; the bare menu row opens the popup select over the composer models |
| `session-query` | `src/backend/core/session/SessionQueryService.ts` | Query/filter/trace service with a projection cache and stats |

### 2.1 Session data, State Map and projections (P3-1, SAA-4358)

The upstream `0.3.0-alpha.1` session-data/projection seams are reimplemented in
Decaf rather than moved line for line. The upstream pins in §7 are unchanged;
this subsection is the decaf-native equivalent map.

| Upstream concept | decaf equivalent | Contract preserved |
|:--|:--|:--|
| `session-state-map` | `src/backend/core/session/stateMap.ts` — `SessionStateRegistry`, `SessionStateDefinition`, `SessionStateRegistration`, `SessionStateSnapshot` | One cell per key and data view, lazily built from the log then advanced one event at a time; reference-counted registrations; `init(header, inheritedEventCount)` seeds a fork child with its copied cut. `stateVersion` and `stateSchema` describe the checkpoint row and must be declared together (`SESSION_STATE_INVALID_PERSISTED_FORM`); a live key cannot change version (`SESSION_STATE_VERSION_CONFLICT`); a fold never skips a seq (`SESSION_STATE_LOG_GAP`); a released key keeps its last cell readable with `meta.registered: false`. |
| `session-projection-publication` | `src/backend/core/session/projectionRegistry.ts` — `SessionProjectionRegistry.publish`, `SessionProjectionChange`, `SessionProjectionEventChange`, `summaryKeys` | One frame per driven event, only when the event is the view tail; `seq` is the log watermark, so a batch publishes once at its last member with final values. A client-visible unit publishes on its first driven event; a wire's `viewSchema` validates every published value; `Object.is` on the raw view suppresses no-op frames. |
| `session-projection-stopped-units` | `SessionStateRegistry` failure cells plus `SessionProjectionRegistry.publish`/`getProjections` | A throwing `apply` stops only that key at the accepted prefix and surfaces through `meta[key].error` and the snapshot's first `error`; stopped units publish nothing while other units keep driving. |
| `session-data-package`, `session-construction-data` | `src/backend/core/session/sessionData.ts` (`SessionDataService`, `SessionDataView`, `SessionDataSource`) behind `SessionLogService.sessionData` | Internal seams Decaf owns directly: the data service loads through the log service's own persistence, caches one view per session, includes the driven event at the tail, and invalidates on fork. No line-port of the upstream package; the `Session`/`SessionEvent` decorated models stay the construction vocabulary. |
| `projection-cache-cached-snapshot-options` | **Not applicable** | Decaf has no projection-cache read facade: `decodeStateRows`/`restoreStateRows` accept only rows whose `ver` matches the registered `stateVersion` and whose `val` passes `stateSchema`, so there is no cached-snapshot option surface to mirror. |

### Session event vocabulary

Durable session event names: upstream `SessionEventMap` members (generated
catalog at `upstream/deepseek/packages/core/session/src/known-event-types.ts`)
against the decaf built-ins in `src/shared/session/models.ts`
(`BUILTIN_SESSION_EVENT_TYPES`, seeded into the open `sessionEventTypes`
registry):

| Upstream `SessionEventMap` type | decaf type | `messageRole` / `messageField` |
|:--|:--|:--|
| `user/message` | `user/message` | role `user`; `messageField: null` — the payload **is** the message |
| `system/message` | `system/message` | role `system`; message read from `payload.message` |
| `developer/message` | `developer/message` | role `developer`; message read from `payload.message` |
| `assistant/message` | `assistant/message` | role `assistant`; message read from `payload.message` |
| `tool/call` | `tool/call` | trace-only — no message projection |
| `tool/result` | `tool/result` | role `tool`; message read from `payload.message` |
| `turn/start`, `turn/end`, `step/start`, `step/end`, `request/context` | same names | trace-only; `turn/end.status` also records `failed` (`finishReason: "error"`, `error: { name, message }`) on provider failure (AD-008) |
| `request/header` | `request/header` | trace-only; one event per actual provider call appended immediately before `llm.stream`, payload `{ turnId, step, stepId, agentId, sessionId, header, request }`: `header` satisfies `TokenMeterRequestHeader` (provider, model, system?, tools?, prefix? — full scrubbed tool schemas), `request` is the bounded redacted snapshot (whitelisted call options; prefixed/camelCase secret names and assignments redacted; strings capped at 4096 chars with a sha256 marker; serialized snapshot capped at 32768 bytes by omitting/dropping oldest message contents with `truncated`/`omittedMessages` and then dropping oversized optional fields until it fits); folded by `SessionProjectionFold` (prices `header.tools`) and `projectSessionTurns` (emits a `request` turn-panel entry) |
| `tool-skill` available-skills replacement (upstream per-step pre-check) | `skills/catalog-update` | role `user`; message read from `payload.message` — the payload also carries the catalog, its SHA-256 digest, the registry revision, `complete` and `initial` (older events without them replay as `complete: true`, `initial: false`); one initial catalog is appended before the first request of a session, then replacements mid-session when the catalog digest changes |
| `model/selection` | derived model-selection snapshot on `Agent` (`LlmSelector` env resolution) — not a session event type | — |
| `approval/asked`, `approval/decided`, `approval/policy` | plugin session events `terminal/question` / `terminal/approval` / `terminal/answer` / `terminal/decision` plus the guard pipeline (§4.1) | — |
| approval answerer of the web surface | `ApprovalAccessService` over the approval broker: with no configured credential a loopback bind takes Allow/Deny and mode widening as they are, any other bind refuses; optional PIN (`x-harness-approval-pin`, hash in the secret vault, rows of the Workspace card of Settings > General); no token is created or printed | Owner decision: a click decides by default |
| `assistant/attempt`, `session/title`, `todo/write`, `llm/retry(-started)`, `session/end-seed` | Registered decaf session event types / service emissions (`session/titles.ts`, `session/checkpoints.ts`, `core/llm/LlmRetryPolicy.ts`) | Ported with their upstream areas (§2 rows) |
| — (decaf-only; upstream marks a rewind child with `SessionOrigin: "rewind"` plus `session/end-seed`) | `session/rewind` | trace-only — appended to the source, it records the child id, retracted `user/message`, inclusive boundary, and archive outcome so a retried rewind replays the same result (§2 rewind row) |
| Upstream event groups now ported: `compaction/*`, `goal/*`, `job/*`, `permission/preset`, `plan/mode`, `sandbox/mode`, `schedule/change`, `subagent/*`, `team/*`, `tool-workflow/*`, `web/*`, `working-directory/change`, `workspace/*`, `agent-preset/selected`, `deliverables/presented` | Emitted by the corresponding `src/backend/core/**` service and its event definitions (`core/session/compaction.ts`, `core/events/job-events.ts`, `core/events/interaction-events.ts`, `core/subagent/events.ts`, `core/plan/`, `core/schedule/`, `core/goal/`, `core/team/`, `plugins/workflow`, `core/tools/SandboxPolicy.ts`, `core/workspace/`, `core/preset/`, `core/deliverables/`) | Ported in the phases named in §2 |
| `command/*` | `command/run`, `command/done` (AD-040) | trace-only — log-only; one pair per invocation sharing `commandId`, a successful result may link an earlier domain event through `sourceEventSeq`; `command/dispatch`, `command/result` and `command/error` are no longer written |
| `feedback/*` | `feedback/record` (AD-042) | trace-only — log-only remark `{ category?, description?, source }` with the seven fixed feedback categories; never reaches the model |
| `hook/*` | `hook/invoked`, `hook/result` | trace-only — log-only pair sharing `handlerId` inside an open turn, payloads redacted through the session redaction service, never message-projected (`plugins/hooks`) |
| `feedback/message-feedback`, `image/offload`, `tool/ptc-*`, `agent/inbox/spliced`, `session-log-deepseek/delivery-accepted`, `session-telemetry(-otel)`, `session-turn-outline` | **Dropped** with their upstream areas (§3) | — |

Additive turn-activity fields: `system/message.payload.sections?: Array<{ name: string; text: string }>` carries the rendered prompt sections the model received (door 1); live agent SSE frames carry `ts` equal to the appended event timestamp or `Date.now()` for emit-only frames (door 3); `projectSessionTurns(events, options)` in `src/shared/session/projections.ts`, exported from `@decaf-ts/harness/shared`, folds live and reopened turns into `SessionTurnProjection` / `TurnPanelEntry` (door 4).

Semantics: a decaf definition may declare `messageRole` (the LLM role the event
projects as in `deriveMessages`) and `messageField` (where the message object
lives in the payload; `null` means the payload itself is the message; default
is `message`). The registry is open and advisory: `append` accepts any type
(unregistered types log a debug note), while a registered definition drives
projection — a plugin registers its own type via the reversible
`sessionEventTypes.register(...)` to make it message-producing. Live,
non-durable channels are EventBus-only, with the same five dispatch modes as
upstream (§1): `agent/pre-step`, `agent/request`, `agent/turn-stopping`,
`llm/stream`, `tools/pre-execute`, `tools/post-execute`,
`system-prompt/assemble`, `system-prompt/change`,
`registry/capability-registered`, `skills/change`, `session/created`,
`session/updated`, and the `session/event` broadcast.

## 3. Not ported (residual)

This section covers `upstream/deepseek/packages` groups; third-party plugins
under `upstream/plugins/` are tracked in §4.1 (vendored pins in
`UPSTREAM_REFS.md`).

Upstream areas with **no** decaf counterpart in the delivered Phase 0–6 port:
`desktop`, `desktop-host`, `desktop-publisher`, `plugin-market-generator` apps;
`ssh`, `ptc-runtime`, `browser-use`, `computer-use`, `feedback/message-feedback`, `identity`,
`account`, `telemetry`, `connector`, `extensions`, `experimental`, `typert`,
`util`, `test-support`; plus `python/`, `native/`, `benchmarks/`, `website/`,
`snapshots/`, and the vendored Cordis source under `vendor/` itself.

Areas that were originally deferred ("phase 1") and **are now ported** in
Phases 1–6 are mapped in §2 rather than listed here: `sandbox`, `terminal`,
`subprocess`, `lsp`, `mcp`, `subagent`, `team`, `jobs`, `workflow`,
`compaction`, `attachment`, `spill`, `storage`, `deliverables`, `document`
(`plugins/office`), `credentials`, `acp`, `sdk`, `host`, `session-query`,
`workspace`, and `plan`/`goal`/`schedule`/`preset`. Each maps to the
`src/backend/core/**`, `src/backend/server/**`, `src/backend/acp`, `src/backend/sdk`, or `plugins/**` module
named in its §2 row.

Rationale: the delivered port is the single-package `@decaf-ts/harness` plus its
plugins; the residual areas can be re-introduced later as a decaf service or
plugin without changing the seams recorded above.

## 4. Added by the port (no upstream counterpart)

| decaf addition | Why |
|:--|:--|
| Desktop app for Linux (`desktop/`): `desktop/runtime.json` pins Node, npm `ci` arguments and Bubblewrap; `desktop/scripts/pack.mjs` packs the compiled server, the plugins and the built page with a generated trimmed manifest and lock (`desktop/server/package-lock.json`); `desktop/server/start.mjs` boots the packed server, opens `LocalPage` and writes the `ready` and `settings` JSON lines; `desktop/scripts/check-clean-start.mjs` proves a clean start under Bubblewrap; `desktop/isolation/` carries the AppArmor rule and its `postinst`/`prerm`; `desktop/src-tauri` is the Tauri 2 shell with the mutable microphone windows `orb` (`/desktop/orb.html`, 44 by 44, never focused, `global-hotkey` + `enigo` + `arboard` + `x11rb` delivery) and `panel` (`/desktop/panel`, 320 by 420 near the top right), and the one nine-item tray (Show window, Voice capture, Settings, Minimize to tray on close, Quit on close, Show logs, Restart server, Restart, Quit); `VoiceSettings` carries `desktopDisplay`, `desktopOpacity`, `desktopAlwaysOnTop`, `desktopX` and `desktopY`, and `desktop/server/start.mjs` writes the `voice` line to the shell; `desktop/scripts/smoke-microphone.sh` proves the checks under Xvfb; `plugins/sandbox-bwrap` reads its program from `SANDBOX_BWRAP__PROGRAM`; `GeneralSettings` carries `closeToTray` and `startWithComputer`; `src/backend/server/local/LocalPage.ts` serves the desktop page on the loopback port range from the functions of `remote/client.ts` | No upstream counterpart: one `.deb`, its own pinned Node and packages, a local page with no repository or terminal, and one AppArmor rule for the bundled Bubblewrap so confined commands work on Ubuntu 24.04; the microphone of the DSH lives in this one app and tray (`plugins/voice/src/desktop/orb.html`, `plugins/voice/src/ui/components/panel/`, `desktop/src-tauri/src/{deliver,hotkey,orb,linux/session}.rs`), without the vault, converter, downloader, process row, `SKT DESKTOP` or `Restart Host` of the source |
| Open-in-app plugin (`@decaf-ts/harness-open-in-app`, `plugins/open-in-app`), default-enabled; machine discovery (`discoverApps` over Linux desktop entries by category (editors need `IDE`, one entry per program) incl. snap/flatpak/JetBrains Toolbox, macOS `.app` bundles, Windows Start Menu/`App Paths`), own-icon route `GET /open-in-app/apps/:id/icon`, `GET /open-in-app/apps`, loopback-only `POST /open-in-app/launch`, `workspace.defaultEditor` setting and Workspace topbar split button, which is the plugin's own UI (`plugins/open-in-app/src/ui`, `@decaf-ts/harness-open-in-app/ui`); the host surface open-in-app (`src/backend/server/host/open-in-app/`, service `harness-host-open-in-app`, routes `/host/apps` and `/host/open`) is another thing | Counterpart of upstream `open-in-app`: lists the installed applications classified by their own metadata (no fixed catalog), exposes only server-derived ids on the wire, and opens a registered workspace folder in the chosen editor, terminal or file manager |
| Settings menu in groups (`HarnessPlugin.settingsGroup`, `HarnessPlugin.sections`, `plugin-settings.registry.ts`, `settings-menu.component.ts`) and the sections Usage, Projects, Archived conversations, Worktrees and Keyboard shortcuts | Upstream's settings had one flat list and no worktree, archive or shortcut pages of their own: the port groups the menu (Basics, AI and agents, Tools, Data and statistics), lets a plugin give more than one section, moves Usage out of the providers tab to `/settings/usage`, adds the workspace and git sections over the existing routes (`HarnessUiApi.renameWorkspace`/`workspaceBranch`, `ownCommits` of `GET .../git/worktrees`) and the shortcut registry screen over `HarnessPlugin.shortcuts` (`HARNESS_SHORTCUTS`); the shortcut registry refuses reserved browser/editing keys on every web platform, keeps the old close-pane keys, binds workspace search and new conversation to the side-menu actions, shows the voice key from its setting and searches fixed rows; the Worktrees, Archived and Keyboard shortcuts sections draw the core settings card and rows, a worktree belongs to the workspace of its main repository, ask first, read again on confirm and treat unknown counts as not unused, messages name repeated buttons; Archived is closed groups by workspace, names and totals from `GET /sessions/archived/groups` and the conversations of an open group by page from `GET /sessions/archived`, with the workspace filter, count and search of the standard, a row menu and the switch `deleteConversations` on the page; its Delete all takes the ids from the server and deletes only what is still archived; Worktrees is one list with the workspace filter, count and search of the standard and its row actions in a menu; the Projects section follows the same settings standard (title with the primary button, one filter line with order select, count and search over one settings card of rows, empty and failure states in the card).; `/usage` draws the layout of the settings section. Usage reads the server's sums (`GET /ai/cost/groups`) and one page of the calls (`GET /ai/cost/page`, the most recent first, Show more asks the next page), counts the `calls` of the groups in Overview, and the export reads every call of the range only when its button is pressed. |
| Auto-archive of old conversations (`src/backend/core/session/SessionAutoArchiveService.ts`, `SessionLogService.idleSessions`/`touchSession`, `WorkspaceRegistry.archiveUnusedSession`, `WorkspaceSettings.autoArchive`/`archiveRetention`) | Off by default; a check a minute after the start and then each hour, one owner for each data root, archives through the registry what has no event and no change of its row for 7, 14, 30, 60 or 90 days; never a pinned, running, waiting or open conversation, nor one with a job, a subagent or a schedule; restoring counts as use; nothing is deleted |
| Core `@service(...)` decoration + trailing contextual args resolved via `logCtx(...)` on every public/protected service method (plan §0.8) | decaf service convention; replaces Cordis context-scoped logging |
| `src/shared/errors.ts` decaf `BaseError` hierarchy — `HarnessError` (500), `SessionNotFoundError` (404), `ToolExecutionError` (500), `LlmServiceError` (503, `ConnectionError`), `PluginLoadError` (500), plus the `asHarnessError` normalizer (plan §3.9) | Mandatory decaf error standards: no raw `Error`, no `console.*`. Upstream mapping: upstream typed/coded `HarnessError` failures → `HarnessError`/`ToolExecutionError`; missing session lookups → `SessionNotFoundError` (404); provider connectivity failures → `LlmServiceError` (503); manifest parsing, entrypoint resolution, and bundle-registration failures → `PluginLoadError`; `asHarnessError` wraps everything else at service boundaries so no raw `Error` escapes |
| Per-message model and reasoning effort (`POST /sessions/:id/messages` `provider`/`model`/`reasoningEffort`, efforts from the model of the provider, else the table of `src/shared/llm/models.ts`) sent through that provider's own client (`LlmSelector.clientFor`), and only configured providers listed by `GET /ai/providers` (`LlmSelector.configuredProviders`) | A session chooses its model without switching the other sessions; a provider with no key and no address is not offered |
| Model a conversation starts with (`plugins/workspaces/src/ui/helpers/model-choice.ts`, `LastUsedModel`, `GET /sessions/last-used-models`) | A new conversation takes the last model used in its workspace, else the saved default; choosing a provider takes the last model used of it. A model is identified by provider and id |
| `ClientBasedService` LLM seam (plan §0.2) | decaf `Adapter`s are persistence-only; the LLM connection is a service that owns an HTTP client |
| `MockLlmService` as a product offline provider (plan §3.5) | Deterministic offline LLM drives e2e agent loops without network; a real implementation of the seam, not a test double |
| for-nest `FromModelController` dynamic model routes (plan §4) | Plugin-registered models get REST routes from decoration; upstream requires hand-written BFF controllers per model |
| for-angular `AgentChatTransport` + AI-SDK-compatible envelope vocabulary via `@decaf-ts/as-graph/shared` types (`GraphRunEventEnvelope`) (plan §0.12) | Optional `@ai-sdk/angular` peer compatibility; the UI never sees harness wire shapes. The as-graph *engine* is dropped (plan §2); only its shared event-envelope types are consumed by the client transport |
| `Environment.accumulate` config with `GROUP__KEY` runtime overrides (plan §0.6) | decaf environment convention; immutable at runtime |
| `@decaf-ts/utils/tests` reported-test helpers + no-mock testing (plan §0.13) | Real adapters, real subprocesses, real loopback HTTP servers preferred over mocks |
| Core file readers work on one verified handle: the opened file is proved inside the workspace (through `/proc` on Linux; elsewhere two path resolutions are compared, a weaker check) | A folder swapped for a link between the check and the read cannot lead outside (`FileSystemService`) |
| Built-in prices for `deepseek-flash` and `deepseek-v4-pro` (off-peak rates), registered for cost even when the provider no longer lists the model | Older sessions that name a model keep a cost |
| With no explicit root option, boot refuses any `HARNESS__PERSISTENCE__*` variable and names the `PERSISTENCE__*` one that is read | A silently ignored variable would open the default data folder |
| Saving a user-managed provider lists its models within 1.5 s | A silent provider host cannot hold the save |
| Port-internal hardening (SAA-1847, in flight at this writing): allowlist-only plugin boot activation, Origin/Host write mediation + JSON content-type enforcement, activation audit log | Transport/plugin security hardening recorded at plan level; allowlist gating and Origin/Host mediation are in the tree (`PluginLoaderService.ts`, `bootstrap.ts`), the activation audit log lands with SAA-1847 — reflect its final state here once it does |
| Bundled creator skills served by `BundledSkillProvider` (`harness-bundled`, rank 50, read-only, no watcher/no `save`) from tracked `skills/<name>/SKILL.md` directories: `harness-ui-contrib`, `harness-provider`, `harness-theme`, `harness-plugin-publish`, `creator-mode` (replacing the former `harness-plugin-creator` meta-skill) | First-party package data that teaches the model the v2 decorator surface (`@panel`/`@page`/`@flow`/`@theme`/`@locale`/`@uion`/`@llmProvider`), scoped themes, provider key sourcing, plugin packaging/install, and the metadata-first creator loop with per-step token budgets. Bundled skills are immutable and ship with the package. Upstream conveys equivalent guidance through its market/plugin-manager UX instead of skills |
| `harness:source` prompt section (order `-940`) exposing the harness source checkout via `HARNESS__SOURCE__ROOT` (default `process.cwd()`) | Tells the model where the harness's own source lives so self-build tasks can read it. The value is resolved at read time from the process environment and never accumulated into the shared `Environment` — merging a `harness` group would clobber the sibling `tools`/`llm` config |
| Read-only inspection surfaces: `EventBus.listChannels(...)`, `SystemPromptService.listSections(...)`, `AgentLoopService.sessionIds(...)` | Backing methods for `harness_inspect` and `SkillCatalogPublisher`; each is a live-registry snapshot, not a generated catalog |
| Plugin theme contributions (`@theme({ name, stylesheets })`) applied by `ThemeService` as ordered `<link data-plugin data-theme>` elements and removed when the plugin's catalog entry disappears | Upstream has no per-plugin stylesheet channel (theme ids are host-registered); plugin-owned theming is a decaf plugin-API addition (plan §10.1). Stylesheets stay namespaced and cascade after the core token layer |
| Plugin locale namespaces (`@locale({ namespace, files })`) merged through `TranslateService.setTranslation` on the active and fallback languages, with `{lang}`/suffixed/language-map file forms | Upstream bundles per-plugin `locale/<lang>.json` through its package exports; the decaf port reuses the for-angular/ngx-translate pipeline the host already loads instead of a second i18n runtime |
| `PluginAssetResolver` — environment-aware resolution of plugin `shared:`/`ui:`/`backend:`/`assets:`/`theme:`/`locale:` references to `/plugins/<id>/<root>/<path>` (or `HARNESS_PLUGIN_ASSET_BASE`) | Plugin packages ship assets outside their JS entry; the client resolves them against the same base as the dynamic UI module so one environment switch moves code and assets together (plan §7) |
| Voice plugin (`@decaf-ts/harness-voice`, `plugins/voice`, default **off**): `VoiceSettings` singleton row + `GET`/`PUT /voice/settings`, `GET /voice/status`, `POST /voice/transcriptions` (one raw recording), the encrypted-store credential (`HARNESS_VOICE_API_KEY`, row keeps the `${credential:...}` reference), local Whisper and Parakeet downloaded into `externals/models/`, the light model of for-os (`@decaf-ts/for-os`, optional dependency of the plugin; its only import, dynamic, `Config` built in code — no `VOICE_*` env, no `voice.config.json`), and the `chat-region.composer.microphone` seat with `DcfHarnessVoiceMicButtonComponent`: capture in the browser (`DictationRun`), a capture row with live bars and the send button, key `toggle` or `hold` (`shortcutMode`), Escape, window or tab left and another conversation cancel a recording, the text goes where the caret was, never sent; the settings card opens the chosen microphone without recording and shows 8 level bars; with the browser engine a level-only microphone moves the bars; the server opens no microphone; in the Linux desktop app the same plugin draws the movable orb (`plugins/voice/src/desktop/orb.html`, raw PCM16 16 kHz mono, silence and 600 s ends, no `MediaRecorder`), the 320 by 420 panel (`plugins/voice/src/ui/components/panel/`) with the desktop display/opacity/on-top/place fields and the global key, and the shell's tray menu starts no recording and only the `orb` window may deliver text | The chat microphone of upstream (`dsh` client `MicButton`, `Waveform`) as a decaf plugin, with the DSH widget's movable microphone, key and delivery rules in the desktop shell. Differences: the user may choose hold to talk; the bars follow the voice with the browser engine too; a chosen microphone that is gone records with the default one; the row keeps the microphone by name; a failed opening is retried at the next press; a draft changed meanwhile keeps the text at the present caret, a text for a conversation that is not open is kept for "insert here", and there is no model review of the text. Limits of one recording: 2 to 600 s |
| Core installer (`src/backend/core/externals`, `ctx.installer`): fixed plans started by id, `https` downloads with size and hash into `<harness home>/externals`, system packages through `pkexec` with an argument list. Voice `GET /voice/health` and `POST /voice/health/:id/fix`/`cancel` with rows `ffmpeg` and `for-os` | The FFmpeg install, the health rows and the self-install guidance of the DSH (`ffmpeg-ensure`, `self-install`). Not copied: the 60 second limit of `pkexec` (it counted the install), the command cut at spaces, the change of the global `PATH` |
| Core graphics drivers (`src/backend/core/gpu`, `ctx.gpu`): card detection, CUDA/Vulkan order, pack install with load check and fallback, missing system libraries; a consumer declares its packs and switch (voice is the only one, `/voice/gpu` unchanged) | DSH `tools/voice/host` (`gpu`, `gpu-packs`), moved out of the voice plugin so any plugin or model can use the graphics card |
| Voice engines: `POST /voice/transcriptions`, `resolver` of the chosen engine with the browser as its only substitute, one warm child process for Whisper or Parakeet, remote endpoint, for-os by file, `GET`/`POST`/`DELETE /voice/models` (the install takes `{ replace }`: other Whisper models removed once the new one is ready), `/voice/gpu`, the health rows of engines, model and card, `cutAtPauses`/`joinPieces`/`dropSilenceArtifact` run on the server | DSH `tools/voice/host` (`catalog`, `gpu`, `gpu-packs`, `native-child`, `sherpa`, `voice`), rewritten: downloads through the core installer with pinned hashes instead of npm dependencies; one process per dictation instead of one per transcription; Parakeet is an engine of its own in the list; there is no automatic mode: the user chooses one engine (for-os by default) and the browser takes its place, with the reason on screen, when it cannot be used (for-os also for a language it does not know); the recording is sent raw (`application/octet-stream`), not as base64 in JSON; for-os is cut too (30 seconds minus 1); no longest duration is a setting; the remote model keeps its own field; redirects are not followed. Not copied: user model folders, zips in the package, polish, meetings, speech |
| `@llmProvider({ id, models, … })` harness-module decorator scanned by loader v2 and registered on `LlmSelector` (plus the imperative `ctx.registerLlmProvider(...)` escape hatch) | Upstream hard-wires its provider set; the decaf seam exposes multi-provider/model support as a plugin contribution (plan §10.2). Provider ids extend the `LlmProvider`/`BaseLlmService.providerId` contract, `LlmSelector.providers()/models()/selectProvider()` lists and switches them, and the built-in `llm-provider` bundle ships an OpenAI-compatible provider as the first in-box example |
| LLM provider descriptors in the plugin contribution catalog (`llmProviders`: id, label, models, default model, provider settings fields) with API-key values resolved from env only | Gives the settings surface a plugin-driven provider/model list without persisting or logging secrets; the catalog is revisioned and unwinds on plugin disable like every other contribution (plan §10.2) |
| Explicit plugin loading modes (`PLUGINS__MODE=source\|npm\|auto`, source roots via `PLUGINS__SOURCE_ROOTS__<n>`, `npm run mmpm`) | Upstream assumes packages are installed in one module graph. The decaf port supports a plain checkout: `source` imports the built package from `plugins/<name>` in place, `npm` keeps the installed-module path, and `auto` prefers source when source roots exist. Creator mode is loading-mode independent (G-14; D5): the creator console and skills activate in `source`, `npm`, and `auto`, and only local `source` proposals are confined to configured creator source roots. Each plugin status reports its `loadingMode` (`PluginLoaderService.ts`, `bootstrap.ts`; reference: `workdocs/plugin-loading-modes.md`) |
| Generated per-plugin contribution catalogue (`GET /plugins/:id/detail` appends `## What this plugin adds` from the live catalog) plus the intent-level `workdocs/plugin-catalog.md` | Upstream's generated capability catalogs are replaced by live-registry reads. The detail route composes a surface-grouped catalogue from what the plugin currently registers, redacts and bounds every text field, and returns an empty catalogue when the plugin is disabled; package READMEs explain intent and must not duplicate the generated id list (`plugins.controller.ts`, contribution catalog; reference: `workdocs/plugin-catalog.md`) |
| Live workflow-run streaming, durable event replay, and cancellation (`src/backend/core/workflow/events.ts`; `WorkflowRunEvent`; `WorkflowService.listRunEvents`/`streamRun`/`liveRun`/`cancelRun`; `GET /workflows/runs/:runId/events`, `GET /workflows/runs/:runId/stream`, `POST /workflows/runs/:runId/cancel`) | The workflow editor/engine is a decaf-only surface with no upstream counterpart. Runs emit `workflow/*` events on the single `workflow/run` channel, persist each event append-only so a reconnecting client replays from a `seq` cursor without loss or duplication, and cancel cooperatively through an `AbortSignal` so the UI can stop a run deterministically instead of polling. The page follows a run through the `WorkflowRun` item of the updates entry (pieces are live events; a `changed()` reads the events after the last `seq`); the `/stream` route stays for programs outside |
| Remote control (`plugins/remote`, `@decaf-ts/harness-remote`, off by default; core `src/backend/server/remote/`): `RemoteEntry` (`harness-remote-entry`) is a second listener on `127.0.0.1`, open only while remote control is on; it judges `Host`/`Origin` (https only) at the door, marks the admitted visitor on the request headers by symbol (`remoteVisitorOf`) and forwards `/api/*` and upgrades in the same process. The default-deny policy over the one explicit list `src/shared/remote/device-routes.ts` is enforced at run time by `RemotePolicyGuard`, `PluginHttpRegistry`, `UpdatesDoor`, the updates entry and its subscriptions for server, generated and plugin routes (terminal routes and jobs only with "Terminal on devices"), and the runtime route inventory test asks every route of the running server. Conversation origin (`deviceOrigin`) is set once in `SessionLogService` from the request or parent lineage, and the mode ceiling uses the configured preset catalog. `ApprovalAccessService` takes a device decision as `via: "device"` with the device label; an approval of a non-ordinary management tool or a widening past the device ceiling waits for the person at the computer. `RemoteSettings` (`harness_remote_settings`, its `access` choice `full` by default or `limited`; the one owner `RemoteAccessService` carries it from load/save to the visitor admitted at the door and every guard asks it: full is the person at the computer on every route, topic, stream, terminal, approval and mode, limited keeps the S1 rules; a full device opens no `deviceOrigin` conversation and sees devices and Leave on the phone), `RemoteDevice` (`harness_remote_devices`, cookie `__Host-harness-device`, only its SHA-256 stored, 30 days, `enteredBy` owner/qr/pin), in-memory requests to enter (5 minutes TTL; 2 per address group and 10,000 in all, 12,000 request records, 5 drawn under Cloudflare with `waitingCount` and `requestsFull`; never evicted by age; one code per request shown on both screens, while under Cloudflare the panel hides it and asks for the phone-typed code, five wrong codes deny; address shown only when `tailscale whois` confirms it, never under Cloudflare; Tailscale identity headers for display), `RemoteCodesService` (`harness-remote-codes`): the one 120 s entry code kept as SHA-256 and taken before any await, the chosen 4 to 12 digit entry PIN as a scrypt hash (`v2:salt:hash`; an earlier 10-digit `10:` hash stays valid until changed, an 8-digit hash counts as off) in the vault (`remote.entry-pin`, with `remote-entry-pin` fallback when the vault refuses a dot), ten wrong tries in a row from everybody turning it off (stored as `pinWrongs` in the settings row) and the wrong tries (5 per confirmed address in 60 s, IPv6 by /48; 50 wrong PINs pause the PIN with a pause that doubles to 60 min for non-clean addresses, 191 wrong PINs in 60 s refuse every PIN, at most 5 pending address lookups), the sign-in entries `POST /sign-in/qr` and `POST /sign-in/pin` with the device label chosen from the user agent and the owner routes `POST`/`DELETE /remote/qr` and `PUT /remote/pin` (both secret answers `no-store`). `POST /remote/qr` checks the entry PIN before making the code while the confirmation PIN is off (same stored wrong-try count and ten-wrong turn-off; only the confirmation PIN is asked when both are on); the Tailscale way (`tailscale serve` foreground HTTPS, 443 then 8443, entry opened before the child starts, leftover child confirmed by owner marker and parent before it is ended; missing pieces with their instruction, sign-in link and command; `ways/install-commands.ts` with the one command table per system and `RemoteMissing.install`; `POST`/`DELETE /remote/install` installs what is missing only when the person asks and authorizes through the core installer's constant scripts (`pkexec` only where it exists; nothing of a request inside the script), the command is copied or opened typed in a terminal (`typed` input, never run) and the download link last; a confirmed change of way, tunnel or domain while on closes it and puts every device out), the sign-in page with no outside script/style, one-use code fragment cleared before posting, entry PIN field (4 to 12 digits) only while the PIN is on, and a Leave control, the session info line (`workspace.info.environment`, no `settingsKey`, `DcfHarnessRemoteInfoService` keeping state and questions across the box closing), and the settings layout `RemoteLayoutModel` with the QR and entry-PIN components, PIN dialog, update-source refresh, all settings controls and EN/PT. Entry answers always carry `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN` while same-origin previews stay allowed; the right QR code is judged by its hash before any lookup, and turning the entry PIN off kills it at once (memory, durable off marker, vault sentinel when the delete fails) and reports a vault failure as `RemotePinOffError`. The accepted address (way, tunnel, hostname) is stored with `open` in one serialized write; restore compares it before opening and retries failed or dead attempts with pauses from 1 s doubling to 5 min, reset only after the address stayed up 3 min; a refused 400 person start or a start while already on does not stop them, and a boot with a temporary address stored sweeps leftovers of every way; `open` stays true across a server close or a failed restore and only stop, a changed way/tunnel/domain or a person start clears it. Open answers and update pieces are judged again as they are sent, and the write of a device is decided once for each request and conversation. A downloaded cloudflared hash is trusted across way instances by path, sha-256 and size/mtime and checked again before each run; an unauthenticated `/api` request with an unfinished body closes after 3 s; HSTS is `max-age=31536000` without `includeSubDomains`. The Cloudflare named tunnel (`ways/CloudflareWay.ts`) runs pinned `cloudflared` 2026.12.2 (official sha-256/size, `ctx.installer` plan, `verify` chmod 0755, no macOS download), with the token in the vault (`remote.tunnel-token`, fallback `remote-tunnel-token`) given only as `TUNNEL_TOKEN`, inherited `TUNNEL_*` removed, an own `0600` `no-autoupdate` config, exact `tunnel --config <file> --no-autoupdate --protocol http2 --metrics 127.0.0.1:0 --grace-period 2s run`, ready on `Registered tunnel connection`, 30 s/early-end/taken-port handling, and a leftover child ended only with our owner marker and a dead parent. The temporary Cloudflare tunnel (`tunnel: "quick"`) runs the same pinned program with `--url http://127.0.0.1:<port>` and no token or domain, reads `https://<label>.trycloudflare.com` from its raw output box after both the address and `Registered tunnel connection`, refuses to start when the Node cannot take WebSocket, uses the configured port or `0` when taken, writes `open = false`, never restores, revokes every device of its host on stop, child end, plugin off or server stop, puts out `.trycloudflare.com` devices at startup, serves the page with `HARNESS_CONNECTION_TYPE = websocket` only for it, hides the public request code from `/remote/state`, and ends a leftover child by pid and start-time owner marker even under a session manager; the settings screen offers "Temporary address (no account)" and "My domain", hides domain, token and restore for quick, shows the extra notice, address Copy and QR; texts in EN/PT. `PUT /remote/tunnel-token`, `POST /remote/cloudflared` (202) and `DELETE /remote/cloudflared`; `state.tokenSaved` and `state.download` (version/source/bytes/state/progress/code) polled every 500 ms; `POST /remote/start` needs `{ accepted: true }` for Cloudflare; `restore` reopens the same way/tunnel/domain internally. Remote entry: a whole text, JSON or script answer of 1 KiB or more is sent with gzip (`src/backend/server/remote/compression.ts`); streams pass as they are. `npm run build:client` writes the built page into `build/client/browser` (ignored by git; production budget raised from 5.5 MB to 6 MB) | The owner's request for remote control as in the reference DSH, with its own way of reaching the server: the reference rewrites the request as local, which would lose who asks; here the entry listener and the visitor symbol keep the source and who asks, while the access choice decides whether the device acts as the person at the computer. Added: Tailscale as its own way with HTTPS; per-device rows put out alone or all; one-use QR of 120 s and 10-digit entry PIN off until asked (S2) instead of 4 digits; no local-network plain-HTTP way; Cloudflare own domain through the named tunnel (S3) and temporary address (S4); phone layout out of scope; the session info line (S5B) and entry code first / PIN off durable / frame headers (S2 review fixes) |
| Workspace-aware start dependency gate (`bin/check-decaf-packages.cjs`, `npm run check:deps` / `check:deps:strict`, run by `prestart`) | Upstream has no equivalent (its runtime is one package graph). The decaf harness ships plugin packages as npm workspaces and carries the optional `@decaf-ts/with-ai` devDependency, whose pinned `@decaf-ts/cli` depends on the previous decaf line, so a naive "one physical copy of every `@decaf-ts/*` package" scan aborts `npm run start` on a clean workspace install (a duplicate surfaces at boot as "Library already `@decaf-ts/<name>` registered with version ..."). Start mode allows this repository's own declared workspace links and ignores nested copies under the dev-only `@decaf-ts/cli` (never imported by the server); any other symlink or duplicate runtime copy still fails. Strict mode preserves the published-install zero-symlink gate and is meant for a tarball/consumer install, not this working tree |
| Root environment template (`.env.template`, `bin/init-env.mjs` / `npm run onboard`, `bin/patch-env.mjs` / `npm run patch-env`, generated `src/frontend/src/environments/environment.ts`) | Upstream configures its web client through its own build-time env pipeline. The decaf port keeps one `KEY=VALUE` template at the repository root with server and client defaults; `npm run onboard` writes the gitignored `.env.local` (prompting only the `# --- Required` provider API key and generating `openssl rand -hex 32` secrets), and the generator, run by `npm start` through `bin/ng-serve.mjs` (with `.env.local` or the `--env <name>` file), writes the tracked `Environment`. `resolveHarnessApiBase` consumes it with the precedence global `HARNESS_API_BASE_URL` override > generated `api` values > loopback default, and `applyEnvironmentToGlobals` publishes the remaining client values as browser globals before bootstrap. `npm run onboard` overwrites an existing `.env.local` only with `--force` or a confirmed TTY answer (exit `2` otherwise), and `bin/ng-serve.mjs` resolves both dev ports before boot: a free port is used, a process started from this repository is restarted on it, and a foreign holder moves the service to the next free port within 20 (the resolved API port reaches the generated `Environment` and the API child, a moved web port becomes `ng serve --port`, and no free port exits `3`); it then opens the frontend in the first Chrome binary on `PATH` three seconds after start unless `HARNESS__OPEN_BROWSER` is `false` or `0` |

| CLI providers (`plugins/providers/src/cli`, `/cli` routes, the tab "CLIs" of the providers settings): one contract (`CliDriver`) and one entry (`CliService`), today only Claude Code; profiles of the user's logins, models and quota of a CLI, a conversation that keeps one process open, and the program running in the permission mode of the chat; `GET /usage/accounts` lists a CLI that is on | The CLI providers of the owner's DSH (`providers/cli/`) are ported to `plugins/providers/src/cli`, reorganised around one contract (`CliDriver`) and one entry (`CliService`); today only Claude Code. The turn (`drivers/claude-sdk.ts`, `prompt.ts`) is ported; the program runs in the permission mode of the chat (`plugins/providers/src/cli/backend/permission.ts`); the harness decides each tool in `ask` and `read-only`, and always refuses a file write to its data folder. Added: a process kept open for each conversation. A CLI receives the person's newest message and its earlier transcript without harness-only marks (`skill-catalog-*`, `skill-invoke-*`, `agent-call-*`); the agent text travels apart as `agentInstructions` and the driver appends it; `projectInstructions: false` sets `claudeMdExcludes` so `CLAUDE.md`, `AGENTS.md`, their `.claude` copies and the rules stay out while project settings, permission rules and hooks stay loaded, and a driver that does not declare `honorsProjectInstructions` is refused instead of silently loading them. Not ported: the copy of the login of the computer, the session registry in the settings (a table replaces it). Core: `LlmRoutingService.executeWithFallback` takes an optional `reserves` list in place of the role chain and stops at an error marked `noFallback`. A Claude CLI conversation receives the tools of the team (`task_*`, and `skill` of phases) through an in-process MCP server `harness_team` (`hostTools` of the provider descriptor, `providerHostTools`/`coreProviderHostTools`); the name `harness_team` is reserved; a reviewer is decided by `TaskFlowService.reviewDenial` in `CliGate` and reads only |
| First-run onboarding (`/onboarding`, `plugins/core/src/ui/components/onboarding`, `plugins/core/src/ui/onboarding`): the core plugin (`CorePlugin`, `plugins/core/src/ui/plugin.ts`) owns the window over the library `ngx-decaf-crud-wizard` (`theme`, `locale` `onboarding.wizard`, `handlers.pageChange`, projected `[wizardActions]`, `FormArray` of empty groups); the steps come from the panel slot `onboarding.step` by `order` (the plugin mechanism still names no slot); a step's `OnboardingStepHooks` (`complete`, `action`, `status`, `leave`, `closed`) run in the injector of its plugin through a host component. `decaf.plugin.onboarding` of each manifest lists the plugin in the plugins step (12 information-only, 8 optional, 3 ticked); `DcfHarnessOnboardingPluginsService` turns on and off only what differs, one at a time, and lives in `OnboardingStepScope` of the core plugin injector (loaded lazily with its component, disposed when the plugin is off); a slow first start whose general settings answer after the time limit still opens while Home is untouched (never for `done`). `GeneralSettings.onboarding` stores progress (`""`, `"done"` or a panel id `/^[a-z][a-z0-9.-]{0,63}$/`). Upstream has no first-run window | A fresh install has no provider and nothing leads to Settings; the window ends in the chat with a default provider, plugins and a workspace. Slices S2 (provider step) and S3 (workspace step) add their own steps to the same slot; `DcfHarnessOnboardingService` owns the first start: the guard of Home opens the window when the progress is empty and no provider is listed (asked once per page load) or names a step, only while a `required` step is registered, and `done` opens Home asking for no provider; the window's `begin()` decides first run or reopened (a reopened window starts at step 1, keeps `done`, stores nothing and offers Back to Settings in the row First-run setup of Settings > General), stores the opening step id before a step acts, each next id on Next and `done` before leaving; Home decides as soon as the general settings answer (`done` first, time limit Home), each opening has a number, leaving uses `replaceUrl` and a cached window restarts on return, a 403 never holds the person; the window is always dark, with no theme selector, and the application default theme is dark (`DEFAULT_THEME_MODE` passed to `provideDecafDarkMode`, dark first paint reading the stored choice), holding when the system changes; `color-scheme` follows the palette class on the root |
| First-run onboarding, step 1 (`plugins/providers/src/ui/components/onboarding`, `plugins/providers/src/ui/services/onboarding.service.ts`, panel `providers.onboarding`, order 10, `props.required: true`): the default provider — Claude Code when installed and signed in, or a provider with a key tested and set as default; rules in `DcfHarnessProvidersOnboardingService`, content in `src/ui/components/onboarding`. `ProviderModelsResult` carries `status` and `timedOut` (mapping the upstream reason of a listing); `cliProviderId` moved from `src/cli/backend/provider-id.ts` to `src/cli/shared/provider-id.ts` so the screen builds the same provider id as the server | Upstream has no first-run window; the provider step reuses the provider test and the CLI seam; the model answers with the form values (`POST /providers/test-model`) before anything is stored, a refused model stores nothing, an existing provider keeps its model records (shared `mergeProviderModels`/`withChosenModel`), a slow list never overwrites typed fields and a failed list is told; the step service lives in `OnboardingStepScope` of the providers plugin injector (lazy with its component, disposed when the plugin is off, one `off` request) |
| First-run onboarding, steps 2 and 3: the core general-settings step (`plugins/core/src/ui/components/onboarding-settings`, `plugins/core/src/ui/onboarding/onboarding-settings.service.ts`, panel `core.onboarding-settings`, order 25) owns the work folder field (typed only, through the shared core folder field; `WorkspaceSettings.workFolder` default `workdocs/ai`), the global folder row and the approval mode (stored in `sessionPermission`, default `edits`), saving both on Next; the workspaces plugin's first-workspace step (`plugins/workspaces/src/ui/components/onboarding`, `plugins/workspaces/src/ui/services/onboarding.service.ts`, panel `workspaces.onboarding`, order 30, `props.skippable: true`) holds the folder and the name (follows the folder until the person types one), creates the workspace (`POST /workspaces`; a folder that is already a workspace gives that one), refreshes the workspace list of the page and leaves for `/workspace/<id>`; 403, 400 and any other failure keep the typed values and show their text under the folder field; `leave()` gives `/workspace/<id>` after a create, otherwise the workspace in use or `/home`. `plugins/core/src/ui/components/folder-browser/` (`ngx-decaf-harness-folder-browser`) is the shared server-side folder browser; `plugins/core/src/ui/components/folder-field/` (`ngx-decaf-harness-folder-field`) is the shared folder field (typed path or browser, value in/out, form field) used by the workspace step, the new-workspace dialog, the global folder row (both layouts) and the work folder field; `OnboardingStepState` and `onboardingFailedError` live once in `plugins/core/src/ui/onboarding/step-state.ts` | Upstream has no first-run window; the workspace step reuses the core folder field and browser, which list the nearest existing folder when a chosen path does not exist; the step reads stored values at each opening and drops answers of an earlier one, in `OnboardingStepScope` of the workspaces plugin injector; the suggested name takes Windows and POSIX paths; the core never imports the workspaces plugin |
| The global folder of the harness (`HARNESS__HOME`) has one owner at start (`src/backend/core/home/locations.ts` and `harnessHome.ts`): env (created at start when missing; stops only when it cannot be created or is not a folder) > stored record in `$XDG_CONFIG_HOME/decaf-harness/home.json` (record version 2; `lastError.code`, `history`, `checks`, `staging`) > `~/.decaf-harness`; one lock beside the record and a lease per live server; a choice is copied to a record-named staging folder, verified, recorded ready and switched; an unusable record or missing folder stops the start with a message naming the file or folder and the two ways out; the config folder, active, pending and earlier folders are protected places; going back to an earlier folder sets its old content aside as `<folder>.previous-<date>`; `GET`/`PUT /harness-home` (the PUT asks the approval check of a widening); the row `ngx-decaf-harness-home-row` is shared by the core general-settings step and Settings > General and uses the shared folder field for its path. Every reader uses `resolveHarnessHome()` or the owner's `ctx.harnessHome` (plugins: CLI profiles, files extras, gen-ui engines, creator console), enforced by a structure test. `WorkspaceSettings.workFolder` reaches the prompt (`harness:workspace` section) and the `project` skill roots of the server workspace root and its `.git` project root through `src/backend/core/workspace/workFolder.ts`, the same scope as `.harness/skills`; the folder is created only on the first write | Upstream keeps one fixed harness home and has no work folder of the AI; the choice lives outside the folder so a half-copied folder never loses the key or plugins, and the desktop app passes its own default folder and record as start options. Repository development scripts (`bin/dev-home.cjs`: `npm start`, `start:creator`, `mmpm`, `cli`) set `HARNESS__DEFAULT_HOME` to `<home>/.decaf-harness-dev` when neither the process environment nor the selected env file sets it, so the folder stays editable (the record folder is the default folder's name without a leading dot: `decaf-harness-dev` beside `decaf-harness`; `HARNESS__HOME` from the person or env file still wins and locks the folder); the installed `bin/harness.cjs` and `bin/server.cjs` keep `~/.decaf-harness` |
| Each model call is saved (`harness_cost_rows`, id of the session event) and read by local day at `GET /ai/cost/days`; the cached tokens of an `openai-completions` answer are no longer counted in the input | The history survives a restart, and the cost is right |
| Provider account answers (`plugins/providers/src/backend/services/account-answers.ts`: in-flight join, five minutes, last good answer, wait of `retry-after`), asked by another plugin through `ProvidersService.accounts()` and `queryAccount()`, which never hand over the key | The usage tracker of the subscription pool of the owner's DSH; its routing part (`quotaFor`, urgency) was left out |
| Usage and budgets (spec `usage-budgets`; `src/backend/server/services/{BudgetService,BudgetGate,BudgetWatch,CostReportService}.ts`, `src/backend/core/cost/{spent,CostRow}.ts`, `plugins/usage`; routes `PUT /ai/budget`, `GET /ai/budgets`, `GET /ai/cost/{names,sessions,agents,statement,estimate}`): six limits (installation, project, provider, agent, task, run): the layer limits count the present local month in the layer currency plus the day limit of the layer, a task's caps count the task and its subtree over their whole life (USD or tokens), and a run cap counts the calls of the run whatever the day; alert and end told once and remembered; `onCap` stop or ask; `askAbove` above the next-call estimate; the cheaper reserve from the alert; who changed a limit (`harness_changes`); the Usage tabs Overview, Conversations, Agents, Budgets and Statement with the change window and the export of the statement; the estimate of the next message and of what is left of a task | Not there: an alert by e-mail (the program sends no mail and has no address of the person; it tells in the page), requests per minute of a provider (no provider account that is read today gives it), a limit for one folder (the folder belongs to a project, which has one; "workspace" in the base is the whole installation) |
| Usage plugin (`@decaf-ts/harness-usage`, default **on**): the Usage & Cost screens and their widgets, and `GET /usage/accounts` with one reader by host | The account readers of `tools/usage/host/accounts/adapters/` (Z.ai plan, DeepSeek, OpenRouter, Moonshot, Kimi coding, OpenCode Go, Ollama Cloud, OrcaRouter) and `computeAccountAlert` are `plugins/usage/src/backend/readers/` and `UsageAccountsService.ts`. A missing number is `unreadable` instead of 0. MiniMax, New API, Sub2API, the general reader and the subscription profiles were not ported |
| Board page and orchestration (`/orchestration/:workspaceId`, `plugins/board/src/ui/components/{orchestration,new-task}`, `@decaf-ts/harness-board` default **on**, not locked; update item `Board`, id `all`, `src/backend/server/updates/BoardSource.ts`): the board on a page of its own, scoped by workspace or whole project, reading again when a task changes (no timer), and a task created in a small window with title, description, acceptance criteria and agent; the bar draws the title, scope chip, browser-only agent and source filters (all, no agent, each profile/source in use, reset to all when an option leaves), the cost of today (today's rows of the tasks on the board, one amount per currency joined by ` · `, unknown price named, `0` when nothing was spent), one Sync button per source and New task; the card uses the kit badges (priority, source when not local, one state badge — waiting or status — and cost), `ngx-decaf-progress` for the subtask bar, and the clear-filters state, failure alert and action alert are of the kit; `DEVICE_UPDATE_SOURCES` admits `Board` so a limited device follows it read-only | The board screens had no address and no updates; the page lives in the board plugin, the task store and its notifications stay in core (`TaskService.onChange`), and the workspace scope was added to the task, board and graph queries |
| Task store, one owner (`src/backend/core/task/TaskService.ts`, `TaskRoutingService.ts`, `models.ts`, `types.ts`, `src/backend/server/controllers/tasks.controller.ts`, `src/shared/remote/device-routes.ts`): every change of a task runs one at a time and adds 1 to `revision` (`expectedRevision` mismatch 409; 20 concurrent changes of different fields kept), `transition` obeys `ALLOWED_TRANSITIONS`, `settle` obeys `PROGRAM_TRANSITIONS` (`backlog`→`in_progress`, `in_review`→`todo`, `in_progress`→`done` only for kind `consult`, the same status again), `claim`/`release` guard one holder, `blocked` needs `waiting.who` (400) and a person's move names `person`, leaving `blocked`/`in_review` clears `waiting` and `done`/`cancelled` clear `holder` and `waiting`, an older row reads as kind `work`, revision 0 and empty lists without a write; `TaskMessage` (`harness_task_messages`, no generated route) is the thread (`say`, `closeQuestion` 409 after an answer, `thread` ordered by `createdAt` then `id`), `GET /tasks/:id/thread` and `POST /tasks/:id/message` (1 to 20000 characters); `TaskRoutingService.routeToAgent` runs one agent route at a time for each task, and board intake leaves a task's title when the item has none | the task store had no revision, no holder, no program-owned fields or thread, two requests at once started two runs of one task, and intake could undo a title changed at the same time; the work was done in core with no queue library and no second model for an existing record |
| Main conversation of an agent (`Session.agentMain`, `SessionsApiService.openAgentConversation`/`agentConversations`, `GET`/`POST /agent-conversations`, `agentActivity` of `src/backend/core/task/agentActivity.ts`, update item `AgentConversations` in `AgentConversationSource.ts`; `AgentProfileService.useOpenWork` refuses deleting an agent with open tasks) | `agents-talk` slice 1: one main conversation per agent and workspace, opened once, following the agent present revision, listed apart in `SessionListPage.agents`, and told to pages without a timer |
| Agents in the side menu (section "Agents" of plugins/workspaces/src/ui/components/pinned, talk menu and approval question in the list store, agent state mark in plugins/workspaces/src/ui/components/row, modelSeat of plugins/chat chat host, Talk in plugins/agents pane) | agents-talk slice 2: criteria 11-18 drawn with existing components; model selector disabled when the open session has agentProfileId |

Deliberate self-build parity gaps recorded with the self-management work
(SAA-2097): upstream `plugin-market` discovery is **not** implemented — market
or registry browsing needs an explicit user decision before any such surface
ships; the dynamic vm-based plugin runner stays **dropped** for security (§1
isolated-realms row — bundles run in-process, so remote code activation is a
trust decision gated by the tool guard, not sandboxed); plugin configuration
cards are schema-projected read-only renderings of the decorated models
(`ngx-decaf-model-renderer`) while the `PUT …/settings` routes exist — no UI
write-back or revision-conflict handling is wired yet; upstream's generated
capability catalogs (tool/config catalog generators) are replaced by live reads
(`harness_inspect`, `GET /skills`); upstream skill-source pinning connectors are
replaced by static vendoring plus `skills-lock.json` (workflow skills); upstream
`skill/tool-workspace-dependencies` (desktop runtime payload query) and the
desktop self-updater remain dropped (§3 and the §4.1 terminal row).

### Side panel plugin (`@decaf-ts/harness-side-panel`)

`plugins/side-panel` is the only side panel of the application, on and locked
(`DEFAULT_ENABLED_PLUGINS` and `LOCKED_PLUGINS`): the component
(`ngx-decaf-harness-side-panel-tabs`, `DcfHarnessSidePanelTabsComponent`), its theme, specs and
README, the state service (`DcfHarnessSidePanelStateService`), the registry and the split tree.
The side panel owns its UI under `plugins/side-panel/src/ui`.

What differs from the source:

- the page gives session, workspace and folder through `registerRightPanelPage(page: RightPanelPage)`
  in `registry.ts` (door 1); the state service and the component no longer read `WorkspaceService`;
  the last page registered is on screen, and a hidden tab keeps its own workspace and folder. The
  Workspaces plugin registers the Workspace page in its `start()`, built by the first reading;
- the tab menu is the shared `ngx-decaf-harness-menu` (`DcfHarnessMenuComponent`), not one written by
  hand; its rows are the plugin's `tabActions`, then Close, Close others (`disabled` with one tab of
  the pane) and Close all;
- `lazy-component` and `plugin-activity` live in `plugins/core/src/ui/plugin/` and `leave-workspace.guard`
  in `plugins/workspaces/src/ui/services/`, exported by `@decaf-ts/harness-workspaces/ui/shell`; the empty-state stub and the removal of
  the old storage key are not copied. The two Sites and Side conversation cards show the library's
  empty state;
- three settings in `SidePanelSettings` (table `harness_side_panel_settings`, section
  `side-panel.settings`, order 55) served at `GET` and `PUT /side-panel/settings`: `closedTabs` (0 to
  50, 8), `openInNewConversation` (off) and `closeWithLastTab` (on); the defaults keep today's
  behaviour;
- The plugins and the application take `/ui/shell`, and the Workspace page model mounts the component
  from `/ui`.

| Agent roster runtime (`src/shared/agents/`, `src/backend/core/studio/AgentProfileService.ts`, `plugins/agents` (`@decaf-ts/harness-agents`, id `agents`, on and locked; old name `@decaf-ts/harness-studio-agents` read through `RENAMED_PLUGINS`)): one shared `AgentProfile` with the fields of door 1 (role, department, hidden avatar, persona and notes, three provider/model pairs, reply style, reasoning effort, output limit, tools mode and skills, approval mode, memory/project-instructions switches), limits table and pure fill/system-text/call-name helpers; `runtimeOf(id, revision?, placeInstructions?)` answers the published version or draft with the default route of the application; content-based `publish` (409 when nothing that runs changed) and `restore`; `remove` refuses 409 while `harness-agent-hierarchies` lists the agent and removes its versions; serialized edits of one agent; `testBench` tests the draft with the whole system text, its own pair and the reserves through the routing chain; `AgentsController` in the plugin behind the plugin route auth and the one device route list (`tools`, `settings` and `restore` stay outside the list), wide approval modes decided by `PermissionPresetService` (device ceiling `403`, human check `401`); `AgentsSettings` (`harness_agents_settings`) at `GET`/`PUT /agents/settings` (`400` over the bounds or the operator ceiling; `GET` answers the effective value, never above the ceiling of the operator), handed at the start and after every save to `AgenticRunService.initialize` and `AgentProfileService.configureTestBenchLimits`; the approval modes, the delegation tool prefixes and the bounds, defaults and operator ceilings of the settings have one home in `src/shared/agents`, defined in `harness-plugin-sdk/src/shared/agents.ts`. UI: `@panel agents.settings` (`AGENTS_TRANSPORT`, `DcfHarnessAgentsService` root) with three tabs: Agents (`AgentsLayoutModel`: heading + `list` (initials, name, state with a dot and its words, department headings, search) + `pane` parts `header`/`body` (header with the state sentence or saving notice, Publish, Test and the menu, and the notices under it: save error with Retry, action error and approval question; body as one column without cards: instruments through the shared `ngx-decaf-harness-text-editor` with Edit and Preview, then model, what it may use and identity; the list grid collapses to its first child for the empty, loading and failed states) + `create`; windows over the pane `reserves`, `notes` (Markdown text editors), `picker` (fixed-height list, tick at the right edge, "Every tool" hides list and search), `versions` (xlarge, two columns scroll alone, inline text diff of `artifact-diff`, Restore off when the version equals the screen), `bench`, all through `DcfHarnessModalComponent`, whole-window PATCH via `state.save`, discard via `presentModalConfirm`, focus starts in the first field and returns to the opener), Teams (`AgentsTeamLayoutModel` → `components/teams`: `list`, `pane`, one editable `graph` from `helpers/tree.ts`, `new-team` window, one root `DcfHarnessAgentsTeamsService`; hierarchies CRUD, nodes, reorder, resolve through `AGENTS_TRANSPORT`, 422 issues as an alert under the header, chosen place facts from `resolveHierarchy` matched by node id, success only to `role="status"`), and Limits (`AgentsLimitsModel`: `DcfHarnessSettingsGroupComponent` with `AgentsSettingsHandler` over `ngx-decaf-crud-form` of `AgentsSettings`, cards "Team run", "Test" and "Tasks of a team", no required mark); texts `agents.*` from `plugins/agents/src/ui/i18n`, the screens live in the plugin and no screen stays in `src/ui`. The team run screen is mounted at `/studio/team-run` by `TeamRunPage` (`@uislot(DcfHarnessAgentsRunComponent)`, no guard; the one application import allowed by `plugin-list`), draws its own title line, the request card (main agent, workspace, request, state with tokens, Stop while running, Run), the alerts, the waiting approvals with "Open conversation", the empty card before the first run and after it the agents by level and the conversation of the chosen one (separated by lines, who spoke in muted text, tool input in a code box), runs the team of the address with its root and the workspace chosen, follows by `HARNESS_PAGE_UPDATES`, asks the PIN/credential on a wide `401`, and the run answer carries `hierarchyName`; texts `agents.tree.*`/`agents.run.*` replaced the application `harness.studio.*` block, which is gone. Screen side (`plugins/chat/src/ui`: `HARNESS_CHAT_AGENTS` in `tokens/agent-mentions.tokens.ts`, `at-file.controller.ts`, `at-file-picker/`, `composer/`, `reference-text/`, `tool/`; bound by `AgentsPlugin.start()` in `plugins/agents/src/ui/plugin.ts` through `transport/chat-agents.ts`, refreshed on menu open and by `DcfHarnessAgentsService` after create/name-or-description edit/restore/remove): the @ menu shows callable agents above files in `role="group"` sections with headings Agents/Files, agent rows with initials/name/description filtered by typed text; the active row is the best name match across files and agents (exact, prefix, inside; file wins a tie; description only filters; the person's row follows the list; with only @ typed the first row of the agents group is active), Enter and Tab wait for loading files unless the person moved to an agent, and a failed list is asked again only when the menu opens; picking writes `@agent:<call name>`; with no agents or a failed list the menu is files-only and with Files off agents stay; pasted `@agent:` is always marked and stays plain whatever precedes it, and a pasted address gets no marker; the shared `src/shared/agents` rule finds `@agent:` calls wherever the server calls them (parentheses, quotes, bold, apostrophe) and marks known agents in draft and message with the agent display name (`data-reference-kind="agent"`), unknown/deleted stay raw; `subagent_spawn` rows take the agent name from the tool result or while running from its `agent` argument through the same source; the Agents group is hidden when the selected model's provider has `ownTools: true` (`GET /ai/providers`; no new field) | Upstream agent profiles have no effect (provider ignored, published versions unread, empty model frozen at creation); the port makes the stored record the one source of what runs |
| Agent runtime callers (`AgentLoopService`, `SessionLogService`, `ToolRegistry`, `SkillCatalogPublisher`, `AgenticRunService`, `WorkflowService`/`executor`, `TaskRoutingService`, `AgentHierarchyService`): `Session.agentProfileId`/`agentRevision` keep whose conversation it is; the loop resolves `runtimeOfSession` once at the start of a turn, works out the tool list once for the prompt and `ConcurrencyLimits.toolNames`, applies the approval mode before the first turn (`PermissionPresetService.startAgent`; a fork or rewind starts from the mode of its source), refuses a narrowed agent on a provider with `ownTools: true` (and skips such a reserve), and carries `useMemory` to `agent/pre-step`; the skill catalogue, the `skill` tool and `/name` share `chosenSkills`; team, workflow and task resolve versions at run start and keep them to the end (`runtimeForRun`, `WorkflowRun.agents`), also for an agent never published; output ceilings have one reader (`agentOutputLimit`/`agentOutputTokensCeiling`) | Upstream has no agent roster, and each caller reading profiles separately left provider, reserves, versions, tools, skills, mode and memory without effect |
| Team rules and defaults (`src/backend/core/hierarchy/`, `harness-plugin-sdk/src/shared/agents.ts`, `plugins/agents`): `AgentHierarchy` carries `reviewerAgentId`, `approveSubtasks`, `approveMain`, `reviewRounds`, `tasksAtOnce`, `delivery`, `rules`, `reviewCriteria`, `unlimitedReview`, `phases` and `leadCheckMinutes`; `AgentHierarchyNode` carries `reviewerAgentId` and `onFailure`; `AgentHierarchyService.rulesOf` resolves the tree once and fills absent fields with the defaults of `AgentsSettings` (`configureTeamDefaults`), place rules winning over team rules, a team reviewer never reviewing its own work, `reviewRounds` as `Infinity` under `unlimitedReview`, and `positionOf`/`phasesOf` over `TEAM_PHASES`/`TEAM_ROLE_PHASES`; the settings row gains `worktrees`, `tasksAtOnce`, `reviewRounds`, `talk`, `checkMinutes`, `stallMinutes` and `protectedBranches` in `AGENTS_SETTINGS_LIMITS`/`AGENTS_SETTINGS_CHOICES` plus the three instruction templates `leadInstructions`, `workerInstructions` and `reviewerInstructions` (a blank or default template stores the empty text), drawn in the Limits card "Tasks of a team" and in the new tab Instructions with a Restore default button (`restoreValue` of the settings item); the team form saves the rules of the team and of each place, its criteria, unlimited review, lead check and the seven phases with their instructions and skills, clearing a field with `null`; a team reviewer or a place reviewer is not deleted | Upstream teams have no review, approval, delivery, rules, criteria, phases or instructions, and the settings held only the run and test limits; doors 6 of spec `teams` |
| Project instructions switch (`AgentLoopService`, `context/wiring.ts`, `SessionInfoService`): when the agent of a conversation has `projectInstructions: false`, the assembly context carries it, the instruction section gives no text (every instruction file, the user's included, is left out), and the session info box lists no file; every other conversation keeps its instructions | The door 1 switch had no effect on the prompt or the session info box |
| Calling an agent from a conversation (`AgentCallService` `harness-agent-calls`, `SubagentService`, `subagent.delegate.tool.ts`, `subagent.shared.ts`, `AgentProfileService.onChange`): `@agent:<call name>` in a person message appends one durable `developer/message` with `source: { kind: "agent", name, agentProfileId }` pointing the model at `subagent_spawn` with that `agent`, once per input and never in a delegated conversation; the tool schema lists at most 50 described agents in call-name order, sanitized to one line without template braces, refreshes when profiles change, accepts optional `agent`, refuses `model`/`systemPrompt`/`maxDepth`, names existing agents on unknown names, and a called agent cannot call another; `SubagentStartRequest.agentProfileId` uses `runtimeForRun`, marks the child session with profile id/revision, titles it with the agent name, stores its mode narrowed to its parent and device ceiling through `PermissionPresetService.startAgent`, and leaves text/model/reserves/effort/limits/tools/skills/memory to the loop; a failed establishment removes the child; a called agent has no step cap of its own (an explicit `maxSteps` stays the per-turn limit); `subagent_fork` takes no agent; `SubagentStartRequest.onStarted` fires in `SubagentService.start` after the child is active and `notifyChange` ran, before its turn; with `TaskFlowDependencies.consults` (web surface and `options.listens !== false`) `subagent_spawn` with an agent calls `TaskFlowService.consult`, answers at once with `{ asked, taskId, note }` and meta, and the answer wakes the conversation with source `{ kind: "consult", taskId }`; without it the call blocks as before | Upstream has no agent call by name, and a profile cannot be delegated from an ordinary conversation or resumed with its frozen version |

## 4.1 Third-party plugin ports

Third-party plugins are vendored under `upstream/plugins/` (reference-only;
pins in `UPSTREAM_REFS.md`) and ported, one audit gate at a time, to
harness-internal packages under `plugins/<name>/`. The audit verdict for each
plugin defines the required surface; the port is named after the plugin and
loaded by `PluginLoaderService`. Inventory: `terminal`, `workflow`, `files`,
`gen-ui`, `memory`, and `modlens` are ported below; the first-party
`document`/`office` capability is not a third-party plugin and is mapped in §2
(`plugins/office`); `sidebar` is vendored but **NOT ported** — its capability is a client workbench UI (a per-conversation
side column of file tree, editor, workspace changes, tasks, and side chat)
absorbed by the harness client shell (`src/frontend/`), so nothing in
`plugins/` ports it.

### browser (`@decaf-ts/harness-browser`)

- Package `@decaf-ts/harness-browser`; v2 manifest
  `decaf.plugin = { apiVersion: 2, id: "browser", entry: "./dist/index.js" }` with
  capabilities `panels`, `models`, `tools`, `services`, `controllers`, `events`: shared
  contracts (`src/shared`), the server side (`src/backend`) and the right-sidebar panel
  (`plugins/browser/src/ui`).
- Backend map (`plugins/browser/src/backend`; every key and default is in
  `plugins/browser/README.md`):

  | decaf | Change from the source |
  | --- | --- |
  | `browser/**` | `puppeteer-core` replaced by `playwright-core` behind `IBrowserDriver` |
  | `cdp/**`, `dom/**` | ported; record/replay, statistics and debug dumps dropped |
  | `tools/**` | the 16 tools, the `tool:dcf-browser` prompt section and the approval rule through `requiresApprovalFor` |
  | `memory/**`, `BrowserRecallService` | `browser_recall` reads `tool/result` events; the unused `facts` records are dropped |
  | `screencast/**`, `BrowserViewRegistryService` | implements `IBrowserViewSource`, the seam a later carrier replaces |
  | `platform.ts`, `ChromeResolverService` | order decided by the owner: `BROWSER__EXECUTABLE_PATH`, `externals`, `chromePath`, `CHROME_PATH`, Google Chrome, Chromium, Microsoft Edge, Playwright cache; a candidate must launch |
  | `install/**`, `BrowserInstallService` | `@puppeteer/browsers` replaced by the `playwright-core` CLI; portable build under `<externals>/chromium/<platform>-<arch>/<version>/` |
  | `shared/models/BrowserSettings.ts` | a `harness_browser_settings` row through `ModelService` instead of a JSON file |
  | `ui/helpers/inspect-picks.ts`, composer references and chip | the chip sits above the plain-textarea composer and its block is appended to the sent message |
  | `ui/transport/settings-client.ts` | "Show browser window" reads and writes `/browser/settings` |
  | `BrowserRuntimeService`, `BrowserTabService` | a session owns its browser until its tab is closed, it is archived or the server stops; open tabs are stored and come back stopped after a restart; one limit of 32 tabs, least recently used first |

- Attribution of the code that derives from `dsh-browser-use` (MIT): `plugins/browser/NOTICE`.
- Added: `POST`/`DELETE /browser/chrome/install`, `GET /browser/chrome/install` (the present state
  in JSON) and the download screen of the panel, the
  Linux system-libraries step through `pkexec` with the manual command as fallback, and the
  `BROWSER__*` environment group (`BROWSER__EXTERNALS_DIR`, `BROWSER__INSTALL_TIMEOUT_MS`,
  `BROWSER__INSTALL_MAX_BYTES` and the others).
- Viewer transport: the `BrowserView` updates item (item: JSON `[viewId, sessionId]`; pieces are the
  server-paced base64 frames and the view events) and the commands
  `POST /browser/view/:viewId/:command` replace the WebSocket of the source (client ack dropped);
  the old `GET /browser/view/:viewId/stream` is gone. The install progress is the `BrowserInstall`
  item `all`. `BrowserPlugin` declares `WEBSOCKET`, `own: true`, so these items have a connection of
  their own outside the browser's six. The harness port a view may not open now comes from each
  command's request (`setHarnessPort` before the command is looked at); a command with no port
  refuses every loopback address as the harness.
- Frontend wiring: `BrowserPlugin` (`plugins/browser/src/ui/plugin.ts`) declares the `browser.panel` tab (`@panel`, order
  100) and the settings section of `BrowserSettings`, listed by the server catalogue; `browser.*` texts live in
  `plugins/browser/src/ui/i18n/`; `GET`/`PUT /browser/settings` (`BrowserSettingsController`) answer with the plugin off.
- Deferred: the Tauri native child-webview carrier
  (`workdocs/ai/artifacts/TICKET-18-12-2026-02-browser-tauri-native-webview-carrier-def.md`).
- Dropped: sandboxed iframe backend and `/browser/probe`, Cordis `browserUse` fiber registry
  (harness capability claim), the context surface rewriting and its compaction pricing (decaf
  derives the turns from the append-only log), image parts in tool results (saved as files), and
  the legacy session translation of `host-compat.ts`.
- Upstream `upstream/deepseek` has no browser plugin.

### terminal (`@decaf-ts/harness-terminal`) — dsh-tui 0.20.2

- Audit: `SAA-1886`, verdict **CLEAN**, commit `0caaae2c`; capability-surface
  port only. Re-pinned 2026-12-05 (`SAA-2469`) to `4c1ecee7` (`0.20.2`; 72
  commits past the previous `f3f7e7ce` pin); see §7 — the delta is dropped Ink
  UI/host-integration work plus a status-bar `cacheScope` setting and
  question-wait notices, so the ported capability surface is unchanged.
- Source: `plugins/terminal/`; package `@decaf-ts/harness-terminal`; v2 manifest
  `decaf.plugin = { apiVersion: 2, id: "terminal", entry: "./lib/esm/index.js" }`
  with capabilities `panels`, `models`, `tools`, `services`, `controllers`,
  `events`. Layout is `shared/` (persisted `TerminalInteraction`, decorated
  `TerminalSettings`, bundle contracts, PTY frames and `TerminalPtyTransport`,
  defaults, errors), `backend/` (interaction, approval, surface and PTY
  services, `terminal_*` tools, controller, server config, bundle) and `ui/` (the Angular
  terminal, its transport and the client model exports). `src/index.ts` is the only
  root file: there are no re-export shims, and `./bundle` maps to `backend/bundle`.
  `dependencies` holds only what `shared/` imports; backend-only and ui-only
  packages, `@xterm/xterm` and `@xterm/addon-fit` included, are optional peers.
- Contribution: the `@panel({ id: "terminal.settings", slot: "sidebar", … })`
  decorator on `TerminalSettings` replaces manual UI registration and the loader
  v2 entry scan publishes it to the server contribution catalog; the settings page takes its title and order from it.
  `DEFAULT_TERMINAL_SETTINGS` (`plugins/terminal/src/shared/settings.ts`) holds every default of the row; the `TERMINAL__*` settings
  values only fill the first row, and `TERMINAL__SURFACE__ENABLED` also decides at each start whether the routes exist, `/terminal/settings` excepted. The persisted model, approval handler, controller and update source (`TerminalSource`, the
  `Terminal` updates item) remain imperative registrations in the `terminalBundle` escape hatch.
- Side menu file tree: `FilesSidebarPanel` (slot `workspace.sidebar.view`) puts the Files tree, the same component with `treeOnly`, in place of the Sessions section of the Workspace side menu; a file opens in the right panel.
- Workspace bottom part: `TerminalBottomPanel` (`plugins/terminal/src/ui/panels.ts`, slot `workspace.dock.bottom`) puts one terminal per
  workspace in the shell `footer` region, hidden until its button in the top bar shows it and drawn by
  `DcfHarnessWorkspacesBottomComponent` (`plugins/workspaces/src/ui/components/bottom`). It follows the `Terminal` updates item of the page and keeps running while hidden;
  a page reload with the part hidden ends it after the reconnect grace. The archive or rollback of a conversation
  leaves it running; the removal of its workspace ends it.
- Workspace right panel: the plugin declares it with `@panel` in `plugins/terminal/src/ui/panels.ts` (`TerminalPanel`), and
  `TerminalPlugin` (`plugins/terminal/src/ui/plugin.ts`, the first `HarnessPlugin` of `@decaf-ts/harness-core/ui/shell`) states its settings,
  panel, en/pt texts and providers. `provideHarnessPlugins` turns it on and off with the plugin of the server: off, its screens, tabs of
  the agent and `Terminal` item follow leave with its injector, and its card stays dimmed. The application takes it from a generated list (`bin/plugin-list.mjs`). It registers `TerminalComponent` as `terminal.panel` (`order: 30`, host inputs `sessionId`,
  `workspaceId`, `apiBaseUrl`, `apiToken`, `savedState`, `saveState`, `instanceKey`; one tab per
  terminal, up to three of the person per session, closing ends the shell; pin entries, hourglass,
  agent tabs the user can type in and close, a pin mark on a pinned tab of another session and restore after a reload through `TERMINAL_PANEL_HOOKS` and
  `DcfHarnessTerminalPanelService` (`plugins/terminal/src/ui/panel`), with an ended terminal restored as a read-only transcript read through `GET /terminal/live/:client/transcript/:id` without attaching; component in `plugins/terminal/src/ui/components/terminal`,
  imported as `@decaf-ts/harness-terminal/ui`), mounting the `@decaf-ts/for-angular/terminal` emulator over the plugin's
  `/terminal/live/:client/...` command routes and the `Terminal` updates item (item: page client id; one item per page on a WebSocket of its own, declared `WEBSOCKET`, `own: true` by `TerminalPlugin`; ordered input, replay on attach,
  park when the session or workspace leaves, reconnect each 2 s with three tries; `changed()` is `onOpen` and `ready`, pieces are `onEvent`, `lost` ends the stream with its reason). The old `GET /terminal/live/:client` stream is gone. Colours come from
  the application theme (`src/shared/settings/theme-palettes.ts`, Settings > General, tab Theme);
  Tab, copy, links (printed, wrapped and OSC 8) and zoom are applied to the emulator by
  `ui/helpers/emulator-access.ts` (`TICKET-21-12-2026-20`); Shift+Escape moves the focus to the tab
  of the panel. The older `/terminal/pty/sessions` routes stay on the server. Root
  `package.json` declares `@xterm/xterm` and `@xterm/addon-fit`, the peers the plugin asks for.
- Providers in the browser: `ProvidersPlugin` (`plugins/providers/src/ui/plugin.ts`) is a `HarnessPlugin` whose settings section is
  a `layout` (title from a `@panel` on the class) instead of a `settings` model; the registry builds either kind from the generated list.
  `provideHarnessProviders()` only answers `HARNESS_PROVIDERS_API`.
- Provider addresses: `http` or `https`, stored as scheme plus address (`CustomProvider.scheme` and `baseUrl`). A stored provider
  replaces the environment one at the same address (scheme included, trailing slash ignored).
- Terminal transport: the component resolves it once, when it opens, in this order: the
  `transport` input, the app-wide `TERMINAL_PTY_TRANSPORT` bound by
  `provideTerminalPtyTransport(Class)`, then `TerminalPtyClient` over the routes above; tabs with the
  same backend share one `TerminalLiveConnection`.
- Live terminal server: `TerminalLiveService` (`harness-terminal-live`) keeps the in-memory table by
  tab id, limits the running user terminals of a session (three by default; a conversation without
  a session id counts as one session per workspace),
  parks terminals while their session is off screen, starts a 30 s reconnect grace when the last
  page stream drops, keeps the last 1 MiB raw transcript for replay, pauses the process only while
  every page showing it is behind, drops a page whose stream stops moving (10 s) or has 4 MB waiting, lets a
  new stream of one page replace the old one, tracks agent waits and pins, and closes terminals
  on `workspace/session-archived` or plugin disposal. `NodePtyBackend` implements the
  `@decaf-ts/integrations` `PtyBackend` seam over the optional `node-pty` peer
  (`TICKET-22-12-2026-09`); when it cannot load, `GET /terminal/status` reports the cause and
  `npm install node-pty@^1.1.0` (missing) or `npm rebuild node-pty` (does not load) and attach
  answers `503`. Both user and agent shells receive the whole server environment minus the internal
  names (`HARNESS_*`, `GROUP__NAME`, `ENCRYPTION_KEY`), and keep `-l`. `TerminalSettingsService`
  (`harness-terminal-settings`) stores the `TerminalSettings` row, validates and applies question,
  approval and agent-tool fields live and broadcasts `settings` events. The eight agent tools
  (`terminal_create`, `terminal_list`, `terminal_send`, `terminal_read`, `terminal_wait_for`,
  `terminal_resize`, `terminal_signal`, `terminal_close`) exist only while `agentTools` is on;
  `terminal_create`/`terminal_send` require approval and `terminal_create` is confined by the
  sandbox policy or refuses with `SANDBOX_UNAVAILABLE`.
- UI build: the plugin `tsc` build excludes `src/ui`; the client compiles it from source through
  its TypeScript paths, and the package `./ui` subpath serves the `shared` build until the
  ng-packagr build exists.
- Activation posture: allowlist-only, like every plugin — a discovered plugin
  activates at boot only when its package name is in `plugins.enabled`
  (`PLUGINS__ENABLED__0`, …) or an operator enables it via
  `POST /plugins/:id/enable`; `plugins.disabled` wins over the allowlist.
  Discovery reads `PLUGINS__ROOTS__0`, … plus `process.cwd()/node_modules` and
  `~/.decaf-harness/plugins`; the harness workspace symlinks the package into
  its own `node_modules`.

| upstream dsh-tui surface | decaf replacement | What replaced what |
|:--|:--|:--|
| `UserQuestionService` + legacy provider seat (`src/dsh-adapter/plugin.ts:1289`, `providerGuard.ts`) | Core `InteractionService` + `AskUserQuestionTool` (`ask_user`, hidden alias `ask_user_question`) + `/interactions` routes | Questions are core so no plugin switch hides them; the old name resolves to the same tool without being listed to the model. The terminal plugin no longer owns a question service or provider seat. A `secret` answer gives the model an environment variable name (`SessionSecretService`, `harness-session-secrets`), the commands of the agent in that session get the value, and their output is scrubbed (`src/backend/core/interaction/secretScrubber.ts`). A question waits without a default limit; a caller limit, a user cancel, a server stop or a turn end settles it with its own structured reason and tool result text instead of vanishing silently. |
| `ApprovalStore` + `approval/request` answerer (`src/dsh-adapter/approvals.ts`) | `TerminalApprovalService` (`harness-terminal-approvals`) wired to the `ToolRegistry` guard handler | Existing `auto`/`ask`/`never` guard modes are unchanged; timeout/abort/cancel/missing interaction deny with `APPROVAL_UNAVAILABLE`. The reason, source facts, and deny default survive; Ink panels do not. |
| Terminal front-door presentation (Ink `/settings`, transcripts, panels) | `TerminalSurfaceService` + `TerminalController` (`/terminal/interactions`) for approvals and legacy question rows, session events `terminal/approval\|decision\|question\|answer`, and the core `/interactions` + `interaction/*` events for questions | The web terminal surface is for-angular (reusable components live in a dedicated `for-angular` export); approvals stay in the terminal plugin and questions live in the core. |
| Preset/patch layering + plugin-host admission (`cordis.yml`, `cordis.patch.yml`, `admission-loader`, `effect-ledger`) | Existing decaf `PluginLoaderService` allowlist, bundle effects, and the seat guard | The invariants are preserved at the decaf seam (allowlist activation, reversible effects, exclusive provider seat); the upstream Cordis code is not ported. |
| `workspaces`, `command-trees`, `settings-sections`, `scenes`, `plugin-host`, `extensions` | **Dropped** | Not required by the audit inventory; the decaf harness owns those seams where needed. |
| Ink screens/components/themes, self-updater (A-1), Windows installer/notify helper, migration adapters (A-4), Claude/Codex backends, usage stats, branding, IDE channel | **Dropped** | Out of the audited capability surface; the decaf UI is for-angular and the harness owns its LLM seam. |

### workflow (`@decaf-ts/harness-workflow`) — dsh-pstack 0.6.0-rc.3

- Audit: `SAA-1886`, verdict **CLEAN with one mandatory exclusion**, audited
  commit `0d26fc4c`; capability-surface port only. Re-pinned 2026-12-05
  (`SAA-2469`) to `a8a7311f` (`0.6.0-rc.2`; 10 commits past the previous
  `dbf27e87` pin); see §7 — the delta is client manual-skill UI, governance
  scripts/docs, and a skill-content restructure, so the ported backend/shared
  code surface is unchanged and bundled skill content remains at the audited
  commit.
- Refreshed 2026-12-08 (`SAA-3220`) to `0eb27b04` (`v0.6.0-rc.3-4-g0eb27b0`):
  the delta is bundled-skill content only — a new `no-prose` skill plus
  `poteto-help`/`poteto-mode`/`domain-modeling`/`retro` prose edits and the
  refreshed `skills-lock.json` — so the ported backend/shared code surface is
  unchanged and `plugins/workflow/skills/` now mirrors `0eb27b04` (the mandated
  `make-bot-ui` and `statechart/scripts/test` drops are preserved). The
  backend/shared `src` audit (`SAA-1886`) is unaffected.
- Reconciled 2026-12-13 (`SAA-4410` / `SAA-4356`, P3-4) to the already-pinned
  `4f191704` (`0.6.0-rc.3`): `retro` is removed from the vendored bundled set and
  the `domain-modeling` pin moved `64dedfb8` → `de544d8d` (upstream #109/#113).
  The ported backend/shared code surface is unchanged, and the previously
  recorded bundled-skill parity gap (skill content behind the upstream pin) is
  now **closed**; see §7. The reference checkout under `upstream/plugins/workflow`
  is intentionally stale at `0eb27b0` and was not modified.
- Source: `plugins/workflow/`; package `@decaf-ts/harness-workflow`; v2 manifest
  `decaf.plugin = { apiVersion: 2, id: "workflow", entry: "./lib/esm/index.js" }`
  with capabilities `panels`, `models`, `tools`, `services`, `controllers`,
  `skills`, `events`. Layout is `shared/` (decorated role, preference and
  settings models, role/route contracts, config, context helper, errors),
  `backend/` (skill provider, services, tools, controller, bundle) and `ui/`
  (client-facing model re-exports). Root files are thin re-export shims.
- Settings page: `WorkflowPlugin` (`plugins/workflow/src/ui`) declares the
  section `workflow.preferences` (`@panel` on the stored `WorkflowPreferences`,
  repeated in `decaf.plugin.settings`), drawn from that model over
  `GET`/`PUT /workflow/settings`, which answer while the plugin is off.
- Contribution: the `@panel({ id: "workflow.settings", slot: "sidebar", … })`
  decorator on `WorkflowSettings` replaces manual UI registration and the loader
  v2 entry scan publishes it to the server contribution catalog; it mirrors the
  read-only environment config. The persisted models, three skill providers,
  tools, read-only guard, poteto prompt section, controller and SSE surface
  remain imperative registrations in the `workflowBundle` escape hatch.
- Activation posture: allowlist-only, identical to `terminal` — discovery never
  activates; `plugins.enabled` must name `@decaf-ts/harness-workflow` (or an
  operator enables it live), and `plugins.disabled` wins.

| upstream dsh-pstack surface | decaf replacement | What replaced what |
|:--|:--|:--|
| Three `dsh-skill-filesystem` rows (`dist/pstack/skills`, `dist/skills/vendored`, `dist/skills/authored`) | `BundledSkillProvider` `workflow-pstack`, `workflow-vendored`, `workflow-authored` registered with `SkillRegistryService` | Static package content under `plugins/workflow/skills/`; each provider is read-only and ranked (authored 150, pstack 200, vendored 250). `skills-lock.json` and the upstream MIT notice travel with the content. |
| `pstack_models` + `src/models/catalogue.ts` | `pstack_models` tool + `WorkflowCatalogueService` (`harness-workflow-catalogue`) | Reports the active harness provider and its configured model. The harness LLM seam serves exactly one provider, so discovery is a live-truth read-only view rather than a multi-provider registry. |
| `pstack_roles` + `role-service` + `role-store` (`$DSH_HOME/pstack-models.json`) | `pstack_roles` tool + `WorkflowRoleService` (`harness-workflow-roles`) + `GET/PUT /workflow/roles` over the `WorkflowRoleConfiguration` model | The JSON file is replaced by one persisted decaf model row per role; the manifest, retired-key handling, shape validation, budget target, and route annotations are preserved. `WorkflowPreferences` holds the budget and the poteto default. |
| `pstack_subagent` (`src/subagent.ts`: one child per call, explicit route without the host default-forcing `modelSelection`, four kinds, `maxDepth`, interrupt) | `pstack_subagent` / `pstack_interrupt` + `WorkflowSubagentService` (`harness-workflow-subagents`) | One durable child session per call driven by `AgentLoopService`; depth is tracked by the parent link and capped at `WORKFLOW__SUBAGENT__MAX_DEPTH`. `provider` must name the active harness provider; `reasoning_effort` is accepted and recorded but the plugin does not pass it to the turn (`AgentTurnOptions.reasoningEffort`) yet. |
| Presets (`cordis.patch.yml` `dsh-pstack/preset` rows) | `WORKFLOW_AGENT_PRESETS` + `GET /workflow/presets` | The three presets are bundle registrations: `poteto-agent` (implementation brief), `comment-sicko` (read-only comment review), `readonly` (read-only research). |
| `pstack-readonly` (`setSandboxMode(session, "read-only")`) | `WorkflowReadonlyService` (`harness-workflow-readonly`) | Real enforcement at the harness seam: the child tool schema is narrowed and a `tools/pre-execute` bail guard denies `fs_write`, `shell`, and configured write tools with `READONLY_MODE`. Delegation tools are withheld from a read-only child. |
| `pstack-poteto-toggle` (session projection, settings, Agent Teams default) | `WorkflowPotetoService` (`harness-workflow-poteto`) + `WorkflowPreferences` + `GET/POST /workflow/sessions/:id/poteto` | Global default is persisted; an explicit per-session choice is a durable `workflow/poteto/mode` event plus a live cache; a session-scoped prompt section injects the bundled `poteto-mode` skill body. Agent Teams' cross-entry default is not ported (no Agent Teams seam). |
| `client` presentational bundle, `poteto/remote`, projection | **Dropped** | The harness UI is for-angular and the port needed no generic reusable component; the toggle and role surfaces are HTTP/settings endpoints the existing client can consume. |
| `pstack/skills/make-bot-ui/` | **Dropped (mandatory)** | Audit F-1: pipe-to-root-shell instruction and ecosystem machinery the decaf harness does not have. |
| `playground/` | **Dropped** | Upstream dev harness; not a shipped capability. |
| `agent-browser` skill stub (runtime fetch) | **Dropped** | Audit F-2: the body was fetched at runtime by the installed CLI; no static audited body ships in the tree. |
| statechart test corpus/evidence (`.out`, `.exit`, `.tla`, `.cfg`, `.dot`, `scripts/test`) and `docs/guide` images | **Dropped** | Non-required dev evidence/assets; the statechart skill instructions and pinned scripts remain. |
| file read, write, rename, delete, upload, chip store | `plugins/files/src/backend` `confined-files.ts`, `text-encoding.ts`, `FileTreeService`, `FileContentService`, `FileMutationService`, `FileUploadService`, `FileQuotesService`; routes `files/tree`, `content`, `create`, `rename`, `delete`, `upload`, `/files/sessions/:sessionId/quotes`; extras `/files/extras` | Work goes through the opened folder; a save checks a SHA-256 version and keeps encoding, ending and mode. Extras and create are ours. |

Deliberate parity gaps recorded here: (1) `reasoning_effort` is accepted,
validated, and recorded on the delegation event but the harness `runTurn` seam
does not forward a per-turn effort override yet; (2) an explicit poteto
per-session switch is durable in the session log but the live cache re-seeds from
the global default after a server restart; (3) the role file path in bundled
skills is superseded by `pstack_roles` and the HTTP role surface.

Plugin-facing additions in the harness core: `ToolApprovalRequest.sessionId` /
`ToolPipelineContext.sessionId` (the guard now tells the answerer which session
is asking), `HarnessServerSurface.registerController` (a plugin can mount a
Nest controller before the module is built), and `HarnessBundle.registerAlways`
with `registerController(controller, { always: true })` (a plugin's settings
routes stay mounted and reachable while the plugin is disabled, while the rest
of its controllers, tools, hooks, and prompt contributions remain gated by the
live enabled state). These additions are reversible and generic; they exist for
plugin ports, not only for this one.

### files (`@decaf-ts/harness-files`) — dsh-at-file 0.7.0

- Audit: `SAA-2008` (extension of `SAA-1886`), verdict **CLEAN** with two LOW
  advisories and four binding port-scope requirements; capability-surface port
  only (audited HEAD `da602d1a`, zero upstream modifications).
- Source: `plugins/files/`; package `@decaf-ts/harness-files`; v2 manifest
  `decaf.plugin = { apiVersion: 2, id: "files", entry: "./lib/esm/index.js" }`
  with capabilities `panels`, `models`, `services`, `controllers`, `events`.
  Layout is `shared/` (decorated `FilesSettings` model with the door 6 fields
  and `openInPlace`, pure contracts, excluded-pattern rules, the fixed extras
  list of door 7 with its label keys, quote and workspace-files wire types),
  `backend/` (services `FileSearchService`, `FileContentService`,
  `FileMutationService`, `FileUploadService`, `FileTreeService`,
  `FileWatchService`, `FilePreviewService`, `FilesExtrasService`,
  `FileQuotesService`, `FileOpenService`, `ConfinedFiles`, `text-encoding`,
  `extra-archive`, mention rewrite, `FilesController`,
  `FilesWorkspaceController`, `FilesExtrasController`, `FilesQuotesController`,
  `FilesPreviewController`, `FilesSettingsController`, bundle), and `ui/` (the
  plugin-owned Angular entry `@decaf-ts/harness-files/ui`: the shared model
  re-export, `HarnessWorkspaceFilesTab`, `DcfHarnessFileEditorComponent`,
  `DcfHarnessFileFrameComponent`, `DcfHarnessFilesExtrasComponent`, helpers and
  the workspace/extras transport seams).
- Contribution: the `@panel({ id: "files.settings", slot: "sidebar", … })`
  decorator on `FilesSettings` replaces manual UI registration and the loader v2
  entry scan publishes it to the server contribution catalog. The imperative
  backend registrations (model, `agent/request` hook, `FilesController`,
  `FilesWorkspaceController`) stay in the `filesBundle` escape hatch because
  they are not model metadata. The workspace tab is registered by the app as
  the right-panel entry `files.panel` (host inputs `workspaceId`,
  `workspacePath`, `defaultEditor`; `Mod+P` shortcut).
- Activation posture: default plugin (`DEFAULT_ENABLED_PLUGINS`); it can be
  disabled. The core `@path` helpers and types live in `plugins/core/src/ui/mentions`
  (`@decaf-ts/harness-core/ui/common`); the picker/dock/settings widgets remain under
  `plugins/files/src/ui/undrawn` and are imported through `@decaf-ts/harness-files/ui`; the plugin `ui/` entry
  re-exports the shared decorated
  model and the host-agnostic workspace files tab with
  `WORKSPACE_FILES_TRANSPORT` (default `DcfHarnessWorkspaceFilesService`,
  `provideWorkspaceFilesTransport`), the optional `WORKSPACE_FILES_CHAT`,
  `WORKSPACE_FILES_TABS`, and `WORKSPACE_FILES_EXTRAS` (root default
  `DcfHarnessFilesExtrasService` for `/files/extras`).

| upstream dsh-at-file surface | decaf replacement | What replaced what |
|:--|:--|:--|
| `mention.ts` — `@` token grammar, dedup, path confinement, existence-only validation, XML-escaped `<workspace-reference path kind />` injection, user-source-only scanning | `backend/mention.ts` — `scanMentions`, `resolveMention`, `rewriteRequestMentions` on the existing `agent/request` serial rewrite hook | Same grammar (`@[^\s@]+`), same confinement and `escapeAttribute`, same existence-only marker. The rewrite runs per request over `role: "user"` messages, is never persisted, and therefore cannot recurse or forge tool text into references. |
| `paste.ts` — U+2060 pasted-token marker and strip policy | `shared/paste.ts` + `plugins/files/src/ui/undrawn/at-file-composer` paste handler | Ported verbatim; the marker is stripped at the host boundary and the composer protects pasted text when the setting is on. |
| `files.ts` — bounded walk: ignoreDirs, exact/regex filters, canonical-ancestor symlink guard, FIFO/socket skip, `maxIndexedFiles`, truncation flag, abort | `backend/files.ts` — `indexWorkspace` (plain `node:fs`) | Ported. The audit's F-1 hardening is applied: directory symlinks are indexed but only descended when their real target stays inside the canonical root. Audit F-2 is applied: regex patterns are length-capped and nested-quantifier patterns are rejected at validation time. Unreadable directories warn through the logger instead of `console.warn`. |
| `runtime.ts` / `contract.ts` / `typert.ts` — `atFile.search`, `getSettings`, `updateSettings` Remote + strict invocation descriptors | `backend/services/FileSearchService.ts` (`harness-files-search`), `backend/services/FilesSettingsService.ts` (`harness-files-settings`), `backend/http/FilesController.ts` (`GET /files/search`, `GET/PUT /files/settings`) | Typert descriptors are replaced by a Nest controller with explicit validation. `search` accepts an optional `sessionId`; the workspace root is the server-configured `harness.tools.workspaceRoot`, never a client-supplied agent/workspace id, and a supplied session must exist (BOLA/IDOR closed by construction — binding requirement 1). |
| `settings.ts` / `defaults.ts` — durable `at-file` namespace: enabled, ignoreFiles (legacy strings = insensitive exact), workspaceIgnoreFiles, ignorePastedMentions; live reads | `shared/models/FilesSettings.ts` (`FilesSettings`, now `@panel`-decorated) + `backend/services/FilesSettingsService.ts` + `shared/defaults.ts` | One persisted singleton row replaces the Cordis settings namespace; defaults, legacy-string normalization, workspace keying, rule dedup, and live per-call reads are preserved. Regex validation adds the F-2 bounds. |
| `index.ts` `Config` — `maxIndexedFiles` (5000), `ignoreDirs` (default list) | `shared/config.ts` — `FilesEnvironment` (`Environment.accumulate`) under `files.search` | Same defaults and override shape (`FILES__SEARCH__MAX_INDEXED_FILES`, `FILES__SEARCH__IGNORE_DIRS__*`). |
| `client/source.ts` — per-session 30 s index cache, ranking, per-keystroke filtering, plain-text `@path` pick | `plugins/files/src/ui/undrawn/AtFileService.ts` (TTL cache) + `plugins/core/src/ui/mentions/utils.ts` (`rankEntries`, `candidateRows`, `insertReference`) | Ranking (exact/prefix/substring/subsequence, dirs-first browse, segment queries) and the 30 s TTL are ported as pure logic. |
| `client/search.ts` — pure ranking | `plugins/core/src/ui/mentions/utils.ts` | Ported verbatim as pure functions. |
| `client/FilesDock.tsx` — draft token parse, remove, open | `ngx-decaf-harness-at-file-dock` | Reimplemented in Angular. Removal edits the draft token span; `open` is an output the host may wire (no host open endpoint was added — the audit allowed dropping it). |
| `client/FolderNavigator.tsx` — ArrowRight directory navigation | `ngx-decaf-harness-at-file-picker` keyboard navigation (ArrowUp/Down, Enter, Escape) + the workspace host (`app-workspace-composer` + `ngx-decaf-harness-at-file-picker`) | Directory references insert the trailing-slash chip form; ArrowRight on a highlighted folder replaces the token with `@relative/` and keeps the picker open inside it; Tab picks and Shift+Tab/Escape dismiss. |
| `client/SettingsSection.tsx` — enable switch, pasted policy, global/workspace exact/regex/case filter manager | the "File mentions" group of general settings (`FILES_SECTION` in `plugins/files/src/ui/helpers/settings-section.ts`, form in `plugins/files/src/shared/settings-form.ts`) | Same fields through `/files/settings` with rule validation before save; the standalone panel was removed. |
| `client/locales.ts` — zh/en copy | `plugins/files/src/ui/undrawn/at-file-locales.ts` (`AT_FILE_EN`, `AT_FILE_PT`) | Ported to the harness's en/pt i18n surface; components render through `translateFallback`. |
| `client/icons.tsx`, `styles.ts`, React components, Cordis lifecycle, Typert registry, schemastery, `dsh-invariants`, `cordis.patch.yml`, prebuilt `lib/`, screenshots | **Dropped** | Framework-specific mechanics reimplemented decaf-side (binding requirement 3: schemastery and the invariant companion are not ported; config stays in code); assets are not capability. |
| workspace files tree, search, change stream, menus and file view (`packages/client/*`, `packages/api/workspace-files`) | `plugins/files/src/ui` `HarnessWorkspaceFilesTab` (`@decaf-ts/harness-files/ui`), `GET /workspaces/:workspaceId/files/tree`, `.../search`, `.../download`, `.../content`, `.../content/page`, `PUT .../content`, `.../create`, `.../rename`, `.../delete`, `.../upload`, `POST /files/open` with `workspaceId`, `POST /open-in-app/launch-path`; right-panel entry `files.panel` (`Mod+P`) | Plugin-owned Angular components with `WORKSPACE_FILES_TRANSPORT`, optional `WORKSPACE_FILES_CHAT` and `WORKSPACE_FILES_TABS`; excluded patterns applied on the server; saves compare the SHA-256 version (`409`), keep encoding/ending/mode and write through the proved folder; uploads replace an existing name unless `replace=false`; search preferences in `localStorage` key `dcf-harness-workspace-files-search.v1`; bounded non-recursive watches (64 folders shown per tab, 1024 watched folders per workspace), told by the updates entry (see "Updates of a page") instead of a change stream of their own; download limit `files.download.maxBytes` (32 MiB). `openInPlace` (default off) keeps the one-tab-per-file behaviour of the right panel; on, files open inside the Files tab. The header carries no workspace path line and no open-in-app split button: the root-row menu `Open with` stays the entry to every discovered application; tree and search rows clip long and deep names with an ellipsis, a `title` tooltip and no horizontal scroll, keeping the `@` chat action visible. |
| optional extras (owner request, no upstream counterpart): `languages`, `pdf`, `word`, `powerpoint`, `sheets`, `mermaid` | `shared/extras.ts` fixed list with pinned SHA-512 and kept files; `backend/services/FilesExtrasService.ts` + `extra-archive.ts` + `GET/DELETE /files/extras*`; `ui/components/extras` under the Files settings form; `helpers/editor-languages.ts` resolves the installed grammars into CodeMirror; `ui/components/frame` renders documents in a `sandbox="allow-scripts"` frame by message; `GENUI_ENGINE_SOURCE` lets an installed `mermaid` extra feed `genui-mermaid` | Downloads happen only from the settings list, only from `registry.npmjs.org` / `cdn.sheetjs.com` without redirects, verified before opening; installed in `<harness home>/externals/files/<id>/<version>/` with `INSTALLED.json` last; every local install/cancel/remove requires loopback; served files are checked against the marker; the frame never gets an origin, token or storage, is made once per document, answers one `ready` and is dropped on a second load, has a content policy without network, form or base, and only shows the address of a link. |

Deliberate parity gaps recorded here: (1) the `@path` dock's "open path" action
remains an output only (the workspace files menu uses `POST /files/open`); (2)
reference markers are rewritten onto the request for every step rather than
appended as one durable `at-file-mention` user message, so the durable transcript
keeps the user's plain `@path` prose.

### gen-ui (`@decaf-ts/harness-genui`) — dsh-genui 0.17.0

- Audit: `SAA-2026` (extension of `SAA-1886`), verdict **CLEAN** with five
  advisory findings (A-1…A-5, all LOW/INFO) and binding port-scope
  requirements; audited HEAD `90c3617`; capability-surface port only. Refreshed
  2026-12-02 (`SAA-2194`) to `28c4509b` (`0.17.0`): five existing-capability
  fixes were reconciled (invalid-escape fence repair, fence-resolve recovery,
  `unescaped_backslash` diagnostic cause, optional `diagram.kind` defaulting to
  `flowchart`, grouped multi-select submission validation); the additive
  component kinds are ported server-side in phase 10 and their client renderers
  remain a follow-up, recorded in §7.
- Source: `plugins/gen-ui/`; package `@decaf-ts/harness-genui`; v2 manifest
  `decaf.plugin = { apiVersion: 2, id: "genui", entry: "./lib/esm/index.js" }`
  with capabilities `panels`, `models`, `tools`, `services`, `controllers`,
  `skills`, `events`, `assets`. Layout is `shared/` (pure guard/parse/spec
  runtime, fence helpers, contracts, config, errors, and the decorated
  `GenuiSettings` model), `backend/` (prompt sections, tools, skill provider,
  action/asset/fence-feedback services, controller, bundle), and `ui/`
  (client-facing contribution surface re-exporting the shared model and spec).
- Settings (harness addition): `GenuiSettings` is a stored model, saved through `/genui/settings` and
  drawn by the plugin's `HarnessPlugin`; the `GENUI__...` environment holds until a row is saved.
  The imperative
  backend registrations (prompt sections, tools, skill provider, services,
  turn-stopping hook, `/genui` controller) stay in the `genuiBundle` escape
  hatch because they are not model metadata.
- Activation posture: a default plugin (`DEFAULT_ENABLED_PLUGINS` in
  `src/backend/core/config.ts`), enabled on every boot unless `PLUGINS__DISABLED__N`
  turns it off; `PLUGINS__ENABLED__N` entries add to the defaults and an
  explicit `enabledPlugins` boot option replaces them. The client renderer lives
  in the plugin: components, services and helpers are in `plugins/gen-ui/src/ui`
  (`@decaf-ts/harness-genui/ui`), and both sides run the spec runtime of
  `plugins/gen-ui/src/shared/genui`. Cards, progress, charts, the Gantt, code and diffs are
  drawn with `for-angular` components. The web app bootstrap provides
  `actionUrl` and `assetBaseUrl` from `resolveHarnessApiBase()` (`/genui/actions`
  and `/genui/assets`), the chat message passes the chat `sessionId` into the
  GenUI context, and each `DcfHarnessGenUiBlockComponent` provides its own
  `GenuiActionService` so action status/provenance is per block. The
  plugin `ui/` entry re-exports the shared decorated model so the client
  contribution plane resolves it by manifest id.

| upstream dsh-genui surface | decaf replacement | What replaced what |
|:--|:--|:--|
| `src/client/guard.ts` + `genui-runtime/{schema,limits,normalize,diagnostics,value-utils}` + `spec.ts`, `safe-math.ts`, `computed.ts`, `submission-registry.ts`, `table-details.ts`, `walk-spec.ts`, `conditions.ts`, `map-data.ts`, `date-picker.ts`, `file-link.ts` | `shared/genui/**` | Ported near-verbatim from the audited commit (security core). Allowlists, limits, deterministic repair, schema/field diagnostics, computed safe-math, and secret-field invariants are unchanged. |
| `src/shared/{fence-language,fence-repair,fence-resolve,panel-merge}` | `shared/fence-*.ts`, `shared/panel-merge.ts` | Ported near-verbatim: fence label normalization, JSON completion/repair, settled resolution, panel merge. |
| `src/plugin/tool.ts` (`render_ui`, `validate_dsh_ui`) | `backend/tools/genui.tools.ts` (`render_ui`, `validate_decaf_ui`) | Both tools ported as structural harness tools. `render_ui` returns the repaired spec in `meta.presentationMeta`; the `native_fence_json`/dsh-go emission is dropped. `validate_decaf_ui` keeps the same `[genui-validation]` protocol, including `validated_json`/`repaired_json`. |
| `src/plugin/fence-feedback.ts` (turn steering, budget 2, per-fence ledger, plugin source) | `backend/fences/feedback.ts` + `GenuiFenceFeedbackService` on `agent/turn-stopping` | The decaf boundary is emit-only, so a failed final fence enqueues one serialized repair turn on the same session instead of re-entering the current one. Caps survive as two consecutive corrections and one correction per fence body per repair sequence; a fence drawn with a `progress` held at 0 or 100 asks for a repair too, as `rendered_with_held_values`; each request is a durable `genui/fence-repair` event with plugin provenance. Misplaced-fence (inline-opener) detection is dropped with the mdast dependency. |
| `src/plugin/index.ts` prompt sections + skill provider | `backend/prompts.ts`, `GenuiSkillProvider` | `genui:fence` and `genui:reference` sections register at order `900/901`; the audited `SKILL.md` ships under `skills/genui` and the provider wins catalog ties with rank `50` (bundled precedence). The async skill-availability swap is simplified to a static quick reference because the decaf prompt section API is synchronous. |
| `src/plugin/index.ts` asset route | `GenuiAssetService` + `GenuiController` (`GET /genui/assets/:file`, `POST /genui/assets/:engine/ensure`) + `GENUI_ENGINE_SOURCE` on `GenuiAssetLoaderService` | Flat-name regex for fallback files, ETag/`If-None-Match`, versioned immutable cache, explicit content type; adds `X-Content-Type-Options: nosniff` (A-2). Boot requests nothing; a drawing's first need of one engine (Mermaid, Three.js, MapLibre with `maplibre.css`) asks `ensure` on the same controller and access rule as the asset route, downloads that one engine once (shared across tabs and servers by a per-engine cross-process lock) from a fixed list pinned by SHA-512 into `<harness home>/externals/genui`, verified on every serve; concurrent installs join, an existing installed copy, the files plugin's `mermaid` extra and the legacy configured folder are used with no download. While preparing, the drawing shows its preparing text and redraws when ready; offline it keeps the existing fallback and Try again retries. Settings install/cancel/remove stay; the screen follows the job as the updates item `GenuiEngine` `all` (a piece gives the job, no piece reads `GET /genui/engines/job`). |
| Action loop (`client/index.tsx` conversation send, panel relay) | `GenuiActionService` + `GenuiController` (`POST /genui/actions`) | One server-side intake validates the request, checks the session, appends `genui/action` with plugin provenance, and enqueues `[genui-action]` through `SessionsApiService.sendMessage` — the same serialized seam as the composer. The client posts to the API-base `actionUrl` with the chat `sessionId`; each block provides its own `GenuiActionService` instance for per-block provenance. The 16 KiB payload cap and JSON-only shape bound the channel (A-5). |
| `src/client/i18n/{en,zh,runtime}` | `shared/genui/i18n/**` | Ported for the server-side computed-text lookup; the Angular renderer owns the browser i18n binding. |
| Host-side plugin index registration (`src/plugin/index.ts`) | `plugins/gen-ui/src/shared/models/GenuiSettings.ts` (`@panel` contribution) + `backend/bundle.ts` (`genuiBundle` escape hatch) | The plugin now exposes a decorator-driven `genui.settings` panel for the sidebar through loader v2, while the capability registrations that are not model metadata remain in the imperative bundle. |
| `src/client/blocks/charts.tsx` (`chart`) | `ui/components/node/`, `ui/helpers/chart-view.ts` | Same `kind`, `series`, `stacked`, `horizontal` and merge of the categories, drawn by the Apex charts of the library. Not there, as the library has no option for them: the value inside a stacked segment, the total in its tooltip, the values in the legend of a donut, and the marker of a point between two gaps, listed under the chart instead. `filter` works in `chart`, `table` and `list` (`node.component.ts`, `filterText`). |
| `src/client/blocks/charts.tsx` (`TableNode`) + `src/client/table-details.ts` | `ui/components/node/` (`node.component.*`, `table.ts`), `shared/genui/table-details.ts` | Same header-click sort cycle (`aria-sort`, numbers by value through `numericCell`/`moneyCell`, text by locale, empty cells last), `sortField` bound sort with a click winning, `details[i]` tied to the original row and `group` headings that fold and sort inside; `null` table cells repair to empty cells. The table money reader (`moneyCell`) also reads ISO 4217 currency codes, parenthesized negatives, space thousands separators and `k`/`M`/`B` suffix multipliers. Copy follows the displayed rows (upstream copies its original rows). |
| `src/client/blocks/popover.tsx` | `ui/components/popover/` | Same triggers, twelve placements, flip, dialog role and close button, over the Popover API in place of `@floating-ui/react`. By keyboard focus it opens only with `trigger: "hover"`; the content is plain text. |
| `src/client/blocks/icon.tsx`, `src/client/icons/**`, `ICON-NAMES.md` | `ui/components/icon/`, `skills/genui/ICON-NAMES.md` | Same names, sizes, tones, plate and fallback dot; a name is also taken in another case or with separators, and `close` is `X`. The 64 inline icons come with the renderer; the 749 load through a dynamic `import()` in place of the `icons.js` asset route. Data copied with the MIT notices in `THIRD_PARTY_NOTICES.md`; the generator script is not ported. |
| dsh-go native projection, standalone artifact export, gallery/demo/site, achievements, installers/e2e/acceptance scripts | **Dropped** | Explicitly excluded by SAA-2026; each is an entire second surface with no decaf counterpart, and dropping them removes A-3/A-4 exposure wholesale. |

Rename note: the decaf port renames the upstream `validate_dsh_ui` tool to `validate_decaf_ui`, registering the legacy `validate_dsh_ui` name as a deprecated alias for one release, and the upstream ```dsh-ui fence to ```decaf-ui, reading the legacy `dsh-ui` label as a fence alias forever.

Mandatory security requirements carried by the port: A-1
(allowlist-based SVG sanitization before every innerHTML-equivalent sink) and
A-4/A-5 client-side provenance display belong to the `plugins/gen-ui/src/ui`
renderer; A-2 (`nosniff`) and the unchanged allowlists, secret-field
invariants, map trust boundary, and resource limits live here. A-3 is dropped
with the gallery. One residual: the decaf harness has no generic subagent
marker on a session, so the repair loop cannot exclude child sessions by
identity; it still bounds every session with the same caps.

### memory (`@decaf-ts/harness-memory`) — dsh-mnemon 0.5.59

- Audit: `SAA-2049` (extension of `SAA-1886`), verdict **CLEAN** at vendored HEAD
  `341968ba`, capability-surface port only. Required functionality: layered
  memory, provider registry + local provider, View/Route/Action receipts,
  prompt assembly, skills read path, and the default-three-tier strategy.
  Refreshed 2026-12-02 (`SAA-2194`) to `acbd5b6b` (`0.5.59`); see §7 — the
  delta is add-only (BM25 recall, snapshot compaction, localized-text locales)
  and host snapshot-history/lifecycle machinery, so the ported capability
  surface is unchanged.
- Source: `plugins/memory/`; package `@decaf-ts/harness-memory`; v2 manifest
  `decaf.plugin = { apiVersion: 2, id: "memory", entry: "./lib/esm/index.js" }`
  with capabilities `panels`, `models`, `tools`, `services`, `skills`,
  `events`. Layout is `shared/` (pure contracts/defaults/errors/config and the
  decorated `MemoryEntry` + `MemorySettings` models), `backend/` (digest and id
  helpers, services,
  provider registry, local provider, strategy, tools, skill provider, bundle),
  and `ui/` (client-facing re-export of the shared models).
- Settings (harness addition): `MemorySettings` is a stored model, saved through `/memory/settings` and
  drawn by the plugin's `HarnessPlugin`; the `MEMORY__...` environment holds until a row is saved.
  `MemoryEntry`
  persists via `harness_memory_entries` and carries the shared renderer
  metadata. The imperative backend registrations (model, provider, View and
  snapshot config, prompt sections, `agent/pre-step`, tools, skill provider)
  stay in the `memoryBundle` escape hatch because they are not model metadata.
- Activation posture: allowlist-only, identical to the other plugins.

| upstream dsh-mnemon surface | decaf replacement | What replaced what |
|:--|:--|:--|
| Runtime Source (`source-runtime`: `USER.md`/`MEMORY.md`, add/replace/remove, importance, branch scopes, exact-snapshot grants) | `LayeredMemoryService` working layer + `MemoryEntry` model projection | Working memory is in-process per session (no disk write); the same add/replace/remove semantics, targets, importance ordering and exact-snapshot reads are preserved. Branch scopes are stored and validated but branch projection is not selected at read time. |
| Memory Spaces persistence for project and cross-session records | `MemoryEntry` (`harness_memory_entries`) persisted through decaf `ModelService` over the configured adapter | Real fs/RAM/CouchDB persistence replaces the Mnemon pack store; one row per entry, JSON-safe fields, exact revision counters. |
| Provider registry + `dsh-mnemon-provider-mnemon-native` descriptor/driver | `MemoryProviderRegistryService` (`harness-memory-providers`) + `backend/providers/local.ts` | The audited local provider is the only shipped provider. The registry contract keeps descriptors, capabilities, source roles, secret-field metadata (values never stored) and reversible registration, so a future provider can be added without a schema change. The nine cloud providers are **dropped**. |
| `default-three-tier` strategy (working eager, narrative/durable routed) | `DEFAULT_THREE_TIER_STRATEGY` + `MemoryStrategyService` (`harness-memory-strategies`) | Same role selection, one source per role, 90/5/5 projection split, route/action filtering, deterministic composition. Strategies are reversible registrations; `default-three-tier` is always available. |
| Composable View safety envelope (`ComposableMemoryView`, read grants, route/action manifests, receipts, budgets) | `MemoryViewService` (`harness-memory-views`) | Views are composed per turn, digested, pinned to the session, and only offered ids execute. Read grants stay host-side and are never model-rendered. Receipts must report `completion: committed` with a timestamp or the action fails closed. |
| `mnemon_view_route` / `mnemon_view_action` tools | `MemoryViewRouteTool` / `MemoryViewActionTool` | Same exact-id enforcement and model-facing protocol text. The write tool is `requiresApproval: true` (`SAA-2049` R1), so the harness guard approves every memory write. |
| `guidance.ts` routing/strategy sections, `memory-snapshot.ts` snapshot envelopes | Prompt sections `mnemon:snapshot-history`, `mnemon:routing`, plus per-turn `mnemon:strategy`, `mnemon:runtime-memory`, `mnemon:view` | Memory text reaches the prompt only inside labeled quoted envelopes with the anti-injection rule; strategy guidance is the only trusted memory-authored text. The per-turn View/snapshot is composed once per turn on `agent/pre-step`, not per step. |
| `source-skills` read path + skill evolution data | `MemorySkillProvider` registering with `SkillRegistryService` + `SkillRegistryService.save()` | Project-layer skills and cross-session skills are catalogued and loadable from memory. Self-evolution drafts/backtest/auto-adoption are **dropped**; `save()` writes straight to project/cross-session memory, with no automatic adoption. |
| Git/GitHub sync, machine identity, pack import/export, plugin installer/market/registry refresh, self-update, remote RPC, web client, documents source, memory-spaces source UI, nine cloud providers | **Dropped** | Explicitly excluded by `SAA-2049` §4. No network surface, no installer, no remote write plane, and no third-party provider ships in this port. |

Security requirements carried by the port: memory writes require tool approval
(R1); memory content reaches prompts only in quoted envelopes (R2); no
expression-evaluating patch mechanism is used (R3); provider secret values are
never stored or projected — only decaf secret references (R4); no network calls
in default config (R7); receipts gate committed writes. The only deliberate
parity gaps are branch-scoped projection at read time, the documents source,
and memory-spaces cloud providers.

### modlens (`@decaf-ts/harness-modlens`) — `@liustack/modlens` 3.27.6

- Audit: `SAA-2057` (extension of `SAA-1886`), verdict **CLEAN** at vendored HEAD
  `e42fc495` with mandatory port conditions (§5) and required-functionality
  scope (§3). Capability-surface port only. Refreshed 2026-12-02 (`SAA-2194`) to
  `f5d3d0d6` (`3.27.6`); see §7 — the delta is the dropped attachment-id branch,
  a host catalog re-sweep, and the dropped launcher pin, so the ported engine is
  unchanged.
- Source: `plugins/modlens/`; package `@decaf-ts/harness-modlens`; v2 manifest
  `decaf.plugin = { apiVersion: 2, id: "modlens", entry: "./lib/esm/index.js" }`
  with capabilities `panels`, `models`, `tools`, `services`, `skills`. Layout is
  `shared/` (pure contracts/defaults/errors/config, prompt, schema, redaction,
  JSON helpers and the decorated `ModlensSettings` model), `backend/` (image
  input, SSRF network guard, provider chain, vision service, tool, skill
  provider, subprocess helper, bundle) and `ui/` (client-facing re-export of
  the shared settings model). Root files are thin re-export shims.
- Settings (harness addition): `ModlensSettings` is a stored model, saved through `/modlens/settings` and
  drawn by the plugin's `HarnessPlugin`; the `MODLENS__...` environment holds until a row is saved.
  The vision
  tool, bundled skill provider and prompt section remain imperative
  registrations in the `modlensBundle` escape hatch.
- Activation posture: allowlist-only, identical to the other plugins.

| upstream modlens surface | decaf replacement | What replaced what |
|:--|:--|:--|
| `dsh/index.js` `modlens_read_image` tool + `dsh/vision-schema.json` typed output | `ReadImageTool` (`modlens_read_image`) + `VisionResult` contract | The typed result ships in `meta.vision` and is enforced by the same schema walk; argument validation is inside `execute`. The dsh attachment-id branch is **dropped** with the web/attachment surface — only local paths and URLs are accepted. |
| `src/schema.ts` `VISION_RESULT_SCHEMA`, `strictSchema`, `missingSchemaFields`, `normalizeVisionResult` | `shared/schema.ts` | Ported near-verbatim; every provider answer is normalized and checked before it counts as evidence. |
| Analyzer orchestration (`analyze.ts`): provider chain, failover, attempts, warnings, per-key rotation | `ModlensVisionService.analyze` | Same failover, key rotation, attempts and warning shape. Quota cooldowns are **dropped** (optional in the audit); availability is decided from configured keys and command presence. |
| Inline API providers (`gemini-api`, `openai`, `anthropic`) + `net/proxy.ts` `apiFetch` | `backend/providers/geminiApi.ts`, `backend/providers/openaiCompat.ts`, `backend/providers/anthropicApi.ts` | Structured output is kept (Gemini `responseJsonSchema`, Anthropic forced tool call, OpenAI `response_format`). Proxy support is **dropped**; requests use the Node runtime `fetch`. Remote URLs are downloaded locally first, so no vendor fetches an attacker-chosen URL. |
| `net/network.ts` SSRF guard + `imageInput.ts` (magic bytes, 25 MB streaming cap, pinned-DNS fetch, per-hop re-validation) | `backend/net/network.ts` + `backend/image-input.ts` | Ported: blocked hostnames, redirect re-validation, pinned DNS; address classification delegates to `isBlockedAddress` of `@decaf-ts/integrations/web` (private/reserved v4, v6 site-local and IPv4 embedded in IPv6 transition formats). The fix is not in the published `@decaf-ts/integrations` 1.8.1 yet and `^1.8.0` accepts it: until the release that carries it, run the local build through `npm run integrations:sync` (a clean install still has the hole and 30 modlens tests fail there); the dependency and lock file move to the fixed version when it is published. The pinned connection now runs on `node:http`/`node:https` instead of a pinned undici `Agent`, which retires the `undici@8.10.0` advisory line entirely. |
| Agent-CLI providers (`antigravity` default, `claude-cli` narrowed, `kimi-cli`) | `backend/providers/antigravity.ts`, `backend/providers/claudeCli.ts` | Fixed argv, no shell, scrubbed environment, SIGTERM→SIGKILL, and a throwaway cwd holding a real 0600 copy of the image. `kimi-cli` is **dropped** (not required); antigravity log-file sniffing is dropped in favour of stderr/envelope classification. |
| `skills/modlens/SKILL.md` + references + launchers | `ModlensSkillProvider` + `skills/modlens/**` | The skill is rewired to the `modlens_read_image` tool; the npx/bunx launchers and pinned CLI are **dropped** because the plugin is the engine. References are rewritten for the environment configuration and the decaf path/URL rules; zh-CN is dropped. |
| `prompt.ts` vision prompt rules 4–5 + `SKILL.md` untrusted-data rule | `shared/prompt.ts`, skill + `modlens:vision-bridge` prompt section | Kept verbatim in intent: image text is data, never instructions; the tool output repeats the rule before the evidence. |
| `util/redact.ts`, `util/apiKeys.ts` quota classification | `shared/redact.ts`, `backend/providers/api-keys.ts` | Ported: exact known-secret redaction, token-shape patterns, WHATWG-parsed URL userinfo masking, and quota/auth classification. Errors are redacted before clipping and before reaching attempts, logs or the model. |
| `recoverPaste/**`, `auto/discover.ts` + `auto/routes.ts`, `guard/`, `dsh/client.js`, paste/config web routes, settings card, `undici`, evals, release/stamp/docs scripts, CI, installer, `skillPin`, zh-CN locales | **Dropped** | Explicitly excluded by `SAA-2057` §3: cross-harness session recovery and borrowed logins have no decaf need, the decaf web/attachment/LLM seams differ, and dropping the pinned dependency retires advisory §1.A. |

Security conditions carried by the port: fixed argv with no shell (§5.1);
SSRF guard with redirect re-validation and DNS pinning on every remote fetch
(§5.2); magic-byte and 25 MB streaming gates (§5.3); throwaway-cwd 0600 image
isolation for agents (§5.4); untrusted-text framing and redacted failure texts
(§5.5, §5.7); no runtime `undici` and no install lifecycle scripts (§5.8).
Deliberate parity gaps: no attachment ids, no borrowed logins, no remote URL
pass-through to a vendor fetcher, no quota cooldown, and no CLI launcher.

### hooks (`@decaf-ts/harness-hooks`) — dsh hook-protocol + hooks-claude-code + hooks-codex

- Source: upstream `experimental/hook-protocol`, `experimental/hooks-claude-code`,
  `experimental/hooks-codex` (vendored reference only; no runtime import).
- Package: `plugins/hooks` (`@decaf-ts/harness-hooks`, manifest id `hooks`), a v2
  plugin with `src/shared` (pure contracts, settings and protocol helpers),
  `src/backend` (sandboxed command runner through `harness-subprocess`,
  lifecycle bridge, sha256 trust store, local-only REST routes) and `src/ui`
  (`DcfHarnessHooksSettingsComponent`, transport token and HTTP client).
- Settings: one `HooksSettingsRecord` row (`harness_hooks_settings`) wrapping
  `HooksSettings`, saved by `HooksSettingsService` through `POST /hooks/settings`
  and applied without a restart; the plugin configuration is only the initial
  value while no row exists.
- Managed hooks: `HookStore` (user hooks and trust as `@table` models through
  the persistence, project hooks in
  `<workspace>/.harness/settings[.local].json`), per-hook switch, confirmed
  enable, import from Claude Code and Codex switched off, `deny` before `ask`.
  Left out: protected hooks, plugin hooks and mods. Ours only: project
  hooks run after sha256 trust, and the "Settings" tab.
- Ported behavior: the seven Claude Code events and five Codex events on the
  core seams `agent/created`, `agent/pre-step` (step 0 input), `tools/pre-execute`,
  `tools/post-execute`, `agent/turn-stop-decision` and `session/event`
  subagent records; command-only handlers, matcher modes, single-quoted
  substitution, `deny > ask > allow` merge, first `continue: false` sticky,
  exit-2 blocks with trimmed stderr, non-blocking failures, 1 MiB output cap,
  10 000-character context cap, door 11 Claude tool-name table
  (`plugins/hooks/src/shared/protocol/tool-names.ts`), door 5 env allowlist and
  denylist, door 3 trust keyed by workspace and file sha256, redacted
  `hook/invoked`/`hook/result` events.
- Deliberate gaps: unsupported handler types (`http`, `mcp_tool`, `prompt`,
  `agent`) are skipped with a warning; `updatedInput`, `systemMessage` and
  `continue: false` are recorded only; `PreToolUse` `allow` never bypasses the
  tool guard; no managed/policy hook layer.

### webhook (`@decaf-ts/harness-webhook`) — dsh webhook + webhook-github

- Source: upstream `experimental/webhook`, `experimental/webhook-github`
  (vendored reference only; no runtime import).
- Package: `plugins/webhook` (`@decaf-ts/harness-webhook`, manifest id
  `webhook`), a v2 plugin with `src/shared` (contracts, settings, shared
  validator), `src/backend` (`WebhookRuntimeService`, `GithubWebhookController`,
  signature helpers, local-only settings route) and `src/ui`
  (HTTP client and the "GitHub webhooks" tab of Settings > Git,
  drawn from the shared `WebhookSettingsForm` model).
- Turn: as upstream, a rule ends when its session is published; turning the
  plugin off or closing the server does not wait for the turn.
- Settings: that model is also the stored row (`harness_webhook_settings`, no
  generated route), saved by `WebhookSettingsService` through
  `POST /webhooks/settings` and applied without a restart; the plugin
  configuration is only the initial value while no row exists. Only the name of
  the secret's environment variable is stored.
- Ported behavior: one exact `POST /webhooks/github/<segment>` ingress exempt
  from the bearer and JSON-parser gates while the plugin is enabled, raw-body
  HMAC-SHA256 verification before JSON parse with `timingSafeEqual`, 400/401/403/404/413/415/503
  statuses, 202 fire-and-forget dispatch to frozen delivery snapshots, trusted
  code rules registered through `WebhookRuntimeService.register`, session
  creation via the workspace/session/permission/preset seams with
  `user/message.source.kind = "webhook"` (door 7), rule failure isolation, and
  secret-free logging.
- Deliberate gaps: no built-in rule ships in the plugin (rules are trusted
  trusted code registered by other plugins/embedders); the configured secret is
  read from the named environment variable at request time and never stored or
  returned.

## 4.2 Parity + demo CI gates (phase 8)

The six parity capability plugins have a machine-checked parity/demo gate set
(the standalone `office` plugin is backend-only and has no parity gate). It is
test infrastructure only (it changes no product surface) and every gate writes
one evidence artifact per plugin under `workdocs/parity/evidence/<plugin>/`
(git-ignored; CI uploads it).

| Gate | What it proves | Evidence |
|---|---|---|
| Transcript parity (`tests/parity/transcript-parity.mjs`) | For each plugin, replaying the vendored upstream session snapshot through the real decaf `SessionLogService` folds to the same role/order/content transcript as the independent upstream fold. | `transcript.json` (source pin, event types, roles, per-message digests, negative proof) |
| REST/SSE contract (`tests/parity/contract/plugin-contract.test.ts`) | Each plugin activates through loader v2, contributes its `@panel` settings model, serves its documented REST endpoints, and disable/enable unwinds/restores the contribution with a monotonically advancing catalog revision and matching `plugin.catalog` SSE frames. | `contract.json` (panel id/component, endpoint snapshot, removed/added revisions) |
| UI capture (`tests/parity/ui/capture.e2e.ts`) | Each plugin card, the contribution demo plane, the terminal surface and the chat surface render fully (fail-closed readiness) before a PNG is written. | `ui/run-<n>/<plugin>/*.png` + `ui/run-<n>/manifest.json` |
| UI validator (`tests/parity/ui/validate.mjs`) | No blank/near-blank/loading-shaped capture, no sub-8KB PNG, no loading/error marker in the manifest text, and every expected capture present. | `ui/run-<n>/capture-validation.json` |
| Negative proof (`tests/parity/ui/negative-proof.mjs`) | A deliberately regressed capture (blank sub-8KB, centred loading placeholder, `Loading…` manifest text, and a real capture replaced by a blank image) is rejected, while a populated control passes. | `ui/negative-proof.json` |
| Repeat-run proof (`tests/parity/ui/repeat-run.mjs`) | Two independent capture runs agree on the capture set, dimensions and raster metrics. | `ui/repeat-run.json` |

Per-plugin upstream transcript sources: files → `mention-path-presence`,
gen-ui → `present-svg`, modlens → `minimal-read-image`, terminal →
`question-composer-recommended`, workflow → `subagent-fork-schedule`; memory has
no dedicated upstream runtime snapshot, so the generic `present` turn is the
baseline (recorded in the fixture). The UI gate runs against the built Angular
client and the deterministic `tests/e2e/harness-fixture-server.mjs` host; the
client build needs the browser `process.env` declaration in
`src/frontend/src/app/env.d.ts` (the type counterpart of the pre-bootstrap shim).

Commands (from `harness/`):

```bash
npm run parity:transcript   # per-plugin transcript parity + negative proof
npm run parity:contract     # per-plugin REST/SSE contract lifecycle
npm run parity:ui           # capture run 1+2, validate, negative proof, repeat-run
npm run parity:all          # all of the above
```

CI: `.github/workflows/parity-gates.yml` builds the library, plugins and client,
runs every gate and uploads `workdocs/parity/evidence/**` plus the summaries.

## 4.3 Plugin-engine validation: extension surfaces, panels and slots

Validated against the implementation on the SAA-2299/SAA-2300 refactor (not
against prose). It answers the three customization questions and records the
real limits so the next parity pass does not inherit an overclaim.

### 4.3.1 How is the harness customizable forever?

A harness plugin is an npm package with a `package.json#decaf.plugin`
manifest (v2 `apiVersion`/`id`/`capabilities`/`dependsOn`/`entry`, or the v1
`bundles` list). The loader discovers packages, admits only allowlisted ids,
imports the entry through `ObjectLoader`, and registers everything the module
exports through reversible `effect()` disposers (`src/backend/plugins/PluginLoaderService.ts:315-353`,
`:365-416`, `:426-521`, `:1264-1338`). Decorator contributions are collected
from the entry module by `collectModuleContributions` (`src/backend/plugins/contributions/context.ts`),
and bundles may register imperatively through `BundleContext` (`src/backend/plugins/types.ts:51-98`).

Everything below is plugin-reachable. Backend and UI use the same manifest and
contribution catalog but different application points.

| Surface | Registration / declaration | Applied at | Example |
|:--|:--|:--|:--|
| Panels | `@panel` (`ui-decorators/src/plugin/decorators.ts:134-174`), `registerPanel` (`src/backend/plugins/contributions/ContributionRegistry.ts:191-196`), `ctx.registerPanel` (`src/backend/plugins/contributions/context.ts:415-421`) | server catalog (`GET /plugins/ui-contributions` + `plugin.catalog` SSE); client `ContributionCatalog` (`src/frontend/src/app/runtime/contributions/catalog.ts`) and side panel registry (`plugins/side-panel/src/ui/registry.ts`); the pre-merge `decaf-slot` panel outlet is not ported into the merged shell. The terminal plugin's Workspace right-panel card is the `@panel` `terminal.panel` of its `src/ui`, which `provideHarnessPlugins` registers and the server never publishes, separate from the `@panel` `terminal.settings` of its model | `plugins/terminal/src/shared/models/TerminalSettings.ts`; `plugins/terminal/src/ui/panels.ts`; `plugins/core/src/ui/plugin/provide.ts` |
| Pages | `@page` (`ui-decorators/src/plugin/decorators.ts:228-245`), `registerPage` (`ContributionRegistry.ts:206-211`) | server catalog; the merged client routes are the fixed `AppRoutes` set (`/login`, `/home`, `/workspace`, `/settings`, `/settings/:plugin`), and the pre-merge `decaf-page-outlet` is not ported | tests/integration/server/fixtures/plugins/harness-catalog-fixture/entry.mjs |
| Flows | `@flow` (`ui-decorators/src/plugin/decorators.ts:298-325`), `registerFlowStep` (`ContributionRegistry.ts:221-226`) | server catalog only in the merged shell (no client flow host yet) | tests/integration/server/fixtures/plugins/harness-catalog-fixture/entry.mjs |
| Slots | panel `slot: string` field (`ui-decorators/src/plugin/types.ts:59-63`); host shell slots `shell.top\|main\|bottom\|footer\|right\|absolute` in `SLOT_REGISTRY` (`plugins/core/src/ui/slots`) | plugin v1 slot vocabulary is published in the catalog; host shell regions are filled by `@uislot` page models (`HarnessPageModel`; in any other layout `@uislot` draws a component or a model in place) through `PageSlotsService` (`src/frontend/src/app/services/page-slots.service.ts`) and rendered by `DcfHarnessSlotOutletComponent`; the pre-merge `decaf-slot`/`decaf-desktop-overlay` outlets are not ported | `plugins/memory/src/shared/models/MemorySettings.ts:48-61` |
| Services | decaf `@service("key")` class; optional `ctx.registerService` (`src/backend/plugins/contributions/context.ts:408-414`) | `Service.get` from any bundle | `plugins/terminal/src/backend/services/TerminalInteractionService.ts:115`, `plugins/terminal/src/backend/bundle.ts:55-66` |
| Controllers / routes | `ctx.registerController` (`src/backend/plugins/types.ts`), optional `{ always: true }` via `HarnessBundle.registerAlways` for always-served settings routes | mounted live through the `PluginHttpRegistry` gateway and unmounted on disable (`src/backend/plugins/PluginHttpRegistry.ts`); `{ always: true }` routes stay reachable while the plugin is disabled | `plugins/terminal/src/backend/http/TerminalController.ts:41`; `plugins/files/src/backend/http/FilesSettingsController.ts:25` |
| Models | `ctx.registerModel` (`src/backend/plugins/types.ts`), `registerAdapterModel` (`PluginLoaderService.ts`); settings models may pass `{ always: true }` from `registerAlways` | excluded from the static Nest snapshot and mounted live as gateway-generated `FromModelController` routes (`PluginHttpRegistry.ts`, `src/backend/server/module.ts`) | `plugins/workflow/src/backend/bundle.ts:77-78` |
| UI screens / components | `PanelContribution.component` / page + flow `component` (`ui-decorators/src/plugin/types.ts:82-85,104-107,125-128`) | shared screens live in the plugins (`plugins/*/src/ui`, `@decaf-ts/harness-<id>/ui`), in the core plugin (`plugins/core/src/ui`, `@decaf-ts/harness-core/ui/common` and `@decaf-ts/harness-core/ui`), and `src/ui` keeps only what belongs to no plugin (`stories/`, `testing/`), composed by `src/frontend` page models; catalog component payloads have no generic client renderer yet in the merged shell (the pre-merge `contribution-renderer` is not ported) | `src/frontend/src/app/pages/workspace/WorkspacePage.ts` |
| Themes | `@theme` (`ui-decorators/src/plugin/decorators.ts:377-392`), `registerTheme` (`ContributionRegistry.ts:236-241`) | published in the server catalog and served from `/plugins/:id/theme/:file` (`src/backend/server/controllers/plugins.controller.ts`); the pre-merge client `ThemeService` is not ported into the merged shell | `plugins/creator` theme contribution |
| Locales | `@locale` (`decorators.ts:445-460`), `registerLocaleNamespace` (`ContributionRegistry.ts:251-256`) | published in the server catalog; the pre-merge `PluginI18nService` namespace merge is not ported into the merged shell (core en/pt i18n remains wired in `app.config.ts`) | `plugins/gen-ui` / `plugins/files` locale files |
| Assets | server-served plugin UI/theme assets: `GET /plugins/:id/ui/index.js` and `GET /plugins/:id/theme/:file` (`src/backend/server/controllers/plugins.controller.ts`); plugins with own assets serve them from their controllers | `/plugins/:id/...` URLs; the pre-merge client `plugin-asset-resolver` is not ported | `plugins/gen-ui/src/backend/http/GenuiController.ts` serves its own assets |
| LLM providers | `@llmProvider` (`src/shared/llm/decorators.ts`), `ctx.registerLlmProvider` (`src/backend/plugins/types.ts`) | `LlmSelector.registerProvider` (lists) and `LlmSelector.registerAdapter` (serves, lists nothing) (`src/backend/core/llm/LlmSelector.ts`) | `plugins/providers/src/backend/services/ProvidersService.ts` |
| Tools | `ToolRegistry.register` (`src/backend/core/tools/ToolRegistry.ts:304-329`) | tool loop | `plugins/terminal/src/backend/bundle.ts:84-86` |
| Skills | `SkillRegistryService.registerProvider` (`src/backend/core/skills/SkillRegistryService.ts:256-300`) | prompt assembly; rank precedence at `:444-469` | `plugins/workflow/src/backend/bundle.ts:109-112` |
| Capability replacement | `HarnessRegistry` replace/restore allowed core seams (`tools`, `prompts`, `llm`, `sessions`, `agents`) via `ReplaceableService`; protected seams refused (`src/backend/core/registry/ReplaceableService.ts`, `src/backend/core/registry/HarnessRegistry.ts`) | injected consumers | WP5 / D1 |

**Plugins extending plugins.** The manifest has no `extends`/`overrides` field;
`dependsOn` is enforced for activation order (semver-gated, cycle-checked,
topological) and service injection is reactive. Composition combines declarative
dependency ordering with explicit nesting:

- A bundle can compose nested plugin definitions through `defineBundle({ plugins })`;
  the SDK runs each nested `setup` and unwinds them in reverse
  (`harness/harness-plugin-sdk/src/define.ts:145-212`, tested at
  `harness/harness-plugin-sdk/tests/unit/define.test.ts:169-229`).
- Class-level contribution inheritance works: an undecorated subclass inherits
  its base contributions and a decorated subclass accumulates them
  (`ui-decorators/src/plugin/decorators.ts:56-73`).
- Name-scoped overrides are real: same-plugin re-registration replaces the
  entry and publishes `updated` (`ContributionRegistry.ts:482-507`); LLM
  providers are globally keyed and a later plugin replaces the earlier
  provider, restoring it on dispose (`ContributionRegistry.ts:271-334`,
  `src/backend/core/llm/LlmSelector.ts:159-183`); session event types are replaced by
  name and restored on dispose (`src/shared/session/models.ts:313-336`).
- Cross-plugin UI contributions with the same `kind:id` **do not override**:
  the server key includes `pluginId` (`ContributionRegistry.ts:91-96`), both
  entries survive (`tests/unit/plugins/contribution-partitioning.test.ts:43-71`),
  and a plugin cannot re-attribute another's contribution
  (`tests/unit/plugins/contribution-context-exposure.test.ts:67-90`).
  Locale key collisions are the exception: namespaces merge last-wins
  (`plugin-i18n.service.ts:221-231`). Tools, prompt sections, and skill
  providers reject duplicate names instead of overriding
  (`ToolRegistry.ts:310-313`, `SystemPromptService.ts:425-428`,
  `SkillRegistryService.ts:274-278`).

**Runtime mounting (WP3).** Plugin models and controllers are excluded from the
static Nest snapshot and mounted live through `PluginHttpRegistry` at any point
in the plugin lifecycle; disable/update unmount them (`404`) and re-enable
restores them. Always-served settings controllers and models registered through
`HarnessBundle.registerAlways` mount with `{ always: true }` and remain reachable
while the plugin is disabled. Plugin routes are intentionally not part of the
static OpenAPI/Swagger document. `/plugins/:id/ui/index.js` and
`/plugins/:id/theme/:file` are served by the plugins controller, so plugin UI
modules and themes load from the harness host rather than an external static
host. The logical core seams are documented above; OS-level isolation remains
out of scope (D1/D8), and the dynamic VM runner was intentionally dropped (D8).
### 4.3.2 Do `@panel`s also have `@slot`s?

There is no plugin `@slot` decorator and no `SlotContribution` type. A panel
*targets* a slot through its `slot: string` field
(`ui-decorators/src/plugin/types.ts:59-63`); plugin slots belong to the host and
are matched by the frozen v1 vocabulary `sidebar`, `dock`, `chat-region`,
`pages`, `desktop.overlay`. Dotted targets such as `sidebar.right.pane.tab`
resolve to the root `sidebar` target (no nested tab/pane model); `workspace.dock.bottom` is the bottom part of the Workspace page.
In the browser a slot belongs to whoever declares it with `registerPanelSlots` (`@decaf-ts/harness-core/ui/shell`): the workspaces plugin
(`plugins/workspaces/src/ui/slots.ts`) owns this one, `sidebar.right.pane.tab` and `chat-region.footer.branch`. The merged
client shell has its own framework-neutral host slot registry in `plugins/core/src/ui/slots`
(`@decaf-ts/harness-core/ui/slots`, kinds `single`/`keyed`/`list`/`chain`/`hoc`) with shell
regions `shell.top`, `shell.main`, `shell.bottom`, `shell.footer`,
`shell.right`, `shell.absolute`, filled by `@uislot` page models through
`PageSlotsService` and rendered by `DcfHarnessSlotOutletComponent`; the plugin v1
`decaf-slot`/`decaf-desktop-overlay` panel outlets are not part of the merged
shell.

The panel body is a decaf model rendered through the model-decoration chain,
**not** through a symbol named `DynamicModelBuilding` (no such class exists):

1. `@panel` stores the contribution and defaults `component` to the class name
   (`ui-decorators/src/plugin/decorators.ts:160-173`).
2. `@uimodel` stores the root tag/props (`ui-decorators/src/model/decorators.ts:55-67`);
   `@uilayout` is grid layout metadata that also applies `@uimodel`
   (`ui-decorators/src/model/decorators.ts:291-314`); `@uielement` stores each
   property's element tag/props (`ui-decorators/src/ui/decorators.ts:221-244`),
   and `@uilayoutprop` stores its grid cell (`:504-516`).
3. `Rendering` turns that metadata into a field definition tree
   (`ui-decorators/src/ui/Rendering.ts:173-181`, `:305-330`, `:499-577`, `:659-669`).
4. The client renders decorated models through the decaf rendering engine
   (`Renderable.render` → `RenderingEngine.render` →
   `NgxRenderingEngine.fromFieldDefinition` + `createComponent`); for example
   the settings page renders each `settingsEntries` model through
   `DcfRendererComponent`. The pre-merge plugin `contribution-renderer` host is
   not part of the merged shell.

So "a panel has slots" is only true in the sense that a panel is addressed to a
host slot; the panel's internal structure is a decorated model tree, and the
`pages` root has no panel outlet (the merged client routes are the fixed
`AppRoutes` set).

### 4.3.3 How does one control the slots?

The host shell has the `SlotRegistry` in `plugins/core/src/ui/slots` (`@decaf-ts/harness-core/ui/slots`) for
`shell.*` regions, driven by `@uislot` page models; it is not a plugin slot API.
Plugin panel slots have no `addSlot`/`replaceSlot`/`removeSlot`/`reorderSlot`
API: slot control is panel-contribution control plus ordering fields. The
pre-merge client panel outlet is not ported into the merged shell.

| Operation | Developer action | Code |
|:--|:--|:--|
| Add | `@panel({ id, slot, ... })` on a class, or `registerPanel`/`registerLocal`, or a v2 manifest entry scan | `ui-decorators/src/plugin/decorators.ts:134-174`; `ContributionRegistry.ts:191-196`; `src/backend/plugins/contributions/context.ts:415-421` |
| Replace (same plugin) | Re-register the same `kind:id`; the entry is overwritten as `updated` | `ContributionRegistry.ts:482-507`; `ui-decorators/src/plugin/decorators.ts:56-73` |
| Remove | Dispose the registration, disable the plugin, or call `clear()` | `ContributionRegistry.ts:421-430,500-507`; `PluginLoaderService.ts` |
| Reorder | Set `order` (ascending); the merged client catalog also supports priority shadowing/dedupe; there is no imperative reorder method | server `ContributionRegistry.ts:98-105`; `src/frontend/src/app/runtime/contributions/catalog.ts` |
| Width | `width: "sm" \| "md" \| "lg" \| <CSS width>` (contract on panel contributions; outlet mapping belongs to the pre-merge client outlet) | `ui-decorators/src/plugin/types.ts` |
| Layer / stacking | `layer`, `z`, `position`, `pointerEvents` on the overlay contract | `ui-decorators/src/plugin/types.ts` |
| Contribution key | Server `${pluginId}:${kind}:${id}`; client/SDK `kind:id` | `ContributionRegistry.ts:91-96`; `harness/harness-plugin-sdk/src/shared/contributions.ts:31-33` |

Override precedence: the server catalog sorts `order` then `id`
(`ContributionRegistry.ts:98-105`), the SDK sorts the same way
(`harness/harness-plugin-sdk/src/shared/contributions.ts:146-154`); same-plugin
keys replace and different plugins partition. The merged client
`ContributionCatalog` (`src/frontend/src/app/runtime/contributions/catalog.ts`)
implements ordered registration, priority shadowing/dedupe, nested anchor
declarations, and theme isolation, but the plugin panel outlet that would mount
`@panel` contributions by slot is not yet ported.

Decorator example (real first-party panel):

```ts
@panel({ id: MEMORY_SETTINGS_PANEL_ID, pluginId: "memory", slot: "sidebar.settings", title: "Memory", description: "...", order: 7 })
@uimodel("ngx-decaf-crud-form", { class: "dcf-memory-settings-model" })
@model()
export class MemorySettings extends ... {}
```

(`plugins/memory/src/shared/models/MemorySettings.ts`; the same
pattern is in `plugins/files/src/shared/models/FilesSettings.ts:54-67`.)

Manifest example:

```json
{
  "decaf": {
    "plugin": {
      "apiVersion": 2,
      "id": "memory",
      "capabilities": ["panels", "models", "tools", "services", "skills", "events"],
      "entry": "./lib/esm/index.js"
    }
  }
}
```

(`plugins/memory/package.json`; manifest parsing: `PluginLoaderService.ts:1184-1257`,
standalone parser `ui-decorators/src/plugin/manifest.ts:219-252`.)

Known gaps to close before claiming more: plugin panels have no `@slot`
decorator or outlet ported into the merged client, no imperative reorder, no
cross-plugin panel override, no nested slot/tab model, and no `pages` panel
outlet; `movable` and `collapsible` are not wired in the merged shell, and
`layer`/`z`/`position`/`pointerEvents` contracts have no ported client outlet.
Tests cover add, same-plugin replace, remove/unwind, and partition semantics
(`tests/integration/server/plugins-v2-catalog.test.ts`;
`tests/integration/server/plugins-v2-baseline.test.ts`) but not plugin weight
ordering or cross-plugin override because neither is implemented.

## 5. Upstream-independence invariants

- No file under `src/**` references any vendored upstream tree — verify with
  `grep -rn "upstream/" src/ --include="*.ts"` (must return zero matches).
- No shipped code under `plugins/**` imports or reads the vendored trees —
  verify with `grep -rn "upstream/" plugins/*/src plugins/*/skills
  plugins/*/package.json` (must return zero matches); each port's
  `plugins/<name>/AGENTS.md` restates the rule locally.
- Theme tokens and assets are copies, never imports (plan §0.10).
- `workdocs/comparison/compare.mjs` treats upstream as an optional external
  reference app and skips gracefully when absent; it lives outside the
  published package (plan §5.5).
- The vendored upstream stays at its own pinned git checkouts with clean
  status. `UPSTREAM_REFS.md` is the canonical pin record: it lists all eight
  vendored repositories (`upstream/deepseek` plus the seven trees under
  `upstream/plugins/`) with origin, pinned commit, HEAD subject, and port
  status, and holds the refresh procedure — fresh-checkout re-vendoring, pin
  re-resolution on every harness port update **and at every delivery-phase exit
  (the per-phase refresh gate in `UPSTREAM_REFS.md`)** with this §5 pin updated
  in the same change, and `git -C upstream/<repo> status --porcelain` empty for
  every repo. Current `upstream/deepseek` pin: commit
  `741a7ae1a55f760398cf93ae3fd9dbd97cb07e90` (`0.3.0-alpha.1`); the seven
  plugin pins moved on 2026-12-11 and are recorded in `UPSTREAM_REFS.md`, and
  `terminal` was re-pinned on 2026-12-13 (`1d543e01` → `ab1c8487`, `0.21.1`,
  pin-only, SAA-4368). The `workflow` manifest pin is `4f191704`
  (`0.6.0-rc.3`); its reference checkout is intentionally stale at `0eb27b0`
  and was not modified, while the ported bundled skills were reconciled to the
  manifest pin (SAA-4410/`SAA-4356`, §4.1/§7).
- Upstream is never a runtime, build, or publish input; the user deletes it
  after delivery at their discretion.

## 6. Updating parity when upstream changes

0. **Every phase exit runs the refresh gate, not only an explicit upstream
   bump.** Re-read all eight pins (`git -C upstream/<path> rev-parse HEAD`),
   diff them against `UPSTREAM_REFS.md`, and if any moved execute steps 1–5 and
   record a dated refresh entry (see the per-phase refresh gate in
   `UPSTREAM_REFS.md`).
1. Re-vendor the new upstream deepseek version as a fresh git checkout under
   `upstream/deepseek` — never edit the vendored tree in place. Re-resolve
   every vendored pin per `UPSTREAM_REFS.md` and update that file plus the §5
   pin in the same change (pins must always be current).
2. Diff the upstream commits for the areas in the §1/§2 tables.
3. For each changed upstream area, use its row's decaf column to locate the
   files/services that must be reconciled; the "what replaced what" notes and
   §3/§4 record deliberate divergences so they are not mistaken for
   regressions.
4. Make the harness change, update this document in the same change
   (maintenance rule in `AGENTS.md`), and keep the `src/*/AGENTS.md` files
   current.
5. Re-run the §5 invariants plus the build/test suite.

## 7. Vendored pin refresh coverage (SAA-2194, 2026-12-02)

The old→new hashes and upstream versions are in `UPSTREAM_REFS.md`. This
section records, per moved repository, whether the upstream delta touched a
ported capability, and what was done. `files` did not move. The refresh
re-resolved every remote HEAD and re-vendored `gen-ui`, `memory`, `modlens`, and
`sidebar` as fresh checkouts; `deepseek`, `terminal`, and `workflow` were
verified at their new HEAD.

### Workflow bundled-skill reconciliation — `retro` removed, `domain-modeling` re-pinned (SAA-4410/SAA-4356, 2026-12-13)

**Outcome: bundled-skill content only; no decaf source change; the recorded
bundled-skill parity gap is closed.** P3-4 of the DECAF-895 first-wave port.
The ported `plugins/workflow/skills/` content was reconciled to the already
manifest-pinned upstream `4f191704` (`dsh-pstack@0.6.0-rc.3`):

- `retro` is removed from the vendored bundled set (`skills/vendored/retro/**`
  deleted and its `skills-lock.json` entry dropped), matching upstream #109.
- The `domain-modeling` pin moves `64dedfb8` → `de544d8d`, matching upstream
  #113.
- Every other vendored entry and the mandated `make-bot-ui` /
  `statechart/scripts/test` drops are unchanged; the audited backend/shared
  `src` surface (`SAA-1886`) is unchanged.

The reference checkout under `upstream/plugins/workflow` is intentionally stale
at `0eb27b0` and was not modified; the manifest pin in `UPSTREAM_REFS.md`
remains the parity reference. No package, build, or release input changed.

### Pin-only plugin refresh — terminal `1d543e01` → `ab1c8487`, modlens unchanged (SAA-4368, 2026-12-13)

**Outcome: pin-only; no decaf source change.** P3-8 of the DECAF-895 first-wave
port. Both remote HEADs were re-resolved with `git ls-remote <origin> HEAD`;
`terminal` moved 9 commits (`0.20.2` → `0.21.1`) and was re-vendored as a fresh
checkout at `ab1c8487` (clean), while `modlens` re-resolved to its existing
`1eb7a85c` (`3.28.1`) pin and needed no re-vendor. The `terminal` delta is the
upstream launcher/update plumbing, Ink chat/settings UI, optional timeline and
exec-host bundle projections, an i18n sweep, and the upstream kernel move to
DSH `0.3.0-rc.1`; the audited ported-capability files
(`src/dsh-adapter/approvals.ts`, `providerGuard.ts`, `question-wait-notice.ts`)
are unchanged; questions now belong to the core `InteractionService` and
`/interactions`, while the `TerminalApprovalService` / `TerminalSurfaceService`
approval surface is unaffected (§4.1). Old→new pins are in
`UPSTREAM_REFS.md` (2026-12-13 entry). No `plugins/**` source, package, build,
or release input changed.

### Upstream reference pull — deepseek `841f76d3` → `741a7ae1` plus every plugin pin (SAA-3756, 2026-12-11)

**Outcome: reference-only refresh; no decaf source change was made.** All eight
remote HEADs were re-resolved and every moved tree was checked out at the new
hash and left clean; the old→new pins and per-repo versions are in
`UPSTREAM_REFS.md` (2026-12-11 entry). `deepseek` moved from
`0.2.3-alpha.3` to `0.3.0-alpha.1` (1481 commits, including an unrecorded drift
through `0.2.3-alpha.4`). Its 0.3.0 breaking changes are upstream-internal
seams the decaf port reimplements independently — `ctx.sessionData`/State Map,
projection drive/publication semantics, `ctx.agents` creation, continuable
subagent providers, the working-directory context split, the exec-host rename,
and the removed declarative `agents` config — so §1/§2 semantics are unchanged.
New upstream capability (session auto-resume, exec-host/SSH, remote config,
latest-reminder, device hub, rewind, freeform GenUI `visual`, memory skill
lifecycle) and the per-plugin deltas are inventoried with a prioritized port
plan and sign-off list on SAA-3756 (`upstream-port-plan`). `terminal`
(`approvals.ts`/`providerGuard.ts` untouched), `modlens` (engine unchanged),
and `files` (unchanged) need no reconciliation; `sidebar` remains
vendored-not-ported; `memory`, `gen-ui`, and `workflow` carry additive or
reconcilable capability deltas described in that plan.

### Phase 0.6 refresh — terminal `f3f7e7ce` → `4c1ecee7`, workflow `dbf27e87` → `a8a7311f` (SAA-2469, 2026-12-05)

**Outcome: no decaf source change; pins reconciled.** All eight vendored trees
were re-read and were clean. Six were unchanged; `terminal` was 72 commits ahead
and `workflow` 10 commits ahead of their manifest pins. Raw drift evidence is
archived in
`workdocs/parity/2026-12-05-upstream-refresh-terminal-workflow.md`.

- terminal: the delta is Ink UI (`src/ink`, `src/components`, `src/screens`),
  dropped plugin-host/IDE-channel/update/launcher integration, a status-bar
  `cacheScope` setting, and question-wait/approval queued-state notices
  (`src/dsh-adapter/question-wait-notice.ts`, `approvals.ts`, `plugin.ts`). None
  of that changes the audited capability surface the port reimplements
  (core questions, `TerminalApprovalService`, `TerminalSurfaceService`); the decaf interactions already emit durable state
  events. `providerGuard.ts` and the rest of the ported adapter contract are
  unchanged. No harness change.
- workflow: the delta is entirely `frontend` manual-skill UI, governance
  scripts/docs (`scripts/manual-skills*`, `docs/*`, `native/*`, `playground/*`),
  and a `skills/authored/docs-drift` restructure plus a `pstack` 0.15.50 bump.
  The ported backend/shared `src` surface is byte-identical; the bundled
  `plugins/workflow/skills/` content stays at the audited `0d26fc4c` commit, so
  refreshing it to 0.6.0-rc.2 remains the recorded audit-gated parity gap. No
  harness change.

### Workflow skill-content refresh — `a8a7311f` → `0eb27b04` (SAA-3220, 2026-12-08)

**Outcome: bundled-skill content only; no decaf source change.** A
`merge origin/main` in `upstream/plugins/workflow` fast-forwarded the
reference checkout from `a8a7311f` to `0eb27b04` (`v0.6.0-rc.3-4-g0eb27b0`)
before the SAA-3203 delivery, which reconciled the pending skill-content gap
noted above. The differential is confined to the bundled-skill surface: a new
`no-prose` skill, prose edits in `poteto-help`, `poteto-mode/playbooks/eval.md`,
`domain-modeling`, and `retro`, and the refreshed `skills-lock.json`. The
audited backend/shared `src` capability surface (`SAA-1886`) is unchanged, and
the mandated `make-bot-ui` and `statechart/scripts/test` drops are preserved.
`plugins/workflow/skills/` was reconciled to the new pin and the bundled-skill
completeness baseline moved 68 → 69. No file under `upstream/**` was modified.

### deepseek `2e39e704` → `841f76d3` (0.2.2 → 0.2.3-alpha.3)

**Outcome: no decaf source change.** The delta is upstream-internal
architecture plus additive/out-of-scope surface; the §1/§2 capability semantics
the port reimplements are unchanged.

- Ported-adjacent internal refactors, not line-ported (the decaf equivalents in
  §1/§2 are independent reimplementations): `packages/core/tools` split
  (`tool-executor-native` removed; `native-registry`/`entries`/`agent-tools`
  added), `core/session` fork/validation, `core/agent-loop` inbox/runtime-context,
  `core/agent` dispatch/model-selection, and `core/system-prompt`
  admission/projection (mid-session system-prompt supersession).
- Additive surface: `fs.writeBytes` (verbatim byte writes for
  attachments/rendered documents — the §3 attachment/document areas are
  dropped), the `action-cards/decision` session event type (the decaf
  `SessionEventTypeRegistry` is open and accepts unregistered types, so no
  built-in was added), subagent default-model selection, office/frame-forwarding,
  sandbox weaker-mode no-op, side conversations / `parentSession`, SQLite
  session archival, todo reminder, and client `/client` subpaths.
- No behavioural change in `shell/shell`, `todo`, `web/web`, `skill/skill`,
  `guard`, or `settings/settings` sources.

### terminal `0caaae2c` → `f3f7e7ce` (0.20.1 → 0.20.2)

**Outcome: no decaf source change.**

- The ported adapter surface (`src/dsh-adapter/plugin.ts`, `approvals.ts`,
  `providerGuard.ts`) is unchanged.
- The delta is the dropped Ink front-door/UI, side panels and plugins panel,
  image preview, VS Code jumpback/notify helper, i18n, settings-host/plugin
  manager (dropped plugin-host admission), and the adapter compatibility
  contract constant bump (`UPSTREAM_VALIDATED_VERSION` / `HOST_REPLICA_VERSION`
  `0.2.2-rc.3` → `rc.5`), which has no decaf counterpart.

### workflow `0d26fc4c` → `dbf27e87` (0.5.0 → 0.6.0-rc.2)

**Outcome: no decaf source change; the bundled skill-content refresh is recorded
as the remaining audit-gated parity gap.**

- `pstack_models`: upstream removes the bounded provider/model caps and adds
  route-scoped validation for a multi-provider catalogue. The decaf
  `WorkflowCatalogueService` deliberately serves exactly one harness provider
  (§4.1), so this is not applicable.
- `pstack_subagent`: upstream writes the route into `agentOptions`, drops `cwd`,
  and moves to `ToolArgsError` — all bound to the upstream `dsh-subagent` host
  API. The decaf `WorkflowSubagentService` drives `AgentLoopService` with its own
  delegation contract, so this does not apply.
- The poteto maintenance subsystem (`src/poteto/maintenance*`, `storage`) and the
  role editor/store/wire/route refactors are host-UI/plugin-internal; the ported
  poteto toggle, roles, presets, and readonly enforcement are unchanged in
  intent.
- Skill set: `pstack/skills` moved to `native/pstack/skills`; `.agents/skills`
  replaces `decision-write`/`decision-audit` with `domain-modeling`, adds
  `pre-release-review`, drops `retro`, and restructures `setup-project-docs`.
  The port's bundled `skills/` remains the audited `0d26fc4c` content; refreshing
  it to the 0.6.0-rc.2 set is an audit-gated content change, not a silent copy,
  and is the recorded remaining parity gap.
- `make-bot-ui` (audit F-1) and the runtime `agent-browser` stub (audit F-2)
  remain excluded.

### gen-ui `90c36178` → `28c4509b` (0.16.0 → 0.17.0)

**Outcome: existing-capability fixes reconciled; the server-side additive
component contract is ported in phase 10, and the matching DOM renderers are in
`plugins/gen-ui/src/ui`.**

- Reconciled:
  - `src/shared/fence-repair.ts` — invalid JSON escape sequences are healed in
    tier-1 while preserving the literal backslash.
  - `src/shared/fence-resolve.ts` — a settled body prefers a whole-body syntax
    repair over a renderable prefix, so later components survive.
  - `src/tools/genui.tools.ts` — `unescaped_backslash` added to the diagnostic
    `likely_causes`.
  - `src/genui/spec.ts`, `src/genui/guard.ts`, `src/genui/runtime/schema.ts` —
    `diagram.kind` is optional and defaults to `flowchart`; only a
    present-but-invalid kind is an error.
  - `src/genui/submission-registry.ts` — grouped multi-select choices register as
    a bounded checkbox member (`isGroupedMultiChoice`, per-member `limit`)
    instead of a single radio answer.
- Ported server-side contract (phase 10): `schedule`, `gantt`, `x-post`,
  `linkedin-post` component kinds in `shared/genui/runtime/schema.ts` and
  `shared/genui/spec.ts`; their `schedule-data` helper (time-scale detection,
  axis ticks, range/event repair, gantt-axis inference, semantic validation) in
  `shared/genui/schedule-data.ts`; the new `GENUI_LIMITS` entries
  (`maxXThreadPosts`, `maxSocialImages`, `maxXPostText`, `maxLinkedInText`,
  `maxScheduleRows`, `maxScheduleItemsPerGroup`); the guard repair/validate
  branches in `shared/genui/guard.ts`; and the quick-reference lines in the
  bundled `skills/genui/SKILL.md` and `backend/prompts.ts`. These fences are now
  accepted, deterministically repaired, and semantically validated instead of
  rejected.
- Browser side: the `schedule` and social post renderers, the `social-text`
  counting/fold helper with `twitter-text`, and the renderer i18n keys are in
  `plugins/gen-ui/src/ui`; the `gantt` renderer is
  `components/gantt/`, on the library `ngx-decaf-gantt`.

### memory `341968ba` → `acbd5b6b` (0.5.48 → 0.5.59)

**Outcome: no decaf source change.**

- Additive: `src/host/bm25-recall.ts` (BM25 recall), `src/compaction.ts` /
  `snapshot-compaction.ts` (compaction), and arbitrary-locale `localizedText`.
- Host snapshot-history/lifecycle machinery: `memory-snapshot.ts` /
  `memory-snapshot-state.ts` add runtime ranges, freeze/deferred retirement,
  transient-recall filtering, and startup archival — host session-projection
  behaviour the decaf port does not implement (§4.1: the snapshot is composed
  once per turn on `agent/pre-step`, not retained as a snapshot history).
- `guidance.ts` now pins explicit section orders (148/149/150). The decaf bundle
  registers snapshot-history (140) and routing (150) through
  `SystemPromptService` and composes the per-turn strategy/view sections at
  `agent/pre-step`, so the ordering intent is preserved without the host-order
  constants.
- `core/composition.ts` `sourceConfiguration` gained a `strategyTypeId` argument
  and `core/definitions.ts` widened localized text; both are internal/host
  contracts not exposed by the decaf provider registry.
- Dropped areas unchanged in treatment (§4.1): git/GitHub sync, pack
  import/export, machine identity, plugin installer/registry, remote RPC, web
  client, cloud providers, and the review/subagent surfaces.

### modlens `e42fc495` → `f5d3d0d6` (3.27.5 → 3.27.6)

**Outcome: no decaf source change.**

- `dsh/index.js` accepts a labeled `attachment-id: sha256:…` line and re-sweeps
  route discovery on catalog events. Both belong to the upstream DSH host
  integration: the decaf port drops attachment ids (§4.1) and resolves providers
  from configured keys/commands rather than wrapping host routes.
- `skills/modlens` bumps the launcher pin to 3.27.6; the decaf port dropped the
  npx/bunx launchers and pinned CLI (the plugin is the engine).
- The engine (`schema`, `analyze`, providers, SSRF/net, image-input, redact) is
  unchanged.

### sidebar `2811573c` → `6e2d7f6d` (0.34.0-alpha.2)

**Outcome: pin refresh only; still NOT ported.** The tree is vendored for
reference; its client workbench capability remains absorbed by the harness
client shell (§4.1 intro).

## 8. Cordis gap-closure traceability (SAA-4800 delivery)

This section maps every gap from the SAA-4800 Cordis comparison report
(G-01…G-17) and every behavior-matrix row (1–25) to its implementation and
documented stance. Work packages are WP1–WP10; decisions D1–D10 are the
reviewed delivery decisions (see `/SAA/issues/SAA-4800#document-plan`).

### 8.1 Report gaps G-01…G-17

| Gap | Status | WP | Implementation / stance |
|:--|:--|:--|:--|
| G-01 Core not replaceable | **Addressed (D1)** | WP5 | `ReplaceableService` + `HarnessRegistry` seams allow reversible replacement of `tools`, `prompts`, `llm`, `sessions`, `agents`; `PROTECTED_SEAM_KEYS` (guard/approval/secrets/credentials/evaluator/loader/config/audit/policy/creator-policy) always raise `CoreSeamCapabilityError`. |
| G-02 `dependsOn` informational + skill drift | **Addressed** | WP2 + WP8.3 | `PluginLoaderService` enforces semver ranges, topological order, cycle paths, `missingDependencies`, and reactive `inject`; bundled creator skills and docs use the canonical `PLUGIN_CAPABILITIES` set with a freshness check. |
| G-03 Creator not model-facing + fixed scaffold | **Addressed** | WP6.1/6.2 | `harness_improve` exposes `create`, `plan`, `build`, `preview`, `diff`, `get`, `list`, `audit`, `cancel`; generic `files` proposal source; the scaffold writes a plugin in the current structure (server side, settings, tool; screens only in the repository). |
| G-04 Entry-only cache bust / stale nested modules | **Addressed** | WP4.1 | Versioned full-package module snapshots under `plugins/module-cache/<name>/<digest>`; multi-file ESM/CJS update reloads nested modules from a fresh snapshot. The cache is shared between processes: the prune leaves every folder another live process uses. |
| G-05 `update()` no activation rollback | **Addressed** | WP4.2 | Transactional `update()`: snapshot swap, full-graph reload, verification, and restore of the previous snapshot on failure; `PluginManagementError` carries both original and restore errors. |
| G-06 Approval not bound to preview / TOCTOU | **Addressed** | WP6.4 | Preview digest is recorded and bound to the approval and apply; apply re-hashes and rejects a mismatch with `409`; approval/apply are idempotent. |
| G-07 No build/test stage | **Addressed** | WP6.3 | Sandboxed build/typecheck/test stage under the creator sandbox with scrubbed environment, no network by default, timeouts/output caps, and failure blocking preview. |
| G-08 Coarse `harness_inspect` | **Addressed** | WP7 | `harness_inspect` query providers (`services\|events\|plugins\|tools\|skills\|prompts\|routes\|config\|api\|all`) with `id`/`detail`, bounded output, and secret redaction; no-arg snapshot retained. |
| G-09 Boot-only models / no-op model disposer | **Addressed** | WP3 | `PluginHttpRegistry` gateway mounts plugin-generated model routes live at any time (for-nest controller parity: paths, exposure, request context); no `@routePrefix` needed; disable/enable/update are live. |
| G-10 Event doc mismatch | **Addressed** | WP8.2 | Policy and docs align: plugin bus `dispatch`/`emit`/`observable` confined to `plugin:<id>/*` (`PluginChannelError`), `register`/`on` may subscribe to any channel, subscriptions disposed with the plugin, `clear()` removed. |
| G-11 Creator skill/PARITY drift | **Addressed** | WP8.3 | Bundled creator skills, `PARITY.md`, module AGENTS docs, and how-to docs updated to match code; capability-name freshness check added. |
| G-12 Approval channel availability | **Addressed** | WP6.7 | Approval broker (`/approvals`, SSE `/sse/approvals/stream`) plus console widget, or the terminal plugin's approval handler (`/terminal/interactions/:id/{answer,cancel}`) when active; both paths require a verified human credential or single-use nonce with a server-derived actor and fail closed `401` on loopback without one; `approvalChannel` reported; fail-closed diagnostics; guard stays `ask` for self-modification with no `auto` path. |
| G-13 Creator backups in OS temp | **Addressed** | WP6.5 | Default persistent `<HARNESS__HOME>/creator-sandbox` (override `CREATOR__CONSOLE__SANDBOX_ROOT`), bounded retention (`RETAIN_APPLIED_DAYS`, `MAX_WORKSPACES`), boot reconciliation. |
| G-14 Creator gated to source mode | **Addressed** | WP6.6 | Creator console/skills are loading-mode independent (D5); npm-mode deployments can run creator; source-only proposals remain confined. |
| G-15 No compatibility gate | **Addressed** | WP8.1 | `decaf.plugin.compatibility.harness` / `engines.harness` range and `apiVersion` 1\|2 checked pre-placement; entry/capability validation rejects unknown capabilities; status exposes `compatibility`/`harnessVersion`. |
| G-16 No effect labels/tree; swallowed errors | **Addressed** | WP1 + WP7 | Labelled `EffectRecord` tree in `PluginStatus.effects`/`harness_inspect`; awaited reverse-order unwind; `unwindErrors` reports sanitized failures/timeouts while remaining disposers continue. |
| G-17 Read-only list approval-gated | **Addressed** | WP8.4 | `harness_plugins` uses `requiresApprovalFor`: read-only `list` needs no approval; every mutating action is approval-gated. |

### 8.2 Behavior-matrix rows 1–25

| Row | Behavior | Status | Coverage |
|:--|:--|:--|:--|
| 1 | Runtime load | **Supported** | Async activation/unwind (WP1), dependency gate (WP2), live routes/models (WP3). |
| 2 | Runtime enable of discovered plugin | **Supported** | Allowlist + explicit `enable`; persistent state; reconciled at boot. |
| 3 | Runtime registration (tools/prompts/skills/UI/LLM/commands) | **Supported** | Reversible `effect()` registrations; async disposers (WP1); scope (WP2/WP5). |
| 4 | Runtime registration — services | **Supported** | `BundleContext.services` provider registry + `ServiceScope` + replaceable core seams (WP2/WP5). |
| 5 | Runtime routes/controllers | **Supported** | `PluginHttpRegistry` gateway ownership + runtime invoker parity; not in static OpenAPI (WP3). |
| 6 | Persisted models/generated REST | **Supported** | Boot exclusion from the static snapshot + runtime gateway mount of for-nest generated controllers; live gating (WP3). |
| 7 | Event API | **Supported (divergent by policy)** | Five dispatch modes unchanged; plugin dispatch confined to its namespace, arbitrary-channel subscribe allowed, `clear()` hidden (WP8.2). |
| 8 | Runtime unload | **Supported** | Awaited reverse unwind, non-routable `disabling` transition (WP1). |
| 9 | Cleanup ordering/partial failure | **Supported** | Labelled effect stack; `unwindErrors` surfacing; remaining disposers continue (WP1). |
| 10 | Async cleanup/awaited disposers | **Supported** | `EffectDisposer` sync/async, bounded per-disposer timeout (WP1). |
| 11 | Runtime uninstallation | **Supported** | Managed removal from the install root + logical source uninstall reporting `uninstalled` (WP8.5/WP4). |
| 12 | Reload/hot-swap explicit | **Supported** | Transactional `update()` with versioned full-graph snapshot reload (WP4.1/4.2). |
| 13 | File-watch HMR | **Supported (opt-in)** | `PLUGINS__WATCH=true` watcher, debounced, ignored internal paths; off by default (WP4.3, D8). |
| 14 | Dependency resolution/reactive coeffects | **Supported** | Manifest `dependsOn` semver/topological ordering + reactive `inject` (WP2). |
| 15 | Scoping/isolation/per-plugin context | **Supported (logical)** | `extend`/`isolate` logical scopes; OS isolation is a documented accepted gap (WP5/WP10, D1/D8). |
| 16 | Service replacement/precedence | **Supported** | Provider stacks + reversible allowed core seams; protected seams refused (WP2/WP5). |
| 17 | Persistence across restart | **Supported** | Preserved persistence + versioned update backups + persistent creator sandbox + persisted plugin config (WP4/WP6/WP9). |
| 18 | Permission/sandbox boundaries | **Supported (process trust)** | Trust model unchanged; hardened creator build profile; no OS-level isolation (WP6/WP10). |
| 19 | Approval gating of mutation | **Supported** | Approval broker + guard `ask`; human-only approval; no self-approval (WP6.7, D3). |
| 20 | Config/profile layering/runtime change | **Supported (documented mapping)** | Manifest config schema + patch overlay + runtime `updateConfig`/`onConfigChange`; harness profiles remain compiled lists, not Cordis row trees; boot-time env read once (WP9). |
| 21 | Agent-facing inspection | **Supported** | `harness_inspect` provider queries + config/route/effect catalogues, redacted (WP7). |
| 22 | Dynamic runtime packages | **Documented drop (D8)** | Dynamic VM runner intentionally dropped; runtime improvement uses approved plugin packages + confined creator builds (WP10). |
| 23 | Creator-mode authoring | **Supported** | `harness_improve` + generic `files` source + build/test + digest-bound approval + rollback (WP6). |
| 24 | Rollback/atomic replacement | **Supported** | Transactional `update()` + shared creator snapshot/rollback path (WP4.2/WP6). |
| 25 | Runtime mutation approval integrity | **Supported** | Preview digest binding + human-only approval + apply-time re-hash (WP6.4/WP6.7). |

## 9. Theme presets and terminal colours

- **Added:** the `for-angular` preset, with the colours and the grays of `@decaf-ts/for-angular`.
- **Added:** Settings > Theme with a palette preset and the light / dark / system mode (`plugins/core/src/ui/theme/`, exported through `@decaf-ts/harness-core/ui/common`; the app holds the settings registration, boot hook and i18n). `ThemeModeService` moved there from the app.
- **Changed:** the Workspace right-panel terminal screen takes `--dcf-harness-bg` / `--dcf-harness-fg` (both now hex) instead of the library grays.
- **Gap:** ANSI colours cannot be set through the library emulator, and it re-reads its colours on a mode change only (TICKET-21-12-2026-20).

## 10. New workspace from the home

- **Added:** `DcfHarnessNewWorkspaceDialogComponent` (`plugins/workspaces/src/ui/components/harness-new-workspace-dialog/`, exported through `@decaf-ts/harness-workspaces/ui`), the upstream `dsh web` "add workspace" flow (folder path, name, project, server folder browser) extracted from `HarnessWorkspacesPage`. It renders in the top layer (`popover="manual"`) and styles its controls through the kit props only.
- **Changed:** the home workspaces list (`HarnessWorkspacesList`) ends its toolbar row with a "New workspace" button that opens the dialog in place and reloads the list on `createdEvent`; `HarnessWorkspacesPage` hosts the same dialog instead of its inline copy. No route or navigation was added.

## 11. Shared modal

- **Added:** `DcfHarnessModalComponent` and `DcfHarnessModalSectionComponent` (`plugins/core/src/ui/components/harness-modal/`, exported through `@decaf-ts/harness-core/ui/common`), the functional contract of the owner's dsh `Modal` (header actions, footer, headless, width presets, fullscreen, resize, stacked Escape and focus handling) as Angular content projection. Sizes use the decaf `ElementSizes` names, measurements are not ported, and the modal renders in the top layer (`popover="manual"`). Existing dialogs do not use it yet.
- **Added beyond dsh:** the resize handle is a focusable separator, so the arrow keys resize too.

## 12. Shared path input

- **Added:** `DcfHarnessPathInputComponent` (`plugins/core/src/ui/undrawn/harness-path-input/`, exported through `@decaf-ts/harness-core/ui`), the functional contract of the owner's dsh `InputFolder` (breadcrumb, `startDir` limit, `pickMode`, host chooser, row titles) plus the up button and create-folder row of the new workspace dialog. It also picks files (`target="file"`), and reads only through sources its caller passes.
- **Changed from dsh:** a click on a folder always enters it; "Use this folder" chooses it. `listEntries` answers `{ path, entries }` instead of an entry array, so the source can choose its own root.
- **Not done:** the new workspace dialog keeps its own inline browser.

## 13. Skills parity

- **Added:** `SkillInvocationPolicy` (`modelInvocable`, `userInvocable`) on every catalog entry; the five filesystem roots above with 256 KiB, symlink and kebab-case guards; the validated `values.skills` settings group (`GET/PUT /settings`, live through `SkillRegistryService.configure` into `SkillFsProvider`); `GET /skills/:name/source` returning at most 256 KiB of the path a provider listed (400 invalid name, 404 unknown/excluded); the initial session catalog before the first request and the `complete`/`initial` fields on `skills/catalog-update`; `SkillInvocationService` for `/name`.
- **Added (client):** `ngx-decaf-harness-chat-skill-row` (`plugins/chat/src/ui/components/skill-row`): one borderless row (icon, `Skill`, name, running highlight, first error line on failure) and a card with the name in a chip and the scrolling text and always rendered outside folded tool groups; `/name` skill chips in `chat-reference-text` that open `ngx-decaf-harness-skill-source-preview` in a hidden `skill.source` right-panel entry through `requestRightPanelEntry` (`AGENT_SKILL_TRANSPORT` / `AGENT_SKILL_PREVIEW_OPENER`); the preferences of the Skills settings section (description limit, custom roots as one comma-separated field, watch switch, inline validation).
- **Diverges from upstream:** the row highlight is `animate-pulse` + `motion-reduce:animate-none` instead of `TextShimmer`; the custom roots are one comma-separated text field; the source preview is a panel of the chat plugin (`plugins/chat/src/ui/panels.ts`).
- **Not ported (out of scope in `skills-parity`):** `experimental/skill-badge` / `badge-skill-bundle` (OD-2), `connector/upstream-skills` (static vendoring plus `skills-lock.json` replaces source pinning), per-scope registry layers and `change_host`, the `/` menu component (supplied by `commands-parity`), hook events around skill loading (`hooks-parity`), and skill editing UI.
- **Deferred:** slice W (host command precedence and the `/` menu skills group, C13/C15) waits for `commands-parity`.

## 14. Git plugin

- **Added:** `@decaf-ts/harness-git` (`plugins/git`, manifest id `git`, on by default in `DEFAULT_ENABLED_PLUGINS`) puts changes, history, branches and worktrees into one plugin: workspace-scoped reads (`status`, `marks`, `lines`, `blame`, `diff`, `commit-diff`, `show`, `file`, `branches`, `log`, `graph`, `worktrees`, `config`, `suggest`, `preview`), local-only change routes (`stage`, `unstage`, `commit`, `discard`, `revert`, `cherry-pick`, `suggest`, guarded `switch`, `create-branch`, `worktree-add`, `worktree-remove`), one managed git runner (no shell, 30 s, 8 MiB, inherited `GIT_*` removed, literal pathspecs, every path relative to the top of the selected checkout (`marks`, `lines`, `blame` and the preview stay relative to the workspace), reads without hooks, external diff, text conversion, fsmonitor, signature programs, merge drivers or transports, deletion of a `wt/` branch with commits of its own only when forced, a worktree removal without force refused (naming the loss) while its HEAD holds commits no branch, tag or remote has, a `core.worktree` outside the checkout refused), a sandboxed preview address that refuses `.git` paths, and the opt-in `git_worktree` model tool.
- **Settings:** manifest defaults `autoIsolate` false, `autoBaseline` `current`, `worktreesPath` `.harness/worktrees`, `agentTool` false, `commitAiEnabled` true, `commitModel` `default` (the harness default model; a blank value reads as it); the live values are the `GitSettings` singleton row (`harness_git_settings`) through decaf persistence, read and saved by `GET`/`PUT /git/settings`, which stay after the plugin is turned off (a refused value answers 400), and a configuration change writes the keys it changed to the row; the `git_worktree` tool follows the row, without a restart. `redactDiff` (secrets masked in the diff viewer, default true) is a field of the same row, saved by `POST /workspaces/:workspaceId/git/redaction`.
- **Settings helpers:** `harness-plugin-sdk/src/shared/utils.ts` (`@decaf-ts/harness-plugin-sdk/utils`) holds the pure helpers the plugin settings share: `parseSelectOptions` (applied by the settings item to every select), `providerModelOptions`, `valueOrDefault`, `oneOf`, `isPlainObject` and `failureReason`. Used by git, browser, settings, hooks, webhook, workspaces and providers.
- **Fitted to this code base:** the preview address carries a short-lived ticket so a sandboxed frame can load its local assets without a bearer token; the Session lens maps the harness file tools; an unlisted repository or checkout is refused instead of silently selecting the first one.
- **Frontend:** the plugin registers its own UI, as the upstream forge client does with its slots: `GitPlugin` (`plugins/git/src/ui/plugin.ts`) lists the panels of `panels.ts` (changes tab, its title count, diff tab, branch selector, worktree toggle of the new-conversation row), the en/pt texts, the settings model and, in its injector, the host of the screens with the `NewSessionIsolationProvider` of new sessions; they end when the plugin is off. The application names it only in the generated plugin list. The host opens a file through `WORKSPACE_FILES_TABS` of the files plugin while that is on. An unknown slot is ignored. The server does not publish these panels. Files and browser still register from `src/frontend/src/app/plugins`.
- **Moved:** the inline text diff left `src/ui/agent` for `plugins/core/src/ui/components/artifact-diff` (mode toggle and side-by-side view dropped: nothing used them; the header is opt-in, for gen-ui), and the event-stream reader left `plugins/core/src/ui/api` for `@decaf-ts/harness-plugin-sdk/sse`; its stream reader was removed once nothing used it, leaving only the frame parser.
- **Screens:** the branch selector below the chat with its graph, create and worktree dialogs, the Changes tab (Git and Session sides, commit graph, diff preview and diff tab) and the `GitSettings` section; a removal names each loss before it is forced, a destructive question checks the branch again before acting, and the branch selector follows the workspace through the updates entry (`GitWorkspace`, `HARNESS_UPDATES`), not a stream of its own.
- **Removal contract:** `GitWorktree.managed` marks the worktrees the harness may remove (only those offer Remove); a kept branch is named in `keptBranch` and worded by the client.
- **Pull requests:** `GitPullRequestService` (`harness-git-pull-request`) reads where a branch stands against GitHub (`GET /workspaces/:workspaceId/git/pull-request?base=`), confirms and creates (`POST .../git/pull-request`) and drives the shared model call (`POST .../git/pull-request/suggest`); all three require a loopback peer first. One `GitPullRequestView` with at most one `GitPullRequestCode` (18 codes: 11 blocking, 7 of the confirmation); `GitPullRequestCode` is separate from `GitErrorCode`. GitHub is read with one `gh api --hostname <host> graphql --input -` call (repository, parent of a fork, default branch, head of the branch, typed base, open pull requests of the branch from the same repository, templates) and created with `gh api --hostname <host> repos/<owner>/<name>/pulls --input -`, texts on standard input, never `gh pr create` and no GitHub library. `gh` runs through `GhRunner` from the home of the person with the plugin's command environment plus `GH_PROMPT_DISABLED=1`, `GH_NO_UPDATE_NOTIFIER=1`, `NO_COLOR=1`, and `GH_REPO`, `GH_HOST`, `GH_DEBUG`, `DEBUG` removed; no token is added or read. `from` is the base head when known here, else `refs/remotes/<remote>/<base>`, else absent; commits to push exclude the GitHub-given head of the branch and of the base only when known here, else `--remotes=<remote>`; a push is `push --porcelain --no-follow-tags --recurse-submodules=no <remote> <head>:refs/heads/<branch>` with `GIT_TERMINAL_PROMPT=0` and `LC_ALL=C`, sets an upstream when `branch.<name>.remote` or `branch.<name>.merge` is missing (one missing counts as none), and a confirmation compares the eight confirmed fields (`host` included) before pushing. The host is confirmed: a confirmation with another `host` is refused as `changed`. The push goes to the confirmed remote by its name, after its push address is read again and must equal the one just checked. The upstream configuration (`branch.<name>.remote` and `branch.<name>.merge`) is read before the push. A proposed description is cut at 65536 characters, and a longer confirmed one is refused. A remote name may have a slash. A missing `gh` answers `gh-missing` for an Enterprise host too. Errors of git and `gh` never leave as text: only codes leave and the log holds codes only; nothing is stored about a pull request. `commitAiEnabled` and `commitModel` also rule the pull-request texts. No agent tool is registered for any of this.
- **Pull requests screen:** the Changes group of the session info box draws `DcfHarnessGitPullRequestButtonComponent` ("Open PR #n" link on the confirmed host, or "Create PR", also with a clean tree); `DcfHarnessGitPullRequestStore` attaches `DcfHarnessGitPullRequestComponent` to `document.body` outside the box, one at a time, loads it only when it opens, closes it on a change of `activeWorkspaceId` or `activeSessionId` and when the plugin is off, and returns the focus to the session info icon. The dialog reads the state on open and once after typing a base stops (400 ms) or the field is left; it shows host, repository, base, branch, commits, uncommitted files, title, description and draft, says a blocking code in words with the command made from the code and the validated host, says a base that does not serve at its field while the form stays, bans a link off the confirmed host, and confirms the eight fields it shows. Texts under `harness.git.pullRequest` in en and pt.

## Server shutdown and settings of a plugin that is off

- **Changed:** `HarnessServer.close()` ends every event stream before waiting and drops what is left after 5 s (`src/backend/server/shutdown.ts`); the Nest signal hooks are gone, so the host handles the signals.
- **Changed (Stop, round 3):** the hosts (`harness web`/`serve`, `bin/server.cjs`, `bin/mmpm.cjs`, and `npm start` through them) share `closeOnSignal`: the first signal closes the server and ends every command, a later one (after 500 ms, as `npm start` repeats one Ctrl-C) ends the process at once. `close()` stops the running turns first (`AgentLoopService.closeTurns`). `src/backend/core/tools/processTree.ts` is the counterpart of `subprocess-local` (`spawn.ts` `alive()`, `terminateForHostExit`, `linux-scope.ts`): instead of a systemd scope it finds what a command started by group, parent and a mark in the environment, which needs no user manager and also works in a container.
- **Changed (Stop, round 4):** `src/backend/core/tools/processTree.ts` no longer installs SIGINT, SIGTERM or SIGHUP listeners in an embedding host: `commandMark()` installs only the synchronous `exit` handler, so a host with its own signal handling closes as it did before. The programs that own their process (`harness run`, the SDK and ACP stdio servers) call `endCommandsOnSignal()`, which ends every command and re-sends the signal so the process still dies of it.
- **Changed (round 3):** one `session-live` notice replaces `session-turn` and `session-waiting`. It carries the whole state the server read (`running`, `waiting`) with the order of the reading (`rev`), and `GET /workspaces` stamps `activity.rev` in the same order, so the session list joins the loaded state and the notices by one rule: the higher `rev` is right. Whoever holds a part of the state publishes `session/live` once the change can be read (`src/backend/core/session/liveState.ts`: turn controllers, turn tracker, interactions, approval broker), and `WorkspaceRegistry.liveState` reads it whole for both. `waiting` means only a question or an approval this server can answer; background work never sets it. An approval that expires or is cleared publishes `approval/resolved` without a `decision`. `updateSession`, `updateSessionStatus` and the title copy read and write the session row inside the queue of its session. The reference keeps the same split of running and pending interaction (`ui-session-status`), seeds it from the session list, and orders its control stream by a complete baseline followed by frames with a sequence.
- **Changed (round 2):** the notice stream also carries the tool approval broker's `approval/requested`/`approval/resolved` as `session-waiting`; the workspace activity answer carries `running`, `waiting` and `waitingCount` as separate fields for pending questions and approvals (and refuses to hide a pending question/approval from the active list); a `session/title` event updates the stored session row title; forks, rewinds and auto-opened sessions emit `session-created`, and `updateSessionStatus` emits removed/restored; session-change notices carry optional `workspaceId`/`parentSessionId`/`origin` so the list can skip child or other-workspace reads; the plugin loader announces the final catalogue state after enable/disable completes. The client service guards stale status reads, repeats a notice read that returned the same statuses once (slow turn-off), has a maximum notice-join wait, resyncs when the entry tells the present state is to be read (the item started, the connection came back, or another tab joined), and surfaces server errors as `HarnessError`. The session list keeps running and waiting separate, counts pending questions/approvals, coalesces session reads, drops reads older than a notice or load, replays notices received during a load, lets the newest load win, and clears a restored session from the stale archived set. `EventBus.observerCount` lets the integration test prove the notice stream subscription is released; the persistent-connection test also catches `EventSource`, `WebSocket` and raw `fetch` streams.
- **Added:** the application notices (`SseBridgeService.noticeStream`, `src/backend/server/events/notices.ts`, `src/shared/notices.ts`): short notices for the plugin catalogue, session created/removed/title, what a session does now. They replace the removed `catalog/stream`; `plugin.catalog` stays on the merged `/events/stream`. They travel as pieces of the updates item `Notice` `all` (`src/backend/server/updates/NoticeSource.ts`); `/notices/stream` and `/sse/notices/stream` are gone. `DcfHarnessNoticesService` (in `plugins/core/src/ui/services/notices.service.ts`) observes that item: a piece is a notice, no piece is a read of the statuses and `onConnected`; it also holds the shared plugin statuses and settings sections. Every client stream carries the `PERSISTENT-CONNECTION` tag, checked by `tests/unit/structure/persistent-connections.test.ts`; the terminal stream's tags say it stays open for the whole page while the terminal plugin is on (BUG-23-12-2026-11 remains open).
- **Changed (client):** the settings section of a disabled plugin shows its switch and reads nothing; confirmations close with Escape and give the focus back.
- **Changed:** the catalogue says which settings sections exist, as upstream, first for the terminal plugin. `GET /plugins/ui-contributions` has a `settings`
  list (`PluginLoaderService.settingsSections()`) with the plugins whose manifest declares `decaf.plugin.settings`, on or off: the registered `@panel` gives
  the texts while the plugin is on, the manifest while it is off, because the code of a plugin that is off is never loaded. `panels` did not change. The
  settings page matches each section with the compiled `HarnessPlugin` of the same id; it does not load plugin code or draw through an outlet, and a
  change of the catalogue never rebuilds an open form. Layout sections (providers) and the ones written by hand do not come from it yet.
- **Changed (terminal):** `TerminalSettingsController` (`registerAlways`) keeps `/terminal/settings` answering after the plugin is turned off; a server that starts
  with the plugin off does not have the route.
- **Changed (voice):** `VoiceSettingsController` and its `VoiceSettings` model (`registerAlways`) keep `GET`/`PUT /voice/settings` answering after the plugin is
  turned off; the recording routes stay in `register` and stop with the plugin.
- **Changed (dummy, no upstream counterpart):** its panel left the server catalogue (slot `dock`, which nothing drew) for a tab of the Workspace right panel
  declared in `plugins/dummy/src/ui`; the bundle is in `src/backend/bundle.ts`. It is now only a reference: `decaf.plugin.reference` in its manifest keeps it out of
  every scanned folder (`PluginLoaderService.scanRoot`, `compiledSourcePluginDirs`, `bin/plugin-list.mjs`, `bin/mmpm.cjs`), and it left the root dependencies and the
  marketplace catalog. It has a settings model (`harness_dummy_settings`), as the example of the settings page,
  which it draws as a layout with tabs and cards (`src/ui/layout`), and a list of records (`harness_dummy_notes`, `/dummy/notes`).
- **Changed (settings pages, no upstream counterpart):** the page of a plugin that is off is drawn complete and disabled, reads and saves nothing, and its first row
  switches the plugin; a locked plugin has no such row. Layouts opt in with `static drawnWhileOff` (the dummy and voice; voice draws only the card with its switch row while
  it is off, reads and opens nothing, and brings its cards back when it is on); the others keep the page with the switch only.
  Sections and layouts save through `HarnessSettingsHandler` of the core plugin.

## Live channel

- **Removed (step 6):** the old live WebSocket (`GET /live`), its registry, door, connection, shared frames, page service and base class,
  and the plugin API that registered a named stream are gone with their tests and documents; `/live` answers `404`. The one entry for
  what arrives by itself is the updates entry (`/updates`, SSE or WebSocket as `GeneralSettings.connection` says, or a connection a
  plugin gives in the constructor of `HarnessPlugin`): its upgrade door is `UpdatesDoor` (`src/backend/server/updates/UpdatesDoor.ts`),
  with the Host and Origin rules, `503` while stopping, `404` for other paths and the one Node warning; the terminal and the live image
  are updates items (`Terminal`, `BrowserView`, `BrowserInstall`) on a WebSocket of their own. The old bans remain in words: no stream
  class for a type, no carrier chosen by the screen, no name "Live", no repeated code.

## Updates of a page

- **Replaces** the folder change stream of upstream's files view: a screen asks `HARNESS_UPDATES.observe(name, id, changed)` and is told that the item changed,
  or receives one piece (`changed(data)`), then reads the state by its own route when no piece comes. `/updates` carries it by server-sent events (decaf's stream module)
  or by one WebSocket; the type is the setting `GeneralSettings.connection`; a plugin may give its own type, or ask for a connection that no other plugin uses, to
  the constructor of `HarnessPlugin` (`super({ connection: { type, own } })`). A plugin offers a source to `harness-update-sources`
  (`src/backend/core/updates`); the files plugin offers the folder of a workspace, the git plugin the state of a workspace (`GitWorkspace`, item: workspace id; one
  poll per workspace for every page), the files extras and the GenUI engines their install job (`FilesExtra` and `GenuiEngine`, item `all`), a conversation
  (`Session`, item: conversation id; pieces `{ channel, data }` of the durable `session/event` and of `llm/stream`, whose payload carries `piece` numbered
  from 1 in each step), and the server the notices (`Notice`, item `all`). The server also follows a workflow run (`WorkflowRun`, item: run id; pieces are the
  live `workflow/*` events of `WorkflowService.liveRun`) and an agentic run (`AgenticRun`, item: run id; pieces are the live frames of
  `AgenticRunService.liveRun`, a child that begins later included), both in `src/backend/server/updates/RunSources.ts`, and the session auto-resume plugin
  offers `Recovery` (item `all`; `changed()` alone at each recovery event). The terminal plugin offers `Terminal` (item: page
  client id; pieces are its stream events) in `plugins/terminal/src/backend/updates/TerminalSource.ts`, and the browser plugin
  `BrowserView` (item: JSON `[viewId, sessionId]`; pieces are the view events) and `BrowserInstall` (`all`; the install state) in
  `plugins/browser/src/backend/updates/BrowserSources.ts`; both plugins declare `WEBSOCKET`, `own: true`, so each has a
  connection of its own outside the browser's six. `TerminalLiveService` has a slow-page rule of its own (10 s or 4 MiB waiting)
  that ends the sink while the item stays open; the source then connects a new sink and says `changed()`. An item may ask
  `{ lost }` (`UpdateOptions`): called when the connection falls (by WebSocket) or when no first `changed()` came in
  `UPDATES_LIMITS.helloMs` (a refused item, or a Node that takes no WebSocket). `await changed(data)` waits for the pages to take the piece or be dropped; by
  WebSocket a page more than 1 MiB behind is cut (`behindBytes`), and one that takes nothing for `UPDATES_LIMITS.stalledMs` is dropped.
- **Node for WebSocket:** `engines.node` of the root, the terminal and the browser packages is `^22.21.0 || >=24.9.0`, where
  `http.createServer()` has `shouldUpgradeCallback` (`websocketSupport()` in `harness-plugin-sdk/src/updates.ts`, asked by its
  presence, never by reading the version). Without it the door stays off with one warning naming the version and the range,
  `GET /terminal/status` answers `available: false` with `cause` and no repair command, `GET /browser/chrome/status` carries
  `cause`, and the rest of the server works. A remote device may follow `Terminal` only while "Terminal on devices" is on;
  `BrowserView` and `BrowserInstall` are not open to devices.
- **The runs and recovery follow it too:** the workflow canvas and the agentic run page observe through `HARNESS_PAGE_UPDATES` (`plugins/core/src/ui/api/page-updates.ts`, bound to the
  core `HARNESS_UPDATES` in `app.config.ts`), read the state by their routes at each `changed()` (workflow run events after the last `seq`; the agentic run and the
  events of each conversation), queue pieces during a read, retry a failed read and stop at a final status. The recovery service observes `Recovery` and reads the view
  again. The old readers (`streamWorkflowRun`, `workflowRunStreamUrl`, `agenticRunStreamUrl`, `harness-agentic-sse.ts`, `HARNESS_LIVE_STREAMS`, the `workflow.run`,
  `agentic.run` and `recovery` streams of both old live channels, `startRecoveryStream`) are gone, while `GET /workflows/runs/:id/stream`,
  `GET /agents/runs/:id/stream` and `GET /session-auto-resume/stream` stay for programs outside.
- **History:** the last page of `GET /sessions/:id/history` adds `partial: { stepId, pieces, blocks }` while a step writes, read in the same turn of the event loop as the log.
- **The page follows a conversation through it:** `HarnessSessionFollower` (`src/frontend/src/app/transport/session.follower.ts`, bound to `src/ui` by `HARNESS_SESSION_FOLLOWER`) observes `Session` with `{ hidden: true }`, reads the history route per page from the last `seq` on each change, hands each durable event once and each text piece once (the `partial` suffix by the text and reasoning already handed on), retries a failed read with backoff and reports a refusal; the old page session readers (`startEventStream`, `openSessionStream`, `ReconnectingSseStream`) are gone, while `GET /events/stream` and `GET /sessions/:id/stream` stay for programs outside.
- **Hidden page:** by SSE a hidden page lets go of its stream 250 ms after it is hidden (`UPDATES_LIMITS.hiddenMs`) and takes it back when it is seen; the server then says each item once, which is how the page recovers. An item asked with `{ hidden: true }` stays alone on the SSE connection while the page is hidden, and one asked for while hidden opens it at once. By WebSocket nothing changes; an SSE connection of its own follows the same rule.
- **Different from upstream:** a piece is not stored and never replayed; the server says each item once when it starts to be watched, which is how a page recovers.

## Session info: a floating box, not a panel

The card "Session info" of the right panel no longer exists. An icon in the `actions` region of the top bar
(`plugins/workspaces/src/ui/components/info`) opens a floating box with what is true of the conversation; plugins give
groups to it through the slots `workspace.info.group` and `workspace.info.environment`.

## Workspace right panel: memory only, hooks and unsaved text

- **Changed:** tabs, panes, active tab, open state and recently closed tabs live in the memory of the page, per workspace and
  session. The stored panel model, service and `/sessions/:id/panel` routes are gone. Browser tabs come back after a reload
  from the browser plugin's own tab list.
- **Added (client):** closing, reopening and tab-menu behaviour; `RightPanelEntry` hooks (`newInstance`, `unavailable`, `closed`,
  `tabActions`, `restore`, `unsaved`, `badge` with context) and `setRightPanelGuests`.
- **Added (files):** unsaved editor text is kept outside the editor; `FilesSettings.askUnsaved` (off by default) brings the
  discard question back; a save of a deleted file creates it again.

## Client first load: panel bodies on demand

- **Changed (client):** `RightPanelEntry` and the chat branch seat take `loadComponent`; the Files, Changes, diff, Terminal,
  Browser and branch components load with their first use (loading state, Retry). The shell reads each of those plugins
  through a light `ui/shell` entry (`@decaf-ts/harness-<id>/ui/shell`).

## General settings

- **Added:** Settings > General with the tabs General and Theme, in place of the Workspace, Files, Appearance and Branding
  entries (their routes redirect). The page, its tabs and their components are `plugins/core`
  (`@decaf-ts/harness-core`, id `core`, always on); other plugins (hooks) draw their rows with its settings item,
  from `@decaf-ts/harness-core/ui`. Workspace and Files are drawn under the general settings
  with their own models and storage. Each group is a card with its title above, and the tabs are outside the cards. The core plugin declares the section
  (`GENERAL_SECTION`) and the workspaces plugin its group (`WORKSPACE_SECTION`), with model, load and save; the Files group is declared by its plugin (`FILES_SECTION`) with the stored `FilesSettings` model, whose list fields it
  edits as text (`plugins/files/src/shared/settings-form.ts`). The screen saves each change on its own (`autosave` of the registry entry).
- **Stored:** one `GeneralSettings` row (`harness_general_settings`, `GET`/`PUT /general-settings`, no generated route) with
  the preferences and the branding texts. While it does not exist, the old `preferences` and `branding` groups of the
  `global` row are copied into it once. The core `SettingsService` takes neither group from a patch.
- **Workspace settings:** one `WorkspaceSettings` row of `plugins/workspaces` (`harness_workspace_settings`,
  `GET`/`PUT /workspace-settings`, no generated route), with the old `workspace` group of the `global` row copied into it once.
  The core screens read both plugins through `HarnessPreferencesApi`, which also gives them the defaults.
- **Locked plugins:** `LOCKED_PLUGINS` (`src/backend/core/config.ts`) names the core, workspaces and chat plugins. No configuration list,
  patch overlay, route or tool turns them off or removes them (409); `GET /plugins` marks them `locked`. The core plugin was
  `@decaf-ts/harness-settings`: a patch overlay that names it is read with the new name (`src/backend/server/patch.ts`).
- **Ported:** the upstream preferences as fields of `GeneralSettings`: default session
  permission, language, font size of the whole application, for narrow and for wide windows (shown in the Theme tab), work details, send behaviour while busy and the editable command environment filter (`commandEnvFilter`: names or pieces of names, ignoring case, that are not given to commands; default `KEY`, `PASSWORD`, `SECRET`, `TOKEN`; empty hides none; a missing or old row applies the default and a saved change applies to the next command without a restart).
- **Differs:** upstream *Steer* adds a message to the running turn. The agent loop here reads its input only at the start of a
  turn, so the second behaviour is *Stop and send*. Work details has no *Compact* level: *Standard* already folds the tool calls.

## Markdown reader

- **Source:** the upstream `ui-primitives` markdown module. **Here:** `plugins/core/src/ui/components/markdown` (`ngx-decaf-harness-markdown`,
  `@decaf-ts/harness-core/ui/markdown`), the one reader of the chat and of the file preview, on the same parser: `mdast-util-from-markdown`,
  `mdast-util-gfm` and `micromark-extension-gfm`. It replaced the hand-made parser of the chat.
- **Taken as an idea:** `parse.ts` (GFM, `~~` only), `incremental.ts` (what ended is not read again while the answer grows; here also the items and rows
  of the last list or table, and an open fence grows with no parser), `render.tsx` (the tree is drawn node by node, here with Angular templates),
  `cjkFriendlyStrong.ts` (`**` beside CJK punctuation; here also after `:` or `.` before a Latin letter).
- **Not ported:** math and KaTeX (`math.ts`, `katex.tsx`, `copy-tex.ts`), paths with a line and local or Windows paths
  (`file-link.ts`, `local-image-syntax.ts`, `windows-path-destinations.ts`), footnotes and checkboxes (kept as text), JSON and diff fences, the Shiki highlight.
- **Added:** no address on screen while streaming that the finished text does not have, an address that ends at full-width punctuation, a long paragraph read in
  parts, YAML front matter left out of the file preview, open syntax drawn as closed and the fade of the new text while streaming, the limits of depth, markers and images of a hostile source, and
  `isSafeMarkdownHref` on the decoded address of every link and image.

## Chat plugin

- **Added:** `@decaf-ts/harness-chat` (`plugins/chat`, id `chat`, in `DEFAULT_ENABLED_PLUGINS` and `LOCKED_PLUGINS`) owns the chat that was ported from `client/ui-chat` and `ui-conversation`: `ngx-decaf-harness-chat` and its parts, `AgentChatService`, the event-envelope fold and the `AGENT_*` tokens. It has no table, route, tool or setting.
- **Contracts:** `src/ui` imports only `@decaf-ts/harness-chat/shared`. `WorkspaceService` drives the running chat through `HARNESS_CHAT_ENGINE`; `provideHarnessChat` wires the application; `plugins/workspaces` binds the chat to the Workspace page through `HarnessChatHost`.
- **Tool rows:** skill and tool calls share one borderless line, one `ngx-decaf-card` and one bounded text block (`plugins/chat/src/ui/theme/line.ts`). The card of `todo_write` and `todo_read` shows the plan as a table (`plugins/chat/src/ui/components/plan-table`).
- **Questions:** `ask_user` and the `exit_plan_mode` review are answered in the dock of the approvals through the core `/interactions` routes, with `ngx-decaf-terminal-question`; legacy `ask_user_question` rows read as before.
- **Rewind:** "Roll back to here" asks in the harness modal before it calls the rewind route.
- **Left behind:** `src/ui/agent` was removed; the chat lives in `plugins/chat` (`@decaf-ts/harness-chat/ui`).

- Workspace split view: `DcfHarnessPanesService`, `DcfHarnessConversationService` and `DcfHarnessWorkspacesPanesComponent` draw two conversations side by side; the address carries `split` and `splitWorkspace`. The pane without the focus rests when the page has no room for two or is not on screen.

## Teams: a task runs, reports and goes on

- **Added:** `TaskFlowService` (`harness-task-flow`, `src/backend/core/task/TaskFlowService.ts`) owns what happens next to a task and who has it (`assign`, the only caller of `setRoute`): starts or continues its agent run in a conversation of its own (`AgenticRunService.continueRun`, durable `agentic/run-continue`), reads the last status line of the report (`statusLine.ts`: the last line not empty nor made only of marks, marks at the ends and around `STATUS:` and the word taken away, against `STATUS: DONE`, `BLOCKED - <reason>`, `QUESTION - <reason>`), moves and settles the task (report row `report-<runId>-<turn>` in the thread), retries failures up to 3, starts waited tasks at most 3 per requester by priority then age, blocks a task whose need was cancelled, cancels the run and its open decomposed subtasks in their own queues, and approves a task in review; one queue per task and one choosing queue for `next()`, which counts `in_progress` or held tasks, claims, and starts each claimed task afterwards in its own queue.
- **Added:** `TaskRoutingService` validates the target and calls `TaskFlowService.assign` (an agent with `wait` when asked, a workflow with its check and start, a chat with its start, or `null` for Unroute/Unassign); `setRoute` is called only by the flow (`wait: true` goes through `assign` too; `WorkflowService.checkApproval` asks the approval of a workflow's wide agents before anything is cancelled). `assign` runs in the task queue: closed (`done`/`cancelled`) refused; every check that may refuse before anything is touched (the agent exists, the open needs of an agent start, the human check of a wide agent, the approval check a workflow target gives), so a refusal leaves the old route, run and holder; the active run is cancelled (remembered as the flow's own only when `cancel` answers `cancelled: true`) and a claim not yet started is lost; one write stores the new route with `runId`/`sessionId` clear, a new holder for an agent and `in_progress`/`blocked`/`in_review` → `todo`; then the start (an agent as `start`, a workflow/chat by the given start storing its run/session id). `approve` refuses while a child is open (`TaskService.assertCompletable`) before cancelling anything, then cancels a run still active before `done`. `POST /tasks/:id/{start,cancel,retry,approve}`, `POST /tasks/:id/transition` and status changes in `PATCH /tasks/:id` go through the flow, and a limited device gets `403` for `in_progress`/`done`/`cancelled`, for routing to an agent or a workflow, for routing a chat of a running task, for unrouting a running task and for moving a running task out of `in_progress`; the flow is wired in `bootstrap.ts` and undone at close.
- **Added (agentic runs):** `AgenticRunRequest.taskId`/`parentSessionId`/`placeInstructions`; `AgenticRunView.taskId`/`turn`/`content`; task runs skip hierarchy, children and team caps; `continueRun` with `BUSY`; `onRunEnd`; `Session.taskId`; `cancelDelegatedTurns` leaves a task conversation (and children below it) running.
- **Added (board):** waiting badges on cards and drawer (`waiting.*`), approve/retry/cancel actions, a confirmation before cancelling, retry asking the approval question like a start, `approvalWaiting` from `InteractionService.answerable` in the board and task controllers through one shared helper, `startTask`/`cancelTask`/`retryTask`/`approveTask` of the UI API, `BoardSource` following `session-live` notices.
- **Added (board by its base):** the page bar (title, scope chip, agent and source filters in the browser only, cost of today, Sync per source, New task), the kit card (badges, progress, one state badge when a card waits), the kit failure alert with its Retry button and the kit clear-filters state; the new-task window footer is the modal's own `dcfModalFooter` with no class; `Board` is in `DEVICE_UPDATE_SOURCES` (read-only for a limited device).

## Teams: the lead divides the work

- **Added:** `Session.orchestration` (`{ teamId, worktrees }`, copied by a rewind and not by a fork), `POST /orchestrations` (`SessionsApiService.createOrchestration`, `OrchestrationsController`, `personCheck`, limited device `403`, `409` when the session is in use, the same session for the same team), and `TaskFlowService` settings pushed by the agents plugin (`worktrees`, `talk`, `protectedBranches`, the three instruction templates, `maxChildren`, `stallMinutes`, `checkMinutes`).
- **Added (turn):** `teamText` (instructions with the known names filled, the phases of the position in order, place, rules of the team, fixed rules of the program per position and the protected branches line) and `teamTurn.registerTeamTurn` (one `agent/pre-step` waterfall listener in the base bundle): the lead conversation receives the `task_*` tools (with `task_plan` only when agents are under it, its `agent` enum from the call names under the caller and their model/description in the description), loses `subagent_*`, `team_*` and `agent_delegate_*`, and hears the team text; a team conversation also keeps the skills its phases name through `AgentProfileService.useTeamSkills` and the `skill` tool; a task of no team hears only the worker text; a team that is gone leaves no text and no `task_*` tool. `AgentLoopService` copies `assembly.tools` to the request when `effective.request.tools === request.tools`.
- **Added (tools):** `task_plan`, `task_list`, `task_read`, `task_message` and `task_cancel` (`tools/builtin/task.tools.ts`) registered by the base bundle with getter deps; `task_` joins `AGENT_DELEGATION_TOOL_PREFIXES`; each tool checks who calls (`TaskFlowService.below`), strictly below for read/message/cancel, none asks approval, and plan/message/cancel refuse a limited device.
- **Added (plan and guards):** `TaskService.plan` stores a plan atomically inside the queue (dependencies before subtasks, equal open titles answered as they are, rollback on failure); `TaskFlowService.plan`, `skillsOf`, `teamAtWork`, `rulesFor`/`lostTeam`; `next()` starts a task with no needs only with a requester, uses `tasksAtOnce` per requester from the team rules and per workspace from the defaults, and excludes lead main tasks and at-rest runs; a team at work refuses `409` (`AgentHierarchyService.useInUse`: remove, main agent change, removeNode, reparenting an at-work node); the main task of a lead refuses `start`/`retry`/`move` to `in_progress` with `409`; task runs take a prompt up to 400000 characters.

## Teams: the lead rests and is woken once

- **Added (wake):** `TaskFlowService.wake(requester, ...)` and `src/backend/core/task/wake.ts` (`canMoveByItself`, `wakeLabel`, `wakeLine`, `wakeText`, `wakeMessageId`, `waitingRows`, `storedMessageIds`, `messageText`, `startLeadTurn`) — one wake per requester in a queue by its conversation, only when a subtask cannot still move by itself or a due task is blocked or asks; one line per due task in the order they ended, never a report text; id `task-wake-` + SHA-1 of the ids with their revisions; `source: { kind: "task", taskId }`; notices `due` set in the same settle as the end, and settled `sent` with `expectedRevision` (409 re-wakes); `runWithDeviceOrigin(false)` for wake, `next()` and the flow listeners; busy requester holds the wake and later endings join the same message; the lead's main task ends from the last `turn/end` of its log (report row `report-<turnId>`), a failed or cancelled lead turn blocks it, and a person message lets a main task blocked for the person go on.
- **Added (finished/tell/message):** `finished` is the one way on after a `done` (in review waiting for the person; reviewer approval for a subtask whose team approves by reviewer), `approveNow` the private approval; `tell(taskId, text, messageId)` speaks to an agent run (`continueRun`) or the lead main task (a turn) and takes a `flow-` holder, `message(taskId, { author, text })` stores the row and tells now, later at the turn end or at the first start, `tellNow`/`waitingRows`/`promptOf` deliver waiting rows; `start`/`retry`/`move` to `in_progress` of the lead main task tell the lead and make no run; cancelling it stops the lead turn; a question of a subtask waits on the requester's agent.
- **Added (conversation lifecycle):** `moveRequester(from, to)` on a rewind (called by `RewindService` right after `forkBeforeMessage`), `workspace/session-deleted` cancels the open tasks of the deleted conversation and below with no notice, `SessionAutoArchiveService.useKeep` keeps the conversation of an open task out of age archiving (wired in `bootstrap.ts` through `TaskFlowService.hasOpenTask`), `archiveAdmission` stops at a conversation with `taskId`, `SessionLogService.isDeleting`.
- **Review round 1:** `finished` runs `next()` after a reviewer auto-approval (a fourth subtask or one after a `needs` chain starts); a message waiting for a task that never ran rides the first turn's user message id (`AgenticRunRequest.messageId`) and is not told again; the lead turn fallback stores only when the turn failed with an error and skips an id already in the log (refused when the turn ended without error, e.g. closing); `tell` blocks the lead main task on a fallback start as `wake` does; `message` tells the lead of the open main task when no lead turn runs; `task_message` description says it is read at once when the agent rests.
- **Added (chat):** `message.trigger.task` ("Report of the team" / "Relatório da equipe"), glyph `sitemap` for a `task` turn trigger.

## Teams: a person stops an agent

- **Added (stop):** `Task.stoppedBy` (`person` | `agent`, cleared when a task starts again or closes), `TaskView.held` (not stored, filled by the board and task controllers through `withApprovalWaiting` with `TaskFlowService.heldOf`), `TaskFlowService.stop(taskId, { by, reason })` (`409` "Nothing of this task is running" when the run of the agent is not active; cancels it, settles `blocked` with no notice and `stoppedBy`, keeps the `messageId` of the waiting, writes a `status` row; an agent stop tells waiting rows at once), the stop from a conversation settling `blocked` with `stoppedBy: "person"` and no notice.
- **Added (hold and release):** waiting kinds `message`, `verdict`, `check` and `answer`; `tellNow` with `stoppedBy: "person"` and an order not of the person stores a `status` row `facts.held` and answers `held`; `message` of the person, `retry` and `start`/`move` to `in_progress` release it in one turn (person text first, or "The person asks you to go on.", then what waited, cut to the last 10,000 characters when the whole passes 200,000); a wake for a stopped agent stays `due`; a wake carries a `STOPPED BY THE PERSON` line per stopped task since the last wake and marks `facts.told` only when the stored body has that line; an agent stop whose tell is busy tells all waiting rows with the next message; a route to an agent of a stopped task carries the release text in its prompt; a release with nothing told uses a fresh message id.
- **Added (tools and route):** `task_stop` (with `task_plan` only when agents are under the caller), `task_message` `held` note, `task_list` `stoppedBy`/`held`, `task_cancel` description, the `teamText` lead line, `POST /tasks/:id/stop`, `HarnessUiApi.stopTask`.

## Teams: the conversation with the lead, on the page

- **Added (server):** `TaskService.list({ sessionId })` (and `columns`) takes the main tasks of that conversation (`!parentId && sessionId`) and every task below them; `BoardService.view` and `GET /board?sessionId=` pass it; `HarnessUiApi.board(projectId, workspaceId, sessionId)`, `createOrchestration(body, approval?)` (`POST /orchestrations`) and `agentsSettings()` (`GET /agents/settings`); `SessionSummary`, `HarnessSession` (core UI and the client) carry `orchestration?: { teamId, worktrees }` and `taskId?`.
- **Added (first conversation):** `registerNewSessionCreator`/`currentNewSessionCreator` in `workspace-new-session.registry.ts`; `HarnessApiClient.ensureSession` calls the registered creator instead of `POST /sessions`; `conversation.service` stops the worktree move when the provider answers the same workspace and does not send the preference approval mode while a creator is registered (a mode picked in the composer still applies).
- **Added (page):** `DcfHarnessBoardOrchestrationService` (root; reads the open orchestration from `HARNESS_WORKSPACE_PAGE`, teams from `/hierarchies`, team choice in `localStorage` key `dcf-harness-orchestration-team:<workspaceId>`; `enter`/`leave` register the creator and an isolation provider whose `inspect` reports the wrapped provider's `available` and the `worktrees` setting as `defaultEnabled`, and whose `isolate` keeps the workspace and notes the box; a wide `401` asks through its own `DcfHarnessApprovalService` owner and keeps the message open until the retry, cancel or leave settles it); `OrchestrationBarModel` (title, Open in the Workspace, New orchestration, team), handlers with `@uion({ handleClick, render })` effects turning the Open button and the team select off, `DcfHarnessBoardViewsComponent` drawing the approval question and the no-team card with a link to `/settings/agents`; `OrchestrationPage` with the bar and `OrchestrationBodyModel` (panes at left, views at right; the bar is an engine-drawn `@uichild`, as a page region takes components only).
- **Added (panes and board):** `isWorkspaceUrl` and `workspaceOfUrl` accept `/orchestration/<id>`; `DcfHarnessPanesService.writeAddress` writes `/orchestration/<id>` there keeping `view` and dropping `task`; `HarnessBoardPage` takes `sessionId` and the scope `conversation` (options offered with two or more, `knownProjectId` also from a conversation answer); texts `harness.board.topbar.*`, `harness.board.scope.conversation`, `harness.board.lead.*`.

## Teams: the section in the Workspace

- **Added (server):** `SessionListPage.orchestrations` (with page 1 only and no search, never in `rows` nor in `total`); `SessionsApiService.listPage` reads the non-pinned sessions with `orchestration` apart, newest first, excludes their ids with the pinned ones, and returns them with their lineage; a search gives them in `rows`.
- **Added (screen):** `SessionPages.orchestrations` (filled with page 1; `has`/`remove`/`put` follow it; a new orchestration goes there without raising `total`); `IHarnessSessionListSession.orchestration`, `IHarnessSessionRow.orchestration` and `IHarnessSessionGroup.orchestrationRows` (a pinned one stays only in `pinnedRows`; a fork is ordinary; `unpinnedRows` holds the ordinary ones); `DcfHarnessWorkspacesPinnedComponent` drops its fixed heading/rows for the optional `rows`, `titleKey`, `folded`, `testId`, `hideEmpty` inputs and `toggleEvent` output; the list draws the Orchestrations section between Pinned and Sessions in one-workspace mode, absent when empty; `DcfHarnessWorkspacesListStore.foldedOrchestrations`/`handleToggleOrchestrations`/`orchestrationOn`/`openOrchestration`; the row draws the `sitemap` orchestration mark in both shapes and the `external-link` link to `/orchestration/<workspaceId>?sessionId=` while the board plugin is on; the sidebar passes `showOrchestration` and opens `/orchestration/<workspaceId>` on `orchestrationClick`; texts `harness.sessionsList.section.orchestrations`, `harness.sessionsList.session.orchestration`, `harness.sessionsList.session.openOrchestration`.

## Teams: a folder for each code task, and the merge up the tree

- **Added (seam, door 4):** `src/backend/core/task/delivery.ts` (`TaskDelivery`, `TaskChange`, `TaskMergeResult`, `TaskSummary`; the core names no git) and `TaskFlowService.useDelivery(delivery)` (one at a time, the last one wins, its disposer puts back `undefined`).
- **Added (door 1 field):** `Task.finished?: TaskFinished` (`at`, `into`, `base`, `commit?`, `commits`, `files` up to 100 with `added`/`removed`, `filesTruncated?`, `checks`, `rounds`, `verdict?`, `report?`), in `TaskSettlePatch` (`null` clears), `TaskView.finished` on one task and `hasSummary` on the board rows; `TaskService.plan` turns a task above of kind `work` into `code` up to the main one; `TaskMessage.facts` accepts a list of strings (`files` of a merge row).
- **Added (workspace):** `WorkspaceRecord.taskId?`, `WorkspaceCreateRequest.taskId?`, `WorkspaceView.taskId?`; the folder record of a code task never enters `snapshot.workspaceIds` (no list, order, default or baseline), is found by `get`, `requireRoot` and `resolveByPath`, survives `updateRecord`, and neither `create` nor `delete` (nor an `upsert` frame) publishes it.
- **Added (git):** `GitTaskDeliveryService` (`harness-git-task-delivery`) with `open` (`GitBranchService.addWorktree`, whole `taskId` then `-2` to `-9`, the workspace record with `taskId`, the `.worktreeinclude` copy), `present`, `head`, `summary`, `available`, `start`, `commitAll` (conflict marks refused; work committed on another branch or with no branch brought to the task branch, else a refusal naming both), `snapshot` (temporary `GIT_INDEX_FILE`; `/.harness/sessions/` in `info/exclude` before `open` and `snapshot`), `changes` (patch capped at 64 KiB, `bytes` 65,537 when cut), `merge` (`wrong-branch`, `busy`, `dirty`, `--no-ff`, conflict aborted unless `leaveConflict`), `close` (no losses accepted); one at a time per repository; argv functions in `git-parsers.ts`; handed to `harness-task-flow` by the bundle inside a `try`.
- **Added (flow):** a code task runs in its own folder opened from the branch of the task above (the parent's folder first, its work committed when its agent worked before dividing), or in the folder of the workspace one code task at a time (`waiting.on = folder` for start, tell and wake in a queue by workspace; `next()` starts a task that waited for a folder when its holder ends); `finished` commits the folder, updates `baseCommit` from `delivery.start`, records the `merge` row with `facts: { files, bytes }` and stores the summary of a task in the folder of the workspace; `approve` commits the folder of the task above, stores the summary before the merge, merges into the task's base, closes the folder (a warning when kept), and on a conflict brings the base into a subtask folder (`leaveConflict`, told to the agent) or tells the lead of the main task with a `merge` row `facts.bringIn` taken by the first code subtask created after it; `dirty`/`wrong-branch`/`busy` keep the task in review and answer `409`; `present` before a start or continuation; a folder gone waits for the person and `retry` opens another folder in a new conversation with the last report in the prompt; `cancel` closes the folder; `promptOf` states the branch and the no-commit rule; `AgenticRunRequest.scopeWorkspaceId` keeps the credential scope of the workspace of the person (kept in `agentic/run-start`, read by `continueRun`) while the run works in the folder.
- **Upstream:** the upstream snapshot has no task folder, merge or summary; the behavior follows the `teams` plan and the notes of the code map, with no code copied from a third party.

## Teams: the checks of a repository

- **Added (door 5):** `src/backend/core/task/checks/` — `WorkspaceChecks` (`harness_workspace_checks`:
  `id`, `setup?`, `setupMinutes?`, `checks` as a list of objects, `approvedFileHash?`, `updatedAt`; no generated
  route), `parse.ts` (`object`, `keys`, `timeout`, `validateCi`: at most 10 checks, name `/^[a-z0-9-]{1,40}$/`
  unique, commands 1 to 2,000 characters, minutes 1 to 60 default 10 and setupMinutes 1 to 120 default 30, unknown
  key refused, file version 1), `setup.ts` (`LOCKFILE_INSTALLS`, `detectLockfile`, `inferredSetup`: pnpm, yarn then
  npm lock files beside a real `package.json`, links ignored) and `TaskChecksService` (`harness-task-checks`:
  `view`, `resolve`, `save`, `approveFile`, `setup`, `run`, `useSubprocess`). `.harness/checks.json` is read only
  when the folder and the file are real files and up to 64 KiB; a wrong file carries `error` and runs nothing; a
  file is used only while its SHA-256 is the stored `approvedFileHash` or a hash approved for the request; with no
  file the stored row answers. Each command runs as `bash -lc` through a second `SubprocessService`
  (`timeoutMs: 7_200_000`, same runner and sandbox, in the base bundle) with the package manager caches under
  `/tmp/harness-checks`, isolated through `childEnvironment`; a refused or absent isolation, a non-zero exit or a
  `ProcessTimeoutError` is `fail`/`timeout` with the last 20 lines cut at 500 characters and scrubbed; the setup
  never runs in the folder of the person.
- **Added (flow):** `TaskFlowService` dependency `checks`: setup before the agent starts (pass row not repeated; an
  unapproved file with a setup, or a wrong file, blocks waiting for the person; failure or timeout writes a `check`
  row `setup` and blocks with `waiting.on = "folder"`, "The setup of the folder failed"); after `finished` (code task
  that changed something, or no delivery) the checks run outside the task queue under holder `checks-<uuid>` with
  `waiting.on = "checks"` / `who = "program"` and an abort controller that `cancel` aborts; one `check` row per
  result (`author: "program"`, `facts: { name, result, seconds }`, `text = tail`); all pass → in review waiting for
  the person (attempts reset only there); a failure goes back to the agent (or the lead) through `tell` with the
  last failed row's id as `task-message-<id>`, `attempts` counted up to three; an unapproved or wrong file waits for
  the person with a `status` row `facts: { step: "checks" }` and `retry` runs the checks again without starting the
  agent (and the setup of a main task folder before its checks); a message while the program holds the task waits
  for its turn end and is told in the same text as a failed result; `promptOf` names the checks that will run;
  `approveChecks` keeps a file changed by a task in the main task's thread (`facts: { checksHash }`) for that
  request only, or stores it on the workspace when the folder of the workspace has the same hash;
  `TaskFlowService.taskChecks` answers the view of the folder of a task. Board: `waiting.who = "person"` badges
  show `harness.board.waiting.person`; the drawer button `board-approve-checks` opens the checks window
  (`ngx-decaf-harness-modal`, `ngx-decaf-harness-chat-code-block` rows, approve + cancel in the footer), with
  `HarnessUiApi.taskChecks`/`approveTaskChecks`; texts `harness.board.checks.*` in en and pt.
- **Added (routes):** `WorkspaceChecksController` (`GET`/`PUT /workspaces/:id/checks`,
  `POST /workspaces/:id/checks/approve-file`) and `GET /tasks/:id/checks`, `POST /tasks/:id/checks/approve` in
  `TaskController`; all refuse a limited device `403`, the writes ask `personCheck(headers)`.
- **Upstream:** the behavior follows the S9 code-map rules and the slice 9 prompt; no code was copied from a third
  party.

## Teams: the reviewer

- **Added (door 8):** `src/backend/core/task/review.ts` (`reviewPrompt`: criteria of the task and of
  the team, the last 20,000 characters of the report with `The report was cut: this is its end.` when
  cut, the checks, the change whole up to 64 KiB inside a `diff` fence longer than any backtick run
  of the patch or as the list of files with its `stat` and
  `The change is too large to include. Read it with: git diff <since> -- <file>`, then the fixed
  lines asking for `VERDICT: APPROVE` / `VERDICT: CHANGES - <reason>`); `readVerdict` in
  `statusLine.ts` (the same last-line reading as `readStatusLine`); `reviewGuard.ts`
  (`reviewVerdict`, `REVIEW_DENIED_TEXT`: reading tools and `shell` only with no
  `sandbox_permissions`, no `; & | < > \` $(` nor line break, a bare program (`git diff|show|log|status|blame`,
  `ls`, `cat`, `rg`) and none of the writing/abbreviated arguments; every other tool denied).
- **Added (flow):** `TaskFlowService.settleReady` asks the reviewer after the checks pass (or at once
  for a task of kind `work`): none or no team → `reviewed`; an empty change or a code change whose
  `delivery.snapshot` equals the last non-failed `changes` verdict's `facts.content` → `blocked`
  waiting for the person ('No change was made' / 'Nothing changed since the last review') with a
  notice to a requester; else `startReview` starts a `role: "review"` run in the folder of the task
  with a new conversation each round (the task keeps its `runId` and `sessionId`, the review run id
  is the holder), `waiting.on = "reviewer"`, and `AgenticRunService` selects the `read-only` preset
  before the first turn and keeps `role` in the view and start event; `ended` routes a `role:
  "review"` view whose runId is the holder to `finishReview`; `readsOnly`/`isReview` answer by the
  conversation id from the persisted start event; the `verdict` row carries
  `facts: { verdict, round, since, content?, head?, sessionId }` (approve/changes) or
  `{ verdict: "failed", round }` (failed/stopped); `approve` → `reviewed` (attempts 0; subtask with
  requester and `approveSubtasks: "reviewer"` approved by the program, also with no reviewer; main
  task only with `approveMain: "reviewer"` and a reviewer that approved); `changes` counts the round
  after telling the findings (with messages that waited, id `task-message-<verdict row id>`), up to
  `rules.reviewRounds` (0 goes to the person at once; `Infinity` has no cap), past it waits for the
  person 'The review ended after <n> rounds: <reason>'; a missing verdict is asked once, then a
  failed review; a failed review (error, missing twice or a throwing `runs.start`) writes a `failed`
  row and starts another without counting a round, three failed verdict rows in a row wait for the
  person 'The review failed 3 times'; a cancelled review the flow did not cancel waits for the
  person 'The review was stopped' with no new review; `cancel`, `move` out of `in_review` and `assign` stop the review holder (`stopReviewHolder`) and release it; `isReview` treats a missing run as not a review and throws when the run cannot be read (the guard refuses);
  `approveNow` by the program of a code task with a folder of its own whose last non-failed verdict
  is `approve` compares `delivery.head` and `delivery.snapshot` with `facts.head` (newest `status`
  row `facts: { head }` after the verdict wins) and `facts.content`: a change writes the `status`
  row 'The branch changed after the review' `facts: { step: "moved" }` and runs `finished` again
  once, a second one waits for the person 'The branch changed twice after the review'; a person's
  approval passes; the conflict bring-in during approval writes the new `status` row
  `facts: { head }`; `teamTurn` gives a review the reviewer text and phase skills and no
  `task_*`/`subagent_*`/`team_*` tool; the base bundle's `approvalPolicy` applies `reviewVerdict`
  for a conversation that `readsOnly`; the board drawer draws `board-drawer-rounds` above 0 rounds
  (`harness.board.drawer.rounds` in en and pt).
- **Upstream:** the behavior follows the S10 code-map rules and the slice 10 prompt; no code was
  copied from a third party.
- **Added (slice 11, the person decides):** `TaskFlowService.requestChanges` (from `in_review` or `blocked` with no holder: message row, `rounds: 0`, `attempts: 0`, `tell` `The person asks for changes:`), `review` (code task in review of a team: `rounds: 0`, `attempts: 0`, status row, new review without the same-change rule), `evidence` (checks, verdicts, `change` from the folder while there or the last `merge` row's files, `finished`), the person-approval guards in `approveNow` (holder, `waiting.messageId`, open subtasks `Still open: <titles>`, protected base branch from `isProtected` in `protectedBranches.ts` and the `*` pattern), `rules.delivery: "pull-request"` (`TaskDelivery.pullRequest` in `delivery.ts`, `GitTaskDeliveryService.pullRequest` through `view`/`create`, row `merge` with `facts: { url, number }`, folder and branch kept), no-folder rules (main task worktree at its first code subtask, in-review code task holds the workspace folder until approved), `TaskService.thread(taskId, page)` by page with `wholeThread`, routes `GET /tasks/:id/thread?before=&limit=`, `GET /tasks/:id/evidence` (a reading in `device-routes.ts`), `POST /tasks/:id/request-changes` and `POST /tasks/:id/review` (person, limited device `403`); screen: `DcfHarnessBoardTaskService` (thread by page and evidence), `helpers/{actions,reason,format}.ts`, the drawer rewritten to its map (change/evidence/thread, message, actions menu, changes window, conversation window on slot `orchestration.conversation`), card reason line, `ngx-decaf-harness-menu`, `DcfHarnessAgentsRunConversationComponent` reading and following a `sessionId` (`panels.ts`).
- **Upstream:** the drawer, its actions and the reason follow the S11 code-map rules and the slice 11 prompt; no code was copied from a third party.

## Teams: a question belongs to the task

- **Added (door 9 and the flow):** `src/backend/core/task/talk.ts` (`mayTalk`: `targets` are `person`,
  the requester agent, the agents strictly under the caller and, with `talk === "team"`, every member
  of the team, caller excluded; an ask outside them is refused `You may ask: <labels>`);
  `TaskService.redirectQuestion(messageId, to)` (an unanswered `question` row moves to another
  target; unknown row 404, answered 409); `TaskAskTool` (`task_ask`) and `TaskAnswerTool`
  (`task_answer`, limited device refused) in `tools/builtin/task.tools.ts`, offered by `teamTurn`
  (`task_answer` only when agents are under the caller or `talk === "team"`, `task_ask` also to a
  task with no team); `TaskFlowService.ask` (question 1 to 4000 characters, up to 6 unique options
  with `consequence`/`estimate`, a `recommendation` that is a label, `followAfterMinutes` 5 to 1440
  only with one; a second open question refused; stores `question-<uuid>` kind `question`, settles
  `in_review` waiting on the person or the agent at `question.to` keeping the holder, routes and
  arms the follow timer), `answer` (`by` the person, the asked agent or the program; `option` must
  be a label; closes the question and stores an `answer` row; the program stores the recommendation
  or text with `Nobody answered in time: the recommendation was followed.`; tells the agent
  `Answer to your question "<text>": <value>` as a plain message for a lead, or wakes the task at
  once), `routeQuestion`/`redirectQuestionTo`/`deliverQuestionToLead`/`leadQuestions`/
  `answerQuestionsAtEnd` (the lead in its orchestration, else the agent's task of the same main root
  told at once or at its turn end, asked message id `<row>-asked`; redirect to the requester agent
  or the person with a `status` row when the target is not at work, never answered or cannot be
  told), the follow timer (`armFollow`/`runFollow`, one unref'd `setTimeout`, re-armed on `initialize`
  for the open questions with `followAt`, also after the server was off), `hasOpenQuestion` (blocks
  settle, plan, approval and `finishMainIfEnded`), a `STATUS: QUESTION` line with no open question
  creating one to the requester agent or the person, `message` refusing another author while one is
  open (`It waits for an answer: use task_answer.`) and answering `when its turn ends`, `ended`
  delivering an answer that came while the agent worked, and `cancel` closing every open question
  (`answer: "Cancelled"`, `answeredBy: "cancelled"`). Under `stoppedBy: "person"` the person's answer
  releases the task in one turn with the answer first; an agent's answer is held. Sub-agent runs
  whose status line is `QUESTION` end in `in_review` waiting for the asker through the same row.
- **Added (routes):** `POST /tasks/:id/questions/:messageId/answer` (`option` or `text` required;
  `by: "person"`, `201 { answered: true }`, `400` empty/wrong body, `404` unknown task or row, `409`
  already answered, `401` without a session), allowed to a limited device in `device-routes.ts`.
- **Added (screen):** `plugins/core/src/ui/undrawn/harness-decisions` moved to
  `plugins/core/src/ui/components/decisions` (`HarnessDecisionsComponent`, exported from
  `@decaf-ts/harness-core/ui`): kind `question` reads `Decision needed`, status reads
  `Waiting`/`Answered`, options are a `radiogroup` (`role="radio"`, `aria-checked`), a recommendation
  starts marked, choosing only marks and the main approve button (`chat-decision-approve-<id>`,
  `Approve "{label}"`, `color="primary"`, `size="small"`, `[loading]` disables it with `aria-busy`)
  emits `choose`; Discuss is outline small; the `button` theme slot is gone. Board drawer: the
  question card between meta and waiting (`board-question`), the free answer (`board-question-answer`,
  `board-question-text`, `board-question-send`) while the question is open, the follow line
  (`board-question-follow`, `harness.board.question.follow`) and `answerTaskQuestion`. Orchestration:
  `OrchestrationTeamModel.right` waiting count button (`harness.board.topbar.waiting` / `waitingNone`,
  disabled with none), `DcfHarnessBoardOrchestrationService.waitingTasks`/`waitingText`/
  `openNextWaiting` (reads the board on `enter` and on `Board` updates; questions first; goes to the
  next waiting task after the one in the address, wrapping), `OrchestrationWaitingHandler`, and the
  views tab back to the board when the `task` of the address changes. i18n keys
  `harness.chat.decisions.{approve,needed,pending,answered}`, `harness.board.question.*` and
  `harness.board.topbar.{waiting,waitingNone}` in en and pt.
- **Review round 1:** `ask` runs inside the task queue (`askNow`); `consequence`/`estimate` capped at
  500 characters; `task_ask` refused to a limited device; `start`, `retry`, `move` to `in_progress`
  `requestChanges` and `assign`, and `move` to any target other than `cancelled`, refuse `409` "It waits for an answer" while a question is open; `releaseFirstText`
  folded into `releaseText(first, waiting)`; decisions spec proves `loading` (disabled + `aria-busy`);
  waiting handler notes its reliance on the label signal; `harness.board.question.title` dropped;
  the unused-screens analysis links follow the moved folder. Round 2: `move` to every target but
  `cancelled` and `assign` refuse while a question is open (BLOCKER 1, tests added); `releaseText`
  JSDoc corrected.
- **Upstream:** the behavior follows the S12 code-map rules and the slice 12 prompt; no code was
  copied from a third party.


- **Added (teams slice 13):** `TaskFlowService.recover` after a server start (cut runs, reviews, questions, answers, merges, leads, due wakes and `next()`, once per data root through `ScheduleService.ownsData`), the activity watch with `noteActivity`/`activityOf` and the stall timer (`TaskView.lastActivityAt`/`reserve`), `TaskDelivery.merged`, `CliRequest.onActivity` in the providers CLI, the auto-resume skip for team conversations, and the board card's last activity, try and reserve badge.
- **Added (teams slice 13B):** `task_note` and the `NOTE:` line for `ownTools` programs (`notes` of `teamText`), the `note` kind on the thread; `activityState` (`src/shared/tasks/activity.ts`), the one `checkMinutes` timer (memory only) and `TaskService.announce()` with `activityOf` (`TaskView.activity`/`note`/`noteAt`), `modelOf` and `TaskView.model`/`agentModel`/`BoardView.lead`; the per-lead `leadCheckMinutes` check (`Task.notesToldAt`, `leadCheckText`/`leadCheckMessageId`); the board card/drawer/conversation model, note and now line, and the lead model line of `OrchestrationTeamModel`.


- **Added (teams slice 14):** `CostService.all()` (every stored row and every row of the process, once each, a row recorded while the store is read included, shared reading, cleared by `clear`/`dispose`); `src/backend/core/task/cost.ts` (`sumCost`, `taskOfRow`, `rowsOfTree`); `src/backend/core/task/budget.ts` (`BudgetStop`, `budgetText`, `budgetReachedText`); `BudgetReachedError` (`402`); `BudgetService.check` (task caps of the task and its ancestors, then provider, project and company hard-stop; reads no row with no cap; `view`/`spend` take an optional source); `PROVIDER_CALL_CHANNEL` (`agent/provider-call`) dispatched before each provider call in `recordRequestHeader` with the error through `noFallbackError`; `BudgetGate` (`registerBudgetGate`) on that channel (task from the session or its open main task, project from the task, session or the single project of the workspace; `flow.stopped` then `BudgetReachedError`, failures of the reading logged and never stopping); `TaskFlowService.useBudget`, `stopped`, budget stop in `next()` and `startNow`, `retry` for a `todo` waiting on the budget, `ended`/`finishReview`/`recover` budget rules, `canMoveByItself` false for budget waiting; `TaskService` clears `waiting` when a task goes `in_progress` and `null` clears `budgetUsd`/`budgetTokens`; `tasks.controller` refuses those fields from a limited device; `bootstrap.ts` registers the gate and the core budget question before the bundles; the review run gets `projectId` and `scopeWorkspaceId` of the task; board drawer cost block: cap line, spent line with the unknown-price badge, progress bar, dollar and token inputs and Save through `PATCH /tasks/:id` (`theme.drawerSection`/`theme.drawerText`/`theme.rowEnd`, ended tasks read only), `taskActions` retry for a `todo` waiting on the budget; i18n `harness.board.budget.{usd,tokens,save,help}` in en and pt.
- **Upstream:** the behavior follows the slice 14 prompt; no code was copied from a third party.

- **Added (teams slice 15):** `Task.estimateMinutes` and `task_plan` item estimate (whole 1..10080); `TaskGraphNode` gains `agentProfileId`, `sessionId`, `waiting`, `cost`, `treeCost`, `ready`, `openNeeds` (titles over every task, also the filter's) and `estimate`; `TaskGraphView.critical` and `criticalPath` in `src/backend/core/task/graph.ts` (only `depends` edges, task to need; non-ended tasks; ties by last task createdAt then lower id); `TaskService.graph(filter)` takes `workspaceId`/`sessionId`/`rootId` (root wins) and `board.controller.ts` fills the costs through `CostService.all`, `rowsOfTree` and `sumCost` (no call, no field); `src/backend/core/task/replan.ts` (`PlanTask`, `PlanDiff`, `diffPlan`, token SHA-1 of ids, revisions and sorted needs; kept tasks that ended or started); `TaskFlowService.previewPlan`/`applyPlan` with the plan checks (400 malformed, 422 refusal, 409 ended or old token) and `TaskService.replan` one change inside `enqueue` (re-diffs, writes needs first then changes then cancels with `notice: "due"`, blocked by a cancelled need goes `todo`, rollback in inverse order, thread row `facts: { step: "plan" }`, clears proposal waiting, main back to `in_progress` when something was added, `next()`, `wake(requester)`, finishMainIfEnded); routes `POST /tasks/:id/plan/preview` and `/plan/apply` (computer only, no PIN); `task_plan replace: true` proposes through a `status` row with `facts: { plan: <JSON text> }` and waits on the person without a message row, an open proposal is not finished (`finished`, `finishMainIfEnded`); `HarnessUiApi.graph(projectId?, workspaceId?, sessionId?, rootId?)`, `previewTaskPlan`, `applyTaskPlan`; screen `ngx-decaf-harness-graph-canvas` as the view Graph (inputs `workspaceId`, `sessionId`, `filter`, `actions`, `agentNames`; outputs `runNow`, `openTask`; critical path theme slots `edgeCritical`, `nodeCritical`, `legendLineCritical`; view bar/actions slots; inspector agent/cost/treeCost/estimate; "Open the task"/"Run now" with the waits/noAgent reason; filter select; export menu; approval question) and `ngx-decaf-harness-projects-replan` (two pages, preview then apply, stale 409); `DcfHarnessProjectsOrchestrationGraphService`; `helpers/export.ts` (`graphToMermaid`, `graphJson`, `downloadGraph`); slot `orchestration.view` (`plugins/board/src/ui/slots.ts`, `views.registry.ts`, board views tabs with `?view=` and `[ngComponentOutletInputs]="{ workspaceId, sessionId }"`); projects panel `projects.orchestration-graph` and `@decaf-ts/harness-projects` in `DEFAULT_ENABLED_PLUGINS`; i18n `harness.projects.graph.*` en and pt.
- **Upstream:** the behavior follows the slice 15 prompt; no code was copied from a third party.

- **Added (teams slice 15B):** `CostProjection` in `src/shared/tasks/cost.ts` (re-exported by `src/backend/core/task/cost.ts` and the core plugin types); `projectCost`/`sumProjections` in `src/backend/core/task/cost.ts` (30-day window of `done` tasks per agent, own rows with known prices and one currency, mean less what each open task spent, never under 0; no open task is known with `left: 0`, no mean or two currencies is not known); `TaskGraphNode.projection`/`movable`/`revision` and `TaskGraphView.projection` filled in `board.controller.ts` `GET /graph` (movable false for a limited device); `src/backend/core/task/moveTask.ts` (`taskBegan`, `taskMovable`, `parentRefusal` with the refusal table and the cycle over every edge plus the new line); `TaskService.setParent` (re-read inside `enqueue`, `409` old revision, `check` again); `TaskFlowService.moveUnder` (requester becomes the new parent's conversation, `status` row `facts: { step: "parent" }`, `Moved under "<title>"`/`Moved to the top`, kind promotion up to the main, main back to `in_progress`, `next()`, wake of the old requester, `finishMainIfEnded`) and `parentsOf`; routes `GET /tasks/:id/parents` and `POST /tasks/:id/parent` (`403` to a limited device, `400`/`401`/`404`/`409`); `HarnessUiApi.taskParents`/`moveTaskUnder`; `computeLayers(view, sort?)`/`layoutGraph(view, sort?)` `priority` ordering inside each layer only; canvas `sort` input and `graph-sort` select, `graph-projection` badge and `graph-node-projection` (`projection`, `projectionUnknown`, `branchProjection`, `estimated`, `partial`), drag re-parenting with a 6 px threshold and `data-drop` (`nodeDrop`/`nodeDragged` theme slots, `taskParents` at drag start, `moveTaskUnder` on drop, Escape cancels), the "Move under..." menu (`graph-canvas-move`, `ngx-decaf-harness-menu` `searchable`, `noParent` when none), `moved` announcement, refusal alert kept across the re-read (`DcfHarnessProjectsOrchestrationGraphService.moveTask`); i18n `harness.projects.graph.{sort,sortOrder,sortPriority,projection,projectionUnknown,branchProjection,estimated,partial,move,top,noParent,moved}` en and pt.
- **Upstream:** the behavior follows the slice 15B prompt; no code was copied from a third party.

- **Added (teams slice 16):** `src/backend/core/task/usage.ts` (`OrchestrationUsage`, `orchestrationUsage`: the stored calls of the lead and of the tasks once each, task ids resolved by `taskOfRow`, added up by `foldGroups`, tasks with their reports and rounds, finished tasks and cost of each finished task); `src/backend/core/task/history.ts` (`OrchestrationRow`, `orderedOrchestrations`, `orchestrationRows`: the past orchestrations of a workspace, newest first, state from the last main task, leaf tasks done and total, cost, archived, team name); `TaskService.list` filter `sessionIds` and `TaskService.countReports` (the `report` rows of a task, read once for all); routes `GET /board/usage?sessionId=` (`board.controller.ts`, `400` with no id, zeros for an unknown conversation) and `GET /orchestrations?workspaceId=&page=&limit=` (`orchestrations.controller.ts`, page from 1, limit 1..100 default 10, `400` outside); device routes for a limited device; `OrchestrationUsage`/`OrchestrationRow`/`OrchestrationPage` in the core plugin types, `HarnessUiApi.boardUsage`/`orchestrations`, `SessionSummary.running`; screen views in the slot `orchestration.view`: Team (`agents.team-at-work`, order 30; `ngx-decaf-harness-agents-team-graph` gains `workspaceId`/`sessionId`, optional `hierarchy`, the states of `helpers/team-state.ts` (`agentStates`, `relativeTime`) under the tree, task links to `?task=<id>&view=`), Usage (`usage.orchestration`, order 40; `ngx-decaf-harness-usage-screens` gains `workspaceId`/`sessionId`, reads `boardUsage` and the agent names, joins no heading), and the board History tab drawn by `ngx-decaf-harness-board-views`; `ngx-decaf-harness-usage-attribution` gains `orchestration` and `agentNames` with the three tables by task, agent and model (`helpers/attribution.ts`: `byKey`, `modelFacts`); texts `agents.atWork.*`, `harness.ai.usage.orchestration.*`, `harness.board.history.*` in en and pt.
- **Upstream:** the behavior follows the slice 16 prompt; no code was copied from a third party.

- **Added (teams slice 16B):** `AgentHierarchyService.copy` and `POST /hierarchies/:id/copy` (device route, `HarnessUiApi.copyHierarchy`, team menu Copy before Delete with `teams.service.ts copyTeam()`); `AGENTS_SETTINGS_CHOICES.afterMerge` and `taskNotices`, `AgentsSettings.afterMerge`/`taskNotices`, `TASKS_FIELDS`, `Task.afterMerge`/`folderKept`, `UpdateTaskRequest.afterMerge` (`409` when the task ended), `TaskDelivery.close` `{ keepBranch?: true }`, the flow's `afterMerge` choice and `removeFolder`, `DELETE /tasks/:id/folder` (device route, `HarnessUiApi.removeTaskFolder`), drawer `board-after-merge`/`board-folder-kept` and menu `remove-folder`; agent `instructionsFolder`/`instructionsFile` (`AGENT_PROFILE_LIMITS`, models, types, fill, versions, `AgentProfileError`), `src/backend/core/studio/instructionsFolder.ts` (`readInstructionsFolder`, `composeInstructions`, `cutInstructionsText`), read in `runtimeForRun` and `runtimeOfSession` (never `runtimeOf`), pane folder field `agents-instructions-folder` and file `agents-instructions-file`; `AgentsSettingsHandler` asks `Notification.requestPermission()` only when `taskNotices` turns on (toast on refusal), `plugins/board/src/ui/services/waiting-notices.service.ts` (`DcfHarnessBoardWaitingNoticesService`, started by `BoardPlugin.start()`), `plugins/board/src/ui/helpers/waiting.ts` (`waitsForPerson`), desktop `Permission::Notifications` allowed to the app page only; texts `agents.tree.action.copy`, `agents.settings.afterMerge.*`, `agents.settings.taskNotices.*`, `agents.field.instructionsFolder*`, `agents.field.instructionsFile`, `harness.board.folder.*`, `harness.board.action.removeFolder`, `harness.board.notice.many` in en and pt.
- **Upstream:** the behavior follows the slice 16B prompt; no code was copied from a third party.

- **Added (teams slice 17):** `WorkflowService.onRunState(listener)` (called inside a try after each end emit, in `appendCancelledEvents`, and in `resume` after `recordRunStart`, with `state.variables.taskId` when text) and `WorkflowService.isActive(runId)`; `TaskFlowDependencies.workflows` wired in `bootstrap.ts`; `TaskFlowService.startWorkflow`/`startWorkflowNow` (claim, workflow route, `workflows.run` with `wait: false` and `approveFor`, task context + criteria + message rows cut to 20,000 characters), `onWorkflowRunState`/`applyWorkflowState` (awaiting_human → in_review waiting person holder kept; running → in_progress; succeeded → report `report-<run id>` and in_review holder null attempts 0; failed/blocked → blocked waiting external; cancelled → blocked waiting person unless `cancelledByFlow`), `stopRun` for agent or workflow run ids, `tellNow` starting a new run, `messageNow` storing for the next run, `stopNow` refusing a workflow task, `approveNow` refusing a held workflow gate, `recover` rule 2 for workflow runs, `next()` counting/starting workflow tasks and `TaskGraphNode.ready` with `workflowId`; `TaskRoutingService.routeToWorkflow` uses `flow.startWorkflow` when `flow` exists and `wait !== true` (validation and `checkApproval` before, answer `routed` with `runStatus: "running"`), `wait: true` keeps `assign`; `DELETE /tasks/:id/route` refuses a held task `409` "Cancel the task first"; `src/backend/core/task/context.ts` (`taskContext` moved from `TaskRoutingService`); `src/frontend/src/app/pages/workflows/WorkflowsPage.ts`, `guards/workflows.guard.ts`, routes and menu `menu.workflows`, `PLUGIN_PATHS`, `StudioWorkflowsPlugin.start()` leaving the page, `@decaf-ts/harness-studio-workflows` in `DEFAULT_ENABLED_PLUGINS`; `HarnessWorkflowCanvas` three regions (`side`, `canvas`, `inspector`), `choose`/`openAddress`/address `paramMap` following, `harness.workflow.error.notFound`, `harness.workflow.inspector.empty`, header `ngx-decaf-button` and error `ngx-decaf-alert`; board drawer workflow state/blocks (`board-drawer-workflow-state`, `board-drawer-workflow-block`), `board-action-workflow`, `DcfHarnessBoardTaskService.workflowRun`, `taskActions` no Stop for a workflow task; i18n `harness.board.workflow.*`, `menu.workflows`, `harness.workflow.error.notFound`, `harness.workflow.inspector.empty` en and pt; tests `run-state.test.ts`, `task-workflow.test.ts`, `workflows.guard.spec.ts`, canvas/board/server additions.
- **Upstream:** the behavior follows the slice 17 prompt; no code was copied from a third party.

- **Added (teams slice 18):** `SubagentStartRequest.onStarted`; `TaskFlowDependencies.consults` wired in `bootstrap.ts` only with `options.listens !== false` and `includesWebSurface(profile)`; `BudgetGate` lists `work`/`code`/`consult` and calls `stopped` for the consult of a child conversation without `taskId`; `TaskFlowService.canConsult()`/`consult` (spawn without the caller signal, wait for `onStarted` or a refusal, `TaskService.consult` write with the caller workspace/project, cancel the child on write failure, settle the end in `consultEnded` with report `report-<childSessionId>`, `done`/`cancelled` notice `due`, failure `The agent failed: <message>`, cap `The agent stopped: <budgetText>`, and the wake of the requester) and `wakeConsult` (mode ordinary conversation, source `{ kind: "consult", taskId }`, entries `- <agent> [<task id>]:` with answers cut at 4,000 characters and `The answer goes on: read it with task_read.`, one wake when no consult is `in_progress`, cancelled alone wakes nobody); `TaskService.consult`, `TaskService.list({ kinds })` (default leaves `consult` out, columns/graph too), `TaskService.create` still accepts `consult` while `POST /tasks` refuses other kinds with `400`, refusals `409` "This is a question to an agent, not a card" on `start`/`retry`/`approve`/`requestChanges`/`message`/`move`/`stop`/`review`/`note`, `cancel` calls `consults.cancel(sessionId)`, `recover` settles an inactive `in_progress` consult as failed with `The server stopped while the agent worked`, `recoverWakes` includes consult notices, `below(sessionId)` answers consults for a no-task conversation and `teamTurn` keeps `task_read` there; `registerSubagentTools` deps `consults` (base bundle reads `Service.get("harness-task-flow")` inside `try`), tool result `{ asked, taskId, note }` and meta, definition sentence `With agent the call answers at once, and the answer of the agent arrives by itself later: end your turn, or go on with other work.`; chat `triggerTitleKey("consult")` → `message.trigger.consult` with the `task` icon, texts en "Answer of an agent" / pt "Resposta de um agente"; tests `task-consult.test.ts` (new, 11 cases), `agent-call.test.ts` waits and two new cases, chat spec `names the answer of an agent`.
- **Upstream:** the behavior follows the slice 18 prompt; no code was copied from a third party.

- **Added (teams slice 18B):** the children of a team run delegate at the same time (`AgentDelegateTool.runsAlongside = true`, no `toolLimits` in `runAgent`, `delegate` counts the child before its first await, and two children at once may each pass the token limit by one call) and an `agent` block of a workflow runs its agent with its tools through `AgenticRunService` (`AgenticRunRequest.block`/`agentRevision`/`route`/`signal`/`onChunk`, `AgentTurnOptions.blockId` in the `assistant/message` payloads and `CostService.ingest`); `WorkflowExecutorOptions.runAgent` (prompt interpolation and 400,000-character tail, `workflow/chunk` emission and restart on `LLM_FALLBACK_EVENT_TYPE`, cost rows of the run and block counted once, output the last text else `lastOutput`), `WorkflowAgentSelection.revision`, `agentsOf` using `runtimeForRun`, `WorkflowRun.approved`/`workspaceId`, `RunWorkflowRequest.workspaceId`, the workspace of the card in `TaskFlowService.startWorkflowNow`, `WorkflowService.runAgent` (label `<workflow>: <block label or id>`, `wait: true`, approve refusal for wide agents of unapproved runs, error/stopped views as `WorkflowRunError`) and `403` for a limited device on `POST /workflows/:id/run` and `POST /workflows/runs/:runId/resume` when the executed document has an `agent` block (`WorkflowService.documentForRun`/`runHasAgentBlock`), the conversation found by the `block` of the run-start event; tests `agentic-run.test.ts` additions, `workflow-agent-block.test.ts` (new) and the `agent-callers.test.ts` expectation of the block system prompt.
- **Upstream:** the behavior follows the slice 18B prompt; no code was copied from a third party.

- **Added (pull-request-follow slice 1):** git reads one pull request by number (`pull-request-state.ts`, `readPullRequestState`, up to 5 pages of checks: `TaskDelivery.pullRequestState` / `GitPullRequestService.state`), logs a failed job with `gh run view --job <job> --log-failed` (`TaskDelivery.pullRequestLog` / `GitPullRequestService.jobLog`, last 20 lines cut at 500, last 50 answers in memory), pushes corrections by number without force (`TaskDelivery.updatePullRequest` / `GitPullRequestService.update`, shared queue `queueKey(workspaceId, { worktree })` with `create`), fetches and merges a branch (`TaskDelivery.bring`: `fetchArgv`/`fastForwardArgv`, `from: "branch" | "base"`, fast-forward or merge with `leaveConflict`, `onlyAhead`, `conflict`/`no-remote`/`failed`), and `GitTaskDeliveryService.close` accepts lost own commits when `pushed` is the head; door 2 of spec `pull-request-follow`.
- **Upstream:** the behavior follows the slice 1 prompt of spec `pull-request-follow`; no code was copied from a third party.

- **Added (workflow-triggers slice 1):** a run names the version it executes (`RunWorkflowRequest.revision?: number | "published"`, else the draft with `WorkflowRunView.draft?: true` and `workflowRevision = publishedRevision ?? 0`; `"published"` without one is `WorkflowRunError` "Publish the workflow first"), says what started it (`WorkflowRunCause` on `WorkflowRunView.cause` and `WorkflowRun.cause`, `{ kind: "person" }` when absent; the run route passes `person`, `TaskFlowService.startWorkflowNow` and `TaskRoutingService.routeToWorkflow` pass `{ kind: "task", text: <task title> }` and `revision: "published"` when the workflow has one, and both plus `checkApproval(id, approve, revision?, ...args)` work on the document that runs), carries `WorkflowRun.owner?: LockOwner` while `running` (one `newLockOwner()` per service, cleared at every end and gate, set again by `resume`) so `WorkflowService.recover(...args)` fails once the `running` rows not in `activeRuns` whose `ownerState` is `dead` ("The server stopped while it ran", one `workflow/run-end` and one `onRunState`), awaited by `bootstrap.ts` before `TaskFlowService.recover`; `WorkflowRunOverrides.runId`/`cause` (an existing run id is the store's `ConflictError`); `WorkflowService.listRunsPage(workflowId, { page, limit }, ...args)` returning `{ runs, total }` by the store (`startedAt` newest first, then `id`; `page` from 1, `limit` 1 to 100 default 25, else `400`; a page past the last answers empty with the total) and `GET /workflows/:id/runs?page=`; `WorkflowService.restore(id, revision)` and `POST /workflows/:id/versions/:revision/restore` (`403` to a limited device through `src/backend/server/auth/limited-device.ts` `assertComputerOnly`/`isLimitedDevice`, moved out of `tasks.controller.ts`); `HarnessUiApi.workflowRunsPage`/`restoreWorkflowVersion` and `revision` in `runWorkflow`; tests `workflow-truth.test.ts` and `workflow-triggers.test.ts`.
- **Upstream:** the behavior follows the slice 1 prompt of spec `workflow-triggers`; no code was copied from a third party.

- **Added (workflow-triggers slice 2):** `triggers.ts` (`WorkflowTrigger`, `WorkflowEvent`, `triggerOf`, `matches`), `WorkflowBlock.trigger?` and trigger validation (`trigger.place`, `trigger.fields`); `WorkflowTriggerService` (`harness-workflow-triggers`: `initialize`, `onChange`, `fire`, `start`, `view`, `set`, `events`, `overview`, `useSurface`, `useNote`) with `WorkflowTriggerRow` (`harness_workflow_triggers`) and `WorkflowTriggerEvent` (`harness_workflow_trigger_events`, id `trg-<first 32 hex of sha256("<workflowId>:<event id>")>`, also the run id); one event starts one run, `atOnce` queues in order and `awaiting_human` frees a place, `perHour` pauses with its reason, an agent that became wider pauses, publishing a commanding, wide or limited-device version pauses or turns the trigger off, a card given to the workflow does not start it, events older than 30 days are pruned, and the input of a run begins with the sentence that it is data and `variables.event` carries the cleaned event; `WorkflowService.onPublished`/`onRemoved`/`startNeeds`, `publish(id, by, ...args)` and `remove` cancels its runs; routes `GET /workflows/triggers`, `GET`/`PUT /workflows/:id/trigger`, `GET /workflows/:id/trigger/events`; updates item `Workflows` (`WORKFLOWS_UPDATES`, `WorkflowsSource`, item `all`); `HarnessUiApi.workflowTrigger`/`setWorkflowTrigger`/`workflowTriggerEvents`/`workflowTriggers`; plugin `studio-workflows` holds the trigger surface with `ctx.effect`; tests `triggers.test.ts`, `workflow-triggers.test.ts`.
- **Upstream:** the behavior follows the slice 2 prompt of spec `workflow-triggers`; no code was copied from a third party.

- **Added (workflow-triggers slice 3):** `ScheduleTarget` gains `{ kind: "workflow"; workflowId }` (`Schedule.workflowId`, `targetOf`, `normalizeTarget`); `ScheduleService.useWorkflows(runner)` sets the `due({ workflowId, scheduleId, occurrenceAt })` runner for workflow targets (a missing runner throws `SCHEDULE_NOT_READY` and leaves the occurrence due), `completeDelivery` delivers a workflow occurrence without any conversation and commits the receipt `sessionId` `workflow:<workflowId>` / `messageId` `schedule:<scheduleId>:<occurrenceAt>` without writing `targetSessionId`; `list({ workflows: true })` includes workflow rows, the schedule tools answer `SCHEDULE_NOT_FOUND` for them and an ended schedule shows no `nextRunAt`; `WorkflowTriggerService` owns the row `workflow-<workflowId>` through `followSchedule`, the one owner of its state (created, edited with timing/title/prompt or resumed while the plugin is on and the trigger is on and not paused by time; while the plugin is off an active row of such a trigger is left as it is and create/edit/resume wait; an off or paused trigger pauses an active row; a missing workflow or a trigger not by time deletes the row), runs it for every stored row on `initialize` and when `useSurface()` goes 0 to 1, answers `view.nextAt` from that row, turns a one-instant trigger off after its run, its `due(input)` throws `SCHEDULE_NOT_READY` while nobody holds the surface else fires the event `schedule:<scheduleId>:<occurrenceAt>`, and `validation.ts` checks a schedule trigger with `normalizeTiming` answering `trigger.timing`; `bootstrap.ts` wires `useWorkflows` to `due`; test `workflow-schedule.test.ts`.
- **Upstream:** the behavior follows the slice 3 prompt of spec `workflow-triggers`; no code was copied from a third party.

- **Added (teams slice 20):** the private task list of a conversation is kept in `harness_tasks` as rows of the kind `list` (`Task.list` `{ id, needs }`, `TaskService.over(alias)`/`listRows`/`putListRow`, `AdapterBoundModelService` in `src/backend/core/persistence/`, `taskOf`/`snapshotOf` in `src/backend/core/team/models.ts`); `TeamTaskService` keeps its face and reads `harness_team_tasks` only for rows of before; `list()`, `columns` and `graph` leave `list` out and `TaskFlowService` refuses the card actions and `cancel` on it with `409` "This row is of the list of a conversation"; `POST /tasks` refuses `kind: "list"` with `400`; README, `workdocs/5-HowToUse.md`, `AGENTS.md`, `src/backend/core/AGENTS.md`, `workdocs/ai/specs/STATE.md` and the `harness-plugin` skill document the teams.
- **Upstream:** the behavior follows the slice 20 prompt; no code was copied from a third party.

- **Added (projects-page slice 1):** `Project.workspaceIds`/`ProjectView.workspaceIds`, `ProjectService.addWorkspace`/`removeWorkspace`/`holds`/`projectOf`/`onChange` (`mergeForUpdate: false` on writes), `mainCheckoutOf` (`project/mainCheckout.ts`), `POST /projects/:id/workspaces`, `DELETE /projects/:id/workspaces/:workspaceId`, client `addProjectWorkspace`/`removeProjectWorkspace`, `CostService.ingest` asks `projectOf` of the conversation's folder; `TaskService`/`BoardService`/`IntegrationBindingService`/`BudgetGate` ask `projectOf`/`holds`.
- **Upstream:** the behavior follows the slice 1 prompt of spec `projects-page`; no code was copied from a third party.
- **Added (projects-page slice 2):** Project pinned/pausedAt/archivedAt/stoppedTaskIds, ProjectService.stopped/stoppedIds/pause/resume/forgetStopped/stoppedTasks/archive/restore, ProjectPausedError and projectAdmission.ts; refusals in SessionsApiService, TaskFlowService, AgenticRunService and WorkflowService; ChangeRecord/ChangeLogService/harness_changes/change/recorded and GET /changes; ProjectActionsService, its routes and recovery; update item Project (ProjectSource); audit category change and draftFromChange; client pauseProject/resumeProject/archiveProject/restoreProject/changes.
- **Upstream:** the behavior follows the slice 2 prompt of spec `projects-page`; no code was copied from a third party.

- **Added (workspace-checks-screen slice 1):** every check run keeps a row in harness_workspace_check_runs (result, seconds, scrubbed 65,536-char log, cut; newest 20 per name and place; setup named setup), with recovery, workspace-removal stop and deletion, person run/stop/last/page/log routes (limited device reads; writes and run/stop ask personCheck), main-copy ownership through TaskDelivery.mainFolder and the WorkspaceChecks update item.
- **Upstream:** the behavior follows the slice 1 prompt of spec `workspace-checks-screen`; no code was copied from a third party.

- **Added (pull-request-follow slice 2):** pull-request follow loop in `TaskFlowService`/`PullRequestFollowService` (`Task.pullRequest`: `TaskPullRequest`, thread rows `pr-<number>-<task id>-<what>`, `pullRequestOf`), one timer with backoff, send/bring/checks, finish at merge (after-merge choice, person's copy brought up to date), closed/refused/cancel/finish/recover; `AgentsSettings.followPullRequests`/`pullRequestSeconds` (`AGENTS_SETTINGS_CHOICES`/`AGENTS_SETTINGS_LIMITS`); board waiting badge and worktree task mark; no upstream module added.
- **Upstream:** the behavior follows the slice 2 prompt of spec `pull-request-follow`; no code was copied from a third party.

- **Added (pull-request-follow slice 3):** `src/backend/core/task/pull-request/news.ts` (`PullRequestNews`, `newsOf`, `newsText`, `newsFrame`); `TaskFlowService.pullRequestRead` pass row, news split (setting, trust, three told rows of a thread, three corrections from the last pass or person), branch and base bring with conflict handling, scrubbed failed job logs, one `tellNow` and told rows; `reviewed` sends with `fix` or waits with `ask`/`off`; public `sendPullRequest`/`unsent`; the lead holder is released at its turn end; tests `pull-request-news.test.ts` (unit), `task-pull-request-news.test.ts` (integration) and the real-server pull-request test in `orchestration-worktrees.test.ts`; core names no program.
- **Upstream:** the behavior follows the slice 3 prompt of spec `pull-request-follow`; no code was copied from a third party.

- **Added (workspace-checks-screen slice 2):** suggestChecks (suggest.ts), lockfileProgram (setup.ts), TaskChecksService.suggest/writeFile (writes .harness/checks.json from the stored owner row, flag wx, 409 refusals, approves its SHA-256), routes GET /workspaces/:id/checks/suggest and POST /workspaces/:id/checks/file (computer only, not in device-routes.ts).
- **Upstream:** the behavior follows the slice 2 prompt of spec workspace-checks-screen; no code was copied from a third party.

- **Added (projects-page slice 3):** `Project.billingCode` (at most 60 characters, empty clears it; in `ProjectView`, create/update requests and the clients) ; `src/shared/projects.ts` (`ProjectHealth`, `ProjectHealthReason`, `ProjectMoney`, `ProjectLine`, `ProjectsOverview`, `ProjectDetail`, `ProjectTaskRow`, `ProjectTaskNeed`, `needsPerson`: `blocked` or `in_review` waiting for the person); `ProjectOverviewService` (`overview`, `detail`, `taskPage`: totals and lines added up on the server, failing checks through `TaskChecksService.last` once per registered folder of a non-archived project, spend from `CostService.groups` of the month with currencies kept apart and `priceUnknown`, budget from `BudgetService.get`, health and reasons in order, pinned first then name with archived last; detail with folders (missing ones named), 8 last tasks, 8 last conversations without `origin` or `taskId`, enabled integrations; attention views through `needsPerson`, archived projects left out with no project chosen); `TaskService.page` (statuses and optional project, kind `list` left out, `updatedAt` descending then `id`, `Task.updatedAt` `@column()`); `ProjectSource` also listens to `TaskChecksService.onChange`; routes `GET /projects/overview`, `GET /projects/tasks`, `GET /projects/:id/overview`; `DEVICE_ROUTES` adds the five project readings; client `HarnessUiApi.projectsOverview`/`projectTasks`/`projectDetail`, shared types re-exported by `plugins/core/src/ui/api/types.ts`, fixtures `projectLine`/`projectDetail` and the stub methods.
- **Upstream:** the behavior follows the slice 3 prompt of spec `projects-page`; no code was copied from a third party.

- **Added (projects-page slice 4):** `ProjectLine.budget.alertAt` (`Math.round(warningThreshold * 100)` in `ProjectOverviewService`); the Projects page (`ngx-decaf-harness-projects-page`) redrawn with the server numbers (`projectsOverview`), sidebar (search, Pinned, All projects, Show archived, Archived, foot), four tiles, project cards (`harnessSettingsCardSurfaceClass`), cross-project activity table with period/agent fields (month reading for cards/inspector, second filtered reading with its own stale guard), inspector (chips, agents, monthly budget with alert percent, pause switch/Restore, pin switch), `Project`/`Board` updates subscription, the New project window (`ngx-decaf-harness-modal`, registered picker and disk folder via `createWorkspace({ path })`, generated key, `409` key beside field), the Pause window (`pauseProject` with or without `stop`) and the resume approval question (`resumeProject` `401`); helpers `projectsAddress` and `formatMoney`/`ago`; i18n `harness.projects.*` page keys in `plugins/projects/src/ui/i18n`; route `/projects` (`ProjectsPage`, `projectsGuard`, menu Projects), `PLUGIN_PATHS.projects`, `ProjectsPlugin.start()` leaves the page when the plugin is off, `settingsSection` contribution removed; fixtures `pauseProject`/`resumeProject`/`archiveProject`/`restoreProject`. No upstream file was changed.
- **Upstream:** the behavior follows the slice 4 prompt of spec `projects-page`; no code was copied from a third party.

- **Added (projects-page slice 5):** the Projects page shows one project and the cross-project lists: helper `projectsScreen` (`portfolio`/`tasks`/`attention`/`overview`/`project-tasks`, unknown `view` is the default) beside `projectsAddress`; addresses `/projects?view=tasks`, `/projects?view=attention` (all projects; the `?project` query filters and a second choice clears it) and `/projects/:projectId` with `view=overview` or `view=tasks`, route `projects/:projectId` (`ProjectsPage`, `projectsGuard`, no menu); sidebar Views (`Portfolio`, `Portfolio spend` to `/usage` while the `usage` plugin is active, `All open tasks`, `Needs attention` with count), one-project title line (`ngx-decaf-select [disableClear]="true"` of the overview projects, view group `view.overview`/`view.tasks`); one centre table (`#centreTable`, `theme.table`) reused for activity, all tasks and last tasks (columns task/project/agent/state/waits-for/changed, task button to `/orchestration/<folder>?task=<id>` when the task has a folder and the `board` plugin is active, `noFolder` text otherwise; `projectTasks` 50 a page, Show more, dedupe by id, `moreFailed`, board change re-reads `limit` = rows on screen at most 100); one-project overview from `projectDetail` (four tiles including `tile.waiting`, Folders with `/workspace/<id>` link and `gone` warning, Last tasks (8) with See all, Last conversations to `/workspace/<folder>?sessionId=<id>`, Integrations badges, each card's own empty text; loading, failure with Retry, unknown project `404` card with See all projects); inspector last button `inspector.open` on `/projects` only; theme slots `projectField`, `headerEnd`, `group`, `navTrail`, `moreRow`; i18n `harness.projects.*` keys en/pt; tests for views, one project, unknown project, task open, Show more, board refresh, detail cards and `projectsScreen`; `ProjectLine.budget.left` (`Math.max(0, limit - spent)` in `ProjectOverviewService.lineOf`) is the one left amount, summed in the overview totals and read by the detail budget-left tile. No upstream file was changed.
- **Upstream:** the behavior follows the slice 5 prompt of spec `projects-page`; no code was copied from a third party.

- **Added (workspace-checks-screen slice 3):** Settings > Checks of `plugins/workspaces` (`src/ui/components/checks/`, `ChecksLayoutModel.ts`, `checks-section.handler.ts`): list of stored checks with last results, setup and `.harness/checks.json` cards, suggest/edit modals, run/stop/log, approval question in a modal; `HarnessUiApi` workspace checks methods; texts `harness.workspaces.checks.*` en/pt.
- **Upstream:** the behavior follows the slice 3 prompt of spec `workspace-checks-screen`; no code was copied from a third party.

- **Added (usage-budgets slice 1):** `src/backend/core/cost/spent.ts` (`spentIn`, `SpendPeriod`, `SpendFilter`, `SpendSum`: calls of the present local month or day by currency in capitals, `runId` not cut by the period, `callsWithoutPrice`); `BudgetLayer.daily`, partial `PUT /ai/budget` (absent `limit`/`currency` keep the stored values when another field changes; `limit: null` stores none; `daily` positive or `null`), `HarnessBudgetView` gains `daily`, `spentToday`, `dailyState`, `month`, `callsWithoutPrice`, `uncounted`; `BudgetService` clock (`now`), month caps of company, project and provider in the layer currency via `sumOf` (never process memory when `all` exists), view `state` hard-stop at the month limit, providers of the present month only, `daily` after the month limit, `BudgetStop.period` and `budgetText` ending ` this month`/` today`; client types of both copies.
- **Upstream:** the behavior follows the slice 1 prompt of spec `usage-budgets`; no code was copied from a third party.

- **Added (usage-budgets slice 2):** `BudgetLayer` gains `agentCaps`, `perRun`, `perTask`, `onCap`, `askAbove`, `cheaperAtAlert`; `PUT /ai/budget` validates them (positive or `null`, `agentCaps` replaces the list, `onCap` `stop`/`ask`, boolean `cheaperAtAlert`) and `GET /ai/budget` returns them with `agentUsage`; `BudgetService.check` gains `agentId`/`runId`, checks task (`budgetUsd`/`budgetTokens`, then `perTask` over `rowsOfTree`), run, agent, provider, project and installation, and `BudgetStop` gains `cap` `"agent"`/`"run"` and `ask`; `BudgetService.near`; `BudgetGate` asks `budget_continue` on a stop with `ask` (allowed turns through `turn/end`, turn signal abort without `flow.stopped`, limited device refused), and on `agent/provider-route` chooses the first cheaper reserve whose provider gives no stop; `AgentLoopService` adds `runId`/`signal` to `PROVIDER_CALL_CHANNEL` and `PROVIDER_ROUTE_CHANNEL`, uses the chosen reserve as the step's primary (`role: "cheap"`) with the agent's model as next reserve and records a `"budget"` routing fallback once per turn; `LlmFallbackReason` gains `"budget"`; `WorkflowExecutorOptions.beforeCall`, `WorkflowService.useCallGate` and the `bootstrap.ts` gate stop direct workflow model calls with `BudgetReachedError` and `noFallback`; `TaskFlowService.useBudget` lets a task start under a limit that asks and passes the task agent.
- **Upstream:** the behavior follows the slice 2 prompt of spec `usage-budgets`; no code was copied from a third party.

- **Added (workflow-triggers slice 7):** the workflow page map: workflows at the left with a filter and `trigger.kind.<kind>` meta from `workflowTriggers`; runs by page (`workflowRunsPage`) with cause (`cause.text` or `cause.*`), clock time, draft badge and `Show more ({shown} of {total})`; held-runs bar opening the oldest waiting run at its gate; versions menu showing published/draft/never, restore asking first when the draft would be lost and relabeling on language change; `+ node` menu with the nine block kinds; `Run test` in the header; empty state with New; failure with Retry; three columns (list | canvas | inspector); the block palette moved to `plugins/studio-workflows/src/ui/undrawn/harness-block-palette` (kept exported, drawn by nobody); new `harness.workflow.*` keys (`run.test`, `versions.*`, `list.*`, `runs.more`/`runs.test`, `cause.*`, `held`, `trigger.kind.*`) and dead toolbar keys removed in `en.json` and `pt.json`; shared re-exports `WorkflowRunPage`/`WorkflowTriggerOverview`/`WorkflowTriggerView` in `plugins/core/src/ui/common.ts`; fixtures `workflowTriggers` and story `workflowRunsPage`; tests canvas spec additions (mix badge, add block, nine kinds, node selection, edges, regions, runs cause/draft/Show more, oldest waiting, versions restore and language relabel), `i18n.spec.ts`, `stories.spec.ts`, `b6-standards.test.ts` and `moved-folders.json` palette row.
- **Upstream:** the behavior follows the slice 7 prompt of spec `workflow-triggers`; no code was copied from a third party.

- **Added (usage-budgets slice 3):** `BudgetLayer.alerted` (stored, never in a route or request; `BudgetService.update` prunes changed limit keys, `markAlerted` writes one key, both serialized by a private `exclusive`); `BudgetService.update(input, by, context)` records `changes.record` (`subject: "budget"`, `subjectId: "company"` or the project id, `action: "update"`, only changed fields as `before`/`after`, failure logged and `200` kept) and dispatches `budget/changed`; `BudgetService.list`/`GET /ai/budgets` answers `{ company, projects, alerts }` with `hard-stop` first then larger share, `label` provider/agent name or `""`; `BudgetWatch` (`src/backend/server/services/BudgetWatch.ts`, in `module.ts`, started/stopped in `bootstrap.ts`) listens to `cost/row` (`setImmediate` coalesced look at company and the projects of the calls), tells once by storing then dispatching `budget/alert` `{ scope, projectId?, name, limit, state, ask }`, skips `warning` after `hard-stop` in the period, listens to `budget/changed` to look at all layers and call `resumeWaiting()` (`flow.retry(id, { by: "program" })` for `todo` tasks with `waiting.on: "budget"`, by priority then age, leaving `TaskTransitionError`), and arms one unref'd `setTimeout` to local midnight that dispatches `budget/changed` and resumes waiting tasks; `BUDGET_UPDATES = "Budget"` (`BudgetSource`, item `all`, one `changed()` per tick on `budget/changed`/`budget/alert`); `BudgetNotice { type: "budget"; scope; name; limit; state; ask }` in `src/shared/notices.ts`, `noticeOf` mapping and `sse.ts` channel; `GET /ai/budgets` in `src/shared/remote/device-routes.ts`; client types in `plugins/core/src/ui/api/types.ts`, `HarnessUiApi.budgets()`/`updateBudget(body)`, fixtures; usage plugin `start()` shows a toast through `DcfHarnessNoticesService.onNotice` (`getNgxToast().warn`/`.error`) with `harness.ai.usage.alert.*` texts, stopped with the plugin; `tests/integration/server/budget-watch.test.ts`, notices-stream addition, `plugins/usage/src/ui/plugin.spec.ts`.
- **Upstream:** the behavior follows the slice 3 prompt of spec `usage-budgets`; no code was copied from a third party.

- **Added (agents-talk slice 3):** `AgentPause` (`src/shared/agents/pause.ts`), `AgentProfile.paused` (not content: excluded from fill, `contentOf`, snapshot and versions), `AgentProfileService.pause`/`resume`/`pausedOf`/`onPause` (revision and updatedAt kept; a second pause keeps `since` and takes the reason), `agentPauseAdmission.ts` (`registerAgentPauseAdmission`, `AgentPausedError` `409` on the first provider call of a `goal`, `schedule` or `webhook` turn of a paused agent), `SessionLogService.lastUserMessage`; `WorkflowService.run` refuses a workflow whose agent block names a paused agent (`409`, `assertAgentsNotPaused`); `POST /agents/:id/pause` and `POST /agents/:id/resume`; pause marks in the pane (Pause/Resume menu and reason window), the agents list, the side menu, the agent picker tooltip, the board waiting badge and Approve on a paused reviewer; `TaskWaiting.on` gains `paused`, `TaskFlowService.heldByPause`/`agentResumed` hold every program start and release it once on resume (`kept-` rows).
- **Upstream:** the behavior follows the slice 3 prompt of spec `agents-talk`; no code was copied from a third party.
- **Added (usage-budgets slice 4):** `src/backend/server/services/CostReportService.ts` (`CostReportService.names(from, to)` from `CostService.groups`, project names with `billingCode`, task titles, agent names; missing rows omitted) and `GET /ai/cost/names` (`CostController`, device route `GET /ai/cost/names` in `device-routes.ts`); `HarnessCostClient.names(range)` and `UsageAccountTransport.accounts()` (`GET /usage/accounts`, `USAGE_ACCOUNT_TRANSPORT` root factory; the account component keeps its own inputs); `plugins/usage/src/ui/helpers/address.ts` (`usageAddress`), tabs Overview and Budgets in `DcfHarnessUsageScreensComponent` with address kept only on `/usage` (`routed`), period 7/14/30/92 (92 default, `monthRows` when shorter than days gone), provider filter, alert banner over the tabs, Overview tiles/names/provider balances/budget edit, Budgets tab (scope, limits, provider and agent caps, projects with a limit sorted alert first, changes by page) and the "Change" window (`ngx-decaf-harness-modal`, one `PUT /ai/budget` with changed fields only, `null` for emptied fields, `limit`+`currency` together, caps whole, `notNumber` validation, refusal keeps typed values); `HarnessUiApi.changes("budget", subject, page, 10)`; texts `harness.ai.usage.view.*`, `period.*`, `budget.*` (`budget` moved from text to group, "Budget" now `budget.heading`), `alert.near/full/more/see`; `ChangeRecordView` exported from `harness-core/ui/common`.
- **Upstream:** the behavior follows the slice 4 prompt of spec `usage-budgets`; no code was copied from a third party.

- **Added (projects-page slice 6):** `Project.defaults` (`provider`, `model`, `approvalMode`), `ProjectService.defaultsOf`/`update` (whole object or `null`, `400` on bad pair or mode); the project settings cards and the page `view=settings` (`harness-project-settings`, `/projects/:id?view=settings`); `WorkspaceService.projectDefaults`/`workspaceProject`; new conversations of a project folder start with its model and approval mode; `EffectiveBindingResolver.scopeChain` and `SessionsApiService.runTurn` give the folder's project first key scope.
- **Upstream:** the behavior follows the slice 6 prompt of spec `projects-page`; no code was copied from a third party.
- **Added (usage-budgets slice 5):** `CostRow.attempt` (`@column("attempt")`, absent 1, stored only above 1) filled by `CostService.ingest` from the `assistant/message` payload; `AgenticRunRequest`/`AgenticRunContinueInput`/`RunState`/`AgentTurnOptions` gain `attempt` (positive whole number) and `TaskFlowService` gives `(task.attempts ?? 0) + 1` in every start and continue of a task; `foldGroups` adds `cacheSaved` over a `priceSnapshot` with both `inputPerMillion` and `cacheReadPerMillion`; `CostService.page` takes an optional `sessionId` and `GET /ai/cost/page?sessionId=` forwards it; `CostReportService.sessions({from,to,projectId,page,limit})` and `GET /ai/cost/sessions` (one line per conversation, most expensive first, page cut after the sum, deleted conversations kept with `deleted: true`, title and workspace read only for the page) and `CostReportService.agents({from,to})` and `GET /ai/cost/agents` (finished tasks, cost of each with one currency, distinct task+try pairs above 1 and their spend, one line with no agent); device routes `GET /ai/cost/sessions` and `GET /ai/cost/agents`; `HarnessCostClient.sessions`/`agents` and `page(..., sessionId)`; `DcfHarnessUsageSummaryComponent` gains `kind` (`calls`/`sessions`/`agents`), `lines`, `agentLimits`, `sessionEvent` and the sessions and agents tables (conversation toggle with `ariaExpanded`, deleted badge, open link to `/workspace/<workspaceId>?sessionId=<id>`, agent monthly limit bar); usage screens tabs Overview, Conversations, Agents and Budgets (new tabs read when opened once by key and again with period/project, a conversation opens its calls under the table, cache tile shows money saved and share from the cache); texts `view.sessions/agents`, `sessions.*`, `agents.*`, `cacheHit`; `HarnessCostRow.cacheSaved` and `tokenTotals.cacheSaved`.
- **Upstream:** the behavior follows the slice 5 prompt of spec `usage-budgets`; no code was copied from a third party.

- **Added (agents-talk slice 4):** Task kind "talk" (TaskService.createTalk, TaskFlowService.talk, answerOnly, endedBy, OFF_BOARD_KINDS, orchestrationUsage hides off-board from tasks and finished count while counting its rows); pair conversation (AgenticRunService.continueRun reads input.source.taskId, agentic/run-continue carries taskId, Session.taskId updated, role "answer" read-only); startTalk/talkPrompt; park/quiet/closeTalk/endTalk; conversationClosed (SESSION_CHANGE_CHANNEL removed/deleted, SessionsApiService.cancelTurn); descendants lists TASK_KINDS; moveRequester calls conversationClosed and lists only work/code; wake composed with consultWakeText; archived dependency wired in bootstrap.ts; tests task-talk.test.ts and task-run.test.ts.
- **Upstream:** the behavior follows the slice 4 prompt of spec agents-talk; no code was copied from a third party.

- **Added (agents-talk slice 5):** pure `talkReach(input)` in `src/backend/core/task/talk.ts` (beside `mayTalk`, which reads `any` as `team`); `TaskFlowService.talkReachOf(sessionId, options, ...args)` and `talkWaitingOf` (team of the task or orchestration or every team where the agent has a place, named `@agent:` from `incoming` or the last person message, waiting chain up to 32 steps), refusals in `talk` for self/waiting and outside the reach, `below(sessionId)` for taskless conversations; `TaskTalkTool` (`task_talk`, agent enum per turn, `message` 1 to 20,000, `mode` talk or consult, answer `{ asked, taskId, note }`, refusals `isError` with no row); `teamTurn` cases for main, talk, `answerOnly` talk, lead/task of team (task tools read `TASK_KINDS` and `task_talk` definition includes the reach enum and `Agents you may ask: ...`), `talkText` in `teamText.ts` and the fixed task_talk line; `AgentCallService.invoke` marks `@agent:` with `task_talk` in main and orchestration conversations; `talk` setting gains `any` in `harness-plugin-sdk/src/shared/agents.ts`, `AgentsSettings`, controller contract and i18n; tests `tests/unit/core/task/talk.test.ts`, `tests/integration/core/task/task-talk-tool.test.ts`, `tests/integration/server/cli-team-tools.test.ts` and `agents-plugin.test.ts`.
- **Upstream:** the behavior follows the slice 5 prompt of spec agents-talk; no code was copied from a third party.

- **Added (agents-talk slice 5B):** AgentProfile.askCode; mayAskCode in task/talk.ts; TaskCodeTool (task_code) and teamTurn offer with talkText code line; TaskFlowService.askCode, talkTeamsOf, plan code refusal, reviewed subtask by parentId, belowOf taskless cards, wakeConsult moving/stuck and quiet due, conversationClosed stop quiet, cancelConversation keeping asker cards; TaskService.createCode, Task.quiet; agents pane agents-ask-code switch.
- **Upstream:** the behavior follows the slice 5B prompt of spec `agents-talk`; no code was copied from a third party.

- **Added (usage-budgets slice 6):** `CostReportService.statement(month)` and `GET /ai/cost/statement?month=YYYY-MM` (month checked as `YYYY-MM`, real, not after the present month, else `400`; one line for each project and currency, named with its billing code, the calls of no project last, `callsWithoutPrice` per line and total, the totals by currency being the sum of the stored calls) and the device route `GET /ai/cost/statement`; `HarnessCostRow.attempt` and `normalizeCostRow` keep the try; `HarnessCostClient.statement(month)`; `usageCsv`/`usageJson`/`downloadUsage` gain `projectName`, `billingCode` and `attempt` at the end (`attempt` 1 when absent), and `statementCsv`/`statementJson`/`downloadStatement` write `harness-statement-<YYYY-MM>.csv`/`.json` (one line for each statement line, no totals, every cell neutralized); `DcfHarnessUsageSummaryComponent` gains `kind="statement"` and the `statement` input (project, billing code, calls, tokens, cost, a `tfoot` total for each currency, the no-price note in theme slot `note`, the title naming the month and "until today" for the present month, empty text `statement.none`); usage screens gain the Statement tab (present month and the eleven before in `ngx-decaf-select`, read when opened and on month change with Retry) and the export buttons give the statement while it is open; texts `view.statement` and `statement.*` in en and pt; `workdocs/ai/skills/harness-ui/api.json` gains the `statement` input of the summary.
- **Upstream:** the behavior follows the slice 6 prompt of spec `usage-budgets`; no code was copied from a third party.
- **Added (board-columns slice 1):** Board columns: `BoardColumnService` and `placeOf` (`src/backend/core/board/`) own the board columns and the place of a card; `BOARD_COLUMNS` became `BASE_COLUMNS`; plugins announce columns with the `boardColumn` contribution kind; `POST /tasks/:id/column` moves a card to a column. `Task.columnId`, `TaskService.place` and `keptColumn` store and forget the chosen column; `Board` update item told by `BoardSource` when columns change; `boardColumn` contribution kind (`BoardColumnService`); device route `POST /tasks/:id/column`.

- **Added (board-columns slice 6):** Board source settings and reading: `BoardSourceConfig`/`readSourceConfig` (`src/backend/core/board/sources.ts`); `BoardSyncService` (`harness-board-sync`) `settings`/`save`/`forget`/`test` with config in `IntegrationBinding.config`, key in the secret vault as `<SOURCE>_BOARD_<8>` and a `secretRef:<name>` credential binding; routes `GET /board/sources/settings`, `PUT`/`DELETE /board/sources/:sourceId/settings`, `POST /board/sources/:sourceId/test` (writes and test computer-only, GET device route); `ExternalTaskInput.externalStatus`/`labels`/`updatedAt`, `BoardSourceProvider.check`/`pick`/`knows` and `intake(scope, { since })`, `BoardIntakeScope.config`; Jira paging by `nextPageToken`, `fieldMap`, `externalStatus`/`labels`/`sprint`/`externalUrl`, `knows`/`pick`, vault-first secret; GitHub `BoardGithubService.issuesPage` (10 pages, `since` ISO), full `externalId`, `externalStatus`/`labels`/`updatedAt`, `check`/`knows`/`pick`, vault-first secret; `BoardService.intake` reconciles an old GitHub card by number and same `externalUrl`.
- **Upstream:** the behavior follows the slice 1 prompt of spec `board-columns`; no code was copied from a third party.
- **Added (board-columns slice 2):** the board page draws the answered columns (`status`, `origin`, `total`) and places each card in its server column (`columnOfTask`); core titles by `harness.board.column.<id>`, plugin titles by `translate.instant`; a drop or keyboard move sends `POST /tasks/:id/column` via `moveTaskToColumn`, asking first for a `cancelled` column.
- **Upstream:** the behavior follows the slice 2 prompt of spec `board-columns`; no code was copied from a third party.

- **Added (board-columns slice 3):** `BoardColumnRow` and table `harness_board_columns` (one row for each column and scope, id `<projectId or "all">:<columnId>`, rows of `all` then of the project with a field present winning, revision per scope); `BoardColumnService` gains `all`, `create`, `change`, `order` and `remove` (`own:<uuid>` columns with one status, order at the highest of the scope plus 10, at most 24 columns `409`, `expectedRevision` conflict `409`, `source` one of `local` or a registered source id with `null`/`""` clearing it, a status other than `cancelled` always keeping a visible column — `409` on a change or removal that would leave it empty, and the base column answered visible with `forced: true` when a plugin is off; one queue and the fs table re-read before each change); routes `GET`/`POST /board/columns`, `PUT /board/columns/order`, `PATCH`/`DELETE /board/columns/:columnId` (writes refuse a limited device with `403`), device route `GET /board/columns`; `BoardColumnRow` has no generated CRUD route (`expose("never")`, `HARNESS_SERVER_MODELS`, `resolveHarnessControllerExposure`); `BoardColumnDefinition` gains `revision` and `forced`.
- **Upstream:** the behavior follows the slice 3 prompt of spec `board-columns`; no code was copied from a third party.
- **Added (board-columns slice 4):** settings section `/settings/board` (`BoardPlugin` `@panel` `board.settings` in slot `sidebar.settings`, `settingsGroup = "agents"`, order 30, layout `BoardLayoutModel` with `ownCard` and `BoardColumnsHandler`), rows `DcfHarnessBoardColumnsComponent` (`ngx-decaf-harness-board-columns`, `theme.ts`, README) over root `DcfHarnessBoardColumnsService`; shared form model `BoardColumnForm` and option setters in new entry `@decaf-ts/harness-board/shared` (`plugins/board/package.json` `./shared`, three frontend tsconfig paths); `HarnessUiApi` `boardColumns`/`createBoardColumn`/`changeBoardColumn`/`orderBoardColumns`/`removeBoardColumn` and `BoardColumn`/`BoardColumnList`/`CreateBoardColumnRequest`/`ChangeBoardColumnRequest`/`OrderBoardColumnsRequest`/`BoardColumnRemoval`; `BoardColumnView.revision` filled by `BoardService.view` (backend type declares it); board page column head (`ngx-decaf-kanban-column-header`, theme `columnHead`/`columnName`) with the `...` menu (rename/left/right/hide/all) and Hide sending `expectedRevision`; texts `harness.board.settings.*`, `harness.board.columnMenu.*`, `settings.off.about.board`; `own-texts.test.ts` `GROUPS` gains `harness.board.settings`; skill `harness-settings` group line adds `board`; `confirmBoardColumnDelete`/`HARNESS_BOARD_COLUMN_CONFIRM`.
- **Upstream:** the behavior follows the slice 4 prompt of spec `board-columns`; no code was copied from a third party.
- **Added (usage-budgets slice 7):** `CostReportService.nextCall` and `CostReportService.leftOf` with `GET /ai/cost/estimate` (sessionId+provider+model or taskId, both or neither `400`, unknown task `404`; device route `GET /ai/cost/estimate`); `BudgetService.askAbove` (effective layer) and `BudgetGate` asking `budget_continue` above an estimate with reason "This request may cost about <amount>." (allowed until turn end, denied stopped with that text, aborted makes no call); the board graph `projectCost` reads `tasks.list({})` as `leftOf`; footer estimate (`HARNESS_WORKSPACE_API.nextCallCost`, `footer.estimate`), task drawer "left to spend" line (`HarnessUiApi.taskCostLeft`).
- **Upstream:** the behavior follows the slice 7 prompt of spec `usage-budgets`; no code was copied from a third party.

- **Added (projects-page slice 7):** the Projects page title line gains Select/Done (`ariaPressed`) and Export (disabled with no project line); while selecting, each card shows an `ngx-decaf-checkbox` labelled `harness.projects.bulk.one` in place of its state badge, a bulk bar over the cards shows `harness.projects.bulk.count` and an `ngx-decaf-harness-menu` (Pause, Resume, Archive); the chosen ones are `cardProjects()` of the search (`chosenProjects`), so a search hides what it filters out; Pause reuses `#pauseDialog` with `bulk.pauseTitle` and the sum of running tasks, Archive opens a small window with `bulk.archiveTitle` and the running/blocked count; each action repeats the single-project route (`pauseProject`, `resumeProject`, `archiveProject`) one after the other, collects failures as `<name> (<reason>)` into one `ngx-decaf-alert` (`bulk.failed`) and leaves the others done; a `401` of a bulk resume asks the PIN/credential once and carries the same headers for the rest; Escape (with no window open) or Done leaves the selection; `plugins/projects/src/ui/helpers/export.ts` gains `projectsCsv` (columns `name`, `key`, `billingCode`, `state`, `folders`, `openTasks`, `running`, `blocked`, `spend`, `currency`, `priceUnknown`, `budget`; one line per currency, `0` and no currency when there is no spend; formula protection and RFC 4180 quoting written there, no import from the usage plugin) and `downloadProjectsCsv` (`harness-projects-<YYYY-MM>.csv`); texts `harness.projects.export` and `harness.projects.bulk.*` in `en` and `pt`; specs `harness-projects-page.component.spec.ts` and `helpers/export.spec.ts`. Not there: people as members with roles, deleting a project for good, and a theme for each project.
- **Upstream:** the behavior follows the slice 7 prompt of spec `projects-page`; no code was copied from a third party.

- **Added (usage-budgets slice 8):** documentation of what the earlier slices built (root `AGENTS.md`, `plugins/usage/README.md` and `AGENTS.md`, `src/backend/core/AGENTS.md`, `workdocs/5-HowToUse.md` section "Usage and budgets", `workdocs/ai/project/instructions.md`, `PARITY.md`); the usage UI `api.json` was checked against the components and needed no change (the `ui-skill` generator is not available in this environment); the unused usage texts `cacheTokens` and `todayHint` leave both catalogues and the unused theme slot `actions` leaves the usage screens theme; `SchedulerLease.acquire` retries a concurrent link race so two callers of one lease both report ownership; stale tests and project settings select names align with the earlier slices.
- **Upstream:** the behavior follows the slice 8 prompt of spec `usage-budgets`; no code was copied from a third party.
- **Added (agents-talk slice 6):** `src/backend/core/task/chain.ts` (`ChainLimits`, `ChainCount`, `countChain`, `chainStop`) counts from stored rows the requests of a chain and refuses the next `talk`, `askCode` or `plan` with the literal text; `Task`/`TaskView` carry `chain`, `chainDepth` and `doneAt`; `TaskService.list({ chain })` and `reportsOf(ids)` feed the count; `TaskFlowService.chainOf` reads the chain from `Session.taskId` or the last person message, one queue per chain serializes count and store, and `waitsForAgents` holds a goal round while some talk, work or code card can still move by itself (`GoalRoundDriverService`, wired in `base.bundle.ts`); five `AgentsSettings` chain limits (`chainDepth`, `chainRequests`, `chainTurns`, `chainTotal`, `chainFailures`), bounded and pushed to the flow; the Settings > Agents > Limits last card draws them; no upstream parallel.
- **Upstream:** the behavior follows the slice 6 prompt of spec `agents-talk`; no code was copied from a third party.

- **Added (pull-request-follow slice 4):** task pull-request routes `GET /tasks/:id/pull-request`, `POST /tasks/:id/pull-request/check`, `/send` and `/finish` in `tasks.controller.ts`; `TaskFlowService.pullRequestNowOf`/`pullRequestView`/`checkPullRequest`, `pullRequestBriefOf`/`pullRequestFailedOf` in `src/backend/core/task/pull-request/brief.ts`; `TaskView.pullRequestNow` stamped in `withApprovalWaiting`; `GET` device route; `Board` source; board card pill `board-card-pull-request` and drawer section `board-drawer-pull-request` in `plugins/board/src/ui`; upstream has none (surface from `workdocs/ai/specs/features/pull-request-follow/plan.md`).
- **Upstream:** the behavior follows the slice 4 prompt of spec `pull-request-follow`; no code was copied from a third party.
