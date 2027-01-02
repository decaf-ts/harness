# /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/workdocs/ai/specs/features/prompt-studio-code-evaluator proofs

**HEAD**: 48e196d78
**Tree**: clean
**Shell**: /bin/sh
**Result**: 48 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in network "file read" envir` | pass |
| C2 | `test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in IsolatedVmCodeSandboxEval` | pass |
| C3 | `test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in "--omit=optional" "--igno` | pass |
| C4 | `run ps-code-sandbox / ✓ [C4]` | pass |
| C4 | `test -s workdocs/ai/specs/STATE.md && grep -qi "code evaluator" workdocs/ai/specs/STATE.md && grep -Eqi "isola` | pass |
| C5 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-form/*.spec.ts'` | pass |
| C6 | `run ps-code / ✓ [C6]` | pass |
| C7 | `run ps-code / ✓ [C7]` | pass |
| C8 | `run ps-code / ✓ [C8]` | pass |
| C9 | `run ps-code / ✓ [C9]` | pass |
| C10 | `run ps-code / ✓ [C10]` | pass |
| C11 | `run ps-code / ✓ [C11]` | pass |
| C12 | `run ps-code / ✓ [C12]` | pass |
| C13 | `run ps-code / ✓ [C13]` | pass |
| C14 | `run ps-code-sandbox / ✓ [C14]` | pass |
| C15 | `run ps-code-sandbox / ✓ [C15]` | pass |
| C16 | `run ps-code-sandbox / ✓ [C16]` | pass |
| C17 | `run ps-code-sandbox / ✓ [C17]` | pass |
| C18 | `run ps-code-sandbox / ✓ [C18]` | pass |
| C19 | `run ps-code / ✓ [C19]` | pass |
| C20 | `run ps-code / ✓ [C20]` | pass |
| C21 | `run ps-code / ✓ [C21]` | pass |
| C22 | `run ps-code / ✓ [C22]` | pass |
| C23 | `run ps-code-sandbox / ✓ [C23]` | pass |
| C24 | `run ps-code-sandbox / ✓ [C24]` | pass |
| C25 | `run ps-code / ✓ [C25]` | pass |
| C26 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'` | pass |
| C27 | `run ps-code / ✓ [C27]` | pass |
| C28 | `npx vitest run tests/unit/structure/own-texts.test.ts` | pass |
| C29 | `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` | pass |
| C30 | `test -s plugins/prompt-studio/src/ui/components/evaluator-form/README.md && grep -qi "code" workdocs/ai/skills` | pass |
| C31 | `run ps-code-sandbox / ✓ [C31]` | pass |
| C32 | `run ps-code-sandbox / ✓ [C32]` | pass |
| C33 | `run ps-code-sandbox / ✓ [C33]` | pass |
| C34 | `run ps-code-sandbox / ✓ [C34]` | pass |
| C34 | `grep -qi "plain .node." workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md` | pass |
| C35 | `run ps-code-sandbox / ✓ [C35]` | pass |
| C36 | `run ps-code / ✓ [C36]` | pass |
| C36 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'` | pass |
| C37 | `run ps-code-sandbox / ✓ [C37]` | pass |
| C38 | `grep -qi "NOT a security boundary" plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -` | pass |
| C39 | `run ps-code-sandbox / ✓ [C39]` | pass |
| Build | `npm --prefix harness-plugin-sdk run build` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | pass |
| Build | `npm run build:plugins` | pass |
| Build | `npx eslint src plugins harness-plugin-sdk desktop/server` | pass |
| Build | `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk` | pass |

## Output

`Run ps-code-sandbox` - exit 0

```

stdout | tests/integration/plugins/prompt-studio/prompt-studio-code-sandbox.test.ts > Prompt Studio code evaluator sandbox
INFO [2027-01-02T04:52:44.625Z] MockLlmService.shutdown - Shutting down...

stdout | tests/integration/plugins/prompt-studio/prompt-studio-code-sandbox.test.ts > Prompt Studio code evaluator sandbox
INFO [2027-01-02T04:52:44.625Z] HarnessServerBootstrap - Harness server stopped


 Test Files  2 passed (2)
      Tests  27 passed (27)
   Start at  01:52:35
   Duration  8.88s (transform 61ms, setup 20ms, import 733ms, tests 16.18s, environment 0ms)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-code-sandbox.test.ts > Prompt Studio code evaluator sandbox
WARN [2027-01-02T04:52:44.620Z] TaskEngine<ram>.stop - stop method called when task engine was not running
```

`Run ps-code` - exit 0

```

stdout | tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts > Prompt Studio code evaluator
INFO [2027-01-02T04:52:48.528Z] HarnessServerBootstrap - Harness server stopped

 ✓ |main| tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts > Prompt Studio code evaluator > [C25] importing a project file with a code evaluator stores it turned off and the answer says so 29ms
 ✓ |main| tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts > Prompt Studio code evaluator > [C27] the evaluator routes with kind code answer 403 to an admitted limited remote device 8ms
 ✓ |main| tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts > Prompt Studio code evaluator > [C36] enabling a code evaluator requires confirmCode and baseUpdatedAt, stale code answers 409 and fresh code turns on 53ms

 Test Files  1 passed (1)
      Tests  15 passed (15)
   Start at  01:52:45
   Duration  3.49s (transform 37ms, setup 15ms, import 550ms, tests 2.84s, environment 0ms)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-code-evaluator.test.ts > Prompt Studio code evaluator
WARN [2027-01-02T04:52:48.523Z] TaskEngine<ram>.stop - stop method called when task engine was not running
```

`test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in network "file read" envir` - exit 0

```
(no output)
```

`test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in IsolatedVmCodeSandboxEval` - exit 0

```
(no output)
```

`test -s workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md && for k in "--omit=optional" "--igno` - exit 0

```
(no output)
```

`test -s workdocs/ai/specs/STATE.md && grep -qi "code evaluator" workdocs/ai/specs/STATE.md && grep -Eqi "isola` - exit 0

```
(no output)
```

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-form/*.spec.ts'` - exit 0

```
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

stderr | ../../plugins/prompt-studio/src/ui/components/evaluator-form/evaluator-form.component.spec.ts > DcfHarnessEvaluatorFormComponent > keeps editing and cancels a pending navigation when the discard question closes by its X
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

stderr | ../../plugins/prompt-studio/src/ui/components/evaluator-form/evaluator-form.component.spec.ts > DcfHarnessEvaluatorFormComponent > re-binds the fields to the draft after a cancelled navigation
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

stderr | ../../plugins/prompt-studio/src/ui/components/evaluator-form/evaluator-form.component.spec.ts > DcfHarnessEvaluatorFormComponent > shows translated dialog titles for the discard and delete confirmations
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

stderr | ../../plugins/prompt-studio/src/ui/components/evaluator-form/evaluator-form.component.spec.ts > DcfHarnessEvaluatorFormComponent > asks before a browser reload and before a route leaves while the form is dirty
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956
```

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'` - exit 0

```
         ╵     ~~~~~~~~~~~~~~~~~~~~~~


▲ [WARNING] NG8113: DcfLabelComponent is not used within the template of DcfHarnessWorkspacesListComponent [plugin angular-compiler]

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:88:4:
      88 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
stderr | ../../plugins/prompt-studio/src/ui/components/evaluator-list/evaluator-list.component.spec.ts > DcfHarnessEvaluatorListComponent > [C14] Edit reopens the form after keeping the typed edits from the X and after discarding
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956
```

`npx vitest run tests/unit/structure/own-texts.test.ts` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio


 Test Files  1 passed (1)
      Tests  214 passed (214)
   Start at  01:54:07
   Duration  286ms (transform 15ms, setup 13ms, import 132ms, tests 51ms, environment 0ms)
```

`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio


 Test Files  3 passed (3)
      Tests  130 passed (130)
   Start at  01:54:08
   Duration  8.06s (transform 169ms, setup 35ms, import 642ms, tests 10.66s, environment 0ms)
```

`test -s plugins/prompt-studio/src/ui/components/evaluator-form/README.md && grep -qi "code" workdocs/ai/skills` - exit 0

```
(no output)
```

`grep -qi "plain .node." workdocs/ai/specs/features/prompt-studio-code-evaluator/spike.md` - exit 0

```
(no output)
```

`grep -qi "NOT a security boundary" plugins/prompt-studio/src/backend/services/CodeEvaluatorRunner.ts && grep -` - exit 0

```
(no output)
```
