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

## Review

Reviewer: clean context, head of the task `863f268`, run on a scratch copy; API from the main checkout `lib/` build
(these commits do not touch `src/server` or `src/core`; uncommitted files there belong to other tasks).

### Proofs

- Frontend specs 63 passed; transport test 7 passed; `tsc` root exit 0; app `tsc` 0 non-TS6059 errors; ESLint exit 0.
- Red on `5a00530` (4 specs and STEP 7 fail) and on `7d21241` (stopped fork spec fails); green at the head.
- `repro.cjs` and `stopped-failed.cjs`: all correct (`evidence/review-head-repro.txt`, `review-head-stopped-failed.txt`).
- Hostile runs correct: four rollbacks in a row, same text three times, tool turn (two steps), stop in step 2,
  stop and resend of the same text, queued message, two idle tabs forking (`evidence/review-head-hostile.txt`).
- Fix matches `## Decision`: ids from `session/event` frames, message id unchanged, optional type fields only.
- Scripts: the "critical" hits of `pr_analyzer` are all in files of other tasks inside the range; none in these commits.
  No sensitive data in the diff. Documentation is current; no doc fix.

### Refusing finding

**Major. Live "Roll back to here" cuts at the wrong message when the server log holds a turn the screen does not.**
`rollbackTargets` (`harness-workspace-chat.component.ts`) takes the next user message **on screen** and sends its
durable id; the next user message **in the log** can be an earlier one. The base answered 409 here, so the change
newly reaches it. Two ordinary paths (`evidence/review-head-rollback-vs-reload.txt`):

1. One tab: `f1`, a failed turn, **Retry**, `f3`, then roll back on the `f1` reply.
   - Command: `node evidence/review-head-hostile.cjs retryCompare` (stub `review-head-stub.cjs`).
   - Output (live): child `["f1","Reply: f1","fail f","<503 error>"]`, id seq 21.
   - Required (same click after a reload): child `["f1","Reply: f1"]`, id seq 13.
2. Two tabs: A sends `a1`, B sends `b2`, A sends `a4`; A rolls back on the `a1` reply.
   - Command: `node evidence/review-head-hostile.cjs staleTabCompare`.
   - Output (live): child `["a1","Reply: a1","b2","Reply: b2"]`, id of `a4`.
   - Required (after a reload): child `["a1","Reply: a1"]`, id of `b2`.

Client-only direction: at click time, read the session events and retract the first `user/message` after the
reply's durable event; no change in `src/server` or `src/core`. Add a regression for both paths.
(The committed `retryCompare` runs only the reloaded pass, `for (const reload of [true])`; the live pass is the second
block of the evidence file.)

### Notes

- Flagged decision 1 (fork of a stopped reply copies up to that turn): sound, verified live.
- Flagged decision 2 (user id only from a stored message with the same text): sound; in the busy two-tab case it
  fails with a visible 409 and does not take the other tab's id.
- Flagged decision 3 (three agent specs added to the runner): sound.
- Filed, present before this fix: `BUG-22-12-2026-23-second-tab-shows-another-tabs-reply.md`.
- Implementer token report: `not available` (stated).

DECISION FLAGGED FOR REVIEW: verdict written in this section as `REVIEWER-PROMPT.md` asks vs only in the reviewer
message, since the reviewer role limits writes to evidence and documentation.

Reviewer tokens: not available.

CHANGES REQUESTED

## Fix round 1

**Finding (Major):** a live roll back cut at the wrong message when the session log holds a turn that the screen does not
show. The cause: `rollbackTargets` sent the id of the next user message **on screen**.

**Revised decision:** Roll back now names the *reply to keep*, as Fork does, and `WorkspaceService.rollbackToMessage`
reads the session log at click time (`GET /sessions/:id/events`, already used by the client) and retracts the first
`user/message` stored after it (`nextUserMessageId`, `harness-session-transcript.ts`). The screen only decides whether
the button is enabled. No change in `src/server` or `src/core`.

**Does Fork have the same weakness? No.** It sends the id of the reply itself, never of a neighbour, and the server cuts
at the end of that turn. For a stopped reply it sends the stored id of the user message that opened the turn. The live
comparison below covers both cases.

| Commit | Content |
| --- | --- |
| `866808d` | failing specs: Retry, another tab, stopped reply, reply unknown to the log |
| `baf5152` | fix, specs, chat README |
| `989137d` | message for a reply that the log does not hold (en, pt) |

Before (`866808d`): 4 failed, 66 passed. After (`baf5152`): 70 passed (chat component, `workspace.service`, agent
service, adapter and chunk specs). ESLint on the changed files: exit 0. Frontend app typecheck: 0 non-TS6059 errors.

**Live** (`evidence/round1-compare.cjs`, output in `.txt`; each case once live and once after a reload):

```
SAME: failed turn + Retry, roll back on the f1 reply            ["f1","Reply: f1"], retracts seq 13
SAME: turn from another tab, roll back on the a1 reply          ["a1","Reply: a1"], retracts seq 13
SAME: failed turn + Retry, fork the f1 reply
SAME: failed turn + Retry, fork the last reply
SAME: turn from another tab, fork the a1 reply
SAME: turn from another tab, fork the last reply
stopped reply + turn from another tab, roll back on it / fork it: ["s1","Reply: s1","slow s"]
```

The reviewer's other roll back scenarios were run again: `evidence/round1-hostile.txt`.

The client was served from a scratch copy of `baf5152` plus the `en.json` of `989137d`, because the branch head did not
compile at that moment: `b9358be` (another task) moved `harness-workspace-files-tab` and `public-api.ts` still pointed
to the old folder. The API ran from the main checkout.

DECISION FLAGGED FOR REVIEW: a roll back on a reply that the log does not hold shows an error and does nothing vs falling back to the next user message on screen — the fallback is the guess that caused this finding.

Documented symbols of this round: `nextUserMessageId`, `WorkspaceService.rollbackToMessage`,
`HarnessWorkspaceChatComponent.rollbackTargets`, `handleRollback`, `durableIdOf`.

Tokens of this round: not available.
