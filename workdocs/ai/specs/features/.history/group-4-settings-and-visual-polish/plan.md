# Group 4 - Settings pages and global visual polish

**Approved**: 2026-12-21 - user: "usa spec lean" and "to indo dormir, segue sozinho até finalizar a fila inteira que combinamos" (team mode: plan review waived; verification is the team reviewer's)

## Problem

The settings pages and the shared control styling still show defects at base `cf7d325`:

- `/settings/workflow` renders raw i18n keys for four fields
  (`harness.workflow.preferences.restrictSubagentModels.label`,
  `...checkpointContextPercent.label`, `...checkpointTriggerTurns.label`,
  `...checkpointRepeatTurns.label`): `plugins/workflow/src/shared/models/WorkflowPreferences.ts:76,84,92,100`
  declares those keys, while `src/frontend/src/assets/i18n/en.json` and `pt.json`
  `harness.workflow.preferences` hold only `id`, `potetoDefault`, `budget`, `updatedAt`; the
  registry load (`src/frontend/src/app/pages/settings/plugin-settings.registry.ts:238-251`) maps
  only those four values too, and the getter returns `restrictSubagentModels` plus nested
  `checkpoint: { contextPercent, triggerTurns, repeatTurns }` from `GET /workflow/settings`
  (`plugins/workflow/src/backend/services/WorkflowPreferencesService.ts:157-177`) while no client
  save method exists (`harness-api.client.ts:1548-1551` reads only).
- `/settings/providers` and any unknown `/settings/<x>` show "Loading..." forever: `loadMain`
  returns silently when `findPluginSettings(key)` is undefined
  (`settings-menu.component.ts:131-135`) and clears the page on any load error (`:152-153`), and
  `MainComponent` renders only the spinner when `renderModel()` is absent
  (`main.component.html:35-49`). There is no `providers` entry in `PLUGIN_SETTINGS`, although the
  `HarnessProvidersPage` component and `GET /ai/providers` exist; the existing
  `settings.notFound`/`notFoundHint`/`loadError`/`retry` i18n keys are unused.
- Dark palette primary buttons (the library `DcfButtonComponent` solid primary used by Sign In
  and Update, plus Start Session) resolve `bg-primary-500`/`text-white`; in dark
  `--dcf-color-primary` is `oklch(0.9 0.002 250)` (pale grey) with white text
  (`src/ui/harness/styles/tokens.css:1110-1113`, `variables.css:78,104,324-325`,
  `/home/demerson/development/pdm/harness/angular-lib` library button theme:
  `bg-primary-500 text-white`), giving low contrast.
- Settings switches are hard to read: the library switch uses `bg-primary-500 dark:bg-primary-400`
  with `dark:bg-gray-900` knob (`checkbox/theme.ts:134-148`), so the on state in dark is a pale
  track with a dark knob; `src/frontend/src/global.scss:150-180` draws the box-switch with
  `var(--color-primary)` and a white knob, with no explicit token pair.
- The "Custom skill root" label is about 6 px off and dimmer than its sibling labels:
  `plugins/memory/src/shared/models/MemorySettings.ts:155-160` is a `ngx-decaf-crud-field`
  `type: "text"` field between `switcher: true` fields; the library checkbox label uses
  `text-gray-700 dark:text-gray-300` (`checkbox/theme.ts:103-108`) while the input label styling
  differs (`global.scss:112-127`).
- The shell header menu toggle (`src/frontend/src/app/components/shell/header/header.component.html:11`)
  hardcodes `aria-label` `menu.collapse` ("Collapse sidebar") even when the sidebar is closed at
  mobile width; the base header does not bind the label to the menu state.

Who pays: every user opening workflow settings, an unknown settings section or providers URL sees
raw keys or an endless spinner; settings controls and primary actions lose contrast in dark mode;
screen-reader users hear the wrong action on the mobile menu button.

When this ships, workflow settings show translated labels and persist all fields; a Providers
settings section renders the provider catalogue; unknown sections and load failures show not-found
or error states with Retry; primary buttons, switches and the skill-root label meet the tokenized
contrast/alignment rules in both palettes; and the mobile menu toggle announces Expand or Collapse
according to the sidebar state.

## Shape

This reuses the existing settings registry/menu/`PageService`/`MainComponent`, the existing
`HarnessProvidersPage`, `HarnessApiClient` (`aiProviders`, `settings`, `workflowPreferences`;
one new PUT helper), the existing `settings.notFound`/`loadError`/`retry` keys, the existing
`--dcf-harness-*` token pairs and the existing `ShellHeaderComponent`; no new component, route or
dependency is added (`HarnessProvidersPage` is reused through `NgComponentOutlet`).

1. settings route -> `SettingsMenuComponent` (exists) - resolves the registry entry, publishes a loading/not-found/error state or model through `PageService` (exists), and forwards workflow fields; `MainComponent` (exists) renders the model, the spinner, the not-found/error state with Retry, or `HarnessProvidersPage` (exists) for the `providers` entry
2. workflow load/save -> `HarnessApiClient` (exists) - `GET /workflow/settings` read and new `PUT /workflow/settings` patch; `SettingsMenuComponent` maps `restrictSubagentModels` and nested `checkpoint` to the four decorated fields on load and back on save
3. visual rules -> `global.scss` (exists) - app-level token overrides for library primary solid buttons, the settings switch track/knob and the settings form label alignment; `ShellHeaderComponent` (exists) - binds the header menu toggle `aria-label` and `aria-expanded` to the `NgxMenuService` open/closed state
4. out: every settings section shows a translated model, the Providers catalogue, the not-found state or the error+Retry state; tokenized buttons/switches/labels pass contrast measures; the mobile menu toggle reports the action it performs

```mermaid
sequenceDiagram
    participant Menu as SettingsMenuComponent
    participant Reg as PLUGIN_SETTINGS
    participant Page as PageService
    participant Main as MainComponent
    participant Providers as HarnessProvidersPage
    participant Api as HarnessApiClient
    participant Header as ShellHeaderComponent
    participant Css as global.scss
    Menu->>Reg: 1. findPluginSettings(key)
    Menu->>Page: 1. set state loading, model or notFound/error
    Page->>Main: 1. model, state, retry, component
    Main->>Providers: 1. providers entry renders catalogue
    Menu->>Api: 2. GET /workflow/settings and PUT /workflow/settings
    Api-->>Menu: 2. workflow snapshot or saved patch
    Header->>Header: 3. menu toggle aria-label from menu state
    Css->>Css: 3. token overrides for buttons, switches and labels
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | settings page state gains loading/notFound/error with retry; `providers` becomes a settings section backed by the existing provider catalogue; the header menu toggle label follows menu open/closed state |
| stored data | none - workflow fields already persist in the existing `WorkflowPreferences` row; no schema or backfill |
| readers | settings menu/main (all `/settings/*` routes), plugin Settings `WorkflowPreferences` form, `HarnessProvidersPage` catalogue in settings, library primary buttons (`Start Session`, `Sign In`, `Update`), settings switches and labels, shell header mobile menu toggle |

Data: none - no persisted entity, schema or contract change; the workflow settings route keeps its existing `GET`/`PUT /workflow/settings` contract.

## Surface

None - no HTTP route is added or changes signature; `GET`/`PUT /workflow/settings` and `GET /ai/providers` keep their existing contracts.

## Landing

None - no persisted schema, route contract, new dependency or new architecture pattern; all changes live in existing frontend components, the app stylesheet and existing token/i18n registries.

- Nothing else in this change is hard to reverse

## Criteria

### S1: Settings workflow fields, Providers section and not-found/error states (P1)

Every settings section resolves to a translated form, the Providers catalogue, a not-found state or an error+Retry state; workflow fields load and save.

**Acceptance Criteria**

1. WHEN a user opens `/settings/workflow` THEN the system SHALL render translated labels for all workflow preference fields including `restrictSubagentModels`, `checkpointContextPercent`, `checkpointTriggerTurns` and `checkpointRepeatTurns` in `en` and `pt` with no raw `harness.workflow.preferences.*` key in the DOM.
2. WHEN `/settings/workflow` loads THEN the form SHALL display `restrictSubagentModels` and the three checkpoint values read from `GET /workflow/settings` (`restrictSubagentModels`, `checkpoint.contextPercent`, `checkpoint.triggerTurns`, `checkpoint.repeatTurns`).
3. WHEN a user changes any workflow preference field and saves THEN the client SHALL `PUT /workflow/settings` with `restrictSubagentModels` (boolean) and `checkpoint: { contextPercent, triggerTurns, repeatTurns }` (numbers) plus the existing `potetoDefault`/`budget` fields, and reopening the page SHALL show the saved values.
4. WHEN a user opens `/settings/providers` THEN the system SHALL render a Providers settings section showing the provider catalogue from `GET /ai/providers` through the existing `HarnessProvidersPage`, and the settings menu SHALL list Workspace, Branding and Providers before the plugin entries with translated labels.
5. WHEN a user opens an unknown `/settings/<x>` THEN the system SHALL show the translated not-found state (`settings.notFound` and `settings.notFoundHint`) and SHALL NOT show the loading spinner.
6. IF a settings load request fails THEN the system SHALL show the translated error state (`settings.loadError`) with a Retry button (`settings.retry`) that re-runs the load; WHILE the request is pending the system SHALL show the loading spinner.

### S2: Tokenized visual polish and state-bound sidebar aria-label (P1)

Primary buttons, switches and the skill-root label pass contrast/alignment rules in both palettes, and the mobile menu toggle names the action it performs.

**Acceptance Criteria**

7. WHILE the palette is light or `.dcf-palette-dark`, the solid primary Start Session, Sign In and Update buttons SHALL paint `--dcf-harness-color-primary` as background with `--dcf-harness-color-primary-contrast` text and measured contrast at least 4.5:1.
8. WHILE the palette is light or `.dcf-palette-dark`, settings switches SHALL paint the track and knob with `--dcf-harness-*` tokens and the knob-to-track non-text contrast SHALL be at least 3:1 in both on and off states.
9. WHEN the settings form renders in light or `.dcf-palette-dark`, the "Custom skill root" label SHALL align with its sibling switcher labels within 1 px (left inset and text baseline) and use the same text colour with contrast at least 4.5:1 in both palettes.
10. WHEN the shell header menu toggle renders at narrow width while the sidebar is closed THEN its accessible name SHALL be the translated "Expand sidebar" (pt equivalent) with `aria-expanded="false"`; after opening the sidebar the same control SHALL read the translated "Collapse sidebar" (pt equivalent) with `aria-expanded="true"`.
11. The new visual rules SHALL use Tailwind token utilities and `var(--dcf-harness-*)` values with dark pairs and SHALL introduce no hex/rgb literal, no `style` attribute and no edit to `@decaf-ts/for-angular` library sources.

## Out of scope

| Excluded | Why |
| --- | --- |
| provider CRUD management on `/settings/providers` | the providers plugin manages custom providers and is disabled by default; the settings section shows the existing catalogue through `HarnessProvidersPage` |
| new workflow settings API or schema | `GET`/`PUT /workflow/settings` already supports all fields and routes them to their owning services |
| redesigning tokens or the palette | the existing `--dcf-harness-*` primary pair and text tokens satisfy the contrast and remain unchanged |
| the other settings pages' content or the general settings model | not named by the two bugs; unchanged |
| library (`@decaf-ts/for-angular`) source changes | read-only; fixes stay in `src/frontend` styles/components |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| providers settings section | a `providers` entry reusing `HarnessProvidersPage` with the catalogue from `GET /ai/providers` (`providerManagement` false) | reuse the existing page component; the providers plugin is optional and not mounted in the app | n |
| workflow budget save | keep the current string value, sending `budget: null` when the field is cleared | matches `WorkflowPreferencesPatch` `budget: null` clearing semantics | n |
| menu toggle labels | reuse `agent.sidebar.collapse`/`agent.sidebar.expand` from both catalogues and bind `aria-expanded` to the menu state | existing translated keys with exact Expand/Collapse sidebar wording | n |
| label alignment fix location | scoped `global.scss` rules matching the settings form rows, no library edit | `global.scss` already carries the settings form row overrides | n |
| tooltip/shortcut copy on workflow labels | use plain translated labels from the existing model keys | no new copy requested beyond the four missing labels | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the tickets and the existing settings design.

## Skills

- `workdocs/ai/skills/decaf-angular-consumer/SKILL.md` - frontend consumer rules for settings menu/main, API client and header component.
- `workdocs/ai/skills/decaf-angular-component/SKILL.md` - touched components keep `theme.ts` class maps and the component contract.
- `workdocs/ai/skills/decaf-angular-styling/SKILL.md` - tokenized button/switch/label styling, Tailwind utilities, dark palette pairs.
- `workdocs/ai/skills/decaf-angular-renderer/SKILL.md` - decorated settings models rendered through the model renderer (`WorkflowPreferences`, `WorkspacePreferencesSettings`-style forms).
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md` - test rules; frontend Vitest is red at base, proofs are browser walks.
- `/home/demerson/development/saaskit/utils/ai/skills/typescript/SKILL.md` - API client and settings TypeScript types.
- `/home/demerson/development/saaskit/utils/ai/skills/skt-code-documenter/SKILL.md` - JSDoc/TSDoc updates for touched symbols.
- `/home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/SKILL.md` - accessible names, focus, contrast checks.
- `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md` - reviewer method.

## Sources

- `workdocs/ai/artifacts/BUG-21-12-2026-05-settings-pages-show-raw-i18n-keys-and-ha.md` - settings raw keys, loading hang, menu/providers symptoms
- `workdocs/ai/artifacts/BUG-21-12-2026-06-global-visual-polish-primary-button-cont.md` - primary button, toggle, label offset and sidebar aria-label symptoms
- `workdocs/ai/specs/features/workspace-settings-branding/plan.md`, `REPORT.md` - settings menu/registry/theme state in review; its files may still change
- `workdocs/ai/specs/features/.history/chat-screen-adjustments/REPORT.md` - delivered workspace chat footer/panel baseline
