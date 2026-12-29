# desktop orb page

`orb.html` is the page of the `orb` window of the Linux desktop app (served as
`/desktop/orb.html` from the built client; a copy in `src/frontend/src/assets/desktop/orb.html` is
the asset input of `src/frontend/angular.json`). It is inert without the Tauri bridge: with no
`window.__TAURI__` it opens no microphone and calls no command.

- **Capture:** `AudioContext` + `ScriptProcessor` (never `MediaRecorder`); volume and filters from
  `VoiceSettings`; resample to 16 kHz mono PCM16 and POST raw bytes to
  `/api/voice/transcriptions?locale=`. The chosen microphone is requested by `deviceId` (exact
  name); missing falls back to the default. With status `resolved: "browser"` it asks no microphone
  and shows the `fallback` reason.
- **Key and click:** `voice-key` `press`/`release` drive `toggle`/`hold` (`hold` release before the
  microphone opens closes the track and sends nothing); a click toggles; a press moving more than
  4 px drags (no recording, place saved by `orb_drag_end` + `PUT /api/voice/settings`); busy phases
  ignore key and click. Silence below `noiseGate` for `silenceSeconds` and 600 seconds always end
  a recording.
- **States:** idle 44x44 (resized through `orb_resize`), recording waveform bars, transcribing
  spinner, notices (pasted, copied, nothing heard, failure reason) for 2.2 s. `docked`/`floating`,
  opacity, always-on-top and shortcut arrive through `window.__harnessOrb.setConfig` from the
  shell's `voice` line.
- **Delivery:** calls `dictation_deliver` with the text and shows what happened: pasted, only
  copied or the reason.
