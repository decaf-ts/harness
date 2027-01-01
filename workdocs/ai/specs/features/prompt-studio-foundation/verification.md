# prompt-studio-foundation verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 26acfdbe7 (HEAD a6d20322e adds only the proofs commit)
**Verifier**: independent sub-agent (author != verifier)

Reading `checks.md` returned the whole file, `## Handoff` included; no verdict below rests on it.

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `llm-request-parameters.test.ts` `[C1]` (two tests) | yes |
| C2 | `supported-parameters.test.ts` `[C2]` | yes |
| C3 | `supported-parameters.test.ts` `[C3]` | yes |
| C4 | `supported-parameters.test.ts` `[C4]` | yes |
| C5 | `supported-parameters.test.ts` `[C5]` | yes |
| C6 | `anthropic-json.test.ts` `[C6]` (two tests) | yes |
| C7 | `llm-call-gate.test.ts` `[C7]` (three tests) | yes |
| C8 | `llm-call-gate.test.ts` `[C8]` | yes |
| C9 | `models.test.ts` `[C9]` (two tests) | yes |
| C10 | `models.test.ts` `[C10]` | yes |
| C11 | `models.test.ts` `[C11]` | yes |
| C12 | `prompt-studio-api.test.ts` `[C12]` | yes |
| C13 | `prompt-studio-api.test.ts` `[C13]` | yes |
| C14 | `prompt-studio-api.test.ts` `[C14]` | yes |
| C15 | `prompt-studio-api.test.ts` `[C15]` | yes |
| C16 | `prompt-studio-api.test.ts` `[C16]` | yes |
| C17 | `prompt-studio-api.test.ts` `[C17]` | yes |
| C18 | `prompt-studio-api.test.ts` `[C18]` | yes |
| C19 | `prompt-studio-api.test.ts` `[C19]` | yes |
| C20 | `prompt-studio-api.test.ts` `[C20]` | yes |
| C21 | `prompt-studio-api.test.ts` `[C21]` | yes |
| C22 | `prompt-studio-api.test.ts` `[C22]` | yes |
| C23 | `prompt-studio-api.test.ts` `[C23]` | yes |
| C24 | `prompt-studio-api.test.ts` `[C24]` | yes |
| C25 | `prompt-studio-api.test.ts` `[C25]` | yes |
| C26 | `prompt-studio-api.test.ts` `[C26]` | yes |
| C27 | `prompt-studio-api.test.ts` `[C27]` | yes |
| C28 | `prompt-studio-api.test.ts` `[C28]` | yes - one unsupported and one range only; the anthropic bound of 1 has no server test (works at HEAD) |
| C29 | `prompt-studio-api.test.ts` `[C29]` | yes |
| C30 | `prompt-studio-api.test.ts` `[C30]` | yes |
| C31 | `prompt-studio-api.test.ts` `[C31]` | no - checks only the version of the one variant still in the prompt |
| C32 | `prompt-studio-api.test.ts` `[C32]` | yes |
| C33 | `prompt-studio-api.test.ts` `[C33]` | yes |
| C34 | `prompt-studio-api.test.ts` `[C34]` | yes |
| C35 | `prompt-studio-api.test.ts` `[C35]` | yes |
| C36 | `prompt-studio-api.test.ts` `[C36]` | yes |
| C37 | `prompt-studio-api.test.ts` `[C37]` | yes |
| C38 | `prompt-studio-api.test.ts` `[C38]` | yes |
| C39 | `prompt-studio-api.test.ts` `[C39]` | yes |
| C40 | `prompt-studio-api.test.ts` `[C40]` | yes - "no provider, no model" are one case with both missing |
| C41 | `prompt-studio-api.test.ts` `[C41]` | yes |
| C42 | `prompt-studio-api.test.ts` `[C42]` | yes |
| C43 | `prompt-studio-api.test.ts` `[C43]` | yes |
| C44 | `prompt-studio-api.test.ts` `[C44]` | yes |
| C45 | `prompt-studio-api.test.ts` `[C45]` | yes |
| C46 | `prompt-studio-api.test.ts` `[C46]` | yes |
| C47 | `prompt-studio-api.test.ts` `[C47]` | yes |
| C48 | `prompt-studio-api.test.ts` `[C48]` | yes |
| C49 | `prompt-studio-api.test.ts` `[C49]` | yes |
| C50 | `prompt-studio-updates.test.ts` `[C50]` | yes |
| C51 | `prompt-studio-run.test.ts` `[C51]` | yes |
| C52 | `prompt-studio-run.test.ts` `[C52]` | yes |
| C53 | `prompt-studio-run.test.ts` `[C53]` | no - provider answers `beta-served-2026`, test asserts `beta` |
| C54 | `prompt-studio-run.test.ts` `[C54]` | yes |
| C55 | `prompt-studio-queue.test.ts` `[C55]` | yes |
| C56 | `prompt-studio-run.test.ts` `[C56]` | no - "collection off" is a mocked throw of `record`; the real `HARNESS__AI__COST=false` never throws (behaviour holds at HEAD) |
| C57 | `prompt-studio-run.test.ts` `[C57]` | yes |
| C58 | `prompt-studio-queue.test.ts` `[C58]` | yes |
| C59 | `prompt-studio-queue.test.ts` `[C59]` | yes |
| C60 | `prompt-studio-queue.test.ts` `[C60]` | yes |
| C61 | `prompt-studio-restart.test.ts` `[C61]` | yes |
| C62 | `prompt-studio-restart.test.ts` `[C62]` | yes |
| C63 | `prompt-studio-queue.test.ts` `[C63]` | yes |
| C64 | `prompt-studio-queue.test.ts` `[C64]` | yes |
| C65 | `model-favorites.service.spec.ts` `[C65]` (three tests) | yes |
| C66 | `model-catalog.spec.ts` `[C66]`, `workspace.service.spec.ts` `[C66]` | yes |
| C67 | `model-selector.component.spec.ts` `[C67]` (two tests) | yes |
| C68 | `model-selector.component.spec.ts` `[C68]` | yes |
| C69 | `workspace.service.spec.ts` (whole file) | yes |
| C70 | `PromptStudioPage.spec.ts` `[C70]` | yes |
| C71 | `prompt-studio.guard.spec.ts` `[C71]` | yes |
| C72 | `prompt-studio.guard.spec.ts` `[C72]`, `plugin-list.test.ts` | yes |
| C73 | `PromptStudioPage.spec.ts` `[C73]` | yes |
| C74 | `side-menu.component.spec.ts` `[C74]` | yes |
| C75 | `side-menu.component.spec.ts` `[C75]` | yes |
| C76 | `PromptStudioPage.spec.ts` `[C76]` | yes - the fake gives the system message one block, the server gives none |
| C77 | `side-menu.component.spec.ts` `[C77]` | yes |
| C78 | `details.component.spec.ts` `[C78]` | yes - costs are injected; what the page sums is not tested |
| C79 | `editor.component.spec.ts` `[C79]` | yes |
| C80 | `PromptStudioPage.spec.ts` `[C80]` | no - only with an existing system block; typed system text of a new prompt is lost |
| C81 | `model-bar.component.spec.ts` `[C81]` | yes |
| C82 | `model-bar.component.spec.ts` `[C82]` | yes |
| C83 | `model-bar.component.spec.ts` `[C83]` | yes |
| C84 | `model-bar.component.spec.ts` `[C84]` | no - never edits a parameter after the switch, which drops the stored value |
| C85 | `model-bar.component.spec.ts` `[C85]` (two tests) | no - reasoning effort and web search size are never edited, only their default text is read |
| C86 | `model-bar.component.spec.ts` `[C86]` | yes |
| C87 | `completion-card.component.spec.ts` `[C87]` | yes |
| C88 | `PromptStudioPage.spec.ts` `[C88]` | yes |
| C89 | `own-texts.test.ts` | yes |
| C90 | `model-bar.component.spec.ts` `[C90]` | yes |
| C91 | `cost-estimate.component.spec.ts` `[C91]` | yes |
| C92 | `cost-estimate.component.spec.ts` `[C92]` | yes |
| C93 | `cost-estimate.component.spec.ts` `[C93]` | yes |
| C94 | `npm run build:plugins && grep -q "harness-prompt-studio" plugins.generated.ts` | yes |
| C95 | `plugin-structure.test.ts`, `settings-layouts.test.ts`, `tags-held.test.ts` | yes |
| C96 | `test -s` README/AGENTS and `grep` on `PARITY.md`, `DESIGN.md` | yes |
| C97 | `own-texts.test.ts` | no - its key families do not include `menu`, so `menu.promptStudio` is not checked (the `[C70]` spec asserts it) |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| HIGH: after the plugin is turned off and on, completions stay `queued` forever and the prompt cannot be deleted | `PromptRunService.ts:442` sets `stopped`, never reset. Throwaway run: disable, enable, Generate gives `202`, still `queued` after 3 s. Also, `stop()` aborts running calls without updating their rows, and `recovery` is memoized (`:415`) | reset state on register; on stop mark live rows `interrupted`; test the toggle | 632aceaa2 (toggle test) |
| HIGH: Generate ignores unsaved text | `workspace.component.ts:262` calls `generate` without saving drafts; there is no autosave. A new prompt answers 422, an edited one runs the old text | save before generating | 588e53fdb (C80, workspace specs) |
| HIGH: typed text is lost on a menu action or a 409 (AC 11) | `workspace.component.ts:165,337`: rename or duplicate reloads the open prompt without `keepDrafts`. `:212` deletes the system draft before `patch`, so a 409 on a new prompt discards it | keep drafts on every reload; delete the system draft only after success | 588e53fdb (C80, workspace specs) |
| HIGH: a stored parameter the model does not take is erased on the next edit (AC 18) | `model-bar.component.ts:511` builds the patch from `effectiveParams()` and the server replaces `params`. The server also answers 422 if the value is sent back | keep untaken stored values through validation and patch | 116cbe455 + 0714039a8 (C84, C28) |
| HIGH: only 20 completions are reachable, and "Inference cost" sums only those (AC 34, AC 10) | `workspace.component.ts:343` always reads page 1, there is no pager, `:142` sums the loaded rows while the total count is complete | add paging; total the cost on the server | 9a16725ac + c78bcfdf8 (paging and costs tests) |
| HIGH: a running or queued completion cannot be cancelled from the screen (AC 29) | no cancel control or `cancel` call in any template or component under `plugins/prompt-studio/src/ui` (the only "cancel" buttons close the rename and delete dialogs) | add Cancel to the completion card | a5582c13c (cancel specs) |
| MEDIUM: the answering model is never stored (AC 26) | `LlmResponse` carries no model; `PromptRunService.ts:329` falls back to the requested one. C53 locks that in | carry the model from the stream and assert the served name | 6b4cc530e (C53) |
| MEDIUM: the card shows parameters that were not sent as sent (AC 31) | `PromptRunService.ts:151` freezes all `prompt.params`; filtering happens only at call time. Same for a stored `reasoningEffort` on a model without efforts: no chip, no "not sent" mark, dropped from the wire | freeze the sendable parameters, or mark the unsent ones | 2a35bcb42 (params test) |
| MEDIUM: delete leaves the versions of blocks or variants removed earlier (AC 9) | `PromptStudioService.ts:650` collects owners from current messages only. Throwaway run: version still present after `204` | delete versions of dropped variants on PATCH, or track their owner | 8cda41c90 (versions test) |
| LOW: `PATCH name: "   "` stores an empty name | throwaway run: `200`, `name: ""`; `validateName` trims and does not refuse empty | refuse a blank name with 400 | 8cda41c90 (name test) |
| LOW: C56, C85, C97 tests are looser than their claims | see the rows above | use the real cost switch; edit both selects; assert `menu.promptStudio` in both catalogues | 632aceaa2, 116cbe455, 89ce677e2 (C56, C85, C97) |

## Acceptance review (delegated by the owner)

The verdict above is the first Verifier round, before its findings were closed. A separate
acceptance review ran the real app in three rounds: round 1 found 5 high and 10 medium findings
(closed by 694f08059, fe67a6c78, 3e5e48190, e6f31958d, 045fd11ce), round 2 found regressions of
those fixes (closed by b6b55fac7), round 3 approved at b6b55fac7. The remaining data-loss edge
(typing while a prompt loads) is closed by 41a5f67d5, proven by its spec and not re-walked live.
Open edge cases: TICKET-01-01-2027-01.
