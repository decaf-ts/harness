# REPORT — Group 4: Settings pages and global visual polish

**Base commit:** cf7d325230df8f697295a87bbe5ed4c188410364

Sources (never edited or moved by the implementer; the orchestrator's closing commit archives them):
- `workdocs/ai/artifacts/BUG-21-12-2026-05-settings-pages-show-raw-i18n-keys-and-ha.md`
- `workdocs/ai/artifacts/BUG-21-12-2026-06-global-visual-polish-primary-button-cont.md`
- context: `workdocs/ai/specs/features/workspace-settings-branding/` (in review; its files may change)

## Playbook
feature. Two frontend bugs touching the settings screen, the shared app stylesheet and the shell
header; no API contract, no persistence schema, browser-walk proofs.

## Trace
- Settings menu/main: `src/frontend/src/app/components/settings-menu/settings-menu.component.ts`
  builds `PLUGIN_SETTINGS` items, publishes menu items, and `loadMain` clears `PageService` then
  waits for the registry entry load (`:130-156`). `findPluginSettings` returns undefined for
  unknown keys (including `providers`) and `loadMain` returns silently; any load error clears the
  page silently. `MainComponent` (`src/frontend/src/app/components/main/main.component.ts/.html`)
  renders the model through `ngx-decaf-renderer` or the `main-loading` spinner when absent; the
  i18n keys `settings.notFound`, `settings.notFoundHint`, `settings.loadError`, `settings.retry`
  already exist in `en.json`/`pt.json` (both catalogues), unused.
- Workflow settings: `plugins/workflow/src/shared/models/WorkflowPreferences.ts:76,84,92,100`
  labels `restrictSubagentModels`, `checkpointContextPercent`, `checkpointTriggerTurns`,
  `checkpointRepeatTurns`; `en.json`/`pt.json` `harness.workflow.preferences` hold only `id`,
  `potetoDefault`, `budget`, `updatedAt`. The registry workflow entry (`plugin-settings.registry.ts:238-251`)
  loads `id`, `potetoDefault`, `budget`, `updatedAt` only and has no `save`. The server snapshot
  (`WorkflowPreferencesService.ts:157-177`) returns `{ potetoDefault, restrictSubagentModels,
  checkpoint: { contextPercent, triggerTurns, repeatTurns }, budget?, updatedAt }`; its
  `PUT /workflow/settings` accepts `{ potetoDefault?, budget?, restrictSubagentModels?, checkpoint? }`
  (`WorkflowSettingsController.ts:64-131`). The client type `HarnessWorkflowPreferences`
  (`harness-api.client.ts:393-397`) omits the four fields and has only `workflowPreferences()` GET.
- Providers: `HarnessProvidersPage` exists in `src/ui/harness/providers/harness-providers.page.ts`
  (exported from `@harness/ui`), `HarnessApiClient.aiProviders()` reads `GET /ai/providers`;
  no `providers` entry exists in `PLUGIN_SETTINGS`.
- Visual: dark `--dcf-harness-color-primary` = `oklch(0.9 0.002 250)`, `--dcf-harness-color-primary-contrast`
  = `oklch(0.21 0.002 250)` (`tokens.css:1110-1113`); `variables.css` maps `--dcf-color-primary` to
  the harness primary; the library solid button uses `bg-primary-500 text-white` (contrast failure
  in dark). Library switch uses `bg-primary-500 dark:bg-primary-400` + `dark:bg-gray-900` knob
  (`checkbox/theme.ts:134-148`); `global.scss:150-180` draws the box switch with
  `var(--color-primary)` + white knob. `MemorySettings.ts:155-160` `skillsCustomRoot` uses
  `ngx-decaf-crud-field` text among switchers; checkbox label `text-gray-700 dark:text-gray-300`
  differs from the input label styling (`global.scss:112-127`). Shell header mobile toggle
  `header.component.html:11` hardcodes `'menu.collapse'` (library i18n "Collapse sidebar") with no
  state binding; `agent.sidebar.collapse`/`agent.sidebar.expand` exist in `en.json`/`pt.json`.

## Decision
- Settings states: extend the `PageService` settings props with `state` (`loading` | `notFound` |
  `error`) plus `error`/`retry`; `SettingsMenuComponent.loadMain` publishes loading first, then the
  model, or the not-found/error state with a retry closure; `MainComponent` renders spinner,
  not-found or error with a Retry button using the existing `settings.*` keys; a `component` prop
  lets `loadMain('providers')` render the existing `HarnessProvidersPage` with `modelProviders` from
  `GET /ai/providers` and `providerManagement: false`; add `settings.menu.providers` to both
  catalogues.
- Workflow: extend `HarnessWorkflowPreferences` with `restrictSubagentModels` and `checkpoint`;
  add `HarnessApiClient.updateWorkflowPreferences(patch)` (`PUT /workflow/settings`); registry
  workflow `load` maps the four fields; add `save` mapping back to `restrictSubagentModels` and
  nested `checkpoint` (numbers), `potetoDefault`, `budget` (`null` when cleared); add the four
  label keys to `en.json`/`pt.json`.
- Visual: app-level `global.scss` token overrides for library primary solid buttons
  (`--dcf-harness-color-primary` fill / `--dcf-harness-color-primary-contrast` text), settings
  switch track/knob token pair and settings form label alignment; `ShellHeaderComponent` binds the
  menu toggle `aria-label` and `aria-expanded` to `NgxMenuService.collapsed()` using existing
  `agent.sidebar.collapse`/`agent.sidebar.expand` keys. No token values change; library untouched.

Flagged decisions:
- `DECISION FLAGGED FOR REVIEW: providers settings section renders the read-only provider catalogue through HarnessProvidersPage (providerManagement false) vs wiring full provider CRUD from the optional providers plugin — the plugin is disabled by default and not mounted in the app.`
- `DECISION FLAGGED FOR REVIEW: label alignment and switch/button colors fixed in tokenized global.scss app overrides vs editing library component themes — @decaf-ts/for-angular is read-only from this repository.`
- `DECISION FLAGGED FOR REVIEW: workflow budget cleared sends budget: null (server clearing semantics) vs empty string — matches WorkflowPreferencesPatch.`

## Throughput
- Blocking first steps: none external; re-read the workspace-settings-branding files first because
  that spec is in review and its files may still change.
- Independent workstreams: settings logic files (registry/menu/main/page service/api client/i18n)
  and visual files (`global.scss`, header component) are disjoint; one implementer keeps both
  consistent; one slice per bug.
- Smallest safe decomposition: one implementer, two slices (S1 settings, S2 visual), each ending in
  browser walks; no migration.

## Live scenario
Boot the worktree app on free ports with isolated `HARNESS__HOME`/`PERSISTENCE__ROOT` and the real
`custom` provider env loaded into the API process only (`node --env-file=/home/demerson/development/pdm/harness/.env.local`,
model `pdm`, never the mock, never print the key); stop processes by PID, restore
`environment.ts`. States: `/settings` menu order en/pt; `/settings/workflow` labels/values/save;
`/settings/providers` catalogue; `/settings/does-not-exist` not-found; injected 500 load error +
Retry; `/settings/memory` switch and Custom skill root label measures; login, home workspaces list
and `/settings/workspace` primary button contrast in light and `.dcf-palette-dark`; 390 px header
menu toggle aria-label/aria-expanded closed and open in en/pt.

## Baseline gates (planner checks at cf7d325)
- `npx tsc -p tsconfig.json --noEmit` -> exit 0 (lane3/lane4 baseline).
- `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` -> exit 2, 345 TS6059 only, 0 other.
- `npm run lint` crashes on missing `angular-eslint` (`BUG-20-12-2026-02`); scoped frontend lint
  crashes the same; `src/frontend` lint is not a gate in this group.
- Frontend Vitest is red at base (`BUG-17-12-2026-05`, `TICKET-20-12-2026-04`); browser walks are
  the proofs.

## Complexity
Score: 5/10. Two frontend bugs, settings state/registry/API small changes and stylesheet/header
fixes; no route/contract/schema change; browser-walk proofs.

## Regression test
not needed for new unit tests: the frontend test runner is paused at base
(`TICKET-20-12-2026-04`, `BUG-17-12-2026-05`), the settings UI has no runnable Jest path (registry
imports decorated plugin UI packages and Angular templates), and the checks are browser walks with
measured values plus the diff audit C11. Existing guards: `/settings/workflow` load/save through
the existing `PUT /workflow/settings` (`tests/integration/server/workflow-settings-regression.test.ts`
stays green), settings endpoints unchanged.

## Files to change

- src/frontend/src/app/pages/settings/plugin-settings.registry.ts
- src/frontend/src/app/components/settings-menu/settings-menu.component.ts
- src/frontend/src/app/components/main/main.component.ts
- src/frontend/src/app/components/main/main.component.html
- src/frontend/src/app/components/main/main.theme.ts
- src/frontend/src/app/services/page.service.ts
- src/frontend/src/app/services/harness-api.client.ts
- src/frontend/src/assets/i18n/en.json
- src/frontend/src/assets/i18n/pt.json
- src/frontend/src/global.scss
- src/frontend/src/app/components/shell/header/header.component.html
- src/frontend/src/app/components/shell/header/header.component.ts
- src/ui/harness/workspaces/harness-workspaces-list/theme.ts
- workdocs/ai/specs/features/group-4-settings-and-visual-polish/checks.md
- workdocs/ai/specs/features/group-4-settings-and-visual-polish/REPORT.md

Shared docs/state: if `workdocs/ai/design/DESIGN.md` needs a token/design note, update it and
record it as a flagged path; do not stage other groups' lines in shared files.

## Skills

- `workdocs/ai/skills/decaf-angular-consumer/SKILL.md`
- `workdocs/ai/skills/decaf-angular-component/SKILL.md`
- `workdocs/ai/skills/decaf-angular-styling/SKILL.md`
- `workdocs/ai/skills/decaf-angular-renderer/SKILL.md`
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md`
- `/home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/SKILL.md`
- Reviewer adds `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md`

## Tokens
- planner: not available

PLANNER: DONE
