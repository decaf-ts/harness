# Prompt Studio block (`ngx-decaf-harness-prompt-studio-block`)

One block of a message: header with drag handle, collapse, name, token count, copy and block menu;
variant bar and text editor (variable highlight, popover and `{{` completion) for a text block.

## Consumer API

- Inputs: `block` (required), `text` (draft of the active variant), `promptVariables`,
  `projectVariables`, `versions`, `ratings` (`PromptStudioRatingCounts` by ref id),
  `highlightRef` (ref id highlighted in the completion list), `disabled`, `dirty`, `canMoveUp`,
  `canMoveDown`, plus the component contract inputs.
- Outputs: `textChange` `{ id, value }`, `selectVariantEvent`, `addVariantEvent` `{ variantId }`,
  `duplicateVariantEvent` `{ variantId, newId }`, `clearVariantEvent`, `deleteVariantEvent`,
  `renameVariantEvent`, `moveEvent` `"up" | "down"`, `renameEvent` `{ name }`, `muteEvent`,
  `deleteEvent`, `saveEvent`, `saveAndAddEvent`, `variableValueChange`, `highlightEvent` (the
  active ref id: the active variant id for a text block, the active item id for a data block).

## Behaviour contracts

- An unnamed block shows `Block#` plus the first 6 characters of its id without its generated
  `block-` prefix (the same default name a completion's fragment trail freezes); the token count and
  header copy use `estimateContent` / the shared scanner with variables resolved.
- Ctrl/Cmd+Enter emits `saveEvent`; Ctrl/Cmd+Shift+Enter emits `saveAndAddEvent`; leaving the editor
  with `dirty` emits `saveEvent`. Both shortcuts are bound in the CodeMirror keymap of the variable
  extensions for text blocks and of a keymap-only extension for data blocks (`Mod-Enter`,
  `Shift-Mod-Enter`), so they never insert a newline; the host keydown listener also ignores events
  already handled by CodeMirror (`defaultPrevented`). A data block's keymap never scans variables.
- Pressing another highlighted variable while a value is edited switches the popover to that
  variable; when `promptVariables` or `projectVariables` change, the active variable is resolved
  again so the popover shows the stored scope and value.
- Muting marks the block `data-muted="true"` and adds the faded class; delete asks confirmation in
  a modal first.
- The header highlight control (`prompt-studio-block-highlight-<blockId>`, `aria-pressed` true
  while `highlightRef` equals the active ref) emits `highlightEvent` with the active ref id.
- Variant chips and dataset item chips show their rating bar when the ref id has rated
  completions (see `variant-bar` README); item bar testids are
  `prompt-studio-data-item-ratings-<blockId>-<itemId>` and
  `prompt-studio-data-item-rating-<blockId>-<itemId>-<grade>`.
- Do not regress: new variant ids are generated here and passed to the owner, which creates the
  text (`""` for a new variant, the copied text for a duplicate).

## Contract spec

`block.component.spec.ts` proves C3, C4, C5, C6, C7, C8, C9, C10, C22, C23 and the data block
rating bars and highlight control (C8, C28 inputs). Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'`.
## Data blocks

A `data` block (`block.kind === "data"`, `datasetId`, `activeId` = item id, `variants: []`) takes
`dataset: PromptStudioDatasetView | null` and `itemTexts: Record<string, string>` and adds
`openDatasetEvent` (dataset link), `selectDataItemEvent` (chip picked), `dataTextChange`
`{ itemId, value }` and `executeAllEvent` (block menu "Execute for all variants"). It shows the
dataset name as a link, one chip per item (`aria-pressed` on the active item), the prefix and
suffix lines and the text editor of the active item; its tokens come from
`promptStudioTokenCount(prefix + text + suffix)`; composition is literal, never scanning
`{{name}}` inside the item. When `activeId` is missing from the dataset (the active item was
deleted elsewhere) the block resolves the first item, so the editor, header, chip and save events
agree on that item. The selected chip and the variant bar's active chip use the accent-weak token
(`bg-[var(--dcf-harness-accent-weak)]`), readable in light and dark. The block menu keeps
"Execute for all variants" for every block; with no dataset it shows the select dataset note, with
an empty dataset it shows the no-items note.

## Test

