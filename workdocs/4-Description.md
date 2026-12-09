# AI Harness Package — Detailed Description

`@decaf-ts/harness` packages a complete agent-chat product on top of the decaf-ts building blocks. It is organized in three layers, plus a plugin system that extends all of them:

| Layer | Location | Responsibility |
|:--|:--|:--|
| Core runtime | `src/core` | Framework-free runtime shared by server and client: event bus, harness registry, session models and append-only log, LLM seam, tool contract/registry/guarded pipeline, system-prompt assembly, agent turn/step loop, and the skill registry; the harness-owned AI plane (provider descriptors, pricing, global→agent→block routing/fallback, and the cost ledger) lives in `src/core/ai` and `src/core/cost`; the Studio agent-profile plane and the native typed-block workflow engine live in `src/core/studio` and `src/core/workflow` |
| Server | `src/server` | `for-nest` application layer: HTTP routing, request-scoped decaf contexts, persistence boot order, SSE bridge, settings, and plugin/profile/patch composition |
| Client | `src/client` | `for-angular` standalone application: app shell, chat/settings/plugins pages, `AgentChatTransport` implementation, and theme tokens |
| Plugins | `src/plugins`, `plugins/*`, `harness-plugin-sdk` | Plugin manifest types, bundle loader, and the built-in bundles/profiles; the six parity capability plugins (`terminal`, `workflow`, `files`, `gen-ui`, `memory`, `modlens`), the standalone backend-only `office` plugin, the two Studio surface plugins (`studio.agents`, `studio.workflows`), and the single merged `creator` skill plugin are npm-workspace packages under `plugins/*`. The generic authoring SDK is `@decaf-ts/integrations/plugins/sdk` with the `create-decaf-plugin` scaffolder at `@decaf-ts/integrations/plugins/cli`; `harness-plugin-sdk` is a thin harness adapter that also owns the canonical `./skills` `BundledSkillProvider` |

## Design principles

- **Client-server first.** The backend is a `for-nest` module and the frontend is a `for-angular` application; Electron is a later carrier and nothing in the architecture blocks it.
- **The LLM is a service seam, not an adapter.** LLM access is a decaf `ClientBasedService` (`BaseLlmService`) with product providers — `DeepSeekLlmService`, `OpenAiLlmService`, and `MockLlmService` — selected by configuration (`harness.llm.provider`). The client transport keeps the AI-SDK-compatible message/stream vocabulary while SSE frames stay internal.
- **The AI plane is harness-owned and composable.** Provider descriptors, pricing, the `primary`/`cheap`/`fallback` routing resolver with recorded fallback triggers, and the per-call cost ledger live in `src/core/ai` and `src/core/cost` — never in `integrations`. The Providers, Runners, and Usage screens are contributed by the composable `providers`, `runners`, and `cost` plugins. Disabling `cost` (plugin or `HARNESS__AI__COST=false`) removes cost collection while model runs keep working. `@ai-sdk` packages, when used, are optional peers of `harness` wrapped behind the existing seam; no `integrations` AI surface, no `as-graph` dependency, no mastra/dagster.
- **Studio and workflows are harness-native and versioned.** A workflow is a typed block graph of nine kinds executed deterministically, with immutable hash-addressed publishes, durable human gates, and per-block cost; Studio agent profiles are publishable, versioned content (`agent` blocks resolve them by id) with a one-shot test bench. Both live in `src/core/{workflow,studio}` and are surfaced through `/agents`, `/workflows`, and the `studio.agents`/`studio.workflows` plugins — never through `as-graph`.
- **Durable, append-only sessions.** Conversations are a `SessionEvent` log written through the decaf `ModelService` stack. The log never updates or deletes an event row; live notifications ride the `EventBus` and the server republishes `session/*` and `agent/*` channels over SSE.
- **Everything is extendable through bundles.** Tools, prompt sections, event listeners, persisted models, skills providers, and server surfaces are registered as reversible effects. Built-in bundles compose into profiles (`base`, `web`), and npm packages with a `decaf.plugin` manifest are loaded at boot by the plugin loader.
- **Configuration is immutable at runtime.** The server environment is defined once via `Environment.accumulate` with grouped `GROUP__KEY` overrides (`HARNESS__PORT`, `PERSISTENCE__ADAPTER`, ...) and only read afterwards.
- **Real persistence, real HTTP.** The filesystem adapter is the restart-safe default and RAM is the deterministic test adapter; integration tests drive real adapters over real HTTP loopback, and all failures are decaf `BaseError` subclasses from the harness error hierarchy.

The vendored `upstream/deepseek` tree is a reference-only copy of the original project used for visual comparison (`workdocs/comparison/`); no runtime, build, or source dependency points at it.

## Architecture and plugin development

- [`workdocs/architecture.md`](./workdocs/architecture.md) — the three layers, boot order, persistence/SSE topology, and the plugin engine (manifest v2, loader, contribution catalog, slots, cross-plugin composition, trust model).
- [`workdocs/plugin-development.md`](./workdocs/plugin-development.md) — the developer plugin API: package manifest, the generic `@decaf-ts/integrations/plugins/sdk` and its `@decaf-ts/harness-plugin-sdk` adapter, the `@decaf-ts/integrations/plugins/cli` scaffolder, `BundleContext`, extension points, CSS-only theming, lifecycle, testing, and the panel/slot model.

Code-adjacent references: `PARITY.md` §4.3 (validated extension surfaces and precedence) and `src/{core,server,client,plugins}/AGENTS.md`.
