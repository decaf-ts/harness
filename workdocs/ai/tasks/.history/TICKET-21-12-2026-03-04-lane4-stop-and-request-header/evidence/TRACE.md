# Trace — TICKET-21-12-2026-03 and TICKET-21-12-2026-04

Planner run, 2026-12-21, worktree
`/home/demerson/development/pdm/harness/.claude/worktrees/genui` (branch
`task/genui-2f58d598`), base commit `cf7d325230df8f697295a87bbe5ed4c188410364`.
Every `path:line` below was read from the current checkout in this planner run.

## Ticket 03 — server endpoint to stop a running session turn

### Current flow

- Frontend Stop: `HarnessAgentChatTransport.cancel`
  (`src/frontend/src/app/transport/harness-agent-chat.transport.ts:118-126`) only
  aborts the SSE reader controller and settles `workflow.cancelled` locally via
  `HarnessTurnFolder.cancelEnvelope()` (`src/frontend/src/app/transport/harness-event-mapping.ts:94`).
  The class JSDoc (`:23-31`) states there is no out-of-band cancel endpoint yet.
  The transport is bound to `AGENT_CHAT_TRANSPORT`
  (`src/frontend/src/app/app.config.ts:59`); workspace chat Stop calls
  `chat.cancel()` (`src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts:414-415`).
- Frontend REST client: `HarnessApiClient` owns the session REST methods
  (`src/frontend/src/app/services/harness-api.client.ts:1131` `sendMessage`,
  `:1156` `rewindSession`, `:1831` `startEventStream`); there is no turn-cancel
  method today.
- Server routes: `SessionsController` (`@Controller("sessions")`,
  `src/server/controllers/sessions.controller.ts:47-49`) exposes `POST /sessions`,
  `GET /sessions`, `GET /sessions/:id`, `GET /:id/context`, `POST /:id/context`,
  `POST /:id/settings`, `GET /:id/graph`, `GET /:id/events`, `GET /:id/history`,
  `GET /:id/stream`, `POST /:id/commands` (`:234`), `POST /:id/messages` (`:268`).
  No cancel/stop/interrupt route exists.
- Server session facade: `SessionsApiService`
  (`src/server/services/SessionsApiService.ts:109-123`) serializes turns per
  session through `queues`. `sendMessage` (`:537-607`) chains `runTurn`. `runTurn`
  (`:648-680`) creates an `AbortController`, registers it with
  `this.sessions.beginTurn(sessionId, controller)` (`:658`), passes
  `signal: controller.signal` to `this.agents.runTurn` (`:660-668`) and releases
  it in `finally` (`:678`). A failure is stored in `failures`, logged, and does
  not escape HTTP.
- Session log turn registry: `SessionLogService.beginTurn` (`:1042-1059`)
  stores controllers per session; `cancelRunningTurns(sessionId, reason)`
  (`:1071-1088`) aborts every registered controller, removes them from the map,
  and returns the aborted count; `isTurnRunning` (`:1097-1099`) reports whether
  any controller exists. Rewind already uses
  `cancelRunningTurns` (`src/core/session/SessionLogService.ts:968-970`), and
  workspace archive `stopActivity` reaches it through `WorkspaceRegistry`
  (`src/core/workspace/WorkspaceRegistry.ts:1588`; `src/server/controllers/workspace.controller.ts:165-168`).
- Agent loop abort handling already exists: `AgentTurnOptions.signal`
  (`src/core/agent/AgentLoopService.ts:123-127`) is checked before start
  (`:503-516`), before provider call after `agent/pre-step` (`:663-672`), and
  the provider stream receives `signal` in the request (`:625`, `:641`,
  `:715`). A provider abort is caught (`:740-755`): it appends `step/end` with
  `cancelled: true` and breaks. The loop end appends `turn/end` with
  `status: cancelled ? "cancelled" : "done"` and `finishReason: "aborted"`
  (`:881-890`), sets the agent status `stopped`, and returns
  `cancelled: true`. Existing integration proof:
  `tests/integration/core/agent-loop.test.ts:336-390` (pre-step abort path).
- Abort reaches the provider: `BaseLlmService.stream`
  (`src/core/llm/LlmService.ts:1851-1920`) checks `request.signal` before and
  during streaming, and `MockLlmClient.stream` (`LlmService.ts:1344-1372`)
  rejects a delayed response when the signal aborts. So an existing running
  turn with a slow provider call stops on abort.
- Tool gap: `AgentLoopService` executes tool batches with
  `this.tools.execute(sessionId, batch, options.toolLimits ?? {}, ...args)`
  (`src/core/agent/AgentLoopService.ts:798-805`) — `options.signal` is not
  passed. `ToolRegistry.execute` (`src/core/tools/ToolRegistry.ts:392-431`) and
  `invoke` (`:510-544`) derive the tool context signal only from the per-call
  timeout controller/deadline (`:519-528`); `ToolExecutionContext.signal`
  (`src/core/tools/Tool.ts:115-120`) says it aborts on timeout. In-flight tools
  therefore keep running, and the next tool calls in the batch still start.
  After tools, the loop checks `options.signal?.aborted` (`:855-858`) and sets
  `cancelled = true`, but only when `owesAnotherStep` is true (`:850-854`).

### Data shape

- Running turn handle: `AbortController` in
  `SessionLogService.turnControllers: Map<string, Set<AbortController>>`
  (`beginTurn`/`cancelRunningTurns`, `release` disposer).
- Cancel request: `POST /sessions/:id/turns/current/cancel`, optional body
  `{ reason?: string }`.
- Cancel result: `{ sessionId: string; cancelled: boolean }` — `cancelled` is
  true when at least one running controller was aborted; unknown session is
  `404` via `getSession`; an idle session returns `cancelled: false` (idempotent).
- Tool cancellation: `ConcurrencyLimits.signal?: AbortSignal`
  (`src/core/tools/Tool.ts:101-104`) passed by `AgentLoopService` from
  `options.signal`; `ToolRegistry` combines it with the timeout/deadline signal
  for `ToolExecutionContext.signal` and returns a cancelled failed result for
  calls not started after abort.

### Callers and blast radius

- `AgentLoopService.runTurn` callers: `SessionsApiService.runTurn` (`:660`),
  SDK (`src/sdk/server.ts:535`), ACP (`src/acp/server.ts:254`), workflow
  subagents, goal driver and tests. Passing the turn signal into tools benefits
  every caller that already passes `signal`.
- `ToolRegistry.execute` caller in `src/`: only `AgentLoopService` (`:798`);
  tests call it directly.
- Frontend `HarnessAgentChatTransport.cancel` used by the agent chat service /
  workspace chat Stop control; `HarnessApiClient` is the frontend REST client.

## Ticket 04 — record tool schemas and the final request in the session log

### Current flow

- Event type `request/header` is registered (`src/shared/session/models.ts:328-330`),
  as is `request/context` (`:332-334`). Both are trace-only (`messageRole`
  absent); `deriveMessages` ignores them.
- No producer exists: `grep -rn "request/header" src/core src/server plugins --include=*.ts`
  finds only the registry entry; the only other references are
  `src/shared/session/projections.ts:395` and tests (none for `request/header`
  production).
- Projection contract: `TokenMeterRequestHeader` is
  `{ provider?, model?, system?, tools?: readonly ToolSchemaLike[], prefix? }`
  (`src/shared/session/projections.ts:86-92`). `SessionProjectionFold.apply`
  (`:395-407`) reads `payload.header` into `this.header`, computes
  `canonicalHeaderKey(header)` (`:310-321`) and sets the model from
  `header.model`. `estimateToolsTokens(header)` (`:280-288`) prices
  `JSON.stringify(header.tools)` at 4 chars/token + 4. `measure()`
  (`:462-497`) uses the header for route key and tools tokens. `TokenMeterService`
  ingests `session/event` and replays `SessionLogService.history`
  (`src/core/llm/TokenMeterService.ts:54-103`) and is registered by the base
  bundle (`src/plugins/builtin/base.bundle.ts:609-615`).
- Agent loop request assembly:
  - `SystemPromptService.assemble` returns `{ sections, contexts, variables, tools, system }`
    (`src/core/prompt/SystemPromptService.ts:194-207`); `assembly.tools` is
    `LlmToolDefinition[]` (`name`, `description`, `parameters`,
    `src/core/llm/LlmService.ts:78-82`).
  - `AgentLoopService.runTurn` calls `this.prompts.assemble(...)` with
    `toolNames` and `signal` (`:626-634`), derives history messages (`:635`),
    builds `request: LlmRequest = { model, messages: history, tools:
    assembly.tools, sessionId, signal, credentialScope? }` (`:636-643`).
  - `agent/pre-step` waterfall (`:644-661`); if signal aborted, step ends
    cancelled and breaks (`:663-672`).
  - First step commits input: appends `user/message` (`:675`), and if
    `effective.assembly.system` is non-empty appends `system/message` with
    `message` content = `options.systemPrompt ? assembly.system + "\n\n" +
    options.systemPrompt : assembly.system` and rendered `sections` (`:676-693`);
    then rebuilds `effective.request.messages` from `deriveMessages` (`:695-698`).
  - Two request waterfalls run: `agent/request` (`:701-705`) and
    `LATEST_REMINDER_REQUEST_CHANNEL` (`:706-710`); the latest-reminder handler
    (`src/core/context/wiring.ts:217-230`) appends a system-role reminder
    message to `request.messages` (and records a durable
    `context/latest-reminder`). The loop builds the final `request` (`:711-717`)
    with `model: contextual?.model ?? model.model`, `sessionId`, `signal`,
    `credentialScope?`.
  - `streamWithFallback` (`:991-1039`) calls the provider:
    - no routing: `llm.stream(request, onChunk)` (`:1002-1005`);
    - routing chain length <= 1: `llm.stream({ ...request, model: primary.model }, ...)`
      (`:1017-1024`);
    - routing chain length > 1: `routing.executeWithFallback({ execute:
      (selection) => this.executeSelection(request, onChunk, llm, selection, ...) })`
      (`:1026-1038`); `executeSelection` (`:1041-1063`) builds
      `scoped = { ...request, model: selection.model }` and calls
      `llm.stream(scoped, ...)` after switching provider if needed.
  - Provider wire body: `BaseLlmService.stream` (`LlmService.ts:1851-1920`)
    calls `buildOpenAiRequestBody(config, request)` (`LlmService.ts:726-783`),
    which prepends `request.system` as a system message (`:746-748`), serializes
    `request.messages` (`:749-753`), maps `request.tools` to
    `{ type: "function", function: { name, description, parameters } }`
    (`:761-768`), and forwards `toolChoice`, sampling, `prefix`, `reasoning`,
    logprob and `extra` fields (`:769-781`).
- Redaction helper available: `src/core/llm/redaction.ts` has internal
  `TOKEN_PATTERNS` (`:1-8`) and `scrubUrl` (`:10-25`), but only exports
  `redactUrl` (`:35`) and `redactSensitiveText` (`:60-68`), the latter
  collapses whitespace and clamps to 300 chars — not suitable for a request
  snapshot body.
- Tests asserting the agent-loop event sequence:
  `tests/integration/core/agent-loop.test.ts:196-220` (exact array, currently
  `turn/start, step/start, user/message, system/message, assistant/message,
  tool/call, tool/result, step/end, step/start, assistant/message, step/end,
  turn/end`). `tests/integration/server/boot-loop.test.ts:110-141` checks
  presence and relative order only, not an exact array.
- Projection tests: `tests/unit/core/session/projections.test.ts:185-192`
  exercises `request/context` only; no `request/header` case.
- Token meter tests: `tests/unit/core/llm/token-meter.test.ts:82-140` runs a
  real agent turn against the mock provider and asserts `pressure()` numbers.

### Data shape

`request/header` event payload appended by the agent loop immediately before
each actual provider call:

```json
{
  "turnId": "…",
  "step": 0,
  "stepId": "<turnId>:<step>",
  "agentId": "…",
  "sessionId": "…",
  "header": {
    "provider": "mock",
    "model": "mock-model",
    "system": "<final system prompt text>",
    "tools": [{ "name": "echo", "description": "…", "parameters": { } }],
    "prefix": true
  },
  "request": {
    "model": "mock-model",
    "system": "<same final system prompt text>",
    "messages": [{ "id": "…", "role": "user|system|assistant|tool", "content": "…" }],
    "toolNames": ["echo"],
    "toolChoice": "auto",
    "temperature": 0.2,
    "topP": 1,
    "maxTokens": 1024,
    "stop": ["…"],
    "reasoning": { "effort": "high" },
    "prefix": true,
    "logprobs": true,
    "topLogprobs": 5,
    "includeReasoningContent": true,
    "fim": { "prompt": "…", "suffix": "…", "maxTokens": 10 },
    "extra": { },
    "truncated": true
  }
}
```

- `header` satisfies `TokenMeterRequestHeader` (`provider`, `model`,
  `system`, `tools`, `prefix`); `tools` is the final `LlmToolDefinition[]`.
- `request` is the bounded, redacted snapshot of the final request: `model`,
  `system`, `messages`, `toolNames`, and each optional call option copied only
  when defined; `signal`, `sessionId`, `credentialScope` are never copied.
- `prefix` appears only when `true`; `truncated: true` appears only when a
  bound changed a body.
- One header is recorded per actual provider call, including each routing
  selection attempted through `executeWithFallback`.
- `request/context` is not emitted: the projection already resolves the model
  context window from `MODEL_CONTEXT_WINDOWS`/`resolveContextWindow`
  (`src/shared/session/projections.ts:11-20`, `:290-293`), and the agent loop
  has no separate provider-reported capacity source to override it.

### Projection behavior

`SessionProjectionFold.apply({ type: "request/header", payload: { header, request } })`
sets `header`, its canonical key, and `modelValue`; `measure()` prices
`header.tools` and uses the header as the baseline when no provider usage
exists. Existing `request/context` and usage folding are untouched.
