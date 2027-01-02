# prompt-studio-dashboard-export verification

**Verdict**: PASS
**Proofs**: `proofs.md` at a5c1caacd
**Re-check**: fix round 1 (0cd20247c..beb057de9) and 408622432 walked in the real app; findings 1-6, 10 and 13 hold fixed
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | prompt-studio-dashboard.test.ts | yes |
| C2 | prompt-studio-dashboard.test.ts | yes |
| C3 | prompt-studio-dashboard.test.ts | yes |
| C4 | prompt-studio-dashboard.test.ts | yes |
| C5 | prompt-studio-dashboard.test.ts | yes |
| C6 | prompt-studio-dashboard.test.ts | yes |
| C7 | prompt-studio-export.test.ts | yes |
| C8 | prompt-studio-export.test.ts | yes |
| C9 | PromptStudioPage.spec.ts [C9] opening Prompt Studio ... shows its dashboard | yes |
| C10 | dashboard.component.spec.ts | yes |
| C11 | dashboard.component.spec.ts | yes |
| C12 | dashboard.component.spec.ts | yes |
| C13 | dashboard.component.spec.ts | yes |
| C14 | dashboard.component.spec.ts [C14] | yes - substring only, misses the glued amounts (finding 6) |
| C15 | dashboard.component.spec.ts | yes |
| C16 | prompt-studio-export.test.ts | yes |
| C17 | prompt-studio-export.test.ts | yes |
| C18 | prompt-studio-export.test.ts | yes |
| C19 | export.test.ts unit [C19]; route 200 in prompt-studio-export.test.ts [C23] | yes |
| C20 | prompt-studio-export.test.ts | yes |
| C21 | prompt-studio-export.test.ts | yes |
| C22 | prompt-studio-export.test.ts | yes |
| C23 | prompt-studio-export.test.ts | yes |
| C24 | prompt-studio-export.test.ts | yes |
| C25 | prompt-studio-export.test.ts | yes |
| C26 | export.test.ts unit [C26]; route 200 in prompt-studio-export.test.ts [C26] | yes |
| C27 | prompt-studio-export.test.ts | yes |
| C28 | prompt-studio-export.test.ts | yes |
| C29 | prompt-studio-export.test.ts | yes |
| C30 | prompt-studio-export.test.ts | yes |
| C31 | prompt-studio-export.test.ts | yes |
| C32 | prompt-studio-export.test.ts | yes |
| C33 | prompt-studio-export.test.ts | yes |
| C34 | prompt-studio-export.test.ts | yes |
| C35 | prompt-studio-export.test.ts | yes |
| C36 | prompt-studio-export.test.ts | yes |
| C37 | prompt-studio-export.test.ts | yes |
| C38 | prompt-studio-export.test.ts | yes |
| C39 | prompt-studio-export.test.ts | yes |
| C40 | prompt-studio-export.test.ts | yes |
| C41 | export.test.ts [C41] | yes |
| C42 | prompt-studio-export.test.ts | yes |
| C43 | prompt-studio-project-file.test.ts | yes |
| C44 | prompt-studio-project-file.test.ts | yes |
| C45 | prompt-studio-project-file.test.ts | yes - fixture evaluator URL has no query string, cannot catch finding 9 |
| C46 | prompt-studio-project-file.test.ts | yes |
| C47 | prompt-studio-project-file.test.ts | yes |
| C48 | prompt-studio-project-file.test.ts | yes |
| C49 | prompt-studio-project-file.test.ts | yes |
| C50 | prompt-studio-project-file.test.ts | yes |
| C51 | prompt-studio-project-file.test.ts | yes |
| C52 | prompt-studio-project-file.test.ts | yes |
| C53 | prompt-studio-project-file.test.ts | yes |
| C54 | prompt-studio-project-file.test.ts | yes |
| C55 | prompt-studio-project-file.test.ts | yes |
| C56 | prompt-studio-project-file.test.ts | yes - but fixture refs carry no version ids, unlike real runs (finding 7) |
| C57 | prompt-studio-project-file.test.ts | yes |
| C58 | prompt-studio-project-file.test.ts | yes |
| C59 | prompt-studio-project-file.test.ts [C59] + forge-import.test.ts | yes (2027-01-02) |
| C60 | export-prompt.component.spec.ts | yes |
| C61 | export-completions.component.spec.ts | yes |
| C62 | export-completions.component.spec.ts | yes |
| C63 | export-completions.component.spec.ts | yes |
| C64 | project-settings.component.spec.ts | yes |
| C65 | project-settings.component.spec.ts | yes |
| C66 | project-settings.component.spec.ts | yes |
| C67 | model-bar.component.spec.ts [C67] | yes |
| C68 | evaluator-list.component.spec.ts [C68] | yes |
| C69 | project-settings.component.spec.ts [C69] | yes (2027-01-02) |
| C70 | own-texts.test.ts | yes |
| C71 | plugin-structure / settings-layouts / tags-held tests | yes |
| C72 | shell proof (test -s, grep) | no - `PARITY.md` already had 17 `prompt-studio` matches at eb3584660, and the skill grep names only `export-prompt` |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| 1 High: files downloaded from the UI under `npm start` are named `download.csv` / `download.txt`, not after prompt and date (AC 15) | Walked: export prompt, export completions, single completion. `plugins/prompt-studio/src/ui/transport/client.ts:459-462` reads `Content-Disposition`; `src/backend/server/bootstrap.ts:3128` enables CORS without exposing it (UI on :4210, API on :3097). C23/C42/C48 assert the server header only | Expose `Content-Disposition` in CORS; test the name across origins | 4b90899f9 |
| 2 High: XLSX can be invalid | Completion output with U+FFFF gives `sheet1.xml` not well-formed (XML parser). Output of 40000 chars is written as one cell, above the Excel limit of 32767 (not opened in Excel). `plugins/prompt-studio/src/shared/spreadsheet.ts:101-111,155` | Strip U+FFFE/U+FFFF and lone surrogates; split or truncate long cells with a notice | 8a4bf94c1 |
| 3 Medium: import is not atomic | `chmod 500` on the completions table, then import: `500`, but dataset, prompt, versions, evaluators and variables stay. `plugins/prompt-studio/src/backend/services/PromptExportService.ts:741-995`. A retry duplicates them | Delete what was written when a write fails | 4fba0443b |
| 4 Medium: a project's own export can be refused on import | Create a prompt with a 200-char name, Duplicate (name is 205), export, import: `422 name must be at most 200 characters`, nothing of the project imports. `plugins/prompt-studio/src/backend/services/PromptStudioService.ts:719` vs `projectFile.ts` `validateFilePrompt` | Truncate in `copyName`; test round trip | 4fba0443b |
| 5 Medium: import accepts values that break the dashboard | `createdAt: 1e300` answers `201`; the dashboard then throws `RangeError: Invalid time value` (`plugins/prompt-studio/src/ui/helpers/format.ts:96-101`) and stays broken. `cost: -100`, `inputTokens: -5000` also accepted (tile shows -5,000). `plugins/prompt-studio/src/backend/services/projectFile.ts:93-110` | Bound times to valid dates; reject negative tokens and cost | 4fba0443b |
| 6 Medium: Total spend with two currencies is unreadable | Shows `R$5.00$23.30`, wrapped as `R$5.00$23` / `.30` at 1280px. `plugins/prompt-studio/src/ui/components/dashboard/dashboard.component.html:113-117` | One line or a gap per currency | d37eb9f37 |
| 7 Low: imported completions keep source version ids in `refs` | Fragments get new version ids, `refs` keeps the old ones; `GET .../completions?ref=<new version id>` misses every imported completion. `PromptExportService.ts:912-913` remaps variants and items only | Remap version ids in `refs`; seed C56 with real refs | 4fba0443b |
| 8 Low: CSV in a spreadsheet of a pt-BR locale | No BOM (accents likely garbled) and a field such as `a;=HYPERLINK(1)` is unquoted, so a `;`-separated open would split it into a formula cell (inference, no spreadsheet available). `spreadsheet.ts:84` | Add BOM; quote every text field | 8a4bf94c1 |
| 9 Low: wording and secrets | `1 completions have no known price`. An external evaluator URL with `?token=` is written to the project file (AC 23 keeps the URL; door 1 says no tokens) | Plural form; owner decides on URL query | d37eb9f37 + 4fba0443b |
| 10 Low: imported `queued` / `running` completions stay stuck | Import answers 201; `Delete all` answers `409` until the next restart (`recoverInterrupted` runs once per boot). `projectFile.ts` `validateFileCompletion` | Import them as `interrupted` | 4fba0443b |
| 11 Low: C72 proof does not hold its claim | The `PARITY.md` grep passed before the feature existed; only `export-prompt` is checked in the skill | Grep the new heading and all three names | 0de0d95b8 |
| 12 Low: small import gaps | `priceKnown: true` with no cost lands in neither spend nor the unpriced count (AC 7). Dangling `datasetId`/`activeId` fall back to the file's id (`PromptExportService.ts:822,829`), so a crafted file with known ids composes another project's item text; `PATCH /prompts/:id` already allows the same. Nesting of about 4400 levels answers `500` instead of `422`, nothing written | Reject priced rows without cost, unknown dataset ids and deep nesting with `422` | 4fba0443b |
| 13 Medium (regression of 4fba0443b): a project's own export is refused on import | Prompt with a data block; delete the dataset's only item; add a new item (the UI shows it selected, the stored `activeId` stays the deleted one); export; import: `422 data block names unknown item`, nothing imports. `plugins/prompt-studio/src/backend/services/projectFile.ts` `validateFilePrompt` (`items.size && !items.has(block.activeId)`); `datasets.ts:521-523` does not retarget when no item remains | Import an unknown `activeId` of a known dataset as the first item or unset, refusing only another dataset's item; add the round-trip test | 408622432 the project export names the shown item |

## Probed and held

- Own examples: 30-day window (day -29 00:00 in the series, day -30 23:59 only in totals); `__proto__` / `constructor` as variable names import, list and are kept on conflict.
- Dashboard totals matched the stored rows (two currencies, unknown price, archived, deleted, local midnight, UTC-3).
- Export then import kept datasets, prompts, variants, versions, evaluators and completions, except finding 7. Invalid, oversized (413), non-object and prototype-key files wrote nothing; external evaluator arrives off and asks with the URL.
- Dark theme legible; dashboard at 390px has no overflow.

## Not checked

- Opening files in Excel or LibreOffice; packaged desktop (same origin); dialogs at 390px; light theme; Portuguese UI; completion dialog export walked by test only; whether the evaluator edit form can enable an imported external evaluator without the confirmation.
- Forge import (AC 24) added 2027-01-02: C59 (`prompt-studio-project-file.test.ts` `[C59]` two tests, `plugins/prompt-studio/tests/unit/forge-import.test.ts` 3 tests) and C69 (`project-settings.component.spec.ts` `[C69]`) pass; the converter ran once against the real sample (`workdocs/ai/analisys/assets/promptmetheus/forge-export-sample.json`, not committed): 3 prompts, 2 datasets, 8 items, 1 project variable (`company_name`), 4 local variables (`target_age`, `max_paragraphs`, `customer_name`, `order_ref`) moved to their prompts, 2 notices (`datasetDescription` for `Razors` and `Forge Export Dataset Probe`), converted file accepted by `validateProjectFile`.

## Fix round 1 notes

- Finding 11 (C72): the proof line in `checks.md` was not edited (it cannot change). The stronger check `test -s dashboard/README.md && test -s export-prompt/README.md && test -s export-completions/README.md && grep -q "prompt-studio-dashboard" PARITY.md && grep -q "dashboard" workdocs/ai/skills/harness-ui-components/SKILL.md && grep -q "export-prompt" workdocs/ai/skills/harness-ui-components/SKILL.md && grep -q "export-completions" workdocs/ai/skills/harness-ui-components/SKILL.md` passes: the skill section "Prompt Studio dashboard and file dialogs" names all three components and PARITY.md carries the dashboard and export/import entries (`0de0d95b8`).
- Finding 9 (URL query): owner decision flagged in `REPORT.md`; exported external evaluator URLs drop user info, fragment and sensitive query parameters by name while keeping other query parameters.
- C14: the dashboard spec now asserts the currency amounts are separated by `, ` (not glued) and each amount is a no-wrap span.
- C15: the dashboard spec now asserts singular wording for one unpriced completion.
- C56: the fixture seeds real `refs` including version ids and asserts imported `refs` point at the new version ids; `GET .../completions?ref=<new version id>` finds both imported completions.

## Re-check of fix round 1

- Held: rich export then import accepted and equal apart from new ids; faults on four tables delete no earlier row (project variables unchanged, its row rewritten); PATCH of data blocks works; CORS adds only `Access-Control-Expose-Headers`, no new allowed origin; download name in the UI; XLSX and CSV; 200-char duplicate; 1e300 and negative cost `422`; running imports as `interrupted`; two currencies separated.

Finding 13 was closed by 408622432 with a round-trip test (`[fix 13]`); the orchestrator verified it by that test, no new walk.
- 408622432 (finding 13), real app, 2027-01-02: only item deleted, new one added, source block still stale; export then import answers `201`, the imported block names the new item, TXT export shows it, a second round trip answers `201`.
