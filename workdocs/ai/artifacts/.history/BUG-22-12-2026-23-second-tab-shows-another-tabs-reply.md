---
author: claude/sonnet-5.6
session: not available
date: 2026-12-21
---

# A message sent while another tab's turn runs shows that tab's reply

## Found while

Review of `BUG-22-12-2026-06`, live run with two tabs on one session. Present before that fix
(the transport stream filter is unchanged).

## Symptom

1. Open the same session in tabs A and B. In A, send a message with a long reply.
2. While it streams, send "mine" in B.
3. B shows A's reply under "mine", and B's run ends when A's turn ends. B never gets the reply to "mine".
4. In B, **Roll back to here** on the previous reply answers 409, because "mine" has no durable id.

## Cause

`/events/stream?sessionId=` carries every turn of the session, and `HarnessAgentChatTransport.send`
folds and terminates on the first turn it sees, not on the turn of the message it sent
(`src/frontend/src/app/transport/harness-agent-chat.transport.ts`).

## Proof

`workdocs/ai/tasks/BUG-22-12-2026-06-fork-and-rollback-fail-on-a-live-message/evidence/review-head-hostile.txt`, `## busyBack`.

## Resolution

Resolved 2026-12-22: the POST returns `messageId` and the transport folds only from the `turn/start` with that `inputId`; transport test STEP 8 and a two-tab browser run. Cross-tab Stop is `BUG-22-12-2026-42`.
