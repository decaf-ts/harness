# Report of track I: the live conversation

## State

- Closed: the live process and the three notes of REVIEW-F, in the code.
- Half done: the tests of C33 to C35, C37 to C40, C46 to C50, C66 and C72.
- Next: `tests/unit/cli/live.test.ts`, `tests/integration/server/cli-provider.live.test.ts`, the texts of the plugin, this report.

## Baseline (before any change)

- `npx jest tests/unit/cli` in the plugin: `Test Suites: 8 passed, 8 total`, `Tests: 87 passed, 87 total`.
- Server group (`cli-provider.*`), without `CLAUDE_CONFIG_DIR`, after the three builds: `Test Suites: 4 passed`, `Tests: 22 passed, 22 total`.
