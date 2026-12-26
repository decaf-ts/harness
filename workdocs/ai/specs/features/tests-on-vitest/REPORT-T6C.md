# REPORT T6C — review fixes for the Vitest migration

- Branch: `tmp/tests-vitest` (worktree `/home/demerson/development/pdm/harness/.claude/worktrees/tests-vitest`)
- Starting commit: `b43b9fd9`
- Final head: `877dbb62`; tracked tree clean (`git status --short` empty).
- Commits:
  - `fd1aafd5` `DECAF-895 test(tests): isolate the two-writer decaf modules and keep line numbers`
  - `013b4b7e` `DECAF-895 test(tests): drop package coverage scripts where packages have no tests`
  - `91925811` `DECAF-895 test(tests): size coverage workers from available cores` (also carries the five `.idea` run-configuration deletions; they were already staged from the item 7 edit)
  - `1b063836` `DECAF-895 ci(ci): note head and base use the same coverage report`
  - `8f1b44cf` `DECAF-895 test(tests): remove the JetBrains Jest run configurations` (guard exceptions removed; deletions landed in `91925811`)
  - `f6593f9b` `DECAF-895 docs(tests): explain opening the HTML report and drop removed IDE test runs`
  - `16df6fa2` `DECAF-895 test(tests): keep untested source specs in coverage with projects`
  - `877dbb62` `DECAF-895 test(tests): cap coverage workers at 20% of cores`
- No install, no push, no assertion loosened.

## 1. MAJOR — the two-writer isolation is real now

Cause: `vi.resetModules()` only resets modules in Vitest's Vite graph. `@decaf-ts/core`, `@decaf-ts/injectable-decorators` and the decorator metadata packages are externalized, so `otherProcess()` got new `src` modules over the same `Adapter`/`Repository`/`Service` caches; the two "writers" shared one cache.

Fix (`vitest.config.ts`, commit `fd1aafd5`):

- `test.projects`:
  - `main`: all existing includes; excludes `tests/integration/core/session/two-writers.test.ts` and `tests/integration/core/schedule/one-scheduler.test.ts`.
  - `isolated-decaf`: only those two files, with `server.deps.inline: [/\/node_modules\/@decaf-ts\/(core|decoration|db-decorators|decorator-validation|injectable-decorators)\//]`. The inline regex matches the absolute module id (`/node_modules/@decaf-ts/...`), not the bare package name; otherwise externalization wins. `vi.resetModules()` now reloads those packages, giving each `otherProcess()` its own `Adapter`/`Repository`/`Service` instances while the rest of the suite keeps them external (plugin entries and harness still share one ESM instance).
- Root `test.include: []` (commit `16df6fa2`): Vitest appends `test.include` to its hard-coded coverage excludes. With projects and no root include, Vitest supplied its default `*.spec.ts` glob there and silently dropped all 166 `src/ui/**/*.spec.ts` files from coverage (752 -> 586 files). The empty root include keeps the measured set at 752 files; the project includes below select tests.
- `tests/integration/core/workflow/vitest.worker.config.ts`: drops `projects` from the copied root config so the CAS worker config still runs one file.
- `tests/unit/test-runner-partition.test.ts`: reads the project includes/excludes instead of a single root include; same assertions (every Node test file selected by Vitest, every selected file imports `vitest`, no tracked file/script/manifest names Jest outside exceptions).
- `tests/integration/core/session/two-writers.test.ts`: the second writer is opened before the first writer creates and seeds the session, so the second process must discover the session row and events from disk. Without that order, emptying `loadRecords` alone still passed because `skipTakenSeq` bumped `lastSeq`; the stronger order makes that path asserted (same test name, same assertions).
- Vitest prints Vite `Sourcemap for ".../node_modules/@decaf-ts/...js" points to missing source files` warnings once per inlined package file; the tests pass and the warnings are from the shipped package source maps, not from this repository.

Mutation proof (applied temporarily to `src/backend/core/persistence/fsStore.ts`, then restored from a copy; `git diff --stat` on the file empty afterwards):

```bash
# baseline, no mutation
./node_modules/.bin/vitest run tests/integration/core/session/two-writers.test.ts \
  tests/integration/core/schedule/one-scheduler.test.ts --maxWorkers=4
# EXIT=0
# Test Files  2 passed (2)
# Tests  4 passed (4)

# Mutation A: exclusive claim disabled: writeFile(file, "", { flag: "wx" }) -> writeFile(file, "")
# EXIT=1
# FAIL  |isolated-decaf| tests/integration/core/session/two-writers.test.ts > ... > fs: many appends at the same time never replace an event
# AssertionError: expected 10 to be 20 // Object.is equality
# Test Files  1 failed | 1 passed (2)
# Tests  1 failed | 3 passed (4)

# Mutation B: loadRecords loop emptied (loop body replaced with a comment)
# EXIT=1
# FAIL  |isolated-decaf| tests/integration/core/session/two-writers.test.ts > ... > fs: many appends at the same time never replace an event
# AssertionError: expected 'Untitled session' to be 'kept' // Object.is equality
# Test Files  1 failed | 1 passed (2)
# Tests  1 failed | 3 passed (4)
```

Coverage now records the formerly dead lines (final `npm run coverage`, `workdocs/reports/coverage/coverage-final.json`, 752 files):

- `fsStore.ts` statements: line 60 `13` hits, line 61 `13`, line 87 `87`, line 88 `87`;
- branches: `if@60:[13,0]`, `if@86:[15,87]`, `binary-expr@86:[102,88]`.

### Other tests that used `jest.isolateModules` / `resetModules` — checked individually

No `jest.isolateModules` remains (`git grep isolateModules` empty). Every `resetModules` site:

| Site | What it needed | Verdict |
|:--|:--|:--|
| `tests/integration/core/session/other-process.ts` | second copy of external `@decaf-ts/*` caches | fixed above with the inlined `isolated-decaf` project |
| `tests/integration/server/plugin-source-uninstall-persistence.test.ts`, `plugins-status-shape.test.ts`, `plugins-toggle-persistence.test.ts`, `wp9-config-runtime.test.ts` | cold boot | `resetHarnessProcessState()` explicitly clears `Injectables` service instances, `Repository._cache`, `Adapter._cache`, `DecafCoreModule._persistence` and `Metadata` flavour buckets before `resetModules()`; it does not rely on reloading node_modules packages. Valid; tests pass in the full run. |
| `tests/unit/core/llm/selector.test.ts`, `llm-default-selection.test.ts` | fresh `LlmSelector` registry | `withIsolatedModules` calls external `Injectables.reset()` / `setRegistry()` around `resetModules()`; valid; tests pass. |
| `tests/unit/core/tools/builtin-allowlist-env.test.ts`, `string-array-indexed.test.ts` | fresh tool registration/env read | `resetModules()` reloads the `src` modules (`ToolRegistry`, builtins, string-array), which read env at import; no node_modules package copy is involved; tests pass. |
| `plugins/audit/tests/unit/audit-bundle-side-effect.test.ts`, `plugins/inbox/tests/unit/inbox-bundle-side-effect.test.ts` | fresh `src/bundle.js`, then assert it registers in the single `@decaf-ts/core` `Service` registry | one test per file in a fresh Vitest worker; the registry is empty before the import; external `Service` does not need a second copy; tests pass. |
| `plugins/git/src/ui/transport/shared-events.spec.ts` | two module instances of the local `./shared-events` source module for two "tabs" | Vite graph module; not a node_modules package; reset reloads it correctly; specs pass. |

## 2. MAJOR — package coverage in all 9 packages

Before (all 9 run with the current `vitest.package-coverage.config.ts`):

| Package | Has `tests/` | Result before | Exit |
|:--|:--:|:--|--:|
| `harness-plugin-sdk` | 13 files | Statements 49.31% (216/438), Branches 46.11% (166/360), Functions 60.49% (49/81), Lines 51.89% (192/370); below thresholds | 1 |
| `plugins/creator` | 14 files | 14 files / 131 passed + 8 skipped (139); 80.04 / 67.32 / 81.91 / 82.77; all thresholds met | 0 |
| `plugins/files` | none | crash: `Error: "./ui/shell" is not exported under the conditions ["node", "development", "import"] from package .../@decaf-ts/harness-core` | 1 |
| `plugins/gen-ui` | none | same `"./ui/shell" is not exported` crash | 1 |
| `plugins/memory` | none | same crash | 1 |
| `plugins/modlens` | none | same crash | 1 |
| `plugins/office` | none | no crash, no tests run; Statements 0% (0/705), Branches 0% (0/538), Functions 0% (0/125), Lines 0% (0/668); thresholds fail | 1 |
| `plugins/terminal` | none | same `"./ui/shell" is not exported` crash | 1 |
| `plugins/workflow` | none | same crash | 1 |

Fix (commit `013b4b7e`): removed the `coverage` script and its step from `prepare-pr` / `prepare-release` in the 7 packages with no `tests/` of their own (`files`, `gen-ui`, `memory`, `modlens`, `office`, `terminal`, `workflow`). Their tests live in the root suite and the package script only crashed on untested `src/ui` or measured 0% with no tests. `vitest.package-coverage.config.ts` stays for the two packages with package tests.

After:

| Package | Result after | Exit |
|:--|:--|--:|
| `harness-plugin-sdk` | rerun: 51.89 lines / 49.31 statements, 60.49 functions / 46.11 branches (unchanged, real below-threshold coverage; not a crash) | 1 |
| `plugins/creator` | rerun: 14 files / 139 tests (131 passed, 8 skipped); 82.77 lines / 80.04 statements / 81.91 functions / 67.32 branches; thresholds met | 0 |
| `files`, `gen-ui`, `memory`, `modlens`, `office`, `terminal`, `workflow` | `npm --prefix <pkg> run coverage` -> `Missing script: "coverage"` (script removed; no tests/own UI measurement) | 1 (npm missing script) |

## 3. MINOR — PluginLoaderService transform keeps its line count

`vitest.config.ts` transform now finds the `isCommonJsHost` block with `match`, counts its lines (6), emits `function isCommonJsHost() {` / `return false;` plus one `    //` line per remaining original line and `}`. Verified with the real source:

```text
{ matchedLines: 6, replacementLines: 6, sameLines: true }
```

File `src/backend/plugins/PluginLoaderService.ts` has 6356 source lines; the final coverage map has 2403 statements, max line 6352; line 1698 (`return false;`) hit 749 times, and lines 1708-1710 map to the next function body as in source (no 3-line shift).

## 4. MINOR — opening the HTML test report

Documented in `README.md:163`, `workdocs/5-HowToUse.md:84` and every `For Developers.md` copy (line 130): the report loads its assets as ES modules, so `file://` shows a blank page; serve it with `npx vite preview --outDir workdocs/reports/html` and open the printed URL. Assets were not inlined (kept the `@vitest/ui` reporter output unchanged). Commit `f6593f9b`.

## 5. MINOR — coverage worker count from cores

`package.json` `coverage` now uses `--maxWorkers=20%` (commit `877dbb62`; intermediate `91925811` used `25%`). Machine has 32 cores (`os.availableParallelism()`): 20% = 6 workers; 25% = 8 workers; 50% = 16 workers. Checked here:

- 50% (16 workers) — T6B first full coverage run hit 30 s timeouts in `plugins/providers/tests/unit/providers-controller.test.ts` and `tests/integration/core/providers/provider-credential-onboarding.test.ts`;
- 25% (8 workers) — full coverage run at `16df6fa2` hit 3 timeouts in `providers-controller.test.ts` (3 tests timed out at 30000 ms) and a 288.01 s duration;
- 20% (6 workers) — final `npm run coverage`: finished in **300.48 s** with only the 6 known failures (4 failed files/853 passed/12 skipped; 6 failed/5514 passed/2 expected fail/25 skipped of 5547 tests), exit 1 for the known failures and the coverage thresholds. Coverage totals stayed at the B0 comparison: Statements 37.66% (24963/66285), Branches 50.52% (15752/31179), Functions 33.36% (4601/13791), Lines 38.42% (23327/60700), measured files 752.

No test timeout was raised.

## 6. MINOR — workflow comment on same head/base report

`.github/workflows/jest-coverage.yaml:81-83` now says head and base read the same `workdocs/reports/data/report.json`, so the pull request comment always shows no change; it is a report of the head coverage, not a base comparison. YAML parse OK (7 steps). Commit `1b063836`.

## 7. MINOR — JetBrains run configurations removed

Deleted the five `.idea/runConfigurations` files that started `node_modules/jest` (`All Tests.run.xml`, `All_Tests.xml`, `Bundling_Tests.run.xml`, `Integration_Tests.run.xml`, `Unit Tests.run.xml`) and removed their five exceptions from `tests/unit/test-runner-partition.test.ts`; the guard passes (3 tests). The `For Developers.md` WebStorm section no longer lists those deleted test configurations (same commit family as item 4). The remaining `.idea` run configurations (build, coverage, docs, etc.) do not name Jest.

## Gates / commands run

- `npm run coverage` (head `877dbb62`) — **exit 1** (6 known failures + thresholds below; reports written)
```text
 Test Files  4 failed | 853 passed | 12 skipped (869)
      Tests  6 failed | 5514 passed | 2 expected fail | 25 skipped (5547)
   Duration  300.48s (transform 38.12s, setup 8.00s, import 348.62s, tests 1226.47s, environment 337ms)
Statements   : 37.66% ( 24963/66285 )
Branches     : 50.52% ( 15752/31179 )
Functions    : 33.36% ( 4601/13791 )
Lines        : 38.42% ( 23327/60700 )
ERROR: Coverage for lines (38.42%) does not meet global threshold (79%)
ERROR: Coverage for functions (33.36%) does not meet global threshold (81%)
ERROR: Coverage for statements (37.66%) does not meet global threshold (77%)
ERROR: Coverage for branches (50.52%) does not meet global threshold (60%)
EXIT=1
```
  Failed files: `tests/integration/server/creator-scaffold.test.ts`, `tests/integration/server/live-route-coverage.test.ts` (no `dist/` in this worktree; moved aside), `tests/integration/server/p9m-catalogue-live.test.ts`, `tests/unit/plugins/creator-scaffold.test.ts` (3 tests). `workdocs/reports/data/report.json` written with 752-file `coverageMap`.
- `./node_modules/.bin/vitest run tests/unit/test-runner-partition.test.ts tests/integration/core/session/two-writers.test.ts tests/integration/core/schedule/one-scheduler.test.ts --maxWorkers=2` — **exit 0**, 3 files / 7 tests passed.
- `./node_modules/.bin/vitest run tests/integration/core/workflow/resume-cas-atomic.test.ts --maxWorkers=2` — **exit 0**, 1 file / 4 tests passed (worker config with projects removed).
- `./node_modules/.bin/vitest run tests/unit/plugins/plugin-capabilities.test.ts tests/unit/module-singletons.test.ts tests/unit/test-runner-partition.test.ts tests/integration/core/session/two-writers.test.ts tests/integration/core/schedule/one-scheduler.test.ts --maxWorkers=4` — **exit 0**, 5 files / 19 tests passed.
- Mutations A/B — **exit 1** each; baseline **exit 0** (commands and output in item 1).
- Package coverage before/after — commands above; `creator` exit 0, `harness-plugin-sdk` exit 1 real thresholds, 7 removed scripts report `Missing script: "coverage"`.
- `git grep -n -i -w jest` word-boundary scan: only the documented exceptions remain (workflow action name, badges pointing at `jest-coverage.yaml`, `package-lock.json` for `@decaf-ts/for-testing`'s jest, `src/**` comments, `plugins/open-with/src/backend/discovery.ts`, `UPSTREAM_REFS.md`, two kept test titles, the partition guard itself). The five `.idea` exceptions are gone.
- `./node_modules/.bin/eslint . --ignore-pattern 'angular-lib/**'` — **exit 0** (no output).
- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` — **exit 0** (no output).
- Node `yaml.parse` of `.github/workflows/jest-coverage.yaml` — OK, 7 steps.

## Decisions / notes

- Chose Vitest projects with path-matching `server.deps.inline` for the two writer files instead of a real child process: keeps the source coverage (lines 60/87 hit again), avoids IPC wrappers over `SessionLogService`/`ScheduleService`, and needs no test API change beyond opening the second writer before session creation.
- Empty root `test.include` is needed only because Vitest adds it to coverage excludes; it is explained in `vitest.config.ts`.
- Package coverage removed only from packages with no `tests/` (the reviewer's first option); `plugins/office` also had zero tests and a pre-existing broken coverage script.
- 20% coverage workers instead of 50%: 50% (16) and 25% (8) both hit timeouts under full instrumentation here; 20% (6) passed with only the six known failures.

## Tokens

- planner: not available
- implementer: not available

## Documented symbols

No product source changed. Docs/comments updated: `vitest.config.ts`, `tests/unit/test-runner-partition.test.ts`, `tests/integration/core/session/two-writers.test.ts`, `tests/integration/core/workflow/vitest.worker.config.ts`, `README.md`, `workdocs/5-HowToUse.md`, the `For Developers.md` copies, `.github/workflows/jest-coverage.yaml` (comment), package coverage scripts; `.idea` Jest run configurations removed.

STATUS: DONE
