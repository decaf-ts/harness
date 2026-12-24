# voice-5b-engine-rules proofs

**HEAD**: 7fa813fb
**Tree**: clean
**Shell**: /bin/sh
**Result**: 16 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run server / ✓ N1 automatic follows the constant, for-os first` | pass |
| C2 | `run server / ✓ N2 automatic goes on when for-os fails` | pass |
| C3 | `run server / ✓ N3 gives each engine the recording it takes` | pass |
| C4 | `run server / ✓ N4 cuts for-os at 30 minus 1` | pass |
| C5 | `run ui / ✓ N5 sends the whole recording once` | pass |
| C6 | `run host / ✓ N6 takes the raw recording` | pass |
| C7 | `run server / ✓ N7 gives a long recording more time` | pass |
| C8 | `run server / ✓ N8 has no longest recording to choose` | pass |
| C8 | `run ui / ✓ N8 ends a forgotten recording at 600 seconds` | pass |
| C9 | `run ui / ✓ N9 tests the capture under the language` | pass |
| C10 | `run ui / ✓ N10 names the engine as soon as it is chosen` | pass |
| C11 | `run ui / ✓ N11 shows the engines of each option` | pass |
| C12 | `run ui / ✓ N12 says the engines in words` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm --prefix plugins/voice run build` | pass |
| Build | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | pass |

## Output

`Run server` - exit 0

```
    ✓ allows the loopback address ::ffff:127.0.0.1
    ✓ refuses 192.168.0.10 with the machine-only reason (1 ms)
    ✓ refuses 10.0.0.2 with the machine-only reason
    ✓ refuses ::2 with the machine-only reason
    ✓ refuses ::ffff:192.168.0.10 with the machine-only reason
    ✓ refuses  with the machine-only reason
    ✓ refuses    with the machine-only reason
    ✓ refuses undefined with the machine-only reason
    ✓ refuses null with the machine-only reason

Test Suites: 9 passed, 9 total
Tests:       91 passed, 91 total
Snapshots:   0 total
Time:        11.321 s, estimated 12 s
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

`Run host` - exit 0

```
    INFO HarnessServerBootstrap - Harness server stopped

      at Proxy.write (node_modules/@decaf-ts/logging/src/logging.ts:553:5)

(node:37067) ExperimentalWarning: VM Modules is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
PASS tests/unit/server/voice-raw-body.test.ts
  harness server: the raw body of a recording
    ✓ N6 takes the raw recording (189 ms)

Test Suites: 1 passed, 1 total
Tests:       1 passed, 1 total
Snapshots:   0 total
Time:        3.629 s
Ran all test suites matching tests/unit/server/voice-raw-body.
```
