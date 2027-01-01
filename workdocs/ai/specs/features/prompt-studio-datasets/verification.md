# Prompt Studio datasets verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 050531e83
**Verifier**: independent sub-agent (author != verifier)

Walked the real app at `4f325120f` (docs-only commits after the proofs) with fresh temp home and persistence, mock provider, Playwright on Chrome.

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `dataset-workspace.spec.ts` `[C1] pressing + beside Datasets creates a dataset and opens its page` | yes |
| C2 | `dataset.component.spec.ts` `[C2] shows item count, average and median`; `prompt-studio-datasets-api.test.ts` `[C2]` | yes |
| C3 | `dataset.component.spec.ts` `[C3] Add Item adds an empty item at the top` | yes |
| C4 | `dataset.component.spec.ts` `[C4] Ctrl/Cmd + Enter saves the item` | yes |
| C5 | `dataset.component.spec.ts` `[C5] renames, duplicates, collapses and deletes` | yes |
| C6 | `prompt-studio-datasets-api.test.ts` `[C6] saving a used item head` | yes |
| C7 | `dataset.component.spec.ts` `[C7] searching keeps items` | yes |
| C8 | `dataset.component.spec.ts` `[C8] editing Prefix or Suffix` | yes |
| C9 | `affix-templates.component.spec.ts` `[C9] each inline affixation template` | no - asserts only the emitted pair; no test holds that the page fills prefix/suffix (removing `(pickEvent)` wiring stays green) |
| C10 | `affix-templates.component.spec.ts` `[C10] each block template` | no - same as C9 |
| C11 | `dataset.component.spec.ts` `[C11] lists the prompts`; `prompt-studio-datasets-api.test.ts` `[C11]` | yes |
| C12 | `prompt-studio-datasets-api.test.ts` `[C12] refuses to delete a dataset used` | yes |
| C13 | `prompt-studio-datasets-api.test.ts` `[C13] answers 413` | yes |
| C14 | `prompt-studio-datasets-api.test.ts` `[C14]`; `prompt-studio-datasets-run.test.ts` `[C14]` | yes |
| C15 | `prompt-studio-datasets-api.test.ts` `[C15] every route of spec 3 answers 401` | yes |
| C16 | `prompt-studio-datasets-api.test.ts` `[C16]` | yes |
| C17 | `prompt-studio-datasets-api.test.ts` `[C17]` | yes |
| C18 | `prompt-studio-datasets-api.test.ts` `[C18]` | yes |
| C19 | `prompt-studio-datasets-api.test.ts` `[C19]` | yes |
| C20 | `prompt-studio-datasets-api.test.ts` `[C20]` | yes |
| C21 | `prompt-studio-datasets-api.test.ts` `[C21]` | yes |
| C22 | `prompt-studio-datasets-api.test.ts` `[C22] deletes every item` | no - version assertion is vacuous (`view.items[0]` is undefined, so `not.toContain(undefined)`) |
| C23 | `prompt-studio-datasets-api.test.ts` `[C23]` | yes |
| C24 | `prompt-studio-datasets-api.test.ts` `[C24]` | yes |
| C25 | `prompt-studio-datasets-api.test.ts` `[C25]` | yes |
| C26 | `data-block.spec.ts` `[C26] Add on a Data block` | yes |
| C27 | `data-block.spec.ts` `[C27]` | yes |
| C28 | `prompt-studio-datasets-run.test.ts` `[C28]`; `data-block.spec.ts` `[C28] (two tests)` | yes |
| C29 | `prompt-studio-datasets-run.test.ts` `[C29]`; `data-block.spec.ts` `[C29] editing a data block saves` | yes - blur save only; no leave path (see findings) |
| C30 | `prompt-studio-datasets-run.test.ts` `[C30]` | yes |
| C31 | `prompt-studio-datasets-run.test.ts` `[C31]` | yes |
| C32 | `prompt-studio-batches.test.ts` `[C32]` | yes |
| C33 | `prompt-studio-batches.test.ts` `[C33]` | yes |
| C34 | `prompt-studio-batches.test.ts` `[C34]` | yes |
| C35 | `prompt-studio-batches.test.ts` `[C35]` | yes |
| C36 | `prompt-studio-batches.test.ts` `[C36]` | yes |
| C37 | `prompt-studio-batches.test.ts` `[C37]` | yes |
| C38 | `prompt-studio-batches.test.ts` `[C38]` | no - two completions run at once, so none is queued when one fails; "goes on with the others" unheld |
| C39 | `prompt-studio-batches.test.ts` `[C39]` | yes |
| C40 | `prompt-studio-batches.test.ts` `[C40]` | yes |
| C41 | `prompt-studio-batches.test.ts` `[C41]`; `dataset-workspace.spec.ts` `[C41]` | yes |
| C42 | `prompt-studio-batches.test.ts` `[C42]` | yes |
| C43 | `dataset-workspace.spec.ts` `[C43] renaming a dataset`; `side-menu.component.spec.ts` `[C43] choosing Rename on a dataset row` | no - side-menu rename asserts only the transport call; data blocks keep the old name (finding) |
| C44 | `dataset.component.spec.ts` `[C44]`; `prompt-studio-datasets-api.test.ts` `[C44]` | yes |
| C45 | `dataset.component.spec.ts` `[C45]` | yes |
| C46 | `dataset.component.spec.ts` `[C46]`; `prompt-studio-datasets-api.test.ts` `[C46]` | yes |
| C47 | `dataset.component.spec.ts` `[C47]` | yes |
| C48 | `plugin-structure.test.ts`, `settings-layouts.test.ts`, `tags-held.test.ts` | yes |
| C49 | `own-texts.test.ts` | yes |
| C50 | shell proof in `checks.md` (`test -s` README, `grep` dataset) | yes |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| **blocker** - Data block text is lost on in-app return to the prompt list (browser Back), with a healthy server | Prompt with data block; open it from the list, type in the block, press Back without blurring. Server keeps `stored item`, no backup in localStorage, Forward shows old text. `plugins/prompt-studio/src/ui/components/workspace/workspace.component.ts:768` checks only `pendingPatchOf(state)` (prompt document), then `clearSelection` -> `clearPromptData` (`:1404`) drops item drafts | count data item drafts as pending on every clear/leave path | 92def40143323a45d33beadfa6e94559bf8a956b |
| **blocker** - Text typed in a data block while leaving is lost | Delay `PATCH /items/*` 4s; type `first part`, click the dataset link, keep typing ` SECOND PART`. Editor stays editable and shows both; server ends `first part`, page moves to the dataset. `plugins/prompt-studio/src/ui/components/workspace/workspace.component.ts:1409-1416`: flush once, then clear drafts | lock the editor during leave or flush until no draft differs | 92def40143323a45d33beadfa6e94559bf8a956b |
| **blocker** - Two tabs: an item with an unused head is silently overwritten (dataset page and data block) | `PATCH /items/:id {text:"AAA",baseVersion:1}` then `{text:"BBB",baseVersion:1}`: both 200, server holds only `BBB`, version 1. Same in two real tabs on both screens, no alert. `plugins/prompt-studio/src/backend/services/datasets.ts:429-434` detects staleness by version number, which an in-place overwrite never moves. Existing C29 test uses a used head only | revision (or updatedAt/body) compare on the item | a5aa83c570225167908c5809e06e073a05912bbb |
| **blocker** - One tab: data block shows the text from before a dataset-page edit and overwrites the newer text | Open prompt with data block, follow the dataset link, change the item (and prefix), click the prompt link: block and prefix still old. Type ` EDIT` in the block, blur: server = `OLD ITEM EDIT`, newer text gone (version 1, unrecoverable). Rerun: 4/4 overwritten at once on blur; 4/4 with Ctrl+Enter, overwritten at the next reload. `plugins/prompt-studio/src/ui/components/workspace/datasets.ts:212` reuses cached `views()[id]`; dataset page saves never refresh it | refetch or update the cached view after item/affix saves | 92def40143323a45d33beadfa6e94559bf8a956b |
| **blocker** - Typed Prefix/Suffix is lost when its save fails and the page is reloaded | Abort `PATCH /datasets/*` and keep aborting through the reload; type a suffix, blur (alert `Failed to fetch`), reload: server `""`, field `""`, no backup. `plugins/prompt-studio/src/ui/components/dataset/dataset.component.ts:723-741` `draftState` puts the draft prefix/suffix into BOTH `base` and `local`, so replay (`:364`) can never fire and `removeOwnBackupIfClean` treats a dirty affix as clean. Also `sendOnLeave` (`:707`) sends the affix without `keepalive` | base = stored affix, local = draft; keepalive | 92def40143323a45d33beadfa6e94559bf8a956b |
| **blocker** - Typed item text is lost on tab close when localStorage refuses the backup; no warning | Dataset with 15 items of 199000 chars (within 500 x 200000). Edit one, close the tab: no `beforeunload` dialog, server unchanged, reopen shows old text. `plugins/prompt-studio/src/ui/components/workspace/workspace.component.ts:314-315` ignores `backupDraft()` false (keepalive is capped at 64 KB); backup stores every item twice (`plugins/prompt-studio/src/ui/components/dataset/dataset.component.ts:688`) | back up only dirty items; preventDefault when backup fails | 92def40143323a45d33beadfa6e94559bf8a956b |
| **major** - Ctrl/Cmd + Enter in a data block does not save and adds newlines to the item text | Type ` more` in a data block, press Ctrl+Enter: editor `stored more\n\n`, server still `stored`; the newlines are stored at the next blur. The hint under the prompt says Ctrl or Cmd + Enter saves. `plugins/prompt-studio/src/ui/components/block/block.component.html:150` editor has no `[extensions]="editorExtensions()"` (the text block editor at `:88` has it) | pass the keymap extensions to the data editor; test it | 92def40143323a45d33beadfa6e94559bf8a956b |
| **major** - Data block stays dead after "Delete all items" + Add Item (or when added over an empty dataset); text typed in it vanishes | Block over dataset -> Delete all items -> Add Item -> return: one chip, not pressed, editor empty; `activeId` still the deleted id (or `item-unset`). Type, blur: server item stays `""`. Only clicking the chip recovers. `plugins/prompt-studio/src/ui/components/workspace/workspace.component.ts:1434`; `plugins/prompt-studio/src/ui/components/block/block.component.html:150` | fall back to the first item when `activeId` is unknown | 92def40143323a45d33beadfa6e94559bf8a956b |
| **major** - Selected item chip is unreadable in the default dark theme | Any data block: pressed chip text `rgb(244,245,246)` on `oklch(0.9 0.002 250)`, about 1.1:1. `plugins/prompt-studio/src/ui/components/block/block.component.html:134` (`--dcf-harness-color-primary-tint`) | tint token with contrast at least 4.5:1 | 92def40143323a45d33beadfa6e94559bf8a956b |
| **major** - AC 28: renaming a dataset from the side menu leaves the old name in the open prompt's data block | Open prompt, side menu dataset `...` -> Rename -> Save: server `RENAMED SET`, block link still `Batch two`. `plugins/prompt-studio/src/ui/components/workspace/workspace.component.ts:506` refreshes lists only, not `views` | refresh loaded dataset views too; test in C43 | 92def40143323a45d33beadfa6e94559bf8a956b |
| **minor** - Dataset rename window is titled "Rename prompt" | Side menu dataset -> Rename. `plugins/prompt-studio/src/ui/components/side-menu/side-menu.component.html:131` | own title key for datasets | 92def40143323a45d33beadfa6e94559bf8a956b |
| **minor** - Default `Item N` names follow the filtered position while searching | Items `alpha`,`beta`: search `beta` shows it as `Item 1` (was `Item 2`). `plugins/prompt-studio/src/ui/components/dataset/dataset.component.html:194` | index from the unfiltered list | 92def40143323a45d33beadfa6e94559bf8a956b |
| **minor** - C9/C10, C22, C38 tests do not hold their claims | See `## Checks` | page-level template test; assert version rows by the deleted ids; fail one of more than 4 | a5aa83c570225167908c5809e06e073a05912bbb, 92def40143323a45d33beadfa6e94559bf8a956b |
| **major** (re-check) - Dataset page opened by address (reload, bookmark) has no project: side menu empty, New Prompt and Datasets + do nothing. Present since the first build; round 1 missed it | Open or reload `/studio/prompts/datasets/<id>` (5/5). `plugins/prompt-studio/src/ui/components/workspace/workspace.component.ts:862-865` returns after `datasetDesk.open` without loading a project | load the dataset's project, as `openPrompt` does | 94f85a7cc71704b35d4a75ccc976b3f1ce460585 |
| **major** (re-check) - Reverting a field while its save is in flight is lost | Delay item PATCH 3s; in a data block type `mistake`, blur, retype `original`, blur: editor and server end `mistake` (3/3, page and block). Same for Prefix typed then cleared: ends `oops`. `plugins/prompt-studio/src/ui/components/workspace/dataset-drafts.ts:248` and `:275` drop the draft because it equals the not-yet-updated stored value | keep the draft while a save of that entity is in flight | 161b0b9a60e01f338a2b5ca02a054b238eaace4d |
| **minor** (re-check) - Item deleted in another tab while a draft exists traps the prompt until reload | Type in a data block, `DELETE` the item, blur: dataset link and New Prompt refused with `Unknown item` | drop the draft on 404 with a notice | a5542046c693caaf0bfc0b5bb281e572ca6f58e4 |
| **minor** (re-check) - Two tabs with unsaved Prefix while saves fail: only one survives replay | Both closed, reopen: one value saved, conflict notice, the other gone from storage. Item texts keep both as versions | name the discarded value in the notice | 4addbd1e8465c6f8637a30ed58628af54e716f40, 3f8d2103ad9ef77aec71913d44e3035505a511e4 |
| **minor** (re-check) - A replayed old backup becomes the current item text over a newer one | Newer text stays only as the previous version; no screen shows item versions. A notice appears | design choice to confirm | 4addbd1e8465c6f8637a30ed58628af54e716f40 |

## Final re-check at `7239bf38f`

The two majors and three minors of the second round no longer reproduce in the real app. A pass of ordinary editing (Ctrl+Enter, blur, reload while focused, item rename, data block, browser Back) raised no notice and created no version.

Accepted minor, not blocking: an unused backup is never removed, so its notice returns on every open, also after Dismiss; for a deleted item nothing on screen can clear it. A "Discard" action would.

## Re-check at `c302d610b`

Round 1 findings 1-12 no longer reproduce in the real app (back, slow leave, two tabs, stale view, failed suffix save, quota, delete all, Ctrl+Enter, rename, dialog title; item numbering and chip colour by code and computed style). Repeated ordinary edits created no extra version and no notice; server down keeps the draft and saves it later.

## Probed and held

- Item `{{name}}` with pair `{{` `}}` and a variable `name` is sent as `{{name}}`, not substituted.
- 200000 chars `201`, 200001 `413`; item 500 `201`, item 501 `413`; batch on a one-item block `422`.
- Execute for all variants (7 items, mock): 7 done, active item unchanged. Delete of a dataset in use is refused naming the prompt.
- Data block text survives reload, tab close and blur; a 100000-char item closed mid-edit is recovered on reopen (10/10, 200 ms and 500 ms; the server keeps the old text until then, because keepalive is capped at 64 KB).
- Batch cancel from the UI with a delayed local provider: 3 queued and 4 running all became `cancelled`.
- `Delete all items` during a running batch answers `200` (single delete answers `409`; the plan lists none for the bulk route); completions keep their frozen texts.
- Dark theme and 390px: data block, select dataset window, batch list and dataset details lay out without horizontal overflow (chip contrast aside).

## Not checked

- Light theme.
- 390px: dataset item list and the dataset menu and confirmations.
- Limited remote device in the UI; two-tab prefix/suffix; proofs were not rerun.
