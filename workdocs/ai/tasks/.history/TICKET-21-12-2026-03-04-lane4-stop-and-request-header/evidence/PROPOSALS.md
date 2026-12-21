# Proposals — TICKET-21-12-2026-03 and TICKET-21-12-2026-04

The planner ran on a subagent entry and cannot start a subagent of its own; it
wrote these proposals itself (per `skt-teams` playbooks README, "Fix proposals").
No code was written.

## Ticket 03 — stop a running session turn

### P1 minimal and local

Add `POST /sessions/:id/turns/current/cancel` on `SessionsController` calling a
new `SessionsApiService.cancelTurn` that validates the session and calls the
existing `SessionLogService.cancelRunningTurns(sessionId, reason)`. The frontend
`HarnessAgentChatTransport.cancel` calls a new `HarnessApiClient.cancelTurn`
before aborting its SSE controller. The existing agent-loop abort path appends
`step/end` cancelled and `turn/end` with status `cancelled`.

- Where: `src/server/controllers/sessions.controller.ts`,
  `src/server/services/SessionsApiService.ts`,
  `src/frontend/src/app/services/harness-api.client.ts`,
  `src/frontend/src/app/transport/harness-agent-chat.transport.ts`.
- Blast radius: small; no core changes.
- Pros: smallest diff; reuses `cancelRunningTurns` and existing loop abort.
- Cons: in-flight tools still run because `AgentLoopService` never passes the
  turn signal to `ToolRegistry`; the ticket's "tool side effects continue"
  symptom remains. A tool batch keeps starting new calls while the signal is
  aborted.
- Risk: medium — the model stops but tool side effects are only partly stopped.

### P2 at the boundary (chosen)

P1 plus carry the turn signal to the tool boundary: add optional
`signal?: AbortSignal` to `ConcurrencyLimits`; `ToolRegistry.execute` combines
it with the timeout/deadline signal for `ToolExecutionContext.signal` and
returns a normalized cancelled failed result for calls that have not started
once aborted; `AgentLoopService` passes `options.signal` into
`this.tools.execute(...)`.

- Where: P1 files plus `src/core/tools/ToolRegistry.ts`,
  `src/core/tools/Tool.ts` (JSDoc), `src/core/agent/AgentLoopService.ts`
  (pass signal to `tools.execute`).
- Blast radius: every `AgentLoopService.runTurn` caller gains tool
  cancellation (server, SDK, ACP, subagents, goal driver); `ToolRegistry.execute`
  keeps its optional-limits contract and all existing callers stay valid.
- Pros: fixes the actual boundary where work starts; tools that observe
  `context.signal` (shell/subprocess, web_fetch, MCP, job tools) abort
  cooperatively; aborted batches do not start later calls; testable at both
  `ToolRegistry` and `AgentLoopService`.
- Cons: tools that ignore their context signal still finish (cooperative
  contract, documented); touches shared core tool code.
- Risk: low; the added field is optional and covered by regression tests.

### P3 structural

Move cancellation into a turn-handle service owned by `SessionLogService` or a
dedicated turn registry: handles expose a cancellation promise and propagate a
cancellation token to provider calls, tool calls, and queued turns; the HTTP
route delegates to the handle.

- Where: `SessionLogService`/new service, `AgentLoopService`, `ToolRegistry`,
  `SessionsApiService`, transport.
- Blast radius: large; replaces the existing controller map and queue
  semantics; would also change SDK/ACP/subagent callers.
- Pros: one cancellation abstraction, can await settlement deterministically.
- Cons: over-engineered for an additive endpoint; risks changing serialized
  queue behavior and public SDK contracts.
- Risk: high for the two-ticket scope.

## Ticket 04 — record tool schemas and the final request

### P1 minimal and local

Inline in `AgentLoopService.runTurn`, right before `streamWithFallback`, append
`request/header` with `{ header: { provider: primary.provider, model:
request.model, system: effective.assembly.system, tools: request.tools },
turnId, step, stepId, agentId }` and `request: request` (or messages only).
Use no dedicated builder, no redaction, no size cap.

- Where: `src/core/agent/AgentLoopService.ts` only.
- Blast radius: small in files; large in log size and data safety.
- Pros: smallest code; projection picks it up.
- Cons: the full `LlmRequest` includes the whole history and arbitrary `extra`
  on every step (unbounded append-only log growth); messages can contain
  secrets typed by the user or embedded in tool results; routing fallback
  attempts are not recorded individually; no unit-testable boundary; shape is
  implicit.
- Risk: high — unbounded and unredacted durable payloads.

### P2 at the boundary (chosen)

Add a pure request-snapshot builder module used by the agent loop at every
actual provider call:
`src/core/agent/requestSnapshot.ts` builds the `request/header` payload from
the final effective request and the committed system prompt; `AgentLoopService`
calls it in the provider-call path (`streamWithFallback` / `executeSelection`)
so each provider attempt — including each routing fallback selection — appends
one event with the effective provider/model. Redaction lives at the boundary:
split the pattern scrubber out of `src/core/llm/redaction.ts` (export a
non-clamping scrubber; keep `redactSensitiveText` behavior) and use it plus
secret-named field redaction and deterministic caps:

- `header`: `{ provider, model, system, tools, prefix? }` — the full
  `LlmToolDefinition[]` and final system prompt, strings scrubbed, secret-named
  object fields redacted.
- `request`: bounded snapshot of `{ model, system?, messages, toolNames }`
  plus optional call options present on the final request (`toolChoice`,
  `temperature`, `topP`, `maxTokens`, `stop`, `reasoning`, `prefix`,
  `logprobs`, `topLogprobs`, `includeReasoningContent`, `fim`, `extra`), never
  `signal`, `sessionId` or `credentialScope`.
- Per-string cap 4096 characters: longer strings become prefix + a
  `…[truncated <n> chars; sha256 <hex>]` marker (hash of the full original).
- Total `request` snapshot cap 32768 bytes serialized: while over budget,
  replace the `content` of the oldest message with a
  `[omitted: <n> chars; sha256 <hex>]` string; set `truncated: true` when any
  cap applied.

- Where: new `src/core/agent/requestSnapshot.ts`,
  `src/core/agent/AgentLoopService.ts`, `src/core/llm/redaction.ts`.
- Blast radius: agent loop only; the helper is pure and unit-testable; the
  durable event payload is bounded and secret-scrubbed; projection contract
  (`payload.header`) is met exactly.
- Pros: right boundary (one builder, every provider call, effective
  selection); deterministic tests without booting a model; existing redaction
  vocabulary reused; log growth bounded.
- Cons: adds one module; tool schema list is repeated only in `header.tools`
  (the snapshot names tools in `toolNames`) to avoid duplicating a large array
  in the same event.
- Risk: low; one-way door is the additive event payload shape.

### P3 structural

Record the snapshot inside the LLM seam (`BaseLlmService.stream` or a decorator
around every `LlmClient.stream`) so every provider call anywhere in the
process records tool schemas and the final wire request, regardless of caller.

- Where: `src/core/llm/LlmService.ts`, `src/core/agent/AgentLoopService.ts`
  (pass header context), possibly `LlmRequest` metadata.
- Blast radius: large; the LLM service currently has no session identity or
  event-log dependency (it is provider-only), and tests call it standalone.
- Pros: covers non-agent provider callers too.
- Cons: couples the LLM seam to session logging and credentials/context
  plumbing; larger risk than the ticket asks for.
- Risk: medium-high.

## Judging notes

- Right boundary: P2 for both. Ticket 03's symptom names tools, so stopping
  only the model (P1) leaves the boundary gap; ticket 04's redaction/bounds
  belong in a pure builder at the call site, not in the provider seam (P3).
- Blast radius: P2 touches only shared core paths the ticket already names;
  P3 rewrites cancellation/session or LLM seam contracts.
- Testability: pure builder tests + existing agent-loop and server HTTP
  integration surfaces.
- Smallest diff: P2 is the smallest shape that actually satisfies the tickets.
