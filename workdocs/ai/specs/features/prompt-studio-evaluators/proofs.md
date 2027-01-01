# /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/workdocs/ai/specs/features/prompt-studio-evaluators proofs

**HEAD**: 944863fd9
**Tree**: clean
**Shell**: /bin/sh
**Result**: 64 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run ps-evaluators / ✓ [C1]` | pass |
| C2 | `run ps-evaluators / ✓ [C2]` | pass |
| C3 | `run ps-evaluators / ✓ [C3]` | pass |
| C4 | `run ps-evaluators / ✓ [C4]` | pass |
| C5 | `run ps-evaluators / ✓ [C5]` | pass |
| C6 | `run ps-evaluators / ✓ [C6]` | pass |
| C7 | `run ps-evaluators / ✓ [C7]` | pass |
| C8 | `run ps-evaluators / ✓ [C8]` | pass |
| C9 | `run ps-evaluators / ✓ [C9]` | pass |
| C10 | `run ps-evaluators / ✓ [C10]` | pass |
| C11 | `run ps-evaluators / ✓ [C11]` | pass |
| C12 | `run ps-evaluators / ✓ [C12]` | pass |
| C13 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'` | pass |
| C14 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-form/*.spec.ts'` | pass |
| C15 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'` | pass |
| C16 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-form/*.spec.ts'` | pass |
| C17 | `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'` | pass |
| C18 | `run ps-evaluators / ✓ [C18]` | pass |
| C19 | `run ps-evaluators / ✓ [C19]` | pass |
| C20 | `run ps-eval-types / ✓ [C20]` | pass |
| C21 | `run ps-eval-restart / ✓ [C21]` | pass |
| C22 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'` | pass |
| C23 | `run ps-eval-types / ✓ [C23]` | pass |
| C24 | `run ps-eval-types / ✓ [C24]` | pass |
| C25 | `run ps-eval-types / ✓ [C25]` | pass |
| C26 | `run eval-seam / ✓ [C26]` | pass |
| C27 | `run eval-seam / ✓ [C27]` | pass |
| C28 | `run ps-eval-types / ✓ [C28]` | pass |
| C29 | `run ps-eval-types / ✓ [C29]` | pass |
| C30 | `run ps-eval-types / ✓ [C30]` | pass |
| C31 | `run ps-eval-types / ✓ [C31]` | pass |
| C32 | `run ps-eval-types / ✓ [C32]` | pass |
| C33 | `run ps-evaluators / ✓ [C33]` | pass |
| C34 | `run ps-external / ✓ [C34]` | pass |
| C35 | `run ps-external / ✓ [C35]` | pass |
| C36 | `run ps-external / ✓ [C36]` | pass |
| C37 | `run ps-external / ✓ [C37]` | pass |
| C38 | `run ps-external / ✓ [C38]` | pass |
| C39 | `run ps-external / ✓ [C39]` | pass |
| C40 | `run ps-judge / ✓ [C40]` | pass |
| C41 | `run ps-judge / ✓ [C41]` | pass |
| C42 | `run ps-judge / ✓ [C42]` | pass |
| C43 | `run ps-judge / ✓ [C43]` | pass |
| C44 | `run ps-judge / ✓ [C44]` | pass |
| C45 | `run evals-judge / ✓ [C45]` | pass |
| C46 | `run evals-judge / ✓ [C46]` | pass |
| C47 | `run evals-judge / ✓ [C47]` | pass |
| C48 | `run evals-judge / ✓ [C48]` | pass |
| C49 | `run eval-seam / ✓ [C49]` | pass |
| C50 | `run eval-seam / ✓ [C50]` | pass |
| C51 | `grep -q '"yaml"' plugins/prompt-studio/package.json && grep -q '"fast-xml-parser"' plugins/prompt-studio/packa` | pass |
| C52 | `test -s workdocs/ai/artifacts/.history/BUG-31-12-2026-01-llm-judge-grader-fails-every-case.md && test -s workd` | pass |
| C53 | `npx vitest run tests/unit/structure/own-texts.test.ts` | pass |
| C54 | `test -s plugins/prompt-studio/src/ui/components/evaluator-list/README.md && test -s plugins/prompt-studio/src/` | pass |
| C55 | `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` | pass |
| C56 | `run ps-evaluators / ✓ [C56]` | pass |
| C57 | `run ps-evaluators / ✓ [C57]` | pass |
| C58 | `run ps-evaluators / ✓ [C58]` | pass |
| Build | `npm --prefix harness-plugin-sdk run build` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | pass |
| Build | `npm run build:plugins` | pass |
| Build | `npx eslint src plugins harness-plugin-sdk desktop/server` | pass |
| Build | `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk` | pass |

## Output

`Run ps-evaluators` - exit 0

```
 Test Files  1 passed (1)
      Tests  19 passed (19)
   Start at  20:40:28
   Duration  4.52s (transform 43ms, setup 14ms, import 574ms, tests 3.84s, environment 0ms)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-evaluators.test.ts > Prompt Studio evaluators > [C58] evaluation running and finished states publish changed() with no piece on the prompt item
ERROR [2027-01-01T23:40:32.525Z] - Unhandled error on GET /prompt-studio/completions/ | Unhandled error on GET /prompt-studio/completions/ - Stack trace:
NotFoundException: Cannot GET /prompt-studio/completions/

stderr | tests/integration/plugins/prompt-studio/prompt-studio-evaluators.test.ts > Prompt Studio evaluators > [C58] evaluation running and finished states publish changed() with no piece on the prompt item
ERROR [2027-01-01T23:40:32.555Z] - Unhandled error on GET /prompt-studio/completions/ | Unhandled error on GET /prompt-studio/completions/ - Stack trace:
NotFoundException: Cannot GET /prompt-studio/completions/

stderr | tests/integration/plugins/prompt-studio/prompt-studio-evaluators.test.ts > Prompt Studio evaluators
WARN [2027-01-01T23:40:32.838Z] TaskEngine<ram>.stop - stop method called when task engine was not running
```

`Run ps-eval-types` - exit 0

```

 ✓ |main| plugins/prompt-studio/tests/unit/evaluator-types.test.ts > Prompt Studio evaluator types > [C20] a time check without duration and a cost check with unknown price answer error, never failed 1ms
 ✓ |main| plugins/prompt-studio/tests/unit/evaluator-types.test.ts > Prompt Studio evaluator types > [C23] a text check applies mode, case and negate to the whole output 0ms
 ✓ |main| plugins/prompt-studio/tests/unit/evaluator-types.test.ts > Prompt Studio evaluator types > [C24] a length check compares each bound in its own unit 0ms
 ✓ |main| plugins/prompt-studio/tests/unit/evaluator-types.test.ts > Prompt Studio evaluator types > [C25] a number check requires one number with a dot decimal mark, then applies its bounds 0ms
 ✓ |main| plugins/prompt-studio/tests/unit/evaluator-types.test.ts > Prompt Studio evaluator types > [C28] a boolean check accepts true or false ignoring case and compares the expected value 0ms
 ✓ |main| plugins/prompt-studio/tests/unit/evaluator-types.test.ts > Prompt Studio evaluator types > [C29] a JSON check passes only when the whole trimmed output parses with the chosen root type 0ms
 ✓ |main| plugins/prompt-studio/tests/unit/evaluator-types.test.ts > Prompt Studio evaluator types > [C30] a format check passes only when the whole trimmed output is valid in the chosen format 4ms
 ✓ |main| plugins/prompt-studio/tests/unit/evaluator-types.test.ts > Prompt Studio evaluator types > [C31] a time check compares the stored duration in ms or s 0ms
 ✓ |main| plugins/prompt-studio/tests/unit/evaluator-types.test.ts > Prompt Studio evaluator types > [C32] a cost check compares the stored cost in the evaluator's currency, never converting 0ms

 Test Files  1 passed (1)
      Tests  9 passed (9)
   Start at  20:40:33
   Duration  322ms (transform 25ms, setup 13ms, import 213ms, tests 7ms, environment 0ms)
```

`Run ps-eval-restart` - exit 0

```
stdout | tests/integration/plugins/prompt-studio/prompt-studio-evaluator-restart.test.ts > Prompt Studio evaluator restart recovery > [C21] a server start sets every evaluation result left running to error with reason interrupted
INFO [2027-01-01T23:40:36.625Z] HarnessServerBootstrap - Harness server stopped

 ✓ |main| tests/integration/plugins/prompt-studio/prompt-studio-evaluator-restart.test.ts > Prompt Studio evaluator restart recovery > [C21] a server start sets every evaluation result left running to error with reason interrupted 1935ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  20:40:33
   Duration  2.65s (transform 73ms, setup 13ms, import 596ms, tests 1.96s, environment 0ms)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-evaluator-restart.test.ts > Prompt Studio evaluator restart recovery > [C21] a server start sets every evaluation result left running to error with reason interrupted
WARN [2027-01-01T23:40:36.282Z] TaskEngine<fs>.stop - stop method called when task engine was not running

stderr | tests/integration/plugins/prompt-studio/prompt-studio-evaluator-restart.test.ts > Prompt Studio evaluator restart recovery > [C21] a server start sets every evaluation result left running to error with reason interrupted
WARN [2027-01-01T23:40:36.622Z] TaskEngine<fs>.stop - stop method called when task engine was not running
```

`Run eval-seam` - exit 0

```
stdout | tests/unit/core/eval/eval-score-output.test.ts > EvalService scoreOutput seam > [C50] grade keeps the weighted average over score, counts an error grader as not passed with error: before the reason and scores the judge as (mean - 1) / 4
update [2027-01-01T23:40:37.488Z] ram adapter.anonymous - {"model":"EvalRun","operation":"update"}

stdout | tests/unit/core/eval/eval-score-output.test.ts > EvalService scoreOutput seam > [C50] grade keeps the weighted average over score, counts an error grader as not passed with error: before the reason and scores the judge as (mean - 1) / 4
read [2027-01-01T23:40:37.488Z] ram adapter.anonymous - {"model":"EvalRun","operation":"read","id":"ca3c4352-0939-45cb-8395-e583c26cafba"}

 ✓ |main| tests/unit/core/eval/eval-score-output.test.ts > EvalService scoreOutput seam > [C49] is public, reached by Service.get, and scores exact, contains, regex and schema as 1 passed or 0 failed 28ms
 ✓ |main| tests/unit/core/eval/eval-score-output.test.ts > EvalService scoreOutput seam > [C26] a regex check uses the core bounded worker and a time out answers status error 51ms
 ✓ |main| tests/unit/core/eval/eval-score-output.test.ts > EvalService scoreOutput seam > [C27] a schema check passes only when the output parses as a JSON object holding every required key 1ms
 ✓ |main| tests/unit/core/eval/eval-score-output.test.ts > EvalService scoreOutput seam > [C50] grade keeps the weighted average over score, counts an error grader as not passed with error: before the reason and scores the judge as (mean - 1) / 4 34ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  20:40:37
   Duration  438ms (transform 46ms, setup 13ms, import 221ms, tests 115ms, environment 0ms)
```

`Run ps-external` - exit 0

```
stdout | tests/integration/plugins/prompt-studio/prompt-studio-external.test.ts > Prompt Studio external evaluator
INFO [2027-01-01T23:40:43.611Z] MockLlmService.shutdown - Shutting down...

stdout | tests/integration/plugins/prompt-studio/prompt-studio-external.test.ts > Prompt Studio external evaluator
INFO [2027-01-01T23:40:43.611Z] HarnessServerBootstrap - Harness server stopped

 ✓ |main| tests/integration/plugins/prompt-studio/prompt-studio-external.test.ts > Prompt Studio external evaluator > [C39] sends no key, token, cookie or stored header and only the four body fields 129ms

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  20:40:37
   Duration  5.76s (transform 37ms, setup 14ms, import 537ms, tests 5.12s, environment 0ms)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-external.test.ts > Prompt Studio external evaluator
WARN [2027-01-01T23:40:43.606Z] TaskEngine<ram>.stop - stop method called when task engine was not running
```

`Run ps-judge` - exit 0

```
ERROR [2027-01-01T23:40:47.066Z] ChatCompletionsLlmService.stream - LLM stream failed | LLM stream failed - Stack trace:
Error: [ConnectionError][503] LLM request failed with status 500: {"error":{"message":"boom"}}
 at ChatCompletionsClient.stream (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/lib/esm/backend/core/llm/LlmService.js:894:23)
 at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
 at async ChatCompletionsLlmService.stream (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/lib/esm/backend/core/llm/LlmService.js:1389:30)
 at async runJudgeScore (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/lib/esm/backend/core/eval/judge-score.js:136:20)
 at async runJudge (file:///tmp/harness-ps-judge-BtN5O0/home/plugins/module-cache/decaf-ts_harness-prompt-studio/cdb65e2c7c6798daf1b6e9bf9250a86a9014b82ab11621567beb659072c97eb0/fs/home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/plugins/prompt-studio/dist/backend/services/evaluator-types.js:349:20)
 at async evaluateEvaluator (file:///tmp/harness-ps-judge-BtN5O0/home/plugins/module-cache/decaf-ts_harness-prompt-studio/cdb65e2c7c6798daf1b6e9bf9250a86a9014b82ab11621567beb659072c97eb0/fs/home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/plugins/prompt-studio/dist/backend/services/evaluator-types.js:411:24)
 at async runOne (file:///tmp/harness-ps-judge-BtN5O0/home/plugins/module-cache/decaf-ts_harness-prompt-studio/cdb65e2c7c6798daf1b6e9bf9250a86a9014b82ab11621567beb659072c97eb0/fs/home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/plugins/prompt-studio/dist/backend/services/evaluations.js:74:27)
 at async file:///tmp/harness-ps-judge-BtN5O0/home/plugins/module-cache/decaf-ts_harness-prompt-studio/cdb65e2c7c6798daf1b6e9bf9250a86a9014b82ab11621567beb659072c97eb0/fs/home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/plugins/prompt-studio/dist/backend/services/evaluations.js:121:17
 at async Promise.all (index 0)
 at async runCompletionEvaluations (file:///tmp/harness-ps-judge-BtN5O0/home/plugins/module-cache/decaf-ts_harness-prompt-studio/cdb65e2c7c6798daf1b6e9bf9250a86a9014b82ab11621567beb659072c97eb0/fs/home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/plugins/prompt-studio/dist/backend/services/evaluations.js:118:5)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-judge.test.ts > Prompt Studio LLM judge
WARN [2027-01-01T23:40:48.811Z] TaskEngine<ram>.stop - stop method called when task engine was not running
```

`Run evals-judge` - exit 0

```
ERROR [2027-01-01T23:40:51.745Z] - Unhandled error on POST /evals | Unhandled error on POST /evals - Stack trace:
Error: [EvalError][400] graders[0].kind "custom" is not supported
 at file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/lib/esm/backend/core/eval/EvalService.js:301:19
 at Array.map (<anonymous>)
 at normalizeGraders (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/lib/esm/backend/core/eval/EvalService.js:293:18)
 at EvalService.createSuite (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/lib/esm/backend/core/eval/EvalService.js:448:22)
 at EvalsController.create (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/lib/esm/backend/server/controllers/evals.controller.js:44:24)
 at file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@nestjs/core/router/router-execution-context.js:90:37
 at InterceptorsConsumer.transformDeferred (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@nestjs/core/interceptors/interceptors-consumer.js:57:29)
 at subscribeLevel (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@nestjs/core/interceptors/interceptors-consumer.js:24:32)
 at file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@nestjs/core/interceptors/interceptors-consumer.js:44:65
 at AsyncResource.runInAsyncScope (node:async_hooks:227:14)

stderr | tests/integration/server/evals-judge.test.ts > Eval service LLM judge grader
WARN [2027-01-01T23:40:51.755Z] TaskEngine<ram>.stop - stop method called when task engine was not running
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

`grep -q '"yaml"' plugins/prompt-studio/package.json && grep -q '"fast-xml-parser"' plugins/prompt-studio/packa` - exit 0

```
(no output)
```

`test -s workdocs/ai/artifacts/.history/BUG-31-12-2026-01-llm-judge-grader-fails-every-case.md && test -s workd` - exit 0

```
(no output)
```

`npx vitest run tests/unit/structure/own-texts.test.ts` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio


 Test Files  1 passed (1)
      Tests  214 passed (214)
   Start at  20:43:37
   Duration  284ms (transform 15ms, setup 15ms, import 130ms, tests 51ms, environment 0ms)
```

`test -s plugins/prompt-studio/src/ui/components/evaluator-list/README.md && test -s plugins/prompt-studio/src/` - exit 0

```
(no output)
```

`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio


 Test Files  3 passed (3)
      Tests  130 passed (130)
   Start at  20:43:38
   Duration  7.94s (transform 197ms, setup 34ms, import 639ms, tests 10.63s, environment 0ms)
```
