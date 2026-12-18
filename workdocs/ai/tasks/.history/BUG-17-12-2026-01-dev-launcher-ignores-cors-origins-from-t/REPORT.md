# REPORT — BUG-17-12-2026-01 dev launcher ignores CORS origins from the env file

**Base commit:** 079985d2e90ba6a6603175379918ef97ede2c12d

**Artifact:** `workdocs/ai/artifacts/BUG-17-12-2026-01-dev-launcher-ignores-cors-origins-from-t.md`

## Playbook: small-fix

Classification: bug route (`BUG-*.md`, rule 3). The cause is evident from the code, the
change touches 2 files (at most 4), there is no one-way door, and a cheap narrow test path
exists — `small-fix` applies. The planner fixes in the same run; no `IMPLEMENTER-PROMPT.md`
and no implementer is dispatched. Work runs in place on `refactoring`, sequentially, one
batch.

## Decision

Named layer: `bin/ng-serve.mjs` (the dev launcher that composes the API child environment)
plus its unit test `tests/unit/bin/ng-serve.test.ts`. The launcher owns the merge of the
env file (`fileValues`) with the resolved loopback web port before spawning `concurrently`;
the server's CORS guard is deliberately not changed (trusting arbitrary loopback origins
would reopen CSRF from other local pages and break the foreign-origin 403 tests), and
`.env.template`/`.env.local` stay untouched.

Chosen shape: compute the allowlist in JavaScript as the unique, trimmed, non-empty union of
`process.env.HARNESS__CORS__ORIGINS ?? fileValues.HARNESS__CORS__ORIGINS`, split on commas,
plus `http://127.0.0.1:${webPort}` and `http://localhost:${webPort}`; pass it to the child
through `spawn(..., { env: { ...process.env, HARNESS__CORS__ORIGINS: mergedOrigins } })`
and drop the `HARNESS__CORS__ORIGINS=...` assignment from the `concurrently` command string
(no shell interpolation of origins; eliminates the double-quoting hazard). One obvious
shape; no proposals subagent used. `HARNESS__PORT` handling is unchanged.

`start2` (frontend2 on port 4220) stays out of scope for code; the artifact documents that
`http://127.0.0.1:4220` is added through the selected env file.

## Files to change

- bin/ng-serve.mjs
- tests/unit/bin/ng-serve.test.ts

## Baseline gates (recorded at base `079985d`, before edits)

| Gate | Command | Result | Time |
| --- | --- | --- | --- |
| Unit test (touched file) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/bin/ng-serve.test.ts" --detectOpenHandles` | 15 passed, 1 failed: `feeds a moved API port to the frontend patch` (pre-existing, see `BUG-17-12-2026-02`) | 24.5 s |
| Consumer structure test | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/structure/src-boundaries.structure.test.ts"` | 15 passed, 1 failed: C25 walks `src/frontend2/node_modules` (pre-existing, see `BUG-17-12-2026-03`); C17 (which reads `bin/ng-serve.mjs`) passed | 7.1 s |
| Lint (scoped) | `npx eslint bin/ng-serve.mjs tests/unit/bin/ng-serve.test.ts` | exit 0 (`bin/ng-serve.mjs` is ignored by eslint config, warning only; test clean) | 0.7 s |
| Typecheck | `npx tsc -p tsconfig.json --noEmit` | not applicable to this change: `tsconfig.json` includes `src` only; `bin/ng-serve.mjs` is checked with `node --check` and the test TS is compiled by ts-jest in the jest run | — |

## Resolution

Changed at the launcher layer (`bin/ng-serve.mjs`), meeting `## Decision`:

- Added `corsOrigins(fileValues, webPort)`: reads `process.env.HARNESS__CORS__ORIGINS`
  (wins) or `fileValues.HARNESS__CORS__ORIGINS`, splits/trims/drops-empty, appends
  `http://127.0.0.1:${webPort}` and `http://localhost:${webPort}`, deduplicates via `Set`.
- `apiCommand` no longer contains the `HARNESS__CORS__ORIGINS` assignment; the merged value
  is passed in `spawn`'s `env` object (`{ ...process.env, HARNESS__CORS__ORIGINS: ... }`).
- Updated the JSDoc header of `bin/ng-serve.mjs` (step 4) to describe the merge and the
  child-environment pass.
- `tests/unit/bin/ng-serve.test.ts`: `CONCURRENTLY_STUB` now records
  `ENV_HARNESS__CORS__ORIGINS` from the environment; the two command-line assertions now
  read that env line; added tests for env-file merge with trimming/duplicate removal,
  process-env precedence over the env file, and a single quote in an origin arriving intact
  with the command still running.

### Proof before and after (verbatim)

Before (`evidence/before-jest.log`): 6 failed, 13 passed.

```
  ● ng-serve.mjs › merges CORS origins from the env file with the resolved web origins and drops duplicates

    Expected substring: "ENV_HARNESS__CORS__ORIGINS:http://127.0.0.1:4220,http://127.0.0.1:44025,http://localhost:44025
    "
    Received string:    "ARG:-k
    ARG:-n
    ARG:api,web
    ARG:HARNESS__PORT=37823 HARNESS__CORS__ORIGINS=http://127.0.0.1:44025,http://localhost:44025 node --env-file-if-exists=.env.local bin/harness.cjs web
    ARG:cd src/frontend && ng serve
    ENV_HARNESS__PORT:
    ENV_HARNESS__CORS__ORIGINS:
    "

Test Suites: 1 failed, 1 total
Tests:       6 failed, 13 passed, 19 total
Time:        23.554 s
```

After (`evidence/after-jest.log`): 18 passed, 1 failed (only the pre-existing fixture gap).

```
    ✓ uses .env.local by default and composes the concurrently command (36 ms)
    ✓ merges CORS origins from the env file with the resolved web origins and drops duplicates (31 ms)
    ✓ prefers HARNESS__CORS__ORIGINS from the process environment over the env file (29 ms)
    ✓ passes a CORS origin with a single quote through the environment without breaking the command (27 ms)
...
    ✓ passes --port to ng serve when the web port moves (86 ms)
...
    ✕ feeds a moved API port to the frontend patch (87 ms)

Test Suites: 1 failed, 1 total
Tests:       1 failed, 18 passed, 19 total
Time:        24.266 s
```

`node --check bin/ng-serve.mjs` exit 0. Scoped lint `npx eslint bin/ng-serve.mjs
tests/unit/bin/ng-serve.test.ts --no-warn-ignored` exit 0 (`evidence/lint.log`).

### Changed files

- `bin/ng-serve.mjs`
- `tests/unit/bin/ng-serve.test.ts`

### Deviations

- Added a fourth new test (process-environment precedence over the env file) in addition to
  the three requested cases, to lock the "operator export wins as base" rule in `## Decision`.

### Flagged decisions

None.

### Out-of-scope findings (files opened, not fixed)

- `workdocs/ai/artifacts/BUG-17-12-2026-02-ng-serve-test-fixture-misses-frontend2-e.md` —
  pre-existing failure of `feeds a moved API port to the frontend patch` (temp fixture lacks
  `src/frontend2/src/environments`).
- `workdocs/ai/artifacts/BUG-17-12-2026-03-structure-test-walks-node-modules-under.md` —
  pre-existing C25 failure walking `src/frontend2/node_modules`.

### Documented symbols

- `corsOrigins` (new function in `bin/ng-serve.mjs`, JSDoc added).
- `bin/ng-serve.mjs` module header JSDoc step 4 updated for the merge.
- `CONCURRENTLY_STUB` comment/behavior documented inline in `tests/unit/bin/ng-serve.test.ts`.

## Complexity

2/10 — 2 files, one local launcher script and its unit test, single evident mechanism, no
one-way door, low regression risk (server guard and env template untouched).

## Tokens

- planner (claudep, DeepSeek-V4.1-Flash/neutron): input=557913 output=45670 cache_read=5805524 wall=634s cost_usd=~8.19
- reviewer (claudep, DeepSeek-V4.1-Flash/neutron): input=361150 output=8599 cache_read=973149 wall=149s cost_usd=~2.83
