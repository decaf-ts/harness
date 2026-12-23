# @decaf-ts/harness-voice

Voice dictation for the harness: the microphone button of the chat composer records the
microphone of the machine, transcribes it and puts the text at the caret. It never sends the
message. The button records with `@decaf-ts/for-os/voice` (optional peer; the plugin starts and
the status says what to install without it); `POST /voice/transcriptions` also turns audio sent
by a caller into text with Whisper, Parakeet, for-os or an OpenAI-compatible endpoint.

## Surfaces

- `GET /voice/status` — phase (`idle`/`preparing`/`recording`/`transcribing`), `enabled`,
  `backend`, `shortcut`, engine availability with its reason, the running recording and whether
  a recording ended by the cap still holds its text. Never a key, a transcript or audio. The
  engine is probed when the plugin starts and after a settings change (after the recording, when
  one is running); while it is not available, again at most every 10 seconds, so an ffmpeg
  installed later or an endpoint that comes up needs no restart.
- `POST /voice/start`, `POST /voice/stop` (answers `{ text }`), `POST /voice/cancel` — the
  microphone of the machine: only the machine itself, by the peer socket address (same rule as
  `plugins/open-with/src/backend/loopback.ts`). A stop with nothing recording refuses with a
  clear error; a recording ended by the limit answers its text to the stop that comes later,
  once.
- `POST /voice/transcriptions` — `{ pcm }`, base64 of 16 kHz mono PCM16LE, at most 30 seconds;
  answers `{ text, engine, device }` (`device`: `cuda`, `vulkan`, `cpu` or `null`). `400` bad
  piece, `409` the engine is the browser or dictation is off, `413` too long, `422` nothing
  installed or configured, `502` the endpoint, `503` the engine does not load, `504` no answer
  in 120 seconds. Cut and join long recordings with `cutAtPauses` and `joinPieces` of
  `@decaf-ts/harness-voice/shared`.
- `GET /voice/status` also has `resolved` (the engine a dictation uses now), `engines` (each one,
  usable or why not) and `limits`.
- `GET /voice/models`; `POST /voice/models/:id/install` (`202`) and `.../cancel`;
  `DELETE /voice/models/:id` (`409` in use or installing). Whisper `tiny` to `turbo` and Parakeet
  TDT 0.6B v3, in `<harness home>/externals/models/<engine>/<id>/`, checked by size and SHA-256;
  the engine is installed first, from pinned npm archives (SHA-512) into
  `externals/voice/runtime/`. What installs or removes answers only to the machine itself.
- `GET /voice/gpu`, `POST /voice/gpu/enable` (`202`, `409` with no card) and `.../disable`. The
  card decides: CUDA then Vulkan, Vulkan, or the processor. Each pack
  (`externals/voice/gpu/<driver>/`) is loaded once in a process apart before it counts. The view
  carries `progress` (0 to 1) while a pack installs.
- `GET /voice/health` — `{ os, items }`: `ffmpeg`, `for-os`, `whisper-engine`, `parakeet-engine`,
  `model` and, with a card, `gpu` (system libraries, installed with the system password). It reads
  only. `detail` is a translation key, or the path of the program that was found.
- `POST /voice/health/:id/fix` (`202`) and `.../cancel` (`200`) — only the machine itself. A fix
  starts the fixed install plan of the row; the body is ignored. A row that is ok or has no
  automatic repair answers `409`, an unknown one `404`.
- `GET`/`PUT /voice/settings` — the `VoiceSettings` row (`harness_voice_settings`), one
  singleton (`id` `"voice"`), edited by the settings section `voice.settings`.

## Settings fields

`enabled`, `backend` (`auto` default | `browser` | `whisper` | `parakeet` | `native` light
model of for-os | `remote` OpenAI-compatible endpoint), `language` (`auto` first; `pt` is never
given to for-os), `endpoint`/`model`/`credential` (remote and `auto`), `device`, `keywords`,
`maxRecordingSeconds` (2..600, default 120; the for-os button stops at 29), `shortcut` (one key,
`F8` default; Escape stays free to cancel), `whisperModel`, `silenceSeconds`, `noiseGate`,
`gpuEnabled`, `gpuVariant`, `gain`, `echoCancellation`, `noiseSuppression`, `autoGainControl`,
`normalize`. `device` is the name of a microphone as the browser gives it, found again by name in
each browser; empty, or a name this browser does not have, is the default one.

`auto` takes Parakeet, then the active Whisper model, then the endpoint (address and key), then
the browser; an engine that does not load is left out until the settings or installs change. An
explicit choice never goes to another engine. `POST /voice/start` answers `409` for every
`backend` other than `native` and `remote`, so with the default the old button does not record.

A raw `credential` value is stored in the encrypted secret store under
`HARNESS_VOICE_API_KEY` on save and the row keeps only its `${credential:...}` reference;
clearing the field deletes the secret. No answer carries key material. Only that reference is
accepted and followed. The key belongs to the origin of the endpoint it was typed for: moving the
endpoint to another origin needs the key typed again or emptied, else `400` naming `credential`.

## UI

`DcfHarnessVoiceMicButtonComponent` (`src/ui/components/mic-button/`) takes the
`chat-region.composer.microphone` seat of the composer (declared by the workspaces plugin) and
wraps the always-disabled chat mic button: click or the configured key starts, the next click
or press (or the release of a key held past 500 ms) stops and inserts the transcript through
`DcfHarnessComposerInsertService`, Escape cancels. The key listener is owned by the component,
so it dies with it. The tooltip is the accessible name: the phase, or the failure reason.

Settings, Voice is a layout (`src/ui/layout/VoiceLayoutModel.ts`) of seven cards, each a
component: graphics card (only with a card), microphone, recognition, models, capture test,
shortcut and health. Each change is saved by itself. The models and health cards ask again once a
second while something installs.

`DictationRun` (`src/ui/helpers/dictation.ts`) is the capture of the browser: it records
(`recorder.ts`), cuts at pauses, sends each piece to `POST /voice/transcriptions` (a second try
for a failed one) and joins the texts; with the browser engine it uses the speech recognition of
the browser (`browser-speech.ts`) and sends no audio to the harness. The capture test uses it and
never writes in the chat. It needs HTTPS or localhost.

## FFmpeg

The one of the machine is used when it is in the `PATH`. Without it, the fix installs the BtbN
GPL build (Linux x64, Windows x64; a separate program, never linked) into
`<harness home>/externals/ffmpeg`, checked against the `checksums.sha256` of the same release and
started once before it counts. The `PATH` of the server is not changed: only the capture
environment gets that folder. On other machines the row carries the command to run by hand.

## Engines

`src/backend/engines/`: the harness `VoiceEngine` contract (`contract.ts`) and the for-os
implementation (`for-os.ts`, the only file that imports `@decaf-ts/for-os`, always by dynamic
import). Pieces go through `resolver.ts`, then `worker.ts` (Whisper and Parakeet, one child
process that stays 60 seconds), `for-os.ts` or `remote.ts`. The for-os `Config` object is built in code: `parseConfig`
would read `VOICE_*` variables and a `voice.config.json` of the current folder, and neither may
reach a recording. The hotkey service, the clipboard paste and the tool routing of for-os are
never started.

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

`tests/unit/*.test.ts` (settings, service state machine, for-os engine, loopback) with
`npm --prefix plugins/voice run test:unit`; Angular specs beside `src/ui` with
`npm run test:frontend -- '../../../plugins/voice/src/ui/**/*.spec.ts'`; the structure test is
`tests/unit/structure/voice-plugin-structure.test.ts`. No test records a real microphone or
reaches a network.
