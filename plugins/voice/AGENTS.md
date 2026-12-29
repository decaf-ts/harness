# AGENTS.md - voice

`@decaf-ts/harness-voice` (id `voice`): microphone dictation for the chat composer, over
`@decaf-ts/for-os`, an optional dependency (npm skips it where it cannot be installed). Layout and rules: skill `harness-plugin`; the settings page:
skill `harness-settings`.

## Boundaries

- `src/shared/`: the `VoiceSettings` row (`harness_voice_settings`, singleton `voice`), the
  status view, the piece of each engine (`VOICE_PIECE_SECONDS`), the cards and health rows of each
  engine (`VOICE_ENGINE_CARDS`), its languages (`VOICE_ENGINE_LANGUAGES`), the engines of each option
  (`VOICE_OPTION_ENGINES`) and the `VoiceError` hierarchy. No `node:*`, Nest or Angular import.
- `src/backend/`: `bundle.ts` registers the model, the controllers and the service, and `registerAlways`
  keeps `VoiceSettings` and `VoiceSettingsController` (`GET`/`PUT /voice/settings`) answering while the
  plugin is off; `loopback.ts`
  holds the machine-only decision (same rule as `plugins/open-in-app/src/backend/loopback.ts`);
  `engines/` holds the for-os transcription, the resolver, the
  child process of Whisper and Parakeet and the remote request; `install/` the plans; `services/`
  holds `VoiceSettingsService` (`harness-voice-settings`, encrypted-store credential handling),
  `VoiceService` (`harness-voice`, the status), `VoiceTranscriptionService`,
  `VoiceModelsService`, `VoiceGpuService` and `VoiceHealthService`.
  `VoiceGpuService` only declares to `ctx.gpu` (local types in `install/gpu.ts`) the Whisper
  packs, their load check, the switch in the settings and the health row: card detection,
  CUDA/Vulkan order, install, fallback and libraries are the core `GpuDriverService`.
- `src/ui/`: `plugin.ts` (`VoicePlugin`), `panels.ts` (the `chat-region.composer.microphone`
  seat), `transport/voice.client.ts` (routes, the `VOICE_TRANSPORT` and `VOICE_SETTINGS_TRANSPORT`
  tokens), `components/mic-button/`, `components/capture-bar/`, the settings section (`layout/`, `components/section/` for the column of cards, one component for each card,
  `services/` for what they share) and `helpers/` (`DictationRun`, the recorder, the recognition of
  the browser). `src/ui` never imports `src/backend`.
- `VoiceLayoutModel` declares `drawnWhileOff`: the settings page keeps it while the plugin is off.
  Then the state and section components inject the page's `DcfHarnessSettingsStateService`: while it
  is off the section draws only the card that holds the switch row, reads and opens nothing, and the
  store's `active` signal keeps `GET /voice/status` from being asked; the cards come back when on.
- The microphone of the browser opens when the user dictates or tests, and when the card
  "Microfone" of the settings is drawn (without recording, only for the level and the names). It is
  released when the card goes, the tab is hidden or the section is left, and after every recording.
- Shortcut key: `shortcutMode` `toggle` (press to start, press to stop) or `hold` (records while
  held); the button of the chat is always press and press. Only a recording is cancelled by Escape,
  leaving the window or the tab and another conversation.
- **`src/backend/engines/for-os.ts` is the only file that may import `@decaf-ts/for-os`, always
  by dynamic import** (`tests/unit/structure/voice-plugin-structure.test.ts` enforces it). The
  for-os `Config` is built in code: no `VOICE_*` variable and no `voice.config.json` may reach a
  transcription. The server opens no microphone: never start a for-os recording, its hotkey
  service, clipboard paste or tool routing.
- The key of the remote backend lives only in the encrypted secret store
  (`HARNESS_VOICE_API_KEY`); rows, answers and logs carry only the `${credential:...}`
  reference. Never log the transcript, the audio or the key.
- A recording is one request with the raw samples (`application/octet-stream`, at most 600 seconds).
  Only `VoiceTranscriptionService` cuts it, for the engine that really runs: for-os (30 seconds
  minus 1) and Parakeet (20); Whisper and the remote server get it whole. No duration is a setting.
- Only the reference of `HARNESS_VOICE_API_KEY` is accepted and resolved, and a saved key never
  goes to an origin it was not typed for.
- Native engines and packs load only in a child process, never in the server, with the scrubbed
  environment `captureEnvironment` builds; the child is capped to four worker threads and a lower CPU
  priority and its timing (load, inference, reuse) is logged. Downloads come only from `shared/catalog.ts`,
  pinned by hash. `import/openwhispr.ts` is the one owner that looks for a model OpenWhispr already
  downloaded; it links only after checking size and SHA-256 and never deletes the original. The OpenWhispr
  graphics drivers are not compatible and are never linked.
- There is no automatic mode. The chosen engine is used, or `browser` when it cannot be
  (`EngineResolver`, with the reason in `fallback`); no other engine ever takes its place. In the desktop
  app the browser engine is hidden and unavailable (`voice.engine.noBrowser`). Downloading a model selects
  it as active at the click. Turning GPU acceleration off keeps the driver pack; only `gpu/remove` deletes it. A local
  engine that failed (503 or 504) is left out until the settings or the installs change; `remote`
  never is. for-os is not used for a language outside `VOICE_FOR_OS_LANGUAGES`, the chosen one or,
  with "detect", the one of the application (`?locale=`, never stored nor logged).
  Audio leaves the machine only for `remote`. Redirects are not followed.
- What the plugin needs is a row of `VoiceHealthService` (`harness-voice-health`); a repair only
  starts a plan registered in code on `ctx.installer` (`backend/install/`). The installer is used
  as local types: a built plugin cannot import the core.
- The health fix and cancel, and every route that installs or removes a model or a pack answer
  only to the machine itself.

## Tests

`tests/unit/**/*.test.ts` (`npm run test:unit`): settings, for-os (fake module),
loopback, models, graphics card, worker and choice of the engine (fake engine packages, fake
installer). The route on the host guard: `tests/unit/server/voice-raw-body.test.ts`. Angular specs beside `src/ui`: the mic button states, shortcut and Escape, the capture row; the empty
seat keeps the disabled button (`plugins/workspaces/src/ui/components/chat` spec);
`layout/VoiceLayoutModel.spec.ts` draws the whole settings section on a fake server;
`helpers/dictation.spec.ts` the capture. The browser objects are faked in `helpers/fakes.ts`.
No real microphone, model or network in a test.
