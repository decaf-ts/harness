# Prompt Studio 2: editor checks

Build: `npm --prefix harness-plugin-sdk run build`; `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npm run build:plugins`; `npx eslint src plugins harness-plugin-sdk desktop/server`; `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk`
Run ps-template: `npx vitest run plugins/prompt-studio/tests/unit/template.test.ts --reporter=verbose`
Run ps-editor-api: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-editor-api.test.ts --reporter=verbose`
Run ps-editor-run: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-editor-run.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/prompt-studio-editor/plan.md`

Each backend test title starts with its check id in brackets (`[C1] ...`); the proof line is that
mark. The frontend runner takes only include globs, so those proofs are judged by exit code. The
backend tests boot the real server and speak HTTP to it; the scanner and `composePrompt` run in
`ps-template`. The Promptmetheus captures are functional reference only (AD-206); no check compares
a screenshot. 60 checks in 5 slices · 1 one-way door · 0 open.

## Checks

### S1 - messages and blocks

**C1** - When the Messages tab is open the system message and the user message each show their blocks, an "Add Block" control, a token count, a collapse control and a copy control (AC 1)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/message/*.spec.ts'

**C2** - Pressing copy on a message puts the composed text of that message on the clipboard (AC 2)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/message/*.spec.ts'

**C3** - Pressing "Add Block" offers "Text" and "Data", adds the chosen block at the end of the message, and "Data" is disabled until spec 3 (AC 3)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block-menu/*.spec.ts'
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'

**C4** - Pressing the insert control between two blocks adds the new block at that place in the message (AC 4)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'

**C5** - Dragging a block by its handle moves it inside its message or to the other message and stores the order, and the block menu offers "Move up" and "Move down" (AC 5)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block-menu/*.spec.ts'

**C6** - Renaming a block shows its name; an unnamed block shows "Block#" followed by the first 6 characters of its id (AC 6)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'

**C7** - Muting a block draws it faded and leaves it out of composition, Preview and the next Generate (AC 7)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'
Proof: run ps-template | ✓ [C7]
Proof: run ps-editor-run | ✓ [C7]

**C8** - Deleting a block asks confirmation first and removes it only when confirmed; completions keep their frozen text after the block is deleted (AC 8)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'
Proof: run ps-editor-run | ✓ [C8]

**C9** - Collapsing a block or a message keeps only its header and token count (AC 9)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/message/*.spec.ts'
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'

**C10** - Pressing the copy control of a block header puts the composed text of that block on the clipboard (AC 34)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'

**C11** - `PATCH /prompt-studio/prompts/:id` with the current `revision` stores the block list of both messages in order, including a block moved between messages, with its `name`, `muted`, `activeId` and `variants` (AC 5, Shape 1)
Proof: run ps-editor-api | ✓ [C11]

**C12** - Generate with a muted block omits it from the completion's `sent` and `fragments`, and sends each unmuted block's active variant (AC 7)
Proof: run ps-editor-run | ✓ [C12]

**C13** - `ngx-decaf-harness-text-editor` accepts an `extensions` input and passes those extensions to `createTextEditor`; with no `extensions` input the editor is unchanged from before (Shape, Changes underneath)
Proof: npm run test:frontend -- '../../../plugins/core/src/ui/components/text-editor/*.spec.ts'

### S2 - variants and versions

**C14** - Pressing "+" on a variant bar adds an empty variant, numbered by default, and makes it active (AC 10)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'
Proof: run ps-editor-api | ✓ [C14]

**C15** - Picking a variant chip makes that variant active and shows its latest text (AC 11)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'

**C16** - Opening a variant's menu offers "History", "Rename", "Clear", "Duplicate" and "Delete" (AC 12)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'

**C17** - Duplicating a variant creates a new variant with the same latest text and makes it active (AC 13)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'
Proof: run ps-editor-api | ✓ [C17]

**C18** - Clearing a variant saves an empty text under the versioning rule: an unused head is overwritten with `""` at the same version number, and a used head creates version number + 1 with body `""` (AC 14)
Proof: run ps-editor-api | ✓ [C18]

**C19** - With a single variant its Delete control is refused and the variant stays (AC 15)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'

**C20** - Saving a variant whose head version has `usedAt` and whose text differs creates version number + 1, leaves the used version's body unchanged, and the chip shows "(vN)" (AC 16)
Proof: run ps-editor-api | ✓ [C20]
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'

**C21** - Saving a variant whose head version has no `usedAt` overwrites that version in place, keeping its version number (AC 17)
Proof: run ps-editor-api | ✓ [C21]

**C22** - Pressing Ctrl or Cmd + Enter, or leaving the editor with changes, saves the variant (AC 18)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/workspace/*.spec.ts'

**C23** - Pressing Ctrl or Cmd + Shift + Enter saves the variant and adds a new text block after it (AC 19)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/workspace/*.spec.ts'

**C24** - The two save shortcuts are shown below the messages (AC 20)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/message/*.spec.ts'

**C25** - Renaming a variant stores its new name, and deleting a variant from its menu removes the variant and its versions while at least one other variant remains (AC 12)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'
Proof: run ps-editor-api | ✓ [C25]

**C26** - `PATCH /prompt-studio/prompts/:id` with `texts` stores each variant's saved text under the versioning rule (overwrite unused head, new version for used head) and refuses a block left with zero variants (AC 14, AC 16, AC 17)
Proof: run ps-editor-api | ✓ [C26]

### S3 - variables

**C27** - Typing `{{` in a block offers the prompt and project variable names and completes the chosen name with `}}` (AC 21)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variable-popover/*.spec.ts'

**C28** - Saving a text holding a new `{{name}}` lists `name` among the prompt variables with an empty value (AC 22)
Proof: run ps-editor-api | ✓ [C28]
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variables/*.spec.ts'

**C29** - When no text uses a prompt variable any more, the next save drops it from the prompt variables (AC 26)
Proof: run ps-editor-api | ✓ [C29]

**C30** - Every `{{name}}` in the editor is highlighted, and prompt and project variables are highlighted distinguishably (AC 23)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variable-popover/*.spec.ts'
Proof: npm run test:frontend -- '../../../plugins/core/src/ui/components/text-editor/*.spec.ts'

**C31** - Pointing at or focusing a highlighted variable shows its scope and value, and pressing it lets the person change the value there (AC 24)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variable-popover/*.spec.ts'

**C32** - The Variables tab shows the prompt variables editable and the project variables read only, with a link to the project panel (AC 25)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variables/*.spec.ts'

**C33** - Opening the project panel from the side menu shows the project name and id, its creation date and its variables with add, edit and delete; saving the name sends `PATCH /projects/:id` (AC 27)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/project-settings/*.spec.ts'

**C34** - A variable name that does not match `[A-Za-z_][A-Za-z0-9_]{0,63}` stays literal text (AC 28, door 1)
Proof: run ps-template | ✓ [C34]

**C35** - `{{constructor}}` with no such own variable composes as empty like any unset variable, and a value holding `{{x}}` or `\{` is inserted as written without being scanned again (AC 28)
Proof: run ps-template | ✓ [C35]

**C36** - `\{{name}}` in a template composes the literal text `{{name}}`, and unescaping applies only to template parts so `\{` inside a value stays `\{` (AC 28)
Proof: run ps-template | ✓ [C36]

**C37** - A variable with no value composes to an empty string, and a prompt value wins over a project value of the same name (AC 29, door 1)
Proof: run ps-template | ✓ [C37]

**C38** - Blocks of a message are joined by one blank line, and muted blocks and inactive variants are left out of the composed message (door 1)
Proof: run ps-template | ✓ [C38]

**C39** - A value is substituted once and not expanded again: a value holding `{{other}}` stays literal `{{other}}` (door 1)
Proof: run ps-template | ✓ [C39]

**C40** - `GET /prompt-studio/projects/:projectId/variables` answers `200` with the stored name and value pairs, and `200` with `[]` when the project has none (Surface)
Proof: run ps-editor-api | ✓ [C40]

**C41** - Both variable routes answer `401` with no session and `403` to an admitted `limited` remote device: `GET /prompt-studio/projects/:projectId/variables`, `PUT /prompt-studio/projects/:projectId/variables` (Surface, authorization)
Proof: run ps-editor-api | ✓ [C41]

**C42** - `GET` and `PUT /prompt-studio/projects/:projectId/variables` answer `404` for an unknown project (Surface)
Proof: run ps-editor-api | ✓ [C42]

**C43** - `PUT /prompt-studio/projects/:projectId/variables` stores the given name and value pairs and answers `200` with them; an empty list clears the project variables (Surface)
Proof: run ps-editor-api | ✓ [C43]

**C44** - `PUT /prompt-studio/projects/:projectId/variables` answers `400` and stores nothing for a name outside `[A-Za-z_][A-Za-z0-9_]{0,63}`, a non-string value, a duplicate name, or a body that is not a list of name/value pairs (Surface)
Proof: run ps-editor-api | ✓ [C44]

**C45** - `PATCH /prompt-studio/prompts/:id` with the current `revision` accepts and stores `variables` beside `messages` and `texts`, and answers `400` storing nothing for a malformed `variables` list (Shape 1, Surface)
Proof: run ps-editor-api | ✓ [C45]

**C55** - A `{{name}}` the project already defines does not create a prompt variable (the project value applies), an explicit non-empty prompt value still wins, and a prompt variable left empty for a project-defined name drops (AC 22, AC 29)
Proof: run ps-editor-api | ✓ [C55]

**C56** - A variable named `__proto__` stays an own entry in the prompt variables and in the project variables (AC 22, Surface)
Proof: run ps-editor-api | ✓ [C56]

**C57** - Structural edits (add, mute, delete, rename, move, variant add, duplicate and select) autosave by themselves with messages and texts, and text typed in a new block or variant while a save is in flight or across a 409 reload is kept and saved later (AC 5, AC 6, AC 7, AC 8, AC 10, AC 18, AC 19)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/workspace/*.spec.ts'

**C58** - Ctrl/Cmd+Enter and Ctrl/Cmd+Shift+Enter inside the editor save without inserting a newline, and leaving a dirty editor saves the variant through the workspace (AC 18, AC 19)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/workspace/*.spec.ts'

**C59** - The `{{` offers are pickable with ArrowUp/ArrowDown and Enter, and Escape closes them without inserting text (AC 21)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variable-popover/*.spec.ts'

**C60** - The prompt and project highlights are distinguishable and contrast at least 4.5:1 in both light and dark themes (AC 23)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variable-popover/*.spec.ts'

**C61** - Clearing a variant just added sends the messages with the texts so the server does not refuse it as unknown (AC 14)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/workspace/*.spec.ts'

### S4 - preview and counts

**C46** - Pressing "Preview" opens a dialog showing the SHA-256 hash, the composed system and user text, and a copy control on each (AC 30)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/preview/*.spec.ts'

**C47** - Preview and Generate produce the same composed system and user text and the same SHA-256 hash (SHA-256 of the JSON of `sent`) for the same stored prompt (AC 31)
Proof: run ps-editor-run | ✓ [C47]
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/preview/*.spec.ts'

**C48** - The Variables and Evaluators tabs show the count of variables and of evaluators of the prompt (AC 32)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/editor/*.spec.ts'

**C49** - While text changes, the message token counts update using `estimateContent` (4 characters per token) (AC 33)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/message/*.spec.ts'

**C50** - While text changes, the cost range updates from the chosen model's price: lower bound input estimate plus 1 output token, upper bound input estimate plus the token limit, and only the lower bound when there is no token limit (AC 33)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/editor/*.spec.ts'

**C51** - The cost range uses the price `CostService.priceFor` answers: a typed price wins over the built-in price, then the built-in price, then the models.dev catalog rate; with no price in any layer it shows no range and never `0` (AC 33)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/editor/*.spec.ts'

### S5 - Also part of done

**C52** - Every new editor component keeps the plugin structure contract: plugin structure, settings layouts and tags tests pass (Also part of done: structure test)
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/tags-held.test.ts`

**C53** - Every Prompt Studio text key added for the editor exists in both `plugins/prompt-studio/src/ui/i18n/en.json` and `pt.json` with a non-empty value (Also part of done: en and pt texts)
Proof: `npx vitest run tests/unit/structure/own-texts.test.ts`

**C54** - Each new editor component folder (`message`, `block`, `block-menu`, `variant-bar`, `variable-popover`, `variables`, `project-settings`, `preview`, `fingerprint`) has a non-empty `README.md`, and `plugins/prompt-studio/AGENTS.md` and `PARITY.md` record the editor, the variable scanner and the variable routes (Also part of done: documentation)
Proof: `for d in message block block-menu variant-bar variable-popover variables project-settings preview fingerprint; do test -s plugins/prompt-studio/src/ui/components/$d/README.md || exit 1; done && grep -q "Prompt Studio" PARITY.md && grep -qi "editor" plugins/prompt-studio/AGENTS.md`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /prompt-studio/projects/:projectId/variables` statuses (4) | 200 C40 · 401 C41 · 403 C41 · 404 C42 | - |
| `PUT /prompt-studio/projects/:projectId/variables` statuses (5) | 200 C43 · 400 C44 · 401 C41 · 403 C41 · 404 C42 | - |
| one-way doors (1) | 1 variable syntax and composition C34 | - |
| variable scanner and composition examples (16) | `{{name}}` substituted C37 · unset empty C37 · prompt wins over project C37 · invalid name literal C34 · empty name literal C34 · unclosed group at newline literal C34 · single braces literal C34 · `{{constructor}}` own properties only C35 · value `{{x}}` inserted as written C35 · `\{{name}}` literal C36 · value `\{` kept C36 · substituted once not rescanned C39 · blocks joined by one blank line C38 · muted block left out C38 · inactive variant left out C38 · active variant used C15 | - |
| block menu actions (5) | Move up C5 · Move down C5 · rename C6 · mute C7 · delete C8 | - |
| variant menu actions (5) | History C16 · Rename C25 · Clear C18 · Duplicate C17 · Delete C25 | - |
| message controls (6) | System Message C1 · User Message C1 · Add Block C3 · token count C49 · collapse C9 · copy C2 | - |
| block controls (4) | header copy C10 · insert control C4 · drag handle C5 · mute C7 | - |
| Add Block options (2) | Text C3 · Data C3 | - |
| save shortcuts (2) | Ctrl/Cmd+Enter C22 · Ctrl/Cmd+Shift+Enter C23 | - |
| Preview controls (3) | SHA-256 hash C46 · composed system and user text C46 · copy C46 | - |
| tab counts (2) | variables C48 · evaluators C48 | - |
| variable scopes (2) | prompt C32 · project C32 | - |
| project panel fields (3) | name and id C33 · creation date C33 · variables add, edit, delete C33 | - |
| PATCH prompt editor fields (3) | `messages` C11 · `texts` C26 · `variables` C45 | - |
| stored rows written (2) | versions C20 · project variables row C43 | - |
| Also part of done (3) | structure test C52 · en and pt texts C53 · documentation C54 | - |

## Swept

- validation: C34, C36, C44, C45
- failure modes: C20, C25, C47
- idempotency: C21
- authorization: C41, C42
- concurrency: existing - spec 1 serializes every prompt save and used-version marking per project; C20 and C21 save through it
- data lifecycle: C8, C20, C29
- dependency failure: n/a - the editor composes locally; the model call and its failure belong to spec 1
- state transitions: C20, C21, C25
- observability: n/a - no new log or metric requirement; completion state changes ride the spec 1 update source

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** nothing closed
- **Abandoned:** none
- **Walked:** 2027-01-01 on temporary `HARNESS__HOME` and `PERSISTENCE__ROOT`, `HARNESS__PORT=3099`, web `http://127.0.0.1:4210` (no real key, no model call): opened `/studio/prompts`, created two prompts, typed `Hello {{name}}` in the user block (token count updated to 2, `{{name}}` highlighted), saved (Variables tab became `Variables (1)`), set the value through the Variables tab and through the clicked variable popover (`Hello Universe` in Preview), added a second variant (pressed, empty) and switched back, added a system block through Add Block (menu shows Text and disabled Data with translated "Available soon"), saved under the real server and reloaded (blocks, texts and variable persisted; highlight applied after reload; project select shows Default), opened Preview (hash and composed system/user text, copy controls), opened Project settings from the side menu (name Default, id default, created date, added `greeting=Hi`, saved), saw `{{greeting}} Hi` read-only in the Variables tab. Fixes found in the walk and committed: block placeholder translation, `controlled` on the project select, block-menu Data hint translation, text-editor applying extensions that arrive while CodeMirror loads.
