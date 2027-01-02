# Prompt Studio 6: dashboard and export/import checks

Build: `npm --prefix harness-plugin-sdk run build`; `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npm run build:plugins`; `npx eslint src plugins harness-plugin-sdk desktop/server`; `npx eslint --quiet --config eslint.max-lines.js src plugins harness-plugin-sdk`
Run ps-export-unit: `npx vitest run plugins/prompt-studio/tests/unit/export.test.ts --reporter=verbose`
Run ps-dashboard: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-dashboard.test.ts --reporter=verbose`
Run ps-export: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-export.test.ts --reporter=verbose`
Run ps-project-file: `npx vitest run tests/integration/plugins/prompt-studio/prompt-studio-project-file.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/prompt-studio-dashboard-export/plan.md`

Each backend test title starts with its check id in brackets (`[C1] ...`); the proof line is that
mark, run with `--reporter=verbose`. The frontend runner takes only include globs, so those proofs
are judged by exit code. Backend tests boot the real server and speak HTTP to it; no route guard is
called by hand. The Promptmetheus captures are functional reference only (AD-206); no check
compares a screenshot. The Forge export format is proven from a real sample (Forge 0.18.0,
`exportVersion` 4; see `workdocs/ai/analisys/assets/promptmetheus/forge-export-format.md`).
72 checks in 6 slices · 2 one-way doors · 0 open.

## Checks

### S1 - dashboard

**C1** - `GET /prompt-studio/projects/:projectId/dashboard` answers `200` with the project's totals (input tokens, output tokens, spend per currency), `days`, `models`, `providers` and `latest`; an archived completion is counted and a deleted completion is in none of them (AC 5, AC 8)
Proof: run ps-dashboard | ✓ [C1]

**C2** - The dashboard counts completions grouped by model and grouped by provider (AC 3)
Proof: run ps-dashboard | ✓ [C2]

**C3** - The dashboard holds input tokens, output tokens and spend per local day for the last 30 local days; two completions on either side of local midnight fall in different days and one 31 days old is left out (AC 4)
Proof: run ps-dashboard | ✓ [C3]

**C4** - With completions in two currencies the dashboard answers one amount per currency and one day series per currency, and no amount adds the two currencies (AC 6)
Proof: run ps-dashboard | ✓ [C4]

**C5** - Completions with `priceKnown: false` are counted in the dashboard's count of completions not counted in spend and add nothing to spend (AC 7)
Proof: run ps-dashboard | ✓ [C5]

**C6** - The dashboard answers `404` for an unknown project id (Surface)
Proof: run ps-dashboard | ✓ [C6]

**C7** - The five new routes answer `401` with no session: dashboard, prompt export, completions export, project export and project import (Surface, authorization)
Proof: run ps-export | ✓ [C7]

**C8** - The five routes of C7 answer `403` to an admitted `limited` remote device (Surface, authorization)
Proof: run ps-export | ✓ [C8]

**C9** - Opening Prompt Studio on a project with no prompt selected shows its dashboard (AC 1)
Proof: `npm run test:frontend -- '../../../src/frontend/src/app/pages/prompt-studio/*.spec.ts'`

**C10** - A project with no prompt shows "New Prompt" and "Import Project" instead (AC 2)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dashboard/*.spec.ts'`

**C11** - The dashboard shows completions by model and completions by provider as two charts, each with a legend holding its counts (AC 3)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dashboard/*.spec.ts'`

**C12** - The dashboard shows input and output tokens per local day and spend per local day for the last 30 days (AC 4)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dashboard/*.spec.ts'`

**C13** - The dashboard shows total spend, total input tokens, total output tokens, the time of the latest completion and a "New Prompt" button (AC 5)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dashboard/*.spec.ts'`

**C14** - With costs in more than one currency the dashboard shows one amount and one series per currency (AC 6)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dashboard/*.spec.ts'`

**C15** - When some completions have no known price the dashboard says how many are not counted in spend (AC 7)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/dashboard/*.spec.ts'`

### S2 - export a prompt

**C16** - `GET /prompt-studio/prompts/:id/export?format=txt&variables=value` answers `200` with the composed system and user text with variable values inserted, and `variables=name` answers `200` with `{{name}}` left in place (AC 9)
Proof: run ps-export | ✓ [C16]

**C17** - The prompt export with `format=csv` answers `200` CSV holding the prompt messages and blocks, one row per message or block (AC 9)
Proof: run ps-export | ✓ [C17]

**C18** - The prompt export with `format=json` answers `200` JSON holding the messages, blocks, variants and latest texts (AC 9)
Proof: run ps-export | ✓ [C18]

**C19** - The prompt export with `format=xlsx` answers `200` an XLSX zip built as minimal sheet XML zipped with `fflate`: the sheet XML holds the rows, string cells are text cells and number cells are numeric cells (AC 9, door 2)
Proof: run ps-export-unit | ✓ [C19]

**C20** - The prompt export answers `400` and writes no file when `format` is missing or not `txt`, `csv`, `xlsx` or `json`, or when `variables` is not `value` or `name` (Surface)
Proof: run ps-export | ✓ [C20]

**C21** - The prompt export answers `404` for an unknown prompt id (Surface)
Proof: run ps-export | ✓ [C21]

**C22** - The xlsx prompt export answers `501` when `fflate` cannot be loaded, and the txt export of the same prompt answers `200` (Surface)
Proof: run ps-export | ✓ [C22]

**C23** - The prompt export `Content-Disposition` names the file `<prompt name with characters outside A-Za-z0-9._- replaced by ->-<YYYY-MM-DD>.<ext>` (AC 15)
Proof: run ps-export | ✓ [C23]

### S3 - export completions

**C24** - `GET /prompt-studio/prompts/:id/completions/export?format=csv` answers `200` CSV with the selected completions (AC 10)
Proof: run ps-export | ✓ [C24]

**C25** - The completions export with `format=json` answers `200` JSON with the selected completions (AC 10)
Proof: run ps-export | ✓ [C25]

**C26** - The completions export with `format=xlsx` answers `200` an XLSX zip written by the same minimal sheet XML writer zipped with `fflate` (AC 10, door 2)
Proof: run ps-export-unit | ✓ [C26]

**C27** - The completions export ignores `search`, `rating[]`, `ref` and `archived` unless "Apply search and filters" is requested, exporting every completion of the prompt without them (AC 10)
Proof: run ps-export | ✓ [C27]

**C28** - With "Apply search and filters" the `search` query keeps the completions whose output contains the text ignoring case, as the list of spec 4 does (AC 10)
Proof: run ps-export | ✓ [C28]

**C29** - With "Apply search and filters" the `rating[]` query keeps the completions with one of the given grades, as the list of spec 4 does (AC 10)
Proof: run ps-export | ✓ [C29]

**C30** - With "Apply search and filters" the `ref` query keeps the completions whose `refs` hold that variant or item, as the list of spec 4 does (AC 10)
Proof: run ps-export | ✓ [C30]

**C31** - With "Apply search and filters" the `archived` query selects archived or unarchived completions as the list of spec 4 does (AC 10)
Proof: run ps-export | ✓ [C31]

**C32** - "Include info" adds the completion info columns (id, created time, model, provider, duration, tokens and cost) and its absence omits them (AC 10)
Proof: run ps-export | ✓ [C32]

**C33** - "Include ratings" adds the rating column holding `great`, `good`, `neutral` or `bad` and its absence omits it (AC 10)
Proof: run ps-export | ✓ [C33]

**C34** - "Include model settings" adds the frozen parameters of each completion and its absence omits them (AC 10)
Proof: run ps-export | ✓ [C34]

**C35** - "Include prompts" adds the frozen sent system and user text of each completion and its absence omits it (AC 10)
Proof: run ps-export | ✓ [C35]

**C36** - `completionId` exports exactly that completion with the same options; an unknown id or one of another prompt answers `404` (AC 12)
Proof: run ps-export | ✓ [C36]

**C37** - The completions export answers `200` for 10000 selected completions and `413` with a message asking to filter for 10001 (AC 14)
Proof: run ps-export | ✓ [C37]

**C38** - The completions export answers `400` and writes no file when `format` is not `csv`, `xlsx` or `json`, or a filter value is invalid (Surface)
Proof: run ps-export | ✓ [C38]

**C39** - The completions export answers `404` for an unknown prompt id (Surface)
Proof: run ps-export | ✓ [C39]

**C40** - The xlsx completions export answers `501` when `fflate` cannot be loaded (Surface)
Proof: run ps-export | ✓ [C40]

**C41** - CSV and XLSX cells starting with `=`, `+`, `-`, `@`, a tab or a carriage return are written with a leading `'` so a spreadsheet reads them as text; a cell not starting with one is unchanged (AC 13)
Proof: run ps-export-unit | ✓ [C41]

**C42** - The completions export `Content-Disposition` names the file `<prompt name with characters outside A-Za-z0-9._- replaced by ->-completions-<YYYY-MM-DD>.<ext>` (AC 15)
Proof: run ps-export | ✓ [C42]

### S4 - project file: export and import

**C43** - `GET /prompt-studio/projects/:projectId/export` answers `200` JSON of the shape `{ format: "prompt-studio", version: 1, variables, datasets, prompts }`; each dataset carries its items and versions, and each prompt carries its blocks, variants, versions, texts and evaluators (AC 16, door 1)
Proof: run ps-project-file | ✓ [C43]

**C44** - The project export writes completions only when asked: without `completions=1` the file holds none, and with it the completions of the project keep their frozen `sent`, `fragments`, `variables`, `output` and `rating` (AC 16, door 1)
Proof: run ps-project-file | ✓ [C44]

**C45** - No project file holds a cost row, an API key, a token or a provider address (door 1)
Proof: run ps-project-file | ✓ [C45]

**C46** - The project export answers `413` when the file would pass 20 MB (20 * 1024 * 1024 bytes) and sends no partial file (Surface)
Proof: run ps-project-file | ✓ [C46]

**C47** - The project export answers `404` for an unknown project id (Surface)
Proof: run ps-project-file | ✓ [C47]

**C48** - The project export `Content-Disposition` names the file `<project name with characters outside A-Za-z0-9._- replaced by ->-<YYYY-MM-DD>.json` (AC 15)
Proof: run ps-project-file | ✓ [C48]

**C49** - `POST /prompt-studio/projects/:projectId/import` answers `201` and writes the file's datasets, prompts, variables and evaluators into the open project under ids different from every id in the file; imported prompts keep their blocks, variants, versions and texts (AC 17)
Proof: run ps-project-file | ✓ [C49]

**C50** - When a variable name of the file already exists in the project with another value the stored value is kept and the answer lists the kept name; with the same value no name is listed (AC 18)
Proof: run ps-project-file | ✓ [C50]

**C51** - The import answers `422` and writes nothing when the file is not `format: "prompt-studio"`, is not `version: 1`, or holds one invalid record; a valid record before the invalid one is also not written (AC 19)
Proof: run ps-project-file | ✓ [C51]

**C52** - The import answers `413` and writes nothing for a file over 20 MB (20 * 1024 * 1024 bytes) (AC 20)
Proof: run ps-project-file | ✓ [C52]

**C53** - The import answers `400` and writes nothing for a body that is not a JSON object (missing, malformed or an array) (Surface)
Proof: run ps-project-file | ✓ [C53]

**C54** - The import answers `404` for an unknown project id (Surface)
Proof: run ps-project-file | ✓ [C54]

**C55** - An imported prompt naming a provider and model that are not configured is stored with that `provider` and `model`, and `GET /prompt-studio/prompts/:id` answers with them until another is chosen (AC 21)
Proof: run ps-project-file | ✓ [C55]

**C56** - Imported completions keep their frozen `sent`, `fragments`, `variables`, `output` and `rating`, and `CostService` holds no cost row with an imported completion's id (AC 22)
Proof: run ps-project-file | ✓ [C56]

**C57** - An imported external evaluator is stored with `enabled: false` and its URL kept in its config (AC 23)
Proof: run ps-project-file | ✓ [C57]

**C58** - Two concurrent imports of the same project file both answer `201` and no imported id is shared between the two copies (Surface, concurrency)
Proof: run ps-project-file | ✓ [C58]

**C59** - "Import Forge Project" accepts a Forge export file and adds its prompts, datasets and variables to the open project under the rules of criteria 17 to 20: new ids, a kept variable listed, `422` for an invalid file and `413` over 20 MB (AC 24)
Proof: run ps-project-file | ✓ [C59]

### S5 - export and import dialogs

**C60** - "Export prompt" in Preview and in the completions menu opens the export prompt dialog asking "How to display variables?" with "Value" and "Name" and offering txt, csv, xlsx and json; submitting sends the chosen format and variables choice (AC 9)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/export-prompt/*.spec.ts'`

**C61** - "Export completions" opens the export completions dialog offering "Apply search and filters", "Include info", "Include ratings", "Include model settings", "Include prompts" and csv, xlsx and json, and sends the chosen flags (AC 10)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/export-completions/*.spec.ts'`

**C62** - With no search or filter active the export completions dialog says "No search or filters active..." and disables "Apply search and filters" (AC 11)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/export-completions/*.spec.ts'`

**C63** - The export action on a completion card and in its completion dialog opens the export completions dialog for that one completion and sends its `completionId` (AC 12)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/export-completions/*.spec.ts'`

**C64** - The project panel offers "Export project" and asks whether completions go in before downloading, sending `completions=1` only when confirmed (AC 16)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/project-settings/*.spec.ts'`

**C65** - The project panel and the empty project view offer "Import Project"; picking a project file submits it to the import route and shows the imported counts (AC 17)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/project-settings/*.spec.ts'`

**C66** - After an import the page lists the names of variables kept with their stored value (AC 18)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/project-settings/*.spec.ts'`

**C67** - An imported prompt whose provider and model are not configured shows the model as unavailable until another model is chosen (AC 21)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/model-bar/*.spec.ts'`

**C68** - An imported external evaluator is off in the evaluator list; turning it on first shows a confirmation showing its URL, and only confirming sends `enabled: true` (AC 23)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/evaluator-list/*.spec.ts'`

**C69** - "Import Forge Project" is offered beside "Import Project" and submits a Forge export file (AC 24)
Proof: `npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/project-settings/*.spec.ts'`

### S6 - also part of done

**C70** - Every new Prompt Studio text key exists in both `plugins/prompt-studio/src/ui/i18n/en.json` and `pt.json` with a non-empty value (Also part of done)
Proof: `npx vitest run tests/unit/structure/own-texts.test.ts`

**C71** - Every new component, panel, layout and tag keeps the plugin structure contract: component READMEs, en and pt texts, `theme.ts`, and no new entry in the pending table (Also part of done)
Proof: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/tags-held.test.ts`

**C72** - The READMEs of dashboard, export-prompt and export-completions exist, `harness-ui-components` names them, and `PARITY.md` records the dashboard and the export/import modules (Also part of done)
Proof: `test -s plugins/prompt-studio/src/ui/components/dashboard/README.md && test -s plugins/prompt-studio/src/ui/components/export-prompt/README.md && test -s plugins/prompt-studio/src/ui/components/export-completions/README.md && grep -q "export-prompt" workdocs/ai/skills/harness-ui-components/SKILL.md && grep -q "prompt-studio" PARITY.md`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /prompt-studio/projects/:projectId/dashboard` statuses (4) | 200 C1 · 401 C7 · 403 C8 · 404 C6 | - |
| `GET /prompt-studio/prompts/:id/export` statuses (6) | 200 C16 · 400 C20 · 401 C7 · 403 C8 · 404 C21 · 501 C22 | - |
| `GET /prompt-studio/prompts/:id/completions/export` statuses (7) | 200 C24 · 400 C38 · 401 C7 · 403 C8 · 404 C39 · 413 C37 · 501 C40 | - |
| `GET /prompt-studio/projects/:projectId/export` statuses (5) | 200 C43 · 401 C7 · 403 C8 · 404 C47 · 413 C46 | - |
| `POST /prompt-studio/projects/:projectId/import` statuses (7) | 201 C49 · 400 C53 · 401 C7 · 403 C8 · 404 C54 · 413 C52 · 422 C51 | - |
| door 1, project file members (13) | format C43 · version C43 · variables C43 · datasets C43 · prompts C43 · blocks C43 · variants C43 · versions C43 · evaluators C43 · completions only when asked C44 · no cost rows C45 · no keys or tokens C45 · no provider addresses C45 | - |
| door 2, XLSX writer (2) | sheet XML zipped with fflate C19 · strings and numbers C19 | - |
| formats using the XLSX writer (2) | prompt export C19 · completions export C26 | - |
| prompt export formats (4) | txt C16 · csv C17 · json C18 · xlsx C19 | - |
| prompt export variables display (2) | value C16 · name C16 | - |
| completions export formats (3) | csv C24 · json C25 · xlsx C26 | - |
| completions filters (4) | search C28 · rating C29 · ref C30 · archived C31 | - |
| completions include flags (5) | Apply search and filters C27 · Include info C32 · Include ratings C33 · Include model settings C34 · Include prompts C35 | - |
| formula injection prefixes (6) | `=` C41 · `+` C41 · `-` C41 · `@` C41 · tab C41 · carriage return C41 | - |
| file naming (3) | prompt export C23 · completions export C42 · project export C48 | - |
| dashboard splits (2) | by model C2 · by provider C2 | - |
| dashboard totals shown (5) | total spend C13 · total input tokens C13 · total output tokens C13 · latest completion time C13 · New Prompt button C13 | - |
| dashboard day series (2) | tokens per local day C3 · spend per local day C3 | - |
| dashboard empty state (2) | New Prompt C10 · Import Project C10 | - |
| import entities (3) | datasets C49 · prompts C49 · variables C49 | - |
| imported prompt parts (4) | blocks C49 · variants C49 · versions C49 · evaluators C49 | - |
| project file invalid causes (3) | not this format C51 · not version 1 C51 · one invalid record C51 | - |
| variable conflict (2) | keeps stored value C50 · lists kept names C50 | - |
| imported completion preservation (3) | frozen texts C56 · ratings C56 · no cost row C56 | - |
| unconfigured provider import (2) | stored provider and model C55 · shown unavailable until another chosen C67 | - |
| imported external evaluator (2) | stored off C57 · confirmation shows URL before on C68 | - |
| export prompt dialog controls (7) | question C60 · Value C60 · Name C60 · txt C60 · csv C60 · xlsx C60 · json C60 | - |
| export completions dialog controls (8) | Apply search and filters C61 · Include info C61 · Include ratings C61 · Include model settings C61 · Include prompts C61 · csv C61 · xlsx C61 · json C61 | - |
| export prompt entry points (2) | Preview C60 · completions menu C60 | - |
| single completion export entry points (2) | card C63 · dialog C63 | - |
| project export and import controls (3) | Export project C64 · completions question C64 · Import Project C65 | - |
| kept names shown after import (1) | listed C66 | - |
| Forge import (2) | action C69 · rules C59 | - |
| also part of done (3) | en and pt texts C70 · structure test C71 · docs and PARITY C72 | - |

## Swept

- validation: C20, C38, C41, C51, C52, C53
- failure modes: C22, C40, C46, C51, C52
- idempotency: n/a - import always writes a new copy under new ids by AC 17; there is no retry key
- authorization: C7, C8
- concurrency: C58
- data lifecycle: C44, C45, C56
- dependency failure: C22, C40
- state transitions: C51
- observability: n/a - no logging or metric is required; each failure is an HTTP status proven above

## Handoff

- **Settled mid-build:** none
**Dispatched:** claudep implementer ps-s6-build (Build, AC 24 left out: no Forge sample); independent Verifier (with real-app walk)
- **Boundary:** nothing closed
- **Abandoned:** none
- **Walked:** nothing yet; screens to be walked in the running app when the build runs
