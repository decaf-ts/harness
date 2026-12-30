---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-24"
resolution: "obsolete"
resolution_note: "Checked on 24-12-2026: no caller publishes a plain request any more. The Files tab and the browser write chips, and dictation passes a point, which is consumed."
---

# BUG: an inserted composer text is inserted again when the workspace chat is mounted again

- Date: 23-12-2026
- Found during: voice-4-chat-microphone, lane B
- Status: open

## Symptom

A text published with `DcfHarnessComposerInsertService.insert(text)` (files "Add to chat", browser plugin)
is inserted again each time `HarnessWorkspaceChatComponent` is created.

## Cause

`request` stays set in the root service and a new chat starts with `appliedInsertId = 0`
(`harness-workspace-chat.component.ts`, the insertion effect). Read in the code, not reproduced in a browser.

## Scope

Requests with a point (`insert(text, at)`, dictation) are consumed when applied and do not repeat. The plain
call was left as it was: the step's plan says it keeps its present behaviour.

## Suggested fix

Set `request` to `null` after applying any request.
