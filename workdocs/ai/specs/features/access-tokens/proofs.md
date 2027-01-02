# access-tokens proofs

**HEAD**: 1158d4464
**Tree**: dirty - src/frontend/src/environments/environment.ts, workdocs/ai/analisys/ANALYSIS-31-12-2026-dsh-model-catalog-library.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-ide-feature-comparison.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md, workdocs/ai/analisys/assets/promptmetheus/
**Shell**: /bin/sh
**Result**: 14 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run api / ✓ stores only the hash of the account token` | pass |
| C2 | `run api / ✓ signs in with the account token` | pass |
| C3 | `run api / ✓ tells a server token and limits wrong tokens` | pass |
| C4 | `run api / ✓ replaces the account token` | pass |
| C5 | `run api / ✓ keeps the token across a password change` | pass |
| C6 | `npm run test:frontend -- '../../../plugins/core/src/ui/components/onboarding-account/**/*.spec.ts'` | pass |
| C7 | `npm run test:frontend -- '../../../plugins/core/src/ui/components/account/**/*.spec.ts'` | pass |
| C8 | `npm run test:frontend -- 'src/app/pages/login/**/*.spec.ts'` | pass |
| C9 | `run api / ✓ logs no token` | pass |
| C10 | `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts` | pass |
| C11 | `npx vitest run tests/integration/server/account-door.test.ts tests/integration/server/account-auth.test.ts` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | pass |
| Build | `npm run lint` | pass |

## Output

`Run api` - exit 0

```
stderr | tests/integration/server/account-token.test.ts > account token > answers 503 when the account record cannot be read
ERROR - Unhandled error on POST /auth/account/token | Unhandled error on POST /auth/account/token - Stack trace:
Error: [AccountReadError][503] The account record cannot be read
 at AuthController.generateAccountToken (/home/demerson/development/pdm/harness/src/backend/server/auth/auth.controller.ts:410:39)
 at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
 at async file:///home/demerson/development/pdm/harness/node_modules/@nestjs/core/router/router-execution-context.js:97:48

stderr | tests/integration/server/account-token.test.ts > account token > answers 503 when the account record cannot be read
WARN TaskEngine<fs>.stop - stop method called when task engine was not running

stderr | tests/integration/server/account-token.test.ts > account token > keeps the token across a password change
WARN TaskEngine<fs>.stop - stop method called when task engine was not running

stderr | tests/integration/server/account-token.test.ts > account token > keeps the token across a password change
WARN TaskEngine<fs>.stop - stop method called when task engine was not running
```

`npm run test:frontend -- '../../../plugins/core/src/ui/components/onboarding-account/**/*.spec.ts'` - exit 0

```
    ../../plugins/workspaces/src/ui/components/list/list.component.ts:87:4:
      87 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:88:4:
      88 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
```

`npm run test:frontend -- '../../../plugins/core/src/ui/components/account/**/*.spec.ts'` - exit 0

```
    ../../plugins/workspaces/src/ui/components/list/list.component.ts:87:4:
      87 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:88:4:
      88 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
```

`npm run test:frontend -- 'src/app/pages/login/**/*.spec.ts'` - exit 0

```
    ../../plugins/workspaces/src/ui/components/list/list.component.ts:87:4:
      87 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:88:4:
      88 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
```

`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness


 Test Files  2 passed (2)
      Tests  126 passed (126)
   Start at  22:50:38
   Duration  3.04s (transform 146ms, setup 37ms, import 425ms, tests 2.73s, environment 0ms)
```

`npx vitest run tests/integration/server/account-door.test.ts tests/integration/server/account-auth.test.ts` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness


 Test Files  2 passed (2)
      Tests  22 passed (22)
   Start at  22:50:41
   Duration  26.37s (transform 3.17s, setup 33ms, import 1.33s, tests 50.52s, environment 0ms)
```
