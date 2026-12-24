# voice-5e-cards-and-start proofs

**HEAD**: 28823b6a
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
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P8 says why the browser is used 219ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P8 reads the health again after the engine or the Whisper model is saved 214ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > S6 warns that the engine does not know the language 181ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > S7 names the language in the sentence 169ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P9 dictates with the browser in its place 146ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > P10 says when nothing can recognise 127ms
 ✓ |harness-client| ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > says the failure of a local engine once, in the language of the application 315ms

 Test Files  5 passed (5)
      Tests  96 passed (96)
   Start at  23:23:30
   Duration  18.63s (transform 4.89s, setup 983ms, import 10.98s, tests 19.92s, environment 1.43s)


vite-runner memory (8 workers): min: 0.7 GB, avg: 3.7 GB, max: 6.0 GB
```

`Run server` - exit 0

```
    ✓ allows the loopback address ::ffff:127.0.0.1
    ✓ refuses 192.168.0.10 with the machine-only reason
    ✓ refuses 10.0.0.2 with the machine-only reason (1 ms)
    ✓ refuses ::2 with the machine-only reason
    ✓ refuses ::ffff:192.168.0.10 with the machine-only reason
    ✓ refuses  with the machine-only reason
    ✓ refuses    with the machine-only reason
    ✓ refuses undefined with the machine-only reason
    ✓ refuses null with the machine-only reason

Test Suites: 9 passed, 9 total
Tests:       101 passed, 101 total
Snapshots:   0 total
Time:        10.693 s, estimated 11 s
Ran all test suites matching /tests/unit.
```

`Run bin` - exit 0

```
    ✓ feeds a moved API port to the frontend patch (91 ms)
    ✓ passes --port to ng serve when the web port moves (90 ms)
    ✓ opens the frontend in Chrome after the delay with an unref'ed timer (4034 ms)
    ✓ logs the manual URL when Chrome is not installed (4035 ms)
    ✓ logs the manual URL and keeps the exit code when the browser cannot start (4035 ms)
    ✓ S8 builds what is older than its source (254 ms)
    ✓ S9 does not start on a build that failed (166 ms)
    ✓ S9 puts environment.ts back and builds again after a cut (1068 ms)
    ✓ skips Chrome when HARNESS__OPEN_BROWSER is false (4036 ms)

Test Suites: 1 passed, 1 total
Tests:       22 passed, 22 total
Snapshots:   0 total
Time:        24.86 s
Ran all test suites matching tests/unit/bin/ng-serve.
```
