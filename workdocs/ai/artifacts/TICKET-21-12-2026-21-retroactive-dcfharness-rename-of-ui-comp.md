---
author: claude/opus-5.5
session: harness organisation analysis, 2026-12-21
date: 2026-12-21
---

# Retroactive `DcfHarness` rename of UI component classes

## Context

Found on 2026-12-21 while auditing component naming for the plugin-owned UI
packaging analysis
(`workdocs/ai/analisys/ANALYSIS-21-12-2026-plugin-owned-ui-packaging.md`,
`workdocs/ai/reports/REPORT-21-12-2026-component-contract-audit.md`). The owner
set the naming rule for new classes (prefix `DcfHarness`, suffix by Angular
type), recorded in `workdocs/ai/skills/harness-ui-components/SKILL.md`
("Naming"), and deferred the rename of existing classes.

## What is missing

67 of the 120 component classes under `src/ui/**` and `plugins/*/src/ui/**` do
not follow the rule:

- 41 `Harness*` (for example `HarnessBoardPage`, `HarnessRailComponent`).
- 16 `Genui*` (`GenuiMapComponent`, ...).
- 4 `AtFile*` (`AtFilePickerComponent`, ...).
- `TerminalComponent`, `SlotOutletComponent`, `OpenWithButtonComponent`,
  `BrowserPanelComponent`, `GraphCanvas`, `RunGraphMini`.

15 of them also lack the type suffix: `HarnessBoardPage`,
`HarnessProjectSettings`, `HarnessProjectsPage`, `HarnessBlockPalette`,
`HarnessWorkflowCanvas`, `HarnessBlockInspector`, `HarnessWorkspacesPage`,
`HarnessWorkspaceSessionsList`, `HarnessWorkspaceFilesTab`,
`HarnessWorkspacesList`, `RunGraphMini`, `GraphCanvas`, `HarnessAgentLibrary`,
`HarnessAgentTestBench`, `HarnessAgentEditor`.

The 53 `DcfChat*`/`DcfAgent*` classes already comply and are out of scope.

Today the old names stand; nothing is blocked inside the harness. The rename is
blocked only by timing: these classes are public API, and once the UI is served
to external consumers (Alfred) a rename breaks their imports. Do it before the
first external release of the UI entries, ideally together with the move to
`plugins/<id>/src/ui`.

## Suggested start

- Target names: `DcfHarness<Name><Type>`, dropping a leading `Harness` to avoid
  `DcfHarnessHarness*` (`HarnessBoardPage` -> `DcfHarnessBoardPageComponent`,
  `GenuiMapComponent` -> `DcfHarnessGenuiMapComponent`).
- Keep file names and selectors unchanged (`ngx-decaf-harness-*`).
- Mechanical rename with a TS-aware tool (ts-morph or the language service),
  covering `public-api.ts` barrels, `src/frontend` registrations, route models
  (`static ngxProviders`), specs and stories.
- Regenerate the list with
  `node workdocs/ai/reports/scripts/component-naming-audit.mjs` from the repository root.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
