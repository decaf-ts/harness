# REPORT T5 — Vitest for the tests inside the plugin packages and the plugin scaffold

- Branch: `tmp/tests-vitest` (worktree `/home/demerson/development/pdm/harness/.claude/worktrees/tests-vitest`)
- Starting commit: `4fe7932a`
- Commits:
  - `51647744` `DECAF-895 test(tests): convert plugin package tests to Vitest`
  - `fc17b672` `DECAF-895 test(tests): run plugin package test scripts on Vitest`
  - `cd30c882` `DECAF-895 test(creator): scaffold plugins with Vitest`
  - `d071d0c8` `DECAF-895 test(tests): run the cross-process resume worker on Vitest`
  - `7ada0587` `DECAF-895 docs(tests): document Vitest for the plugin package tests`
  - `df73762f` `DECAF-895 test(tests): keep the package Jest configs read by the coverage config`
- Result: all 87 plugin-package and `harness-plugin-sdk` test files (1071 tests) run on Vitest 4.1.12 from the root `vitest.config.ts`. Every plugin package and the SDK run their `test`, `test:unit`, `test:integration` and `test:all` scripts through that configuration. The creator scaffolds a Vitest configuration and script; the resume CAS worker runs in a Vitest process. The 3 known `creator-scaffold` unit failures and the 3 known integration failures stay red for the same reasons.
- Baselines and after JSON (output folder):
  - `baseline-t5-plugins-jest.json` (root Jest selection of the 87 files)
  - `baseline-t5-packages-jest.json` (each package's own `test:all` / `test` command)
  - `after-t5-plugins-vitest.json` (Vitest run of the 87 files)

## 1. Files and tests before and after

| Scope | Before (Jest) | After (Vitest) |
|:--|:--|:--|
| Root selection `/(plugins/[^/]+|harness-plugin-sdk)/tests/` | 87 suites, 1071 tests: 1063 passed, 8 skipped, 0 failed; 75.92 s Jest time / 79 s elapsed | 87 files, 1071 tests: 1063 passed, 8 skipped, 0 failed; 43 s elapsed |
| Per-file comparison | — | 0 missing, 0 extra, 0 per-file count mismatches |
| Test names | — | Same test names; Vitest's JSON reporter wraps `%s` string args in single quotes in two files (`audit-controller.test.ts`, `formats.test.ts`), no test added, removed or renamed in source |
| Per-package own command (`npm test` / `test:all`) | 13 packages with tests, same 1071 tests: 1068 passed, 8 skipped, **3 failed** (`providers-service.test.ts` timed out at Jest's default 5 s test timeout when the package config ran without the root 30 s setting); 12 packages without tests exit 0 (`--passWithNoTests`) | All 13 packages pass: `harness-plugin-sdk` 129/129, `audit` 44/44, `board-github` 63/63, `board-jira` 89/89, `creator` 139 (131 passed, 8 skipped), `dummy` 25/25, `extensions-marketplace` 23/23, `inbox` 42/42, `providers` 363/363, `sandbox-bwrap` 27/27, `session-auto-resume` 18/18, `usage` 8/8, `voice` 101/101; packages without tests exit 0 |
| `npm run test:all` | T4: Jest 87 suites / 1071 tests + Vitest 782 files / 4473 tests, 132 s wall | Jest 0 suites; Vitest 869 files, 5546 tests: 5513 passed, 6 failed (3 known integration + 3 known `creator-scaffold` unit), 2 expected fail, 25 skipped; 122–125 s wall (`Duration 117.83 s` / `120.05 s`) |

The 1071 plugin tests keep their count in every file. No passing test became failing, skipped or `todo`; no timeout was raised (the root Vitest config already uses `testTimeout: 30000`, `hookTimeout: 30000`, values unchanged).

## 2. Item 2 — conversion of the plugin and SDK tests

- `vitest.config.ts` `test.include` adds:
  - `plugins/*/tests/**/*.test.ts`
  - `harness-plugin-sdk/tests/**/*.test.ts`
- No per-package Vitest configuration was written. The root configuration already supplies Oxc legacy decorators and metadata, the `.js` → `.ts` resolution, the `@harness/*`/`@decaf-ts/harness*` aliases, realpath module copies, the temp `HARNESS__HOME` setup and the global setup/teardown.
- `jest.config.cjs` ignores every converted file under `tests`, `harness-plugin-sdk/tests` and each `plugins/*/tests` that imports `vitest` (same dynamic scan as T2–T4), so the partition stays single-runner.
- Conversion applied to the 87 test files and their support files:
  - explicit `vitest` imports for every used global; `jest.fn/spyOn/mock/mocked/requireActual/useFakeTimers/useRealTimers/advanceTimersByTimeAsync/restoreAllMocks` → `vi.*`; `jest.Mock` → `Mock`;
  - `jest.setTimeout(n)` → `vi.setConfig({ testTimeout: n, hookTimeout: n })` with the same values (`creator-pack` 60 s, `creator-wp6`/`creator-wp6-integrity` 120 s, `query-account` 60 s);
  - `vi.mock` factories for external modules made async with `await vi.importActual(...)` (`node:dns/promises` in board-github/board-jira, `@decaf-ts/for-os/voice` in voice-health); `voice-transcription` reads `readFileSync` from its existing static `node:fs` import;
  - `jest.useFakeTimers({ doNotFake: [...] })` → `vi.useFakeTimers({ toFake: [...] })` with the complement list (`voice-worker`, `cli/quota`, `cli/live`);
  - `vi.isolateModulesAsync` replaced by `vi.resetModules()` before the dynamic import in the audit/inbox bundle side-effect tests;
  - `creator-console-exposure` uses `vi.hoisted` state for the value captured by the mocked `getModuleFor` (Vitest hoists `vi.mock` above `let` declarations);
  - `import-paths.test.ts` uses `createRequire(import.meta.url).resolve` instead of a bare `require.resolve`.
- Comments updated from Jest wording where the runner fact changed: `providers/tests/unit/cli/fake-query.ts`, `board-github/board-jira` hardening test mock comments, `voice-health.test.ts` (install PATH ordering, see decisions), `tests/vitest.setup.ts` comment unchanged.

## 3. Item 3 — package scripts and Jest configurations

- Every plugin package and `harness-plugin-sdk`: `test` (where it was a direct Jest command), `test:unit`, `test:integration`, `test:all` now run Vitest through the root config:
  - `vitest run --root ../.. plugins/<id>/tests[/unit|/integration] --passWithNoTests --maxWorkers=16`
  - `vitest run --root .. harness-plugin-sdk/tests[/unit|/integration] --passWithNoTests --maxWorkers=16`
  - Packages whose `test` was `npm run test:all` keep it; `test:dist` is unchanged (`TEST_TARGET=lib|dist` propagates to the new command); `--passWithNoTests` keeps a package with no tests succeeding (verified in `plugins/board`: exit 0).
- `jest.config.cjs` deleted in 29 packages that have no reader left (all plugin packages and the SDK except the 8 below).
- **8 package `jest.config.cjs` kept**: `harness-plugin-sdk`, `plugins/creator`, `plugins/files`, `plugins/gen-ui`, `plugins/memory`, `plugins/modlens`, `plugins/terminal`, `plugins/workflow`. Reason: each package's `workdocs/reports/jest.coverage.config.cjs` does `require("../../jest.config.cjs")`, and the package `coverage` script that uses it is still called from the repository — the package's own `prepare-pr` and `prepare-release` scripts both run `npm run coverage` (`plugins/creator/package.json:73-74`, `files:107-108`, `gen-ui:116-117`, `memory:114-115`, `modlens:114-115`, `terminal:113-114`, `workflow:115-116`, `harness-plugin-sdk/package.json:127-128`). No workflow in `.github/workflows` calls a per-package coverage script; the root `coverage` script and `.github/workflows/jest-coverage.yaml` run the root Jest coverage config (T6). `plugins/office/package.json` has a `coverage` script pointing at a `workdocs/reports/jest.coverage.config.cjs` that does not exist in that package (pre-existing; left untouched, `jest.config.cjs` deleted there because nothing reads it).
- Proof search: `grep -rn "jest.coverage.config" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=workdocs .` lists only root `package.json`, the 9 package `package.json` files above, their `workdocs/reports/jest.coverage.config.cjs`, `.gitignore` exceptions and docs. The coverage configurations and scripts are left for T6.

## 4. Item 4 — the plugin the creator scaffolds

Changed in `plugins/creator/src/backend/console/scaffold.ts`:

- `JEST_CONFIG` replaced by `VITEST_CONFIG`: a `vitest.config.ts` with the `.js` → `.ts` resolver alias, `oxc.decorator = { legacy: true, emitDecoratorMetadata: true }` (the generated Decaf models and `@service` need it), `test.environment = "node"` and `test.include = ["tests/**/*.test.ts"]`.
- The generated `tests/unit/bundle.test.ts` now starts with `import { beforeAll, describe, expect, it } from "vitest";` so it does not depend on runner globals.
- The generated `package.json` `scripts.test` is `vitest run`.
- `scaffoldFiles` writes `vitest.config.ts` instead of `jest.config.cjs`.
- Dependency resolution outside the repository: the creator's installed scaffold gets `linkHostModules` (`node_modules` symlink to the harness `node_modules`), which gives both the `vitest` package and its `node_modules/.bin/vitest`; the scaffolded `vitest.config.ts` has no imports of its own, so Vite config loading resolves nothing above the linked folder. Inside the repository the same config resolves from the repository `node_modules`.
- `tests/integration/server/creator-scaffold.test.ts` runs `vitest/vitest.mjs run --config vitest.config.ts` for the `notes` and `bare` scaffolds (both pass) and adds one test, `tests a scaffolded plugin outside the repository through the host modules link`, which scaffolds into a `tmpdir()` folder, calls `linkHostModules`, and runs the scaffolded plugin's own Vitest test there (passes). The 4 other tests in the file keep their assertions; its one baseline failure (`is installed by the creator under a data folder outside the repository and works there`, `BUG-23-12-2026-20` service-key text) stays red for the same reason.
- `tests/unit/plugins/creator-scaffold.test.ts` keeps its 3 known failures unchanged (same baseline).
- Skills and texts: no creator skill mentions Jest (`grep -rIn jest plugins/creator/skills` is empty); `harness-plugin-publish` and the generated README say `npm test`, which still runs the plugin tests. The badge link in `plugins/creator/README.md` names the `jest-coverage.yaml` workflow file, which still exists (T6).

## 5. Item 5 — the `decaf-esm-plugin-host` transform fails loud

`vitest.config.ts`: when the file id matches `PluginLoaderService.ts`/`.js` and the `isCommonJsHost` replacement returns the same source, the transform now throws:

```text
decaf-esm-plugin-host: <id> matched, but the isCommonJsHost replacement found nothing; update the transform in vitest.config.ts
```

instead of returning `null` silently. The normal replacement path and the `PluginLoaderService` tests are unchanged.

## 6. Item 6 — the resume CAS worker

- Deleted `tests/integration/core/workflow/jest.worker.config.cjs`; added `tests/integration/core/workflow/vitest.worker.config.ts`, which extends the root `vitest.config.ts` and selects only `tests/integration/core/workflow/resume-cas-worker.worker.ts` with `testTimeout: 200000`, `hookTimeout: 200000`.
- `resume-cas-worker.worker.ts`: imports `describe`, `it`, `vi` from `vitest`; `jest.setTimeout(200000)` → `vi.setConfig({ testTimeout: 200000, hookTimeout: 200000 })`; comments name the Vitest config.
- `resume-cas-atomic.test.ts`: `spawnResumeWorker` launches `node_modules/vitest/vitest.mjs run --config vitest.worker.config.ts <worker file>` with `NODE_OPTIONS=""`, deletes `JEST_WORKER_ID` plus `VITEST_WORKER_ID`/`VITEST_POOL_ID`, keeps the 220 s parent kill timer and the same assertions.
- Proof: `vitest run tests/integration/core/workflow/resume-cas-atomic.test.ts --maxWorkers=1` → 1 file, 4 tests passed in 1.27 s (the cross-process test spawned two workers, one won and the other got 409, one LLM/cost charge).

## 7. Item 7 — partition test and documents

- `tests/unit/test-runner-partition.test.ts` passes unchanged: it reads the Vitest `include`/`exclude` from `vitest.config.ts` and the Jest selection from `jest.config.cjs`; all 87 plugin/SDK files are now Vitest-only, the dynamic Jest ignore removes them from Jest, and every Vitest-selected file imports `vitest` (partition: 2 tests passed; structure: 29 files / 307 tests passed, including `structure/plugin-structure.test.ts` and `structure/settings-layouts.test.ts`).
- Tracked documents outside `workdocs/ai` updated:
  - `README.md`: `test:unit`, `test:integration`, `test`/`test:all`, `test:cli` script descriptions now describe Vitest over the root and plugin-package suites.
  - `workdocs/5-HowToUse.md`: the same four script rows.
  - `AGENTS.md` Commands: notes Node tests run on Vitest from the root `vitest.config.ts`, and a plugin package runs its `tests/` through the root configuration with `npm test` without its own Jest configuration.
  - `plugins/browser/README.md` (`tests/` placeholder is Vitest), `plugins/browser/AGENTS.md` ("root Vitest tree"), `src/backend/core/AGENTS.md` (`vi.mock`), `src/frontend/AGENTS.md` (`test:unit` is Vitest for Node suites; Angular specs run with `test:frontend`), `workdocs/tutorials/Contributing.md` ("Node suites run on Vitest").
  - `src/ui/stories/pages/session-fixture.ts`: JSDoc says the fixtures are loaded by the tests (neutral runner wording).
- `workdocs/ai` was not edited. Lines to change there (path, line, new text):
  - `workdocs/ai/skills/harness-plugin/SKILL.md:167` — new text: remove `jest.config.cjs` from the plugin folder listing (`  tsconfig.json  eslint.config.js`).
  - `workdocs/ai/skills/harness-plugin/references/decorators.md:71` — new text: `npx vitest run tests/unit/structure/plugin-structure.test.ts` (already listed in T3, still pending).
  - `workdocs/ai/project/TESTING.md:8` — new text: `- Primary framework: Vitest (vitest.config.ts) for the converted Node suites; Jest (jest.config.cjs) remains only for the coverage configuration until T6`
  - `workdocs/ai/project/TESTING.md:39` — new text: `- Isolation: per-file Vitest process (forks pool, isolate: true); Jest remaining uses its module registry`
  - `workdocs/ai/project/TESTING.md:44` — new text: `- Reports: workdocs/reports/coverage + html + junit (currently produced by Jest; T6 moves them to Vitest)`
  - `workdocs/ai/project/TESTING.md:49-50` — new text: `- vitest.config.ts; jest.config.cjs; workdocs/reports/jest.coverage.config.cjs; package.json test scripts (Vitest for all Node suites, per-package scripts point at the root config)` / `- tests/ tree, plugins/*/tests, harness-plugin-sdk/tests; .github/workflows/jest-coverage.yaml`
  - `workdocs/ai/project/STACK.md:44` — new text: `| Vitest (vitest.config.ts); Jest configs kept only for package coverage | unit + integration tests, including plugin package tests | package.json scripts.test:*; vitest.config.ts |`
  - `workdocs/ai/specs/.history/plugin-structure/checks.md:6` — new text: `Run creator: \`npx vitest run plugins/creator/tests\`` (or `npm --prefix plugins/creator run test:all`)
  - `workdocs/ai/artifacts/BUG-23-12-2026-19-usage-plugin-structure-spec-fails-on-cla.md:16` — new text: `npx vitest run tests/unit/structure` (T3, pending)
  - `workdocs/ai/specs/features/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin/checks.md:4,6` and `chat-regression-tests/*` — T3's pending list still applies (their files already run on Vitest).

## 8. Files and tests still naming Jest (work list for the next run)

Search: `git ls-files | grep -v '^workdocs/ai/' | xargs grep -Iln jest` → 91 files (excluding `workdocs/ai` itself, which is listed in section 7). Reasons:

- **Root Jest runner still present until T6**: `jest.config.cjs`, `tests/jest.home-parent.cjs`, `tests/jest.home-teardown.cjs`, `tests/jest.sequencer.cjs`, `tests/jest.temp-roots.cjs`, `package.json` (Jest scripts, `coverage`, Jest devDependencies), `package-lock.json`, `tsconfig.json` (`types: ["node", "jest"]`), `vitest.config.ts` (comment mirroring `jest.config.cjs`), `tests/vitest.setup.ts` (comment "Mirrors tests/jest.temp-roots.cjs"), `tests/unit/frontend/gen-ui/genui-plugin-shape.test.ts` (guards the old alias out of `jest.config.cjs`), `tests/unit/parity/baseline-inventory.test.ts` (baseline inventory includes `jest.config.cjs`), `tests/unit/structure/slots-entry.test.ts` and `tests/unit/structure/src-boundaries.structure.test.ts` (config guards include `jest.config.cjs`), `tests/unit/test-runner-partition.test.ts` (reads `jest.config.cjs`), `.github/workflows/jest-coverage.yaml`, `workdocs/reports/jest.coverage.config.cjs`, `.gitignore`, `.npmignore`, `.snyk`.
- **Package coverage scripts and their configs (kept until T6)**: `harness-plugin-sdk/package.json`, `harness-plugin-sdk/workdocs/reports/jest.coverage.config.cjs`, `harness-plugin-sdk/jest.config.cjs`, `harness-plugin-sdk/.gitignore`, `harness-plugin-sdk/.npmignore`, `harness-plugin-sdk/tsconfig.json` (`types: ["node", "jest"]`); `plugins/creator/{package.json,workdocs/reports/jest.coverage.config.cjs,jest.config.cjs,.gitignore,.npmignore}`, `plugins/files/{...same...}`, `plugins/gen-ui/{...same...}`, `plugins/memory/{...same...}`, `plugins/modlens/{...same...}`, `plugins/terminal/{...same...}`, `plugins/workflow/{...same...}`, `plugins/office/package.json` (coverage script), `plugins/rewind/{.gitignore,.npmignore}`, `plugins/sandbox-bwrap/{.gitignore,.npmignore}`.
- **CI badge links to the workflow file name**: `README.md`, `README.md:152` (coverage script row), `workdocs/2-Badges.md`, `workdocs/5-HowToUse.md` (coverage row), `workdocs/tutorials/Contributing.md` (`jest-environment-jsdom` dependency mention), `harness-plugin-sdk/README.md`, `plugins/creator/README.md`, `plugins/files/README.md`, `plugins/gen-ui/README.md`, `plugins/memory/README.md`, `plugins/modlens/README.md`, `plugins/providers/README.md`, `plugins/terminal/README.md`, `plugins/workflow/README.md`, and the same `workdocs/2-Badges.md` under `plugins/creator`, `plugins/files`, `plugins/gen-ui`, `plugins/memory`, `plugins/modlens`, `plugins/terminal`, `plugins/workflow`, `harness-plugin-sdk`.
- **IDE run configurations (not run by tests or CI)**: `.idea/runConfigurations/{All_Tests,Bundling_Tests,Integration_Tests,Unit Tests}.xml`, `.vscode/{launch,settings,tasks}.json`.
- **Source comments or literals, not runner config**: `src/ui/agent/UNUSED.md` (mentions the old alias in `jest.config.cjs`), `src/ui/harness/testing/harness-ui-testing.ts` (JSDoc about the Angular test preset), `src/ui/harness/workspaces/workspace-session-model.ts` (command regex includes the word `jest`), `plugins/voice/tests/unit/support.ts:287` (comment: `jest has no expect.poll`).

`plugins/creator/tools/.vendor/with-ai/**` and `workdocs/ai/**` are vendored/agent history and are not part of the work list of the repository runner.

## 9. Time before and after

| Scope | Before (Jest) | After (Vitest) |
|:--|:--|:--|
| 87 plugin/SDK files, root selection | 75.92 s Jest time, 79 s elapsed | 43 s elapsed (JSON run, 16 workers) |
| 13 packages own `test:all` / `test` | ~81 s sequential (providers alone 58.6 s with `--detectOpenHandles`, 3 failures at the 5 s default timeout) | `npm test` per package: 0.5–15 s; `providers` 14.98 s with all 363 tests passing |
| `npm run test:all` | T4: 132 s wall (Jest 13.82 s + Vitest 113.60 s) | 122 s / 125 s wall; Vitest `Duration 117.83 s` / `120.05 s`, Jest 0 suites |
| `npm run build:plugins` (gate) | — | 66–67 s, exit 0 |
| `resume-cas-atomic` | parent on Jest with nested Jest worker | 1.27 s, 4 tests passed including both real OS workers on Vitest |

## 10. Decisions flagged for review

- `DECISION FLAGGED FOR REVIEW: 8 package jest.config.cjs kept because workdocs/reports/jest.coverage.config.cjs requires them vs deleting all 37 package jest.config.cjs` — the package `coverage` scripts are still called by package `prepare-pr`/`prepare-release`; the 29 packages without a coverage config had their `jest.config.cjs` deleted, the 8 with one keep it until T6 moves coverage to Vitest.
- `DECISION FLAGGED FOR REVIEW: plugin package scripts run Vitest with --root ../.. and --passWithNoTests --maxWorkers=16 vs a package-local vitest.config.ts` — the root configuration already carries decorators, aliases, module isolation and setup; no package needed anything the root cannot give; the worker cap matches the root scripts (T4 contention evidence).
- `DECISION FLAGGED FOR REVIEW: generated scaffold config uses `oxc.decorator` legacy + metadata and a `.js` → `.ts` resolver alias vs a plain default config` — the scaffolded plugin's tests import the decorator models and the sources use `.js` import specifiers (nodenext); the generated config needs both to run the test outside the repo, and its test imports `vitest` explicitly instead of relying on globals.
- `DECISION FLAGGED FOR REVIEW: voice-health C16 moves `process.env.PATH = join(home, "empty")` to after the install finishes vs keeping it before the install` — in Jest the test's `process.env` copy does not reach Node's `spawn` PATH, while in Vitest `spawn("tar")` inherits the real process env and an empty PATH makes extraction fail (`code: "extract"`); all five assertions are unchanged and still prove the row changes from false to true and the harness does not mutate `process.env`.
- `DECISION FLAGGED FOR REVIEW: audit/inbox side-effect tests use `vi.resetModules()` instead of `jest.isolateModulesAsync` vs a custom module-isolation helper` — the tests only need a fresh import graph of `../../src/bundle.js` plus the external `@decaf-ts/core` service registry; the single assertion pair is unchanged and passes.
- `DECISION FLAGGED FOR REVIEW: board-github/board-jira `vi.mock("node:dns/promises", async () => await vi.importActual(...))` and `voice-health` async mock factory vs keeping synchronous `jest.requireActual`` — Vitest's `importActual` is async; assertions unchanged and both files pass.
- `DECISION FLAGGED FOR REVIEW: creator scaffold proof test outside the repository uses `tmpdir()` + `linkHostModules` symlink vs only the in-repository temp folder` — the task asks that the scaffolded plugin's test run outside the repository where dependencies are resolved through the host link; the new test proves `vitest/vitest.mjs run --config vitest.config.ts` succeeds there.
- `DECISION FLAGGED FOR REVIEW: `tests/unit/frontend/harness-ui/b9-standards.test.ts` flaked once in the first full-suite run (`ENOENT ... tests/unit/plugins/.loader-convenience-*` during its `walk("tests/unit")` while `plugin-loader-convenience` was creating its temp folder) vs a real failure` — repeated alone (10/10 passed) and in two later full `test:all` runs it passed; pre-existing race between two parallel ready-converted root tests, no source changed.
- `DECISION FLAGGED FOR REVIEW: `tests/integration/server/creator-scaffold.test.ts` known failure kept as baseline` — same `BUG-23-12-2026-20` service-key text difference; the other scaffold tests and the new outside test pass.

## 11. Changed files

- Config: `vitest.config.ts` (plugin/SDK includes, loud transform failure, comments), `jest.config.cjs` (converted-test ignore scan over plugin and SDK test roots), `tests/integration/core/workflow/vitest.worker.config.ts` (new), `tests/integration/core/workflow/jest.worker.config.cjs` (deleted).
- Converted tests and support: 87 files under `plugins/*/tests/**` and `harness-plugin-sdk/tests/**`; the only non-test files changed with them are `plugins/providers/tests/unit/cli/fake-query.ts` and `plugins/session-auto-resume/tests/integration/resume-scenario.ts` (the remaining support files needed no change).
- Package scripts/configs: 36 plugin `package.json` files, `harness-plugin-sdk/package.json`; 29 deleted `jest.config.cjs`; 8 kept (restored in `df73762f`): `harness-plugin-sdk`, `plugins/{creator,files,gen-ui,memory,modlens,terminal,workflow}`.
- Creator scaffold: `plugins/creator/src/backend/console/scaffold.ts`, `tests/integration/server/creator-scaffold.test.ts`, `tests/integration/server/fixtures/creator-outside-install.mjs`.
- Resume worker: `tests/integration/core/workflow/resume-cas-atomic.test.ts`, `tests/integration/core/workflow/resume-cas-worker.worker.ts`, `tests/integration/core/workflow/vitest.worker.config.ts`, deleted `jest.worker.config.cjs`.
- Docs: `AGENTS.md`, `README.md`, `plugins/browser/AGENTS.md`, `plugins/browser/README.md`, `src/backend/core/AGENTS.md`, `src/frontend/AGENTS.md`, `src/ui/stories/pages/session-fixture.ts`, `workdocs/5-HowToUse.md`, `workdocs/tutorials/Contributing.md`.
- Untouched on purpose: `src/**` product code, `plugins/creator/skills/**` (no Jest text), `workdocs/ai/**` (only the allowed output JSON and this report), root `jest.config.cjs`, root `package.json`, coverage configs and scripts, `README.md` badges.

## 12. Gates (final commit `df73762f`, clean tree)

- `npm run test:all` — exit 1 (only the known failures; Jest pass has no suites left)
```text
test:all:jest -> No tests found, exiting with code 0
test:all:vitest ->
 Test Files  4 failed | 853 passed | 12 skipped (869)
      Tests  6 failed | 5513 passed | 2 expected fail | 25 skipped (5546)
   Start at  15:41:47
   Duration  120.05s (transform 26.65s, setup 11.82s, import 389.34s, tests 1415.74s, environment 394ms)
```
  Failures: `tests/integration/server/creator-scaffold.test.ts` (`is installed by the creator...`, baseline), `tests/integration/server/live-route-coverage.test.ts` (baseline), `tests/integration/server/p9m-catalogue-live.test.ts` (baseline), `tests/unit/plugins/creator-scaffold.test.ts` ×3 (baseline `BUG-23-12-2026-20`).

- `npm test` / `npm run test:all` of three packages (final commit):
```text
plugins/board-github (unit tests):
 Test Files  2 passed (2)
      Tests  63 passed (63)
   Duration  455ms
EXIT=0

plugins/inbox (unit + integration tests):
 Test Files  6 passed (6)
      Tests  42 passed (42)
   Duration  362ms
EXIT=0

plugins/board (no tests):
No test files found, exiting with code 0
EXIT=0
```
  Extra check: `plugins/providers` `npm test` → 20 files, 363 tests passed (15.0 s), fixing the 3 baseline package timeouts.

- `npm run build:plugins` — exit 0, 67 s (last line `Command - Scripts built successfully.` for `@decaf-ts/harness-workspaces`).

- `npx vitest run tests/unit/structure` — exit 0
```text
 Test Files  29 passed (29)
      Tests  307 passed (307)
   Duration  2.50s (transform 3.12s, setup 640ms, import 8.39s, tests 9.13s, environment 2ms)
```

- `npx eslint . --ignore-pattern 'angular-lib/**'` (local binary `./node_modules/.bin/eslint`, as in T3/T4 where bare `npx` is intercepted) — exit 0.

- `npx tsc -p tsconfig.json --noEmit` — exit 0.

- Affected gate for the resume worker: `vitest run tests/integration/core/workflow/resume-cas-atomic.test.ts --maxWorkers=1` — exit 0, 4 passed.

- Plugin scope JSON comparison: 87 files, 1071 tests, 0 missing, 0 extra, 0 per-file count mismatches against `baseline-t5-plugins-jest.json`.

## Tokens

- planner: not available
- implementer: not available

## Documented symbols

No public product symbol added or changed. Documentation/comments updated in: `plugins/creator/src/backend/console/scaffold.ts` (generated script/config constants; no public signature change), `vitest.config.ts`, `jest.config.cjs`, `tests/integration/core/workflow/resume-cas-worker.worker.ts`, `tests/integration/core/workflow/vitest.worker.config.ts`, `tests/integration/server/fixtures/creator-outside-install.mjs`, `tests/integration/server/creator-scaffold.test.ts`, `plugins/providers/tests/unit/cli/fake-query.ts` (`fakeQuery` JSDoc runner name), `plugins/voice/tests/unit/voice-health.test.ts` (C16 ordering comment), `src/ui/stories/pages/session-fixture.ts` (module summary), and the tracked docs/README/AGENTS tables listed in section 7.

STATUS: DONE
