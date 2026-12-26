---
author: claude/claude-code
date: 2026-12-24
---
# A failed turn is announced twice, each announcement with its own Retry

**Symptom.** The "With problems" session (and any turn that ends in error) shows two failure blocks for one failed turn: "The agent ran into a problem" from the chat transcript and "The turn failed" from the turn telemetry, each with a Retry button.

**Where.** `plugins/chat/src/ui/components/chat/chat.component.html`: the transcript error block `workspace-error-turn` (lines 28-46) and the turn telemetry `<ngx-decaf-harness-chat-telemetry variant="turn" [turn]="turn">` (lines 140-146). `plugins/chat/src/ui/components/telemetry/telemetry.component.html` renders the second failure card `turn-error` (lines 22-48).

**Cause.** One durable `turn/end` event with `status: "failed"` drives both surfaces:

1. `sessionTranscript` (`src/ui/harness/workspaces/harness-session-transcript.ts:108-119`) pushes a `data-error` assistant message when `status === "error" || status === "failed"`. `agentChatMessagesFromUI` (`plugins/chat/src/ui/services/AgentChatService.ts:389-407`) turns that message into role `error`, and `chat.component.html:28-46` draws `workspace-error-turn` with `harness.workspace.chat.error.title` ("The agent ran into a problem") and `workspace-error-retry`.
2. `projectSessionTurns` (`src/shared/session/projections.ts:1316-1335`) maps the same `turn/end` to `turn.status = "failed"` and copies `payload.error`; `turnTelemetryByMessage` (`src/ui/harness/workspaces/workspace-turn-state.ts:110-170`) attaches that turn to the opening user message; `chat.component.html:140-146` renders the telemetry component, which draws `turn-error` with `harness.workspace.turn.error_title` ("The turn failed") and `turn-retry`.

The real loop writes one failed `turn/end` (`src/backend/core/agent/AgentLoopService.ts:1159-1179`), so one real failure also reaches both surfaces. The fixture writes that same single failed `turn/end` (none is added by the mock).

**Check.** Open the "With problems" session (or fail a turn in the real app) and expect one failure message with one Retry. Fix by keeping one surface: either skip the `data-error` transcript row when the failed turn telemetry is drawn for the same `turn/end`, or do not draw the telemetry `turn-error` card when the transcript already shows it.

## Resolution (2026-12-24)

Fixed in `3653d3b4`, checked by specs and not looked at in a browser. The card in the place of the answer (`workspace-error-turn`) is the only one; the telemetry only reads "Failed".

- The rows come from `plugins/chat/src/ui/helpers/failed-turns.ts`. A failure that only the session log knows gets the same card.
- The text and tools of a reply that failed halfway stay on the screen; before, a live failure hid them.
- A turn cancelled by the server no longer draws a failure card.
- Retry repeats the message of its own turn. The last turn is replaced; an older one goes as a new message, so later turns stay.
- One `role="alert"`: the telemetry announces no failure and the top banner does not come back after a command.
- `C15` of `tests/unit/structure/chat-move.test.ts` now leaves out the two hooks of the removed card (`turn-error`, `turn-retry`).

Found on the way: `BUG-24-12-2026-17` (turn line after Retry) and `BUG-24-12-2026-18` (token test).

### After review (`cd4f7dd4`)

- A turn belongs to the message its `inputId` names: a scheduled message in the middle of a turn no longer gives a second card or a wrong Retry. The transcript, the live reply and the followed turn all carry that id.
- A turn the user stopped is marked in the chat, so its unread end no longer turns into a failure card.
- The top banner is hidden only while the card has the same text; a refused Retry shows.
- A turn whose message was never stored has no Retry.
