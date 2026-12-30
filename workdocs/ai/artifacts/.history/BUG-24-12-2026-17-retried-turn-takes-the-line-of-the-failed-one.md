---
author: claude/claude-code
date: 2026-12-24
---
# A retried turn takes the turn line of the failed one

**Symptom.** After Retry of a live failed turn, the turn line under the message can read "Failed" with the details of the first attempt, although the second one answered. Found by reading the code, not reproduced in a browser. No failure card is drawn: that one matches by id.

**Where.** `turnTelemetryByMessage` in `src/ui/harness/workspaces/workspace-turn-state.ts`; called by `turnByMessage` in `plugins/chat/src/ui/components/chat/chat.component.ts`.

**Cause.** Retry replaces the user message, so the `inputId` of the failed turn matches no message on the screen. The function then falls back to the text of the input, which is the same, and gives the failed turn to the new message. The new turn comes later and finds that message taken. The live message carries its server id in `durableId`, which the caller does not pass.

**Fix.** Pass `durableId ?? id` as the identity, and match every turn by `inputId` before any fallback by text.

**Check.** A spec with a failed turn `u1`, a completed turn `u2`, and one user message with `durableId: "u2"` and the same text: the line reads "Completed". `TurnTelemetryView.error` in the same file is also read by nothing now and can go.

## Resolution (2026-12-24)

Fixed in `cd4f7dd4`, checked by specs and not looked at in a browser. The caller passes `durableId`, and a message whose turn is known, or known to be another, is never given away by its text. `TurnTelemetryView.error` is still there, read by nothing. Until the server id of the retried message arrives, the line can still show the failed attempt.
