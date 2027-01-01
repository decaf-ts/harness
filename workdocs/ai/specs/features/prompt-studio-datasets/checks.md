# Prompt Studio 3: datasets checks

Build: `npm --prefix harness-plugin-sdk run build`; `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npm run build:plugins`; `npx eslint src plugins harness-plugin-sdk desktop/server`; `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk`
Run ps-datasets-api: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-datasets-api.test.ts --reporter=verbose`
Run ps-datasets-run: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-datasets-run.test.ts --reporter=verbose`
Run ps-batches: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-batches.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/prompt-studio-datasets/plan.md`

Each backend test title starts with its check id in brackets (`[C1] ...`); the proof line is that
mark. The frontend runner takes only include globs, so those proofs are judged by exit code. The
backend tests boot the real server and speak HTTP to it; composition with data blocks and batches
run with the `mock` provider. The Promptmetheus captures are functional reference only (AD-206);
no check compares a screenshot. 50 checks in 5 slices · 0 one-way doors · 0 open.

## Checks

### S1 - datasets: routes and dataset page

**C1** - Pressing "+" beside "Datasets" creates a dataset with a generated name and opens its page (AC 1)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/side-menu/*.spec.ts'
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'
Proof: run ps-datasets-api | ✓ [C1]

**C2** - The dataset page shows "Item count", "Average token count" and "Median token count" of the latest item texts (AC 2)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'
Proof: run ps-datasets-api | ✓ [C2]

**C3** - Pressing "Add Item" adds an empty item at the top of the item list (AC 3)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'

**C4** - Pressing Ctrl or Cmd + Enter saves the item; with Shift also it saves and adds the next empty item (AC 4)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'

**C5** - Renaming, duplicating, collapsing or deleting an item does it, and each item shows its token count and "(vN)" when it has more than one version (AC 5)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'

**C6** - Saving an item whose head version has `usedAt` and whose text differs creates version number + 1 and leaves the used version's body unchanged; an unused head is overwritten in place (AC 6)
Proof: run ps-datasets-api | ✓ [C6]

**C7** - Searching the items keeps those whose name or latest text contains the text, ignoring case (AC 7)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'

**C8** - Editing "Prefix" or "Suffix" shows the first item wrapped by them under "Item Preview" (AC 8)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'

**C9** - Each inline affixation template fills prefix and suffix with its pair: `[` `]`, `[[` `]]`, `{` `}`, `{{` `}}`, `'` `'`, `'''` `'''`, `"` `"`, `"""` `"""` (AC 9)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/affix-templates/*.spec.ts'

**C10** - Each block template fills prefix and suffix with `---`, `===`, `***` or `"""`, each on its own line (AC 10)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/affix-templates/*.spec.ts'

**C11** - An open dataset lists the prompts that use it, each as a link, or "This dataset is not used in any prompts." when none does (AC 11)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'
Proof: run ps-datasets-api | ✓ [C11]

**C12** - `DELETE /prompt-studio/datasets/:id` answers `409` naming the prompts and removes nothing when the dataset is used by a data block (AC 12)
Proof: run ps-datasets-api | ✓ [C12]

**C13** - A dataset item text over 200000 characters or a new item that would pass 500 items answers `413` on `POST /prompt-studio/datasets/:id/items` and on `PATCH /prompt-studio/items/:id`, and stores nothing (AC 13)
Proof: run ps-datasets-api | ✓ [C13]

**C14** - Deleting the active item of a data block makes the first remaining item the active item (AC 14)
Proof: run ps-datasets-api | ✓ [C14]
Proof: run ps-datasets-run | ✓ [C14]

**C15** - Every route added by this spec answers `401` with no session: `POST /prompt-studio/projects/:projectId/datasets`, `GET /prompt-studio/datasets/:id`, `PATCH /prompt-studio/datasets/:id`, `DELETE /prompt-studio/datasets/:id`, `DELETE /prompt-studio/datasets/:id/items`, `POST /prompt-studio/datasets/:id/items`, `PATCH /prompt-studio/items/:id`, `DELETE /prompt-studio/items/:id`, `POST /prompt-studio/prompts/:id/batches`, `POST /prompt-studio/batches/:id/cancel` (Surface, authorization)
Proof: run ps-datasets-api | ✓ [C15]

**C16** - Every route of C15 answers `403` to an admitted `limited` remote device (Surface, authorization)
Proof: run ps-datasets-api | ✓ [C16]

**C17** - `POST /prompt-studio/projects/:projectId/datasets` answers `201` with a dataset whose name is generated when absent, with empty `prefix` and `suffix`, stored under the project of the path (Surface)
Proof: run ps-datasets-api | ✓ [C17]

**C18** - `POST /prompt-studio/projects/:projectId/datasets` answers `404` for an unknown project (Surface)
Proof: run ps-datasets-api | ✓ [C18]

**C19** - `GET /prompt-studio/datasets/:id` answers `200` with the dataset, its items with latest text and order, its item count, average and median token counts, and the prompts using it; answers `404` for an unknown id (Surface)
Proof: run ps-datasets-api | ✓ [C19]

**C20** - `PATCH /prompt-studio/datasets/:id` answers `200` storing `name`, `prefix` and `suffix`, and answers `400` and stores nothing for a non-string field, a `name` longer than 200 characters or an unknown field; answers `404` for an unknown id (Surface)
Proof: run ps-datasets-api | ✓ [C20]

**C21** - `DELETE /prompt-studio/datasets/:id` answers `204` and removes the dataset, its items and their versions while completions keep their frozen texts; answers `404` for an unknown id (AC 29, Surface)
Proof: run ps-datasets-api | ✓ [C21]

**C22** - `DELETE /prompt-studio/datasets/:id/items` answers `200` with the deleted count, removes every item and its versions and keeps the dataset; answers `404` for an unknown dataset (AC 31, Surface)
Proof: run ps-datasets-api | ✓ [C22]

**C23** - `POST /prompt-studio/datasets/:id/items` answers `201` with an item storing its `text` and `name` when given, answers `400` storing nothing for a non-string `text` or `name`, and answers `404` for an unknown dataset (Surface)
Proof: run ps-datasets-api | ✓ [C23]

**C24** - `PATCH /prompt-studio/items/:id` answers `200` storing `text` and `name` under the versioning rule (new version for a used head, overwrite for an unused head), answers `400` storing nothing for a non-string field and `404` for an unknown id (AC 6, Surface)
Proof: run ps-datasets-api | ✓ [C24]

**C25** - `DELETE /prompt-studio/items/:id` answers `204` removing the item and its versions, `404` for an unknown id, and `409` removing nothing while a queued or running batch completion of a prompt using the item holds it (Surface)
Proof: run ps-datasets-api | ✓ [C25]

### S2 - data blocks

**C26** - Pressing "Add" on a "Data" block asks "Select dataset" with the datasets of the project and their item counts (AC 15)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'

**C27** - A data block shows its name, the dataset name as a link to the dataset page, the active item between prefix and suffix, and one chip per item (AC 16)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'

**C28** - Picking an item chip composes the dataset prefix, the item's latest text and the suffix inserted literally as one whole, without reading `{{name}}` inside the item, also when the pair is `{{` `}}` (AC 17)
Proof: run ps-datasets-run | ✓ [C28]
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'

**C29** - Editing the text of a data block saves the dataset item under the versioning rule (new version for a used head, overwrite for an unused head) (AC 18)
Proof: run ps-datasets-run | ✓ [C29]
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/block/*.spec.ts'

**C30** - When the dataset of a data block has no item, composition treats the block as empty (AC 19)
Proof: run ps-datasets-run | ✓ [C30]

**C31** - A completion with a data block stores the item's version and wrapped text in its `fragments` (Shape, Changes underneath readers)
Proof: run ps-datasets-run | ✓ [C31]

### S3 - execute for all variants and batches

**C32** - `POST /prompt-studio/prompts/:id/batches` with a `blockId` answers `202` with a batch id and one `queued` completion per variant of a text block or per item of a data block, with every other block at its active choice (AC 20, Surface)
Proof: run ps-batches | ✓ [C32]

**C33** - Starting a batch does not change the active choice of the block (AC 21)
Proof: run ps-batches | ✓ [C33]

**C34** - `POST /prompt-studio/prompts/:id/batches` answers `422` and creates nothing when the block has one variant, has none, or is muted (AC 22, Surface)
Proof: run ps-batches | ✓ [C34]

**C35** - `POST /prompt-studio/prompts/:id/batches` answers `409` with the reason and stores no completion when the project is paused or archived, when a budget limit stops or asks, or when the gate refuses at the POST (AC 22, AC 25, Surface)
Proof: run ps-batches | ✓ [C35]

**C36** - `POST /prompt-studio/prompts/:id/batches` answers `404` for an unknown prompt id or a `blockId` not in the prompt (Surface)
Proof: run ps-batches | ✓ [C36]

**C37** - While more than 4 completions of a batch are queued, the system runs 4 at a time in variant or item order (AC 23)
Proof: run ps-batches | ✓ [C37]

**C38** - When one completion of a batch fails, the rest of the batch still runs and ends done (AC 24)
Proof: run ps-batches | ✓ [C38]

**C39** - When the gate refuses a completion of a batch just before it starts, that completion becomes `failed` with the reason and no model call is made, and the rest of the batch continues (AC 25)
Proof: run ps-batches | ✓ [C39]

**C40** - `POST /prompt-studio/batches/:id/cancel` answers `200` with the cancelled count, cancels every queued and running completion of the batch and no completion of another batch; a batch with nothing left answers `200` with count `0`; an unknown batch answers `404` (AC 26, Surface)
Proof: run ps-batches | ✓ [C40]

**C41** - While a batch runs, each completion state change is announced on the update source `PromptStudio` for the prompt, and the open list shows the completion as soon as its state changes without a reload (AC 27)
Proof: run ps-batches | ✓ [C41]
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'

**C42** - Each completion of a batch records its cost through `CostService.priceFor`: a typed price wins over the built-in price, then the built-in price, then the models.dev catalog rate; with no price in any layer it stores `priceKnown: false`, no amount and never `0` (AC 27)
Proof: run ps-batches | ✓ [C42]

### S4 - renaming and removing a dataset

**C43** - Choosing "Rename" on a dataset in the side menu or on its page stores the new name and shows it in the menu and in the data blocks that use it (AC 28)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/side-menu/*.spec.ts'

**C44** - Choosing "Delete" on a dataset asks confirmation first, sends `DELETE` only when confirmed, removes the dataset with its items and versions, and completions keep their frozen texts (AC 29)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'
Proof: run ps-datasets-api | ✓ [C44]

**C45** - Choosing "Collapse items" or "Expand items" in the dataset menu collapses or expands every item (AC 30)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'

**C46** - Choosing "Delete all items" asks confirmation first, deletes every item and its versions, keeps the dataset, and data blocks that use it compose as empty (AC 31)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'
Proof: run ps-datasets-api | ✓ [C46]

**C47** - Opening the dataset menu offers "Collapse items", "Expand items", "Delete all items" and "Delete dataset" (AC 32)
Proof: npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'

### S5 - Also part of done

**C48** - Every new dataset component keeps the plugin structure contract: plugin structure, settings layouts and tags tests pass (Also part of done: structure test)
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/tags-held.test.ts`

**C49** - Every Prompt Studio text key added for datasets exists in both `plugins/prompt-studio/src/ui/i18n/en.json` and `pt.json` with a non-empty value (Also part of done: en and pt texts)
Proof: `npx vitest run tests/unit/structure/own-texts.test.ts`

**C50** - Each new dataset component folder (`dataset`, `affix-templates`) has a non-empty `README.md`, and `plugins/prompt-studio/AGENTS.md` and `PARITY.md` record datasets, data blocks and batches (Also part of done: documentation)
Proof: `for d in dataset affix-templates; do test -s plugins/prompt-studio/src/ui/components/$d/README.md || exit 1; done && grep -qi "dataset" PARITY.md && grep -qi "dataset" plugins/prompt-studio/AGENTS.md`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `POST /prompt-studio/projects/:projectId/datasets` statuses (4) | 201 C17 · 401 C15 · 403 C16 · 404 C18 | - |
| `GET /prompt-studio/datasets/:id` statuses (4) | 200 C19 · 401 C15 · 403 C16 · 404 C19 | - |
| `PATCH /prompt-studio/datasets/:id` statuses (5) | 200 C20 · 400 C20 · 401 C15 · 403 C16 · 404 C20 | - |
| `DELETE /prompt-studio/datasets/:id` statuses (5) | 204 C21 · 401 C15 · 403 C16 · 404 C21 · 409 C12 | - |
| `DELETE /prompt-studio/datasets/:id/items` statuses (4) | 200 C22 · 401 C15 · 403 C16 · 404 C22 | - |
| `POST /prompt-studio/datasets/:id/items` statuses (6) | 201 C23 · 400 C23 · 401 C15 · 403 C16 · 404 C23 · 413 C13 | - |
| `PATCH /prompt-studio/items/:id` statuses (6) | 200 C24 · 400 C24 · 401 C15 · 403 C16 · 404 C24 · 413 C13 | - |
| `DELETE /prompt-studio/items/:id` statuses (5) | 204 C25 · 401 C15 · 403 C16 · 404 C25 · 409 C25 | - |
| `POST /prompt-studio/prompts/:id/batches` statuses (6) | 202 C32 · 401 C15 · 403 C16 · 404 C36 · 409 C35 · 422 C34 | - |
| `POST /prompt-studio/batches/:id/cancel` statuses (4) | 200 C40 · 401 C15 · 403 C16 · 404 C40 | - |
| dataset statistics (3) | Item count C2 · Average token count C2 · Median token count C2 | - |
| item controls (8) | Add Item C3 · rename C5 · duplicate C5 · collapse C5 · delete C5 · token count C5 · version mark "(vN)" C5 · search C7 | - |
| inline affixation templates (8) | `[` `]` C9 · `[[` `]]` C9 · `{` `}` C9 · `{{` `}}` C9 · `'` `'` C9 · `'''` `'''` C9 · `"` `"` C9 · `"""` `"""` C9 | - |
| block templates (4) | `---` C10 · `===` C10 · `***` C10 · `"""` C10 | - |
| dataset menu actions (4) | Collapse items C47 · Expand items C47 · Delete all items C46 · Delete dataset C44 | - |
| data block composition (5) | prefix plus item plus suffix C28 · `{{name}}` in item not scanned C28 · pair `{{` `}}` literal C28 · no item composes empty C30 · item version in fragments C31 | - |
| batch behavior (11) | one completion per variant C32 · one completion per item C32 · other blocks at active choice C32 · active choice unchanged C33 · 4 at a time C37 · variant order C37 · one failure continues C38 · gate refusal before start C39 · gate refusal at POST C35 · cancel every queued and running C40 · live state update C41 | - |
| batch refusal causes (5) | one variant C34 · no variant C34 · muted block C34 · paused or archived project C35 · budget stop or ask C35 | - |
| price layers for batch cost (4) | typed C42 · built-in C42 · catalog models.dev C42 · unknown never 0 C42 | - |
| stored rows of spec 1 (4) | dataset row C17 · item row C23 · version row C6 · prompt data block C29 | - |
| Also part of done (3) | structure test C48 · en and pt texts C49 · documentation C50 | - |

## Swept

- validation: C13, C23, C24, C34
- failure modes: C35, C38, C39
- idempotency: C6, C40
- authorization: C15, C16
- concurrency: C37, C38, C39
- data lifecycle: C6, C14, C21, C22, C44, C46
- dependency failure: C38, existing - spec 1 handles the provider error of a failed completion
- state transitions: C37, C38, C39, C40, C41, C44
- observability: C41

## Handoff

- **Settled mid-build:** none
**Dispatched:** claudep implementer ps-s3-build (Build, page prompts/prompt-studio-datasets-build.md); independent Verifier (with real-app walk)
- **Boundary:** nothing closed
- **Abandoned:** none
- **Walked:** real app on the built client with temp `HARNESS__HOME`/`PERSISTENCE__ROOT` (local page, `HARNESS__PORT=3096`): + created and opened a dataset, Add Item, typed and saved item text, stats/tokens, double-curly template with literal preview, rename shown on page and side menu, New Prompt, Add Data -> Select dataset with counts, data block link/prefix/suffix/chip/active text; dark palette default; server stopped by pid (details in REPORT.md).
