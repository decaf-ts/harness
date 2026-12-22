# Fix round 2: providers plugin

Commits: `9c308f02` (A, with the providers README), `1d7494c3` (B). Base head: `5b2fe65d`. Other sessions
committed `803d9097` and `fb667f7d` in between.

## A. A changed host needs the key again

- `plugins/providers/src/shared/address.ts`: `providerHostChanged`, the one comparison (scheme, host, port).
- `plugins/providers/src/backend/services/ProvidersService.ts` (`update`): 400 before any request or write when the
  row has a credential and the patch brings neither a non-blank `apiKey` nor `credentialRef`. `saveSettings` goes
  through `update`; its empty `apiKey` still clears the key and may move the host.
- `plugins/providers/src/ui/handlers/form.handler.ts`: `keyForNewHost` on the API key field, nothing sent; going
  back to the saved address clears it. Text in `en.json` and `pt.json`.

Failing:

```
✕ asks for the key again when the host changes, and sends nothing without it
✕ asks for the key again when the port changes, and sends nothing without it
  Received promise resolved instead of rejected
× asks for the key again, on its field, when the host changes
  Tests  1 failed | 21 passed (22)
```

The form spec failed on its field lookup before the handler existed (`[data-name="apiKey"]` does not exist); the
lookup was corrected together with the code, so it was not seen red with the right lookup. The path and clearing
test is a regression guard and passes on the old code.

## B. The old screen is gone

- Removed `src/ui/harness/providers/` (11 files) and its exports in `public-api.ts`.
- `ai/types.ts`: provider types, `normalizeModelProvider`, `collectModelProviders` and their helpers.
- `api/harness-api.service.ts`: `providerRecords`, `providerDefault`, `setProviderDefault`, `createProvider`,
  `updateProvider`, `saveProviderSettings`, `removeProvider`, `testProvider` (no reader; `aiProviders` stays).
- i18n: `harness.ai.providers.settingsReadOnly`, `saving`, `manageHint` in en and pt.
- `plugins/providers`: `PROVIDERS_PAGE_ID`, the page contribution, `contribute()` and the types only it used.
- E2E: `saa-4439-providers.e2e.ts`, its config, `harness-providers-server.mjs`,
  `harness-providers-https-fixture.mjs`; the providers row of `phase2-plugin-matrix.e2e.ts`.
- Tests that pinned removed files, updated: `tests/unit/frontend/harness-ui/b3-standards.test.ts`,
  `tests/unit/plugins/ai-bundles.test.ts`, `plugins/providers/tests/unit/bundle.test.ts`,
  `src/ui/harness/ai/i18n.spec.ts`.
- Docs: `workdocs/plugin-catalog.md`, `src/ui/harness/README.md`.

## Passing

```
plugins/providers jest:                       Test Suites: 7 passed / Tests: 137 passed
unit plugins, structure, parity, harness-ui:  208 passed, 1 failed, 1 skipped suites / 1484 passed, 1 failed, 4 skipped
providers-registration.test.ts:               20 passed
ProvidersLayoutModel.spec.ts:                 22 passed
ui/harness ai, api, runners, usage specs:     8 files, 76 passed
npm run build, build:plugins:                 exit 0
tsc (root, frontend app, frontend spec):      exit 0
eslint src plugins/providers tests:           exit 0, 1 warning (src/ui/gen-ui/schedule-data.ts, not touched)
```

The one unit failure is `text-contrast-css.test.ts`:
`plugins/files/src/ui/components/harness-workspace-files-tab/theme.ts: dark: text fg on color-primary-tint = 1.23`.
It is in a file of another session, not touched here.

The jest unit run needs `--experimental-vm-modules` (as `npm run test:unit` sets); without it the loader suites fail.

## Flagged decisions

- DECISION FLAGGED FOR REVIEW: a patch that clears the key may move the host, vs refusing it. Nothing is sent.
- DECISION FLAGGED FOR REVIEW: also removed the `HarnessUiApi` provider methods, which had no caller even before
  this removal, vs keeping them as client API.
- DECISION FLAGGED FOR REVIEW: `HarnessModelDescriptor` stays (the screen did not use it).
- DECISION FLAGGED FOR REVIEW: the `llmProvider` stub of the providers row in the e2e matrix stays.
- DECISION FLAGGED FOR REVIEW: `PARITY.md` not edited; it names neither the old screen nor its files.

## Not verified

- Screen in a browser. No e2e suite was run.
- Leftovers: `TICKET-22-12-2026-68` (e2e suites that expect `providers-list`, style inventory, `panels` capability).

Tokens: not available.

STATUS: DONE
