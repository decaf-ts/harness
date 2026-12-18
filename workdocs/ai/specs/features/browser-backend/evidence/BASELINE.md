# Baseline gates — 2026-12-18, base commit c8730ab

Scoped to the browser plugin (`plugins/browser`), the area this feature touches.

| Gate | Command | Result |
| --- | --- | --- |
| Plugin typecheck | `npx tsc -p plugins/browser/tsconfig.json --noEmit` | exit 0 (1.1 s) |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (2.7 s) |
| Shared browser tests | `NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/plugins/browser" --runInBand --verbose` | exit 0; 3 suites / 17 tests passed (0.6 s) |
| UI helper specs | `npx vitest run plugins/browser/src/ui/helpers --cache=false` | exit 0; 6 files / 32 tests passed (0.6 s) |
| Plugin lint | `npx eslint plugins/browser` | exit 0 (0.7 s) |
| Plugin build | `npm --prefix plugins/browser run build` | exit 0 (1.0 s), emits `plugins/browser/dist/**` |
| Plugin-local tests | `npm --prefix plugins/browser run test:unit` | exit 0; no tests found (`--passWithNoTests`) |
| Root build | `npm run build` | exit 0 (20.6 s) |
| Full repo lint | `npm run lint` / `npx eslint .` | **exit 2 at base (pre-existing)**: `src/frontend/eslint.config.mjs` imports `angular-eslint`, which is not installed (`ERR_MODULE_NOT_FOUND`). Not caused by this feature; the scoped `npx eslint plugins/browser` is the lint gate for this feature. |

Environment observed: Node `v24.18.1`, TypeScript `5.8.3` (repo `typescript` 6.0.3 inside
`node_modules`), `/usr/bin/google-chrome` and `/usr/bin/chromium` present; `playwright-core`
`1.65.0` present in root `node_modules` (transitive of devDependency `@playwright/test`),
`puppeteer-core` not installed.

Raw commands and output: `evidence/baseline-raw.log`.
