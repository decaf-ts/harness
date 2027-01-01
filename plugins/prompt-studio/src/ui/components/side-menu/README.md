# Prompt Studio side menu (`ngx-decaf-harness-prompt-studio-side-menu`)

Project select, search field, prompts and datasets of the chosen project. Composes the library
`ngx-decaf-list` (custom source, infinite), `ngx-decaf-searchbar` and the core
`ngx-decaf-harness-menu`; the prompt rows are `ngx-decaf-harness-prompt-studio-row`.

## Consumer API

- Inputs: `projects` (`ProjectView[]`), `projectId`, `prompts` (`PromptStudioPromptSummary[]`),
  `datasets` (`PromptStudioDatasetSummary[]`), `selectedPromptId`, `loading`, `error`, plus the
  component contract inputs (`theme`, `className`, `uid`, `locale`, `refreshing`, `enableDarkMode`).
- Outputs: `projectChange(id)`, `newPromptEvent`, `openPromptEvent(id)`, `duplicateEvent(id)`
  (Duplicate chosen), `changedEvent` (after a rename or delete), `deletedEvent(id)`.

## Behaviour contracts

- Lists prompts with `completionsCount` and datasets with `itemsCount`; typing in the search keeps
  only rows whose name contains the text, ignoring case (`noMatch` when the section empties).
- "New Prompt" emits `newPromptEvent`; the owner creates the prompt.
- Each prompt row menu offers Rename, Duplicate and Delete. Rename reads the prompt (`getPrompt`)
  for its current revision before `patchPrompt` and emits `changedEvent`; Duplicate emits
  `duplicateEvent` and the owner calls `duplicatePrompt` once its pending saves settle. Delete opens
  a confirmation window first: only the confirmed button sends `DELETE`, then emits `deletedEvent`
  and `changedEvent`.
- **Do not regress:** the core menu emits `closeEvent` before `selectEvent`; the selected prompt is
  remembered so the action still knows its target after the menu closes.

## Contract spec

`side-menu.component.spec.ts` proves C74, C75 and C77. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/side-menu/*.spec.ts'`.

## Datasets (spec 3)

- `selectedDatasetId` highlights the open dataset row; the `+` icon button beside "Datasets"
  (`data-testid="prompt-studio-new-dataset"`) emits `newDatasetEvent`; opening a dataset row emits
  `openDatasetEvent`, deleting emits `deletedDatasetEvent`.
- Dataset rows have Rename and Delete in the row menu (no Duplicate): Rename sends
  `patchDataset(id, { name })`, Delete asks confirmation and sends `deleteDataset(id)`; both emit
  `changedEvent` after success.

- Renaming a dataset opens the shared rename modal titled "Rename dataset" (prompts keep "Rename
  prompt"); after the rename the owner refreshes the loaded prompt views so data blocks show the
  new dataset name.
