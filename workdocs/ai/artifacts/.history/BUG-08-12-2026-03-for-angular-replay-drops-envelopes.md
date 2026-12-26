---
resolved_by: "claude/neutron"
resolved_session: "3b945dee-72d6-4a26-89a3-9311f08e526f"
resolved_at: "2026-12-25"
resolution: "obsolete"
resolution_note: "Legacy AgentChatLegacyChatTransportAdapter and the former src/client workaround were removed; current HarnessAgentChatTransport.replay (src/frontend/src/app/transport/harness-agent-chat.transport.ts:145) replaces it."
---

# BUG: for-angular `AgentChatComponent.replay` renders nothing for legacy transports

## Symptom
Envelopes emitted by `AgentChatTransport.replay` never reach the transcript.

## Cause
`AgentChatLegacyChatTransportAdapter.openStream` (`@decaf-ts/for-angular/agent`) creates its
chunk producer only after the transport call resolves. Earlier envelopes are dropped.
Live `send` has the same window for frames that arrive before `send` resolves (not reproduced).

## Workaround applied
`src/client/app/transport/harness-session-transcript.ts` writes the transcript into the
TypeScript-private `AgentChatService.chat`. `HarnessAgentChatTransport.replay` stays unused.

## Pending
In for-angular: create the producer before calling the transport, and expose a public way to
load a transcript.
