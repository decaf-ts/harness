# Architecture

> Generated snapshot (2026-12-18), pinned at repository revision 4783081a8daf3863bddad0143b456fc7c0ed0e93.
> Derived entirely from [system-map/candidate.json](./system-map/candidate.json) — same nodes and links, nothing added from other sources; what the JSON does not carry stays `[TODO]`.
> Rendered diagram: [system-map/system-map.html](./system-map/system-map.html) (finalize gates pass; 34 repository references verified at the pin; the receipt flags 3 route crossings + 1 detour; perceptual review was not performed).

### 1. Architectural Style

- Primary style: layered client-server architecture with an in-process event bus, plugin extension, and a stdio JSON-RPC side surface (map boundaries + connections).
- Why: one server-region boundary wraps ten backend components; one browser region wraps the ui; the store and the LLM APIs sit outside the server region; all cross-component relations are typed directed edges (candidate.json `boundaries`, `connections`).
- Primary constraints (map cards): append-only session log (never updates/deletes rows); persistence adapter fixed at boot (RAM or HarnessFilesystemAdapter); bearer-token + host fence + CORS gate every HTTP/SSE route; plugin activation allowlist-gated; SDK/ACP reuses the same boot core.

### 2. System Flow

```text
users -> ui -> controllers -> sessions-api -> agent-loop -> llm -> llm-api
                                     |                |-> tools -> session-log -> store
                                     |-> sse <- session-log (bus: SESSION_EVENT_CHANNEL)
                                     sdk -> agent-loop / session-log
```

Per the map connections: the browser client issues REST (bearer token) and opens GET /events/stream;
controllers delegate session routes to the Sessions API service, which runs turns (sendMessage -> runTurn);
the agent loop resolves the LLM, streams in steps, executes tool batches (results appended to the log);
every turn/step/tool event is appended to the session log and persisted as SessionEvent rows;
append drives folds then dispatches SESSION_EVENT_CHANNEL, which the SSE bridge republishes as
session/job frames back to the browser; SDK clients spawn the JSON-RPC stdio server and run the same loop.

### 3. Layer/Module Responsibilities

| Layer or module | Owns | Must not own | Evidence (map sources) |
|-----------------|------|--------------|------------------------|
| users (external actor) | initiates browser and stdio journeys | — | — |
| ui (frontend) | chat, workspaces, settings; send: SSE + sendMessage | business logic | harness-agent-chat.transport.ts:39-76; harness-api.client.ts:795; sse-stream.ts:30 |
| guards (security) | host fence + CORS + bearer token | business logic | bootstrap.ts:1783-1801, 899-981; events.controller.ts:83-86 |
| controllers | sessions REST + SSE endpoints | persistence writes | events.controller.ts:39-121, 123-158 |
| sessions-api | REST use-cases; sendMessage -> runTurn | storage layout | SessionsApiService.ts:109, 522, 623 |
| sse (messagebus) | session + job frames | durability | src/backend/server/events/sse.ts:56-159 |
| agent-loop | per step: assemble -> stream -> tools; append turn/step events | provider HTTP | AgentLoopService.ts:491-599, 610-678, 698-819 |
| tools | guard ask/auto/never + sandboxed built-ins; append tool results | provider HTTP | ToolRegistry.ts:392-443, 76-128, 607 |
| llm | provider selection + provider adapters (`BaseLlmService` seam) | session durability | `src/backend/core/llm/LlmSelector.ts`; `src/backend/core/llm/LlmService.ts`; `src/backend/core/llm/messages.ts`; `src/backend/core/llm/stream.ts` |
| session-log | append-only log + folds + projections | provider HTTP | SessionLogService.ts:420-484, 563-580 |
| plugins | npm roots + plugins/* dirs, allowlist-gated activation; mounts runtime routes | core ownership | PluginLoaderService.ts:397-423, 522-587; bootstrap.ts:1674-1727 |
| sdk | JSON-RPC over stdio (initialize/ping/session/prompt/shutdown) | HTTP ownership | sdk/server.ts:721-778, 424-438, 228-240 |
| store (database) | SessionEvent rows; fs files or RAM via decaf adapter | business logic | models.ts:200-248; bootstrap.ts:1467-1504; SessionLogService.ts:1148-1189 |
| llm-api (external) | registered providers (`openai-completions`, `openai-responses`, `anthropic-messages`, `google-generative-ai`) and the offline `mock` provider | — | `plugins/providers/src/backend/adapters.ts`; `plugins/providers/src/backend/llm/sdk-client.ts`; `src/backend/core/llm/MockLlmService.ts` |

### 4. Reused Patterns (map cards)

| Pattern | Where found | Why it exists |
|---------|-------------|---------------|
| Append-only event log + folds | map card "Live event path" (AgentLoopService append/emit; SessionLogService.ts:471-482; events.controller.ts:39-158) | durable conversations + live frames from one source |
| Adapter-at-boot persistence | map card "Persistence" (bootstrap.ts:1487-1504; models.ts:200; ScheduleService.ts:930-996) | restart-safe fs default, deterministic RAM tests |
| Auth gate chain | map card "Auth & trust" (bootstrap.ts:1783-1801, 1792-1799, 1802-1809) | loopback-first tool with a hard fence when exposed |
| Credential reference seam | map card "LLM providers & credentials" (`src/backend/core/llm/LlmSelector.ts`; `src/backend/core/llm/LlmService.ts`; `src/backend/core/llm/config.ts`; `src/backend/server/bootstrap.ts`) | keys never in config/logs; per-request scope; fail closed |
| Allowlisted plugin activation | map card "Plugins & SDK" (PluginLoaderService.ts:5-563; bootstrap.ts:1674-1694) | boot never fails on untrusted plugins |
| Same-core side carriers | map card "Plugins & SDK" (sdk/server.ts:228-240, 424-438, 496-517) | one runtime, multiple entry surfaces |

### 5. Known Architectural Risks

- The finalize receipt flags 3 route crossings + 1 detour in the rendered diagram (system-map.html; review-3 receipt) — perceptual review not performed.
- [TODO] deeper failure-mode analysis (not carried by the map JSON).

### 6. Evidence

- workdocs/ai/project/system-map/candidate.json (single source of this doc)
- workdocs/ai/project/system-map/system-map.html (+ review-3 receipts)
- Source paths cited by the map JSON (see §3 table)
