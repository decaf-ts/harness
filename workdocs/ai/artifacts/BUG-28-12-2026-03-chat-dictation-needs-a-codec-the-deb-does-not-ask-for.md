---
author: claude/opus-5.6
session: study of the desktop microphone, 2026-12-28
date: 2026-12-28
status: open
---

# Bug: the chat dictation of the desktop app needs a codec that the .deb does not ask for

- **Date**: 2026-12-28
- **Found while**: studying the microphone of the desktop app (spec `desktop-microphone`). Not part of it: the orb of that spec records without `MediaRecorder`.

## Symptom

On a computer without `gstreamer1.0-plugins-bad`, a dictation by the button of the chat in the installed app cannot record. The screen says "No microphone is available", which is not the reason.

## Evidence

- WebKitGTK 2.52.6 on Ubuntu 24.04, a test page with simulated microphones: with the elements of that package disabled, `new MediaRecorder(...)` throws `NotSupportedError: The MediaRecorder is unsupported on this platform`. With them it records.
- `plugins/voice/src/ui/helpers/recorder.ts:115` uses `MediaRecorder`; lines 120 to 122 turn every failure of it into `missing`.
- `desktop/scripts/build-deb.mjs:276` does not name the package; `libwebkit2gtk-4.1-0` only suggests it.
- Not seen in the installed app itself, nor with a real microphone.

## Fix

Either add the package to `Depends`, or record raw samples in the app as the orb of `desktop-microphone` does. In both, give a refused recorder its own message.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
