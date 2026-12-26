---
author: claude/claude-code
date: 2026-12-24
---
# An opened running session never follows its turn, so answers and tool results wait for a reopen

**Symptom.** In `Pages/Workspace`, the "Waiting for permission" session opens with two pending approvals and a question. After Allow, the pending `shell` tool row stays "Running"; after the last answer, nothing new appears in the conversation until the session is opened again (or the page is reloaded). The mock has already written the `tool/result` and closing `turn/end` events and broadcasts them on the session stream.

**Where.** `src/ui/harness/workspaces/workspace.service.ts`: `openSessionInternal` (lines 1304-1328) calls `loadTranscript(sessionId)` (lines 1613-1632) once, which reads `/sessions/:id/events` and assigns `sdk.messages` once (lines 1623-1625). No stream is subscribed at open: `startEventStream` is called only by `followGenuiAction` (`workspace.service.ts:777-808`, after a GenUI action is accepted) and by `HarnessAgentChatTransport.send` (`src/frontend/src/app/transport/harness-agent-chat.transport.ts:87-96`, a new turn sent from this page). Pending interactions are only polled: `refreshPendingApprovals` (`workspace.service.ts:555-602`) and `scheduleApprovalRefresh` (`workspace.service.ts:680-693`); `answerApproval` (`workspace.service.ts:712-745`) and `answerQuestion` (`workspace.service.ts:756-766`) update the pending lists and refresh the pending poll, without reading history or opening a stream. `restoreSessionHistory` (`src/ui/harness/workspaces/harness-session-transcript.ts:289-311`) was written for an unfinished turn but is never imported or called (`grep -rn restoreSessionHistory src plugins` returns only its definition). The server side already offers the cold-read-then-live stream: `SseBridgeService.sessionStream` (`src/backend/server/events/sse.ts:159-241`) replays durable events on a cold `/events/stream?sessionId=` open and follows live traffic; `HarnessApiClient.startEventStream` (`src/frontend/src/app/services/harness-api.client.ts:2654-2683`) and `openSessionStream` (lines 2739-2780) exist, and `HarnessClientCoreService.openSessionStream` (`src/frontend/src/app/services/harness-client-core.service.ts:76-85`) wraps it with no caller.

**Cause.** A session opened from the sidebar is treated as finished: the transcript is read once and never updated. The initial transcript marks every `tool-call` part `state: "input-available"` (`harness-session-transcript.ts:148-158`), which `agentChatMessagesFromUI`/`projectToolPart` map to `status: "running"` (`plugins/chat/src/ui/services/AgentChatService.ts:389-407,537-563`) and `toolPartState` keeps as `input-available` (`plugins/chat/src/ui/components/message/message.component.ts:450-460`); only a `tool/result` event flips it (`harness-session-transcript.ts:120-127`). Because no stream follows the opened session, that `tool/result` (or the final `assistant/message` / `turn/end`) never reaches the screen. In a normal live send the transport stream is open and updates arrive; an opened session that is already running in another tab, or is waiting for an approval, gets nothing.

**Check.** Open a session whose last turn has no `turn/end` and has pending approvals/questions, Allow it, and confirm the tool row changes from Running to Done and the final answer appears without reopening the session. The same must happen for a turn failed or finished in another tab while the session is open.

## Resolution (2026-12-24, commits `be8318e1`, `a85e9821`, `6337dab0`, `555a095e`)

`GET /sessions/:id` tells `running` (a turn runs in this server) and `pendingMessages` (accepted messages whose turn has
not settled). Opening a session, `WorkspaceService` follows the open turn only when it runs, or waits for the turn of an
accepted message, through the same chat run as a message sent from the page: `AgentChatService.replay` and
`HarnessAgentChatTransport.replay` fold the turn from its `turn/start` and go on with `GET /sessions/:id/stream` until
`turn/end`. After any turn the page asks again and shows the next one the server has. Leaving the session closes the stream
and cancels nothing. An open turn that does not run is shown as interrupted, opens no stream and frees the queue; the same
happens when the stream comes back to a server that does not run it. A turn copied by a fork ends at `session/end-seed`.

Left out:

- A turn that starts in another tab (or by auto-resume) after the session was opened with nothing running or
  waiting: the page still has no global session stream and `WorkspaceService` does not react to the
  `session-turn` notice added in `aae58bf4`; tracked in
  `BUG-25-12-2026-02-a-turn-started-in-another-tab-does-not-s.md`.
- Text of a step that began before the session was opened: the deltas are not durable, so it comes whole at its end.
- Stop on a turn that did not come through `POST /messages`: BUG-24-12-2026-20.
- A message accepted by the server is not on screen until its turn begins: no route returns its text.
