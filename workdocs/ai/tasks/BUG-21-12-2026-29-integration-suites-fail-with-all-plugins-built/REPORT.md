# BUG-21-12-2026-29-integration-suites-fail-with-all-plugins-built - report

**Base commit:** 8086bd87be57823cc026c649a2152bdb74a493db

Other tasks commit on this branch. Review only the commits listed under `## Resolution`.

## Playbook: small-fix

Applied per cause; each one touches at most 3 files. All 8 suites were reproduced on a clean clone of
`6150a33` with its own `lib/` and plugin builds and a copy of `node_modules`.

## Decision

Owner constraint: `src/server/**` and `src/core/**` are not changed. The only source files changed are three of the browser plugin.

| Suite | Cause | Result |
|---|---|---|
| provider-connection-test-success | saving a provider now lists its models to detect the fast tier (`0467793`), one more request | fixed |
| provider-credential-regression | the same request really left for the network, up to 8 s per save, and four saves exceed 30 s | fixed |
| p9v-plugin-contributions-live | the probe of `FilesController` used `/files/settings`, which moved to the always-served `FilesSettingsController` (`40571cde`) | fixed |
| plugin-loader-d1-residual | the snapshot digest includes the symlink mode (`8cf81bde`); the test did not | fixed |
| p9m-catalogue-live, inventory | `browser` and `open-with` were missing from the e2e plugin matrix | fixed |
| p9m-catalogue-live, catalogue | two event handlers, the settings model and the prompt section of the browser plugin had no description | fixed |
| workflow-rest-journey | no DeepSeek model has a price | open, API: `BUG-22-12-2026-20` |
| plugin-add-remove-symmetry | always-served settings entries stay in the catalogue after a disable | fixed |
| evals-regex-redos | `node_modules/node_modules` links to itself in the local install | link removed from the checkout, no code change |

DECISION FLAGGED FOR REVIEW (taken by the orchestrator, for the owner to confirm): `plugin-add-remove-symmetry` accepts exactly five always-served settings entries, by name, after a disable vs dropping them from the catalogue on disable - the docs say these routes stay reachable while the plugin is disabled.

DECISION FLAGGED FOR REVIEW: provider saves answered by a mock in the regression suite vs a longer timeout - a timeout would keep real requests to a public address.

Note: outside the tests, saving a provider whose host does not answer also waits up to 8 s: `TICKET-22-12-2026-06`.

## Files to change

- tests/integration/core/providers/provider-connection-test-success.test.ts
- tests/integration/core/providers/provider-credential-regression.test.ts
- tests/integration/server/p9v-plugin-contributions-live.test.ts
- tests/unit/plugins/plugin-loader-d1-residual.test.ts
- tests/e2e/phase2-plugin-matrix.e2e.ts
- tests/integration/server/plugin-add-remove-symmetry.test.ts
- plugins/browser/src/backend/bundle.ts
- plugins/browser/src/backend/tools/register.ts
- plugins/browser/src/shared/models/BrowserSettings.ts

## Baseline gates

The 8 suites: `evidence/before-after.txt`. All 8 failed before.

## Complexity

4 - tests and four catalogue texts, independent causes, no one-way door.

## Regression test

required: the listed suites themselves; no new test.

## Resolution

- `48bbcd4`: provider suites. The first now also asserts the single request made by the save.
- `1f66554`: `FilesController` is probed on `GET /files/search`.
- `120e27d`: the expected digest includes the symlink mode. Replaced in part by `fc4255d`.
- `fc4255d` (fix round 1): the test sets the symlink mode itself and expects a literal digest seed, instead of
  copying the loader's detection. 3 passed with `--preserve-symlinks`, without it, and with
  `NODE_PRESERVE_SYMLINKS=1` (`evidence/digest-round-1.txt`). eslint and typecheck: exit 0.
- `e6a43c3`: `browser` and `open-with` rows in the plugin matrix.
- `071f69a8`: descriptions of the browser plugin's catalogue entries.
- `f4c88f0`: the five entries, by name: `BrowserSettings`, `FilesSettings`, `FilesSettingsController`,
  `WorkflowPreferences`, `WorkflowSettingsController`. The test fails when another entry stays, and when
  a listed one is missing or removed. Checked by taking one name off the list: STEP 2 fails.
- After, on a clone of `f4c88f0` with `--preserve-symlinks` (`evidence/after-round-2.txt`): 7 of 8 suites
  pass; `workflow-rest-journey` fails for the API cause. `lib/` was built at `b64b185`.
- Browser unit tests: 142 passed. eslint on the changed files and `npx tsc -p tsconfig.json --noEmit`: exit 0.
- Not run: the full suite, and the Playwright run of the plugin matrix (no e2e config at the repository root).

## Tokens

- planner: not available
