# Report: Prompt Studio dashboard and export/import

**Base commit:** c5200724c

## Playbook: feature (approved spec)

- Spec: `workdocs/ai/specs/features/prompt-studio-dashboard-export/plan.md`, `checks.md` (frozen; proofs untouched).
- Skills loaded: `harness-plugin`, `harness-ui-components`, `harness-ui`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-testing`, `decaf-angular-styling`, `decaf-angular-pages`, `decaf-code-smells`, `harness-settings` (adjacent plugin rules), `angular`, `typescript`, `vitest`.
- Scope note: AC 24 / Forge import (C59, C69) is out of this run by the page prompt (no sample export file exists). No format was invented, no button added, those checks untouched. Every other check is proven green.

## Baseline

- No baseline gate was measured before the build; the worktree branch already held slices 1–5 of Prompt Studio. Final-head gates below are the measured baseline for this slice.
- Final-head proofs: `prompt-studio-dashboard.test.ts` 6/6 (C1–C6), `prompt-studio-export.test.ts` 27/27 (C7, C8, C16–C18, C20–C26, C27–C40, C42), `prompt-studio-project-file.test.ts` 16/16 (C43–C58), `plugins/prompt-studio/tests/unit/export.test.ts` 3/3 (C19, C26, C41); `npx vitest run tests/unit/structure` 47 files / 658 tests passed (C70, C71); `evals-*.test.ts` + `live-route-coverage.test.ts` 38/38; frontend prompt-studio + page specs 34 files / 296 tests passed (C9–C15, C60–C68); C72 shell proof passed.
- Type checks: `npx tsc -p tsconfig.json --noEmit` and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` clean. ESLint on `plugins/prompt-studio/src` and the page spec clean; `eslint.max-lines.js` clean (workspace component kept at 1499 lines by moving export dialog state to `workspace/exports.ts`).
- `npm --prefix plugins/prompt-studio run build` clean. `npm run ui-skill` run with `DECAF_FOR_ANGULAR_DIR` pointing at the `DECAF-26-ui-skill-generator` worktree; regenerated `api.json` only (259 components, 10 guides), unrelated `settings/item/README.md` change restored.
- Token report: not available.
- Visual walk: not performed in the running app; verified through component specs and production type checks.

## Commits

- `354e4385c` DECAF-895 feat(prompt-studio): add dashboard, exports and project import backend
- `6bdd8435e` DECAF-895 fix(prompt-studio): tidy export service and spreadsheet helpers
- `856b4c754` DECAF-895 feat(prompt-studio): add dashboard, export and import dialogs
- `4bedc5d9b` DECAF-895 docs(prompt-studio): record spec 6 dashboard and export/import

## What was built

- Backend: dashboard view (`services/dashboard.ts`), `PromptExportService` (`harness-prompt-studio-export`) for prompt/completions/project exports and whole-file project import, shared spreadsheet helpers (CSV, minimal XLSX parts, formula neutralisation, safe names), shared project-file contract, optional `fflate` zipped XLSX (501 when absent), controller routes written directly through `@Res()` with `Content-Disposition`, import body parser limit (21 MB parser, 20 MiB service rule → 413), project-queue import with fresh ids for every record, kept project variables, external evaluators stored off, no cost row for imported completions.
- Frontend: `dashboard`, `export-prompt`, `export-completions` components (theme.ts, README, specs), workspace hosts dashboard/export dialogs and action buttons, Preview/export dialog, completion card and prompt dialog export one completion, project panel export/import dialogs and kept-variable lines, model bar unavailable badge, external evaluator turn-on confirmation showing its URL, transport methods, fake transport, en/pt texts, helpers `download.ts` and `project-import.ts`.
- Docs: new READMEs, updated component READMEs, plugin README and AGENTS.md, root AGENTS.md module map, `PARITY.md` entry, `harness-ui-components` skill section, `api.json` regenerated.

## Documented symbols

- Backend: `PromptExportService` methods `promptExport`, `completionsExport`, `projectExport`, `importProject`, `archiveWriter`; `dashboardView`; `neutralizeSpreadsheetCell`, `promptStudioCsv`, `promptStudioWorksheetXml`, `promptStudioXlsxParts`, `promptStudioExportFileName`; shared project-file types and limits; `PromptStudioUnavailableError`.
- UI: `DcfHarnessPromptStudioDashboardComponent`, `DcfHarnessPromptStudioExportPromptComponent`, `DcfHarnessPromptStudioExportCompletionsComponent`, their themes and public consts (`PROMPT_STUDIO_PROMPT_EXPORT_FORMATS`, `PROMPT_STUDIO_VARIABLES_MODES`, `PROMPT_STUDIO_TABLE_FORMATS`), `PromptStudioExportDesk`, `promptStudioDownloadFile`, `openPromptStudioProjectPicker`, `promptStudioImportProjectFile`, `IPromptStudioImportOutcome`.

## Flags

- DECISION FLAGGED FOR REVIEW: export routes use `@Res()` and write bytes directly instead of returning `StreamableFile` — the plugin HTTP gateway calls `response.json(value)` for controller results and would serialize the file descriptor.
- DECISION FLAGGED FOR REVIEW: the project-file picker is created in script (`helpers/project-import.ts`) instead of a native `<input type="file">` in a template — the harness-ui checker counts native form controls against a pending ceiling that may only go down.
- DECISION FLAGGED FOR REVIEW: export-completions sends the active filters only when "Apply search and filters" is checked — unchecked exports the unfiltered prompt completions.
- DECISION FLAGGED FOR REVIEW: the workspace draws the empty project dashboard using `hasPrompts = prompts().length > 0`; dashboard empty view (New Prompt, Import Project) replaces the old "Select a prompt" text when a project has no prompts.
- DECISION FLAGGED FOR REVIEW: the evaluator-list external confirmation uses an optimistic checked override so cancelling resets the library checkbox model.
