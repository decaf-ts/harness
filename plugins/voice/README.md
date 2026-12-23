# @decaf-ts/harness-voice

Voice dictation for the harness: the microphone button of the chat composer records the
microphone of the machine, transcribes it and puts the text at the caret. It never sends the
message. The recording engine is `@decaf-ts/for-os/voice` (optional peer; the plugin starts and
the status says what to install without it).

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
- `GET /voice/health` — `{ os, items }`, one row for `ffmpeg` and one for `for-os`. It reads
  only. `detail` is a translation key, or the path of the program that was found.
- `POST /voice/health/:id/fix` (`202`) and `.../cancel` (`200`) — only the machine itself. A fix
  starts the fixed install plan of the row; the body is ignored. A row that is ok or has no
  automatic repair answers `409`, an unknown one `404`.
- `GET`/`PUT /voice/settings` — the `VoiceSettings` row (`harness_voice_settings`), one
  singleton (`id` `"voice"`), drawn as the settings section `voice.settings`.

## Settings fields

`enabled`, `backend` (`native` local model | `remote` OpenAI-compatible endpoint), `language`
(`auto` first; the local model does not list Portuguese), `endpoint`/`model`/`credential`
(remote only; the labels say so — the form engine has no value-conditional visibility),
`device`, `keywords`, `maxRecordingSeconds` (2..29, the capture cap), `shortcut` (one key,
`F8` default; Escape stays free to cancel).

A raw `credential` value is stored in the encrypted secret store under
`HARNESS_VOICE_API_KEY` on save and the row keeps only its `${credential:...}` reference;
clearing the field deletes the secret. No answer carries key material.

## UI

`DcfHarnessVoiceMicButtonComponent` (`src/ui/components/mic-button/`) takes the
`chat-region.composer.microphone` seat of the composer (declared by the workspaces plugin) and
wraps the always-disabled chat mic button: click or the configured key starts, the next click
or press (or the release of a key held past 500 ms) stops and inserts the transcript through
`DcfHarnessComposerInsertService`, Escape cancels. The key listener is owned by the component,
so it dies with it. The tooltip is the accessible name: the phase, or the failure reason.

## FFmpeg

The one of the machine is used when it is in the `PATH`. Without it, the fix installs the BtbN
GPL build (Linux x64, Windows x64; a separate program, never linked) into
`<harness home>/externals/ffmpeg`, checked against the `checksums.sha256` of the same release and
started once before it counts. The `PATH` of the server is not changed: only the capture
environment gets that folder. On other machines the row carries the command to run by hand.

## Engines

`src/backend/engines/`: the harness `VoiceEngine` contract (`contract.ts`) and the for-os
implementation (`for-os.ts`, the only file that imports `@decaf-ts/for-os`, always by dynamic
import). A later engine (Whisper, Parakeet) is one more file implementing the contract and one
line in `VOICE_ENGINE_FACTORIES`. The for-os `Config` object is built in code: `parseConfig`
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
