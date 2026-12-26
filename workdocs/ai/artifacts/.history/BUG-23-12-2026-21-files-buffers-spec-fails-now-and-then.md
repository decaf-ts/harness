---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: the unsaved-text spec of the files plugin fails now and then

- Date: 23-12-2026
- Found during: review of voice-4-chat-microphone
- Status: open

## Symptom

`plugins/files/src/ui/helpers/buffers.spec.ts`, "keeps unsaved text by file and folder, warning before
the page goes only while some is unsaved", failed at line 29 (`addEventListener` not called with
`beforeunload`) in one of four runs of the same frontend selection (voice, workspaces, composer, files
and browser specs). The other three runs passed. The voice steps change no file of `plugins/files`.

## Cause

Not confirmed. The buffers are state of the module, so an unsaved buffer left by another spec in the same
worker would keep the listener already added. Check that first.

## Suggested check

Run the files specs several times with one worker, and compare the order of the files when it fails.
