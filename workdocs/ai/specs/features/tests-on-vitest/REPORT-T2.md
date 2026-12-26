# REPORT T2 — Vitest for the Node tests, first step

- Branch: `tmp/tests-vitest`
- Commits:
  - `b01e0109` `DECAF-895 test(tests): add the Vitest configuration for the Node tests`
  - `6080ba52` `DECAF-895 test(tests): convert the backend unit tests to Vitest`
  - `9892b45b` `DECAF-895 test(tests): prove the package singletons and the runner partition`
- Result: `tests/unit` (except `structure`, `frontend`, `plugins/gen-ui`) runs on Vitest 4.1.12 with Vite 8.4.6. The 356 converted files have the same 2483 tests as the Jest baseline; the only failing tests are the 3 known `creator-scaffold` failures in Vitest and the known `chart-presets` GU32 failure in Jest. 4 new proof tests pass.
- Baseline JSON: `/home/demerson/development/pdm/harness/workdocs/ai/specs/features/tests-on-vitest/baseline-unit-jest.json`

## 1. Baseline (Jest, `tests/unit`)

Command: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="/tests/unit" --json --outputFile=.../baseline-unit-jest.json`

```text
Test Suites: 2 failed, 2 skipped, 521 passed, 523 of 525 total
Tests:       4 failed, 11 skipped, 4342 passed, 4357 total
Time:        99.859 s
```

The 525 suites include plugin-workspace tests picked by the `/tests/unit` pattern. Inside the root `tests/unit` converted scope the baseline is 356 files, 2483 tests: 2475 passed, 3 failed (`creator-scaffold`), 5 skipped. The other baseline failures are `chart-presets` GU32 (not converted).

## 2. Decorator evidence — Oxc is enough, no `unplugin-swc`

Installed: `vitest 4.1.12`, `vite 8.4.6`. Vite 8 exposes Oxc's `decorator: { legacy: true, emitDecoratorMetadata: true }`; `unplugin-swc`/`@swc/core` were not installed and `package.json`/`package-lock.json` were not changed.

Probe with `transformWithOxc` and real `src` models, compared with the same probe under `ts-jest`:

```text
PROBE:SkillSettings {"id":"String","catalogDescriptionMaxLength":"Number","customRoots":"Object","watch":"Boolean"}
PROBE:SessionLogService.bus EventBus expect EventBus
PROBE:SettingsController ["DecafRequestContext","SettingsService"] expect [ 'DecafRequestContext', 'SettingsService' ]
```

Jest (`ts-jest`) emitted the identical values. A fixture with a local enum, imported class, array, union and constructor parameters gave identical metadata in both runners:

```text
Oxc:  PROBE2 {"color":"Number","dep":"ProbeDep","deps":"Array","opt":"Object","flag":"Boolean","params":["ProbeDep","Number"]}
Jest: PROBE2 {"color":"Number","dep":"ProbeDep","deps":"Array","opt":"Object","flag":"Boolean","params":["ProbeDep","Number"]}
```

The ViTest config enables Oxc decorators in `vitest.config.ts`.

## 3. Jest configuration entries and where each went

| Jest entry | Protects against / purpose | In Vitest |
|:--|:--|:--|
| `rootDir: __dirname` | Same root when launched from another directory | Config lives at the root; `root(...)` aliases resolve from `import.meta.url` |
| `verbose: true` | Test names in CI logs | Vitest default reporter (use `--reporter=verbose` when needed) |
| `transform` (`ts-jest`, CommonJS, node10) with root `experimentalDecorators`/`emitDecoratorMetadata` | Legacy decorators and `design:type`/`design:paramtypes` metadata for Decaf models, `@service` and Nest injection | `oxc.decorator: { legacy: true, emitDecoratorMetadata: true }`; metadata verified above |
| `moduleNameMapper` relative `.js` → `.ts` | TypeScript `.js` import specifiers (`open-with`, etc.) | `resolve.alias` regex `^(\.{1,2}\/.*)\.js$` + `resolve.extensions` with `.ts` before `.js` |
| `moduleNameMapper` package aliases (`@decaf-ts/harness/shared`, `/llm`, `@harness/ui`, `@harness/files`, core slots, agent, chat shared/ui/ui-shell) | Source-tree resolution when no self-link exists | Same nine `resolve.alias` regexes |
| `moduleNameMapper` `@nestjs/(core\|common\|platform-express)` → root `node_modules` | Two physical Nest copies split `ModuleRef` and abort Nest DI | Default Node realpath resolution in this tree gives one copy; proof test in section 5 |
| `resolver: jest.decaf-resolver.cjs` (`DEDUPE` of `@decaf-ts/{core,decoration,db-decorators,decorator-validation,injectable-decorators,ui-decorators}` and `@angular/*`, fallback to root for bare requests) | Two Decaf metadata stores (`No Id property defined`), duplicate `@decaf-ts/injectable-decorators` registration, duplicate `@angular/*` injectors, missing peer from linked workspace package | Realpath resolution (no `--preserve-symlinks`) and the package-copy proof test; CJS plugin-entry bridge below |
| `testEnvironment: node` | Node runtime for backend tests | `test.environment: "node"` |
| `setupFiles: tests/jest.temp-roots.cjs` | Attachment root not inside checkout; empty per-file `HARNESS__HOME` so operator plugins/overlay do not leak into booted harness | `tests/vitest.setup.ts` (same two env defaults, `harness-vitest-*` names) |
| `globalSetup: tests/jest.home-parent.cjs` + `globalTeardown: tests/jest.home-teardown.cjs` | One temp parent for all test homes, removed after run | `tests/vitest.global-setup.ts` creates `harness-vitest-home-*` and returns teardown |
| `testSequencer: tests/jest.sequencer.cjs` | Angular client suites import `zone.js`, patching timers/promises/EventTarget in the worker; they must run last | Node Vitest scope excludes `src/frontend` specs and `tests/unit/frontend`; next integration step must order/isolate zone.js suites (see obstacles) |
| `testRegex: /(tests/.*\.(test\|spec)\|src/frontend/src/.*\.spec)\.(ts\|tsx)$/` | Root Node tests + Angular client specs (client specs later ignored) | `test.include: ["tests/unit/**/*.test.ts"]` for this step; integration/parity stay Jest |
| `testPathIgnorePatterns` (`node_modules`, `upstream`, `<rootDir>/.claude/`, `src/frontend`/`src/ui` specs) | Worktree copies under `.claude/`, vendored upstream, client specs owned by Angular/Vitest frontend | `test.exclude` (`node_modules`, `.claude`, `upstream`, `tests/unit/structure`, `tests/unit/frontend`, `tests/unit/plugins/gen-ui`); Jest additionally ignores any converted unit file via the dynamic `vitestTests` list in `jest.config.cjs` |
| `modulePathIgnorePatterns: ["<rootDir>/.claude/"]` | Worktree copy under `.claude/` | `test.exclude: ["**/.claude/**"]` |
| `moduleFileExtensions: ["ts","tsx","js","jsx","json","node"]` | Resolution order | `resolve.extensions: [".ts",".tsx",".mjs",".js",".mts",".jsx",".json"]` |
| `collectCoverage`/`coverageDirectory`/`collectCoverageFrom` | Coverage of src, excluding Angular client, ACP/SDK clients, CLI bin/commands, barrel files | Kept in `workdocs/reports/jest.coverage.config.cjs` for Jest-run tests; no `@vitest/coverage-v8` installed (obstacle; installs forbidden here) |
| `reporters: ["default"]` | Console report | Vitest default reporter |
| `watchman: false` | Avoid watchman requirement | Vitest has no watchman dependency |
| `workerIdleMemoryLimit: "1GB"` | Recycle idle workers on large files | Not set yet (obstacle for next step if memory pressure appears) |
| `testTimeout: 30000` and per-file `jest.setTimeout(n)` (15–120 s) | Slow boot/CLI tests | `testTimeout: 30000`, `hookTimeout: 30000` (Jest uses `testTimeout` for hooks); per-file `jest.setTimeout(n)` → `vi.setConfig({ testTimeout: n, hookTimeout: n })`, values unchanged |
| Script flags `--preserve-symlinks`, `--detectOpenHandles`, `--experimental-vm-modules` | Linked Nest/workspace dedupe; open-handle report; Jest ESM support | Not used in Vitest (realpath dedupe; Vitest has no `detectOpenHandles`; ESM native) |

## 4. Files and tests before and after

| Scope | Before (Jest) | After (Vitest) |
|:--|:--|:--|
| Converted `tests/unit` scope | 356 files, 2483 tests: 2475 passed, 3 failed, 5 skipped | 358 files (356 converted + 2 new proof files), 2487 tests: 2478 passed, 3 failed, 1 expected fail (`it.fails`), 5 skipped |
| Per-file comparison | 356 files / 2483 tests | 0 missing, 0 extra, 0 per-file count mismatches; new files add 4 tests |
| Remaining Jest unit (`structure`, `frontend`, `plugins/gen-ui`, plugin workspace tests) | — | 169 suites, 1874 tests: 1867 passed, 1 failed (known `chart-presets` GU32), 6 skipped |
| Combined failing tests | 4 known (`creator-scaffold` ×3, `chart-presets` GU32) | 4 same known failures (3 Vitest + 1 Jest) |
| Time | 99.859 s (`tests/unit` on Jest) | Vitest 25.29 s + Jest remaining 98.505 s = 123.8 s sequential in `test:unit` |

No passing test became failing, skipped or todo. The 5 baseline skipped tests stay skipped; `scope.test.ts`'s `it.failing` became `it.fails` (counted as the single expected fail) and preserves its assertion.

## 5. Proof tests added

- `tests/unit/module-singletons.test.ts`: resolves the physical `package.json` of every installed `@decaf-ts/*` and `@nestjs/*` package from the root, every `plugins/*`, `harness-plugin-sdk` and the real path of `@decaf-ts/for-nest`; all must be the same copy. Also checks `Session.prototype instanceof Model` to prove the model metadata store is shared with `src`.
- `tests/unit/test-runner-partition.test.ts`: loads `jest.config.cjs`, walks Node test files and fails if any file runs in neither runner or in both; also fails if a Vitest-selected file lacks a `vitest` import or a Jest-selected file has one.

## 6. Obstacles for the next steps (evidence)

- **`@decaf-ts/utils/tests`**: `@decaf-ts/utils@2.3.0` exports only `"."` (no `./tests`). The tests use `@decaf-ts/for-testing` (78 files import `itReportsOnFailure`/`it.report`). `@decaf-ts/for-testing` carries Jest-named helpers (`jest.js`, `jestPerformanceRunner`, Jest Xray teardown) and its Vitest adapter requires Vitest globals or a CJS `require("vitest")`; that require cannot work from ESM Vitest, so `globals: true` is required (no global `jest` shim was added).
- **`jest-coverage.yaml`**: `.github/workflows/jest-coverage.yaml` is a thin caller of `decaf-ts/reusable-actions/.github/workflows/jest-coverage.yaml@master`, another repository, and expects Jest. `coverage` remains a Jest command (using `workdocs/reports/jest.coverage.config.cjs`); `@vitest/coverage-v8` is not installed and installs other than `unplugin-swc` were forbidden, so converted tests are not in coverage until the next step installs the provider and migrates the threshold config.
- **`TEST_TARGET`**: `tests/workspace-target.ts` defines `TEST_TARGET` (`src|lib|dist`), but no current test under `tests/unit|integration|parity` imports `loadWorkspaceModule`; `test:dist` still runs `test:all` twice (`TEST_TARGET=lib/dist`). Keep the env plumbing when integration moves.
- **Spawned processes and sequencer**: unit tests spawn child processes/worker threads, boot HTTP servers and use `node-pty`; Vitest's default `forks` pool passed. Jest's sequencer ordered `src/frontend/src` suites last because `zone.js` patches worker globals; Node unit Vitest excludes client specs. The next integration step must reproduce the ordering (separate Vitest project or sequencer) and consider `workerIdleMemoryLimit`.
- **`isolateModulesAsync` and external singletons**: `vi.resetModules()` does not reset externalized `node_modules`; `@decaf-ts/injectable-decorators` kept the previous `LlmSelector` singleton across fresh module loads. `selector.test.ts` and `llm-default-selection.test.ts` use a local `withIsolatedModules` helper that resets `Injectables` registry, resets Vite modules and restores the registry; revisit other isolate-module tests in the next steps.
- **CJS plugin entries vs ESM Vitest**: CJS fixture `entry.cjs` requires the CJS build of `@decaf-ts/ui-decorators/plugin`, while Vite loads the ESM build; their metadata stores split and `plugin-capabilities.test.ts` saw no contributions. A scoped Vite plugin in `vitest.config.ts` resolves only `@decaf-ts/ui-decorators/plugin` to its CJS build (external), sharing the `require.cache` copy with CJS entries.
- **Vitest behavior differences found**: `it.each` extracted from `it` loses the runner `this` (`filesystem-service.test.ts` ternary rewritten to `(cond ? it : it.skip).each(...)`); `it.failing` → `it.fails` (`scope.test.ts`); Vitest default `hookTimeout` is 10 s while Jest uses `testTimeout` for hooks (set 30 s and mirrored per-file values; fixes `voice-raw-body.test.ts`); `commands/service.test.ts` had an unhandled rejection from creating two promises before awaiting either; awaits are now sequential with the same assertions.
- **Converted-test type check**: `npx tsc -p tsconfig.vitest.json --noEmit` exits 2 with 216 diagnostics, all pre-existing test typing looseness (e.g. `Model.uiModelOf` missing from `@decaf-ts/decorator-validation` types, `Injectables.getRegistry` private, loosely typed fixtures and plugin sources pulled through relative imports). `ts-jest` transpiled with `isolatedModules: true`, so tests were never type-checked before. No converted assertion was weakened; `tsconfig.vitest.json` is committed for the next step to decide whether to fix the test typing debt or narrow the check.

## 7. Decisions flagged for review

- `DECISION FLAGGED FOR REVIEW: Vitest plugin resolves @decaf-ts/ui-decorators/plugin to its CJS build vs keeping ESM only` — CJS plugin fixture entries require that subpath, and split ESM/CJS copies split the decaf metadata store; scoped to that one subpath and proven by `plugin-capabilities`, `module-singletons` tests.
- `DECISION FLAGGED FOR REVIEW: globals: true in Vitest config vs importing every test helper only` — `@decaf-ts/for-testing`'s Vitest adapter resolves `it`/`expect` from globals (its CJS require fallback cannot load ESM Vitest); tests still import their helpers from `vitest`, and no global `jest` shim exists.
- `DECISION FLAGGED FOR REVIEW: withIsolatedModules resets Injectables registry + vi.resetModules vs only vi.resetModules` — external `@decaf-ts/injectable-decorators` keeps the old singleton; the helper restores the previous registry after the callback.
- `DECISION FLAGGED FOR REVIEW: small test-code fixes (sequential awaits in commands/service.test.ts, it.fails in scope.test.ts, ternary `this` in filesystem-service.test.ts) vs leaving Jest-specific behavior failing` — test names and assertions unchanged; fixes are Vitest semantic equivalents.
- `DECISION FLAGGED FOR REVIEW: typecheck gate reports 216 pre-existing diagnostics vs fixing untouched test types` — no assertions changed; `tsconfig.vitest.json` reproduces the count; awaiting owner decision.
- `DECISION FLAGGED FOR REVIEW: coverage script invokes Jest directly (Jest-only coverage) vs attempting Vitest coverage` — no `@vitest/coverage-v8` installed and installs are forbidden; keeps the existing Jest coverage meaning for Jest-run files.
- `DECISION FLAGGED FOR REVIEW: test:cli also runs vitest run tests/unit/cli` — not listed in the script requirements, but without it the converted CLI unit tests would vanish from `test:cli` because Jest ignores converted files.

## 8. Files changed

- Config/setup: `vitest.config.ts`, `tests/vitest.setup.ts`, `tests/vitest.global-setup.ts`, `tsconfig.vitest.json`
- Jest/scripts: `jest.config.cjs` (dynamic ignore list for converted tests), `package.json` (`test:unit:jest`, `test:unit:vitest`, `test:unit`, `test:all:jest`, `test:all`, `coverage`, `test:cli`, `test:dist` unchanged)
- Converted: 356 files under `tests/unit/**/*.test.ts` excluding `structure`, `frontend`, `plugins/gen-ui`, plus `tests/unit/plugins/browser/backend/fakes.ts` (359 paths in commit `6080ba52`; full list is `git show --stat 6080ba52`)
- New proof tests: `tests/unit/module-singletons.test.ts`, `tests/unit/test-runner-partition.test.ts`

## 9. Gates (final commit, clean tree)

- `npm run test:unit` (both runners; known baseline failures remain): exit 1
```text
Test Suites: 1 failed, 168 passed, 169 total   (Jest; GU32 chart-presets)
Tests:       1 failed, 6 skipped, 1867 passed, 1874 total
Time:        98.505 s

Test Files  1 failed | 355 passed | 2 skipped (358)
     Tests  3 failed | 2478 passed | 1 expected fail | 5 skipped (2487)
  Duration  25.29s (transform 86.41s, setup 8.89s, import 283.67s, tests 189.05s, environment 28ms)
```
  Against baseline: same four known failures (`creator-scaffold` 3 in Vitest, `chart-presets` GU32 in Jest), same 5 skipped plus the expected-fail scope test, 4 new passing proof tests.

- `npx eslint . --ignore-pattern 'angular-lib/**'`: exit 0 (no output)
- `npx tsc -p tsconfig.json --noEmit`: exit 0 (no output)
- `npx tsc -p tsconfig.vitest.json --noEmit`: exit 2, 216 pre-existing diagnostics; see obstacle section (no new conversion error reported)
- `npm run test:frontend -- 'src/app/**/*.spec.ts'`: exit 0
```text
 Test Files  23 passed (23)
      Tests  199 passed (199)
```
- Two integration files on Jest (`allowlist-enable-disable.test.ts`, `allowlist-transitive.test.ts`): exit 0
```text
Test Suites: 2 passed, 2 total
Tests:       2 passed, 2 total
Time:        7.132 s
```

## Tokens

- planner: not available
- implementer: not available

No product source documentation comments changed; no new public exported symbols. Test/config comments updated in `vitest.config.ts`, `jest.config.cjs`, `tests/vitest.setup.ts`, `tests/vitest.global-setup.ts`.

STATUS: DONE
