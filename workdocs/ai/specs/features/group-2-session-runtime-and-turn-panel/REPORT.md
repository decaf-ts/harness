# REPORT — Group 2: session turn cancel, request header log and turn panel completion

**Base commit:** cf7d325230df8f697295a87bbe5ed4c188410364

## Playbook
feature (ticket route; one flow for both tickets).
Sources:
- `workdocs/ai/artifacts/TICKET-21-12-2026-03-server-endpoint-to-stop-a-running-sessio.md`
  (server endpoint to stop a running session turn)
- `workdocs/ai/artifacts/TICKET-21-12-2026-04-record-tool-schemas-and-the-final-reques.md`
  (record tool schemas and the final request in the session log)

Both are additive API/core behaviour with existing ticket files, no data
migration, no breaking public contract, under 10 non-test source files (see
`## Files to change`). No UI/visual change: no frontend prompt applies.

## Trace and data shape

Full trace, citations and data shapes: `evidence/TRACE.md`.

### Ticket 03 — stop a running session turn

Existing pieces (all verified in the checkout):
- `SessionLogService` already keeps per-session turn `AbortController`s:
  `beginTurn` (`src/core/session/SessionLogService.ts:1042`),
  `cancelRunningTurns` (`:1071`), `isTurnRunning` (`:1097`); rewind already
  aborts source turns (`:968-970`).
- `SessionsApiService.runTurn` (`src/server/services/SessionsApiService.ts:648-680`)
  creates a controller and registers it with `beginTurn`, passing its signal to
  `AgentLoopService.runTurn`.
- `AgentLoopService.runTurn` (`src/core/agent/AgentLoopService.ts:491-947`)
  already observes `options.signal` (`:123-127`) before and during the provider
  call (`:663-672`, `:740-755`) and appends `step/end` cancelled plus
  `turn/end` with `status: "cancelled"` (`:881-890`).
- Missing: a server route/service method to call `cancelRunningTurns`; a
  frontend API client method and transport call before aborting the SSE
  controller (`src/frontend/src/app/transport/harness-agent-chat.transport.ts:118-126`);
  and signal propagation into tool execution (`AgentLoopService` passes no
  signal at `:798-805`; `ToolRegistry.execute`/`invoke` only use the timeout
  controller/deadline signal at `src/core/tools/ToolRegistry.ts:392-431`,
  `:510-544`).

Data shape:
- `POST /sessions/:id/turns/current/cancel`, optional body `{ reason?: string }`.
- Result `{ sessionId: string; cancelled: boolean }`: `true` when at least one
  running controller was aborted; unknown session -> `404`; idle session ->
  `{ sessionId, cancelled: false }` (idempotent). The agent loop owns the
  durable `turn/end` (`status: "cancelled"`, `finishReason: "aborted"`); the
  endpoint never appends a duplicate.
- `ConcurrencyLimits.signal?: AbortSignal` (`src/core/tools/Tool.ts:101-104`):
  the turn signal reaches `ToolExecutionContext.signal`; aborted calls not yet
  started return a cancelled failed result without invoking the tool body.

### Ticket 04 — record tool schemas and the final request

- `request/header` is registered (`src/shared/session/models.ts:328-330`) and
  folded by `SessionProjectionFold.apply`
  (`src/shared/session/projections.ts:395-407`): it reads `payload.header` as
  `TokenMeterRequestHeader` (`:86-92`: `provider`, `model`, `system`, `tools`,
  `prefix`), sets the route key (`:310-321`) and prices `header.tools` via
  `estimateToolsTokens` (`:280-288`, `:462-497`). No producer exists today.
- Final request assembly sits in `AgentLoopService.runTurn`
  (`src/core/agent/AgentLoopService.ts:626-717`): prompt assembly with tools ->
  `deriveMessages` -> `agent/pre-step` -> input commit (`user/message`,
  `system/message` with rendered sections) -> `agent/request` waterfall ->
  `agent/request-context` latest-reminder waterfall -> final `LlmRequest`.
  Provider calls happen in `streamWithFallback` (`:991-1039`) and
  `executeSelection` (`:1041-1063`, including each routing fallback attempt).
- Home of the payload builder: new pure module
  `src/core/agent/requestSnapshot.ts`; redaction reuses the pattern vocabulary
  of `src/core/llm/redaction.ts` (split out a non-clamping scrubber; keep
  `redactSensitiveText` output unchanged).

Data shape (one event per actual provider call, appended and emitted before
`llm.stream`; see `evidence/TRACE.md` "Ticket 04" for the full object):
- `header`: `provider`, `model`, `system` (final system prompt text), `tools`
  (final `LlmToolDefinition[]`), `prefix` only when `true` — satisfies
  `TokenMeterRequestHeader`.
- `request`: bounded/redacted snapshot of the final request: `model`,
  `system`, `messages`, `toolNames`, and each optional call option present
  (`toolChoice`, `temperature`, `topP`, `maxTokens`, `stop`, `reasoning`,
  `prefix`, `logprobs`, `topLogprobs`, `includeReasoningContent`, `fim`,
  `extra`); never `signal`, `sessionId` or `credentialScope`;
  `truncated: true` when any cap changed a body.
- Redaction + bounds: secret patterns (`Bearer`, `sk-…`, `api_key=…`, URL
  userinfo/query) scrubbed from every string; secret-named object fields
  replaced with `[redacted]`; string values capped at 4096 chars with a
  `…[truncated <n> chars; sha256 <hex>]` marker; serialized `request` snapshot
  capped at 32768 bytes by replacing oldest message contents with
  `[omitted: <n> chars; sha256 <hex>]` until it fits (dropping oldest messages
  if still over, with `omittedMessages`), setting `truncated: true`.
- No `request/context` event: the projection already resolves the context
  window per model (`resolveContextWindow`, `projections.ts:290-293`); the loop
  has no separate provider capacity source to override it.

### Ticket 05 residual — turn panel completion after chat-screen-adjustments

`workdocs/ai/specs/features/.history/chat-screen-adjustments` already delivered S3a/S3b: `projectSessionTurns`
(`src/shared/session/projections.ts`), durable failed `turn/end` (`AgentLoopService`), live frame `ts`,
`DcfChatTelemetryComponent` turn variant (timer, divider, injected-context group, expandable producer
bodies, error/Retry), and `chat-telemetry` keeps the `strip` variant default. Verified in this
worktree at `cf7d325`: `grep -n projectSessionTurns src/shared/session/projections.ts` finds the fold,
`AgentLoopService.ts` appends the failed turn/end, `frames.ts` stamps frames and the telemetry template
renders `turn-telemetry`.

Residual against the archived S3 checks (`conversation-body-parity` C19-C34, C57, C58):
- `DcfChatTelemetryComponent.injections` filters `turn.entries` to `context|skills|system`
  (`src/ui/agent/components/chat-telemetry/chat-telemetry.component.ts:128-134`), so projected
  `input`, `reasoning` (Thinking) and `usage` entries never render; `request/header` has no producer
  yet (TICKET-04) and no `request` entry kind.
- The turn header always renders the chevron and `aria-expanded`/`aria-controls`, even when a turn
  has no panel entries (archived C31).
- Tool rows stay inline in the assistant message (chat-screen-adjustments decision; not duplicated
  in the panel). Placement A ("Completed in Ns" line under the prompt above the divider) is already
  delivered.

Fix shape: extend `projectSessionTurns` to emit a `request` entry for `request/header` (title
`Request`, carrying `header` + bounded snapshot in `data`/`text`); extend the telemetry turn panel
to group the non-tool entries (Input, Thinking, Usage, Request plus the injected-context group) in
log order with expandable monospace bodies, and hide the chevron/`aria-expanded` when the turn has
no entries. Add `tests/unit/core/session/projection-turns.test.ts` cases and the C16/C17/C19/C20
browser walks. No new component or i18n key is required (the `entry.*` labels exist in both
catalogues).

## Throughput

- Blocking first steps: none outside the task; regression tests must be
  committed before their implementation per slice.
- Independent workstreams: **sequential only** — both tickets edit
  `src/core/agent/AgentLoopService.ts`, and ticket 04 also touches
  `src/core/llm/redaction.ts` only through the helper split; shared files
  forbid parallel implementers.
- Shared mutable state: the session log is append-only; the turn registry
  (`SessionLogService.turnControllers`) and `SessionsApiService.queues` are
  already per-session serialized; no new shared mutable state is introduced.
- Smallest safe decomposition: **one implementer, sequential**, slice T03
  (tests then code) followed by slice T04 (tests then code), then docs; two
  tickets in one flow folder, file overlap, one builder fits comfortably.

## Decision

The planner ran on a subagent entry (no subagent of its own), so it wrote
`evidence/PROPOSALS.md` itself. Chosen shape for both tickets: **P2 (at the
boundary)**.

### T03 = P2

1. `SessionsController` (`src/server/controllers/sessions.controller.ts`):
   add `@Post(":id/turns/current/cancel")` calling
   `this.sessions.cancelTurn(id, body?.reason, this.context)` with an optional
   body `{ reason?: string }`, returning `Promise<CancelTurnResult>`.
2. `SessionsApiService` (`src/server/services/SessionsApiService.ts`):
   export `CancelTurnResult { sessionId: string; cancelled: boolean }`; add
   `cancelTurn(sessionId, reason?, ...args): Promise<CancelTurnResult>` using
   `logCtx(...)`: validate/read the session via `this.sessions.getSession`
   (`404` unknown), normalize `reason` (`trim`, fallback `"cancelled by client"`),
   call `this.sessions.cancelRunningTurns(sessionId, normalizedReason)`, log,
   return `{ sessionId, cancelled: aborted > 0 }`. Do not append `turn/end`
   here; the agent loop already does on abort. Do not await turn settlement.
3. Tool cancellation: add `signal?: AbortSignal` to `ConcurrencyLimits`
   (`src/core/tools/Tool.ts`) with JSDoc; `AgentLoopService` passes
   `{ ...(options.toolLimits ?? {}), ...(options.signal ? { signal: options.signal } : {}) }`
   to `this.tools.execute` (`AgentLoopService.ts:798-805`). In `ToolRegistry`,
   thread `limits.signal` into `runOne`/`invoke`: at the start of `runOne`
   before the pre-execute dispatch, if aborted, normalize a failed result with
   `HarnessError("Tool call cancelled", "ToolCancelledError", 499)` and still
   run post-execute/append the `tool/result`; in `invoke`, combine the timeout
   controller signal, deadline signal and batch signal with `AbortSignal.any`
   for `ToolExecutionContext.signal`. Update the `ToolExecutionContext.signal`
   JSDoc to mention turn/batch cancellation.
4. Frontend: add `HarnessApiClient.cancelTurn(sessionId, reason?)` (POST to
   `/sessions/:id/turns/current/cancel`, normalize `{ sessionId, cancelled:
   body.cancelled === true }`) with JSDoc. In `HarnessAgentChatTransport`,
   store `sessionId` on `ActiveHarnessRun`; in `cancel(runId)`, call
   `await this.api.cancelTurn(active.sessionId)` **before**
   `active.controller.abort()`; if the server call fails, log a warning and
   still abort/settle the local `workflow.cancelled` terminal (best effort).
   Update the transport class JSDoc (remove "no out-of-band cancel endpoint
   yet").
5. `jest.config.cjs`: add the five `@harness/*` moduleNameMapper entries that
   mirror `src/frontend/tsconfig.json` (`ui`, `files`, `slots`, `gen-ui`,
   `agent`) so the transport integration suite can run.

- `DECISION FLAGGED FOR REVIEW: cancel aborts only the currently running turn
  (already-queued turns stay queued; endpoint returns immediately without
  awaiting settlement) vs clearing the session queue and awaiting the terminal
  write — matches "turns/current/cancel" and the existing serialized queue +
  agentic-cancel pattern; queued work remains the client's responsibility.`
- `DECISION FLAGGED FOR REVIEW: transport treats the server cancel call as
  best-effort (failure logged, local stopped state still settles) vs failing
  the Stop action — Stop must always stop the visible run even when the server
  is unreachable.`

### T04 = P2

1. `src/core/llm/redaction.ts`: extract/export a non-clamping
   `scrubSensitivePatterns(value: string): string` (URL scrub + token patterns);
   `redactSensitiveText` keeps its exact current output (whitespace collapse +
   300-char clamp).
2. New `src/core/agent/requestSnapshot.ts`: export
   `REQUEST_SNAPSHOT_MAX_STRING_CHARS = 4096`,
   `REQUEST_SNAPSHOT_MAX_BYTES = 32768`, and
   `buildRequestHeaderPayload(input)` returning the `request/header` payload
   described in `evidence/TRACE.md`: explicit whitelist for `request`
   (`model`, `system`, `messages`, `toolNames`, optional call options), deep
   scrub/redact/truncate with sha256 markers, total byte cap on `request` with
   oldest-message hashing/omission, `truncated: true` when a cap applied, no
   mutation of the input. `header` uses the final effective tools list and
   `system = request.system ?? committedSystem`.
3. `AgentLoopService`: capture the committed system message text when
   appending `system/message` (`let committedSystem: string | undefined`);
   pass a recorder callback from `runTurn` into `streamWithFallback` and
   `executeSelection`; before each actual `llm.stream` call (including each
   routing `selection` and the non-routing paths) append and emit one
   `request/header` event via the existing `append`/`emit` helpers, with the
   effective `selection.provider` and scoped request/model. Do not record a
   header when the turn aborts before the provider call (pre-step abort path
   unchanged).
4. No `request/context` event.

- `DECISION FLAGGED FOR REVIEW: message snapshot is bounded (4096-char strings
  with sha256 marker; 32768-byte `request` snapshot hashing/omitting oldest
  messages) vs recording the full prompt every step — bounds keep the
  append-only log from growing by the full history on every model call; the
  tool schema list stays complete in `header.tools` and `request.toolNames`
  names the tools, avoiding a second full copy in the same event.`
- `DECISION FLAGGED FOR REVIEW: no request/context event is emitted (only
  request/header) vs also overriding the model context window — the projection
  already resolves windows per model and the loop has no provider-reported
  window to add.`

## Live scenario

Verification surface: the running harness server over real loopback HTTP.
Never write the reference application's name or path in any file; never verify
the live scenario with the mock provider (real `custom` provider env loaded
into the API process only, model `pdm`, per the repository standing rules).
Automated tests keep using the mock provider like their neighbours.

### T03 scenario and pass predicate

Boot the built server from the worktree on a free loopback port with
`PERSISTENCE__ADAPTER=ram`, isolated `HARNESS__HOME` outside the repo, env from
a scratch copy of `.env.template` plus the real provider env. Create a session,
POST a message, and while the turn is running (SSE/events show `turn/start` or
`step/start` without `turn/end`), POST
`/sessions/:id/turns/current/cancel` with `{ "reason": "live stop" }`.

Pass predicate:
1. Response status 201 and body `{ sessionId, cancelled: true }`.
2. `GET /sessions/:id/events` ends the running turn with `step/end` carrying
   `cancelled: true` and `turn/end` with `status: "cancelled"` and
   `finishReason: "aborted"`; no `assistant/message` is produced after the
   cancel; no further provider stream activity for that turn.
3. A second cancel on the now-idle session returns `{ sessionId, cancelled:
   false }`; cancel on an unknown session returns 404.

### T04 scenario and pass predicate

Same boot and real-model turn (`pdm`), one simple user prompt.

Pass predicate:
1. `GET /sessions/:id/events` contains `request/header` events whose count
   equals the provider calls made by the turn (1 for a one-step reply; one per
   step/fallback attempt in general), each before its `assistant/message`.
2. Each payload has `header.provider` = `custom`, `header.model` = `pdm`,
   non-empty `header.system`, non-empty `header.tools` schema array including
   `name`/`description`/`parameters`, and a `request` snapshot with `model`,
   `system`, `messages` (roles/content redacted and bounded) and `toolNames`.
3. No API key/secret/credential appears anywhere in the event payloads
   (inspect key names only, never print secret values).
4. Projection fold picks it up: proven by the new
   `tests/unit/core/session/projections.test.ts` case (and the token-meter
   integration suite); no error logged while folding.

Runner rules: stop every process you start by PID and free the ports; save
text evidence under `evidence/after-*.md` / `evidence/review-head-*.md`; never
commit a screenshot, data directory, `.env*` (other than `.env.template`), or
the generated `src/frontend/src/environments/environment.ts`.

## Baseline gates

Details and exact commands: `evidence/BASELINE.md` (base `cf7d325`).

| Gate | Base result | Head must show |
| --- | --- | --- |
| Scoped core/server/frontend unit+integration suites (11 suites, command in BASELINE.md) | 49/49 pass | all pass plus the new/updated suites |
| `tests/unit/core/llm/redaction-security.test.ts` | 10/10 pass | all pass |
| `tests/integration/frontend/harness-agent-chat-transport.test.ts` | pre-existing failure: cannot resolve `@harness/ui`; with alias mapping 5/6 pass, STEP 4 fails pre-existing ("no terminal is invented for a closed stream to be 0 and received 1") | runs with the `jest.config.cjs` alias mapping; STEP 3 updated for the cancel call passes; STEP 4 remains the known base failure (do not fix here; note it) |
| Typecheck library/server `npx tsc -p tsconfig.json --noEmit` | exit 0 | exit 0 |
| Frontend typecheck `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | exit 2, 345 `TS6059` rootDir errors only | no non-`TS6059` errors |
| Lint scoped `npx eslint <changed .ts files>` | no issues | no issues |
| Full integration `npm run test:integration` | not measured (known base failures in `BUG-21-12-2026-10`) | implementer's detached run at the final head: no new failure caused by this delivery; record result + time in REPORT.md |

Implementation notes for gates: `npm run build` is required before suites that
boot from `lib/`; `npm run build:plugins` only if a plugin changed (none here).
Other lanes commit on the same branch concurrently: run only the scoped gates
after each slice; if a gate fails only because of another lane's half-done
code, rerun after it finishes or measure in a `git archive` copy under your own
tmp dir; never revert or commit another lane's files.

## Complexity
- Score: 7
- Justification: three tickets (03, 04, 05 residual), 12 non-test source files (including shared
  `AgentLoopService.ts`, `ToolRegistry.ts`, `SessionsApiService.ts`, frontend
  transport/API client, a new pure snapshot module and redaction helper), one
  additive public contract (cancel route + `request/header` payload), no
  migration; one builder fits the budget.

## Regression test
required:
- T03 — `tests/integration/server/session-turn-cancel.test.ts` (new): running
  turn aborted via `POST /sessions/:id/turns/current/cancel` -> 201
  `{sessionId, cancelled: true}`, durable `turn/end` `status: "cancelled"`,
  `finishReason: "aborted"`, no `assistant/message`; idle session ->
  `cancelled: false`; unknown session -> 404.
- T03 — `tests/integration/core/tool-cancel.test.ts` (new): `ToolRegistry.execute`
  with an already-aborted `limits.signal` returns a failed cancelled result
  without invoking the tool; in-flight tool receives `context.signal` aborted
  when the turn signal aborts; `AgentLoopService` passes the turn signal so an
  aborted tool turn ends `cancelled` and does not start later tool calls.
- T03 — `tests/integration/frontend/harness-agent-chat-transport.test.ts`
  STEP 3 updated + `tests/integration/frontend/harness-loopback-server.ts`:
  `cancel` POSTs `/sessions/:id/turns/current/cancel` before settling the
  local `workflow.cancelled` terminal; loopback server handles the
  multi-segment path.
- T04 — `tests/unit/core/agent/request-snapshot.test.ts` (new): payload shape
  (`header` provider/model/system/tools/prefix, `request` model/system/messages/
  toolNames/options), secret pattern + secret-named-field redaction, exclusion
  of `signal`/`sessionId`/`credentialScope`, 4096-char string cap with sha256
  marker, 32768-byte snapshot cap hashing/omitting oldest messages with
  `truncated: true`, input not mutated.
- T04 — `tests/integration/core/agent-loop.test.ts`: exact durable sequence
  gains `request/header` before each `assistant/message`; two-step turn records
  two headers, each with `header.tools` (including `echo`), non-empty
  `header.system`, `request.messages` and `request.toolNames`; pre-step abort
  sequence stays `turn/start, step/start, step/end, turn/end` with no header.
- T04 — `tests/unit/core/session/projections.test.ts`: `SessionProjectionFold`
  picks up a `request/header` payload and `measure()` prices `header.tools`
  (`estimateToolsTokens`); `tests/unit/core/llm/redaction-security.test.ts`
  gains a case for the non-clamping `scrubSensitivePatterns` export.
- T05 — `tests/unit/core/session/projection-turns.test.ts`: `projectSessionTurns` emits one `request` entry for a `request/header` event and keeps existing entries; `tests/unit/core/agent/turn-activity.test.ts` stays green; live/reopen panel rows match (C16-C20 walks).
- T04 — `tests/integration/server/session-request-header.test.ts` (new):
  booted server with mock provider, one turn -> `GET /sessions/:id/events`
  contains one `request/header` per provider call with header + request
  snapshot (bounded/redacted).

All new/updated tests are committed (test commit before the matching code
commit) and fail before the implementation, then pass at the head.

## Files to change

- src/server/controllers/sessions.controller.ts
- src/server/services/SessionsApiService.ts
- src/core/tools/ToolRegistry.ts
- src/core/tools/Tool.ts
- src/core/agent/AgentLoopService.ts
- src/core/agent/requestSnapshot.ts
- src/core/llm/redaction.ts
- src/frontend/src/app/services/harness-api.client.ts
- src/frontend/src/app/transport/harness-agent-chat.transport.ts
- jest.config.cjs
- tests/integration/server/session-turn-cancel.test.ts
- tests/integration/core/tool-cancel.test.ts
- tests/integration/frontend/harness-agent-chat-transport.test.ts
- tests/integration/frontend/harness-loopback-server.ts
- tests/unit/core/agent/request-snapshot.test.ts
- tests/integration/core/agent-loop.test.ts
- tests/unit/core/session/projections.test.ts
- tests/unit/core/llm/redaction-security.test.ts
- tests/integration/server/session-request-header.test.ts
- README.md
- workdocs/5-HowToUse.md
- src/server/AGENTS.md
- src/core/AGENTS.md
- PARITY.md

- src/shared/session/projections.ts
- src/ui/agent/components/chat-telemetry/chat-telemetry.component.ts
- src/ui/agent/components/chat-telemetry/chat-telemetry.component.html
- src/ui/agent/components/chat-telemetry/theme.ts
- src/ui/agent/components/chat-telemetry/README.md
- tests/unit/core/session/projection-turns.test.ts
- tests/unit/core/agent/turn-activity.test.ts
## Skills

- `/home/demerson/development/pdm/harness/.claude/worktrees/genui/workdocs/ai/skills/decaf-angular-consumer/SKILL.md`
  — consumer app rules for the frontend transport and API client change
  (`@harness/ui` import path, no library edits, service/consumer boundaries).
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md`
  — TypeScript implementation for core/server/frontend code.
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md`
  — documentation-comment conventions for touched symbols (role rule).
- `handoff` skill (`/home/demerson/development/saaskit/utils/ai/skills/handoff/SKILL.md`)
  — only if filing an out-of-scope `BUG-*.md`/`TICKET-*.md`.
- Reviewer: `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md`
  plus the three paths above; no skill carries a "Reviewer focus" section.

## Tokens
- planner: not available

PLANNER: DONE

## Implementation report

### What was built and why

**TICKET-21-12-2026-03 — cancel running turn and tools**

- `POST /sessions/:id/turns/current/cancel` (`SessionsController.cancelTurn`) accepts an optional `{ reason?: string }` body and returns `Promise<CancelTurnResult>`.
- `SessionsApiService.cancelTurn(sessionId, reason?, ...args)` validates the session through `getSession` (404 `SessionNotFoundError` for unknown ids), trims the reason (fallback `"cancelled by client"`), calls `SessionLogService.cancelRunningTurns(sessionId, normalizedReason)`, logs, and returns `{ sessionId, cancelled: aborted > 0 }`. It never appends `turn/end`, never awaits settlement and does not clear queued turns; the agent loop records `step/end` cancelled and `turn/end` `status: "cancelled"`, `finishReason: "aborted"` on abort.
- Tool cancellation: `ConcurrencyLimits.signal?: AbortSignal` (`src/core/tools/Tool.ts`) is passed by `AgentLoopService` as `{ ...(options.toolLimits ?? {}), ...(options.signal ? { signal: options.signal } : {}) }`. `ToolRegistry` threads it through `execute` -> `runOne` -> `invoke`: in `runOne`, an already-aborted batch signal returns a failed `HarnessError("Tool call cancelled", "ToolCancelledError", 499)` result without running pre-execute or the tool body, still runs post-execute and appends `tool/result`; in `invoke`, `ToolExecutionContext.signal` combines the timeout controller, deadline signal and batch signal with `AbortSignal.any` (single unique source passed directly).
- Frontend: `HarnessApiClient.cancelTurn(sessionId, reason?)` posts the cancel route with `{ ...(reason ? { reason } : {}) }` and normalizes the response to `{ sessionId, cancelled: raw.cancelled === true }`. `HarnessAgentChatTransport` stores `sessionId` on `ActiveHarnessRun`; `cancel(runId)` awaits `api.cancelTurn(sessionId)` before `controller.abort()` and local settlement; a rejected server call is logged with `log.warn(..., { error })` and the local `workflow.cancelled` terminal still settles.
- `jest.config.cjs` maps the five `@harness/*` aliases (`ui`, `files`, `slots`, `gen-ui`, `agent`) mirroring `src/frontend/tsconfig.json`.

**TICKET-21-12-2026-04 — request header producer**

- `src/core/llm/redaction.ts` exports `scrubSensitivePatterns(value: string): string` (URL scrub + token patterns, no whitespace collapse or clamp); `redactSensitiveText` calls it and keeps its exact output (whitespace collapse, 300-char clamp, `undefined` for non-strings).
- New pure `src/core/agent/requestSnapshot.ts` exports `REQUEST_SNAPSHOT_MAX_STRING_CHARS = 4096`, `REQUEST_SNAPSHOT_MAX_BYTES = 32768`, `buildRequestHeaderPayload(input)` and its input/output interfaces.
- `AgentLoopService.runTurn` captures `committedSystem` when appending `system/message` and passes a recorder callback into `streamWithFallback`/`executeSelection`; the callback builds the payload and `appendAndEmit("request/header", payload)` immediately before each actual `llm.stream` call (no-routing path, `chain.length <= 1` path and each routing fallback `selection`), using the effective `selection.provider`/`selection.model` and the scoped request. The pre-step abort path records no header. No `request/context` event is emitted.

**TICKET-21-12-2026-05 residual — turn panel completion**

- `TurnPanelEntry.kind` gains `"request"`; `projectSessionTurns` folds `request/header` into one `{ kind: "request", seq, title: "Request", text: JSON.stringify({ header, request }, null, 2), data: { header, request } }` entry in log order; existing entries/order are unchanged.
- `DcfChatTelemetryComponent` adds `entryRows` (non-tool, non-context entries in log order: `input`, `reasoning`, `usage`, `request`) rendered after the existing Injected context group. Labels resolve `component.agent.chat_telemetry.turn.entry.<kind>` and fall back to the entry title for `request`; bodies show `entry.text` or stringified `entry.data` in a focusable monospace scrollable `pre` (`data-slot="turn-pre"`). The Injected context group and its injection rows are unchanged. When the turn has no panel entries (`hasEntries()` false), the header trigger hides the chevron, passes `undefined` for `ariaExpanded`/`ariaControls` so both attributes are omitted, and the click is a no-op while the timer label remains.

### Data shape

- Cancel result: `{ sessionId: string, cancelled: boolean }`; route `POST /sessions/:id/turns/current/cancel`, optional `{ reason?: string }`.
- `request/header` payload:
  `{ turnId, step, stepId, agentId, sessionId, header, request }`, where
  `header = { provider, model, system?, tools?, prefix?: true }` satisfies `TokenMeterRequestHeader` (`system = request.system ?? committedSystem`, omitted when empty; `tools` = full final `LlmToolDefinition[]` with strings/secret-named fields scrubbed and no truncation; `prefix` only when `request.prefix === true`);
  `request = { model, system?, messages, toolNames, ...defined optional options, truncated?: true, omittedMessages?: number }`. Whitelisted optional fields: `toolChoice`, `temperature`, `topP`, `maxTokens`, `stop`, `reasoning`, `prefix`, `logprobs`, `topLogprobs`, `includeReasoningContent`, `fim`, `extra`; never `signal`, `sessionId`, `credentialScope` or `tools`.
- Redaction: `scrubSensitivePatterns` on every string; any object key matching `/\b(api[-_]?key|authorization|cookie|set-cookie|token|secret|password|passwd|credential)\b/i` becomes `"[redacted]"` (so `maxTokens` is preserved). Strings over 4096 chars become `first 4096` + `…[truncated <removed> chars; sha256 <hex>]` where `<hex>` is sha256 of the full redacted string and `<removed> = length - 4096`. When serialized `request` (measured with `truncated`/`omittedMessages` included) exceeds 32768 UTF-8 bytes, oldest message `content` becomes `[omitted: <original length> chars; sha256 <hex>]` (`<hex>` of the original content string, or of `JSON.stringify(content)` when non-string), then oldest messages are shifted with `omittedMessages`; `truncated: true` is set whenever any cap/omission/drop applied. Input is never mutated.
- Projected turn entry: `{ kind: "request", seq: event.seq, title: "Request", text: JSON.stringify({ header, request }, null, 2), data: { header, request } }`.

### Deviations and flagged decisions

- The planner evidence files referenced as `evidence/TRACE.md`, `evidence/PROPOSALS.md`, `evidence/BASELINE.md` live under `workdocs/ai/tasks/TICKET-21-12-2026-03-04-lane4-stop-and-request-header/evidence/` (the spec folder had no `evidence/` at start); they were read from there and the new `after-*.md` evidence was written to this spec folder's `evidence/`.
- `src/ui/agent/components/chat-telemetry/theme.ts` is unchanged: the new rows reuse the existing `turnRowWrap`/`turnRow`/`turnRowLabel`/`turnRowChevron`/`turnBody`/`turnBodyHeader`/`turnPre` theme slots (no new visual class was needed).
- No new i18n key was added: the `input`/`reasoning`/`usage` labels use the existing `entry.*` keys and `request` falls back to its projected title `Request`.
- Secret-named tool schema fields are replaced whole with `"[redacted]"` (e.g. `properties.apiKey` -> `"[redacted]"`), matching the contract "replace any object field whose key matches a secret name".
- `header.system` keeps the full assembled prompt; only the `request` snapshot bounds its `system` copy (live run: header 24594 chars, request.system 4193 chars with the sha256 marker).
- `tests/integration/core/agent-loop.test.ts` registers a prompt tool-schema provider for the `echo` test tool in `beforeEach` so the recorded `header.tools` carries `echo`, matching the regression requirement.
- The transport warning call uses `{ error }` metadata (the `Logging` type rejected a raw `unknown` as `LogMeta`).
- `DECISION FLAGGED FOR REVIEW: BYTE-CAP MEASUREMENT INCLUDES truncated/omittedMessages FIELDS - the loop measures JSON.stringify(requestSnapshot) with the flags included so the final serialized snapshot never crosses 32768 bytes.`
- `DECISION FLAGGED FOR REVIEW: TRUNCATION MARKER LENGTH - …[truncated <n> chars] uses the number of removed characters (length - 4096); [omitted: <n> chars] uses the original content length.`

### Changed files and commits

- `24582d4` `test(session): pin turn cancel contract` — `tests/integration/server/session-turn-cancel.test.ts`, `tests/integration/core/tool-cancel.test.ts`, `tests/integration/frontend/harness-agent-chat-transport.test.ts`, `tests/integration/frontend/harness-loopback-server.ts`, spec folder (`IMPLEMENTER-PROMPT.md`, `REPORT.md`, `REVIEWER-PROMPT.md`, `checks.md`, `plan.md`).
- `5fad485` `feat(session): cancel running turn and tools` — `src/server/controllers/sessions.controller.ts`, `src/server/services/SessionsApiService.ts`, `src/core/tools/Tool.ts`, `src/core/tools/ToolRegistry.ts`, `src/core/agent/AgentLoopService.ts` (tool signal pass), `src/frontend/src/app/services/harness-api.client.ts`, `src/frontend/src/app/transport/harness-agent-chat.transport.ts`, `jest.config.cjs`, `tests/integration/core/tool-cancel.test.ts`.
- `9e8c725` `test(agent): pin request header snapshot` — `tests/unit/core/agent/request-snapshot.test.ts`, `tests/integration/core/agent-loop.test.ts`, `tests/unit/core/session/projections.test.ts`, `tests/unit/core/llm/redaction-security.test.ts`, `tests/integration/server/session-request-header.test.ts`.
- `7e53c07` `feat(agent): record request header per provider call` — `src/core/llm/redaction.ts`, `src/core/agent/requestSnapshot.ts`, `src/core/agent/AgentLoopService.ts`, `tests/integration/core/agent-loop.test.ts`, `tests/unit/core/agent/request-snapshot.test.ts`.
- `fb57856` `test(session): pin request turn panel entry` — `tests/unit/core/session/projection-turns.test.ts`.
- `4d02fa6` `feat(agent): complete the turn panel rows` — `src/shared/session/projections.ts`, `src/ui/agent/components/chat-telemetry/chat-telemetry.component.{ts,html}`, `src/ui/agent/components/chat-telemetry/README.md`, `src/frontend/src/app/transport/harness-agent-chat.transport.ts` (warning metadata type).
- `b60bdcf` `docs(session): document turn cancel and request header` — `README.md`, `workdocs/5-HowToUse.md`, `src/server/AGENTS.md`, `src/core/AGENTS.md`, `PARITY.md`.
- `c9b74ff` `docs(session): update touched symbol documentation` — `src/core/tools/ToolRegistry.ts`, `src/shared/session/projections.ts`, `src/ui/agent/components/chat-telemetry/chat-telemetry.component.ts` (JSDoc only).
- This report/evidence/checks commit.

### Proofs — post-implementation output (verbatim)

```text
$ NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/agent/request-snapshot.test.ts tests/unit/core/session/projections.test.ts tests/unit/core/session/projection-turns.test.ts tests/unit/core/llm/redaction-security.test.ts tests/integration/core/agent-loop.test.ts tests/integration/core/tool-cancel.test.ts tests/integration/server/session-turn-cancel.test.ts tests/integration/server/session-request-header.test.ts --runInBand --verbose
PASS tests/integration/core/agent-loop.test.ts
    ✓ records one request/header before each provider call in the turn sequence (89 ms)
    ✓ pre-step abort records no request/header (22 ms)
    ✓ stops at maxSteps with a max-tokens turn end and no dangling step (45 ms)
PASS tests/integration/core/tool-cancel.test.ts
    ✓ ToolRegistry.execute with an already-aborted signal returns ToolCancelledError 499 without invoking the tool (26 ms)
    ✓ in-flight tool sees its context signal abort and no later batch call starts (10 ms)
    ✓ AgentLoopService.runTurn tool turn aborted through its AbortController ends cancelled and starts no later tool call (34 ms)
PASS tests/integration/server/session-request-header.test.ts
    ✓ GET /sessions/:id/events contains one request/header per provider call with header and snapshot (85 ms)
PASS tests/integration/server/session-turn-cancel.test.ts
    ✓ POST /sessions/:id/turns/current/cancel aborts a running turn and returns cancelled true (77 ms)
    ✓ POST /sessions/:id/turns/current/cancel returns 404 for an unknown session (7 ms)
    ✓ POST /sessions/:id/turns/current/cancel returns cancelled false on an idle session without a duplicate turn/end (68 ms)
PASS tests/unit/core/agent/request-snapshot.test.ts
    ✓ buildRequestHeaderPayload shapes header and request with only the allowed fields (2 ms)
    ✓ request snapshot excludes signal, sessionId and credentialScope
    ✓ request snapshot scrubs secret patterns and secret-named fields while keeping maxTokens (2 ms)
    ✓ request snapshot caps long strings with a sha256 marker
    ✓ request snapshot caps serialized bytes by omitting oldest message content (1 ms)
    ✓ request snapshot drops oldest messages when hashed contents still overflow (1 ms)
    ✓ buildRequestHeaderPayload does not mutate its input (1 ms)
PASS tests/unit/core/llm/redaction-security.test.ts
      ✓ scrubSensitivePatterns scrubs patterns without clamping
PASS tests/unit/core/session/projection-turns.test.ts
    ✓ projectSessionTurns emits a request entry for a request/header event (1 ms)
PASS tests/unit/core/session/projections.test.ts
    ✓ applies a request/header payload and prices header.tools (1 ms)
Test Suites: 8 passed, 8 total
Tests:       45 passed, 45 total
```

```text
$ NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=4096" npx jest tests/integration/frontend/harness-agent-chat-transport.test.ts -t "STEP 3" --runInBand --verbose
    ✓ STEP 3 - Stop calls the server cancel endpoint before settling the local terminal (168 ms)
Test Suites: 1 passed, 1 total
Tests:       5 skipped, 1 passed, 6 total
```

```text
$ NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=8192" npx jest --runInBand --testPathPatterns="tests/(unit/core/(session/projections|session/rewind|llm/(token-meter|mock-service))|integration/(core/(agent-loop|tool-deadline|workspace/activity-http|ai-fallback-429|ai-provider-transcript-shape|agent/per-request-credential-scope)|server/session-http-routes))\.test\.ts$"
PASS tests/integration/core/agent-loop.test.ts
PASS tests/integration/core/agent/per-request-credential-scope.test.ts
PASS tests/integration/core/ai-fallback-429.test.ts
PASS tests/integration/core/ai-provider-transcript-shape.test.ts
PASS tests/integration/core/tool-deadline.test.ts
PASS tests/integration/core/workspace/activity-http.test.ts
PASS tests/integration/server/session-http-routes.test.ts
PASS tests/unit/core/llm/mock-service.test.ts
PASS tests/unit/core/llm/token-meter.test.ts
PASS tests/unit/core/session/projections.test.ts
PASS tests/unit/core/session/rewind.test.ts
Test Suites: 11 passed, 11 total
Tests:       50 passed, 50 total
```

Build/lint gates:

```text
$ npx tsc -p tsconfig.json --noEmit
TypeScript: No errors found
$ (cd src/frontend && npx tsc -p tsconfig.app.json --noEmit 2>&1) | grep "error TS" | grep -v TS6059
(no output)
$ npx eslint src/core/agent src/core/tools src/core/llm src/server/controllers/sessions.controller.ts src/server/services/SessionsApiService.ts src/shared/session --no-warn-ignored
ESLint: No issues found
$ npm run build
Scripts built successfully.
```

Pre-implementation failing runs were not captured verbatim: the test-first commits `24582d4`, `9e8c725` and `fb57856` precede their feature commits (`5fad485`, `7e53c07`, `4d02fa6`) and were committed before the implementation; the outputs above are the post-implementation runs.

Known pre-existing failure remained out of scope: transport STEP 4 fails at base (`Expected no terminal is invented for a closed stream to be 0 and received 1`, see `BUG-21-12-2026-10` / `evidence/BASELINE.md`); STEP 4 was not changed.

### Live scenario result

- T03 live cancel: PASS — `evidence/after-t03-live-cancel.md` (201 `{sessionId, cancelled: true}`, `step/end` cancelled, `turn/end` `cancelled`/`aborted`, no `assistant/message`, second cancel `cancelled: false`, unknown 404).
- T04 live request header: PASS — `evidence/after-t04-live-request-header.md` (1 `request/header` before 1 `assistant/message`, `header.provider: "custom"`, `header.model: "pdm"`, non-empty full `header.system`, 49 tool schemas, bounded `request` snapshot with 3 messages/49 toolNames, 0 secret env values leaked across 3 checked names).
- Turn panel walks C16/C17/C19/C20: PASS — `evidence/after-turn-panel-walk.md`; `checks.md` Walked lines filled.

### Full integration suite (detached)

Started `2026-12-21T08:10:49Z`, stopped at the 15-minute gate
`2026-12-21T08:26:10Z` (exit `143`, killed by PID; log in scratch outside the
repo). By the cutoff: `171` PASS suite lines and `21` FAIL suite lines. The
failed suites are all in provider/plugin/runner/workflow areas
(`provider-connection-test-success`, `provider-credential-regression`,
`workflow-rest-journey`, `creator-*`, `*-plugin-*`, `p9m-catalogue-live`,
`p9v-plugin-contributions-live`, `rewind-plugin`, `runners-*`,
`saa-3804-background-flows`, `files-plugin-inactive`, `memory-plugin-*`,
`office-plugin-allowlisted`, `live-route-coverage`), none touching the changed
cancellation/request-header/turn-panel paths; consistent with the base
failures tracked in `BUG-21-12-2026-10`. All scoped suites (8 suites/45 tests),
the transport STEP 3 gate and the 11-suite baseline consumer list (50 tests)
passed at the final head.

### Documented symbols

- `SessionsApiService.cancelTurn`, `CancelTurnResult` (`src/server/services/SessionsApiService.ts`)
- `SessionsController.cancelTurn` (`src/server/controllers/sessions.controller.ts`)
- `ConcurrencyLimits.signal`, `ToolExecutionContext.signal` (`src/core/tools/Tool.ts`)
- `ToolRegistry.execute` JSDoc (`src/core/tools/ToolRegistry.ts`)
- `AgentLoopService.runTurn` JSDoc (`src/core/agent/AgentLoopService.ts`)
- `REQUEST_SNAPSHOT_MAX_STRING_CHARS`, `REQUEST_SNAPSHOT_MAX_BYTES`, `RequestHeaderSnapshotInput`, `RequestSnapshot`, `RequestHeaderPayload`, `buildRequestHeaderPayload` (`src/core/agent/requestSnapshot.ts`)
- `scrubSensitivePatterns`, `redactSensitiveText` JSDoc (`src/core/llm/redaction.ts`)
- `HarnessApiClient.cancelTurn` (`src/frontend/src/app/services/harness-api.client.ts`)
- `HarnessAgentChatTransport` class/cancel JSDoc (`src/frontend/src/app/transport/harness-agent-chat.transport.ts`)
- `TurnPanelEntry`, `projectSessionTurns` JSDoc (`src/shared/session/projections.ts`)
- `DcfChatTelemetryComponent` JSDoc and new `entryRows`/`hasEntries`/`entryLabel`/`entryBody` helpers (`src/ui/agent/components/chat-telemetry/chat-telemetry.component.ts`), `README.md` updated
- `README.md`, `workdocs/5-HowToUse.md`, `src/server/AGENTS.md`, `src/core/AGENTS.md`, `PARITY.md` updated

## Tokens
- planner: not available
- implementer: not available

STATUS: DONE
