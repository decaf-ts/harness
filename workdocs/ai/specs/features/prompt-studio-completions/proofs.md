# /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/workdocs/ai/specs/features/prompt-studio-completions proofs

**HEAD**: 6d4312500
**Tree**: clean
**Shell**: /bin/sh
**Result**: 58 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run ps-completions / ✓ [C1]` | pass |
| C2 | `run ps-completions / ✓ [C2]` | pass |
| C3 | `run ps-completions / ✓ [C3]` | pass |
| C4 | `run ps-completions / ✓ [C4]` | pass |
| C5 | `run ps-completions / ✓ [C5]` | pass |
| C6 | `run ps-completions / ✓ [C6]` | pass |
| C7 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/rating/*.spec.ts'` | pass |
| C8 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'` | pass |
| C9 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C10 | `run ps-completions / ✓ [C10]` | pass |
| C11 | `run ps-completions / ✓ [C11]` | pass |
| C12 | `run ps-completions / ✓ [C12]` | pass |
| C13 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/fragments/*.spec.ts'` | pass |
| C14 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/fragments/*.spec.ts'` | pass |
| C15 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/prompt-dialog/*.spec.ts'` | pass |
| C16 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'` | pass |
| C17 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/version-history/*.spec.ts'` | pass |
| C18 | `run ps-completions / ✓ [C18]` | pass |
| C19 | `run ps-completions / ✓ [C19]` | pass |
| C20 | `run ps-completions / ✓ [C20]` | pass |
| C21 | `run ps-completions / ✓ [C21]` | pass |
| C22 | `run ps-completions / ✓ [C22]` | pass |
| C23 | `run ps-completions / ✓ [C23]` | pass |
| C24 | `run ps-completions / ✓ [C24]` | pass |
| C25 | `run ps-completions / ✓ [C25]` | pass |
| C26 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C27 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C28 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C29 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C30 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C31 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C32 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'` | pass |
| C33 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C34 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'` | pass |
| C35 | `run ps-completions / ✓ [C35]` | pass |
| C36 | `run ps-completions / ✓ [C36]` | pass |
| C37 | `run ps-completions / ✓ [C37]` | pass |
| C38 | `run ps-completions / ✓ [C38]` | pass |
| C39 | `run ps-completions / ✓ [C39]` | pass |
| C40 | `run ps-completions / ✓ [C40]` | pass |
| C41 | `run ps-completions / ✓ [C41]` | pass |
| C42 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C43 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'` | pass |
| C44 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C45 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/details/*.spec.ts'` | pass |
| C46 | `run ps-completions / ✓ [C46]` | pass |
| C47 | `run ps-completions / ✓ [C47]` | pass |
| C48 | `run ps-completions / ✓ [C48]` | pass |
| C49 | `run ps-search-perf / ✓ [C49]` | pass |
| C50 | `npx vitest run tests/unit/structure/own-texts.test.ts` | pass |
| C51 | `test -s plugins/prompt-studio/src/ui/components/rating/README.md && test -s plugins/prompt-studio/src/ui/compo` | pass |
| C52 | `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` | pass |
| Build | `npm --prefix harness-plugin-sdk run build` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | pass |
| Build | `npm run build:plugins` | pass |
| Build | `npx eslint src plugins harness-plugin-sdk desktop/server` | pass |
| Build | `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk` | pass |

## Output

`Run ps-completions` - exit 0

```

stdout | tests/integration/plugins/prompt-studio/prompt-studio-completions.test.ts > Prompt Studio completions
INFO [2027-01-01T20:13:15.233Z] MockLlmService.shutdown - Shutting down...

stdout | tests/integration/plugins/prompt-studio/prompt-studio-completions.test.ts > Prompt Studio completions
INFO [2027-01-01T20:13:15.233Z] HarnessServerBootstrap - Harness server stopped


 Test Files  1 passed (1)
      Tests  29 passed (29)
   Start at  17:13:06
   Duration  8.89s (transform 78ms, setup 18ms, import 658ms, tests 8.10s, environment 0ms)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-completions.test.ts > Prompt Studio completions
WARN [2027-01-01T20:13:15.227Z] TaskEngine<ram>.stop - stop method called when task engine was not running
```

`Run ps-search-perf` - exit 0

```

stdout | tests/integration/plugins/prompt-studio/prompt-studio-search-perf.test.ts > Prompt Studio completion search on the fs adapter
INFO [2027-01-01T20:13:30.766Z] MockLlmService.shutdown - Shutting down...

stdout | tests/integration/plugins/prompt-studio/prompt-studio-search-perf.test.ts > Prompt Studio completion search on the fs adapter
INFO [2027-01-01T20:13:30.766Z] HarnessServerBootstrap - Harness server stopped


 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  17:13:16
   Duration  14.15s (transform 574ms, setup 21ms, import 1.16s, tests 12.86s, environment 0ms)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-search-perf.test.ts > Prompt Studio completion search on the fs adapter
WARN [2027-01-01T20:13:30.759Z] TaskEngine<fs>.stop - stop method called when task engine was not running
```

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/rating/*.spec.ts'` - exit 0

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

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'` - exit 0

```

▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:88:4:
      88 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
```

`npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` - exit 0

```

Could not parse CSS stylesheet
Could not parse CSS stylesheet
stderr | src/app/pages/prompt-studio/PromptStudioPage.spec.ts > PromptStudioPage completion list controls > [C44] deleting all completions asks confirmation, cancels and confirms; a 409 keeps them and shows the error
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

Could not parse CSS stylesheet
Could not parse CSS stylesheet
stderr | src/app/pages/prompt-studio/PromptStudioPage.spec.ts > PromptStudioPage completion list controls > [C44] deleting all completions asks confirmation, cancels and confirms; a 409 keeps them and shows the error
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

Could not parse CSS stylesheet
Could not parse CSS stylesheet
stderr | src/app/pages/prompt-studio/PromptStudioPage.spec.ts > PromptStudioPage completion list controls > [C44] deleting all completions asks confirmation, cancels and confirms; a 409 keeps them and shows the error
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956
```

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/fragments/*.spec.ts'` - exit 0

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

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/prompt-dialog/*.spec.ts'` - exit 0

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

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/version-history/*.spec.ts'` - exit 0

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

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'` - exit 0

```
      87 │     DcfInputFieldComponent,
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:88:4:
      88 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
Not implemented: HTMLCanvasElement's getContext() method: without installing the canvas npm package
```

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/details/*.spec.ts'` - exit 0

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

`npx vitest run tests/unit/structure/own-texts.test.ts` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio


 Test Files  1 passed (1)
      Tests  214 passed (214)
   Start at  17:19:11
   Duration  301ms (transform 16ms, setup 13ms, import 142ms, tests 55ms, environment 0ms)
```

`test -s plugins/prompt-studio/src/ui/components/rating/README.md && test -s plugins/prompt-studio/src/ui/compo` - exit 0

```
(no output)
```

`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio


 Test Files  3 passed (3)
      Tests  130 passed (130)
   Start at  17:19:12
   Duration  8.68s (transform 213ms, setup 32ms, import 676ms, tests 11.33s, environment 0ms)
```
