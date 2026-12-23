---
author: claude/opus-5.6
session: subagent (reviewer of 3ad52bd6)
date: 2026-12-23
resolved_by: "claude/sonnet-5.6"
resolved_session: "5aeeac65-subagent"
resolved_at: "2026-12-23"
resolution: "obsolete"
resolution_note: "stop/finishByLimit recording path removed by voice step 4 (c2a9359c)"
---

# A transcription left over from before the voice plugin went off ends the state of a new recording

## Found while

Reviewing `3ad52bd6` (`workdocs/ai/tasks/voice-mic-disabled`). The commit before it has the same defect.

## Symptom and evidence

`stop()` and `finishByLimit()` of `plugins/voice/src/backend/services/VoiceService.ts` do not check `lifecycle` after
`await engine.stop(...)`. Turn the plugin off while a text is being transcribed, turn it on again and start a recording:
when the old transcription lands, the service sets `phase` to `idle`. Probe E of
`workdocs/ai/tasks/voice-mic-disabled/evidence/review-head-probes.txt` printed
`E phase after the old stop landed: idle`; the expected phase is `recording`.

By reading the code: `recordingId` is lost too, so the stop is refused, the cancel does nothing and the limit timer
returns early, with the microphone still open. An old limit end can also leave its text pending after the plugin went off.

## Suggested fix

Keep `this.lifecycle` before the await and publish nothing when it changed, as `start()` does. Step 4 of
`workdocs/ai/specs/VOICE-ROADMAP.md` removes this recording path; close this file with it if the fix is not made first.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change.
