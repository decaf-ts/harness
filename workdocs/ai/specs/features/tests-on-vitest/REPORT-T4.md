# REPORT T4 — Vitest for the Node tests, third step (integration, parity and Gen UI)

- Branch: `tmp/tests-vitest` (worktree `/home/demerson/development/pdm/harness/.claude/worktrees/tests-vitest`)
- Starting commit: `f92b66de`
- Commits:
  - `c085526b` `DECAF-895 test(tests): convert gen-ui unit tests to Vitest`
  - `2dbced6e` `DECAF-895 test(tests): convert parity tests to Vitest`
  - `b4fdfc43` `DECAF-895 test(tests): convert integration tests to Vitest`
  - `72a12f2c` `DECAF-895 test(tests): cap Vitest worker parallelism for the Node suites`
- Result: root `tests/integration` (324 files, 1038 tests), `tests/parity` (2 files, 9 tests) and `tests/unit/plugins/gen-ui` (17 files, 248 tests) run on Vitest 4.1.12. Every root file and test keeps its name, count and assertions; every test that passed on Jest passes on Vitest. The 3 known integration failures and the 3 known unit `creator-scaffold` failures stay red for the same reasons. The 15 plugin-workspace integration suites (133 tests) stay on Jest because they are plugin package tests (T5).
- Baselines and after JSON (output folder):
  - `baseline-t4-integration-jest.json`
  - `baseline-t4-parity-jest.json`
  - `baseline-t4-gen-ui-jest.json`
  - `after-t4-integration-vitest.json`
  - `after-t4-parity-vitest.json`
  - `after-t4-gen-ui-vitest.json`
  - `after-t4-unit-vitest.json`

## 1. Files and tests before and after

### Baseline commands and results (Jest, HEAD `f92b66de`, plugins built with `npm run build:plugins`)

`tests/integration`:

- First attempt, today's script flags including `--detectOpenHandles`:
  `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" ./node_modules/.bin/jest --testPathPatterns="/tests/(integration)" --passWithNoTests --detectOpenHandles --json --outputFile=...`
  Jest's `shouldRunInBand` forces `runInBand` when `--detectOpenHandles` is set (`@jest/core/build/index.js:3634`), and that single process ran out of heap after 244 suites:
```text
<--- Last few GCs --->
[4005482:0xb2e7000]  2074602 ms: Mark-Compact 12156.3 (12363.7) -> 12123.9 (12363.7) MB, pooled: 4 MB, 3294.50 / 0.00 ms
FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory
EXIT=134 START=1798128370 END=1798130450 ELAPSED=2080
```
  The baseline JSON was therefore collected with the same `NODE_OPTIONS` and `--testPathPatterns`, in Jest's worker pool (`--maxWorkers=8`), without the diagnostic flag:
`NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" ./node_modules/.bin/jest --testPathPatterns="/tests/(integration)" --passWithNoTests --maxWorkers=8 --json --outputFile=.../baseline-t4-integration-jest.json`
```text
Test Suites: 3 failed, 10 skipped, 326 passed, 329 of 339 total
Tests:       3 failed, 14 skipped, 1154 passed, 1171 total
Snapshots:   0 total
Time:        266.501 s
Ran all test suites matching /tests/(integration).
EXIT=1 START=1798130616 END=1798130886 ELAPSED=270
```
  The Jest pattern also selects 15 plugin-workspace suites under `plugins/*/tests/integration` (path contains `/tests/integration`): 15 files, 133 tests (2 skipped, 131 passed). Root `tests/integration`: 324 files, 1038 tests (12 skipped, 1023 passed, 3 failed).

Baseline failures (root):
- `tests/integration/server/creator-scaffold.test.ts`: `is installed by the creator under a data folder outside the repository and works there` — expected `already in use by @decaf-ts/harness-workspaces`, received `The service key "harness-workspace-settings" is already in use by the harness; choose another package name`.
- `tests/integration/server/live-route-coverage.test.ts`: `SAA-3800 live route coverage ... asserts no recorded row failed` (host static-shell `/host/shell` 503 row).
- `tests/integration/server/p9m-catalogue-live.test.ts`: `P9-M live plugin catalogue ... renders every live catalogue contribution and nothing stale, for every plugin` — `@decaf-ts/harness-chat must register at least one contribution`.

`tests/parity` (2 files: contract and terminal):
`NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" ./node_modules/.bin/jest --testPathPatterns="/tests/parity/" --passWithNoTests --json --outputFile=.../baseline-t4-parity-jest.json`
```text
Test Suites: 2 passed, 2 total
Tests:       9 passed, 9 total
Time:        10.473 s
ELAPSED=11
```
Per file: `contract/plugin-contract.test.ts` 7 passed, `terminal/terminal-parity.test.ts` 2 passed.

`tests/unit/plugins/gen-ui`:
`NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" ./node_modules/.bin/jest --testPathPatterns="tests/unit/plugins/gen-ui/" --passWithNoTests --json --outputFile=.../baseline-t4-gen-ui-jest.json`
```text
Test Suites: 17 passed, 17 total
Tests:       248 passed, 248 total
Time:        0.961 s
ELAPSED=2
```
No `chart-presets` GU32 failure reproduced in this worktree's Jest baseline (it passes in both runners after `build:plugins`).

### After (Vitest 4.1.12)

| Scope | Before (Jest) | After (Vitest) |
|:--|:--|:--|
| Root `tests/integration` | 324 files, 1038 tests: 1023 passed, 12 pending/skipped, 3 failed | 324 files, 1038 tests: 1023 passed (JSON counts the `it.fails` as passed; console reports 1022 passed + 1 expected fail), 12 skipped, 3 failed |
| Per-file comparison | — | 0 missing, 0 extra, 0 per-file count mismatches; every test name and status matches (Vitest reports Jest `pending` as `skipped`; same 12 tests) |
| `tests/parity` | 2 files, 9 tests, 9 passed | 2 files, 9 tests, 9 passed; 0 mismatches |
| `tests/unit/plugins/gen-ui` | 17 files, 248 tests, 248 passed | 17 files, 248 tests, 248 passed; 0 mismatches |
| Plugin-workspace `tests/integration` (T5) | 15 files, 133 tests: 131 passed, 2 skipped | stays Jest: 15 files, 133 tests, 131 passed, 2 skipped |
| Full `test:unit` | Jest 72 remaining suites + Vitest unit | Jest: 72 passed, 938 tests (6 skipped). Vitest: 456 files, 3426 tests (3 failed `creator-scaffold`, 3417 passed, 1 expected fail `it.fails`, 5 skipped) |
| Full `test:all` | — | Jest remaining: 87 suites, 1071 tests (8 skipped), 0 failed. Vitest all: 782 files, 4473 tests (4 failed files = 3 integration baseline failures + 1 `creator-scaffold` unit file with 3 failures; 4448 passed, 2 expected fail, 17 skipped) |

The 3 integration failures after conversion are the same 3 baseline files/reasons (creator-scaffold assertion text difference, live-route-coverage row list, p9m chat contribution). No passing test failed, became skipped, or became todo.

## 2. What replaced each Jest entry/item

| Item from the task | Where / how it stays |
|:--|:--|
| Empty home and attachment folder per file | Same `tests/vitest.setup.ts` + `tests/vitest.global-setup.ts` from T2: `HARNESS__HOME` mkdtemp per test file under the run's `harness-vitest-home-*` parent (created/removed by global setup/teardown), `HARNESS__ATTACHMENTS__ROOT` temp default. No per-suite override added. |
| `zone.js` suites kept apart | Vitest default `forks` pool with `isolate: true`: each test file runs in its own child process (T3 probe: different PIDs 3773682/3773711 even with `--maxWorkers=1 --no-file-parallelism`). `tests/integration/frontend/*` (3 files, Angular/zone.js) pass in isolation; Jest's `testSequencer` is not needed under file process isolation. |
| Worker memory limit (`workerIdleMemoryLimit: "1GB"`) | Vitest `vmMemoryLimit` applies only to `vmForks`/`vmThreads` (`cli-api.B0Pz1_R7.js` `getMemoryLimit` returns `null` for `forks`), so it was not set. Under `forks` + `isolate: true` a fresh child process runs each test file and exits after it (no idle worker carries memory between files), subsuming the 1 GB idle recycle. `NODE_OPTIONS="--preserve-symlinks --max-old-space-size=12288"` is kept on the integration/parity scripts. |
| `TEST_TARGET` for `lib` and `dist` (`test:dist`) | `test:dist` script unchanged (`TEST_TARGET=lib npm run test:all && TEST_TARGET=dist npm run test:all`); env propagates through npm to Vitest workers and spawned children. Grep confirms no suite imports `loadWorkspaceModule` (only `tests/workspace-target.ts` defines it), so `TEST_TARGET` remains unobserved in both runners as in the T2 baseline. `test:dist` was not run: `dist/` is absent in this checkout and it repeats the full suite twice; full build required. |
| `--preserve-symlinks` | Kept in `NODE_OPTIONS` for `test:integration` and `test:all:vitest` so spawned launcher/CLI children inherit it; the Vitest module runner itself uses realpath resolution (T2 `module-singletons` proof). `test:cli` keeps no flag (as before). |
| `--experimental-vm-modules` | Jest-only ESM flag, dropped from Vitest script `NODE_OPTIONS`; nested Jest commands (resume-cas worker, creator scaffold) keep it in their own env. |
| `--detectOpenHandles` | No Vitest equivalent; see item 3. Jest's remaining plugin integration run in `test:integration` keeps the flag (15 suites). |
| `--passWithNoTests` | Vitest filters select existing files; `parity:contract` runs `vitest run tests/parity/contract`; no empty selection. |
| Jest `moduleNameMapper`/resolver/dedupe | Reused T2 config (aliases, Oxc legacy decorators + metadata, realpath). Added `server.deps.external: [/[\\/]lib[\\/]esm[\\/]/]` so `lib/esm` is loaded natively and shares class identity/Decaf metadata with plugin entries that import `lib/esm` natively (fixed a fixture `@llmProvider` hang). |
| `tests/integration/frontend` Angular rendering | Existing 3 suites pass on Vitest. Temporary probe (removed) compiled/rendered a decorator `@Component` with template `<p class="probe-out">{{ title }}</p>` in both runners and produced identical DOM: `<probe-app ng-version="21.2.27"><probe-root><p class="probe-out">template-compiled</p></probe-root></probe-app>` (Jest ts-jest: 1 passed; Vitest Oxc: 1 passed). |
| `test:integration` files | `test:integration` runs Jest remaining plugin integration (`/tests/(integration)` now ignores converted root files via `jest.config.cjs` scan over `tests`) and `vitest run tests/integration --maxWorkers=16`; both exit codes combined. |
| `test:all`, `test:cli`, `parity:contract` | `test:all:jest` unchanged + new `test:all:vitest` (`vitest run --maxWorkers=16`, same NODE_OPTIONS). `test:cli` runs Jest remaining plugin cli suites then `vitest run tests/unit/cli tests/integration/cli`. `parity:contract` runs `vitest run tests/parity/contract`. Partition test reads `vitest.config.ts` include/exclude directly and passes. |

## 3. Open handles (Vitest has no `--detectOpenHandles`)

Jest's baseline with `--detectOpenHandles` forced `runInBand` and OOM'd at 12 GB after 244/324 suites (exit 134, 2080 s, quoted in section 1). Vitest has no open-handle reporter and its workers are killed after their files; there is no equivalent check.

Probe (temporary `tests/integration/server/zz-open-handle.test.ts`, removed): a test left an HTTP server listening on an ephemeral port and spawned a child process that lived 8 s:
```text
EXIT=0 ELAPSED_MS=493
OPEN_HANDLES_PROBE {"port":42263,"childPid":1008969}
 Test Files  1 passed (1)
      Tests  1 passed (1)
CHILD=1008969
CHILD_STILL_ALIVE_AFTER_VITEST
```
Vitest exited 0 in 493 ms, reported nothing, and the child process was still alive after the run (killed manually); the worker's own listening socket died with the worker. So a suite that leaves a process or port behind is **not** caught by Vitest: only per-test/per-hook timeouts catch async tests that never settle, and the tests' own `afterAll`/`afterEach` cleanup (plus the nested resume worker's kill timer) is what prevents leaks. The probe was removed; no probe files remain.

## 4. Time before and after

| Suite | Before (Jest) | After (Vitest) |
|:--|:--|:--|
| Root `tests/integration` | 266.501 s Jest time / 270 s elapsed (`--maxWorkers=8`); in-run `--detectOpenHandles` attempt OOM'd after 2080 s | 90.86 s Vitest gate duration / 95 s JSON run (`--maxWorkers=16`) |
| `tests/parity` | 10.473 s / 11 s | 8.22 s (contract gate) / 11 s both files JSON |
| `tests/unit/plugins/gen-ui` | 0.961 s / 2 s | 1 s |
| `npm run test:unit` | T3 baseline ~96 s sequential | 125 s total wall (Jest 62.34 s + Vitest 25.03 s + startup) |
| `npm run test:integration` | include pretest `build:plugins`; Jest root from worker baseline 270 s | 172 s wall including `pretest:integration` (`build:plugins`), Jest 10.73 s + Vitest 90.86 s |
| `npm run test:all` | — | 132 s wall (Jest 13.82 s + Vitest 113.60 s) |

## 5. Conversion changes by file group

- 324 `tests/integration/**/*.test.ts` + `tests/integration/core/workflow/support.ts`: added explicit `vitest` imports (`vi`, `describe`/`it`/`expect`/hooks as used), `jest.setTimeout(n)` → `vi.setConfig({ testTimeout: n, hookTimeout: n })` (values unchanged), `jest.fn/spyOn/mock/resetModules/restoreAllMocks` → `vi.*`, `jest.Mock` → `Mock`, `jest.SpyInstance` → `MockInstance`, `it.failing` → `it.fails` (`ai-providers-routing.test.ts`).
- Module mocks: `provider-credential-regression.test.ts`, `provider-connection-test-success.test.ts`, `bootstrap-bundle-unwind.test.ts` use async `vi.mock(..., async (importOriginal) => await importOriginal())`; `session-export-missing.test.ts` keeps throwing factory on `fflate`; `harness-api-base.interceptor.test.ts` uses `vi.mock` for `environment`.
- `core/session/other-process.ts`: async function with `vi.resetModules()` + dynamic `import(...)` (no `require`); callers `two-writers.test.ts` / `one-scheduler.test.ts` await it.
- Cold-boot tests (`plugins-toggle-persistence`, `plugin-source-uninstall-persistence`, `wp9-config-runtime`, `plugins-status-shape`): added shared `resetHarnessProcessState()` in `server-support.ts` clearing service instances, `Repository._cache`, `Adapter._cache`, `DecafCoreModule._persistence` and model flavour buckets before `vi.resetModules()`, matching Jest's full module-registry reset for externalized Decaf packages; `terminal-live.test.ts` calls it before its HTTP server boot (its earlier service tests create a default `harness-sessions` `FilesystemAdapter` whose `ram` flavour entry conflicts with the booted RAM adapter under one shared ESM copy).
- `skills-tool-invalidation.test.ts`: `await baseBundle.register(context)` (registration was unawaited; Vitest's async dynamic import made the race lose `fs_write`; assertion unchanged).
- `core/workflow/resume-cas-atomic.test.ts`: Vitest test with nested Jest worker unchanged (`.worker.ts` + `jest.worker.config.cjs` stays Jest; not selected by root configs/partition).
- Parity `contract/plugin-contract.test.ts` (`@jest/globals` → `vitest`), `terminal/terminal-parity.test.ts` converted; both pass.
- Gen UI 17 files converted; 248/248 pass.
- Parity runner `.mjs` scripts (`run-execution-parity.mjs`, `run-apps-parity.mjs`, `run-delegation-parity.mjs`, `run-workflow-state-parity.mjs`, `run-long-session.mjs`): spawn `node_modules/vitest/vitest.mjs run <test>` instead of Jest; long-session writes `parity-vitest.log` / `vitestExitCode`.
- Config/scripts/docs: `vitest.config.ts` (include integration + parity, remove gen-ui exclude, lib/esm external, ESM-host plugin transform), `tests/vitest.setup.ts` (adapter default hook + `ui-decorators/plugin` ESM require redirect), `jest.config.cjs` (dynamic Vitest ignore scan over all `tests`; comment), `package.json` scripts (`test:unit:vitest`, `test:integration`, `test:cli`, `test:all:vitest`, `test:all`, `parity:contract`, `--maxWorkers=16`), `README.md`, `src/ui/agent/UNUSED.md`, `plugins/browser/README.md`, `tests/unit/structure/integration-setup.test.ts`, `tests/unit/parity/baseline-inventory.test.ts`.
- Comments updated from Jest wording to current runner wording in touched test/support files (`acp-client-stdio`, `ai-turn-cost-fold`, `resume-cas-atomic`, `creator-plugin-runtime-apply`, fixture models, `evals-regex-redos`, `terminal-server-support`, `ai-boot-registration`).

## 6. Obstacles for the plugin packages and coverage

- **Plugin packages (T5)**: 15 plugin-workspace integration suites (133 tests: `plugins/audit`, `creator`, `extensions-marketplace`, `inbox`, `sandbox-bwrap`, `session-auto-resume`) still run on Jest; root `test:integration` runs them through Jest so the gate keeps 131 passed / 2 skipped. Plugin package scripts and `plugins/*/tests` were not changed; T5 converts them. `jest.config.cjs`'s dynamic Vitest ignore scans root `tests` only, so plugin tests stay Jest-selected.
- **Coverage (T6)**: `npm run coverage` still uses `workdocs/reports/jest.coverage.config.cjs` and Jest, and `.github/workflows/jest-coverage.yaml` still calls the shared Jest action. Converted suites no longer run under Jest, so Jest coverage only instruments the remaining Jest-run plugin tests; `@vitest/coverage-v8` is not installed (installs forbidden in this run). Thresholds were not changed or lowered; T6 must install the provider, migrate `collectCoverageFrom` and the CI report.
- **Nested resume worker**: `tests/integration/core/workflow/resume-cas-worker.worker.ts` stays on Jest (`jest.worker.config.cjs`) because it is a per-contender child-process harness, `.worker.ts` is not selected by the root runner/partition and converting needs a second Vitest config; the parent test is Vitest and passes.
- **`tsconfig.vitest.json`**: left unchanged (still includes `tests/unit` minus gen-ui; integration/parity not typechecked by it). Not a gate; T2 reported the pre-existing test typing debt (216 diagnostics). `npx tsc -p tsconfig.json --noEmit` passes.
- **`test:dist`**: `dist/` is absent in this checkout; script unchanged and no suite imports `loadWorkspaceModule`, so `TEST_TARGET` has no observable effect.
- **Angular/plugin fixture class identity**: Vitest's module runner injects a CJS `module` shim into inlined ESM, which made `PluginLoaderService.isCommonJsHost()` pick plugin CJS builds while harness code ran ESM; `lib/esm` was also Vite-loaded while plugin entries imported it natively. Fixed in config (ESM-host transform, lib/esm external); no `src` or plugin code changed.
- **Vitest worker contention**: on this 32-core machine the default 31 workers made `browser/install.test.ts` time out; scripts cap Vitest at `--maxWorkers=16` (no test timeout raised; no assertion changed).

## 7. Decisions flagged for review

- DECISION FLAGGED FOR REVIEW: integration Jest baseline omits `--detectOpenHandles` and uses `--maxWorkers=8` vs today's script `runInBand` — `--detectOpenHandles` forced `runInBand` and OOM'd at 12 GB after 244/324 suites (2080 s); baseline JSON uses the same `NODE_OPTIONS` / pattern in the worker pool. Evidence quoted in section 1/3.
- DECISION FLAGGED FOR REVIEW: replaced T2's Vite `decaf-cjs-entry` bridge for `@decaf-ts/ui-decorators/plugin` with a Node `Module._resolveFilename` redirect to the ESM build in `tests/vitest.setup.ts` — real plugins now load ESM natively and share the ESM Decaf metadata store; the CJS fixture `entry.cjs` still passes because Node 24 can require the ESM build. `plugin-capabilities.test.ts` (10 tests) and parity contract (7 tests) both pass.
- DECISION FLAGGED FOR REVIEW: Vitest config forces `isCommonJsHost()` false for `PluginLoaderService` (Vite transform) and externalizes `lib/esm` — Vitest's CJS `module` shim made plugins load CJS while harness ran ESM; native ESM externalization also keeps `lib/esm` class identity shared with fixture entries. No product source changed.
- DECISION FLAGGED FOR REVIEW: `tests/vitest.setup.ts` sets the default `Adapter` flavour to `ram` for integration/parity files after preloading `core/fs` + `core/ram` — Vite external import order differed from Jest's import order and left no default adapter; matches the default Jest left before boot.
- DECISION FLAGGED FOR REVIEW: `resetHarnessProcessState()` clears service instances, repository/adapter caches, `DecafCoreModule._persistence` and model flavour buckets in the 4 cold-boot tests and `terminal-live` HTTP boot — emulates Jest's `resetModules()` for externalized Decaf packages; assertions unchanged; 5 files pass (24 tests).
- DECISION FLAGGED FOR REVIEW: `otherProcess()` became async and awaits dynamic imports — ESM Vitest has no `require`; callers `two-writers` and `one-scheduler` await it; assertions unchanged.
- DECISION FLAGGED FOR REVIEW: `skills-tool-invalidation.test.ts` awaits `baseBundle.register(context)` — registration was unawaited and Vitest's async import resolved after `tools.execute`, so `fs_write` was unregistered; assertion unchanged.
- DECISION FLAGGED FOR REVIEW: parity `.mjs` runner scripts switched from Jest to Vitest invocations and long-session evidence keys renamed (`parity-vitest.log`, `vitestExitCode`) — required because their targeted integration test files are now Vitest; these scripts were not run individually in this pass (their test files ran in the full integration Vitest run).
- DECISION FLAGGED FOR REVIEW: scripts pass `--maxWorkers=16` to Vitest — default 31 workers on 32 cores caused contention timeouts in `tests/unit/plugins/browser/install.test.ts`; cap avoids timeouts without changing any timeout/assertion.
- DECISION FLAGGED FOR REVIEW: nested `resume-cas-worker.worker.ts` stays Jest — it is a child-process harness run through `jest.worker.config.cjs`, not a root-selected test; converting it needs a second Vitest config; parent test passes on Vitest.
- DECISION FLAGGED FOR REVIEW: `tsconfig.vitest.json` left covering only `tests/unit` (minus gen-ui) — not a gate; extending it would pull pre-existing test typing debt; reported as obstacle.
- DECISION FLAGGED FOR REVIEW: tracked docs updated outside `workdocs/ai` (`README.md`, `src/ui/agent/UNUSED.md`, `plugins/browser/README.md`) and structure/inventory guard assertions updated from `jest` to `vitest` to point at the new runner — same guard strength, no assertion loosened.

## 8. Changed files

- Config/scripts: `vitest.config.ts`, `tests/vitest.setup.ts`, `jest.config.cjs`, `package.json`
- Doc/tracked: `README.md`, `src/ui/agent/UNUSED.md`, `plugins/browser/README.md`
- Guards: `tests/unit/structure/integration-setup.test.ts`, `tests/unit/parity/baseline-inventory.test.ts`
- Converted unit: 17 files under `tests/unit/plugins/gen-ui/`
- Converted parity: `tests/parity/contract/plugin-contract.test.ts`, `tests/parity/terminal/terminal-parity.test.ts`
- Converted integration: all 324 `tests/integration/**/*.test.ts` + support files (`core/session/other-process.ts`, `core/workflow/support.ts`, `server/server-support.ts`, fixture models comment files, `server/terminal-server-support.ts`, and the targeted test files listed in section 5)
- Parity runner scripts: `tests/integration/execution/run-execution-parity.mjs`, `tests/integration/apps/run-apps-parity.mjs`, `tests/integration/delegation/run-delegation-parity.mjs`, `tests/integration/workflow-state/run-workflow-state-parity.mjs`, `tests/integration/long-session/run-long-session.mjs`
- Untouched on purpose: `src/**` source code, `plugins/**` source code and manifests, `jest.worker.config.cjs` / `resume-cas-worker.worker.ts`, `workdocs/ai` files (outside the allowed output folder; report/JSON evidence written there), `test:dist` script body.

## 9. Gates (final commit `72a12f2c`, clean tree)

- `npm run test:unit` — exit 1 (3 known `creator-scaffold` failures; Jest remaining all pass)
```text
Test Suites: 72 passed, 72 total
Tests:       6 skipped, 932 passed, 938 total
Time:        62.338 s

 Test Files  1 failed | 453 passed | 2 skipped (456)
      Tests  3 failed | 3417 passed | 1 expected fail | 5 skipped (3426)
   Start at  14:57:07
   Duration  25.03s (transform 18.84s, setup 5.49s, import 162.59s, tests 141.55s, environment 391ms)
```
- `npm run test:integration` — exit 1 (same 3 known baseline failures; Jest remaining plugin suites pass)
```text
Test Suites: 15 passed, 15 total
Tests:       2 skipped, 131 passed, 133 total
Time:        10.729 s

 Test Files  3 failed | 311 passed | 10 skipped (324)
      Tests  3 failed | 1022 passed | 1 expected fail | 12 skipped (1038)
   Start at  14:59:03
   Duration  90.86s (transform 11.80s, setup 3.70s, import 204.12s, tests 1194.37s, environment 24ms)
```
  (whole `npm run test:integration` including `pretest:integration` `build:plugins`: exit 1, 172 s elapsed)
- `npm run parity:contract` — exit 0
```text
 RUN  v4.1.12 /home/demerson/development/pdm/harness/.claude/worktrees/tests-vitest

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  15:00:44
   Duration  8.22s (transform 33ms, setup 11ms, import 528ms, tests 7.59s, environment 0ms)
```
- `npm run test:all` (extra confirmation) — exit 1 (3 known integration + 3 known unit `creator-scaffold` failures; all other files pass)
```text
Test Suites: 87 passed, 87 total
Tests:       8 skipped, 1063 passed, 1071 total
Time:        13.82 s

 Test Files  4 failed | 766 passed | 12 skipped (782)
      Tests  6 failed | 4448 passed | 2 expected fail | 17 skipped (4473)
   Start at  15:01:42
   Duration  113.60s (transform 23.28s, setup 11.34s, import 369.73s, tests 1339.02s, environment 385ms)
```
- `npm run test:cli` — exit 0
```text
Test Suites: 9 passed, 9 total
Tests:       108 passed, 108 total
Time:        15.367 s

 Test Files  12 passed (12)
   Duration  5.73s (transform 10.32s, setup 114ms, import 21.00s, tests 26.22s, environment 1ms)
```
- `./node_modules/.bin/eslint . --ignore-pattern 'angular-lib/**'` — exit 0 (no output)
- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` — exit 0 (no output)

## Tokens

- planner: not available
- implementer: not available

## Documented symbols

No product source or public exported symbol changed. Docs/comments updated: `README.md`, `src/ui/agent/UNUSED.md`, `plugins/browser/README.md`, `vitest.config.ts`, `tests/vitest.setup.ts`, `jest.config.cjs`, and test/support comments in `tests/integration/acp/acp-client-stdio.test.ts`, `tests/integration/core/ai-turn-cost-fold.test.ts`, `tests/integration/core/workflow/resume-cas-atomic.test.ts`, `tests/integration/server/creator-plugin-runtime-apply.test.ts`, `tests/integration/server/evals-regex-redos.test.ts`, `tests/integration/server/terminal-server-support.ts`, `tests/integration/server/plugins-toggle-persistence.test.ts`, `tests/integration/server/fixtures/plugins/harness-fixture-plugin/models.ts`, `tests/integration/server/fixtures/plugins/harness-fixture-plugin-unlisted/models.ts`, `tests/integration/core/ai-boot-registration.test.ts`.

STATUS: DONE
