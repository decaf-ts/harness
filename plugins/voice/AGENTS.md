# AGENTS.md - voice

`@decaf-ts/harness-voice` (id `voice`): microphone dictation for the chat composer, over the
optional `@decaf-ts/for-os` peer. Layout and rules: skill `harness-plugin`; the settings page:
skill `harness-settings`.

## Boundaries

- `src/shared/`: the `VoiceSettings` row (`harness_voice_settings`, singleton `voice`), the
  status view and the `VoiceError` hierarchy. No `node:*`, Nest or Angular import.
- `src/backend/`: `bundle.ts` registers the model, the controller and the service; `loopback.ts`
  holds the machine-only decision (same rule as `plugins/open-with/src/backend/loopback.ts`);
  `engines/` holds the `VoiceEngine` contract, the for-os implementation, the resolver, the
  child process of Whisper and Parakeet and the remote request; `install/` the plans; `services/`
  holds `VoiceSettingsService` (`harness-voice-settings`, encrypted-store credential handling),
  `VoiceService` (`harness-voice`, the recording state machine), `VoiceTranscriptionService`,
  `VoiceModelsService`, `VoiceGpuService` and `VoiceHealthService`.
- `src/ui/`: `plugin.ts` (`VoicePlugin`), `panels.ts` (the `chat-region.composer.microphone`
  seat), `transport/voice.client.ts` (routes, the `VOICE_TRANSPORT` and `VOICE_SETTINGS_TRANSPORT`
  tokens), `components/mic-button/`, the settings section (`layout/`, one component for each card,
  `services/` for what they share) and `helpers/` (`DictationRun`, the recorder, the recognition of
  the browser). `src/ui` never imports `src/backend`.
- The microphone of the browser opens only after the user asks, never when a screen opens.
- **`src/backend/engines/for-os.ts` is the only file that may import `@decaf-ts/for-os`, always
  by dynamic import** (`tests/unit/structure/voice-plugin-structure.test.ts` enforces it). The
  for-os `Config` is built in code: no `VOICE_*` variable and no `voice.config.json` may reach a
  recording. Never start the for-os hotkey service, clipboard paste or tool routing.
- The key of the remote backend lives only in the encrypted secret store
  (`HARNESS_VOICE_API_KEY`); rows, answers and logs carry only the `${credential:...}`
  reference. Never log the transcript, the audio or the key.
- Only the reference of `HARNESS_VOICE_API_KEY` is accepted and resolved, and a saved key never
  goes to an origin it was not typed for.
- Native engines and packs load only in a child process, never in the server, with the scrubbed
  environment of the capture. Downloads come only from `shared/catalog.ts`, pinned by hash.
- An explicit engine choice never goes to another engine: audio leaves the machine only for
  `remote`, or for `auto` with an address and a key. Redirects are not followed.
- `VoiceService` builds and probes the engine through one shared check (`checkEngine`): at
  `attach()`, after a settings change and, while it is not available, at most every 10 seconds of
  status polling. A probe never prepares (no download) nor opens the microphone; while the seat
  is taken only the start itself asks one. A check or a start begun before a `dispose()` publishes
  nothing after it (`lifecycle`); a transcription still running then is not covered.
- What the plugin needs is a row of `VoiceHealthService` (`harness-voice-health`); a repair only
  starts a plan registered in code on `ctx.installer` (`backend/install/`). The installer is used
  as local types: a built plugin cannot import the core.
- Start, stop, cancel, the health fix and cancel, and every route that installs or removes a
  model or a pack answer only to the machine itself; a recording is cancelled when the
  plugin goes off or the server stops (`VoiceService.dispose()`).

## Tests

`tests/unit/**/*.test.ts` (`npm run test:unit`): settings, service, for-os engine (fake module),
loopback, models, graphics card, worker and choice of the engine (fake engine packages, fake
installer). Angular specs beside `src/ui`: the mic button states, shortcut and Escape; the empty
seat keeps the disabled button (`src/ui/harness/workspaces/harness-workspace-chat` spec);
`layout/VoiceLayoutModel.spec.ts` draws the whole settings section on a fake server;
`helpers/dictation.spec.ts` the capture. The browser objects are faked in `helpers/fakes.ts`.
No real microphone, model or network in a test.
