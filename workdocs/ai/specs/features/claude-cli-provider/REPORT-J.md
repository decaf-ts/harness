# Report of track J: the tab "CLIs", and the CLI in the usage accounts

Work in progress.

## State

- Closed: C59 (`436ca0d8`). The token of the list, header and models (`67393601`).
- Half done: nothing.
- Next step: `plugins/providers/src/cli/ui` (transport, service, layout, the rows of the quota), the tab, the texts,
  the wiring and the specs of C51 to C57.

## Baseline (before any change)

- `npm run test:frontend -- '../../../plugins/providers/src/**/*.spec.ts'`: `Test Files 4 passed (4)`, `Tests 56 passed (56)`.
- `npx jest tests/unit/structure/settings-layouts.test.ts`: `Tests: 6 passed, 6 total`.
- `plugins/usage`, `npx jest tests/unit`: `Tests: 7 passed, 7 total`.
- `tests/integration/server/usage-accounts.accounts.test.ts`: `Tests: 5 passed, 5 total`.
- Typecheck of the application: 0 errors.
