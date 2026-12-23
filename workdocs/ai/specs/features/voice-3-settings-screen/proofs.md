# voice-3-settings-screen proofs

**HEAD**: 8fa6b5d8
**Tree**: dirty - workdocs/ai/specs/features/voice-1-installer-and-health/evidence/, workdocs/ai/specs/features/voice-2-local-engines/evidence/
**Shell**: /bin/sh
**Result**: 32 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run screen / ✓ C1 draws the cards in order` | pass |
| C2 | `run screen / ✓ C2 lists the engines` | pass |
| C3 | `run screen / ✓ C3 shows the remote fields only for the remote engine` | pass |
| C4 | `run screen / ✓ C4 keeps the limits for every engine` | pass |
| C5 | `run screen / ✓ C5 saves the field that changed` | pass |
| C6 | `run screen / ✓ C6 restores one card` | pass |
| C7 | `run screen / ✓ C7 takes a function key` | pass |
| C8 | `run screen / ✓ C8 says that it is reading and that it failed` | pass |
| C9 | `run screen / ✓ C9 has every text in the two languages` | pass |
| C10 | `run screen / ✓ C10 draws the card only when there is one` | pass |
| C11 | `run screen / ✓ C11 shows the driver being installed` | pass |
| C12 | `run screen / ✓ C12 downloads, activates and removes a model` | pass |
| C13 | `run screen / ✓ C13 an active model chooses its engine` | pass |
| C14 | `run screen / ✓ C14 draws the health rows` | pass |
| C15 | `run screen / ✓ C15 gives the command when the password was not given` | pass |
| C16 | `run screen / ✓ C16 asks only while something runs` | pass |
| C17 | `run screen / ✓ C17 lists the microphones` | pass |
| C18 | `run capture / ✓ C18 records with the chosen filters` | pass |
| C19 | `run screen / ✓ C19 does not open the microphone by itself` | pass |
| C20 | `run screen / ✓ C20 tests the chosen engine` | pass |
| C21 | `run screen / ✓ C21 tests the recognition of the browser` | pass |
| C22 | `run capture / ✓ C22 ends in silence or at the limit` | pass |
| C23 | `run screen / ✓ C23 says what is wrong with the microphone` | pass |
| C24 | `run capture / ✓ C24 loses only the piece that failed` | pass |
| C25 | `run capture / ✓ C25 releases the microphone` | pass |
| C26 | `run screen / ✓ C26 never writes in the chat` | pass |
| C27 | `run structure / ✓ C27 the voice section is a layout` | pass |
| C28 | `run structure / ✓ one file of the plugin imports for-os, and it is not enabled by default` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm --prefix plugins/voice run typecheck` | pass |
| Build | `npx eslint plugins/voice` | pass |
| Build | `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 / grep 'error TS' / grep -vc TS6059)" = ` | pass |

## Output

`Run screen` - exit 0

```
 ✓  harness-client  ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > C17 saves each control of the microphone 149ms
 ✓  harness-client  ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > C19 does not open the microphone by itself 68ms
 ✓  harness-client  ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > C20 tests the chosen engine 298ms
 ✓  harness-client  ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > C21 tests the recognition of the browser 96ms
 ✓  harness-client  ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > C23 says what is wrong with the microphone 592ms
 ✓  harness-client  ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > C25 releases the microphone on Escape and when the section closes 122ms
 ✓  harness-client  ../../plugins/voice/src/ui/layout/VoiceLayoutModel.spec.ts > voice section of the settings > C26 never writes in the chat 104ms

 Test Files  2 passed (2)
      Tests  52 passed (52)
   Start at  13:36:39
   Duration  8.12s (transform 2.33s, setup 351ms, import 3.55s, tests 6.02s, environment 544ms)


vite-runner memory (8 workers): min: 0.8 GB, avg: 2.9 GB, max: 4.3 GB
```

`Run capture` - exit 0

```

 RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/5aeeac65/src/frontend

 ✓  harness-client  ../../plugins/voice/src/ui/helpers/dictation.spec.ts > DictationRun > C18 records with the chosen filters 11ms
 ✓  harness-client  ../../plugins/voice/src/ui/helpers/dictation.spec.ts > DictationRun > C22 ends in silence or at the limit 3ms
 ✓  harness-client  ../../plugins/voice/src/ui/helpers/dictation.spec.ts > DictationRun > C24 loses only the piece that failed 225ms
 ✓  harness-client  ../../plugins/voice/src/ui/helpers/dictation.spec.ts > DictationRun > C25 releases the microphone 52ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  13:37:07
   Duration  975ms (transform 75ms, setup 227ms, import 66ms, tests 293ms, environment 285ms)


vite-runner memory (8 workers): min: 0.7 GB, avg: 2.3 GB, max: 3.1 GB
```

`Run structure` - exit 0

```

PASS tests/unit/structure/plugin-list.test.ts
  the list of plugins of the application
    ✓ holds the plugins that have src/ui/plugin.ts (4 ms)
    ✓ gives the build a path to an existing file for every package of the list (169 ms)
    ✓ is the only file of the application that names them (44 ms)
    ✓ no file of the application, its build or the catalogue names a reference plugin (887 ms)
    ✓ is written before the start, the builds and the front-end tests (1 ms)
    ✓ gets a plugin added to the folder, in the order of the folders, and refuses one without its class (51 ms)

Test Suites: 16 passed, 16 total
Tests:       92 passed, 92 total
Snapshots:   0 total
Time:        1.831 s
Ran all test suites matching tests/unit/structure.
```
