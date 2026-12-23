# voice-2-local-engines proofs

**HEAD**: 23924964
**Tree**: dirty - src/frontend/src/environments/environment.ts, workdocs/ai/specs/features/voice-1-installer-and-health/evidence/
**Shell**: /bin/sh
**Result**: 36 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run settings / ✓ C1 an old row keeps its values` | pass |
| C2 | `run settings / ✓ C2 refuses a value outside the limits` | pass |
| C3 | `run settings / ✓ C3 never gives Portuguese to for-os` | pass |
| C4 | `run models / ✓ C4 lists the models and recommends one` | pass |
| C5 | `run models / ✓ C5 installs a model in the models folder` | pass |
| C6 | `run models / ✓ C6 removes a model` | pass |
| C7 | `run models / ✓ C7 keeps a model in use` | pass |
| C8 | `run engines / ✓ C8 whisper gets the model and the language` | pass |
| C9 | `run engines / ✓ C9 parakeet runs on the processor` | pass |
| C10 | `run engines / ✓ C10 loads the model once for a dictation` | pass |
| C11 | `run engines / ✓ C11 leaves nothing behind` | pass |
| C12 | `run engines / ✓ C12 names why there is no text` | pass |
| C13 | `run models / ✓ C13 the card decides the driver` | pass |
| C14 | `run models / ✓ C14 loads the pack before it is ready` | pass |
| C15 | `run models / ✓ C15 tries the next driver and ends in the processor` | pass |
| C16 | `run models / ✓ C16 names the packages of a missing library` | pass |
| C17 | `run engines / ✓ C17 the processor finishes the piece` | pass |
| C18 | `run models / ✓ C18 turns the acceleration off` | pass |
| C19 | `run audio / ✓ C19 cuts in the quietest moment` | pass |
| C20 | `run audio / ✓ C20 removes the words said twice` | pass |
| C21 | `run audio / ✓ C21 joins the pieces in order` | pass |
| C22 | `run audio / ✓ C22 drops what is invented in silence` | pass |
| C23 | `run engines / ✓ C23 automatic takes the first usable engine` | pass |
| C24 | `run engines / ✓ C24 automatic goes to the next engine` | pass |
| C25 | `run engines / ✓ C25 an explicit choice never changes engine` | pass |
| C26 | `run server / ✓ C26 the browser engine takes no audio here` | pass |
| C27 | `run engines / ✓ C27 asks the endpoint for each piece` | pass |
| C28 | `run engines / ✓ C28 gives for-os a file and removes it` | pass |
| C29 | `run server / ✓ C29 says which engine a dictation uses` | pass |
| C30 | `run server / ✓ C30 checks the piece it receives` | pass |
| C31 | `run engines / ✓ C31 keeps speech and key out of the log` | pass |
| C32 | `run models / ✓ C32 the health list has the engines` | pass |
| C33 | `run server / ✓ C33 answers the statuses of models and card` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm --prefix plugins/voice run typecheck` | pass |
| Build | `npx eslint plugins/voice` | pass |

## Output

`Run settings` - exit 0

```
    ✓ dispose ends a recording nobody ended (1 ms)
    ✓ keeps one engine face while alive, so the model is prepared once
  for-os configuration
    ✓ is built in code from the settings, with no environment and no config file
    ✓ keeps auto language and the default microphone out of the configuration (1 ms)
    ✓ carries the key only for the remote backend, and never on the native one
    ✓ scrubs the capture environment down to what a microphone needs
  for-os and Portuguese
    ✓ C3 never gives Portuguese to for-os

Test Suites: 2 passed, 2 total
Tests:       43 passed, 43 total
Snapshots:   0 total
Time:        1.017 s
Ran all test suites matching tests/unit/voice-settings.test.ts|tests/unit/voice-engine-for-os.test.ts.
```

`Run models` - exit 0

```
    ✓ C18 turns the acceleration off (97 ms)

PASS tests/unit/voice-models.test.ts
  voice models
    ✓ C4 lists the models and recommends one (67 ms)
    ✓ C5 installs a model in the models folder (40 ms)
    ✓ C6 removes a model (18 ms)
    ✓ C7 keeps a model in use (33 ms)
    ✓ C32 the health list has the engines (10 ms)

Test Suites: 2 passed, 2 total
Tests:       10 passed, 10 total
Snapshots:   0 total
Time:        1.345 s
Ran all test suites matching tests/unit/voice-models.test.ts|tests/unit/voice-gpu.test.ts.
```

`Run engines` - exit 0

```

PASS tests/unit/voice-transcription.test.ts
  voice choice of the engine
    ✓ C23 automatic takes the first usable engine (37 ms)
    ✓ C24 automatic goes to the next engine (116 ms)
    ✓ C25 an explicit choice never changes engine (34 ms)
    ✓ C27 asks the endpoint for each piece (50 ms)
    ✓ C28 gives for-os a file and removes it (30 ms)
    ✓ C31 keeps speech and key out of the log (20 ms)

Test Suites: 2 passed, 2 total
Tests:       12 passed, 12 total
Snapshots:   0 total
Time:        3.016 s
Ran all test suites matching tests/unit/voice-worker.test.ts|tests/unit/voice-transcription.test.ts.
```

`Run audio` - exit 0

```
PASS tests/unit/voice-audio.test.ts
  the cut and the join of a long recording
    ✓ C19 cuts in the quietest moment (781 ms)
    ✓ C20 removes the words said twice (38 ms)
    ✓ C21 joins the pieces in order
    ✓ C22 drops what is invented in silence (2 ms)

Test Suites: 1 passed, 1 total
Tests:       4 passed, 4 total
Snapshots:   0 total
Time:        1.013 s
Ran all test suites matching tests/unit/voice-audio.test.ts.
```

`Run server` - exit 0

```
Env file not found: /home/demerson/development/pdm/harness/.claude/worktrees/5aeeac65/.env.local; using the template defaults (run `npm run onboard` to customize)
(node:879674) ExperimentalWarning: VM Modules is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
PASS tests/integration/server/voice-transcriptions.test.ts
  harness server integration: voice pieces, models and card
    ✓ C26 the browser engine takes no audio here (45 ms)
    ✓ C29 says which engine a dictation uses (24 ms)
    ✓ C30 checks the piece it receives (39 ms)
    ✓ C33 answers the statuses of models and card (78 ms)

Test Suites: 1 passed, 1 total
Tests:       4 passed, 4 total
Snapshots:   0 total
Time:        3.051 s
Ran all test suites matching tests/integration/server/voice-transcriptions.test.ts.
```
