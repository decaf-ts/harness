# Prompt Studio completions verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 6d4312500 (HEAD c3c66185e adds the proofs commit)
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
| C17 | `version-history.component.spec.ts` `[C17]` | yes - re-check: asserts `previous`/`current` of both diffs |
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
| C45 | `details.component.spec.ts` `[C45]` | yes - re-check: backend `[C45]` sums archived rows in `costs`, beside the Details spec |
| C46 | `prompt-studio-completions.test.ts` `[C46] ...` | yes |
| C47 | `prompt-studio-completions.test.ts` `[C47] ...` | yes |
| C48 | `prompt-studio-completions.test.ts` `[C48]` | yes - re-check: page spec `[C48]` proves the re-read of completions and ratings |
| C49 | `prompt-studio-search-perf.test.ts` `[C49]` | yes |
| C50 | `own-texts.test.ts` `has a text that is not blank for every key` / `under a key built from parts` | yes |
| C51 | shell `test -s` + `grep -q rating` | no (minor) - proof line in `checks.md` is unchanged (`grep rating`); claim is true, names verified by hand |
| C52 | `plugin-structure.test.ts`, `settings-layouts.test.ts`, `tags-held.test.ts` | yes |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| 1 (major) A late list answer overwrites a newer one: wrong rows under the shown filters | Walk: delay the `search=about` response 3 s, type "about", wait 1 s, type " bananas". Box reads "about bananas", list shows 24 of 24 (2 match), and stays. No request token, no debounce (one request per key): `ui/components/workspace/completions.ts:193-203` `load()` checks only `promptId`. Same path serves grade, archive view, highlight, paging and update events | sequence number per load, drop older answers; spec with reordered answers | 580157b68. Fixed: `workspace/completions.ts` `load()` keeps a request sequence and drops older answers; page spec `[finding 1] drops a late list answer of an earlier search`; real-app walk with a 3 s delayed `search=response` left box `response bananas`, 0 rows, no-match. |
| 2 (major) Emptying the last page leaves "No completions match these filters." with no pager, while completions exist | Walk: 24 rows, Older, archive the 4 rows of page 2. Total "20 completions", 0 cards, no pager, no filter active, no way back but reload. Same after deleting the only row of page 2 (reproduced). Rating a row out of the grade filter is inferred. `ui/components/workspace/completions.ts:203` keeps the page; pager hidden when `pages() <= 1` (`workspace.component.html:318`) | when rows are empty and page > pages, load the last page | 580157b68. Fixed: `load()` reloads the last page with rows when the requested page is empty past the last page; page spec `[finding 2] emptying the last page reloads the last page that still has completions`; real-app walk archiving the 4 rows of page 2 of 24 clamps to 20 cards on page 1. |
| 3 (major) Rating or archiving a running completion can overwrite the run's final write: status stays `running` for good, delete answers 409, delete-all blocked | Throwaway test at HEAD with the PATCH write delayed (forced interleave; 25 unforced tries did not hit it): run finished and stored its output, then the completion read back `status: running` and DELETE answered 409 (restart behaviour not checked). `backend/services/completions.ts:245-285` `patchCompletion` reads, spreads and writes the whole row outside `PromptRunService.serializeCompletion` (`PromptRunService.ts:103`); the card offers rating and archive on queued/running rows. Inferred from code, not reproduced (0 of 15 and 0 of 25 unforced tries): the reverse order loses the rating, and two PATCHes share the window | run the patch under the same per-completion lock (and delete too) | 186245168. Fixed: `PromptStudioService.withCompletionQueue` is the one per-completion queue used by `PromptRunService` writes and by `patchCompletion`, `deleteCompletion`, `deletePromptCompletions` and `deletePrompt`; `patchCompletion` reads and updates inside it. Backend test `[finding 3] rating a running completion never overwrites the run's final write` holds a delayed PATCH write and finishes the run meanwhile (failed before the fix: row stayed `running` and DELETE 409; passes after: `done`, rating `great`, output kept, DELETE 204). |
| 4 (major) The fragment trail cannot tell unnamed variants apart | Walk: default variants show as "Variant 1" / "Variant 2" on the chips, and both as "Block block- Unnamed variant" in the trail (only "(vN)" differs, by chance). Unnamed blocks are the same: the id cut to 6 characters is always `block-`, so two unnamed blocks read "Block block- Unnamed variant" twice (reproduced). Defeats AC 5 and the Problem. `ui/components/fragments/fragments.component.ts:133-141` | show the same default names the editor shows (freeze them in `blockName`/`refName`) | afaf44844. Fixed: `composePrompt` freezes the editor default names in `blockName`/`refName` (`Block#` short id without the generated `block-`/`var-` prefix, `Variant N`, `Item N`); `block` uses the same `shortBlockId`; unit test `freezes distinct default names for unnamed blocks and variants and keeps the template`, fragments spec `[finding 4]...`; real-app walk showed `Block#aaa111` / `Block#bbb333`. |
| 5 (major) Highlight stays on a variant no block shows as highlighted (AC 10) | Walk: press highlight, click another variant chip (or add one). Button reads `aria-pressed=false`, list is still filtered by the old `ref`; pressing again filters by the new variant (0 rows) instead of clearing. `ui/components/workspace/completions.ts:114,279` `highlightRef` is never re-bound when `activeId` changes or the variant/item is deleted | clear or move the highlight when the active ref changes | 580157b68. Fixed: workspace `syncHighlightRef` clears `highlightRef` and reloads without `ref` when the highlighted ref is no longer the active ref of any block; page spec `[finding 5] clears the highlight when the block's active variant changes`; real-app walk: highlight pressed on system block, switching to Variant 2 cleared it (`aria-pressed=false`, 24 completions listed). |
| 6 (minor) Variable marking is by value, not position (AC 6) | Walk: `fruit` = "a", text "Rate a {{fruit}} ... say a lot about it": six "a" marked, including inside "Rate", "say", "about". `ui/components/fragments/fragments.component.ts:48` | mark from the composed positions, or skip values that occur elsewhere | afaf44844. Fixed: text fragments freeze their raw `template`; `substituteTemplateParts` follows the composition and `fragmentTextParts` marks only inserted positions (fallback without template marks a value only when it occurs once); unit test `composes template parts marking only the variable occurrences`, fragments spec `[finding 6]`; real-app walk marked one `a` in `Rate a a and say a lot`. |
| 7 (minor) Every completion archived: active view says "No completions match these filters." and offers no clear control (AC 14) | Walk: archive all, reload. `ui/components/workspace/workspace.component.html:314` | own text, or point to Archived | 580157b68. Fixed: `allArchived` desk signal and workspace empty state `prompt-studio-all-archived` ("Every completion is archived.") with `prompt-studio-show-archived` opening the archive view; en/pt keys; page spec `[finding 7]`. |
| 8 (minor) At 390 px the card header clips: "Bad" cut, status badge and Cancel off screen (reachable only by sideways scroll), "Parameters: None" wraps to a one-character column | Walk at 390x844; `section` scrollWidth 427 / clientWidth 348 | let the rating row and footer wrap (`completion-card/theme.ts:84-100`, `rating/theme.ts:70`) | 40e7dace2. Fixed: `completion-card` and `rating` hosts are block boxes with `min-width: 0`; header/actions/footer wrap, model truncates with a basis, params keeps a readable basis; real-app walk at 390x844: document 390/390, section 316/316, card 316, rating wraps `Bad` to a second row inside the card, footer full width. |
| 9 (minor) Completion prompt dialog texts need sideways scrolling: three narrow code blocks without wrap | Walk: user text `pre` scrollWidth 1702 in 182 px. `ui/components/prompt-dialog/theme.ts:49` | wrap lines in the dialog | 40e7dace2. Fixed: `ngx-decaf-harness-chat-code-block` gains `wrapLines` (applies `preWrap` to `pre` and `code`) used by `prompt-dialog`; code-block spec `wraps pre and code from the start when wrapLines is true`; real-app walk at 390 px with an 882-char single-line text: pre scrollWidth 296 = clientWidth 296 (wrapped to 384 px), no sideways scroll, document 390/390. |
| 10 (test) C17, C45, C48, C51 do not hold their claim | see `## Checks` | assert diff inputs; server test of `costs` with archived rows (`allTotal` is already held by C23); page spec for ratings re-read on update; grep each component name | 6d4312500. Fixed: C17 spec asserts the artifact-diff `previous`/`current` inputs for versions 2 and 3; C45 gains backend test `[C45] list totals and costs count archived completions too` (archived row summed in `costs`, `allTotal` kept) beside the Details render spec; C48 gains page spec `[C48] an open page re-reads completions and ratings on a PromptStudio update without reload`; C51 verified with the expanded check naming `rating`, `fragments`, `prompt-dialog` and `version-history` in `plugins/prompt-studio/README.md` and `rating` in `PARITY.md` (all grep pass). |

## Own examples

- AC 11 search: `BaNaNaS` returns the 4 matching rows; `(.*` and `%` return 0 (literal text). Holds.
- AC 10/13 ref and paging: a ref id cut by 3 characters returns 0; `page=99` returns `200`, 0 rows, total 28; `rating=great&rating=bad` returns both. Holds.
- Note: the Surface names `rating[]`; the route reads `rating`. `?rating[]=great` is silently ignored (all rows). The client sends `rating`, so no screen effect.

## Walk, nothing found

Rating set, clear, colour edge and variant bars; failing rating and archive show the error and keep state; two tabs converge on ratings; two tabs editing one variant keep both texts with a notice; a delayed prompt save keeps later typing; a revert during a save stays reverted; a failed save blocks leaving and the draft survives reload; a rating in flight while switching prompt is stored; confirmed single delete and delete-all remove and update counts; Markdown format; unsaved editor text survived rating, filtering and archiving and was stored on leaving at once; history order, current mark, diffs; mode and format survive reload; deep link reload; clear-filters empties the search box; single delete and delete-all ask first (cancel and confirm); dark theme legible.

## Not checked

Proofs not rerun. Dataset variant batches, JSON output and light theme in the real app, limited device and 401 in the walk, clipboard in the real browser, screen reader.

## Re-check after fixes (740afc145..6d4312500)

Findings 1-9 no longer reproduce in the real app: late search answer dropped; emptied page 2 falls back to page 1 after archive and delete; distinct block names in the trail; highlight clears on variant switch; variable "a" marked once; all-archived text and button; 390 px card has no clipped control; dialog wraps. Finding 3 is held by `[finding 3]` (same forced interleave). Regressions of the lock: run with concurrent rating and archive, cancel, delete, delete-all and variant batch all finished.

## Minor, not blocking

- A list update arriving while "Older" (or a filter change) is in flight supersedes it: delayed page-2 answer plus a rating from elsewhere leaves "Page 1 of 2"; pressing again works. `ui/components/workspace/completions.ts` `load()` (the update reloads with the not yet updated `page`).
- C51 proof still greps only "rating" (`checks.md`).
- Default fragment names are frozen in English ("Variant 1"), while the pt editor shows "Variante 1" (from code, not walked). `shared/compose.ts` `defaultVariantName`.
