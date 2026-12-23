# Report of track H: profiles

## Progress

- Closed: `CliProfiles` (list, create, change, remove, choice of a message) with unit tests; C42, C46, C47, C48, C72.
- Next: `tests/integration/server/cli-provider.profiles.test.ts` (C43, C44, C45, C49, C50, C61, C63).

## Baseline (before any change)

- `npx jest tests/unit/cli` in the plugin: `Tests: 37 passed, 37 total`.
- `tests/integration/server/cli-provider.base`: `1 failed, 8 passed` with `CLAUDE_CONFIG_DIR` set in the shell that runs it,
  `9 passed` without it. The failure (C1) is not of this track: see `## For other tracks`.
