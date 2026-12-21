# open-with-plugin - baseline gates

Measured by the planner on the clean HEAD of the session worktree before any task change
(`b9ed5f62f090ac281ebc7b4cf5fd5f2b2a571817`; another task, BUG-21-12-2026-17, is in flight on the
same shared branch).

| Gate | Command | Result | Notes |
| --- | --- | --- | --- |
| Library/server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 | 2.8 s |
| Frontend typecheck (canonical filtered) | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` then count non-TS6059 errors | raw exit 2: 348 `error TS` lines, all `TS6059` (files outside `rootDir src/frontend` from `../ui`); `grep 'error TS' | grep -vc TS6059` = 0 | 3.0 s; same filtered command used by `chat-regression-tests` checks |
| ESLint (touched area) | `npx eslint src/shared/settings/workspace-preferences.ts src/core/config.ts src/frontend/src/app/models/WorkspacePreferencesSettings.ts src/frontend/src/app/pages/settings/plugin-settings.registry.ts src/ui/harness/workspaces/harness-workspace-topbar` | exit 0, no issues | 0.5 s |
| Unit tests (workspace preferences, boot config) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/shared/settings/workspace-preferences.test.ts tests/unit/server/boot-config.test.ts --runInBand --verbose` | 2 suites, 16 tests passed | 3.6 s |
| Integration (workspace settings) | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/settings-workspace-branding.test.ts --runInBand --verbose` | 1 suite, 4 tests passed | 3.6 s |
| Frontend unit runner (app spec) | `npm run test:frontend -- 'src/app/components/shell/top/top.component.spec.ts'` | 1 file, 2 tests passed | 11 s; confirms Angular specs inside `src/frontend/src/` run. `--include` of `../ui/**` fails ("not found in TypeScript compilation") and `../../plugins/**` fails ("No tests found"), so UI specs must live under `src/frontend/src/`. |

## Implementation notes for the implementer

- Plugin integration suites boot the built ESM harness (`bootHarnessFromLib` loads
  `lib/esm/server/bootstrap`, see `tests/integration/server/terminal-server-support.ts:16-22`), so
  run `npm run build` before the integration proofs; `lib/` is git-ignored.
- The main checkout has unrelated uncommitted changes; commit only this task's paths.
- `npm run test:frontend` builds through `src/frontend/src/app/plugins/tsconfig.browser-app.json`;
  the new `@decaf-ts/harness-open-with/ui` alias must be added there (source), in
  `src/frontend/tsconfig.json` (declaration shim `src/app/plugins/open-with-ui.d.ts`) and in
  `src/frontend/src/vitest.config.ts` (runtime alias), mirroring the browser plugin wiring.
