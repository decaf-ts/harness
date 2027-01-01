# dataset

`ngx-decaf-harness-prompt-studio-dataset` (`DcfHarnessPromptStudioDatasetComponent`) is the page
of one dataset of Prompt Studio: details with statistics, prefix and suffix with the wrapped first
item preview, affixation templates, the prompts that use the dataset and the item list with
create, rename, duplicate, collapse, delete, search and versioned text edits.

## Consumer API

- Inputs: `dataset: PromptStudioDatasetView | null` (the stored view), `disabled` (drops edits),
  `writerId` (backup writer id; defaults to a generated id) plus the component contract inputs.
- Outputs: `changedEvent` (name or item count changed; the workspace refreshes the menu and data
  blocks), `deletedEvent` (dataset id once deleted), `openPromptEvent` (prompt id of a prompt link).
- Uses `PROMPT_STUDIO_TRANSPORT` (`getDataset` on replay is done by the workspace; `patchDataset`,
  `deleteDataset`, `deleteDatasetItems`, `createItem`, `patchItem`, `deleteItem`).
- i18n keys under `harness.promptStudio.dataset.*`, `harness.promptStudio.affix.*` and
  `harness.promptStudio.block.selectDataset*`.

## Behaviour contracts

- Statistics: "Item count", "Average token count" and "Median token count" over the latest text of
  every item (`promptStudioTokenCount`, 4 characters per token); average and even-list median are
  rounded.
- Prefix and suffix wrap the first item (order ascending) under "Item Preview"; editing one saves
  only that changed field on blur, and an affixation template fills and stores the pair (block
  templates keep the marker on its own line).
- Items are listed top first (lowest `order`); "Add Item" adds an empty item at the top
  (`order = min - 1`). Each item shows its name (own name or `Item N`), token count and `(vN)` when
  the head version is above 1.
- Editing an item text saves on Ctrl/Cmd+Enter (`Mod-Enter` keymap of the text editor), with
  Shift also saving and adding the next empty item; leaving the editor saves it. Saves send the
  item `baseVersion` so a stale tab keeps both edits instead of silently overwriting a newer head
  (the server creates a new version for a used head and overwrites an unused one).
- Collapsing an item keeps typed text (saves it first); duplicating copies the latest text;
  renaming sets `name`; delete removes the item at once (server refuses with `409` while a live
  batch completion holds it).
- Typed drafts are written synchronously to `localStorage` as one dataset backup per writer
  (`dcf-harness.prompt-studio.dataset-backup.<datasetId>.<writerId>`, helpers in
  `workspace/backup.ts`): leaving by any way backs up, a page unload also sends keepalive requests,
  and opening a dataset replays every entry (identical content is removed; a changed item text is
  replayed with its base version). A failed replay keeps the entry.
- The dataset menu offers "Collapse items", "Expand items", "Delete all items" and "Delete
  dataset"; both deletes ask confirmation first, "Delete all items" keeps the dataset, and a
  refused delete (dataset used by a data block, `409`) shows the message and removes nothing.
- Prompts using the dataset are links (`openPromptEvent`); with none the page says "This dataset
  is not used in any prompts.".

## Gotchas

- Do not save an item text without `baseVersion`: another tab's newer head would be overwritten.
- Do not remove the item keymap: CodeMirror's default `Mod-Enter` inserts a newline and prevents
  the host keydown handler.
- Do not drop typed text on collapse, rename, duplicate or leaving: every path saves or backs up
  first.

## Accessibility

- Icon buttons name themselves (`ariaLabel`) and use the kit tooltip (`ngx-decaf-tooltip`, never a
  native `title`); collapse toggles carry `aria-expanded`; modals are `ngx-decaf-harness-modal`
  with a footer and labelled inputs.

## Test

`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'`
covers C1–C5, C7, C8, C11, C41, C43–C47; backend proofs live in
`tests/integration/plugins/prompt-studio/prompt-studio-datasets-api.test.ts`.
