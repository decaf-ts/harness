# /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/workdocs/ai/specs/features/prompt-studio-datasets proofs

**HEAD**: 12b7cfec3
**Tree**: clean
**Shell**: /bin/sh
**Result**: 67 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/side-menu/*.spec.ts'` | pass |
| C1 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C1 | `run ps-datasets-api / ✓ [C1]` | pass |
| C2 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C2 | `run ps-datasets-api / ✓ [C2]` | pass |
| C3 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C4 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C5 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C6 | `run ps-datasets-api / ✓ [C6]` | pass |
| C7 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C8 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C9 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/affix-templates/*.spec.ts'` | pass |
| C10 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/affix-templates/*.spec.ts'` | pass |
| C11 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C11 | `run ps-datasets-api / ✓ [C11]` | pass |
| C12 | `run ps-datasets-api / ✓ [C12]` | pass |
| C13 | `run ps-datasets-api / ✓ [C13]` | pass |
| C14 | `run ps-datasets-api / ✓ [C14]` | pass |
| C14 | `run ps-datasets-run / ✓ [C14]` | pass |
| C15 | `run ps-datasets-api / ✓ [C15]` | pass |
| C16 | `run ps-datasets-api / ✓ [C16]` | pass |
| C17 | `run ps-datasets-api / ✓ [C17]` | pass |
| C18 | `run ps-datasets-api / ✓ [C18]` | pass |
| C19 | `run ps-datasets-api / ✓ [C19]` | pass |
| C20 | `run ps-datasets-api / ✓ [C20]` | pass |
| C21 | `run ps-datasets-api / ✓ [C21]` | pass |
| C22 | `run ps-datasets-api / ✓ [C22]` | pass |
| C23 | `run ps-datasets-api / ✓ [C23]` | pass |
| C24 | `run ps-datasets-api / ✓ [C24]` | pass |
| C25 | `run ps-datasets-api / ✓ [C25]` | pass |
| C26 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'` | pass |
| C27 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'` | pass |
| C28 | `run ps-datasets-run / ✓ [C28]` | pass |
| C28 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'` | pass |
| C29 | `run ps-datasets-run / ✓ [C29]` | pass |
| C29 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'` | pass |
| C30 | `run ps-datasets-run / ✓ [C30]` | pass |
| C31 | `run ps-datasets-run / ✓ [C31]` | pass |
| C32 | `run ps-batches / ✓ [C32]` | pass |
| C33 | `run ps-batches / ✓ [C33]` | pass |
| C34 | `run ps-batches / ✓ [C34]` | pass |
| C35 | `run ps-batches / ✓ [C35]` | pass |
| C36 | `run ps-batches / ✓ [C36]` | pass |
| C37 | `run ps-batches / ✓ [C37]` | pass |
| C38 | `run ps-batches / ✓ [C38]` | pass |
| C39 | `run ps-batches / ✓ [C39]` | pass |
| C40 | `run ps-batches / ✓ [C40]` | pass |
| C41 | `run ps-batches / ✓ [C41]` | pass |
| C41 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C42 | `run ps-batches / ✓ [C42]` | pass |
| C43 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C43 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/side-menu/*.spec.ts'` | pass |
| C44 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C44 | `run ps-datasets-api / ✓ [C44]` | pass |
| C45 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C46 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C46 | `run ps-datasets-api / ✓ [C46]` | pass |
| C47 | `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` | pass |
| C48 | `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` | pass |
| C49 | `npx vitest run tests/unit/structure/own-texts.test.ts` | pass |
| C50 | `for d in dataset affix-templates; do test -s plugins/prompt-studio/src/ui/components/$d/README.md // exit 1; d` | pass |
| Build | `npm --prefix harness-plugin-sdk run build` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` | pass |
| Build | `npm run build:plugins` | pass |
| Build | `npx eslint src plugins harness-plugin-sdk desktop/server` | pass |
| Build | `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk` | pass |

## Output

`Run ps-datasets-api` - exit 0

```
stdout | tests/integration/plugins/prompt-studio/prompt-studio-datasets-api.test.ts > Prompt Studio datasets API
INFO [2027-01-01T17:12:16.493Z] MockLlmService.shutdown - Shutting down...

stdout | tests/integration/plugins/prompt-studio/prompt-studio-datasets-api.test.ts > Prompt Studio datasets API
INFO [2027-01-01T17:12:16.493Z] HarnessServerBootstrap - Harness server stopped

 ✓ |main| tests/integration/plugins/prompt-studio/prompt-studio-datasets-api.test.ts > Prompt Studio datasets API > [C46] deleting all items keeps the dataset and data blocks that use it compose as empty 171ms

 Test Files  1 passed (1)
      Tests  22 passed (22)
   Start at  14:12:07
   Duration  8.72s (transform 75ms, setup 13ms, import 622ms, tests 8.00s, environment 0ms)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-datasets-api.test.ts > Prompt Studio datasets API
WARN [2027-01-01T17:12:16.488Z] TaskEngine<ram>.stop - stop method called when task engine was not running
```

`Run ps-datasets-run` - exit 0

```
stdout | tests/integration/plugins/prompt-studio/prompt-studio-datasets-run.test.ts > Prompt Studio datasets composition
INFO [2027-01-01T17:12:19.928Z] MockLlmService.shutdown - Shutting down...

stdout | tests/integration/plugins/prompt-studio/prompt-studio-datasets-run.test.ts > Prompt Studio datasets composition
INFO [2027-01-01T17:12:19.928Z] HarnessServerBootstrap - Harness server stopped

 ✓ |main| tests/integration/plugins/prompt-studio/prompt-studio-datasets-run.test.ts > Prompt Studio datasets composition > [C14] deleting the active item of a data block makes the first remaining item active 75ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  14:12:16
   Duration  3.00s (transform 34ms, setup 13ms, import 580ms, tests 2.32s, environment 0ms)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-datasets-run.test.ts > Prompt Studio datasets composition
WARN [2027-01-01T17:12:19.922Z] TaskEngine<ram>.stop - stop method called when task engine was not running
```

`Run ps-batches` - exit 0

```
ERROR [2027-01-01T17:12:24.206Z] ChatCompletionsLlmService.stream - LLM stream failed | LLM stream failed - Stack trace:
Error: [ConnectionError][503] LLM provider error: upstream failed this call
 at parseOpenAiFrame (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/lib/esm/backend/core/llm/LlmService.js:598:15)
 at ChatCompletionsLlmService.stream (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/lib/esm/backend/core/llm/LlmService.js:1394:37)
 at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
 at async PromptRunService.execute (file:///tmp/harness-ps-batches-WirE9Z/home/plugins/module-cache/decaf-ts_harness-prompt-studio/71952c23d80e17fa402efa2591087aced423a64c738f5ca983b6632f165dc397/fs/home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/plugins/prompt-studio/dist/backend/services/PromptRunService.js:510:30)

stderr | tests/integration/plugins/prompt-studio/prompt-studio-batches.test.ts > Prompt Studio batches > [C40] cancels every queued and running completion of a batch and no completion of another batch
WARN [2027-01-01T17:12:24.670Z] ChatCompletionsLlmService.stream - Aborted local completion {"model":"alpha"}

stderr | tests/integration/plugins/prompt-studio/prompt-studio-batches.test.ts > Prompt Studio batches
WARN [2027-01-01T17:12:25.670Z] TaskEngine<ram>.stop - stop method called when task engine was not running

stderr | tests/integration/plugins/prompt-studio/prompt-studio-batches.test.ts > Prompt Studio batches
ERROR [2027-01-01T17:12:25.676Z] ram adapter.ContextualLoggedClass.updateObservers - Failed to update observable [object Object]: TypeError: fetch failed
```

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/side-menu/*.spec.ts'` - exit 0

```

    ../../plugins/workspaces/src/ui/components/list/list.component.ts:88:4:
      88 │     DcfLabelComponent,
         ╵     ~~~~~~~~~~~~~~~~~


(!) Your Vite config uses features that are unsupported by `configLoader: 'native'`, which is planned to become the default in a future major version of Vite:
  - ESM syntax in a file loaded as CommonJS (src/vitest.config.ts:1:1). Use a `.mjs` extension or set `"type": "module"` in the closest package.json
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
stderr | ../../plugins/prompt-studio/src/ui/components/side-menu/side-menu.component.spec.ts > DcfHarnessPromptStudioSideMenuComponent > keeps only prompts and datasets whose name contains the searched text, ignoring case [C75]
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

stderr | ../../plugins/prompt-studio/src/ui/components/side-menu/side-menu.component.spec.ts > DcfHarnessPromptStudioSideMenuComponent > keeps only prompts and datasets whose name contains the searched text, ignoring case [C75]
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956
```

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'` - exit 0

```
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
Could not parse CSS stylesheet
```

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/affix-templates/*.spec.ts'` - exit 0

```
Set `VITE_CONFIG_NATIVE_IGNORE_WARNING=true` to suppress this warning.
Could not parse CSS stylesheet
Could not parse CSS stylesheet
stderr | ../../plugins/prompt-studio/src/ui/components/affix-templates/affix-templates.component.spec.ts > affixation templates on the dataset page > [C10] the dataset page fills prefix and suffix from a block template and stores them
TypeError: textRange(...).getClientRects is not a function
    at TextTile.coordsIn (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@codemirror/view/dist/index.js:2180:51)
    at LineTile.coordsIn (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@codemirror/view/dist/index.js:2093:27)
    at DocView.coordsAt (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@codemirror/view/dist/index.js:3401:21)
    at EditorView.coordsAtPos (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@codemirror/view/dist/index.js:8835:29)
    at RectangleMarker.forRange (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@codemirror/view/dist/index.js:9616:28)
    at Object.markers (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@codemirror/view/dist/index.js:9884:51)
    at LayerView.measure (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@codemirror/view/dist/index.js:9773:27)
    at file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@codemirror/view/dist/index.js:8466:34
    at Array.map (<anonymous>)
    at EditorView.measure (file:///home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio/node_modules/@codemirror/view/dist/index.js:8464:42)
```

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'` - exit 0

```
Could not parse CSS stylesheet
stderr | ../../plugins/prompt-studio/src/ui/components/block/data-block.spec.ts > data block > [F8] a data block whose active item no longer exists edits the first remaining item
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

Could not parse CSS stylesheet
stderr | ../../plugins/prompt-studio/src/ui/components/block/data-block.spec.ts > data block > [F9] the selected item chip uses the readable accent-weak token, not the opaque light tint
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

Could not parse CSS stylesheet
Could not parse CSS stylesheet
stderr | ../../plugins/prompt-studio/src/ui/components/block/data-block.spec.ts > data block > [F6-prevent] beforeunload blocks when the local backup cannot be stored
NG0956: The configured tracking expression (track by identity) caused re-creation of the entire collection of size 1. This is an expensive operation requiring destruction and subsequent creation of DOM nodes, directives, components etc. Please review the "track expression" and make sure that it uniquely identifies items in a collection. Find more at https://v21.angular.dev/errors/NG0956

Could not parse CSS stylesheet
Could not parse CSS stylesheet
```

`npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tes` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio


 Test Files  3 passed (3)
      Tests  130 passed (130)
   Start at  14:15:09
   Duration  7.90s (transform 202ms, setup 34ms, import 640ms, tests 10.36s, environment 0ms)
```

`npx vitest run tests/unit/structure/own-texts.test.ts` - exit 0

```
RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/prompt-studio


 Test Files  1 passed (1)
      Tests  214 passed (214)
   Start at  14:15:17
   Duration  285ms (transform 14ms, setup 12ms, import 131ms, tests 51ms, environment 0ms)
```

`for d in dataset affix-templates; do test -s plugins/prompt-studio/src/ui/components/$d/README.md // exit 1; d` - exit 0

```
(no output)
```
