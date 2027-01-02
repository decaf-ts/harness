# Prompt Studio workspace (`ngx-decaf-harness-prompt-studio-workspace`)

The Prompt Studio page body: side menu, model bar, editor with tabs and the completions of the open
prompt. It is the component `PromptStudioPage` places with `@uislot`, so the single route
`/studio/prompts` (with `:promptId` as a child that only matches the address) draws it through
`ngx-decaf-harness-plugin-host`; one workspace stays mounted between `/studio/prompts` and
`/studio/prompts/:promptId`.

## Inputs

- `promptId` (optional; the route parameter `promptId` and the `/studio/prompts/:promptId` address
  are also read), plus the component contract inputs. Transport comes from
  `PROMPT_STUDIO_TRANSPORT`; updates from `HARNESS_UPDATES` (`PROMPT_STUDIO_UPDATES` =
  `PromptStudio`, item = prompt id).

## Editor draft (spec 2)

- The draft of one prompt is the owner of the WHOLE document: `messages` (blocks and variants),
  `texts` (one entry per text variant, new variant ids included) and `variables`, beside `params`,
  provider/model and notes. It also keeps the last server-confirmed document (`savedMessages`,
  `savedTexts`, `savedVariables`), so the dirty variants it publishes to the editor
  (`dirtyVariants` input, used by a block to save when left) are real local edits.
- Every structural change (add, mute, delete, rename, drag/move, variant add/duplicate/select/clear)
  goes through the draft and autosaves by itself in the same serialized queue; typed text saves on
  Ctrl/Cmd+Enter, leaving the dirty editor (blur) and Save. A document save sends `messages` of the
  draft, the `texts` of the variants those messages hold and the prompt `variables` with the draft
  revision in one PATCH, so a variant added locally is never refused as unknown. A document save is
  built from the current draft when the request is sent, not when it is queued, so a save queued
  behind a `409` reload carries the merged document and the reloaded revision.
- Prompt variables follow the server answer (a saved `{{name}}` joins with `""`, an unused one
  drops, a name the project defines does not join) unless that name was edited locally since the
  request was sent. A server answer or reload (409, prompt menu) updates the last confirmed
  document and never drops a local change: a variant or text added or typed while a save was in
  flight, or before a 409 reload, stays in the draft and its dirty state.
- The project variables are read on project open/refresh from
  `GET /prompt-studio/projects/:id/variables`; a value changed on the Variables tab or in a block
  popover goes to `PATCH` (prompt scope) or `PUT` (project scope). Before the `PUT` replaces the
  list, the current server list is read and only the intended change is applied on top of it, so a
  variable another tab added meanwhile is never deleted. The side menu opens the project
  panel (`projectPanelOpen`); a stored name or variable change updates the projects list and the
  project variables.
- Every way of leaving saves the dirty editor and first writes a synchronous local backup of the
  unsaved document (`backup.ts`, `localStorage` key
  `dcf-harness.prompt-studio.backup.<promptId>.<writerId>`: prompt id, writer id, base revision,
  the last server-confirmed document as base and the local draft; no secret and no other field):
  going back to the prompt list, switching prompt or project, destroying the workspace and a page
  unload write this instance's own entry before any request; a page unload (`beforeunload`) also
  sends the pending draft with a `keepalive` PATCH, and blocks while a save is in flight or when
  the backup cannot be stored (quota). Each editor instance is its own writer: it writes and
  removes only its own entry in normal operation, and a successful save of that prompt removes
  its entry when the saved content covers the draft, else rewrites it with the newer unsaved
  draft (the entry is never shared between tabs). Opening a prompt replays every entry of that
  prompt: server content equal to the entry's draft removes the entry; the server at the entry's
  base revision takes the draft, saves, and removes the entry only after the server accepted it;
  any other revision keeps the server document active and never deletes anything, adding only the
  draft's changed texts (relative to the entry's base) as non-active recovery variants (skipping a
  text already among the block's variants; a block the server no longer has is re-added) with a
  notice, saving and removing the entry after acceptance. A failed replay save keeps the entry. A
  backup is applied only to the prompt id it names (a foreign `promptId` is ignored and kept) and
  only a deleted prompt removes every entry of that prompt (side menu delete and a `404` open).
  The pending check (`hasUnsavedDocument`) covers the document parts, notes, provider/model and
  params, so a duplicate, a prompt switch or a leave flushes all of them.
- Preview opens `ngx-decaf-harness-prompt-studio-preview` with the draft messages, texts and
  project variables. The model bar receives the resolved variables (prompt wins over project).

## Behaviour contracts

- Loads the projects on start and opens project `default` (`Default`) when none is chosen; prompts
  and datasets are read and new prompts are created in it. Opening a prompt or dataset address loads
  that item's project (from its `projectId`) with its lists, so a reload or bookmark keeps the side
  menu and the New buttons working.
- New Prompt calls `createPrompt(projectId)` without a name (the server generates it), refreshes the
  lists and opens the created prompt; the editor then shows its empty system and user texts.
- One owner keeps the local draft and the save queue of every prompt id (texts, params,
  provider/model and notes). Edits merge into the draft and the screen reads the draft, never the
  last server answer. Save, notes, model and parameter changes PATCH with the draft's own id and
  latest revision: one PATCH in flight per prompt, patches queued meanwhile merge into the next one,
  and a server answer advances the revision without overwriting a field changed since that request
  was sent. Parameter edits arrive as `{ key, value }` deltas.
- Text typed while a save is in flight is kept: on success the saved texts are the new base and
  every draft that differs from what was sent stays in the field and stays dirty.
- Opening another prompt, switching project or creating a prompt saves pending typed text first;
  a refused save keeps the open prompt and its text. Only the last open request stays on screen
  when prompt rows are clicked faster than the save latency. A pending patch of the prompt being
  left stays addressed to that prompt and never writes into the prompt opened afterwards.
- While the prompt in the address is not the one loaded on screen (`switching`: a prompt is
  still loading, or another one is still shown), the editor, the model bar, Save and Generate
  are disabled and drop edits and generation: nothing typed or generated lands on the wrong
  prompt. The stored text of the new prompt shows once its load answers, and a Generate never
  saves one prompt and runs another.
- Opening a prompt navigates to `/studio/prompts/:promptId`; a prompt opened from the address keeps
  the address as it is. The workspace follows every navigation: the address drives what is shown,
  including back/forward and an address with no prompt (which clears the selection). Deleting the
  open prompt returns to `/studio/prompts`.
- An unknown or deleted prompt (404 on the route) shows the not-found state
  (`prompt-studio-not-found`) and still loads the default project in the side menu.
- A `409` reloads the prompt and merges the document three ways (`merge.ts`): base = last
  server-confirmed snapshot, local draft, server view. Blocks merge by identity across both
  messages, so a move on one tab against an edit on the other keeps one block in the moved
  message; variants merge by id and texts and variables by key. A side that did not change an item
  takes the other side's add, delete or edit; both changed the same variant text means the local
  text stays in the variant and the server text becomes a new non-active variant of the same block,
  with a notice; a conflict variant is not added when its text already exists among the block's
  variants; a block another tab added is never deleted by a tab that never saw it. A block or
  variant edited on one side (including the text of a variant) and deleted on the other is kept
  with the edit, both directions, with a notice (`data-kind` `edit-kept` / `delete-reverted`); a
  move between messages counts as an edit, so a move against a delete keeps the block in the
  moved message with the notice.
  Notices stay until dismissed. The screen shows the merged document, and a document save
  (structural edit, typed text or prompt variables) refused with 409 is retried once at the merged
  revision (back to the list, history navigation and destroy included); the stale notice clears
  when a save succeeds or the reload leaves nothing unsaved, and a retry that 409s again says
  plainly that the changes were not stored.
- A server view whose `revision` is older than the one already known is ignored, so a late GET
  never shows stale text over a newer server state.
- Duplicate waits for the pending saves of the open prompt before calling `duplicatePrompt`, so the
  copy carries what the screen shows, notes, provider/model and params included. An open still
  waiting for a pending save drops its late result when another prompt is clicked: the last click
  wins. A project variable offers an "Override in prompt" action, so a name the project defines
  gets a prompt value that wins.
- Preview, block highlight and the model bar resolve variables with `resolveVariables`: a non-empty
  prompt value wins over the project value, and an empty prompt value counts as unset when the
  project defines the name (AC 31, AC 22).
- Refusals show the detail or message of the error without internal prefixes
  (`[ClassName][status]`, `[ClassName] status |`).
- Generate saves the drafts first and only calls `POST /prompts/:id/completions` when that save went
  through; a refused save (409 or 422) reloads or reports the error and starts no completion.
- A reload caused by the prompt menu (rename, duplicate) keeps the typed drafts, as a `409` does.
- The update source `PromptStudio` reloads the completions of the open prompt, so a new status is
  shown without reload. Cancel on a queued or running completion card calls
  `POST /prompt-studio/completions/:id/cancel` and reloads the completions.
- Completions are paged 20 at a time through `GET /prompt-studio/prompts/:id/completions?page=&limit=`;
  the Newer/Older pager appears when the prompt has more than one page. List answers are kept in
  request order (a request sequence): a late answer of an earlier search or filter is dropped,
  and when the requested page is past the last page of matching rows (its rows were archived,
  deleted or rated out of the filter) the last page with rows is loaded instead. The Details tab shows the
  `costs` and the `unpricedCount` the server sums over every completion of the prompt, not the
  values of the loaded page, and `allTotal` (every completion, archived included) as its total.
- Generation calls `POST /prompts/:id/completions` and reloads the completions. The prompt
  summary of the side menu takes the completion total of the server list after every load of
  completions, so its count is never stale after Generate or Cancel.
- Deleting the open prompt clears the editor and stops observing the update source.

## Completion list controls (spec 4)

- Filter bar (`prompt-studio-completions-filters`): search (`prompt-studio-completions-search`,
  output contains, ignoring case), grade toggles (`prompt-studio-grade-filter-<grade>`, one or more
  grades), archive view toggle (`prompt-studio-archive-view`), clear filters
  (`prompt-studio-clear-filters`, resets search, grades, highlight and archive view), list mode
  (`prompt-studio-mode-minimal|details|details-fragments`) and output format
  (`prompt-studio-format-text|markdown`). With no filter set, `listCompletions` is called with the
  three positional arguments; otherwise a fourth filters object `{ rating?, search?, ref?, archived?
  }` is passed.
- The block highlight control (`highlightEvent` of the editor) toggles `highlightRef` and filters
  by `ref`; pressing it again clears it. Opening another prompt or clearing the filters resets the
  highlight, search, grades and archive view. When the highlighted ref is no longer the active ref
  of any block of the prompt (another variant or item was selected, or the variant, item or block
  was removed), the highlight is cleared and the list reloads without the `ref` filter.
- The header shows the matching total (`prompt-studio-completions-total`, `list.total`), the archive
  view toggle and Delete all (`prompt-studio-delete-all`) once the prompt has any completion.
- Rating a completion on a card (`ratedEvent`) re-reads the completions and
  `GET /prompt-studio/prompts/:id/ratings`, redrawing the bars under every chip without a reload.
  Ratings also reload on prompt open, Generate and every `PromptStudio` update event.
- Archive (`archiveEvent`) and restore (`restoreEvent`) send `PATCH { archived: true|false }` and
  reload the list. Deleting one completion (`deleteEvent`) or all (`deletePromptCompletions`) opens
  a confirmation modal first (`prompt-studio-delete-completion-modal` /
  `prompt-studio-delete-all-modal`, `-cancel`/`-confirm` buttons); cancel sends no `DELETE`; a `409`
  keeps the rows, leaves the error in `prompt-studio-action-error` and keeps the dialog open.
- The chosen list mode and format are stored in this browser (`localStorage`
  `dcf-harness.prompt-studio.completion-mode` and `-format`), so they survive a reload.
- Empty states: with no completion at all (`allTotalCompletions() === 0` and no filter) the page
  shows "No completions yet" (`prompt-studio-no-completions`); when the active list is empty only
  because every completion is archived it shows "Every completion is archived."
  (`prompt-studio-all-archived`) with a "Show archived" control (`prompt-studio-show-archived`);
  with active filters matching nothing it shows `prompt-studio-no-match` and the clear-filters
  control.

## Fields and navigation

- Form fields keep their bound state across navigations. The library's fields (`ngx-decaf-input`,
  `ngx-decaf-select`, `ngx-decaf-text-area`, `ngx-decaf-checkbox`) clear their value on
  `NavigationStart`; the workspace provides the Router wrapper of `services/field-values.ts`
  (`PROMPT_STUDIO_FIELD_VALUE_ROUTER`, using `SkipSelf`) that omits `NavigationStart` for its whole
  subtree, so every Prompt Studio field — side menu search, details notes, model bar params, editor,
  dataset page, dialogs and the evaluator form — stays bound to its draft when a navigation is
  cancelled (browser Back answered with Keep editing, a guard answering false). Without it the
  draft survives while the control shows blank, and text typed there replaces the stored text.
  The wrapper never leaves Prompt Studio; the rest of the application keeps the application Router.

## Gotchas

- A new prompt has a system message with no blocks (`messages[0].blocks = []`); a person adds a
  system block with Add Block, and the block is saved like any other structural change.
- Below `md` the side menu stacks above the editor instead of clipping it.
- **Do not regress:** local document changes made since the last server-confirmed document win over
  what a server answer or a `409` reload brings for the same item; an item only the server changed
  takes the server value, and a new block or variant typed into while a save is in flight is never
  dropped by the answer. A stale tab's save must never delete a block or version another tab added.

## Contract spec

`workspace.component.spec.ts` and `src/frontend/src/app/pages/prompt-studio/PromptStudioPage.spec.ts`
prove C70, C73, C76, C80 and C88, plus the acceptance review fixes of findings 1-4, 6, 7, 9 and 10
(leave saving, merge conflicts and notices, older revision guard, stale notice), round 2
(local backup on every leave, restore through the merge on the next open, quota block, no-op and
prompt-id scoping, move against delete, duplicate conflict text) and round 3 (one entry per
writer, own-entry removal and rewrite on save, replay of every entry with server-active recovery
variants, kept entry on failed replay save). Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/workspace/*.spec.ts' '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`.

## Datasets and data blocks (spec 3)

- The workspace hosts the dataset page (`ngx-decaf-harness-prompt-studio-dataset`) at
  `/studio/prompts/datasets/:datasetId` and the select dataset modal (`block.selectDataset*` texts,
  `data-testid="prompt-studio-select-dataset-modal"`); dataset and data draft state lives in
  `workspace/datasets.ts` (`PromptStudioDatasetDesk`), which owns the open dataset, the dataset
  views of data blocks, edited item texts, their local backups and the batch actions.
- Data blocks get their dataset from `ensureViews` of the open prompt document; editing an item
  text in a data block saves it with `patchItem(id, { text, baseVersion })` in the same save queue
  as the prompt document (Save, Generate and every leave flush it first).
- "Execute for all variants" (`executeAllEvent`) saves the prompt then calls `createBatch`; live
  batches show a cancel button (`data-testid="prompt-studio-cancel-batch-<batchId>"`) that calls
  `cancelBatch` and refreshes the completion list. Completion updates still arrive through the
  `PromptStudio` update source of the open prompt.
- Renaming a dataset on its page refreshes the side menu list and the cached dataset views so data
  blocks show the new name; deleting the open dataset clears the page and returns to the list.

## Datasets draft (spec 3 fixes)

- The workspace desk (`PromptStudioDatasetDesk`) delegates every dataset draft, save, backup,
  keepalive and replay to `PromptStudioDatasetDrafts` (`workspace/dataset-drafts.ts`), the same
  owner the dataset page uses through its `draftStore` input. Item saves send `baseVersion` and
  `baseUpdatedAt`; dataset prefix/suffix saves send `baseUpdatedAt` and a stale base gets `409`.
  The dataset page and the workspace share notices (`item-conflict`, `affix-conflict`,
  `item-deleted`, `item-backup-kept`; a notice may carry the kept `text`) and a failed save or
  backup keeps the draft and blocks leaving while the save is in flight. A draft is compared with
  the value being saved while its request is in flight (a revert to the last stored text stays
  dirty); an item answered `404` drops its draft with a notice showing the text; replay keeps the
  server text when it moved past the backup's base, keeps another writer's backup until it is used
  and names the discarded value in the notice.
- Data block edits from the prompt workspace go through the same store; the workspace keeps
  `leaving` locks on the editor and dataset page while a leave is in flight, refreshes dataset
  views on update events (including renames from the side menu) and replays backups against the
  fresh server view.

## Dashboard and exports (spec 6)

- With no prompt selected (and no dataset open, not not-found) the main area draws
  `ngx-decaf-harness-prompt-studio-dashboard` with `projectId`, `hasPrompts` and `revision`;
  `newPromptEvent` calls `newPrompt()` and `changedEvent` refreshes the project (C9 in the page
  spec).
- The completions section head offers "Export prompt" (`prompt-studio-export-prompt-open`) and
  "Export completions" (`prompt-studio-export-completions-open`); the workspace hosts both dialogs
  with the open prompt id, the active completion filters and, for one completion, the id emitted
  by `completion-card`'s `exportEvent`. `projectRevision` is bumped on project saves, imports and
  changes so the dashboard reloads its sums.
