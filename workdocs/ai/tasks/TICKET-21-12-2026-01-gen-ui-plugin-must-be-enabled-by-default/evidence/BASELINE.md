# Baseline gates (planner, base dcfa109ab7d41a4acef46ecdee16a2b263bd00c8, 2026-12-20)

| Gate | Command | Base result |
| --- | --- | --- |
| Scoped integration + unit | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/genui-plugin-boot.test.ts tests/integration/server/genui-plugin-inactive.test.ts tests/integration/server/env-indexed-plugin-boot.test.ts tests/unit/server/env-string-array-indexed.test.ts` | 4 suites, 6 tests passed, 5.7 s |
| Related unit | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/server/boot-config.test.ts tests/unit/cli/commands-behavior.test.ts tests/unit/cli/config-redaction.test.ts tests/unit/plugins/plugin-toggle.test.ts tests/unit/plugins/plugin-loading-modes.test.ts` | 5 suites, 28 tests passed, 4.5 s |
| Typecheck (library/server) | `npx tsc -p tsconfig.json --noEmit` | exit 0, 2.8 s |
| Lint (scoped) | `npx eslint src/core/config.ts src/server/bootstrap.ts src/cli/runtime.ts src/cli/commands/config.ts` | no issues, 0.8 s |
| Full integration suite | `npm run test:integration` | not measured by the planner (not a few-minute run); runs once, detached, at the final head (shared boot code) |

Note: the genui integration tests boot from `lib/` (`bootHarnessFromLib`); `lib/` at base was built
2026-12-20 22:46. After a `src/` change, `npm run build` must run before those tests prove anything.
