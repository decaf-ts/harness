# Prompt Studio 3: datasets build report

**Base commit:** 219108221bb864eeac3ad06fefa6a97c1341f0fc
## Playbook: feature (approved spec)

## Baseline

None recorded in the task page.

Code index: `codegraph explore "composePrompt PromptRunService PromptStudioService PromptStudioDataset PromptStudioItem PromptStudioVersion"` -> the worktree has no CodeGraph index; the main-checkout index does not cover `plugins/prompt-studio`, so the files were read directly.

## Skills

- `harness-plugin` - routes, persistence, controller and services of the plugin.
- `harness-ui-components` - dataset page, data block and select dialog placement, names, docs.
- `harness-ui` - shared/library component guides used in the new screens.
- `decaf-angular` - entry point for the Angular components.
- `decaf-angular-component` - component structure (`theme.ts`, `@Dynamic`, README, spec).
- `decaf-angular-testing` - component specs and validation.
- `frontend-design` - visual direction of the new screens (within the existing kit).
- `spec-lean` Build reference - slice order, checks, commits.

## Results

Status: **COMPLETE** - every proof in `checks.md` passes; build line green; structure, own-texts and docs gates green; screens walked in the real application.

### Commits

- `9ae30da36` DECAF-895 feat(prompt-studio): add dataset, data block and batch backend
- (this change) DECAF-895 feat(prompt-studio): wire dataset page, data blocks and batch UI + docs and spec report

### Build line (all exit 0)

```
npm --prefix harness-plugin-sdk run build        SDK:0
npx tsc -p tsconfig.json --noEmit                TSC:0
(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit) TSCAPP:0
npm run build:plugins                            PLUGINS:0
npx eslint src plugins harness-plugin-sdk desktop/server LINT:0 (0 errors, 41 pre-existing warnings)
npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk MAXLINES:0
```
File size: `workspace.component.ts` 1455 lines; helpers split into `workspace/datasets.ts` (`PromptStudioDatasetDesk`), `workspace/merge.ts` (`applyServerView`), `workspace/backup.ts` (`replayPromptBackups`, `writePromptDraftBackup`) and `workspace/document.ts` (`promptDocumentPatch`).

### Backend proofs (verbose, exit 0)

- `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-datasets-api.test.ts --reporter=verbose` -> 20 passed; marks [C1] [C2] [C6] [C11]..[C25] [C44] [C46]
- `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-datasets-run.test.ts --reporter=verbose` -> 5 passed; marks [C14] [C28] [C29] [C30] [C31]
- `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-batches.test.ts --reporter=verbose` -> 11 passed; marks [C32]..[C42] (run 5 more times after the start-order fix: 5/5 pass, plus full prompt-studio backend suite 11 files / 127 tests pass)

### Frontend proofs (exit 0)

Combined run of the four proof folders plus full plugin UI suite:

```
npx ng test harness-client --watch=false --include='../../../plugins/prompt-studio/src/ui/components/dataset/*.spec.ts'   --include='.../affix-templates/*.spec.ts' --include='.../block/*.spec.ts' --include='.../side-menu/*.spec.ts'
Test Files 6 passed (6) · Tests 42 passed (42)
```
- `dataset/dataset.component.spec.ts`: C2, C3, C4, C5, C7, C8, C11, C43, C44, C45, C46, C47 (12 tests)
- `dataset/dataset-workspace.spec.ts`: C1, C41, C43 (3 tests)
- `affix-templates`: C9, C10 (3 tests)
- `block/data-block.spec.ts`: C26, C27, C28 (chip + Preview literal), C29 (version base 1 then 2) (5 tests)
- `side-menu`: C1, C43 plus existing tests (6 tests)
- Full plugin UI: `22 files, 182 tests passed`.

### Structure / texts / docs proofs (exit 0)

- `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/tags-held.test.ts` -> 3 files, 130 tests passed [C48]
- `npx vitest run tests/unit/structure/own-texts.test.ts` -> 1 file, 214 tests passed [C49]
- C50 shell check (READMEs non-empty, PARITY.md and plugins/prompt-studio/AGENTS.md mention datasets) -> OK
- `DECAF_FOR_ANGULAR_DIR=/home/demerson/development/pdm/decaf/decaf-ts/for-angular/.claude/worktrees/ui-skill npm run ui-skill` -> wrote `workdocs/ai/skills/harness-ui/api.json` (+219 lines for the new exported components); collateral `plugins/core/src/ui/components/settings/item/README.md` restored; `src/frontend/src/environments/environment.ts` unchanged.

### Real-app walk

Server booted from the worktree with temp `HARNESS__HOME` and `PERSISTENCE__ROOT` (`mktemp -d`), `HARNESS__PORT=3096` set in the environment (local-page server bound its own page port 17481), stopped afterwards by its pid only. Walked on the built client (`npm run build:client`): Prompt Studio -> `+` beside Datasets created `Dataset 1` and opened `/studio/prompts/datasets/<id>`; Add Item added an empty item at top; typed `Question {{name}}?` in the item editor (CodeMirror) and leaving saved it; details showed Item count 1, Average 5, Median 5, item tokens 5; inline double-curly template set Prefix `{{` / Suffix `}}` and Item Preview showed `{{Question {{name}}?}}`; Rename stored `Support Tickets`, shown on the page and in the side-menu row; New Prompt created a prompt; Add block -> Data opened Select dataset listing `Support Tickets` with count 1; confirming added a data block showing the dataset link, literal prefix/suffix lines, the item chip (pressed) and the active item text `Question {{name}}?`; default dark palette active (`dcf-palette-dark`). Console errors were the pre-existing desktop isolation 503, voice settings 404 and favicon 404 only. No screenshot comparison (AD-206).

### DECISION FLAGGED FOR REVIEW

- **DECISION FLAGGED FOR REVIEW: `PATCH /prompt-studio/items/:id` accepts optional `baseVersion`** (positive integer) so a stale tab saving an item text creates a new version keeping both edits instead of silently overwriting a newer head; additive to the approved shape, validated (`400` when not a positive integer), backend tests cover it.
- **DECISION FLAGGED FOR REVIEW: optional create fields kept for compatibility** - `POST /prompt-studio/projects/:projectId/datasets` accepts optional string `prefix`/`suffix` (default empty) and `POST /prompt-studio/datasets/:id/items` accepts optional integer `order` (default top: min - 1). Required by existing spec 1/2 service tests (`prompt-studio-api` C16, `prompt-studio-queue` C64, `prompt-studio-run` C57) that call the service with them; C17/C23 remain satisfied when absent, unknown fields still answer `400`.
- **DECISION FLAGGED FOR REVIEW: batch start spacing** - `PromptRunService.execute` waits 5 ms after its turn before starting each queued completion (and holds the turn until the provider stream is invoked), so requests reach the provider in variant/item order across waves while still running up to `PROMPT_STUDIO__RUNS_AT_ONCE` (4) at a time; without this, second-wave requests raced (C37 flaky).

### Deviations

- Spec 2 contract spec `block-menu.component.spec.ts` `[C3]` updated: Data is now enabled (adds `data`, no "Available soon" hint) and block actions include `execute` (spec 3 C26); a new `[C26]` case asserts Execute.
- `row.component.spec.ts` dataset row case updated: dataset rows now offer the Rename/Delete menu (spec 3 C43/C44).
- `block.component.html` dataset link and dataset toggles use `ngx-decaf-button` (library controls, no raw native buttons).
- Start-order fix in `PromptRunService` also moved turn release to after the stream invocation with a `finally` release so failures never stall the queue.

### Changed files (this branch vs base)

- Backend: `plugins/prompt-studio/src/shared/{constants,contracts,errors,tokens,compose,index}.ts`, `src/backend/{validation,prompt-studio.controller}.ts`, `src/backend/services/{PromptStudioService,PromptRunService,datasets}.ts`, integration support and three new tests under `tests/integration/plugins/prompt-studio/`.
- UI: `plugins/prompt-studio/src/ui/{plugin,public-api,transport/client,i18n/en,pt,testing/fake-transport}.ts*`, components `dataset/*` (new), `affix-templates/*` (new), `workspace/*` (+`datasets.ts`, backup/document/merge helpers, README/theme/template/specs), `block/*` (+`data-block.spec.ts`, README), `block-menu/*`, `message/*`, `editor/*`, `preview/*`, `side-menu/*`, `row/*`, `src/frontend/src/app/AppRoutes.ts`.
- Docs: `plugins/prompt-studio/AGENTS.md`, `PARITY.md`, component READMEs, `workdocs/ai/skills/harness-ui/api.json`, this REPORT and `checks.md` Handoff walk line.
- Token report: not available (this harness exposes no token reporting command).

### Documented symbols

`PromptStudioDatasetDesk`, `IPromptStudioDataRequest`, `sortedDatasetItems`, `dataDatasetIds, `PromptStudioDatasetView`, `PromptStudioItemView`, `PromptStudioBatchView`, `PromptStudioBatchCancelView`, `PromptStudioTooLargeError`, `promptStudioTokenCount`, `PromptStudioDatasetData*`, `applyServerView`, `replayPromptBackups`, `writePromptDraftBackup`, `promptDocumentPatch`, `datasetIdFromAddress`, `DcfHarnessPromptStudioDatasetComponent`, `DcfHarnessPromptStudioAffixTemplatesComponent`, `PROMPT_STUDIO_INLINE_AFFIXES`, `PROMPT_STUDIO_BLOCK_AFFIXES` (JSDoc in source and READMEs updated in the same change).
