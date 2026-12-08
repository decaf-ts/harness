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
