# Review: gates at head (reviewer, 2026-12-21)

Head: `5617341` (branch `task/genui-2f58d598`), base
`dcfa109ab7d41a4acef46ecdee16a2b263bd00c8`, worktree `.claude/worktrees/genui`.
`npm run build` ran at the head before the integration runs.

## Typecheck

Command: `npx tsc -p tsconfig.json --noEmit`
Result: `TypeScript: No errors found`, exit 0.

## Scoped lint

Command: `npx eslint src/core/config.ts src/server/bootstrap.ts src/cli/runtime.ts src/cli/commands/config.ts tests/unit/server/boot-config.test.ts tests/integration/server/genui-plugin-default.test.ts tests/integration/server/fs-roundtrip.test.ts`
Result: `ESLint: No issues found`, exit 0.

## Related unit

Command: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/server/boot-config.test.ts tests/unit/cli/commands-behavior.test.ts tests/unit/cli/config-redaction.test.ts tests/unit/plugins/plugin-toggle.test.ts tests/unit/plugins/plugin-loading-modes.test.ts`
Result: `Test Suites: 5 passed, 5 total`; `Tests: 30 passed, 30 total` (baseline 28 plus the
two new cases STEP 10 and STEP 11).

## Scoped integration + unit

Command: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/genui-plugin-boot.test.ts tests/integration/server/genui-plugin-inactive.test.ts tests/integration/server/genui-plugin-default.test.ts tests/integration/server/env-indexed-plugin-boot.test.ts tests/unit/server/env-string-array-indexed.test.ts`
Result: `Test Suites: 5 passed, 5 total`; `Tests: 8 passed, 8 total` (baseline 6 plus the
two `genui-plugin-default` cases).

## fs-roundtrip (changed fixture)

Command: `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/fs-roundtrip.test.ts`
Result: `Test Suites: 1 passed, 1 total`; `Tests: 1 passed, 1 total`.

## Regression test at its own test commit

- `git show --stat c91a5cb` -> only `tests/integration/server/genui-plugin-default.test.ts`
  and `tests/unit/server/boot-config.test.ts`; `git rev-parse c91a5cb^` =
  `dcfa109ab7d41a4acef46ecdee16a2b263bd00c8` (base).
- `git show c91a5cb:src/core/config.ts | grep -n "DEFAULT_ENABLED_PLUGINS\|resolveEnabledPlugins"` -> ABSENT, so the new expectations cannot pass on that commit.
- The implementer's verbatim failure summary at `c91a5cb` is in `REPORT.md` (2 suites
  failed, 3 tests failed); at the head both suites pass as shown above. Rerunning at
  `c91a5cb` was not possible under the reviewer's read-only / no-checkout rule.

## Full integration suite

Implementer detached run at `b492b7c` (recorded in `REPORT.md`): `Test Suites: 28
failed, 10 skipped, 203 passed, 231 of 241 total`; `Tests: 57 failed, 15 skipped, 701
passed, 773 total`; `1103.548 s`. One failure caused by this change (`fs-roundtrip`)
was fixed in `8129157` and re-verified passing at the head above. The remaining 27
failing suites are filed in `BUG-21-12-2026-10`.

Sample re-run at the head to confirm the environmental cause:

`NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=8192" npx jest tests/integration/server/files-plugin-inactive.test.ts tests/integration/server/providers-plugin-boot.test.ts`

Result: `Test Suites: 2 failed, 2 total`; `Tests: 5 failed, 5 total`. `files-plugin-inactive`
boots with explicit `enabledPlugins: []` (genui and files both not allowlisted) and
fails because `/files/settings` answers 200 instead of 404 (plugin build/discovery
environment); `providers-plugin-boot` boots with an explicit plugin allowlist too. Both
failures are unrelated to the genui default layer, matching the bug record.
