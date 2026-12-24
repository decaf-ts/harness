# voice-5e-cards-and-start proofs

**HEAD**: f44bf9d0
**Tree**: clean
**Shell**: /bin/sh
**Result**: 13 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run ui / ✓ S1 draws health first` | pass |
| C2 | `run ui / ✓ S2 shows the cards of the chosen engine` | pass |
| C3 | `run ui / ✓ S3 shows the health of the chosen engine` | pass |
| C4 | `run ui / ✓ S4 leaves no space for a hidden card` | pass |
| C5 | `run ui / ✓ S5 says that it is reading and that it failed` | pass |
| C6 | `run ui / ✓ S6 warns that the engine does not know the language` | pass |
| C7 | `run server / ✓ S7 gives one reason for any unknown language` | pass |
| C7 | `run ui / ✓ S7 names the language in the sentence` | pass |
| C8 | `run bin / ✓ S8 builds what is older than its source` | pass |
| C9 | `run bin / ✓ S9 does not start on a build that failed` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm --prefix plugins/voice run build` | pass |
| Build | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | pass |

## Output

`Run ui` - exit 0

```
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P8 says why the browser is used 220ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P8 reads the health again after the engine or the Whisper model is saved 221ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > S6 warns that the engine does not know the language 188ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > S7 names the language in the sentence 168ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P9 dictates with the browser in its place 151ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P10 says when nothing can recognise 130ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > says the failure of a local engine once, in the language of the application 322ms

 Test Files  5 passed (5)
      Tests  94 passed (94)
   Start at  23:04:44
   Duration  19.31s (transform 5.63s, setup 1.04s, import 12.01s, tests 20.55s, environment 1.45s)


vite-runner memory (8 workers): min: 0.8 GB, avg: 3.7 GB, max: 6.1 GB
```

`Run server` - exit 0

```
    ✓ allows the loopback address ::ffff:127.0.0.1
    ✓ refuses 192.168.0.10 with the machine-only reason
    ✓ refuses 10.0.0.2 with the machine-only reason
    ✓ refuses ::2 with the machine-only reason
    ✓ refuses ::ffff:192.168.0.10 with the machine-only reason
    ✓ refuses  with the machine-only reason (1 ms)
    ✓ refuses    with the machine-only reason
    ✓ refuses undefined with the machine-only reason
    ✓ refuses null with the machine-only reason

Test Suites: 9 passed, 9 total
Tests:       101 passed, 101 total
Snapshots:   0 total
Time:        11.034 s
Ran all test suites matching /tests/unit.
```

`Run bin` - exit 0

```
    ✓ exits 3 when the next 20 ports are also unavailable (89 ms)
    ✓ feeds a moved API port to the frontend patch (93 ms)
    ✓ passes --port to ng serve when the web port moves (91 ms)
    ✓ opens the frontend in Chrome after the delay with an unref'ed timer (4038 ms)
    ✓ logs the manual URL when Chrome is not installed (4034 ms)
    ✓ logs the manual URL and keeps the exit code when the browser cannot start (4033 ms)
    ✓ S8 builds what is older than its source (228 ms)
    ✓ S9 does not start on a build that failed (148 ms)
    ✓ skips Chrome when HARNESS__OPEN_BROWSER is false (4034 ms)

Test Suites: 1 passed, 1 total
Tests:       21 passed, 21 total
Snapshots:   0 total
Time:        23.781 s
Ran all test suites matching tests/unit/bin/ng-serve.
```
