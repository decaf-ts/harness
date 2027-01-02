# split-long-files proofs

**HEAD**: 6d320bd70
**Tree**: dirty - src/frontend/src/environments/environment.ts, workdocs/ai/analisys/ANALYSIS-31-12-2026-dsh-model-catalog-library.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-ide-feature-comparison.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md, workdocs/ai/analisys/assets/promptmetheus/
**Shell**: /bin/sh
**Result**: 43 pass, 0 fail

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
| C6 | `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs tests 7ddb08a24 41564b557` | pass |
| C7 | `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs layout` | pass |
| C8 | `npm run test:circular` | pass |
| C9 | `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs shape 7ddb08a24 41564b557` | pass |
| C10 | `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs lines && NODE_OPTIONS=--max-old-space-size` | pass |
| C11 | `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs exports` | pass |
| C12 | `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs moved` | pass |
| C13 | `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs layout` | pass |
| C14 | `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs tests 4adee4562 27af1c326` | pass |
| C15 | `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs naming` | pass |
| C16 | `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs shape 4adee4562 27af1c326` | pass |
| C17 | `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs queued` | pass |
| C18 | `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs cycles` | pass |
| C18 | `npm run test:circular` | pass |
| C19 | `run round-a-unit / Test Files 38 passed (38)` | pass |
| C19 | `run round-a-unit / Tests 572 passed (572)` | pass |
| C19 | `run round-a-integration / Test Files 29 passed / 1 skipped (30)` | pass |
| C19 | `run round-a-integration / Tests 184 passed / 1 skipped (185)` | pass |
| C20 | `npm run build:plugins` | pass |
| C21 | `(cd src/frontend && npx ng build)` | pass |
| C22 | `node workdocs/ai/specs/features/split-long-files/verify-home.cjs lines && NODE_OPTIONS=--max-old-space-size=16` | pass |
| C23 | `node workdocs/ai/specs/features/split-long-files/verify-home.cjs exports` | pass |
| C24 | `node workdocs/ai/specs/features/split-long-files/verify-home.cjs moved` | pass |
| C24 | `node workdocs/ai/specs/features/split-long-files/verify-home.cjs layout` | pass |
| C25 | `node workdocs/ai/specs/features/split-long-files/verify-home.cjs tests` | pass |
| C25 | `run home / Test Files 6 passed (6)` | pass |
| C25 | `run home / Tests 123 passed (123)` | pass |
| C26 | `run home / Test Files 6 passed (6)` | pass |
| C26 | `run home / Tests 123 passed (123)` | pass |
| C27 | `node workdocs/ai/specs/features/split-long-files/verify-home.cjs cycles` | pass |
| C27 | `npm run test:circular` | pass |
| C28 | `node workdocs/ai/specs/features/split-long-files/verify-home.cjs shape 27af1c326 586f0f229` | pass |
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
ERROR AgentLoopService.runTurn - Agent turn "58e953eb-1081-4f53-a2c9-2d744bbb36d0" failed | Agent turn "58e953eb-1081-4f53-a2c9-2d744bbb36d0" failed - Stack trace:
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
WARN [2027-01-02T03:14:19.192Z] TaskChecksService - Could not keep the start of a check run {"error":"store down"}

stderr | tests/integration/core/task/task-checks-runs.test.ts > TaskChecksService runs > a store that fails does not change a result
WARN [2027-01-02T03:14:19.213Z] TaskChecksService - Could not keep the end of a check run {"error":"store down"}

stderr | tests/integration/server/workspace-checks.test.ts
WARN TaskEngine<ram>.stop - stop method called when task engine was not running
```

`Run round-a-unit` - exit 0

```
stdout | tests/unit/core/workflow/run-state.test.ts > workflow run state listener > a listener that throws breaks no run
create ram adapter.anonymous - {"model":"WorkflowRunEvent","operation":"create"}

stdout | tests/unit/core/workflow/run-state.test.ts > workflow run state listener > a listener that throws breaks no run
create ram adapter.anonymous - {"model":"WorkflowRunEvent","operation":"create"}

·····································································································

 Test Files  38 passed (38)
      Tests  572 passed (572)
   Start at  00:14:23
   Duration  3.10s (transform 4.39s, setup 721ms, import 9.99s, tests 6.44s, environment 329ms)

stderr | tests/unit/core/workflow/run-state.test.ts > workflow run state listener > the listener hears a gate, the answer to it and the end, with the task
WARN LlmSelector.initialize - LLM provider "custom" has no adapter yet; its turns fail until it is configured
```

`Run round-a-integration` - exit 0

```

stderr | tests/integration/core/workflow/workflow-agent-block.test.ts > workflow agent block
WARN TaskEngine<ram>.stop - stop method called when task engine was not running

stderr | tests/integration/core/workflow/workflow-run-stream.test.ts > SAA-3643 integration: workflow live run streaming, cancel, failure, and replay
WARN TaskEngine<ram>.stop - stop method called when task engine was not running

stderr | tests/integration/core/workflow/workflow-cards.test.ts > workflow cards
WARN TaskEngine<ram>.stop - stop method called when task engine was not running

stderr | tests/integration/core/workflow/workflow-command.test.ts > WorkflowService command blocks > runs in the workspace of the project of the workflow
WARN LlmSelector.initialize - LLM provider "custom" has no adapter yet; its turns fail until it is configured

stderr | tests/integration/server/workflow-triggers.test.ts > workflow runs, pages and restores over HTTP
WARN TaskEngine<ram>.stop - stop method called when task engine was not running
```

`Run home` - exit 0

```
ERROR - Unhandled error on PUT /harness-home | Unhandled error on PUT /harness-home - Stack trace:
Error: [ApprovalUnauthorizedError][401] A valid human approval credential is required
 at ApprovalAccessService.grant (/home/demerson/development/pdm/harness/src/backend/server/auth/approval-access.ts:228:11)
 at ApprovalAccessService.verify (/home/demerson/development/pdm/harness/src/backend/server/auth/approval-access.ts:139:24)
 at HarnessHomeController.choose (/home/demerson/development/pdm/harness/src/backend/server/controllers/harness-home.controller.ts:69:36)
 at file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/router/router-execution-context.js:89:37
 at InterceptorsConsumer.transformDeferred (file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/interceptors/interceptors-consumer.js:57:29)
 at subscribeLevel (file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/interceptors/interceptors-consumer.js:24:32)
 at file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/interceptors/interceptors-consumer.js:44:65
 at AsyncResource.runInAsyncScope (node:async_hooks:227:14)
 at file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/interceptors/interceptors-consumer.js:113:27
 at Observable._subscribe (file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/interceptors/interceptors-consumer.js:44:53)

stderr | tests/integration/server/folders.test.ts > harness server integration: the global folder > M6 asks the approval credential before changing the folder
WARN TaskEngine<fs>.stop - stop method called when task engine was not running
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

`node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs tests 7ddb08a24 41564b557` - exit 0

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

`node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs shape 7ddb08a24 41564b557` - exit 0

```
diff shape is imports, exports, LONG_FILES, docs and split files only
```

`node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs lines && NODE_OPTIONS=--max-old-space-size` - exit 0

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

`node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs exports` - exit 0

```
public entries keep their names (3 entries); no helper exported
```

`node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs moved` - exit 0

```
all moved declarations of the 3 files keep their body, comments and export status
```

`node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs layout` - exit 0

```
layout matches the plan; no index.ts or re-export file added
```

`node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs tests 4adee4562 27af1c326` - exit 0

```
9 test files and 18 plugin specs changed only in imports and the SHIPPED_SOURCE_AND_COPY list
```

`node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs naming` - exit 0

```
decaf-naming.test.ts lists all 11 files of guard/
```

`node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs shape 4adee4562 27af1c326` - exit 0

```
diff shape is imports, exports, LONG_FILES, PARITY and the split files only
```

`node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs queued` - exit 0

```
queued files untouched: LlmService.ts, plugins/core/src/ui/api/types.ts
```

`node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs cycles` - exit 0

```
no runtime import cycle in the new folders
```

`npm run build:plugins` - exit 0

```
INFO [2027-01-02T03:17:38.958Z] BuildScripts.buildTs - Building harness-workflow 0.4.1-0 module (commonjs) in dev mode...
INFO [2027-01-02T03:17:39.676Z] BuildScripts.buildCjsFromEsm - Building harness-workflow 0.4.1-0 module (commonjs) from ESM output in dev mode...
INFO [2027-01-02T03:17:39.812Z] BuildScripts.buildTypes - Building harness-workflow 0.4.1-0 declaration files...
INFO [2027-01-02T03:17:40.527Z] BuildScripts.patchFiles - Patching @decaf-ts/harness-workflow 0.4.1-0 module in lib...
INFO [2027-01-02T03:17:40.591Z] Command - Scripts built successfully.

> @decaf-ts/harness-workspaces@0.3.1-0 build
> build-scripts --dev --buildMode build

INFO [2027-01-02T03:17:40.941Z] BuildScripts.buildTs - Building harness-workspaces 0.3.1-0 module (es2022) in dev mode...
INFO [2027-01-02T03:17:41.936Z] BuildScripts.buildTs - Building harness-workspaces 0.3.1-0 module (commonjs) in dev mode...
INFO [2027-01-02T03:17:42.561Z] BuildScripts.buildCjsFromEsm - Building harness-workspaces 0.3.1-0 module (commonjs) from ESM output in dev mode...
INFO [2027-01-02T03:17:42.624Z] BuildScripts.buildTypes - Building harness-workspaces 0.3.1-0 declaration files...
INFO [2027-01-02T03:17:43.227Z] BuildScripts.patchFiles - Patching @decaf-ts/harness-workspaces 0.3.1-0 module in lib...
INFO [2027-01-02T03:17:43.242Z] Command - Scripts built successfully.
```

`(cd src/frontend && npx ng build)` - exit 0

```
          ╵                ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfInputFieldComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:87:4:
      87 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:88:4:
      88 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~
```

`node workdocs/ai/specs/features/split-long-files/verify-home.cjs lines && NODE_OPTIONS=--max-old-space-size=16` - exit 0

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

`node workdocs/ai/specs/features/split-long-files/verify-home.cjs exports` - exit 0

```
home/index.ts keeps its 32 names from 27af1c326; no private name exported
```

`node workdocs/ai/specs/features/split-long-files/verify-home.cjs moved` - exit 0

```
69 moved declarations keep their body, comments and export status
```

`node workdocs/ai/specs/features/split-long-files/verify-home.cjs layout` - exit 0

```
layout matches the plan; old file gone; index.ts names the public exports
```

`node workdocs/ai/specs/features/split-long-files/verify-home.cjs tests` - exit 0

```
5 harness home tests and tests/unit/structure/child-environment.test.ts changed only in import paths and home file lists
```

`node workdocs/ai/specs/features/split-long-files/verify-home.cjs cycles` - exit 0

```
no runtime import cycle in home/; type-only modules use import type
```

`node workdocs/ai/specs/features/split-long-files/verify-home.cjs shape 27af1c326 586f0f229` - exit 0

```
diff shape is imports, LONG_FILES, PARITY and the split files only
```
