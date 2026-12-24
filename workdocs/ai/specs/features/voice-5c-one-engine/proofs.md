# voice-5c-one-engine proofs

**HEAD**: 80a8caa9
**Tree**: clean
**Shell**: /bin/sh
**Result**: 13 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run server / ✓ P1 has no automatic mode` | pass |
| C2 | `run server / ✓ P2 falls to the browser and to no other engine` | pass |
| C3 | `run server / ✓ P3 leaves Portuguese to the browser` | pass |
| C4 | `run server / ✓ P4 uses the browser after an engine that failed` | pass |
| C5 | `run server / ✓ P5 saves the remote engine without an address` | pass |
| C6 | `run ui / ✓ P6 tells the language of the application` | pass |
| C7 | `run ui / ✓ P7 lists five engines` | pass |
| C8 | `run ui / ✓ P8 says why the browser is used` | pass |
| C9 | `run ui / ✓ P9 dictates with the browser in its place` | pass |
| C10 | `run ui / ✓ P10 says when nothing can recognise` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm --prefix plugins/voice run build` | pass |
| Build | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | pass |

## Output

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
    ✓ refuses null with the machine-only reason (1 ms)

Test Suites: 9 passed, 9 total
Tests:       89 passed, 89 total
Snapshots:   0 total
Time:        9.749 s, estimated 10 s
Ran all test suites matching /tests/unit.
```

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
