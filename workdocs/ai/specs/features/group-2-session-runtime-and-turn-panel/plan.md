# Group 2 - Session turn cancel, request header log and turn panel completion

**Approved**: 2026-12-21 - user: "usa spec lean" and "to indo dormir, segue sozinho até finalizar a fila inteira que combinamos" (team mode: plan review waived; verification is the team reviewer's)

## Problem

Three gaps remain in the session runtime and the workspace chat turn panel:

- The chat Stop is client-only: `HarnessAgentChatTransport.cancel` (`src/frontend/src/app/transport/harness-agent-chat.transport.ts:118-126`) aborts the SSE controller and settles the run locally; `SessionsController` has no cancel/stop/interrupt route, so the model and tool calls keep running on the server, tokens and tool side effects continue, and the next message waits for the serialized turn. Tool execution never receives the turn signal (`AgentLoopService.ts:798-805`, `ToolRegistry.ts:392-431`, `:510-544`), so in-flight tools keep running and later batch calls still start (`TICKET-21-12-2026-03`).
- `request/header` is registered (`src/shared/session/models.ts:328-330`) and folded by `SessionProjectionFold` (`src/shared/session/projections.ts:395-407`), but no producer appends it and the tool schemas and final assembled request sent to the provider are not recorded in the session log; token accounting has no request header to price (`TICKET-21-12-2026-04`).
- `chat-screen-adjustments` already delivered the turn timer, injected-context panel, `projectSessionTurns`, durable failed `turn/end` and frame `ts`. What remains of `TICKET-21-12-2026-05` against the archived S3 checks is the panel content and the entry-less timer: `DcfChatTelemetryComponent` filters entries to `context|skills|system` (`chat-telemetry.component.ts:128-134`), so the projected `Input`, `Thinking` (reasoning) and `Usage` rows never render, and `request/header` has no consumer; the turn header always renders the chevron and `aria-expanded` even when the turn has no entries (archived C31).

Who pays: a user who presses Stop still pays for the model and tool side effects; a turn with reasoning or token usage hides them from the panel; debugging a bad turn means re-deriving the prompt because the final request and tool schemas are not in the durable log.

When this ships, Stop aborts the running turn and its tools on the server with a cancelled durable `turn/end`; every provider call is preceded by one `request/header` event holding the tool schemas and a redacted, bounded final request; and the turn panel lists Input, injected context, Thinking, Usage and the recorded Request, with no expandable chevron on a turn that has no entries.

## Shape

This reuses the existing per-session `AbortController` registry (`SessionLogService.beginTurn`/`cancelRunningTurns`), the existing `AgentLoopService` abort path, the existing `ToolRegistry` timeout/deadline signal combination, the existing `redaction.ts` pattern vocabulary, the existing `SessionProjectionFold`/`projectSessionTurns` projection and the existing `DcfChatTelemetryComponent` `turn` variant; it adds one pure `requestSnapshot.ts` builder and one additive `request` entry kind in the turn projection.

1. frontend Stop -> `HarnessAgentChatTransport` (exists) - stores `sessionId` on the active run and calls `HarnessApiClient.cancelTurn` (exists client) before aborting the SSE controller; `HarnessApiClient` (exists) - posts `POST /sessions/:id/turns/current/cancel`; `SessionsController` (exists) - new route; `SessionsApiService` (exists) - validates the session, normalizes the reason and calls `SessionLogService.cancelRunningTurns` (exists), returning `{ sessionId, cancelled }`; the agent loop observes the abort, appends `step/end` cancelled and `turn/end` `status: "cancelled"`, `finishReason: "aborted"` (no duplicate turn/end from the service)
2. tool batch -> `AgentLoopService` (exists) - passes `options.signal` into the tool limits; `ToolRegistry` (exists) - reads `ConcurrencyLimits.signal` (door 3), combines it with timeout/deadline signals with `AbortSignal.any` for `ToolExecutionContext.signal`, and returns a failed `HarnessError("Tool call cancelled", "ToolCancelledError", 499)` for a call not started after abort while still appending `tool/result`
3. final provider request -> `requestSnapshot.ts` (new) - pure `buildRequestHeaderPayload` scrubs secrets, bounds the snapshot and returns `{ header, request }`; `AgentLoopService` (exists) - calls it immediately before every actual `llm.stream` call (no-routing, single-chain and each routing fallback `selection`) and appends and emits `request/header` (door 2); no header on the pre-step abort path
4. durable log -> `projectSessionTurns` (exists) - folds `request/header` into a `request` entry and keeps the existing entries; `DcfChatTelemetryComponent` (exists) - renders all non-tool entries in log order (Input, injected context, Thinking, Usage, Request) and hides the chevron/`aria-expanded` when the turn has no entries
5. out: `POST /sessions/:id/turns/current/cancel` returns `{ sessionId, cancelled }`; the durable log holds cancelled `turn/end` and one `request/header` per provider call; the browser turn panel shows the rows live and after reload

```mermaid
sequenceDiagram
    participant T as HarnessAgentChatTransport
    participant C as HarnessApiClient
    participant Ctrl as SessionsController
    participant Api as SessionsApiService
    participant Log as SessionLogService
    participant Loop as AgentLoopService
    participant Tools as ToolRegistry
    participant Snap as requestSnapshot
    participant Proj as projectSessionTurns
    participant Tel as DcfChatTelemetryComponent
    T->>C: 1. cancel(runId) -> cancelTurn(sessionId)
    C->>Ctrl: 1. POST /sessions/:id/turns/current/cancel
    Ctrl->>Api: 1. cancelTurn(id, reason)
    Api->>Log: 1. cancelRunningTurns(sessionId, reason)
    Log-->>Loop: 1. abort turn signal
    Loop->>Tools: 2. execute batch with ConcurrencyLimits.signal
    Tools-->>Loop: 2. ToolCancelledError 499 or aborted context.signal
    Loop->>Snap: 3. buildRequestHeaderPayload(final request)
    Snap-->>Loop: 3. request/header payload
    Loop->>Log: 3. append and emit request/header
    Log->>Proj: 4. session events
    Proj->>Tel: 4. turn entries
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | tools gain a turn/batch cancel signal: `ConcurrencyLimits.signal?: AbortSignal`; an already-aborted call returns `ToolCancelledError` 499 without invoking the tool; tools observing `context.signal` abort cooperatively |
| domain | `request/header` gains its first producer; `header` satisfies `TokenMeterRequestHeader` and prices `header.tools` in the token projection; `TurnPanelEntry.kind` gains `request` |
| stored data | additive events only (`request/header` appended before each provider call); no backfill; older sessions without `request/header` fold exactly as today |
| readers | `TokenMeterService`/`SessionProjectionFold` read `request/header`; `projectSessionTurns` emits the `request` entry; `DcfChatTelemetryComponent` renders Input/Thinking/Usage/Request rows; the transport calls the cancel endpoint |

```mermaid
erDiagram
    Session ||--o{ SessionEvent : "logs"
    SessionEvent ||--o| RequestHeader : "request/header carries"
    SessionEvent ||--o{ TurnPanelEntry : "projectSessionTurns folds"
```

New: the `request/header` payload shape (door 2) and the projected `request` entry (not persisted). One-way constraints: cancel route contract (door 1), `ConcurrencyLimits.signal` (door 3).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /sessions/:id/turns/current/cancel` | `{ reason?: string }` | `{ sessionId: string, cancelled: boolean }` | `201`, `404` unknown session, `403` host guard when configured | anyone (existing session routes; host/auth guard applies when configured) |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. cancel endpoint | `POST /sessions/:id/turns/current/cancel`, optional body `{ reason?: string }`, response `201 { sessionId: string, cancelled: boolean }` (`false` on idle, `404` unknown); `SessionsApiService.cancelTurn` only calls `cancelRunningTurns` and never appends `turn/end` | a generic `/sessions/:id/stop` that also clears queued turns and awaits settlement - changes the serialized queue semantics and duplicates the agent loop's durable `turn/end` |
| 2. `request/header` payload | `{ turnId, step, stepId, agentId, sessionId, header: { provider, model, system?, tools?, prefix?: true }, request: { model, system?, messages, toolNames, ...call options, truncated?: true, omittedMessages?: number } }`; `header` is `TokenMeterRequestHeader`, strings scrubbed and capped at 4096 chars, serialized `request` capped at 32768 bytes; `signal`/`sessionId`/`credentialScope` never copied | appending the raw `LlmRequest` - unbounded append-only log growth and unredacted secrets; recording the full request in `header.tools` twice - duplicates the schema array |
| 3. tool batch cancel signal | `ConcurrencyLimits.signal?: AbortSignal` in `src/core/tools/Tool.ts`, combined with the timeout/deadline signals into `ToolExecutionContext.signal`; aborted pending calls normalize to `HarnessError("Tool call cancelled", "ToolCancelledError", 499)` and still append `tool/result` | a new `AgentLoopService`-only abort wrapper around each tool - misses direct `ToolRegistry.execute` callers and duplicates batch semantics; changing the `execute` signature - breaks every existing caller |

- Nothing else in this change is hard to reverse

## Criteria

### S1: Cancel a running session turn and its tools (P1)

Stop aborts the server turn and its tools, records a cancelled turn once, and is idempotent.

**Acceptance Criteria**

1. WHEN a client posts `POST /sessions/:id/turns/current/cancel` for a session with a running turn THEN the system SHALL abort the turn controller and return `201` `{ sessionId, cancelled: true }`.
2. IF the session id is unknown THEN the endpoint SHALL return `404` and persist nothing.
3. WHEN the endpoint is called on an idle session THEN the system SHALL return `201` `{ sessionId, cancelled: false }` without appending a second `turn/end`.
4. WHEN a running turn is cancelled through the endpoint THEN the durable log SHALL end with `step/end` `cancelled: true`, `turn/end` `status: "cancelled"`, `finishReason: "aborted"`, and no `assistant/message` after the cancel.
5. IF the turn signal is already aborted before a tool call starts THEN `ToolRegistry.execute` SHALL return an `isError` result carrying `HarnessError("Tool call cancelled", "ToolCancelledError", 499)` without invoking the tool body and SHALL still append the `tool/result`.
6. WHILE a tool runs and the turn signal aborts THEN `ToolExecutionContext.signal` SHALL abort (combined with the timeout and deadline signals) and no later tool call in the batch SHALL start.
7. WHEN the frontend Stop cancels an active run THEN `HarnessAgentChatTransport.cancel` SHALL POST `/sessions/:id/turns/current/cancel` before aborting the SSE controller; IF that POST fails THEN it SHALL log a warning and still settle the local `workflow.cancelled` terminal.
8. WHEN a real-model turn is cancelled through the endpoint THEN the live SSE stream and `GET /sessions/:id/events` SHALL both end the turn with `step/end` cancelled and `turn/end` `status: "cancelled"`, `finishReason: "aborted"`.

### S2: Record tool schemas and the final request before each provider call (P1)

Every actual provider call gets one redacted, bounded `request/header` event; the existing projection folds and prices it.

**Acceptance Criteria**

9. WHEN `AgentLoopService` is about to call `llm.stream` (no routing, a single routing chain, or each routing fallback selection) THEN it SHALL append and emit one `request/header` event immediately before the call; a turn aborted before the provider call SHALL record no header.
10. The `header` field SHALL carry `provider`, `model`, the final `system` text when non-empty, the final `tools` array when non-empty, and `prefix: true` only when the final request sets `prefix: true`; it SHALL satisfy `TokenMeterRequestHeader`.
11. The `request` snapshot SHALL carry `model`, optional `system`, `messages`, `toolNames`, and only the defined optional call options (`toolChoice`, `temperature`, `topP`, `maxTokens`, `stop`, `reasoning`, `prefix`, `logprobs`, `topLogprobs`, `includeReasoningContent`, `fim`, `extra`); it SHALL NOT carry `signal`, `sessionId` or `credentialScope`.
12. Secret patterns (`Bearer`, `sk-...`, `api_key=...`, URL userinfo/query) SHALL be scrubbed from every string and object fields whose key matches `api[-_]?key|authorization|cookie|set-cookie|token|secret|password|passwd|credential` SHALL become `"[redacted]"`, while `maxTokens` is preserved.
13. A string longer than 4096 characters in the `request` snapshot SHALL become first 4096 chars plus `…[truncated <n> chars; sha256 <hex>]` of the full original; when the JSON snapshot exceeds 32768 UTF-8 bytes, the oldest message `content` SHALL become `[omitted: <n> chars; sha256 <hex>]` until it fits, oldest messages SHALL be dropped with `omittedMessages` if still over, and `truncated: true` SHALL appear whenever any bound applied; the input request SHALL not be mutated.
14. WHEN `SessionProjectionFold` applies a `request/header` event THEN the fold SHALL store the header, set the model and route key, and `measure()` SHALL price `header.tools`.
15. WHEN a booted server completes one mock-provider turn THEN `GET /sessions/:id/events` SHALL contain one `request/header` per provider call with `header` and `request` snapshot.

### S3: Turn panel completion (P1)

The turn panel shows the injected context plus Input, Thinking, Usage and the recorded Request; an entry-less turn has no expandable chevron.

**Acceptance Criteria**

16. WHEN the user activates the turn header THEN the panel SHALL show, in log order, the injected-context group rows (context/skills/system as today), the Input user message row, a Thinking row for each reasoning entry, the Usage row and a Request row for the recorded `request/header`, each row expanding to a monospace scrollable body.
17. The Request row body SHALL show the provider/model, the tool schema names and the bounded request snapshot text recorded on the `request/header` event; tool rows stay inline in the assistant message and are not duplicated in the panel.
18. WHEN a turn projects a `request/header` event THEN `projectSessionTurns` SHALL emit one `request` entry (`kind: "request"`, title `Request`, text/data carrying the header and snapshot) in log order; a turn with no `request/header` SHALL project no Request row.
19. WHEN a turn has no panel entries THEN `DcfChatTelemetryComponent` turn variant SHALL render the timer label with no chevron and no `aria-expanded`/`aria-controls` panel trigger.
20. WHEN a session with a reasoning/usage/request-header turn is reopened THEN the panel SHALL show the same Input, Thinking, Usage, Request and injected-context rows live and after reload.

## Out of scope

| Excluded | Why |
| --- | --- |
| clearing queued turns on cancel or awaiting turn settlement in the endpoint | endpoint is `turns/current/cancel`; queued work stays the client's responsibility (flagged decision) |
| `request/context` event emission | the projection already resolves the model context window; the loop has no provider-reported window to override it |
| duplicating tool rows inside the turn panel | `chat-screen-adjustments` keeps tool rows inline in the assistant message; the panel carries the non-tool rows |
| exposing `think`/reasoning inline in the workspace transcript | the workspace hides inline reasoning and shows Thinking in the panel |
| new tools, providers or storage adapters | reuse the existing core registry, session log and projection |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Cancel scope | abort only the currently running turn; already-queued turns stay queued and the endpoint returns immediately | matches the route name `turns/current/cancel` and the existing serialized queue + agentic-cancel pattern | n |
| Transport cancel failure | best effort: log a warning, abort the SSE controller and settle the local `workflow.cancelled` terminal | Stop must stop the visible run even when the server is unreachable | n |
| Request snapshot bounds | 4096-char string cap with sha256 marker; 32768-byte snapshot cap hashing/dropping oldest messages; `header.tools` stays complete and `request.toolNames` names the tools | keeps the append-only log bounded without duplicating the tool schema array | n |
| Panel entries | show Input, injected context, Thinking, Usage and Request; keep tool rows inline in the assistant message | newest owner screenshot (chat-screen-adjustments) supersedes the archived panel's duplicated tool row | n |
| Request entry kind | extend the shared `TurnPanelEntry.kind` union with `request` (projection only, not persisted) | one pure fold feeds live and reopened panels; no new event type | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the owner's requests and the existing turn panel shape.

## Skills

- `workdocs/ai/skills/decaf-angular-consumer/SKILL.md` - frontend transport/API client and chat telemetry component rules.
- `workdocs/ai/skills/decaf-angular-component/SKILL.md` - the touched `chat-telemetry` component keeps the `theme.ts` class map and component contract.
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md` - frontend spec/test rules; the frontend Vitest runner is red at base, so runnable proofs are Jest tests under `tests/` plus browser walks.
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md` - core/server/frontend TypeScript changes and additive contracts.
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md` - JSDoc/TSDoc updates for touched symbols.
- `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md` - reviewer method.

## Sources

- `workdocs/ai/artifacts/TICKET-21-12-2026-03-server-endpoint-to-stop-a-running-sessio.md` - stop endpoint ticket
- `workdocs/ai/artifacts/TICKET-21-12-2026-04-record-tool-schemas-and-the-final-reques.md` - request/header ticket
- `workdocs/ai/artifacts/TICKET-21-12-2026-05-per-turn-timer-and-its-panel-spec-slices.md` - turn panel ticket; delivered slices and residual gap checked against `chat-screen-adjustments`
- `workdocs/ai/specs/features/.history/conversation-body-parity/plan.md` and `checks.md` (C19-C34, C57, C58) - archived S3 criteria
- `workdocs/ai/specs/features/.history/chat-screen-adjustments/plan.md`, `checks.md`, `REPORT.md` - delivered timer, panel, fold, failed turn and frame `ts`
- `workdocs/ai/tasks/TICKET-21-12-2026-03-04-lane4-stop-and-request-header/evidence/TRACE.md`, `PROPOSALS.md`, `BASELINE.md` - folded lane4 analysis and baseline
