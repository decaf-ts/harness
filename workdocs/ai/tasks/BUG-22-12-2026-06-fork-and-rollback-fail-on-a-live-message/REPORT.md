# BUG-22-12-2026-06 fork and roll back fail on a live message

**Base commit:** `5836f06`

## Playbook

bug-fix. More than four files, so not `small-fix`. One session did the planner and the implementer steps.

## Hypotheses

- **H1, the live reply has a client id that the server does not know: confirmed.** The fork request sent
  `harness:<session>:<time>:<n>:assistant` and got 400 "has no durable message".
- **H2, the rollback has the same cause: confirmed, with another id.** It names the next *user* message, whose live id is
  the random id of the AI SDK (`hhELpKWg9ZopMvk1`). The server answered 409 "has no completed turn before message".
- **H3, the turn is not stored yet when the user acts: dropped.** The turns had ended, and the same messages work after a
  reload.

## Decision

P2 of `evidence/PROPOSALS.md`: read the durable ids where they already reach the client, the `session/event` frames
that `HarnessAgentChatTransport` receives, and keep them on the message as `durableId`. The message keeps its own id,
so nothing on screen is recreated. No change in `src/server` or `src/core` (owner constraint), and none is needed.

## Complexity

- Score: 5
- Justification: seven client files across the transport and the agent message types; all contract changes are optional
  fields; risk in the live transcript.

## Regression test

required: `harness-agent-chat-transport.test.ts` (ids read from the stream, foreign message ignored), the agent chunk,
adapter and service specs (two turns in a row; completed, stopped and failed runs), and a new
`harness-workspace-chat.component.spec.ts` (ids sent by Fork and Roll back, live and reopened).

## Implementation

- `HarnessTurnFolder`: the durable frame of an assistant message gives its event id to the live one
  (`durableMessageId`). With several steps in a turn, the last one wins.
- `HarnessAgentChatTransport`: the durable `user/message` frame **with the text that was sent** gives the id of the user
  message, through the new optional handler `onUserMessageStored`.
- Agent chat: `durableId` on the message metadata and view; the message id does not change.
- Workspace chat: Fork and Roll back send `durableId`, or the message id for a reopened message. The other uses of the
  message id (edit, vote, remove, copy, navigation) are local and stay on the client id.

| Commit | Content |
| --- | --- |
| `5a00530` | failing tests, optional type fields, runner entries |
| `50d7dd7` | fix |
| `7d21241` | failing test: fork of a stopped reply |
| `1e6ab3a` | fix, README, PARITY |

### Flagged decisions

DECISION FLAGGED FOR REVIEW: Fork on a stopped reply copies up to that turn, without the partial text, vs hiding Fork there — the server never stores the reply of a stopped turn (it is also gone after a reload), so the user message that opened the turn stands for it.

DECISION FLAGGED FOR REVIEW: the id of the user message is taken only from a stored message with the same text vs from the first one in the stream — another client writing to the same session could otherwise make a rollback cut at the wrong message. In that rare case the action still fails with an error until a reload. An id in the answer of `POST /sessions/:id/messages` would remove the case; it is an API change and was not made.

DECISION FLAGGED FOR REVIEW: three agent specs were added to the official runner vs only the new one — they cover the changed files and pass; `AgentChatFakeTransport.spec.ts` and `GraphRunAgentChatTransport.spec.ts` do not compile there (missing test imports) and were left out.

### Gates

| Gate | Result |
| --- | --- |
| Frontend specs (chat component, agent service, adapter, chunks) | 63 passed |
| `harness-agent-chat-transport.test.ts` | 7 passed |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| Frontend app typecheck | 0 non-TS6059 errors |
| ESLint on the changed files of `src/ui` and `tests` | exit 0 |

`src/frontend` was not linted: its nested eslint config crashes (recorded in TICKET-21-12-2026-13).

### Proof

Before (`evidence/before-repro.txt`, the same in 2 runs):

```
fork 400 request {"messageId":"harness:agent-chat-1797904408100-1:1797904412632:3:assistant"}
fork the last live reply: BROKEN, still on the source
rewind 409 request {"retractedUserMessageId":"hhELpKWg9ZopMvk1"}
roll back to the first live reply: BROKEN, still on the source
```

After (`evidence/after-repro.txt`, the same in 2 runs; no reload before the action):

```
fork 200 request {"messageId":"agent-chat-1797904910289-1:27"}
fork the last live reply: OK, on a child with origin "fork" of the source: true
rewind 200 request {"retractedUserMessageId":"user-1797904949005-q0ygtw3g"}
roll back to the first live reply: OK, on a child with origin "rewind" of the source: true
  same transcript after a reload: true
```

Stopped and failed turns between two good ones (`evidence/after-stopped-failed.txt`): roll back before the stopped
turn, fork of the stopped reply and fork of the last reply all answer 200 with the expected transcript.
The live runs for the four actions were made at `50d7dd7`; the stopped and failed runs with the code of `1e6ab3a`.

The screenshots `before-*.png` and `after-*.png` are in `evidence/`, not committed.

### Documented symbols

`AgentChatMessageView.durableId`, `AgentChatUIMessageMetadata.durableId`,
`AgentChatSideChannelHandlers.onUserMessageStored`, `AgentChatTransportHandlers.onUserMessageStored`,
`AgentChatService.setDurableId`, `HarnessTurnFolder.foldFrame`, `HarnessAgentChatTransport`, `storedUserMessageId`,
`HarnessWorkspaceChatComponent.handleFork`, `forkTargetOf`, `rollbackTargets`.

## Tokens

- planner and implementer: not available
