# Prompt Studio 6 of 7: dashboard and export/import

**Approved**: 2026-12-31 - user: "Ajuste isso no plano e tá aprovado."

## Problem

A person cannot see how much a project has spent or generated, nor take a prompt, its answers or a
whole project out of the harness.

After this spec each project has a dashboard, and prompts, completions and projects are downloaded,
and a project file is loaded back.

## Shape

This reuses the stored completions, the charts of `@decaf-ts/for-angular/charts` and `fflate` to write XLSX.
`fflate` is a dev and optional peer dependency of the root (`package.json:307`, `:325`), is in the packed
desktop server (`desktop/server/package-lock.json`) and is loaded on demand with a `501` when absent
(`src/backend/core/session/export.ts:31-41`); the plugin declares it an optional peer and does the same. Totals and file contents are built in the service and
tested from `tests/`.

1. Dashboard open -> `PromptStudioController` (exists) - project id.
2. `PromptStudioService` (exists) - sums the project's completions by local day, model and provider.
3. Export -> `PromptExportService` (new) - builds TXT, CSV, XLSX or JSON from the same rows the list shows.
4. Import -> `PromptExportService` - validates the whole file, then writes it under new ids.

```mermaid
flowchart LR
    C[1. PromptStudioController] --> S[2. PromptStudioService]
    C --> X[3. PromptExportService]
    C --> I[4. PromptExportService import]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | none |
| stored data | nothing to migrate |
| readers | the empty project view and Preview gain actions |

```mermaid
erDiagram
    Project ||--o{ PromptStudioCompletion : "is summed"
```

New: nothing - read only, except import, which creates rows of spec 1.

**Components** (first built here; `new`, `extend` what exists or `compose` from what exists)

| Component | Class | Folder | Base |
| --- | --- | --- | --- |
| Dashboard | compose | `plugins/prompt-studio/src/ui/components/dashboard/` | `@decaf-ts/for-angular/charts` `angular-lib/charts/README.md`; analog `plugins/usage/src/ui/components/screens/` |
| Export prompt | compose | `plugins/prompt-studio/src/ui/components/export-prompt/` | `ngx-decaf-harness-modal` `plugins/core/src/ui/components/harness-modal/harness-modal.component.ts`, `ngx-decaf-button` `angular-lib/lib/components/button/README.md` |
| Export completions | compose | `plugins/prompt-studio/src/ui/components/export-completions/` | `ngx-decaf-harness-modal` `plugins/core/src/ui/components/harness-modal/harness-modal.component.ts` |

Uses, built earlier: side menu (spec 1), preview and project settings (spec 2).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /prompt-studio/projects/:projectId/dashboard` | - | totals, days, models, providers, latest | `200`, `401`, `403`, `404` | signed in; else `401`, limited device `403` |
| `GET /prompt-studio/prompts/:id/export` | `format`, `variables` | file | `200`, `400`, `401`, `403`, `404`, `501` | signed in; else `401`, `403` |
| `GET /prompt-studio/prompts/:id/completions/export` | `format`, filters, include flags, `completionId?` | file | `200`, `400`, `401`, `403`, `404`, `413`, `501` | signed in; else `401`, `403` |
| `GET /prompt-studio/projects/:projectId/export` | - | project file | `200`, `401`, `403`, `404`, `413` | signed in; else `401`, `403` |
| `POST /prompt-studio/projects/:projectId/import` | project file | counts | `201`, `400`, `401`, `403`, `404`, `413`, `422` | signed in; else `401`, `403` |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Project file | JSON `{ format: "prompt-studio", version: 1, variables, datasets[], prompts[] }` with blocks, variants, versions and evaluators; completions only when asked, never cost rows, keys or provider addresses | the reference's project format: not available to us |
| 2. XLSX writer | minimal sheet XML zipped with `fflate`, strings only and numbers | a spreadsheet library: a new dependency for one flat table |

- Nothing else in this change is hard to reverse

## Criteria

### S1: dashboard (P1)

A person sees the project's use at a glance.

**Acceptance Criteria**

1. WHEN a person opens a project in Prompt Studio with no prompt selected THEN the system SHALL show its dashboard
2. WHEN the project has no prompt THEN the system SHALL show "New Prompt" and "Import Project" instead
3. The system SHALL show the number of completions split by model and by provider, each as a chart with a legend holding the counts
4. The system SHALL show input and output tokens per local day and spend per local day for the last 30 days
5. The system SHALL show total spend, total input tokens, total output tokens, the time of the latest completion and a "New Prompt" button
6. WHEN costs hold more than one currency THEN the system SHALL show one amount and one series per currency and add none together
7. WHEN some completions have no known price THEN the system SHALL say how many are not counted in the spend
8. The system SHALL count archived completions and not deleted ones

### S2: export (P1)

A person takes text out.

**Acceptance Criteria**

9. WHEN a person chooses "Export prompt" from Preview or the completions menu THEN the system SHALL ask "How to display variables?" with "Value" or "Name" and offer txt, csv, xlsx and json
10. WHEN a person chooses "Export completions" THEN the system SHALL offer "Apply search and filters", "Include info", "Include ratings", "Include model settings", "Include prompts" and csv, xlsx and json
11. WHEN no search or filter is active THEN the system SHALL say "No search or filters active..." and disable "Apply search and filters"
12. WHEN a person exports one completion from its card or dialog THEN the system SHALL offer the same options for that one row
13. WHEN a CSV or XLSX cell starts with `=`, `+`, `-`, `@`, a tab or a carriage return THEN the system SHALL write it so that a spreadsheet reads it as text
14. IF an export would pass 10000 completions THEN the system SHALL answer `413` and ask to filter
15. The system SHALL name each file after the prompt or project and the date, with safe characters only

### S3: project export and import (P2)

A project moves between installations.

**Acceptance Criteria**

16. WHEN a person chooses "Export project" in the project panel THEN the system SHALL download the project file, asking whether completions go in
17. WHEN a person imports a project file THEN the system SHALL add its datasets, prompts and variables to the open project under new ids
18. IF a variable name already exists with another value THEN the system SHALL keep the stored one and list the names it kept
19. IF the file is not this format or version, or one record is invalid THEN the system SHALL answer `422` and write nothing
20. IF the file is over 20 MB THEN the system SHALL answer `413`
21. WHEN an imported prompt names a provider that is not configured THEN the system SHALL import it and show the model as unavailable until one is chosen
22. WHEN an imported file carries completions THEN the system SHALL keep their frozen texts and ratings and count no cost row for them
23. WHEN an imported project holds an external evaluator THEN the system SHALL import it turned off and ask confirmation, showing the URL, before it is turned on
24. WHEN a person chooses "Import Forge Project" and gives a Forge export file THEN the system SHALL add its prompts, datasets and variables to a project, under the rules of criteria 17 to 20
    - format proven from a real sample (Forge 0.18.0, `exportVersion` 4): `workdocs/ai/analisys/assets/promptmetheus/forge-export-format.md`

## Out of scope

| Excluded | Why |
| --- | --- |
| "Watch Demo", "Browse Docs", "Join Community", "Send Feedback" cards | the reference's own marketing |
| importing a Promptmetheus project file | format not available |
| account page totals across projects | the harness Usage page already totals cost |
| deploying a prompt as an API | the reference only plans it |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| dashboard scope | one project | the reference draws it under the project switcher | n |
| spend source | the cost stored on each completion; judge calls are shown only in the harness Usage page | one owner of the number per screen | n |
| completions in project file | off by default | they are large and may hold private data | n |

**Open questions:**
- none (the Forge export sample arrived 2027-01-02; criterion 24 built as AC 24).

## Differences from the source

None - the captures are functional reference only (AD-206).

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` | routes |
| `harness-ui-components` | dashboard and dialogs |
| `harness-ui` | modal, menu |
| `decaf-angular` | entry point, charts |
| `decaf-angular-component` | component structure |
| `dataviz` | chart forms and colours |
| `decaf-angular-testing` | component specs |
| `security-check` | import validation and formula injection |

## Sources

- `workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md` - binding - owner decisions
- `workdocs/ai/analisys/assets/promptmetheus/` (`archery/20`, `32`, `40`; `docs/dashboard-01`, `completions-06`, `prompts-04`, `home-01`; `video/001`, `067`) - functional reference (AD-206)
