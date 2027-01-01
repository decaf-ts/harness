# Prompt Studio 2 of 7: editor

**Approved**: 2026-12-31 - user: "Ajuste isso no plano e tá aprovado."

## Problem

A prompt is one text per message. A person who wants to try another wording of one part must overwrite
it, a value used in several places is changed by hand in each, and nobody can read the exact text
before paying for a run.

After this spec a message is a list of blocks, each with variants kept side by side; `{{variables}}`
are set once per prompt or project; and Preview shows the composed messages.

## Shape

This reuses the stored prompt, versions and run of spec 1, the harness menu and the core text editor.
Composition and versioning are one pure function and one service rule, tested from `tests/`; the page
calls the same function for Preview.

1. Edit in the page -> `PromptStudioController` (exists) - takes `messages`, `texts` and `variables` with the prompt `revision`.
2. `PromptStudioService` (exists) - writes the version in place, or a new one when the head has `usedAt`.
3. `composePrompt` (new, `plugins/prompt-studio/src/shared`) - active unmuted blocks, variables replaced, messages and fragments.
4. out: the prompt is returned; `PromptRunService` (exists) composes with the same function at Generate.

```mermaid
flowchart LR
    E[edit] --> C[1. PromptStudioController] --> S[2. PromptStudioService]
    S --> F[3. composePrompt]
    F --> P[4. Preview]
    F --> R[4. PromptRunService]
```

The controller, service and run service above are the ones spec 1 creates.

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a message of spec 1 had one block; it now has many, with many variants each |
| stored data | nothing to migrate: the shape of spec 1 already holds it |
| readers | Generate composes through `composePrompt`; the project variables row starts being written |
| core component | `ngx-decaf-harness-text-editor` gains an `extensions` input, passed through `editor-setup.ts`: `createTextEditor` takes only `language` extensions today (`plugins/core/src/ui/components/text-editor/editor-setup.ts:83`) and the component exposes no input for more. `@decaf-ts/for-angular` does not change |

```mermaid
erDiagram
    PromptStudioPrompt ||--o{ PromptStudioVersion : "owns variant text"
    PromptStudioProject ||--o| PromptStudioPrompt : "lends variables"
```

New: nothing - rows of spec 1.

```mermaid
stateDiagram-v2
    [*] --> open : variant saved
    open --> open : save overwrites
    open --> used : a completion uses it
    used --> open : next save creates number + 1
```

**Components** (first built here; `new`, `extend` what exists or `compose` from what exists)

| Component | Class | Folder | Base |
| --- | --- | --- | --- |
| Message section (System, User) with token count | new | `plugins/prompt-studio/src/ui/components/message/` | `ngx-decaf-button` `angular-lib/lib/components/button/README.md`; count by `estimateContent` (`src/shared/session/projections.ts:262`) |
| Prompt block (text or data) | new | `plugins/prompt-studio/src/ui/components/block/` | `ngx-decaf-harness-text-editor` `plugins/core/src/ui/components/text-editor/text-editor.component.ts`, `cdkDrag` of `@angular/cdk/drag-drop` |
| Block menu | compose | `plugins/prompt-studio/src/ui/components/block-menu/` | `ngx-decaf-harness-menu` `plugins/core/src/ui/components/menu/menu.component.ts` |
| Variant bar (version, active, rating colours, add) | new | `plugins/prompt-studio/src/ui/components/variant-bar/` | `ngx-decaf-badge` `angular-lib/lib/components/badge/README.md`, `ngx-decaf-button` `angular-lib/lib/components/button/README.md`, `ngx-decaf-harness-menu` `plugins/core/src/ui/components/menu/menu.component.ts` |
| Variable highlight with popover | extend | `plugins/core/src/ui/components/text-editor/` and `plugins/prompt-studio/src/ui/components/variable-popover/` | `plugins/core/src/ui/components/text-editor/editor-setup.ts`; popover analog `plugins/gen-ui/src/ui/components/popover/popover.component.html:25` |
| Variables, prompt and project | compose | `plugins/prompt-studio/src/ui/components/variables/` | `ngx-decaf-editable-table` `angular-lib/lib/components/editable-table/README.md` |
| Project settings | compose | `plugins/prompt-studio/src/ui/components/project-settings/` | `ngx-decaf-crud-form` `angular-lib/lib/components/crud-form/README.md`; analog `plugins/projects/src/ui/components/harness-project-settings/` |
| Preview view | compose | `plugins/prompt-studio/src/ui/components/preview/` | `ngx-decaf-harness-modal` `plugins/core/src/ui/components/harness-modal/harness-modal.component.ts`, `ngx-decaf-harness-chat-code-block` `plugins/core/src/ui/components/code-block/code-block.component.ts` |
| Fingerprint line | compose | `plugins/prompt-studio/src/ui/components/fingerprint/` | plain text |

Uses, built earlier: side menu, model bar, tabs and completion card (spec 1).

**Block editor, from our own components** (analysis, decision 8)

- `ngx-decaf-fieldset` cannot host a block: it groups form controls over a parent `FormArray` (`angular-lib/lib/components/fieldset/README.md`, "What it is").
- The kanban column hosts a card template, but the card is a task card: it adds its own tab stop, drag handle and move buttons around the content (`kanban-card.component.html` of the `for-angular` kanban), and its columns are task columns, not two messages. Keys typed inside are not the problem: it ignores them (`kanban-card.component.ts:155`).
- So the block is our component and uses `cdkDropList`, `cdkDrag` and `cdkDragHandle` of `@angular/cdk`, already a dependency (`package.json:197`) and already used by that kanban. No third-party editor and no new dependency.

**Reuse from ChainForge** (`chainforge/react-server/src/backend/template.ts`, MIT)

`extractTemplateVarSpans` is ported to `plugins/prompt-studio/src/shared/template.ts` and is the one scanner for highlight, name extraction and substitution, so the three cannot disagree. It is adapted to `{{name}}` (door 1): a backslash before `{{` keeps it literal, an open group ends at a newline, an empty or invalid name stays text. With single braces a JSON example in a prompt would parse as a variable. The file header keeps "MIT, Copyright (c) 2023 Ian Arawjo" with the licence notice. Not ported: `StringLookup`, images, `{=}`, `{#}`, metavars. Three behaviours are not copied:

- `_gen_perm` fills one parameter at a time, so a value holding another variable is scanned again. Ours substitutes in one pass.
- `cleanEscapedBraces` runs on the filled text and so changes braces inside values. Ours unescapes only the template parts.
- `name in sub_dict` also matches names such as `constructor`. Ours checks own properties.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /prompt-studio/projects/:projectId/variables` | - | name, value | `200`, `401`, `403`, `404` | signed in; else `401`, limited device `403` |
| `PUT /prompt-studio/projects/:projectId/variables` | `variables` | name, value | `200`, `400`, `401`, `403`, `404` | signed in; else `401`, `403` |

Edits of blocks, variants and prompt variables use `PATCH /prompt-studio/prompts/:id` of spec 1.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Variable syntax and composition | `{{name}}`, `name` = `[A-Za-z_][A-Za-z0-9_]{0,63}`; a backslash before `{{` (`\{{name}}`) gives the literal text `{{name}}`; blocks of a message joined by one blank line; a prompt value wins over a project value; values are inserted once and not expanded again | a template library with logic: nothing in the reference shows logic, and stored prompts would depend on its language |

- Nothing else in this change is hard to reverse

## Criteria

### S1: messages and blocks (P1)

A person builds each message from blocks.

**Acceptance Criteria**

1. WHEN the Messages tab is open THEN the system SHALL show "System Message" and "User Message", each with its blocks, "Add Block", its token count, a collapse control and a copy control
2. WHEN a person presses copy on a message THEN the system SHALL put the composed text of that message on the clipboard
3. WHEN a person presses "Add Block" THEN the system SHALL offer "Text" and "Data" and add the block at the end; "Data" is disabled until spec 3
4. WHEN a person presses the insert control between two blocks THEN the system SHALL add the new block at that place
5. WHEN a person drags a block by its handle THEN the system SHALL move it inside its message or to the other message and store the order; the block menu also offers "Move up" and "Move down" for the keyboard
6. WHEN a person renames a block THEN the system SHALL show the name; an unnamed block shows "Block#" and the first 6 characters of its id
7. WHEN a person mutes a block THEN the system SHALL draw it faded and leave it out of composition, preview and the next run
8. WHEN a person deletes a block and confirms THEN the system SHALL remove it; completions keep their frozen text
9. WHEN a person collapses a block or a message THEN the system SHALL keep only its header and token count
34. WHEN a person presses the copy control of a block header THEN the system SHALL put the block's composed text on the clipboard

### S2: variants and versions (P1)

Several wordings of a block are kept and one is active.

**Acceptance Criteria**

10. WHEN a person presses "+" on a variant bar THEN the system SHALL add an empty variant, numbered by default, and make it active
11. WHEN a person picks a variant chip THEN the system SHALL make it active and show its latest text
12. WHEN a person opens a variant's menu THEN the system SHALL offer "History", "Rename", "Clear", "Duplicate" and "Delete"
13. WHEN a person duplicates a variant THEN the system SHALL create a new one with the same latest text and make it active
14. WHEN a person clears a variant THEN the system SHALL save an empty text under the same versioning rule
15. IF a person deletes the only variant of a block THEN the system SHALL refuse the control
16. WHEN a person saves a variant whose head version has `usedAt` and the text differs THEN the system SHALL create version number + 1 and show "(vN)" on the chip
17. WHEN a person saves a variant whose head version has no `usedAt` THEN the system SHALL overwrite that version
18. WHEN a person presses Ctrl or Cmd + Enter, or leaves the editor with changes, THEN the system SHALL save the variant
19. WHEN a person presses Ctrl or Cmd + Shift + Enter THEN the system SHALL save and add a new text block after it
20. The system SHALL show these two shortcuts below the messages

### S3: variables (P1)

A value is written once and reused.

**Acceptance Criteria**

21. WHEN a person types `{{` in a block THEN the system SHALL offer the prompt and project variable names and complete the chosen one with `}}`
22. WHEN a saved text holds a new `{{name}}` THEN the system SHALL list `name` among the prompt variables with an empty value; a `{{name}}` the project already defines SHALL NOT create a prompt variable, so the project highlight and value apply (an explicit non-empty prompt value still wins)
23. The system SHALL highlight every `{{name}}` in the editor, project and prompt ones distinguishably
24. WHEN a person points at or focuses a highlighted variable THEN the system SHALL show its scope and value; pressing it lets the person change the value there
25. WHEN the Variables tab is open THEN the system SHALL show the prompt variables, editable, and the project variables, read only, with a link to the project panel
26. WHEN no text uses a prompt variable any more THEN the system SHALL drop it on the next save
27. WHEN a person opens the project panel from the side menu THEN the system SHALL show the project name and id, its creation date and its variables with add, edit and delete; saving the name uses the existing project route
28. IF a variable name does not match the syntax THEN the system SHALL leave the braces as literal text
    - `{{constructor}}` with no such variable -> empty, like any variable without a value
    - a value holding `{{x}}` or `\{` -> inserted as it is
    - `\{{name}}` in a template -> the literal text `{{name}}`
29. WHEN a variable has no value THEN composition SHALL put an empty string in its place

### S4: preview and counts (P1)

The person reads what will be sent.

**Acceptance Criteria**

30. WHEN a person presses "Preview" THEN the system SHALL show a dialog with the SHA-256 hash, the composed system and user text and a copy control on each
31. The system SHALL give Preview and Generate the same composed text and hash for the same stored prompt
32. The system SHALL show the number of variables and of evaluators on their tabs
33. WHILE text changes the system SHALL update the message token counts and the cost range

## Out of scope

| Excluded | Why |
| --- | --- |
| "Export prompt" inside Preview | spec 6 |
| data blocks | spec 3 |
| history dialog, highlight control, rating colours on chips | spec 4 |
| more than two message roles, assistant prefill | the reference shows system and user only |
| `ngx-decaf-crud-form` reorder for blocks | a block list is not a form; our own component (analysis, decision 8) |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| project variable and prompt variable with one name | the prompt one wins | the narrower scope | n |
| unset variable | empty text | the captured preview shows nothing in its place (`archery/32-preview`) | n |
| separator between blocks | one blank line | the captured previews show blank lines | n |
| third control of a block header | copies the block text | it is the icon the message header uses to copy (`docs/prompts-02`); no frame shows its label | n |
| reference hash | ours is SHA-256 of our JSON; it does not equal the reference's | its input is not known | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the captures are functional reference only (AD-206).

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` | plugin changes and persistence |
| `harness-ui-components` | block, variant bar, variable popover |
| `harness-ui` | menu, modal, text editor, code block |
| `decaf-angular` | entry point |
| `decaf-angular-component` | component structure |
| `decaf-angular-styling` | highlight colours from tokens |
| `decaf-angular-testing` | component specs |
| `accessibility-audit` | drag has a keyboard path, popover reachable |

## Sources

- `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md` - binding - owner decisions
- `workdocs/ai/specs/features/prompt-studio-foundation/plan.md` - stored shape
- https://github.com/ianarawjo/ChainForge/blob/main/chainforge/react-server/src/backend/template.ts - scanner to port; licence `LICENSE.md` of the same repository (MIT)
- `workdocs/ai/analisys/assets/promptmetheus/` (`archery/02`, `03`, `13`, `14`, `25` to `29`, `32`, `34`; `docs/variables-01` to `03`; `video/007` to `016`, `030`) - functional reference (AD-206)
