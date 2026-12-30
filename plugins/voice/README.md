# @decaf-ts/harness-voice

Voice dictation for the harness: the microphone button of the chat composer records the
microphone of the browser, transcribes it and puts the text where the caret was. It never sends
the message. The server opens no microphone: it takes the whole recording at
`POST /voice/transcriptions` and turns it into text with Whisper, Parakeet, the light model of
`@decaf-ts/for-os/voice` or an OpenAI-compatible endpoint.

## Surfaces

- `GET /voice/status` — `enabled`, `backend`, `resolved` (the engine a dictation uses now),
  `engines` (each one, usable or why not), `limits`, `shortcut` and `shortcutMode`. Never a key, a transcript or
  audio.
- `POST /voice/transcriptions` — the raw 16 kHz mono PCM16LE of one whole recording
  (`application/octet-stream`, at most 19200000 bytes, 600 seconds); answers
  `{ text, engine, device }` (`device`: `cuda`, `vulkan`, `cpu` or `null`), never a part of the
  text. `400` empty or half a sample, `409` the engine is the browser, dictation is off or the engine failed before and was left out, `413`
  too long, `415` another content type, `422` nothing installed or configured, `502` the endpoint,
  `503` the engine does not load, `504` no answer in 120 seconds or two times the length of the
  recording, the longer. The server cuts at pauses for the engines of `VOICE_PIECE_SECONDS`
  (for-os 30 seconds minus 1, Parakeet 20) and joins the texts; Whisper and the endpoint get the
  whole recording.
- `GET /voice/models`; `POST /voice/models/:id/install` (`202`) and `.../cancel`;
  `POST /voice/models/:id/import` (links a file OpenWhispr already downloaded after checking size and
  SHA-256; removing the model deletes only the link); `DELETE /voice/models/:id` (`409` in use or
  installing). Installing a local model makes it the active one at the click, used as soon as it is ready.
  Whisper `tiny` to `turbo` and Parakeet
  TDT 0.6B v3, in `<harness home>/externals/models/<engine>/<id>/`, checked by size and SHA-256;
  the engine is installed first, from pinned npm archives (SHA-512) into
  `externals/voice/runtime/`. What installs or removes answers only to the machine itself.
  The install takes an optional body `{ "replace": ["small"] }` (`400` unless it lists other Whisper
  models): once the new model is ready, it becomes the active one if the active one is in the list, and
  the listed ones are removed (a model in use, when that use ends). A failed or cancelled download
  removes nothing. The intention lives in memory: a server restart forgets it and nothing is removed.
- `GET /voice/gpu`, `POST /voice/gpu/enable` (`202`, `409` with no card), `.../disable` and
  `.../remove`. Disabling only turns the acceleration off and keeps the downloaded pack; turning it on
  again uses the pack with no download; Remove deletes the packs from the disk. The
  card decides: CUDA then Vulkan, Vulkan, or the processor. Each pack
  (`externals/voice/gpu/<driver>/`) is loaded once in a process apart before it counts. The view
  carries `progress` (0 to 1) while a pack installs. The OpenWhispr driver packs are whisper.cpp server
  binaries and are not linked (not compatible with the `@fugood` node-whisper packs).
- `GET /voice/health` — `{ os, items }`: `ffmpeg`, `for-os`, `whisper-engine`, `parakeet-engine`,
  `model` and, with a card, `gpu` (system libraries, installed with the system password). It reads
  only. `detail` is a translation key, or the path of the program that was found.
- `POST /voice/health/:id/fix` (`202`) and `.../cancel` (`200`) — only the machine itself. A fix
  starts the fixed install plan of the row; the body is ignored. A row that is ok or has no
  automatic repair answers `409`, an unknown one `404`.
- `GET`/`PUT /voice/settings` — the `VoiceSettings` row (`harness_voice_settings`), one
  singleton (`id` `"voice"`), edited by the settings section `voice.settings`. They keep answering after the
  plugin is turned off (`registerAlways`), and stop at a restart with it off; the other routes stop with the plugin.

## Settings fields

`enabled`, `backend` (`native` default, the light
model of for-os | `browser` | `whisper` | `parakeet` | `remote` OpenAI-compatible endpoint; a stored
`auto` of an earlier version reads as `native`), `language` (`auto` first; `pt` is never
given to for-os), `endpoint`/`model`/`credential` (remote), `device`, `keywords`,
`shortcut` (one key,
`F8` default; Escape stays free to cancel), `shortcutMode` (`toggle` default: press to start and
press to stop; `hold`: records while the key is held), `desktopDisplay` (`floating` default, or
`docked`: visible only while recording or with a notice), `desktopOpacity` (`0.2` to `1`, default
`0.9`), `desktopAlwaysOnTop` (default `true`), `desktopX`/`desktopY` (saved logical place, `null`
until dragged), `whisperModel`, `silenceSeconds`, `noiseGate`,
`gpuEnabled`, `gpuVariant`, `gain`, `echoCancellation`, `noiseSuppression`, `autoGainControl`,
`normalize`. `device` is the name of a microphone as the browser gives it, found again by name in
each browser; empty, or a name this browser does not have, is the default one.

## The engine used

The user chooses one engine; there is no automatic mode. It is used when it can be, else the
recognition of the browser takes its place and the screen says why, under the choice of the engine,
in the capture test and in the tooltip of the microphone. It cannot be used: for-os without its
package or FFmpeg, or when the language to recognise (the chosen one, or the one of the application
with "detect") is not one of en, de, fr, es, it, nl, pl; Whisper without an active model or its
engine; Parakeet without its model or engine; the endpoint without an address. A local engine that
does not load, stops or takes too long ends that recording with its reason
(`voice.engine.failed:<engine>:<detail>`, written out by the screen in the language of the application) and is left
out until the settings or the installs change. The server sends the health row of the model only for Whisper and Parakeet. The endpoint is never left out.

`GET /voice/status` answers `resolved` (the chosen engine or `browser`) and `fallback` (translation
key of the reason, absent when there is none). It and `POST /voice/transcriptions` take
`?locale=<language of the application>`; anything that is not a short language tag is ignored.

A raw `credential` value is stored in the encrypted secret store under
`HARNESS_VOICE_API_KEY` on save and the row keeps only its `${credential:...}` reference;
clearing the field deletes the secret. No answer carries key material. Only that reference is
accepted and followed. The key belongs to the origin of the endpoint it was typed for: moving the
endpoint to another origin needs the key typed again or emptied, else `400` naming `credential`.

## UI

`DcfHarnessVoiceMicButtonComponent` (`src/ui/components/mic-button/`) takes the
`chat-region.composer.microphone` seat of the composer (declared by the workspaces plugin). A
press or the configured key starts `DictationRun`, and `DcfHarnessVoiceCaptureBarComponent`
(`components/capture-bar/`) takes the row of the composer with cancel, live bars and stop. The
next press, a press on the row, silence or 600 seconds end it, and with `hold` so does
letting the key go. Escape, leaving the window, hiding the tab and opening another conversation
cancel a recording. The text goes where the caret was, through
`DcfHarnessComposerInsertService`. With two conversations on the page a dictation is cancelled when its chat loses the
focus. The tooltip says why dictation is off or failed, or why the
browser takes the place of the chosen engine.

Settings, Voice is a layout (`src/ui/layout/VoiceLayoutModel.ts`): the title and one component
(`components/section`) that draws the cards 24 px apart, each a component: health, recognition,
models (Whisper or Parakeet, only the ones of that engine), graphics card (Whisper, on a machine
with one), microphone and shortcut. `VOICE_ENGINE_CARDS` of `shared` says which cards and health
rows an engine has; the health card filters the rows of the server with it, and says that nothing
has to be installed for the browser and the endpoint. While the chosen engine does not know the
language to recognise, a warning badge under the choice names it. The capture test is a row of the recognition card, under the language. An option that not
every engine uses shows one badge for each of its engines (`components/engine-badges`). Each change is saved by itself. While the microphone card is looked at it
keeps the chosen microphone open without recording, which asks the permission, gives the names and
drives 8 level bars. The models and health cards ask again once a
second while something installs.

`DictationRun` (`src/ui/helpers/dictation.ts`) is the capture of the browser: it records
(`recorder.ts`) and sends the whole recording to `POST /voice/transcriptions` (a second try when
it fails); with the browser engine it uses the speech recognition of
the browser (`browser-speech.ts`), started again when it ends on its own (at most 3 times in a row without listening), with silence counted only once it listens. It sends no audio to the harness; a microphone
is opened on the system default only for the level bars. With no language chosen the recognition
uses the language of the application. The capture test uses it and
never writes in the chat. It needs HTTPS or localhost.

## Desktop app (Linux)

In the Linux desktop app (`desktop/`) the plugin also draws the movable microphone orb and its
panel. The shell reads `{"event":"voice","enabled":…,"shortcut":…,"shortcutMode":…,"display":…,"opacity":…,"alwaysOnTop":…,"x":…,"y":…}` from `desktop/server/start.mjs` (written at start, after each `VoiceSettings` save and when the plugin is turned on or off; it never carries the endpoint, a credential or a text).

- **Orb.** The page and its contract are described in `src/desktop/README.md`. The window `orb` opens on `/desktop/orb.html` (the static page `src/desktop/orb.html`, copied into the built page by `src/frontend/angular.json`): 44 by 44, transparent, never focused, movable by drag (a press that moves over 4 px is a drag and records nothing; a smaller move is a click), with the styles of the DSH widget (`floating`/`docked` display, opacity, always on top). `src/desktop/orb.html` records raw samples with `AudioContext` (no `MediaRecorder`), applies volume, filters and `?locale=`, resamples to 16 kHz mono PCM16 and posts to `POST /voice/transcriptions`; `silenceSeconds` and 600 seconds end a recording. With `resolved: "browser"` it opens no microphone and shows the reason of `fallback`. Without the Tauri bridge the page does nothing.
- **Panel.** The window `panel` opens on `/desktop/panel` (route with no menu and no header), 320 by 420 near the top right of the main monitor. "Voice capture" opens the voice row and "Settings" opens the settings row. `DcfHarnessVoicePanelComponent` (`src/ui/components/panel/`) reads `GET /voice/settings` and `GET /plugins`, saves each control (`PUT /voice/settings`, the shortcut on its Save button, the switch through `POST /plugins/voice/enable|disable`), shows the engine or its fallback reason, saves the five desktop fields and hides 300 ms after it loses focus or on `Escape`. With the plugin off it opens with the switch only and asks no microphone.
- **Global key and delivery.** While the plugin is on and the session is X11, the shell holds `shortcut` with `global-hotkey` (`orb` gets press and release events, repeats are dropped; a taken key is reported in `voice_state` and the app goes on). `dictation_deliver` is accepted only from the `orb` window: `desktop/src-tauri/src/deliver.rs` cleans the text, writes clipboard and primary selection through one long-lived `arboard` owner, waits 100 ms and sends `Shift+Insert` for terminals or `Ctrl+V` otherwise (`enigo`), selected by the whole `WM_CLASS` of the active window (`desktop/src-tauri/src/linux/session.rs`, `x11rb`). On Wayland it copies only and says so.
- **Window commands.** Window `orb` alone: `orb_drag_start`, `orb_drag_end`, `orb_resize`, `orb_phase`, `dictation_deliver`. Window `panel` alone: `panel_ready`, `panel_close`, `orb_show`, `voice_state`. Capabilities: `desktop/src-tauri/capabilities/{orb,panel}.json`.
- **Tray.** The app's single tray has nine items, in English and Portuguese: Show window, Voice capture, Settings, Minimize to tray on close, Quit on close, Show logs, Restart server, Restart, Quit. The close items save `GeneralSettings.closeToTray` and are marked exclusively; the tray never starts a recording.
- **Tests.** `desktop/tests/orb.spec.ts` (Playwright, false microphone), `desktop/scripts/smoke-microphone.sh all` (Xvfb with the `.deb`, never a real microphone), `npx vitest run tests/unit/desktop`, `src/ui/components/panel/panel.component.spec.ts`.

## FFmpeg

The one of the machine is used when it is in the `PATH`. Without it, the fix installs the BtbN
GPL build (Linux x64, Windows x64; a separate program, never linked) into
`<harness home>/externals/ffmpeg`, checked against the `checksums.sha256` of the same release and
started once before it counts. The `PATH` of the server is not changed: only the environment
of the commands of for-os gets that folder. On other machines the row carries the command to run by hand.

## Engines

`src/backend/engines/`: `for-os.ts` is the only file that imports `@decaf-ts/for-os`, always by
dynamic import, and only to transcribe a file. Recordings go through `resolver.ts`, then `worker.ts`
(Whisper and Parakeet, one child process that stays warm five minutes, capped to four worker threads
and a lower CPU priority; the timing log of each transcription carries `durationMs`, `loadMs`,
`inferenceMs` and `workerReused`), `for-os.ts` or `remote.ts`. In the desktop app (`DECAF_HARNESS_DESKTOP=1`)
the browser engine is not usable and the resolver gives `voice.engine.noBrowser`. The
for-os `Config` object is built in code: `parseConfig` would read `VOICE_*` variables and a
`voice.config.json` of the current folder, and neither may reach a transcription. The capture,
the hotkey service, the clipboard paste and the tool routing of for-os are never started.

`@decaf-ts/for-os` is in `optionalDependencies`: npm installs it by itself, and skips it where its
install script fails, as on Alpine. There the voice uses the browser and says why.
`cactus-needle` is a dependency of the plugin because the light model of for-os loads it at run time
without declaring it. It is pinned to `0.3.0`, the only version for-os accepts: it checks each file
of the package by hash.

## Enable

Not in `DEFAULT_ENABLED_PLUGINS`: enabling it is the owner's word. Either

- `PLUGINS__ENABLED__0=@decaf-ts/harness-voice` (or the next free index), the package
  discoverable under `process.cwd()/node_modules` — the repository makes that link by hand:
  `node_modules/@decaf-ts/harness-voice -> ../../plugins/voice`;
- or `POST /plugins/voice/enable` on a running server (the approval-gated `harness_plugins`
  tool does the same).

Dictation is on with the plugin (the `Enabled` switch of Settings, Voice, is the switch of the plugin). Pick the
backend there.

## Tests

`tests/unit/*.test.ts` (settings, for-os, transcription, models, loopback) with
`npm --prefix plugins/voice run test:unit`; Angular specs beside `src/ui` with
`npm run test:frontend -- '../../../plugins/voice/src/ui/**/*.spec.ts'`; the structure test is
`tests/unit/structure/voice-plugin-structure.test.ts`. No test records a real microphone or
reaches a network.
