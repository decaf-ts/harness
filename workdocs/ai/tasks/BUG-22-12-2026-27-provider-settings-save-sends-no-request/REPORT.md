# BUG-22-12-2026-27 saving provider settings on /settings/providers sends no request

**Base commit:** `b9358be~1` (task tree; test commit `56181f6`, fix commits `c878afb` and `cd02144`)

## Playbook

bug-fix (`skt-teams/references/playbooks/bug-fix.md`). One session did the planner and implementer
steps.

## Hypotheses

- **H1 (the registry mounts `HarnessProvidersPage` with inputs only): confirmed.** The settings
  `providers` entry publishes `component: HarnessProvidersPage` with `componentInputs`
  (`modelProviders`, `providerManagement: false`) and `MainComponent` renders it through
  `NgComponentOutlet` with `[ngComponentOutletInputs]` only (`main.component.html:52-55`). The
  page's `(settingsSave)` output has no subscriber, so `saveSettings()` emits and the value is
  dropped (`Number of calls: 0` in the before test).
- **H2 (the provider page never emits on submit): dropped.** The same spec/test renders the form
  and the native submit reaches `HarnessProvidersPage.saveSettings()`; the emitted event is
  observable when a listener is attached (page spec), but no host listens in the app.
- **H3 (the API client can already save provider settings): dropped.** `HarnessApiClient` had
  `aiProviders`, `providerDefault` and `setProviderDefault` but no method for the existing
  `PUT /providers/:id/settings` route (`ProvidersController.saveSettings`), so the wiring also
  needed that client method.

## Decision

Fix the missing host wiring in the app shell, keeping `HarnessProvidersPage` presentational and
unchanged:

1. Add `HarnessApiClient.saveProviderSettings(providerId, values)` calling
   `PUT /providers/:id/settings` with `{ providerId, values }` (matches
   `ProvidersController.saveSettings` and the legacy `HarnessUiApi.saveProviderSettings`).
2. Add `ProvidersSettingsComponent` (app shell) that renders `HarnessProvidersPage` with the
   loaded inputs, handles `(settingsSave)`: calls `saveProviderSettings` within the settings
   request bound, re-reads `aiProviders()` to refresh the catalogue, and shows the existing
   `main.settingsSavedToast` / `main.settingsSaveError` toasts; keeps the catalogue on failure.
3. Point the `providers` registry entry at the wrapper so `MainComponent` keeps its generic
   component-backed rendering path.

## Files

- `src/frontend/src/app/services/harness-api.client.ts` — add `saveProviderSettings`.
- `src/frontend/src/app/pages/settings/providers-settings.component.ts` — new host wrapper.
- `src/frontend/src/app/pages/settings/providers-settings.component.html` — wrapper template.
- `src/frontend/src/app/pages/settings/providers-settings.component.spec.ts` — wrapper save
  success/error specs.
- `src/frontend/src/app/pages/settings/plugin-settings.registry.ts` — `providers` entry uses the
  wrapper host.
- `src/frontend/src/app/components/main/main.component.spec.ts` — failing integration test
  (`56181f6`).

## Regression test

required: `src/frontend/src/app/components/main/main.component.spec.ts` added
`providers settings › sends the entered settings to the providers endpoint when the form is
saved` in `56181f6`; it fails before the fix (`Number of calls: 0`) and passes at the fix. The
wrapper's own success/error paths are covered in `providers-settings.component.spec.ts`.

## Complexity

- Score: 4
- Justification: five app-shell frontend files (one new component + spec + client method +
  registry wiring + integration test); no API/server change; one new host component; risk is
  limited to the providers settings section.

## Resolution

- `56181f6` `DECAF-895 test(settings): reproduce provider settings save sending no request` —
  failing integration test on the existing settings host.
- `c878afb` `DECAF-895 fix(settings): send provider settings saves to the providers endpoint` —
  `HarnessApiClient.saveProviderSettings`.
- `cd02144` `DECAF-895 fix(settings): wire the providers settings section to the API` —
  wrapper host, template, wrapper spec and registry wiring.

## Proof

Before (`evidence/before-provider-save.txt`):

```
× harness-client src/app/components/main/main.component.spec.ts > settings form save > providers settings > sends the entered settings to the providers endpoint when the form is saved
  → expected "vi.fn()" to be called with arguments: [ 'openai', …(1) ]
Number of calls: 0
Test Files  1 failed (1)
     Tests  1 failed | 26 passed (27)
```

After (`evidence/after-provider-save.txt`, two spec files):

```
✓ ... providers settings > sends the entered settings to the providers endpoint when the form is saved
✓ ProvidersSettingsComponent > sends the submitted settings, refreshes the catalogue and reports success
✓ ProvidersSettingsComponent > reports the save error and keeps the catalogue when the request fails
Test Files  2 passed (2)
     Tests  29 passed (29)
```

Frontend typecheck (`tsconfig.app.json`, `tsconfig.spec.json`) in scratch: exit 0 both. ESLint on
the changed files: `No issues found` (the harness API client is matched by the ESLint ignore
pattern and reports only the ignored-file warning).

## Documented symbols

`HarnessApiClient.saveProviderSettings`, `ProvidersSettingsComponent`,
`ProvidersSettingsComponent.handleSettingsSave`, `ProvidersSettingsComponent.providers`,
`ProvidersSettingsComponent.modelProviders`, `ProvidersSettingsComponent.providerManagement`
(JSDoc/TSDoc added with the new code; registry module header unchanged, already describes
component-backed sections).

## Flagged decisions

DECISION FLAGGED FOR REVIEW: wire only `settingsSave` vs wiring every output of
`HarnessProvidersPage` (`addProvider`, `importConfig`, provider CRUD outputs) — the settings page
mounts the read-only catalogue (`providerManagement=false`, prior group-4 decision) and has no
add/import/CRUD flow; the other outputs are not reachable with the management surface hidden.
Their absence of a host flow is recorded in the bug file; adding those flows is a feature.

DECISION FLAGGED FOR REVIEW: save through `PUT /providers/:id/settings` (providers plugin route)
vs storing provider settings in the generic settings document — the providers plugin is the
owner of provider overrides and exposes this route; when the plugin is disabled the request
answers 404 and the wrapper shows the error toast instead of silently dropping the save.

DECISION FLAGGED FOR REVIEW: the wrapper imports `withinLimit` from the settings menu component
to bound the save request like model saves vs leaving the request unbounded — reuses the existing
30 s settings bound and keeps timeout error handling identical.

## Fix round 1 — REVIEW-26-27-04 findings

Review file `workdocs/ai/tasks/REVIEW-26-27-04.md`, section BUG-27: CHANGES REQUESTED with two
refusing findings and one note. Committed here as required.

### Finding 1 — built-in provider save answers 404 (blocker)

Confirmed the 404 mechanism: the catalogue form is for the built-in `openai` descriptor from
`GET /ai/providers`, while `PUT /providers/:id/settings` accepts only user-managed rows
(`ProvidersService.saveSettings` -> `update` -> `requireRow`); built-in ids are rejected by
`POST /providers` (`RESERVED_PROVIDER_IDS`). Searched every existing API for a caller that
persists built-in provider settings: `PUT /settings` stores arbitrary document values but no
server/core/plugin consumer applies an `llm` or provider-settings group to built-in providers (LLM
config is env-driven, and secret fields must not land in the settings document); `GET /ai/providers`
is read-only descriptor metadata; `/plugins/:id/config` is plugin configuration. No existing API
persists built-in provider settings. Recorded the missing API in the bug file and applied the
required fallback: the settings page renders non-custom providers' settings read-only with the
translated `harness.ai.providers.settingsReadOnly` note and no Save action. User-managed provider
ids from `GET /providers` stay editable and save through `PUT /providers/:id/settings` (host loads
`editableProviderIds` from `api.listCustomProviders()`).

### Finding 2 — one save at a time with a pending state (major)

`ProvidersSettingsComponent` now guards `handleSettingsSave` with a `saving` signal (a second
submit while pending is ignored), sets `aria-busy` on the host, passes `settingsSaving` to the
page, and releases in `finally` on success, error and the existing 30 s `withinLimit` bound.
`HarnessProvidersPage` disables the Save button and shows `ngx-decaf-spinner` with the
`harness.ai.providers.saving` label while `settingsSaving` is true; the fields stay editable.

### Note — dead Import config / Add provider buttons

Both actions now render only when `providerManagement()` is true; the settings page mounts the
catalogue with `providerManagement: false`, so they are hidden there (page spec updated: emits
with management on, hidden with management off).

### Files changed in round 1

- `src/ui/harness/providers/harness-providers.page.ts`, `.html` — `settingsEditableIds` and
  `settingsSaving` inputs, read-only note/disabled fields/no Save for non-editable providers,
  pending Save button with spinner and loading label, management actions gated by
  `providerManagement`; JSDoc updated.
- `src/ui/harness/providers/harness-providers.page.spec.ts` — failing tests first (read-only
  note/no Save, pending disabled Save + spinner + editable fields, hidden actions) and import test
  moved to `providerManagement: true`.
- `src/frontend/src/app/pages/settings/providers-settings.component.ts`, `.html`, `.spec.ts` —
  `editableProviderIds` input (default `[]`), `saving` signal one-save guard, aria-busy, pending
  release on success/failure/30 s limit, built-in read-only test; JSDoc updated.
- `src/frontend/src/app/pages/settings/plugin-settings.registry.ts` — `providers` load supplies
  `editableProviderIds` from `listCustomProviders()` (empty on plugin-disabled 404).
- `src/frontend/src/app/components/main/main.component.spec.ts` — integration tests for
  built-in read-only + hidden management buttons and a user-managed provider save with pending
  state and one-save limit.
- `src/frontend/src/assets/i18n/en.json`, `pt.json` — `harness.ai.providers.settingsReadOnly` and
  `harness.ai.providers.saving`.
- `workdocs/ai/artifacts/BUG-22-12-2026-27-provider-settings-save-sends-no-request.md` — missing
  API recorded.

### Commits

- `7fc81b7` `DECAF-895 test(settings): reproduce built-in provider read-only settings and save pending state`
  — failing tests first (`before-round1.txt`: 3 files failed, 9 tests failed | 49 passed).
- `a572e6e` `DECAF-895 fix(settings): render built-in provider settings read-only and gate provider saves`
  — implementation + translations (`after-round1.txt`: 4 files passed, 68 tests passed).

### Proof

Before (`evidence/before-round1.txt`):

```
FAIL ../ui/harness/providers/harness-providers.page.spec.ts > renders non-editable provider settings read-only with a note and no save action
FAIL ../ui/harness/providers/harness-providers.page.spec.ts > disables Save with a loader while settingsSaving and keeps the fields editable
FAIL ../ui/harness/providers/harness-providers.page.spec.ts > hides Import config and Add provider while provider management is off
FAIL src/app/components/main/main.component.spec.ts > providers settings > renders a built-in provider settings form read-only and hides the dead management buttons
FAIL src/app/components/main/main.component.spec.ts > providers settings > saves a user-managed provider once at a time and releases the pending state
FAIL src/app/pages/settings/providers-settings.component.spec.ts > renders a built-in provider settings form read-only without calling the API
FAIL ... > sends one save at a time with a pending state and keeps the fields editable
FAIL ... > releases the pending state and reports the error when the save fails
FAIL ... > releases the pending state when the save passes the 30 s limit
Test Files  3 failed (3)
     Tests  9 failed | 49 passed (58)
```

After (`evidence/after-round1.txt`, including the page i18n spec):

```
Test Files  4 passed (4)
     Tests  68 passed (68)
```

Gates: frontend app typecheck exit 0; frontend spec typecheck exit 0; ESLint on the changed
`src/ui` files `No issues found` (frontend app files are ignored by the root ESLint config and
report only the ignored-file warning).

### Documented symbols (round 1)

`HarnessProvidersPage.settingsEditableIds`, `HarnessProvidersPage.settingsSaving`,
`HarnessProvidersPage.providerSettingsEditable`, `HarnessProvidersPage.saveSettings`,
`ProvidersSettingsComponent.editableProviderIds`, `ProvidersSettingsComponent.saving`,
`ProvidersSettingsComponent.handleSettingsSave`; the page class JSDoc and wrapper module JSDoc
were updated for the new inputs and read-only/pending behaviour.

### Flagged decisions (round 1)

DECISION FLAGGED FOR REVIEW: built-in provider settings render read-only with a note (no Save)
vs persisting them in the generic settings document — no server/core/providers-backend consumer
applies such a group to built-in providers and it would store secret fields in the settings
document; the missing API is recorded in the bug file and the out-of-scope backend was not
touched.

DECISION FLAGGED FOR REVIEW: editability is decided per provider id against `GET /providers`
custom rows (`editableProviderIds`) vs marking every catalogue form read-only — the existing
`PUT /providers/:id/settings` works for user-managed rows, so keeping those editable preserves
the save flow and its pending state while built-ins (`openai`) stay read-only; the wrapper input
defaults to `[]` so omitting the list stays read-only.

DECISION FLAGGED FOR REVIEW: hide Import config and Add provider whenever
`providerManagement=false` vs wiring them — there is no host flow and the management surface is
hidden in that mode; hiding the dead controls is the small reversible change requested.

### Round 2 — accepted state and missing API ticket

The review `workdocs/ai/tasks/REVIEW-14-27-R1.md` shows that `GET /ai/providers` sends no
`settings.fields` for a user-managed provider, so no provider on the page can be edited today;
the read-only page is accepted as the honest state and no code changed in round 2. Filed
`workdocs/ai/artifacts/TICKET-22-12-2026-07-settings-fields-and-built-in-provider-save-api.md`
for the API work: `settings.fields` for user-managed providers in `GET /ai/providers` and a
route to persist built-in provider settings; it names the ready/unreachable client code
(`HarnessApiClient.saveProviderSettings`, `ProvidersSettingsComponent`,
`HarnessProvidersPage.settingsEditableIds`/`settingsSaving`/`saveSettings`, registry
`editableProviderIds`) and the tests that fabricate the user-managed-with-fields case.

Plainly: **the page has no saveable provider today.** `openai` renders read-only with the
`harness.ai.providers.settingsReadOnly` note and no Save action, and user-managed providers
render no settings form until the API sends their `settings.fields`; the save/pending path and
its tests stay ready for that API.


## Tokens

- planner and implementer: not available
