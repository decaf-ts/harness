---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# TICKET: server endpoint to stop a running session turn

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## What is missing

The chat Stop is client-only: `HarnessAgentChatTransport.cancel`
(`src/frontend/src/app/transport/harness-agent-chat.transport.ts:113-120`) aborts the SSE
controller and settles the run locally with a cancel envelope. The transport JSDoc says so
(`:27-29`: turns are server-serialized and have no out-of-band cancel endpoint yet).
`src/server/controllers/sessions.controller.ts` has no cancel/stop/interrupt route (its `@Post`
routes: `/`, `:id/context`, `:id/settings`, `:id/commands`, `:id/messages`). Cancel exists only for
other run kinds: `agentic.controller.ts:65` (`POST :runId/cancel`) and
`workflows.controller.ts:168` (`POST runs/:runId/cancel`). That the session turn keeps running on
the server after Stop was not observed in this filing (inferred from the code).

## Blocked by its absence

Stop does not stop the model or the tools: tokens and tool side effects continue, and the next
message waits for the serialized turn.

## Suggested start

API. Add `POST /sessions/:id/turns/current/cancel` (or `/interrupt`) that aborts the agent loop's
signal for the running turn and appends a durable `turn/end` with status `cancelled`; the transport
calls it before aborting the stream. Check the agent loop (`src/core/agent/`) for an existing
abort signal first: `AgentLoopService` takes a turn `signal` (`src/core/agent/AgentLoopService.ts:123-126`) and `SessionsApiService` already keeps an abort controller per running turn so rewind can abort it (`src/server/services/SessionsApiService.ts:636`, `:665`).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
