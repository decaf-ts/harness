# open-with-plugin - baseline gates

Measured by the planner on the clean HEAD of the working copy before any task change
(`e64f8baa8ffc42fe3c75093426f25cd280e05f41`, branch `spec/open-with-plugin`, after the
`refactoring` merge `ce6cea4`). Uncommitted changes under
`workdocs/ai/tasks/BUG-21-12-2026-17-*` belong to another delivery and are excluded.

| Gate | Command | Result | Notes |
| --- | --- | --- | --- |
| Library/server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 | 2.9 s |
| Frontend typecheck (canonical filtered) | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` then count non-TS6059 errors | raw exit 2: 348 `error TS` lines, all `TS6059` (files outside `rootDir src/frontend` from `../ui` and `../shared`); `grep 'error TS' | grep -vc TS6059` = 0 | 2.9 s; same filtered command used by `checks.md` Build |
| ESLint (existing touched-area paths from the Build line) | `npx eslint src/shared/settings/workspace-preferences.ts src/core/config.ts src/frontend/src/app/models/WorkspacePreferencesSettings.ts src/frontend/src/app/pages/settings/plugin-settings.registry.ts src/frontend/src/app/pages/workspace/WorkspacePageModel.ts src/frontend/src/app/services/harness-api.client.ts src/ui/harness/workspaces/harness-workspace-topbar` | exit 0, 0 errors | 0.6 s; frontend `src/app/**` paths are ignored by `src/frontend/eslint.config.mjs` (ignored-file warnings only), so the Build lint gate effectively covers the root/shared/ui files and `plugins/open-with` (which carries its own `eslint.config.js`) |
| Unit tests (workspace preferences, boot config, host open-in-app) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/shared/settings/workspace-preferences.test.ts tests/unit/server/boot-config.test.ts tests/unit/server/host/open-in-app.test.ts --runInBand --verbose` | 3 suites, 28 tests passed | 3.6 s |
| Integration (workspace settings) | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/settings-workspace-branding.test.ts --runInBand --verbose` | 1 suite, 4 tests passed | 3.9 s |
| Frontend unit runner (app spec) | `npm run test:frontend -- 'src/app/components/shell/top/top.component.spec.ts'` | 1 file, 2 tests passed | 11.5 s (about 10 s of Angular bundle generation); confirms Angular specs inside `src/frontend/src/` run. `--include` of `../ui/**` fails ("not found in TypeScript compilation") and `../../plugins/**` fails ("No tests found"), so UI specs must live under `src/frontend/src/`. |

## Implementation notes for the implementer

- Never run `npm ci` or `npm install`: `node_modules/@decaf-ts/for-nest` is a hand-built copy that
  an install overwrites (BUG-21-12-2026-23). Build the new plugin with
  `npm --prefix plugins/open-with run build`; the loader's auto mode discovers compiled packages
  under `plugins/*` in place, so no `node_modules` symlink is needed.
- Plugin integration suites boot the built ESM harness (`bootHarnessFromLib` loads
  `lib/esm/server/bootstrap`, see `tests/integration/server/terminal-server-support.ts:16-22`), so
  run `npm run build` once before the integration proofs; `lib/` is git-ignored.
- Leave the uncommitted changes under `workdocs/ai/tasks/BUG-21-12-2026-17-*` untouched; commit
  only this task's paths (`git commit -- <paths>`).
- Never commit or delete untracked screenshots or dumps under `workdocs/ai/` (public repository).
- `npm run test:frontend` builds through `src/frontend/src/app/plugins/tsconfig.browser-app.json`;
  the new `@decaf-ts/harness-open-with/ui` alias must be added there (source), in
  `src/frontend/tsconfig.json` (declaration shim `src/app/plugins/open-with-ui.d.ts`) and in
  `src/frontend/src/vitest.config.ts` (runtime alias), mirroring the browser plugin wiring.
