---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-26"
resolution: "obsolete"
---

# TICKET-23-12-2026-21: the FFmpeg install and health row of voice have no capture to serve

Since step 4 of the voice roadmap the server records nothing, so no code of the plugin captures with
FFmpeg. The health row `ffmpeg`, its install plan (`plugins/voice/src/backend/install/ffmpeg.ts`) and
the folder added to `captureEnvironment` (`backend/engines/for-os.ts`) remain. Settings, Voice, Health
still warns when FFmpeg is missing.

Missing: confirm whether `@decaf-ts/for-os` needs FFmpeg to transcribe a file (not checked:
`node_modules` is not read). If it does not, remove the row, the plan and the PATH addition.
