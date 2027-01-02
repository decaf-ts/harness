# split-long-files proofs

**HEAD**: 41564b557
**Tree**: dirty - src/frontend/src/environments/environment.ts, workdocs/ai/specs/features/split-long-files/proofs.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-dsh-model-catalog-library.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-ide-feature-comparison.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md
**Shell**: /bin/sh
**Result**: 15 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `node -e "const s=require('fs').readFileSync('eslint.max-lines.js','utf8');for(const p of ['src/shared/session/` | pass |
| C2 | `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs lines` | pass |
| C3 | `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs exports` | pass |
| C4 | `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs moved 7ddb08a24` | pass |
| C5 | `run unit / Test Files 9 passed (9)` | pass |
| C5 | `run unit / Tests 61 passed (61)` | pass |
| C5 | `run integration / Test Files 7 passed (7)` | pass |
| C5 | `run integration / Tests 73 passed (73)` | pass |
| C6 | `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs tests 7ddb08a24` | pass |
| C7 | `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs layout` | pass |
| C8 | `npm run test:circular` | pass |
| C9 | `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs shape 7ddb08a24` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | pass |
| Build | `NODE_OPTIONS=--max-old-space-size=16384 npm run lint` | pass |

## Output

`Run unit` - exit 0

```
 at async /home/demerson/development/pdm/harness/src/backend/core/agent/AgentLoopService.ts:913:16

stderr | tests/unit/core/agent/turn-activity.test.ts > Agent turn activity events > does not leave the session running when a handler of its events throws
ERROR EventBus.dispatch - Event "session/event" dispatch failed | Event "session/event" dispatch failed - Stack trace:
Error: [EventDispatchError][500] Event "session/event" dispatch failed: broken handler
 at asHarnessError (/home/demerson/development/pdm/harness/src/shared/errors.ts:350:10)
 at EventBus.dispatchNow (/home/demerson/development/pdm/harness/src/backend/core/events/EventBus.ts:335:23)
 at process.processTicksAndRejections (node:internal/process/task_queues:104:5)

stderr | tests/unit/core/agent/turn-activity.test.ts > Agent turn activity events > does not leave the session running when a handler of its events throws
ERROR AgentLoopService.runTurn - Agent turn "ae065291-2095-4ce0-91af-f0e66b03ec19" failed | Agent turn "ae065291-2095-4ce0-91af-f0e66b03ec19" failed - Stack trace:
Error: [EventDispatchError][500] Event "session/event" dispatch failed: broken handler
 at asHarnessError (/home/demerson/development/pdm/harness/src/shared/errors.ts:350:10)
 at EventBus.dispatchNow (/home/demerson/development/pdm/harness/src/backend/core/events/EventBus.ts:335:23)
 at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
```

`Run integration` - exit 0

```
 at canActivateFn (file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/router/router-execution-context.js:250:59)
 at file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/router/router-execution-context.js:112:37
 at file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/router/router-proxy.js:6:23
 at AsyncResource.runInAsyncScope (node:async_hooks:227:14)
 at file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/router/router-explorer.js:311:58
 at WorkspaceChecksController.run (file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/router/router-explorer.js:268:162)

stderr | tests/integration/core/task/task-checks-runs.test.ts > TaskChecksService runs > a store that fails does not change a result
WARN [2027-01-02T00:35:40.970Z] TaskChecksService - Could not keep the start of a check run {"error":"store down"}

stderr | tests/integration/core/task/task-checks-runs.test.ts > TaskChecksService runs > a store that fails does not change a result
WARN [2027-01-02T00:35:40.992Z] TaskChecksService - Could not keep the end of a check run {"error":"store down"}

stderr | tests/integration/server/workspace-checks.test.ts
WARN TaskEngine<ram>.stop - stop method called when task engine was not running
```

`node -e "const s=require('fs').readFileSync('eslint.max-lines.js','utf8');for(const p of ['src/shared/session/` - exit 0

```
  393:28  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  394:21  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  395:33  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  457:60  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  469:73  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  489:29  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  490:26  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  501:29  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  502:26  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any

/home/demerson/development/pdm/harness/src/frontend/src/app/transport/session.follower.ts
   23:33  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any
  173:42  warning  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any

✖ 41 problems (0 errors, 41 warnings)
```

`node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs lines` - exit 0

```
19 files of lot 1 (17 new, 2 class files), each at most 1500 lines
```

`node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs exports` - exit 0

```
shared exports equal to 7ddb08a24 (390 names), 3 helpers absent
```

`node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs moved 7ddb08a24` - exit 0

```
140 moved declarations have the same body, comments and export status
```

`node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs tests 7ddb08a24` - exit 0

```
12 test files changed only in imports; tests/unit/structure/import-boundaries.test.ts only added cases
```

`node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs layout` - exit 0

```
layout matches the plan; no index.ts or re-export file added
```

`npm run test:circular` - exit 0

```
> @decaf-ts/harness@0.5.3 test:circular
> dpdm -T --no-warning --no-tree ./src/index.ts

• Circular Dependencies
  ✅ Congratulations, no circular dependency was found in your project.

- Start analyzing dependencies...
✔ [54/54] Analyze done!
```

`node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs shape 7ddb08a24` - exit 0

```
diff shape is imports, exports, LONG_FILES, docs and split files only
```
