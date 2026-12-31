# Prompt Studio 3 of 7: datasets and execute for all variants

**Approved**: 2026-12-31 - user: "Ajuste isso no plano e tá aprovado."

## Problem

A prompt that works on one input is not known to work. To try ten inputs a person pastes each into a
block, presses Generate and pastes the next.

After this spec a person keeps inputs in a dataset, puts it in a prompt as a data block and runs the
prompt once for every item with one action.

## Shape

This reuses the variant bar, versions and run of specs 1 and 2: a dataset item is chosen in a data
block exactly as a variant is chosen in a text block. Batch admission and concurrency run in the run
service, tested from `tests/` with the `mock` provider.

1. Dataset edits -> `PromptStudioController` (exists) - datasets and items.
2. `PromptStudioService` (exists) - item text is a version, same rule as variants.
3. "Execute for all variants" -> `PromptRunService` (exists) - one queued completion per variant or item of that block, one `batchId`.
4. `LlmCallGate` (exists after spec 1) - asked before each call starts.
5. out: completions change state and `UpdateSources` (exists) tells the page.

```mermaid
sequenceDiagram
    participant C as PromptStudioController
    participant S as PromptStudioService
    participant R as PromptRunService
    participant G as LlmCallGate
    participant U as UpdateSources
    C->>S: 1. save dataset
    S->>S: 2. version item text
    C->>R: 3. execute all (promptId, blockId)
    R->>G: 4. check before each call
    R->>U: 5. changed()
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a block of kind `data` has as variants the items of one dataset; `activeId` is an item id |
| stored data | nothing to migrate |
| readers | `composePrompt` wraps an item in the dataset prefix and suffix; fragments store the item version |

```mermaid
erDiagram
    PromptStudioDataset ||--o{ PromptStudioItem : "holds"
    PromptStudioItem ||--o{ PromptStudioVersion : "owns text"
    PromptStudioPrompt }o--o{ PromptStudioDataset : "uses by data block"
```

New: nothing - tables of spec 1.

**Components** (first built here; `new`, `extend` what exists or `compose` from what exists)

| Component | Class | Folder | Base |
| --- | --- | --- | --- |
| Dataset: details, affix, items | compose | `plugins/prompt-studio/src/ui/components/dataset/` | `ngx-decaf-list` `angular-lib/lib/components/list/README.md`, `ngx-decaf-harness-text-editor` `plugins/core/src/ui/components/text-editor/text-editor.component.ts` |
| Affix templates | compose | `plugins/prompt-studio/src/ui/components/affix-templates/` | `ngx-decaf-button` `angular-lib/lib/components/button/README.md` |

Uses, built earlier: block, block menu, variant bar (spec 2), side menu and tabs (spec 1).

**Combinations.** This spec needs only one axis: every variant or item of one block, the other blocks at their active choice (criterion 20). So `PromptPermutationGenerator` of ChainForge `template.ts` (the product of all parameters, with `associate_id` to move columns together) is not ported: no capture runs a product of blocks, and no columns vary independently. The scanner ported in spec 2 is used; an item is a value and is never scanned (criterion 17).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /prompt-studio/projects/:projectId/datasets` | `name?` | dataset | `201`, `401`, `403`, `404` | signed in; else `401`, limited device `403` |
| `GET /prompt-studio/datasets/:id` | - | dataset, items with latest text, counts, prompts using it | `200`, `401`, `403`, `404` | signed in; else `401`, `403` |
| `PATCH /prompt-studio/datasets/:id` | `name?`, `prefix?`, `suffix?` | dataset | `200`, `400`, `401`, `403`, `404` | signed in; else `401`, `403` |
| `DELETE /prompt-studio/datasets/:id` | - | - | `204`, `401`, `403`, `404`, `409` | signed in; else `401`, `403` |
| `DELETE /prompt-studio/datasets/:id/items` | - | deleted count | `200`, `401`, `403`, `404` | signed in; else `401`, `403` |
| `POST /prompt-studio/datasets/:id/items` | `text?`, `name?` | item | `201`, `400`, `401`, `403`, `404`, `413` | signed in; else `401`, `403` |
| `PATCH /prompt-studio/items/:id` | `text?`, `name?` | item | `200`, `400`, `401`, `403`, `404`, `413` | signed in; else `401`, `403` |
| `DELETE /prompt-studio/items/:id` | - | - | `204`, `401`, `403`, `404`, `409` | signed in; else `401`, `403` |
| `POST /prompt-studio/prompts/:id/batches` | `blockId` | batch id, completions | `202`, `401`, `403`, `404`, `409`, `422` | signed in; else `401`, `403` |
| `POST /prompt-studio/batches/:id/cancel` | - | cancelled count | `200`, `401`, `403`, `404` | signed in; else `401`, `403` |

## Landing

None - the tables and the run are doors of spec 1; these routes are consumed only by this plugin's page.

## Criteria

### S1: datasets (P1)

A person keeps named inputs in a project.

**Acceptance Criteria**

1. WHEN a person presses "+" beside "Datasets" THEN the system SHALL create a dataset with a generated name and open its page
2. The system SHALL show "Item count", "Average token count" and "Median token count" of the latest item texts
3. WHEN a person presses "Add Item" THEN the system SHALL add an empty item at the top
4. WHEN a person saves an item with Ctrl or Cmd + Enter THEN the system SHALL save it; with Shift also, it saves and adds the next item
5. WHEN a person renames, duplicates, collapses or deletes an item THEN the system SHALL do it and show its token count and "(vN)" when it has more than one version
6. WHEN a saved item version was used by a completion and its text changes THEN the system SHALL create a new version
7. WHEN a person searches the items THEN the system SHALL keep those whose name or latest text contains the text, ignoring case
8. WHEN a person edits "Prefix" or "Suffix" THEN the system SHALL show the first item wrapped by them under "Item Preview"
9. WHEN a person picks an inline affixation template THEN the system SHALL fill prefix and suffix with the pair: `[` `]`, `[[` `]]`, `{` `}`, `{{` `}}`, `'` `'`, `'''` `'''`, `"` `"`, `"""` `"""`
10. WHEN a person picks a block template THEN the system SHALL fill prefix and suffix with `---`, `===`, `***` or `"""`, each on its own line
11. WHEN a dataset is open THEN the system SHALL list the prompts that use it, each a link, or "This dataset is not used in any prompts."
12. IF a dataset used by a data block is deleted THEN the system SHALL answer `409` naming the prompts
13. IF an item text is over 200000 characters or a dataset would pass 500 items THEN the system SHALL answer `413`
14. IF the active item of a data block is deleted THEN the system SHALL make the first remaining item active

### S2: data blocks (P1)

A dataset feeds a prompt.

**Acceptance Criteria**

15. WHEN a person adds a "Data" block THEN the system SHALL ask "Select dataset" with the datasets of the project and their counts
16. WHEN the block is added THEN the system SHALL show its name, the dataset name as a link to it, the active item between prefix and suffix, and one chip per item
17. WHEN a person picks an item chip THEN the system SHALL compose the dataset prefix, the item's latest text and the suffix, inserted literally as one whole, without reading `{{name}}` in it, also when the pair is `{{` `}}`
18. WHEN a person edits the text of a data block THEN the system SHALL save the dataset item, under the same versioning rule
19. IF the dataset of a data block has no item THEN composition SHALL treat the block as empty

### S3: execute for all variants (P1)

One action runs every variant of one block.

**Acceptance Criteria**

20. WHEN a person chooses "Execute for all variants" on a text or data block THEN the system SHALL create one completion per variant or item, with every other block at its active choice
21. The system SHALL not change the active choice of the block
22. IF the block has one variant or none, is muted, or the project may not start THEN the system SHALL answer `422` or `409` and create nothing
23. WHILE more than 4 completions are queued the system SHALL run 4 at a time, in variant order
24. WHEN one completion of a batch fails THEN the system SHALL go on with the others
25. WHEN the gate refuses a completion of a batch just before it starts THEN the system SHALL set it `failed` with that reason; a refusal at the POST answers `409` and stores none
26. WHEN a person cancels the batch THEN the system SHALL cancel every queued and running completion of it
27. WHEN a batch runs THEN the list SHALL show each completion as soon as it changes state

### S4: renaming and removing a dataset (P1)

**Acceptance Criteria**

28. WHEN a person chooses "Rename" on a dataset in the side menu or its page THEN the system SHALL store the new name and show it in the menu and in the data blocks that use it
29. WHEN a person chooses "Delete" on a dataset and confirms THEN the system SHALL delete it with its items and their versions; completions keep their frozen texts
30. WHEN a person chooses "Collapse items" or "Expand items" in the dataset menu THEN the system SHALL collapse or expand every item
31. WHEN a person chooses "Delete all items" and confirms THEN the system SHALL delete every item and its versions, keep the dataset, and data blocks that use it compose as empty
32. WHEN the dataset menu opens THEN the system SHALL offer "Collapse items", "Expand items", "Delete all items" and "Delete dataset"

## Out of scope

| Excluded | Why |
| --- | --- |
| importing items from a file | not seen in the reference; project import is spec 6 |
| running the product of several blocks | the reference runs the variants of one block |
| harness eval datasets as source (`src/backend/core/eval/models.ts`) | their cases belong to a suite, with an expected value and no versions |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| `{{name}}` inside an item | stays literal | inputs are data and must not reach variables | n |
| limits | 500 items, 200000 characters each | the reference advises 5 to 10 items; the bound protects the file adapter | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the captures are functional reference only (AD-206).

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` | routes, persistence by page |
| `harness-ui-components` | dataset page, data block, select dialog |
| `harness-ui` | list, modal, menu, editor |
| `decaf-angular` | entry point |
| `decaf-angular-component` | component structure |
| `decaf-angular-testing` | component specs |

## Sources

- `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md` - binding - owner decisions
- https://github.com/ianarawjo/ChainForge/blob/main/chainforge/react-server/src/backend/template.ts - combinations, read and not ported
- `workdocs/ai/analisys/assets/promptmetheus/` (`archery/22` to `24`, `30`, `42`, `44`; `docs/datasets-01`, `02`, `prompts-02`; `video/002`, `019`, `020`) - functional reference (AD-206)
