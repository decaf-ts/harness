---
author: claude/opus-5.6
session: voice redo (specs voice-5a to voice-5e), 2026-12-23
date: 2026-12-23
---

# Desktop companion over for-os: dictation in any window, tray menu and the orb

Discussed with the owner on 2026-12-23, after the voice redo. **On hold by the owner until Thiago is back from holidays**: "Vamos deixar essa
ideia em stand-by por hora". Do not start it without his word.

## Missing

The harness runs in a browser, so dictation, notifications and activation by a phrase stop when the page is closed. Nothing in this repository
talks to a desktop program. The owner wants a small program that is only a bridge: it knows nothing of engines or microphones, and the
harness says what it shows.

## What was read (nothing was run)

- **DSH widget** (`dsh/src/widget`, Rust core in `dsh/src/native/desktop/core`): the harness starts the program (`host/supervisor.ts`), gives it the
  address and a token made at each boot, and serves the page of the orb (`assets/shell.html`) and of the tray panel. The program has the window,
  the global shortcut (F8), the clipboard and the paste. On Linux it pastes only on X11.
- **for-os 1.2.0** (public source): tray with our own menu, notifications (buttons only on Linux), global shortcut, recording with FFmpeg, paste. It has no
  window. `for-os voice` has a `remote` engine that sends the audio to an OpenAI compatible address and pastes the answer.
- **Marvin** (`marvin/windows/src-tauri/src/voice/wake.rs`): listens for the phrase. The DSH only stores it (`/skt-voice/api/wake-phrase`).

## Suggested order

1. Dictate in any program: `for-os voice --engine remote` pointed at the harness. Here it needs one route, compatible with OpenAI, that transcribes with
   the engine chosen in Settings, with a token; for-os does not change. The engine of the browser cannot serve it.
2. A tray app over for-os whose items come from the plugins of the harness.
3. The orb with the waves: the window of the DSH program inside for-os. The owner allows changes in for-os. Mind the lock of the DSH program when both run.
4. Activation by a phrase, after the orb.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
