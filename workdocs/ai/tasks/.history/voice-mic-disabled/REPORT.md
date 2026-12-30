# Voice: the microphone button never became available

**Cause.** `attach()` probed an engine that only `start()` created, so the status said
`engineAvailable: false` for ever and the button stayed disabled.

**Fix** (`plugins/voice`)

- `VoiceService`: one shared check builds and probes the engine at the attach, after a settings
  change (after the recording, when one is running) and, while it is not available, at most every
  10 seconds of status polling. It never prepares (no download) nor opens the microphone.
- A dispose during the probe, or during a start, publishes nothing. Before, turning the plugin off
  while a start prepared the model still opened the microphone afterwards.
- `engines/for-os.ts`: a missing `@decaf-ts/for-os` is asked again, no longer remembered as missing.
- `VoiceSettingsService.get()`: two first reads at once no longer fail on the creation of the row
  (the probe at boot now reads it beside the first poll). No test reproduces this race.
- `README.md` and `AGENTS.md` of the plugin say when the engine is probed.

**Proof**

| Gate | Result |
|:--|:--|
| New unit tests over the old service and engine | `Tests: 9 failed, 74 passed, 83 total` |
| Voice unit tests, after | `Tests: 83 passed, 83 total` |
| Mic button spec (one new, from the boot status) | `Tests 27 passed (27)` |
| `tests/unit/structure` (`NODE_OPTIONS=--experimental-vm-modules`) | `Tests: 89 passed, 89 total` |
| Typecheck and eslint of the plugin, plugin build | exit 0 |
| Built engine probed on this machine, no recording | `available: true`, "ffmpeg found. ..." |

The 9 failures are 8 of the service and 1 of the engine. `calls at once build one engine` and the
button test pass over the old code too: they are guards, as the button itself was right.
In two older service tests the fake engine is now handed over after the settings change, because
the attach already builds one; their assertions did not change.

**Not done.** The end-to-end run with the recorded speech: the orchestrator dropped it, as the owner
tests in the browser. The path from start to text was therefore not run for real here.

DECISION FLAGGED FOR REVIEW: an engine that was available is not probed again until a settings
change vs a periodic probe of it too. An endpoint that goes down later shows its reason when a
start or stop fails; the native probe blocks the server while `ffmpeg --version` runs.

## Tokens

- Implementer: not available.
