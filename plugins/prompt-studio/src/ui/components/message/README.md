# Prompt Studio message (`ngx-decaf-harness-prompt-studio-message`)

One message section of the editor: System Message or User Message. Draws its blocks, the insert
control between blocks, "Add Block", the token count, a collapse control and a copy control.

## Consumer API

- Inputs: `role` (`"system" | "user"`, required), `blocks` (default `[]`), `texts` (draft by
  variant id), `versions` (head version by variant id), `promptVariables`, `projectVariables`,
  `dirtyVariants`, `ratings`, `highlightRef`, `disabled`, plus the component contract inputs.
- Outputs: `blocksChange` `{ role, blocks }` after any block or variant structural edit,
  `dropEvent` `{ fromRole, toRole, fromIndex, toIndex }` (cdkDropList drop),
  `textChange` `{ id, value }`, `addVariantEvent` `{ blockId, variantId }`,
  `duplicateVariantEvent` `{ blockId, variantId, newId }`, `clearVariantEvent` `{ blockId, variantId }`,
  `saveEvent`, `saveAndAddEvent` `{ blockId }`, `variableValueChange`, `highlightEvent`.

## Behaviour contracts

- The composed text of the message and the token count use the shared `composePrompt` /
  `estimateContent` over the active unmuted blocks with prompt variables winning over project ones;
  copy puts the composed text on the clipboard.
- Collapsing hides the blocks; the header and token count stay.
- "Add Block" appends a new text block (`Data` disabled until spec 3); the insert control adds at
  its place; menu actions move, rename, mute and delete through the parent.
- Do not regress: the section only emits; the editor rebuilds the full message list.
- Spec 4: forwards `ratings` and `highlightRef` to every block and re-emits `highlightEvent`.

## Contract spec

`message.component.spec.ts` proves C1, C2, C9, C24 and C49. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/message/*.spec.ts'`.

- Data blocks (spec 3): inputs `datasets` and `dataTexts`; outputs `addDataRequestEvent`
  (`{ role, index }`), `openDatasetEvent`, `dataTextChange` `{ itemId, value }`, `executeAllEvent`
  `{ blockId }`. Picking a chip updates `activeId` of the data block through `blocksChange`;
  composed text uses `composePrompt` with datasets (literal data). "Add" on a Data block emits
  `addDataRequestEvent` instead of creating a block; the workspace opens the select dataset modal.

- Data blocks (spec 3): a data block with an `activeId` missing from the dataset resolves the first
  item for its dirty check, matching the block's fallback, so the editor saves the shown item.
