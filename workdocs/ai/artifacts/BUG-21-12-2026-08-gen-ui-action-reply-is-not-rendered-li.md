---
author: claude/opus-5.5
session: not available
date: 2026-12-21
---

# BUG: gen-ui action reply is not rendered live in the workspace chat

## Found while

Implementer run of the gen-ui task (`BUG-21-12-2026-02` + `BUG-21-12-2026-01`), worktree branch
`task/genui-2f58d598`, 2026-12-21: real-model run in the workspace chat (`custom` provider, model
`pdm`). Clicking a gen-ui button sent the action to the API (`201 Created`) and the server turn
completed, but the reply never appeared in the live transcript.

## Symptom

After clicking "Pick A" in a gen-ui block the provenance box shows `Sent to the model`, the server
appends the `[genui-action]` turn and the model answers (durable session log has the assistant
message), but the conversation does not render the new user/assistant messages until a reload/open
of the session.

## Evidence

- `workdocs/ai/tasks/BUG-21-12-2026-02-chat-renders-gen-ui-from-the-stale-libra/evidence/after-model-turns.txt`
  records the event log (`genui/action` -> `turn/start` -> `user/message [genui-action]` ->
  `assistant/message "Picked A. Alpha → 1."` -> `turn/end`) for session
  `agent-chat-1797816629939-1` and `2c23862c-9358-4e79-96ee-5e508888f0e8`.
- The browser session stream `GET /events/stream?sessionId=...` ended at the first `turn/end`
  (duration 4918 ms) and no new stream opened after `POST /genui/actions` answered
  `{"accepted":true,...}`; the DOM log stayed at the provenance box 20+ seconds after the action.
- `src/ui/gen-ui/genui-action.service.ts` (`relay`) only posts and updates provenance; it does not
  signal the chat transport/host that a server-enqueued turn started.

## Suggested fix

Have the GenUI action host re-subscribe to the session stream (or reload the transcript) when
`/genui/actions` accepts an action, or keep the chat SSE stream open across turns, so the
action-triggered user/assistant messages render live. Prove it in the browser: click an action in a
real-model reply, see the model reply appear without reload.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
