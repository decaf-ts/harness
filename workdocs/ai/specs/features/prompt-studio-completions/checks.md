# Prompt Studio 4: completions, rating and traceability checks

Build: `npm --prefix harness-plugin-sdk run build`; `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npm run build:plugins`; `npx eslint src plugins harness-plugin-sdk desktop/server`; `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk`
Run ps-completions: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-completions.test.ts --reporter=verbose`
Run ps-search-perf: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-search-perf.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/prompt-studio-completions/plan.md`

Each backend test title starts with its check id in brackets (`[C1] ...`); the proof line is that
mark. The backend tests boot the real server and speak HTTP to it; no route guard is tested by
calling it by hand. The Promptmetheus captures are functional reference only (AD-206); no check
compares a screenshot. Frontend proofs run the component or page spec by exit code, as the runner
takes only include globs. Price does not change in this spec; no check here depends on the
model-price feature.
52 checks in 5 slices · 0 one-way doors · 0 open.

## Checks

### S1 - rating

**C1** - `PATCH /prompt-studio/completions/:id` answers `200` with the stored `rating` for each of `great`, `good`, `neutral` and `bad`, `{ rating: null }` clears it, and `GET /prompt-studio/completions/:id` returns the same value; patching the same rating twice keeps the one value (AC 1, AC 2, Surface)
Proof: run ps-completions | ✓ [C1]

**C2** - `PATCH /prompt-studio/completions/:id` answers `400` and stores nothing for a `rating` outside the four grades and `null` or a non-boolean `archived` (Surface, validation)
Proof: run ps-completions | ✓ [C2]

**C3** - `PATCH /prompt-studio/completions/:id` answers `404` for an unknown id (Surface)
Proof: run ps-completions | ✓ [C3]

**C4** - `GET /prompt-studio/prompts/:id/ratings` answers `200` with the counts of `great`, `good`, `neutral` and `bad` per ref id for every variant or item id in `refs`, counting archived completions and excluding unrated ones (AC 3, Surface)
Proof: run ps-completions | ✓ [C4]

**C5** - `GET /prompt-studio/prompts/:id/ratings` answers `404` for an unknown prompt id (Surface)
Proof: run ps-completions | ✓ [C5]

**C6** - `PATCH /prompt-studio/completions/:id` with `archived: true` removes the completion from the default list and shows it when `archived=true`; `archived: false` restores it to the default list (AC 19, Surface)
Proof: run ps-completions | ✓ [C6]

**C7** - The rating control offers "Great", "Good", "Neutral" and "Bad", each with its name in text beside its colour, in its label and in its tooltip, and each grade marks the card edge with that grade's colour token in light and dark; pressing a grade sends `PATCH` with that grade and pressing the grade already set sends `{ rating: null }` and clears the marker (AC 1, AC 2, AC 4)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/rating/*.spec.ts'`

**C8** - The variant bar shows under every variant chip and every dataset item chip a bar split by the share of each grade across all rated completions of that ref id, archived completions included (AC 3)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'`

**C9** - Rating a completion on the open page re-reads `GET /prompt-studio/prompts/:id/ratings` and redraws the bars under every chip in its `refs` without a reload (AC 3)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

### S2 - traceability

**C10** - `GET /prompt-studio/completions/:id` answers `200` with the stored completion's `sent`, `hash`, `fragments`, `variables`, `params`, `output`, `usage`, `cost`, `rating` and `archivedAt` (Surface)
Proof: run ps-completions | ✓ [C10]

**C11** - `GET /prompt-studio/completions/:id` answers `404` for an unknown id (Surface)
Proof: run ps-completions | ✓ [C11]

**C12** - After the prompt text is edited, a block is deleted, and a dataset item is edited and deleted, `GET /prompt-studio/completions/:id` returns the same `sent`, `hash` and `fragments` (block name, variant name, version id and number, resolved text) for that completion (AC 8)
Proof: run ps-completions | ✓ [C12]

**C13** - The fragments trail draws one step per fragment in message order, each with its block name and variant name, and `(vN)` only when the version number is above 1 (AC 5)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/fragments/*.spec.ts'`

**C14** - Pointing at or focusing a fragment step shows its message role and its frozen resolved text, with each variable value marked (AC 6)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/fragments/*.spec.ts'`

**C15** - "Completion prompt" opens a dialog with the hash, the frozen system and user text, the output, the output character and word counts, the input and output tokens, and a copy control on each text that puts that text on the clipboard (AC 7)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/prompt-dialog/*.spec.ts'`

**C16** - Choosing "History" in a variant's menu opens the version history dialog (AC 9)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/variant-bar/*.spec.ts'`

**C17** - The version history dialog shows every version newest first, the head marked "current", each with a copy control that copies its text and a text difference to the previous one drawn with `ngx-decaf-harness-git-artifact-diff`; the first version shows no difference (AC 9)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/version-history/*.spec.ts'`

**C18** - `GET /prompt-studio/variants/:id/versions` answers `200` with every version of the variant with its `number`, `body` and `usedAt` (Surface)
Proof: run ps-completions | ✓ [C18]

**C19** - `GET /prompt-studio/variants/:id/versions` answers `404` for an unknown id (Surface)
Proof: run ps-completions | ✓ [C19]

### S3 - finding and arranging

**C20** - `GET /prompt-studio/prompts/:id/completions?search=text` keeps completions whose `output` contains the text, ignoring case, and excludes a completion whose `output` lacks it even when `sent` or `fragments` hold it (AC 11, assumption: search covers the output only)
Proof: run ps-completions | ✓ [C20]

**C21** - `GET /prompt-studio/prompts/:id/completions` with one or more `rating` values keeps completions with one of those grades and excludes other grades and unrated completions (AC 12)
Proof: run ps-completions | ✓ [C21]

**C22** - `GET /prompt-studio/prompts/:id/completions?ref=id` keeps only completions whose `refs` hold that variant id or dataset item id and excludes the others (AC 10)
Proof: run ps-completions | ✓ [C22]

**C23** - `GET /prompt-studio/prompts/:id/completions` applies `search`, `rating[]`, `ref` and `archived` together, answers 20 rows at a time with `total` equal to every matching row, and page 2 returns the next 20 newest first (AC 13)
Proof: run ps-completions | ✓ [C23]

**C24** - `GET /prompt-studio/prompts/:id/completions` answers `400` for a `page` or `limit` not a positive integer, a `limit` above 100, a `rating` outside the four grades, or an `archived` other than `true` or `false` (Surface, validation)
Proof: run ps-completions | ✓ [C24]

**C25** - `GET /prompt-studio/prompts/:id/completions` answers `404` for an unknown prompt id (Surface)
Proof: run ps-completions | ✓ [C25]

**C26** - Typing in the completions search field lists only completions whose output contains the text, ignoring case (AC 11)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C27** - The grade filter chooses one or more grades and lists only completions with one of the chosen grades (AC 12)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C28** - Pressing the highlight control of a block keeps only completions whose `refs` hold that block's active variant or active item, and pressing it again lists all of them again (AC 10)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C29** - With search, grade filter, highlight and archive view combined the page applies all four, pages by 20 and shows the total (AC 13)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C30** - With no completion at all the page shows "No completions yet"; when filters match nothing it says so and offers a clear-filters control that resets search, grades, highlight and archive view and lists every completion again (AC 14)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C31** - The list mode control offers "Minimal", "Details" and "Details + Fragments": Minimal shows one line per completion, Details shows the card without the fragment trail, and Details + Fragments shows the card with the trail (AC 15)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C32** - The format control offers "Text" and "Markdown": Text draws the output raw, Markdown draws it through `ngx-decaf-harness-markdown`, and a JSON output is drawn as a code block in both formats (AC 16)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'`

**C33** - The chosen list mode and format survive a reload in this browser (localStorage) (AC 17)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C34** - Collapsing one completion hides its body and leaves only its footer line (AC 18)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'`

### S4 - keeping and removing

**C35** - `DELETE /prompt-studio/completions/:id` answers `204`, removes that completion, and keeps its cost row in `CostService` (AC 21, Surface)
Proof: run ps-completions | ✓ [C35]

**C36** - `DELETE /prompt-studio/completions/:id` answers `404` for an unknown id (Surface)
Proof: run ps-completions | ✓ [C36]

**C37** - `DELETE /prompt-studio/completions/:id` answers `409` while the completion is `queued` or `running` and removes nothing (AC 22, Surface)
Proof: run ps-completions | ✓ [C37]

**C38** - `DELETE /prompt-studio/prompts/:id/completions` answers `200` with the deleted count, removes every completion of the prompt, and keeps their cost rows in `CostService` (AC 21, Surface)
Proof: run ps-completions | ✓ [C38]

**C39** - `DELETE /prompt-studio/prompts/:id/completions` answers `404` for an unknown prompt id (Surface)
Proof: run ps-completions | ✓ [C39]

**C40** - `DELETE /prompt-studio/prompts/:id/completions` answers `409` while any completion of the prompt is `queued` or `running` and deletes none of them (AC 22, Surface)
Proof: run ps-completions | ✓ [C40]

**C41** - After the last completion that used a version is deleted, `GET /prompt-studio/variants/:id/versions` still returns that version with `usedAt` set and the same `body` (AC 23)
Proof: run ps-completions | ✓ [C41]

**C42** - Archiving a completion removes its card from the active list and shows it in the archive view; restoring it returns it to the active list (AC 19)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C43** - The copy control of a completion puts its output on the clipboard (AC 20)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/completion-card/*.spec.ts'`

**C44** - Deleting one completion or all completions of a prompt asks confirmation first; cancelling sends no `DELETE`, confirming sends it and removes the card or cards, and a `409` keeps them and shows the error (AC 21, AC 22)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C45** - The Details tab "Total completions" and "Inference cost" per currency count archived completions too (Changes underneath)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/details/*.spec.ts'`

### S5 - surface, authorization, updates and also part of done

**C46** - Every route of the Surface answers `401` with no session: `GET /prompt-studio/prompts/:id/completions`, `GET /prompt-studio/prompts/:id/ratings`, `GET /prompt-studio/completions/:id`, `PATCH /prompt-studio/completions/:id`, `DELETE /prompt-studio/completions/:id`, `DELETE /prompt-studio/prompts/:id/completions`, `GET /prompt-studio/variants/:id/versions` (Surface, authorization)
Proof: run ps-completions | ✓ [C46]

**C47** - Every route of C46 answers `403` to an admitted `limited` remote device (Surface, authorization)
Proof: run ps-completions | ✓ [C47]

**C48** - A `PATCH /prompt-studio/completions/:id` that sets `rating`, clears it, archives or restores publishes `changed()` with no piece on update source `PromptStudio` for the prompt's item, and an open page re-reads completions and ratings without a reload (Shape, AC 3)
Proof: run ps-completions | ✓ [C48]

**C49** - With 5000 completions stored on the fs adapter for one prompt, `GET /prompt-studio/prompts/:id/completions` with `search`, `ref`, `page=1` and `limit=20` answers `200` with the matching rows and `total` within 2000 ms (Open question)
Proof: run ps-search-perf | ✓ [C49]

**C50** - Every new Prompt Studio text key (rating grades, fragment trail, completion prompt dialog, version history, list modes and formats, archive view) exists in both `plugins/prompt-studio/src/ui/i18n/en.json` and `pt.json` with a non-empty value (Also part of done: en and pt texts)
Proof: `npx vitest run tests/unit/structure/own-texts.test.ts`

**C51** - The `rating`, `fragments`, `prompt-dialog` and `version-history` components have a `README.md`, the plugin README names them, and `PARITY.md` records the Prompt Studio 4 rating and history additions (Also part of done)
Proof: `test -s plugins/prompt-studio/src/ui/components/rating/README.md && test -s plugins/prompt-studio/src/ui/components/fragments/README.md && test -s plugins/prompt-studio/src/ui/components/prompt-dialog/README.md && test -s plugins/prompt-studio/src/ui/components/version-history/README.md && grep -q "rating" plugins/prompt-studio/README.md && grep -q "rating" PARITY.md`

**C52** - Every new component, panel, layout and tag keeps the plugin structure contract: plugin README, `AGENTS.md`, component READMEs, texts and the plugin list (Also part of done: structure test)
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/tags-held.test.ts`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /prompt-studio/prompts/:id/completions` statuses (5) | 200 C23 · 400 C24 · 401 C46 · 403 C47 · 404 C25 | - |
| `GET /prompt-studio/prompts/:id/ratings` statuses (4) | 200 C4 · 401 C46 · 403 C47 · 404 C5 | - |
| `GET /prompt-studio/completions/:id` statuses (4) | 200 C10 · 401 C46 · 403 C47 · 404 C11 | - |
| `PATCH /prompt-studio/completions/:id` statuses (5) | 200 C1 · 400 C2 · 401 C46 · 403 C47 · 404 C3 | - |
| `DELETE /prompt-studio/completions/:id` statuses (5) | 204 C35 · 401 C46 · 403 C47 · 404 C36 · 409 C37 | - |
| `DELETE /prompt-studio/prompts/:id/completions` statuses (5) | 200 C38 · 401 C46 · 403 C47 · 404 C39 · 409 C40 | - |
| `GET /prompt-studio/variants/:id/versions` statuses (4) | 200 C18 · 401 C46 · 403 C47 · 404 C19 | - |
| grades (4) | great C1, C7 · good C1, C7 · neutral C1, C7 · bad C1, C7 | - |
| list filters (6) | page C23 · limit C23 · rating C21 · search C20 · ref C22 · archived C6 | - |
| list modes (3) | Minimal C31 · Details C31 · Details + Fragments C31 | - |
| output formats (2) | Text C32 · Markdown C32 | - |
| archive states (2) | archived C6, C42 · restored C6, C42 | - |
| frozen traceability fields (5) | sent C12 · hash C12 · fragments C12 · variables C10 · params C10 | - |
| version history controls (4) | copy C17 · diff C17 · current mark C17 · newest first C17 | - |
| prompt-dialog readouts (5) | hash C15 · system text C15 · user text C15 · output counts C15 · token counts C15 | - |
| request authorization (2) | no session C46 · limited device C47 | - |
| Also part of done (5) | en texts C50 · pt texts C50 · component READMEs C51 · PARITY.md C51 · structure test C52 | - |

## Swept

- validation: C2, C24
- failure modes: C37, C40
- idempotency: C1
- authorization: C46, C47
- concurrency: C37, C40
- data lifecycle: C6, C12, C35, C38, C41
- dependency failure: existing - spec 1 run proof (prompt failure sets the completion failed with the error without the key); this spec adds no outbound call
- state transitions: C1, C6, C42
- observability: C48

## Handoff

- **Settled mid-build:** none
**Dispatched:** claudep implementer ps-s4-build (Build); independent Verifier (with real-app walk)
- **Boundary:** nothing closed
- **Abandoned:** none
- **Walked:** not yet; checks written ahead of the build; screens are proven by component and page specs and the page is to be walked in the running app when the build runs
