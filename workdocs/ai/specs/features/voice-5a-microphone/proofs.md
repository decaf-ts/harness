# voice-5a-microphone proofs

**HEAD**: 51e96f1b
**Tree**: clean
**Shell**: /bin/sh
**Result**: 26 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run ui / ✓ M1 opens the chosen microphone when the card is drawn and lists again` | pass |
| C2 | `run ui / ✓ M2 lists the microphones by name` | pass |
| C3 | `run ui / ✓ M3 lights the bars by the level` | pass |
| C4 | `run ui / ✓ M4 changes the microphone and opens nothing for another field` | pass |
| C5 | `run ui / ✓ M5 follows the volume while it is open` | pass |
| C6 | `run ui / ✓ M6 follows the devices that come and go` | pass |
| C7 | `run ui / ✓ M7 releases the microphone when nobody looks` | pass |
| C8 | `run ui / ✓ M8 says what is wrong in the card` | pass |
| C9 | `run ui / ✓ M9 says when the filters do not apply` | pass |
| C10 | `run ui / ✓ M10 keeps the send button in the capture row` | pass |
| C11 | `run ui / ✓ M11 moves the bars with the engine of the browser` | pass |
| C12 | `run ui / ✓ M12 shows the busy bars until the text arrives` | pass |
| C13 | `run ui / ✓ M13 writes at the caret and does not send` | pass |
| C14 | `run ui / ✓ M14 cancels only a recording` | pass |
| C15 | `run ui / ✓ M15 starts and stops by press` | pass |
| C16 | `run ui / ✓ M16 records while the key is held` | pass |
| C17 | `run ui / ✓ M17 records with the default microphone when the chosen one is gone` | pass |
| C18 | `run ui / ✓ M18 says why it failed and tries again` | pass |
| C19 | `run ui / ✓ M19 listens in the language of the application` | pass |
| C20 | `run ui / ✓ M20 leaves no microphone open` | pass |
| C21 | `run ui / ✓ M21 chooses the way of the shortcut` | pass |
| C22 | `run server / ✓ M22 keeps the way of the shortcut` | pass |
| C23 | `run ui / ✓ M23 applies the filters and the normalization` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm --prefix plugins/voice run build` | pass |
| Build | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | pass |

## Output

`Run ui` - exit 0

```
    at untracked (file:///home/demerson/development/pdm/harness-voice-microphone/node_modules/@angular/core/fesm2022/_resource-chunk.mjs:65:10)
    at /home/demerson/development/pdm/harness-voice-microphone/src/ui/harness/workspaces/workspace.service.ts:467:7

stderr | ../../plugins/workspaces/src/ui/components/chat/chat.component.spec.ts > DcfHarnessWorkspacesChatComponent roll back against the session log > reports an error and rewinds nothing when the log does not know the reply
TypeError: this.api.sessionApprovals is not a function
    at _WorkspaceService.<anonymous> (/home/demerson/development/pdm/harness-voice-microphone/src/ui/harness/workspaces/workspace.service.ts:563:16)
    at Generator.next (<anonymous>)
    at /home/demerson/development/pdm/harness-voice-microphone/src/frontend/chunk-AHQJYZOQ.js:101:61
    at new ZoneAwarePromise (/home/demerson/development/pdm/harness-voice-microphone/node_modules/zone.js/fesm2015/zone.js:2701:25)
    at __async (/home/demerson/development/pdm/harness-voice-microphone/src/frontend/chunk-AHQJYZOQ.js:85:10)
    at _WorkspaceService.refreshPendingApprovals (/home/demerson/development/pdm/harness-voice-microphone/src/frontend/chunk-QUAS5K56.js:7266:45)
    at /home/demerson/development/pdm/harness-voice-microphone/src/ui/harness/workspaces/workspace.service.ts:473:34
    at untracked (file:///home/demerson/development/pdm/harness-voice-microphone/node_modules/@angular/core/fesm2022/_untracked-chunk.mjs:95:12)
    at untracked (file:///home/demerson/development/pdm/harness-voice-microphone/node_modules/@angular/core/fesm2022/_resource-chunk.mjs:65:10)
    at /home/demerson/development/pdm/harness-voice-microphone/src/ui/harness/workspaces/workspace.service.ts:467:7
```

`Run server` - exit 0

```
    ✓ allows the loopback address ::ffff:127.0.0.1
    ✓ refuses 192.168.0.10 with the machine-only reason (1 ms)
    ✓ refuses 10.0.0.2 with the machine-only reason
    ✓ refuses ::2 with the machine-only reason
    ✓ refuses ::ffff:192.168.0.10 with the machine-only reason
    ✓ refuses  with the machine-only reason
    ✓ refuses    with the machine-only reason (1 ms)
    ✓ refuses undefined with the machine-only reason
    ✓ refuses null with the machine-only reason

Test Suites: 9 passed, 9 total
Tests:       86 passed, 86 total
Snapshots:   0 total
Time:        6.489 s, estimated 7 s
Ran all test suites matching /tests/unit.
```
