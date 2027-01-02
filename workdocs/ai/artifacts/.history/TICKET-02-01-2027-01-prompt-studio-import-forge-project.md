---
author: claude/sonnet-5.6
session: 31c535ba-dab7-4290-851a-e51e2941e786
date: 2027-01-01
resolved_by: "claude/neutron"
resolved_session: "2527feeb-d00a-426f-a3b0-ddccd2b0d4e7"
resolved_at: "2027-01-02"
resolution: "fixed"
resolution_note: "C59 and C69 pass; Forge import built"
---

# TICKET: "Import Forge Project" in Prompt Studio (deferred)

## What is missing

Acceptance criterion 24 of `workdocs/ai/specs/features/prompt-studio-dashboard-export/plan.md` (checks C59 and C69): import a project exported by Promptmetheus Forge.

## Why it was deferred

The export format is unknown and no sample file exists. The plan requires proving the format from a real export. The owner asked to leave it pending for the final round (2027-01-01).

## Where the requirement comes from

`workdocs/ai/analisys/assets/promptmetheus/docs/home-01.jpg`: the empty project screen offers to start "by importing a Forge project".

## What unblocks it

One export file from `forge.promptmetheus.com` with at least one prompt, one dataset and one variable. The web app asks to accept its terms of service before use.

## Done when

C59 and C69 pass. Until then the spec 6 gate reports these two checks as not passing, and the "Import Forge Project" button is not shown.

## Resolution

Built 2027-01-02. `plugins/prompt-studio/src/backend/services/forgeFile.ts` (`isForgeExport`,
`convertForgeProject`, `forgeHtmlToText`) converts a Forge export (Forge 0.18.0,
`info.exportVersion` 4) into the native project file, so `POST /prompt-studio/projects/:projectId/import`
keeps its limits and refusals (`400`, `404`, `413`, `422`), its whole-file validation, project
queue, rollback and new ids; what Prompt Studio cannot hold is returned in `result.notices`.
"Import Forge Project" sits beside "Import Project" in the project panel and the empty project
view.

Evidence: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-project-file.test.ts`
(26/26, including the two `[C59]` tests and C43–C58) and
`npx vitest run plugins/prompt-studio/tests/unit/forge-import.test.ts` (3/3);
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/project-settings/*.spec.ts'`
(7/7, including `[C69]`). Converter run once against the real sample: 3 prompts, 2 datasets,
8 items, 1 project variable and 4 prompt variables, 2 `datasetDescription` notices, converted
file accepted by `validateProjectFile`.
