# REPORT — BUG-17-12-2026-02 ng-serve test fixture misses frontend2 environments directory

**Base commit:** 73fe02dd475b349c3b3abe7dfec5265184c0956f (HEAD when this planner run started; the parallel planner's unrelated commit `91335c8` for BUG-17-12-2026-03 landed afterward on the same branch)

**Artifact:** `workdocs/ai/artifacts/BUG-17-12-2026-02-ng-serve-test-fixture-misses-frontend2-e.md`

## Playbook: small-fix

Classification: bug route (`BUG-*.md`, rule 3). The cause is evident from the code, the
change touches 2 files (at most 4), there is no one-way door, and a cheap narrow test path
exists — `small-fix` applies. The planner fixes in the same run; no `IMPLEMENTER-PROMPT.md`
and no implementer is dispatched. Work runs sequentially, one batch, in place on `refactoring`.

## Decision

Named layer: the temp-project fixtures in `tests/unit/bin/ng-serve.test.ts` and
`tests/unit/bin/patch-env.test.ts` (both `prepareProject` helpers). `bin/patch-env.mjs`
intentionally writes `src/{frontend,frontend2}/src/environments/environment.ts` for the two
tracked clients; its production behaviour is correct and was not changed. The isolated temp
repositories modeled only `src/frontend/src/environments`, so `writeFileSync` threw `ENOENT`
on the missing `frontend2` directory. Creating both output directories in the fixtures fixes
the incomplete model at the layer that owns it and works whether or not the real `frontend2`
exists: the temp root is self-contained and an extra empty directory is harmless if the
output fan-out later changes.

The fixture list is hardcoded as `["frontend", "frontend2"]` (matching `outputPaths` in
`bin/patch-env.mjs`) rather than exporting the list from `bin/patch-env.mjs` and importing
it in the tests; one obvious shape, no proposals subagent used.

`tests/unit/bin/patch-env.test.ts` was also failing at the base for the same reason (5 of 6
tests failed with the same `ENOENT` on `frontend2`); both fixtures are fixed in the same
change.

## Files to change

- tests/unit/bin/ng-serve.test.ts
- tests/unit/bin/patch-env.test.ts

## Baseline gates (recorded at base `73fe02d`, before edits)

| Gate | Command | Result | Time |
| --- | --- | --- | --- |
| Unit test (touched file) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/ng-serve.test.ts"` | 18 passed, 1 failed: `feeds a moved API port to the frontend patch` (this bug) | 23.5 s |
| Unit test (sibling fixture, same root cause) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/patch-env.test.ts"` | 1 passed, 5 failed: all with `ENOENT ... src/frontend2/src/environments/environment.ts` | 0.7 s |
| Lint (scoped) | `npx eslint tests/unit/bin/ng-serve.test.ts tests/unit/bin/patch-env.test.ts --no-warn-ignored` | exit 0 | <1 s |
| Typecheck | `npx tsc -p tsconfig.json --noEmit` | not applicable: `tsconfig.json` includes `src` only and excludes `tests`; the tests TS is compiled by ts-jest in the jest runs | — |

Logs: `evidence/before-ng-serve.log`, `evidence/before-patch-env.log`, `evidence/lint-before.log`.

Do not run the full suite; the gates above are the scoped baseline.

## Resolution

Changed at the test-fixture layer, meeting `## Decision`:

- `tests/unit/bin/ng-serve.test.ts`: `prepareProject` creates
  `src/{frontend,frontend2}/src/environments` in the temp repository instead of only
  `src/frontend/src/environments`.
- `tests/unit/bin/patch-env.test.ts`: `prepareProject` creates the same two environments
  directories so the script can write both outputs in the isolated temp root.
- Updated the `prepareProject` doc comments in both fixtures and the module header comment
  of `patch-env.test.ts` to describe both clients' output directories.

### Proof before and after (verbatim)

Before (`evidence/before-ng-serve.log`):

```
FAIL tests/unit/bin/ng-serve.test.ts (23.045 s)
...
    ✕ feeds a moved API port to the frontend patch (83 ms)
...
Test Suites: 1 failed, 1 total
Tests:       1 failed, 18 passed, 19 total
```

Before (`evidence/before-patch-env.log`):

```
FAIL tests/unit/bin/patch-env.test.ts
...
    ✕ expands the template defaults into the generated environment (23 ms)
    ✕ lets .env.local override the template defaults
    ✕ mirrors the server auth token when HARNESS_API_TOKEN is empty
    ✕ keeps an explicit HARNESS_API_TOKEN over the server auth token
    ✕ falls back to the template defaults when .env.local is missing
...
Tests:       5 failed, 1 passed, 6 total
```

After (`evidence/after-ng-serve.log`):

```
Test Suites: 1 passed, 1 total
Tests:       19 passed, 19 total
```

After (`evidence/after-patch-env.log`):

```
Test Suites: 1 passed, 1 total
Tests:       6 passed, 6 total
```

Scoped lint (`evidence/lint.log`): `npx eslint tests/unit/bin/ng-serve.test.ts
tests/unit/bin/patch-env.test.ts --no-warn-ignored` exit 0.

### Changed files

- `tests/unit/bin/ng-serve.test.ts`
- `tests/unit/bin/patch-env.test.ts`

### Deviations

- Also fixed the `prepareProject` fixture in `tests/unit/bin/patch-env.test.ts`, which the
  artifact did not name but which failed at the base for the same root cause (same missing
  `frontend2` output directory).

### Flagged decisions

`DECISION FLAGGED FOR REVIEW: fix both temp-project fixtures by creating both client output directories vs export the output list from bin/patch-env.mjs and derive the fixture directories from it — hardcoding the two tracked clients in the fixtures keeps the production script untouched and is the smallest diff; the export-based derivation would couple the tests to the script's module state (its paths resolve from process.cwd()) for a one-line list.`

`DECISION FLAGGED FOR REVIEW: also update tests/unit/bin/patch-env.test.ts vs only tests/unit/bin/ng-serve.test.ts named in the artifact — patch-env.test.ts fails at the base with the same ENOENT on frontend2; fixing both fixtures removes the whole class of failure in this area with one extra file and two lines.`

### Documented symbols

- `prepareProject` in `tests/unit/bin/ng-serve.test.ts` — JSDoc updated to name both clients' environments output directories.
- `prepareProject` in `tests/unit/bin/patch-env.test.ts` — JSDoc updated to name both clients' environments output directories.
- Module header comment of `tests/unit/bin/patch-env.test.ts` updated to both generated environment paths.

### Out-of-scope notes

- `src/frontend2/` is actually tracked in commit `079985d` (clean checkout); the task note
  described it as untracked WIP. The fix does not depend on it either way.
- `tests/unit/structure/*` untouched (owned by the parallel planner for BUG-17-12-2026-03).

## Complexity

1/10 — 2 test files, two-loop fixture creation, single evident mechanism, no production
code, no one-way door, no regression risk.

## Tokens

- planner (claudep): models=neutron input=257257 output=20009 cache_read=2090684 wall=212s cost_usd=~3.45
- reviewer (claudep): models=neutron input=151811 output=6547 cache_read=788853 wall=91s cost_usd=~1.73
