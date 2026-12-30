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
- **States:** idle 44x44 (resized through `orb_resize`), recording waveform bars (80 lines in a
  640x40 viewBox, a new level at the end every 50 ms, drawn like the chat capture row; with
  `prefers-reduced-motion` every line shows the present level), transcribing spinner, notices
  (pasted, copied, nothing heard, failure reason) for 2.2 s. `docked`/`floating`, opacity,
  always-on-top and shortcut arrive through `window.__harnessOrb.setConfig` from the shell's
  `voice` line.
- **Window and animation:** the pill fills the native window and the page drives `orb_resize`
  in order: the window grows to the new width before the CSS width transition starts and
  shrinks only after the transition ends (`transitionend`, 340 ms fallback), so the window edge
  never cuts the pill. The native side keeps the window's horizontal center around the stored
  orb place (floating, clamped whole inside its monitor at the current width; docked keeps its
  bottom-center place) when it resizes and on every phase report, so a wider pill is never cut
  by a screen edge; at the idle 44 px width it returns to the stored place and the idle orb
  does not drift. A resize landing during a drag leaves the window place to the drag, and
  interactions stay ignored until the collapse finished. The page centers the pill in the
  window.
- **Sound cues:** a short sine tone on its own `AudioContext` that reaches only the speakers: a
  higher one (660 Hz) when a capture starts, a lower one (440 Hz) when it ends. The capture
  chain records the microphone stream alone, so no cue enters the recorded samples; a cue that
  fails is ignored and never breaks the capture.
- **Delivery:** calls `dictation_deliver` with the text and shows what happened: pasted, only
  copied or the reason.
