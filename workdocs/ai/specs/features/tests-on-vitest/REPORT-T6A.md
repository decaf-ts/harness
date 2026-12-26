# REPORT T6A — the `support` folder and the coverage workflow file

- Branch: `tmp/tests-vitest` (worktree `/home/demerson/development/pdm/harness/.claude/worktrees/tests-vitest`)
- Starting commit: `42b86eab`
- Commits:
  - `040bb7b1` `DECAF-895 test(tests): move the Vitest setup helpers into tests/support`
  - `79877ea2` `DECAF-895 ci(ci): run the coverage job in the repository workflow`
  - `7c2875af` `DECAF-895 ci(ci): reproduce the reusable-actions master coverage job`
- Result: the Vitest setup helpers live under `tests/support`, the dead root helper is deleted, and `.github/workflows/jest-coverage.yaml` holds the coverage job itself with the report action reading the JSON report instead of running tests. No Jest file, script, manifest or coverage configuration was touched; no package was installed.

## Item 6 — `tests/` support folder

- Moved:
  - `tests/vitest.setup.ts` -> `tests/support/vitest.setup.ts`
  - `tests/vitest.global-setup.ts` -> `tests/support/vitest.global-setup.ts`
- Updated references:
  - `vitest.config.ts:85-86` (`setupFiles` and `globalSetup` paths)
  - `tsconfig.vitest.json:11-12` (`include`)
  - `tests/integration/core/workflow/vitest.worker.config.ts` extends the root config, so it picks the new paths with no edit.
- Deleted `tests/workspace-target.ts` after proving no importer:
  - `git grep -n "workspace-target\|loadWorkspaceModule\|WorkspaceTargetEnvKey"` returns only the file itself and `tests/integration/core/session/reloaded-context-update.test.ts:16` (`const WORKSPACE_ID = "workspace-target"`, an unrelated literal).
  - `TEST_TARGET` in the scripts was not changed.
- Jest setup files at the root (`tests/jest.home-parent.cjs`, `tests/jest.home-teardown.cjs`, `tests/jest.sequencer.cjs`, `tests/jest.temp-roots.cjs`) stay until Jest leaves.
- No test file changed folder.

### Helpers imported across top-level areas (left in place, for the owner)

Counts are distinct test files (suites) importing the helper, and distinct test directories. `llm-adapters.ts` was already in `tests/support`.

| Helper | Test files | Areas |
|:--|--:|:--|
| `tests/integration/server/server-support.ts` | 212 | integration, parity, unit |
| `tests/integration/server/terminal-server-support.ts` | 100 | integration, parity, unit |
| `tests/integration/server/plugins-v2-support.ts` | 21 | integration, parity |
| `tests/integration/terminal/support.ts` | 6 | integration, parity |
| `tests/support/llm-adapters.ts` | 13 | integration, unit |
| `tests/unit/core/helpers.ts` | 32 | integration, unit |
| `tests/unit/core/subagent/support.ts` | 7 | integration, unit |
| `tests/unit/core/tools/support.ts` | 347 | integration, unit |
| `tests/unit/plugins/files/extras-support.ts` | 2 | integration, unit |
| `tests/unit/plugins/terminal/support.ts` | 9 | integration, unit |

The other helpers under `tests/unit` and `tests/integration` are imported only inside their own folder (`support.ts`, `*-support.ts`, `scenarios`, fixtures) and stay there.

Affected check: `./node_modules/.bin/vitest run tests/unit/test-runner-partition.test.ts tests/unit/core/llm/selector.test.ts --maxWorkers=4` -> 2 files, 16 tests passed.

## Item 4 — `.github/workflows/jest-coverage.yaml`

The file keeps its name and trigger (`pull_request` on `master`/`main`, `workflow_dispatch`) and now holds the job instead of calling `decaf-ts/reusable-actions/.github/workflows/jest-coverage.yaml@master`.

Line-by-line in short:

- `name: 'Test Coverage'` — unchanged.
- `on:` — unchanged trigger: `pull_request` (`branches: [master, main]`) and `workflow_dispatch`.
- `concurrency:` — same as the shared workflow: group `jest-coverage-${{ github.repository }}-${{ github.ref }}`, `cancel-in-progress: true`.
- `jobs.coverage.runs-on: ubuntu-latest`, matrix `node-version: [22]`, same `if:` (`pull_request` or `workflow_dispatch`) — copied from the shared job.
- `Checkout` (`actions/checkout@v4`) and `Use Node.js` (`actions/setup-node@v4`, same matrix value) — same setup action and input.
- `Cache dependencies` and `Cache Build` — same `actions/cache@v4` paths and keys; `npm ci`; `npm run build:prod` on a build-cache miss.
- `Login to GitHub Container Registry` — same login step with `GH_PAT`/`GH_TOKEN` fallback to `GITHUB_TOKEN`.
- `Prepare integration-test infra` — same `npm run prepare-it-tests --if-present`.
- `npm run coverage` — same command; its exit code still enforces the thresholds.
- `Tests ✅` / `Tests 🚨` — same `POST .../statuses/${{ github.sha }}` calls with `"context": "tests"`, success/failure states and run target URL.
- `artiomtr/jest-coverage-report-action@v2` — runs only on `pull_request`, same `github-token: ${{ secrets.GITHUB_TOKEN }}` and `threshold: 0` (report-only; thresholds stay in `npm run coverage`). New inputs:
  - `coverage-file: workdocs/reports/data/report.json`
  - `base-coverage-file: workdocs/reports/data/report.json`
  - `skip-step: all`

Why this never calls a test command (action source at tag `v2`, downloaded to the job temp folder):

- `src/stages/getCoverage.ts`: `runTest` and `installDependencies` are skipped whenever `coverageFilePath` is set. With `coverage-file` set, the head branch is never checked out (`src/run.ts` `switchToHead` skips when `options.coverageFile` is set) and its report is read from the file.
- `src/run.ts` `switchToBase` skips when `options.baseCoverageFile` is set; with `base-coverage-file` set, the base branch is never checked out and its report is read from that file (`getCoverage` skips install and test because `coverageFilePath` is set for base too).
- Therefore on the first pull request, when the base branch still has Jest, and on later ones, the action runs neither `npx jest` nor any test script. `skip-step: all` is a second guard: even if `coverage-file` were missing, the action fails reading the report instead of running the default `test-script` (`npx jest` in `action.yml`).
- Consequence: the base comparison is opted out; the action compares the head report against the same report (`coverage-file` and `base-coverage-file` point at the same file). This is the documented opt-out in the action README ("Opt-out coverage comparison features"). Comparing against the base would require a second report produced from the base branch.

Proof that can be done here:

- All five inputs used (`github-token`, `threshold`, `coverage-file`, `base-coverage-file`, `skip-step`) exist in `action.yml` of `artiomtr/jest-coverage-report-action@v2` (`unknown inputs: []`).
- JSON fields: Vitest 4.1.12 `JsonReporter` (`node_modules/vitest/dist/chunks/index.UpGiHP7g.js:3522-3612`) writes `numTotalTestSuites`, `numPassedTestSuites`, `numFailedTestSuites`, `numPendingTestSuites`, `numTotalTests`, `numPassedTests`, `numFailedTests`, `numPendingTests`, `numTodoTests`, `snapshot`, `startTime`, `success`, `testResults`, `coverageMap`. The action's `typings/JsonReport.ts` also declares `numRuntimeErrorTestSuites`, `wasInterrupted` and optional `openHandles`; Vitest does not emit the first two (and `openHandles` is unused). The only runtime use of `numRuntimeErrorTestSuites` is `src/stages/createReport.ts:36`, inside the `testsFailed` argument of `formatErrors`, whose output is empty when `errors` is empty and there are no threshold results; threshold is `0` and the report is read from a file, so the normal path does not surface it. This remains a known mismatch to watch when the coverage runs.
- `actionlint`: not installed (`which actionlint` empty). YAML parse: parsed with the installed `yaml` Node package -> top-level keys `name`, `on`, `concurrency`, `jobs`; 12 steps; also parsed with Python PyYAML (keys `name`, `on` read as `True` by YAML 1.1, `concurrency`, `jobs`).

What stays unproven until `npm run coverage` runs on Vitest:

- That `npm run coverage` writes `workdocs/reports/data/report.json` with `coverageMap` (the JSON reporter config belongs to the coverage work, blocked on installing `@vitest/coverage-istanbul`).
- That the action parses the real Vitest JSON on GitHub and publishes the comment/annotations without error (including the missing `numRuntimeErrorTestSuites`/`wasInterrupted` above).
- That the report exists after the coverage command's file cleanup (`rimraf ./workdocs/reports/data/*.json`) and in the runner environment.
- That the report paths in `release-on-tag.yaml`, `publish-on-release.yaml` and the README links resolve after the coverage move (`workdocs/reports/html/test-report.html`, `workdocs/reports/coverage/lcov-report/index.html`, `workdocs/reports/junit/junit-report.xml`, `workdocs/reports/data`); not touched in this run.

## Item 4, second version

The first version (`79877ea2`) was copied from a stale local checkout. Where the old version was read: `/home/demerson/development/pdm/decaf/decaf-ts/reusable-actions/.github/workflows/jest-coverage.yaml` at HEAD `8896e8b` (its last change to that file was `3ce3b3f`), which is behind `master` and had the old `coverage` job. Do not trust that local copy for the current shared workflow.

The live version was read from `https://raw.githubusercontent.com/decaf-ts/reusable-actions/master/.github/workflows/jest-coverage.yaml` (last change `e21e3a2f`, 2026-12-14); it is byte-identical to the saved `shared-jest-coverage-master.yaml` in this folder (`diff -u` empty). Commit `7c2875af` reproduces it with only the three allowed changes: this repository's caller triggers (`pull_request` on `[master, main]` and `workflow_dispatch`), the input replaced by its default (`node-version: "24"`), and the report step (`coverage-file`, `base-coverage-file`, `skip-step` and the matching comment).

Second version, line by line in short:

- `name: 'CI'` — from the master shared workflow.
- `on:` — this repository's triggers: `pull_request` on `[master, main]` and `workflow_dispatch`; no `workflow_call` and no `inputs`.
- `concurrency:` — `ci-${{ github.repository }}-${{ github.ref }}`, `cancel-in-progress: true` (master's group, not the old `jest-coverage-...`).
- `jobs.build-test` — job name from master; `runs-on: ubuntu-latest`.
- `permissions:` — master's block: `contents: read`, `statuses: write`, `checks: write`, `pull-requests: write`.
- `if:` — same `pull_request`/`workflow_dispatch` guard.
- `Set up Node.js` — `decaf-ts/reusable-actions/actions/node-setup@master` with `node-version: "24"` (the default of the replaced input). No checkout, setup-node, cache or `npm ci` steps in this file.
- `Prepare integration-test infra` — `npm run prepare-it-tests --if-present`.
- `npm run build:prod` — always runs (no build cache step).
- `npm run coverage` — same command and exit-code threshold enforcement.
- `Tests ✅` / `Tests 🚨` — same `POST .../statuses/${{ github.sha }}` with `context: tests`.
- `artiomtr/jest-coverage-report-action@v2` — same `if` on `pull_request`, `github-token`, `threshold: 0`, plus `coverage-file`, `base-coverage-file` and `skip-step: all`.
- No GitHub Container Registry login and no `GH_PAT`/`GH_TOKEN` use (they were only in the stale copy).

`node-setup` source checked at master (`https://raw.githubusercontent.com/decaf-ts/reusable-actions/master/actions/node-setup/action.yml`): the composite action runs `Checkout` (`actions/checkout@v7`, `fetch-depth` default `"1"`, token default `github.token`), `Use Node.js` (`actions/setup-node@v7` with `node-version`, `cache: npm`, `cache-dependency-path` default `**/package-lock.json`), and `Install dependencies` (`npm ci`, `if: inputs.install == 'true'`, `install` default `"true"`). So the single `node-setup` step does the checkout and the install.

YAML parse at `7c2875af`: Node `yaml.parse` OK — top-level keys `name`, `on`, `concurrency`, `jobs`; job `build-test`; 7 steps.

What stays unproven is unchanged from the first version: the report file, the action parsing the real Vitest JSON on GitHub, and the report links until `npm run coverage` runs on Vitest.

## Decisions flagged for review

- `DECISION FLAGGED FOR REVIEW: no explicit permissions block in jest-coverage.yaml vs checks: write / pull-requests: write / contents: read` — superseded by the second version: the `permissions` block now comes from the master shared workflow (`contents: read`, `statuses: write`, `checks: write`, `pull-requests: write`).
- `DECISION FLAGGED FOR REVIEW: action tag bumped from v2.0-rc.1 to v2` — the task asks for `artiomtr/jest-coverage-report-action@v2`; the source was read at tag `v2`.
- `DECISION FLAGGED FOR REVIEW: base comparison opted out with base-coverage-file pointing at the same report vs producing a base-branch report` — producing a base report would require checking out the base branch and running a test command there, which would call the base's Jest on the first pull request; the task requires never calling Jest.

## Gates (test, eslint and tsc at `79877ea2`; workflow-only commit `7c2875af` after; YAML parse re-run at `7c2875af`, clean tree)

The test, eslint and tsc runs below were made at `79877ea2`; `7c2875af` changes only `.github/workflows/jest-coverage.yaml`, covered by the YAML parse in the second-version section above.

- `npm run test:all` — exit 1 (the 6 known failures, same counts as T5)
```text
Test Files  4 failed | 853 passed | 12 skipped (869)
     Tests  6 failed | 5513 passed | 2 expected fail | 25 skipped (5546)
  Start at  15:54:56
  Duration  117.74s (transform 24.59s, setup 11.89s, import 395.54s, tests 1368.00s, environment 386ms)
```
  Failures: `tests/integration/server/creator-scaffold.test.ts`, `tests/integration/server/live-route-coverage.test.ts`, `tests/integration/server/p9m-catalogue-live.test.ts`, and `tests/unit/plugins/creator-scaffold.test.ts` ×3.

- `./node_modules/.bin/eslint . --ignore-pattern 'angular-lib/**'` — exit 0 (no output).

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` — exit 0 (no output).

- `node -e` `yaml.parse` of `.github/workflows/jest-coverage.yaml` — OK: keys `name`, `on`, `concurrency`, `jobs`; 12 steps. `actionlint` not installed.

- `./node_modules/.bin/vitest run tests/unit/test-runner-partition.test.ts tests/unit/core/llm/selector.test.ts --maxWorkers=4` — exit 0, 2 files, 16 tests passed.

## Tokens

- planner: not available
- implementer: not available

## Documented symbols

No public product symbol added or changed. Workflow comments and comments in the touched configs mention the new paths; `vitest.config.ts` and `tsconfig.vitest.json` only changed path strings.

STATUS: DONE
