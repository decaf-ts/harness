# REPORT — BUG-17-12-2026-03 structure test walks `node_modules` under `src/frontend2`

**Base commit:** 73fe02dd475b349c3b3abe7dfec5265184c0956f

**Artifact:** `workdocs/ai/artifacts/BUG-17-12-2026-03-structure-test-walks-node-modules-under.md`

## Playbook: small-fix

Classification: bug route (`BUG-*.md`, rule 3). The cause is evident from the code, the
change touches 1 file (at most 4), there is no one-way door, and a cheap narrow proof
exists — the existing C25 test fails at base and passes after the fix. The planner fixes in
the same run; no `IMPLEMENTER-PROMPT.md` and no implementer is dispatched. Work runs in
place on `refactoring`, sequentially, one batch.

## Decision

Named layer: `walk()` in `tests/unit/structure/src-boundaries.structure.test.ts`, the
recursive directory helper shared by C22, C23, C25, C28 and C30. The walker owns which
directories are part of the repository scan; fixing it there skips ignored dependency and
build/output trees (`node_modules`, `.angular`, `.git`, `build`, `coverage`, `dist`, `lib`,
`out`) at any depth for every caller.

C25 is not given a `src/frontend2/` exclusion: the walker fix holds whether or not
`src/frontend2/` exists, and an exclusion would hide real test files added under that tree
later. One obvious shape; no proposals subagent used.

## Files to change

- tests/unit/structure/src-boundaries.structure.test.ts

## Baseline gates (recorded at base `73fe02d`, before edits)

| Gate | Command | Result | Time |
| --- | --- | --- | --- |
| Structure test (touched file) | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/structure/src-boundaries.structure.test.ts"` | 15 passed, 1 failed: C25 walks `src/frontend2/node_modules` (523 files) | 2.5 s |
| Lint (scoped) | `npx eslint tests/unit/structure/src-boundaries.structure.test.ts` | exit 0 at head (`evidence/lint.log`) | <1 s |
| Typecheck | `npx tsc -p tsconfig.json --noEmit` | not applicable: `tsconfig.json` includes `src` only; the test TS is compiled by ts-jest in the jest run | — |

Do not run the full suite; the gates above are the scoped baseline.

## Resolution

Changed at the walker layer (`walk()`), meeting `## Decision`:

- Added `SKIPPED_DIRS` (`node_modules`, `.angular`, `.git`, `build`, `coverage`, `dist`,
  `lib`, `out`) and made `walk()` skip matching directory entries at any depth.
- Updated `walk()` JSDoc to describe the skip.

### Proof before and after (verbatim)

Before (`evidence/before-jest.log`): 1 failed, 15 passed.

```
  ● src-boundaries structure › C25 src contains no test or spec files outside the Angular app

    expect(received).toEqual(expected) // deep equality

    - Expected  -   1
    + Received  + 523

    - Array []
    + Array [
    +   "src/frontend2/node_modules/@angular/cli/node_modules/zod/src/v3/tests/all-errors.test.ts",
    +   "src/frontend2/node_modules/@angular/cli/node_modules/zod/src/v3/tests/anyunknown.test.ts",
...

Test Suites: 1 failed, 1 total
Tests:       1 failed, 15 passed, 16 total
Snapshots:   0 total
Time:        2.516 s
```

After (`evidence/after-jest.log`): 16 passed.

```
    ✓ C25 src contains no test or spec files outside the Angular app (4 ms)
...

Test Suites: 1 passed, 1 total
Tests:       16 passed, 16 total
Snapshots:   0 total
Time:        0.866 s
Ran all test suites matching tests/unit/structure/src-boundaries.structure.test.ts.
```

Scoped lint `npx eslint tests/unit/structure/src-boundaries.structure.test.ts` exit 0
(`evidence/lint.log`, no output).

### Changed files

- `tests/unit/structure/src-boundaries.structure.test.ts`

### Deviations

None.

### Flagged decisions

None.

### Documented symbols

- `walk` — updated JSDoc to state the skipped dependency and build/output directories.
- `SKIPPED_DIRS` — new module constant with a doc comment.

## Complexity

1/10 — 1 source file (test walker helper), single evident mechanism, no one-way door, low
regression risk (build/output directories are never part of the structure assertions).

## Tokens

- planner (claudep): models=DeepSeek-V4.1-Flash input=246662 output=15064 cache_read=1763313 wall=144s cost_usd=~2.99
- reviewer (claudep): models=DeepSeek-V4.1-Flash messages=12 input=148231 output=7425 cache_read=963322 cache_write=0 wall=100s cost_usd=~1.7410
