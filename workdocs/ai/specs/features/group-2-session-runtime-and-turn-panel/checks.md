# Group 2 - Session turn cancel, request header log and turn panel completion checks

Build: `npx tsc -p tsconfig.json --noEmit`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`; `npx eslint src/core/agent src/core/tools src/core/llm src/server/controllers/sessions.controller.ts src/server/services/SessionsApiService.ts src/shared/session --no-warn-ignored`
Run unit: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/agent/request-snapshot.test.ts tests/unit/core/session/projections.test.ts tests/unit/core/session/projection-turns.test.ts tests/unit/core/llm/redaction-security.test.ts tests/integration/core/agent-loop.test.ts tests/integration/core/tool-cancel.test.ts tests/integration/server/session-turn-cancel.test.ts tests/integration/server/session-request-header.test.ts --verbose`
Run transport: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=4096" npx jest tests/integration/frontend/harness-agent-chat-transport.test.ts -t "STEP 3" --verbose`
Plan: `workdocs/ai/specs/features/group-2-session-runtime-and-turn-panel/plan.md`

The frontend `*.spec.ts` runner is red at base (`BUG-17-12-2026-05`, `BUG-20-12-2026-04`); the panel
proofs are browser walks against the booted worktree app plus Jest tests under `tests/unit`. Lint of
`src/ui/agent/components/chat-telemetry` carries the pre-existing `@angular-eslint/no-output-native`
rule-definition error at `chat-telemetry.component.ts:62`; the Build line excludes that component.
The transport suite STEP 4 fails at base (`Expected no terminal is invented for a closed stream to be 0 and received 1`);
`Run transport` filters to STEP 3, so the known base failure stays out of the gate.

20 checks in 3 slices · 3 one-way doors · 0 open, of which 0 block

## Checks

### S1 - Cancel a running session turn and its tools

**C1** - `POST /sessions/:id/turns/current/cancel` aborts a running turn and returns `201` `{ sessionId, cancelled: true }` (AC 1)
Proof: run unit | ✓ POST /sessions/:id/turns/current/cancel aborts a running turn and returns cancelled true

**C2** - The cancel endpoint returns `404` for an unknown session and persists nothing (AC 2)
Proof: run unit | ✓ POST /sessions/:id/turns/current/cancel returns 404 for an unknown session

**C3** - The cancel endpoint returns `201` `{ sessionId, cancelled: false }` on an idle session without a second `turn/end` (AC 3)
Proof: run unit | ✓ POST /sessions/:id/turns/current/cancel returns cancelled false on an idle session without a duplicate turn/end

**C4** - A cancelled turn ends with `step/end` `cancelled: true`, `turn/end` `status: "cancelled"`, `finishReason: "aborted"` and no assistant message after cancel (AC 4)
Proof: run unit | ✓ cancelled turn ends with step/end cancelled, turn/end cancelled aborted and no assistant message

**C5** - An already-aborted tool signal returns `ToolCancelledError` 499 without invoking the tool body and still appends `tool/result` (AC 5)
Proof: run unit | ✓ ToolRegistry.execute with an already-aborted signal returns ToolCancelledError 499 without invoking the tool

**C6** - An in-flight tool sees `ToolExecutionContext.signal` abort and no later tool call of the batch starts (AC 6)
Proof: run unit | ✓ in-flight tool sees its context signal abort and no later batch call starts

**C7** - Transport Stop posts `/sessions/:id/turns/current/cancel` before aborting the SSE controller and still settles the local `workflow.cancelled` terminal when the POST fails (AC 7)
Proof: run transport | ✓ STEP 3 - Stop calls the server cancel endpoint before settling the local terminal

**C8** - A real-model running turn cancelled through the endpoint ends `cancelled` in the live stream and durable log with no further provider output (AC 8)
Proof: walk - boot the worktree server on a free loopback port with `PERSISTENCE__ADAPTER=ram`, isolated `HARNESS__HOME`, the real `custom` provider env loaded into the API process only (model `pdm`, key never printed), create a session, POST a message, while the turn runs POST `/sessions/<id>/turns/current/cancel` with `{"reason":"live stop"}`, read the response (201, `cancelled: true`), `GET /sessions/<id>/events` and the SSE stream (step/end cancelled, turn/end cancelled/aborted, no assistant/message after cancel); second cancel returns `cancelled: false`; unknown id returns 404; save AFTER text evidence under `<spec>/evidence/`

### S2 - Record tool schemas and the final request

**C9** - `AgentLoopService` records one `request/header` before each provider call (including each routing selection) and none on the pre-step abort path (AC 9)
Proof: run unit | ✓ records one request/header before each provider call in the turn sequence
Proof: run unit | ✓ pre-step abort records no request/header

**C10** - The `request/header` `header` carries provider, model, system, tools and `prefix` only when true, satisfying `TokenMeterRequestHeader` (AC 10)
Proof: run unit | ✓ buildRequestHeaderPayload shapes header and request with only the allowed fields

**C11** - The `request` snapshot carries only the whitelisted fields and never `signal`, `sessionId` or `credentialScope` (AC 11)
Proof: run unit | ✓ request snapshot excludes signal, sessionId and credentialScope

**C12** - Secret patterns and secret-named object fields are redacted while `maxTokens` is preserved (AC 12)
Proof: run unit | ✓ request snapshot scrubs secret patterns and secret-named fields while keeping maxTokens
Proof: run unit | ✓ scrubSensitivePatterns scrubs patterns without clamping

**C13** - Long strings are capped at 4096 chars with a sha256 marker, the serialized snapshot is capped at 32768 bytes by omitting oldest message content/dropping oldest messages with `truncated`/`omittedMessages`, and the input is not mutated (AC 13)
Proof: run unit | ✓ request snapshot caps long strings with a sha256 marker
Proof: run unit | ✓ request snapshot caps serialized bytes by omitting oldest message content
Proof: run unit | ✓ buildRequestHeaderPayload does not mutate its input

**C14** - `SessionProjectionFold` applies a `request/header` payload and `measure()` prices `header.tools` (AC 14)
Proof: run unit | ✓ applies a request/header payload and prices header.tools

**C15** - A booted server turn's `GET /sessions/:id/events` contains one `request/header` per provider call with header and bounded request snapshot (AC 15)
Proof: run unit | ✓ GET /sessions/:id/events contains one request/header per provider call with header and snapshot

### S3 - Turn panel completion

**C16** - The turn panel lists injected context, Input, Thinking, Usage and Request rows in log order, each expanding to a monospace scrollable body (AC 16)
Proof: walk - on a real-model turn with reasoning, tool usage and a recorded `request/header`, open the timer panel: read the row kinds/titles in DOM order (Injected context group, Input, Thinking, Usage, Request), expand each non-context row and read its body header/pre text; record the titles, order and body starts
  **Walked:** 2026-12-21 real-model turn (model `pdm`, custom provider) in the worktree app: panel DOM order `Injected context` group (count 11: runtime-context x6, AGENTS.md, runtime-context x2, time-context, latest-reminder), `Input`, `Request`, `Thinking`, `Request`, `Thinking`, `Usage`; each non-context row expanded to a focusable scrollable `PRE` body (headers Input/Request/Thinking/Request/Thinking/Usage; starts recorded in `evidence/after-turn-panel-walk.md`).

**C17** - The Request row body shows provider/model, tool schema names and the bounded request snapshot text; tool rows stay inline in the assistant message and are not duplicated in the panel (AC 17)
Proof: walk - open the Request row of a real-model turn: read the provider/model (`custom`/`pdm`), the tool names and the snapshot text start; count tool rows inside the panel (0) and inside the assistant message (>=1); record them
  **Walked:** 2026-12-21 Request row body header `Request`; parsed `header.provider: "custom"`, `header.model: "pdm"`, `header.tools: 49` schemas (e.g. apply_patch, ask_user, bash_persistent, compact, create_goal), request snapshot `model: "pdm"`, `system` length 4193, `messages: 3`, `toolNames: 49`, `truncated: true`; tool rows in panel `0`; assistant message inline group `Ran 2 tool calls` expanded to 2 `ngx-decaf-chat-tool` rows (`Read hello.txt`, `skill genui`).

**C18** - `projectSessionTurns` emits one `request` entry for a `request/header` event and none without it (AC 18)
Proof: run unit | ✓ projectSessionTurns emits a request entry for a request/header event

**C19** - A turn with no panel entries renders the timer label with no chevron and no `aria-expanded`/`aria-controls` trigger (AC 19)
Proof: walk - set a completed turn with `entries: []` on the `ngx-decaf-chat-telemetry` component (or seed a log producing no entries): read the label, chevron count and `aria-expanded`/`aria-controls` attributes; record them
  **Walked:** 2026-12-21 mounted `ngx-decaf-chat-telemetry` in the walk app with turn `{status: "completed", startedAt: now-2000, durationMs: 2000, entries: []}` set through the Angular dev-mode component handle; trigger click read label `Completed in 2s`, chevron count `0`, `aria-expanded` absent, `aria-controls` absent, panel stays closed.

**C20** - Live and reopened panels show the same Input, Thinking, Usage, Request and injected-context rows for the same turn (AC 20)
Proof: walk - record the live panel row titles/order and timer label for a real-model turn, reload the session URL, open the same turn panel and read the same values; record both lists and the label delta
  **Walked:** 2026-12-21 live panel: label `Completed in 2s`, Injected context count 11 (same 11 injection rows), entry rows `Input, Request, Thinking, Request, Thinking, Usage`; after reloading the same session URL and opening the panel: label `Completed in 2s`, Injected context count 11 with the same injection rows, same 6 entry rows in the same order; label delta `0s`.

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| cancel route statuses (2) | `201` C1, C3, C4 · `404` C2 | - |
| cancel endpoint responses (3) | running C1, C4 · idle C3 · unknown C2 | - |
| tool cancel cases (2) | already aborted C5 · in-flight and later batch call C6 | - |
| request snapshot whitelist (12) | table-driven over all 12 allowed options C11 | - |
| request snapshot exclusions (3) | `signal` C11 · `sessionId` C11 · `credentialScope` C11 | - |
| redaction patterns (4) | `Bearer` C12 · `sk-` C12 · `api_key=` C12 · URL userinfo/query C12 | - |
| snapshot bounds (4) | 4096-char string cap C13 · 32768-byte oldest content hash C13 · oldest message drop C13 · input unmutated C13 | - |
| panel rows (5) | injected context C16, C20 · Input C16, C20 · Thinking C16, C20 · Usage C16, C20 · Request C17, C18, C20 | - |
| one-way doors (3) | cancel route C1, C2, C3 · `request/header` payload C10, C11, C15 · tool signal C5, C6 | - |

## Swept

- validation: C1, C2, C12
- failure modes: C7, C8, C13
- idempotency: C3, C9
- authorization: existing - session routes use the existing host/auth guard
- concurrency: C4, C6, C8
- data lifecycle: C14, C15, C18, C20
- dependency failure: C7
- state transitions: C4, C8, C19
- observability: C15, C18

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none yet
- **Abandoned:** none
- **Walked:** C16, C17, C19, C20 on 2026-12-21 (real-model turn `pdm` in the worktree app; see `evidence/after-turn-panel-walk.md`)
