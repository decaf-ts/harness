# BUG-21-12-2026-29-integration-suites-fail-with-all-plugins-built - report

**Base commit:** 8086bd87be57823cc026c649a2152bdb74a493db

Other tasks commit on this branch. Review only the commits listed under `## Resolution`.

## Playbook: small-fix

Applied per cause; each one touches at most 2 files. All 8 suites were reproduced on a clean clone of
`6150a33` with its own `lib/` and plugin builds and a copy of `node_modules`.

## Decision

Owner constraint: `src/server/**` and `src/core/**` are not changed. No source file was changed.

| Suite | Cause | Result |
|---|---|---|
| provider-connection-test-success | saving a provider now lists its models to detect the fast tier (`0467793`), one more request | fixed |
| provider-credential-regression | the same request really left for the network, up to 8 s per save, and four saves exceed 30 s | fixed |
| p9v-plugin-contributions-live | the probe of `FilesController` used `/files/settings`, which moved to the always-served `FilesSettingsController` (`40571cde`) | fixed |
| plugin-loader-d1-residual | the snapshot digest includes the symlink mode (`8cf81bde`); the test did not | fixed |
| p9m-catalogue-live, inventory | `browser` and `open-with` were missing from the e2e plugin matrix | fixed |
| p9m-catalogue-live, catalogue | event handlers of the browser plugin have no description | open, held by another task |
| workflow-rest-journey | no DeepSeek model has a price | open, API |
| plugin-add-remove-symmetry | always-served settings entries stay in the catalogue after a disable | open, needs a decision |
| evals-regex-redos | `node_modules/node_modules` links to itself in the local install | no code change |

Details and proof of the open ones: `workdocs/ai/artifacts/BUG-21-12-2026-29-integration-suites-fail-with-all-plugins-built.md`, "Causes".

DECISION FLAGGED FOR REVIEW: `plugin-add-remove-symmetry` left failing vs accepting exactly the five always-served entries in the test (recommended) or dropping them from the catalogue on disable - the first exempts entries from an assertion, which the task forbids.

DECISION FLAGGED FOR REVIEW: provider saves answered by a mock in the regression suite vs a longer timeout - a timeout would keep real requests to a public address.

Note: outside the tests, saving a provider whose host does not answer also waits up to 8 s (`PROVIDER_TEST_TIMEOUT_MS`, `ProvidersService.detectFastModels`).

## Files to change

- tests/integration/core/providers/provider-connection-test-success.test.ts
- tests/integration/core/providers/provider-credential-regression.test.ts
- tests/integration/server/p9v-plugin-contributions-live.test.ts
- tests/unit/plugins/plugin-loader-d1-residual.test.ts
- tests/e2e/phase2-plugin-matrix.e2e.ts

## Baseline gates

The 8 suites: `evidence/before-after.txt`. All 8 failed before.

## Complexity

4 - test files only, five independent causes.

## Regression test

required: the listed suites themselves; no new test.

## Resolution

- `48bbcd4`: provider suites. The first now also asserts the single request made by the save.
- `1f66554`: `FilesController` is probed on `GET /files/search`.
- `120e27d`: the expected digest includes the symlink mode.
- `e6a43c3`: `browser` and `open-with` rows in the plugin matrix.
- After, on a clone of `e6a43c3` with the self-link removed and `--preserve-symlinks`: 5 suites pass; the 3 open ones fail
  for the causes above. The four suites that pass through these commits also passed without the flag.
- eslint on the changed files and `npx tsc -p tsconfig.json --noEmit`: exit 0.
- Not run: the full suite, and the Playwright run of the plugin matrix (no e2e config at the repository root).

## Tokens

- planner: not available
