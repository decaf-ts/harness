# Prompt Studio editor (`ngx-decaf-harness-prompt-studio-editor`)

Editor area of the open prompt. Composes the library `ngx-decaf-tab` with four tabs: Messages,
Variables (with its count), Evaluators (with its count) and Details
(`ngx-decaf-harness-prompt-studio-details`).

## Consumer API

- Inputs: `prompt` (`PromptStudioPromptView | null`), `texts` (draft by variant id),
  `dirtyVariants` (variant ids whose draft text differs from the last saved text, owned by the
  workspace), `projectVariables`, `totalCompletions`, `costs`, `unpricedCount`, `evaluatorCount`,
  `saving`, `disabled`, plus the component contract inputs.
- Outputs: `messagesChange` (full message list after any structural edit), `textChange`
  `{ id, value }`, `saveEvent`, `saveAndAddEvent`, `notesEvent` `{ notes }`,
  `variableChangeEvent` `{ name, scope, value }`, `openProjectEvent`,
  `addVariantEvent` `{ blockId, variantId }`,
  `duplicateVariantEvent` `{ blockId, variantId, newId }`, `clearVariantEvent` `{ blockId, variantId }`,
  `highlightEvent` (the active ref id of the block whose highlight control was pressed).

## Behaviour contracts

- Messages tab draws System Message and User Message (`ngx-decaf-harness-prompt-studio-message`),
  always both roles; the Save button and the two save shortcuts
  (`Ctrl/Cmd+Enter`, `Ctrl/Cmd+Shift+Enter`) sit below the messages.
- Variables tab shows prompt and project variables; Evaluators tab carries the evaluator count
  text until spec 5; Details is the spec 1 details component.
- `handleSaveAndAdd` emits `saveEvent` and inserts a new text block right after the saved block.
- Do not regress: the editor emits; the workspace owns the draft and the saves.

## Contract spec

`editor.component.spec.ts` proves C48, C50 and C51. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/editor/*.spec.ts'`.

- Data blocks (spec 3): forwards `datasets` and `dataTexts` to both messages and re-emits
  `addDataRequestEvent`, `openDatasetEvent`, `dataTextChange` and `executeAllEvent`.
- Spec 4: forwards `ratings` and `highlightRef` to both messages and re-emits `highlightEvent`.
