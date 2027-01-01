# Prompt Studio completions verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at d60a1c7f9 (HEAD 8acb5819e differs by the proofs commit only)
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `prompt-studio-completions.test.ts` `[C1] ...` | yes |
| C2 | `prompt-studio-completions.test.ts` `[C2] ...` | yes |
| C3 | `prompt-studio-completions.test.ts` `[C3] ...` | yes |
| C4 | `prompt-studio-completions.test.ts` `[C4] ...` | yes |
| C5 | `prompt-studio-completions.test.ts` `[C5] ...` | yes |
| C6 | `prompt-studio-completions.test.ts` `[C6] ...` | yes |
| C7 | `rating.component.spec.ts` `[C7]` (3 tests) | yes |
| C8 | `variant-bar.component.spec.ts` `[C8] shows a rating bar under a variant chip`; `block.component.spec.ts` `[C8] data block item chips` | yes |
| C9 | `PromptStudioPage.spec.ts` `[C9]` | yes |
| C10 | `prompt-studio-completions.test.ts` `[C10] ...` | yes |
| C11 | `prompt-studio-completions.test.ts` `[C11] ...` | yes |
| C12 | `prompt-studio-completions.test.ts` `[C12] ...` | yes |
| C13 | `fragments.component.spec.ts` `[C13]` | yes - but uses named variants only, see finding 4 |
| C14 | `fragments.component.spec.ts` `[C14]` | yes - but no overlapping or short value, see finding 6 |
| C15 | `prompt-dialog.component.spec.ts` `[C15]` (2 tests) | yes |
| C16 | `variant-bar.component.spec.ts` `[C16] the variant menu offers History` | yes |
| C17 | `version-history.component.spec.ts` `[C17]` | no - asserts the diff element exists, not which previous/current texts it compares |
| C18 | `prompt-studio-completions.test.ts` `[C18] ...` | yes |
| C19 | `prompt-studio-completions.test.ts` `[C19] ...` | yes |
| C20 | `prompt-studio-completions.test.ts` `[C20] ...` | yes |
| C21 | `prompt-studio-completions.test.ts` `[C21] ...` | yes |
| C22 | `prompt-studio-completions.test.ts` `[C22] ...` | yes |
| C23 | `prompt-studio-completions.test.ts` `[C23] ...` | yes |
| C24 | `prompt-studio-completions.test.ts` `[C24] ...` | yes |
| C25 | `prompt-studio-completions.test.ts` `[C25] ...` | yes |
| C26 | `PromptStudioPage.spec.ts` `[C26]` | yes |
| C27 | `PromptStudioPage.spec.ts` `[C27]` | yes |
| C28 | `PromptStudioPage.spec.ts` `[C28]` | yes - but never changes the active variant while highlighted, see finding 5 |
| C29 | `PromptStudioPage.spec.ts` `[C29]` | yes - over the fake transport; never empties a page, see finding 2 |
| C30 | `PromptStudioPage.spec.ts` `[C30]` | yes |
| C31 | `PromptStudioPage.spec.ts` `[C31]` | yes |
| C32 | `completion-card.component.spec.ts` `[C32]` | yes |
| C33 | `PromptStudioPage.spec.ts` `[C33]` | yes |
| C34 | `completion-card.component.spec.ts` `[C34]` | yes |
| C35 | `prompt-studio-completions.test.ts` `[C35] ...` | yes |
| C36 | `prompt-studio-completions.test.ts` `[C36] ...` | yes |
| C37 | `prompt-studio-completions.test.ts` `[C37] ...` | yes |
| C38 | `prompt-studio-completions.test.ts` `[C38] ...` | yes |
| C39 | `prompt-studio-completions.test.ts` `[C39] ...` | yes |
| C40 | `prompt-studio-completions.test.ts` `[C40] ...` | yes |
| C41 | `prompt-studio-completions.test.ts` `[C41] ...` | yes |
| C42 | `PromptStudioPage.spec.ts` `[C42]` | yes |
| C43 | `completion-card.component.spec.ts` `[C43]` | yes |
| C44 | `PromptStudioPage.spec.ts` `[C44]` | yes |
| C45 | `details.component.spec.ts` `[C45]` | no - sets totalCompletions=5 and costs as inputs; nothing archived is involved, and no server test asserts `costs` include archived rows |
| C46 | `prompt-studio-completions.test.ts` `[C46] ...` | yes |
| C47 | `prompt-studio-completions.test.ts` `[C47] ...` | yes |
| C48 | `prompt-studio-completions.test.ts` `[C48]` | no - the "open page re-reads" half is the test's own observer; no page spec proves ratings are re-read on an update |
| C49 | `prompt-studio-search-perf.test.ts` `[C49]` | yes |
| C50 | `own-texts.test.ts` `has a text that is not blank for every key` / `under a key built from parts` | yes |
| C51 | shell `test -s` + `grep -q rating` | no - `grep rating` does not check the plugin README names fragments, prompt-dialog, version-history (it does, read by hand) |
| C52 | `plugin-structure.test.ts`, `settings-layouts.test.ts`, `tags-held.test.ts` | yes |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| 1 (major) A late list answer overwrites a newer one: wrong rows under the shown filters | Walk: delay the `search=about` response 3 s, type "about", wait 1 s, type " bananas". Box reads "about bananas", list shows 24 of 24 (2 match), and stays. No request token, no debounce (one request per key): `ui/components/workspace/completions.ts:193-203` `load()` checks only `promptId`. Same path serves grade, archive view, highlight, paging and update events | sequence number per load, drop older answers; spec with reordered answers | |
| 2 (major) Emptying the last page leaves "No completions match these filters." with no pager, while completions exist | Walk: 24 rows, Older, archive the 4 rows of page 2. Total "20 completions", 0 cards, no pager, no filter active, no way back but reload. Same after deleting the only row of page 2 (reproduced). Rating a row out of the grade filter is inferred. `ui/components/workspace/completions.ts:203` keeps the page; pager hidden when `pages() <= 1` (`workspace.component.html:318`) | when rows are empty and page > pages, load the last page | |
| 3 (major) Rating or archiving a running completion can overwrite the run's final write: status stays `running` for good, delete answers 409, delete-all blocked | Throwaway test at HEAD with the PATCH write delayed (forced interleave; 25 unforced tries did not hit it): run finished and stored its output, then the completion read back `status: running` and DELETE answered 409 (restart behaviour not checked). `backend/services/completions.ts:245-285` `patchCompletion` reads, spreads and writes the whole row outside `PromptRunService.serializeCompletion` (`PromptRunService.ts:103`); the card offers rating and archive on queued/running rows. Inferred from code, not reproduced (0 of 15 and 0 of 25 unforced tries): the reverse order loses the rating, and two PATCHes share the window | run the patch under the same per-completion lock (and delete too) | |
| 4 (major) The fragment trail cannot tell unnamed variants apart | Walk: default variants show as "Variant 1" / "Variant 2" on the chips, and both as "Block block- Unnamed variant" in the trail (only "(vN)" differs, by chance). Unnamed blocks are the same: the id cut to 6 characters is always `block-`, so two unnamed blocks read "Block block- Unnamed variant" twice (reproduced). Defeats AC 5 and the Problem. `ui/components/fragments/fragments.component.ts:133-141` | show the same default names the editor shows (freeze them in `blockName`/`refName`) | |
| 5 (major) Highlight stays on a variant no block shows as highlighted (AC 10) | Walk: press highlight, click another variant chip (or add one). Button reads `aria-pressed=false`, list is still filtered by the old `ref`; pressing again filters by the new variant (0 rows) instead of clearing. `ui/components/workspace/completions.ts:114,279` `highlightRef` is never re-bound when `activeId` changes or the variant/item is deleted | clear or move the highlight when the active ref changes | |
| 6 (minor) Variable marking is by value, not position (AC 6) | Walk: `fruit` = "a", text "Rate a {{fruit}} ... say a lot about it": six "a" marked, including inside "Rate", "say", "about". `ui/components/fragments/fragments.component.ts:48` | mark from the composed positions, or skip values that occur elsewhere | |
| 7 (minor) Every completion archived: active view says "No completions match these filters." and offers no clear control (AC 14) | Walk: archive all, reload. `ui/components/workspace/workspace.component.html:314` | own text, or point to Archived | |
| 8 (minor) At 390 px the card header clips: "Bad" cut, status badge and Cancel off screen (reachable only by sideways scroll), "Parameters: None" wraps to a one-character column | Walk at 390x844; `section` scrollWidth 427 / clientWidth 348 | let the rating row and footer wrap (`completion-card/theme.ts:84-100`, `rating/theme.ts:70`) | |
| 9 (minor) Completion prompt dialog texts need sideways scrolling: three narrow code blocks without wrap | Walk: user text `pre` scrollWidth 1702 in 182 px. `ui/components/prompt-dialog/theme.ts:49` | wrap lines in the dialog | |
| 10 (test) C17, C45, C48, C51 do not hold their claim | see `## Checks` | assert diff inputs; server test of `costs` with archived rows (`allTotal` is already held by C23); page spec for ratings re-read on update; grep each component name | |

## Own examples

- AC 11 search: `BaNaNaS` returns the 4 matching rows; `(.*` and `%` return 0 (literal text). Holds.
- AC 10/13 ref and paging: a ref id cut by 3 characters returns 0; `page=99` returns `200`, 0 rows, total 28; `rating=great&rating=bad` returns both. Holds.
- Note: the Surface names `rating[]`; the route reads `rating`. `?rating[]=great` is silently ignored (all rows). The client sends `rating`, so no screen effect.

## Walk, nothing found

Rating set, clear, colour edge and variant bars; failing rating and archive show the error and keep state; two tabs converge on ratings; two tabs editing one variant keep both texts with a notice; a delayed prompt save keeps later typing; a revert during a save stays reverted; a failed save blocks leaving and the draft survives reload; a rating in flight while switching prompt is stored; confirmed single delete and delete-all remove and update counts; Markdown format; unsaved editor text survived rating, filtering and archiving and was stored on leaving at once; history order, current mark, diffs; mode and format survive reload; deep link reload; clear-filters empties the search box; single delete and delete-all ask first (cancel and confirm); dark theme legible.

## Not checked

Proofs not rerun. Dataset variant batches, JSON output and light theme in the real app, limited device and 401 in the walk, clipboard in the real browser, screen reader.
