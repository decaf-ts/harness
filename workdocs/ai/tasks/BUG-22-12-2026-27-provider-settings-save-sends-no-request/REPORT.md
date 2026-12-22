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

## Tokens

- planner and implementer: not available
