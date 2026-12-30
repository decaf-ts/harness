# voice-5d-replace-models proofs

**HEAD**: a736dde4
**Tree**: clean
**Shell**: /bin/sh
**Result**: 10 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run ui / ✓ R1 asks before it downloads another Whisper model` | pass |
| C2 | `run ui / ✓ R2 downloads with the answer of the user` | pass |
| C3 | `run server / ✓ R3 removes the old models at the end` | pass |
| C4 | `run server / ✓ R4 keeps the old models when the download does not end well` | pass |
| C5 | `run server / ✓ R5 passes the place of the active model to the new one` | pass |
| C6 | `run server / ✓ R6 waits for a model in use` | pass |
| C7 | `run server / ✓ R7 refuses a wrong list` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm --prefix plugins/voice run build` | pass |
| Build | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | pass |

## Output

`Run ui` - exit 0

```
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P7 lists five engines 79ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P8 says why the browser is used 232ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P8 reads the health again after the engine or the Whisper model is saved 220ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P9 dictates with the browser in its place 150ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P10 says when nothing can recognise 128ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > shows a Whisper model as active only while Whisper is chosen 367ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > says the failure of a local engine once, in the language of the application 325ms

 Test Files  5 passed (5)
      Tests  90 passed (90)
   Start at  22:50:03
   Duration  18.87s (transform 5.48s, setup 942ms, import 11.57s, tests 20.09s, environment 1.47s)


vite-runner memory (8 workers): min: 0.8 GB, avg: 3.6 GB, max: 5.7 GB
```

`Run server` - exit 0

```
    ✓ allows the loopback address ::ffff:127.0.0.1
    ✓ refuses 192.168.0.10 with the machine-only reason
    ✓ refuses 10.0.0.2 with the machine-only reason
    ✓ refuses ::2 with the machine-only reason
    ✓ refuses ::ffff:192.168.0.10 with the machine-only reason (1 ms)
    ✓ refuses  with the machine-only reason
    ✓ refuses    with the machine-only reason
    ✓ refuses undefined with the machine-only reason
    ✓ refuses null with the machine-only reason

Test Suites: 9 passed, 9 total
Tests:       100 passed, 100 total
Snapshots:   0 total
Time:        10.795 s, estimated 11 s
Ran all test suites matching /tests/unit.
```
