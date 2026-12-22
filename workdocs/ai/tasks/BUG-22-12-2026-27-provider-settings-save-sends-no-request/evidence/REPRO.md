# REPRO — BUG-22-12-2026-27

## Steps

Run the settings spec that mounts `/settings/providers` on a compiling scratch tree
(`b9358be~1` + the test patch of `56181f6`):

```bash
npm run test:frontend -- 'src/app/components/main/main.component.spec.ts'
```

The test navigates to `/settings/providers` with `api.aiProviders()` returning a provider that
declares a `settings.fields` entry (`baseUrl`), loads the providers section through
`SettingsMenuService`/`MainComponent`, enters a new `baseUrl` in the rendered settings form and
dispatches `submit`.

## Correct state

The submit handler reaches the API client with `saveProviderSettings('openai', { baseUrl: ... })`,
which sends `PUT /providers/openai/settings`; the test passes.

## Broken state

The submit event fires and the settings form is rendered, but no API call is made:
`expected "vi.fn()" to be called with arguments: [ 'openai', …(1) ] — Number of calls: 0`.
The `settingsSave` output of `HarnessProvidersPage` is dropped because `plugin-settings.registry.ts`
mounts the page directly through `NgComponentOutlet` with inputs only, and the provider entry has
no host listening to its outputs.

## Runs

Deterministic command: no state carries between runs.

- Before: `evidence/before-provider-save.txt` — 1 failed (the new test) | 26 passed; `Number of calls: 0`.
- After: `evidence/after-provider-save.txt` — 2 test files passed, 29 tests passed.

## Cross-check

The settings form is present (`[data-slot="settings-form"]`, input `[name="baseUrl"]`) and the
native `submit` event is dispatched in the test; before the fix the page's
`saveSettings(provider, $event)` emits `settingsSave` but nothing subscribes. After the fix the
wrapper host `ProvidersSettingsComponent` handles `(settingsSave)` and calls
`HarnessApiClient.saveProviderSettings(providerId, values)`, which targets the existing backend
route `PUT /providers/:id/settings` (`plugins/providers/src/http/ProvidersController.ts:122`).

## Attempts

1. Reproduced with the test at the pre-move commit `b9358be~1` (scratch) because the live tree was
   being modified concurrently by other agents; the test failed with `Number of calls: 0`.
2. Applied the fix (wrapper host + API client method + registry wiring) in the same scratch; the
   test and the new wrapper spec passed (29 passed).
