# Prompt Studio editor (`ngx-decaf-harness-prompt-studio-editor`)

Editor area of the open prompt. Composes the library `ngx-decaf-tab` with two tabs: the prompt
(system and user text fields with the active variant of each message) and the Details tab
(`ngx-decaf-harness-prompt-studio-details`).

## Consumer API

- Inputs: `prompt` (`PromptStudioPromptView | null`), `texts` (draft by variant id),
  `totalCompletions`, `costs`, `unpricedCount` (finished completions of the whole prompt with no
  known price, passed to Details), `saving`, `disabled` (fields, Save and Details are not
  editable), plus the component contract inputs.
- Outputs: `textChange` `{ id, value }`, `saveEvent`, `notesEvent` `{ notes }`.

## Behaviour contracts

- The draft text of a variant wins over `prompt.texts`; the owner keeps the drafts across reloads.
- The active variant is the `activeId` of the first non-muted block of the message, else the first
  block.
- The Details tab is the details component; its `notesEvent` bubbles out.

## Contract spec

`editor.component.spec.ts` proves C79. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/editor/*.spec.ts'`.
