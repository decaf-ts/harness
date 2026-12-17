# REPRO — structure test walks `node_modules` under `src/frontend2`

## Steps

1. From the repository root at base `73fe02dd475b349c3b3abe7dfec5265184c0956f`, with
   dependencies installed under `src/frontend2/node_modules`, run the structure suite:

   ```
   NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/structure/src-boundaries.structure.test.ts"
   ```

2. `walk()` (`tests/unit/structure/src-boundaries.structure.test.ts:52-63`) recurses into
   every directory under `src` without skipping dependency or build/output trees, and C25
   filters only the `src/frontend/` prefix.

## Broken state

At the base commit, 1 test fails and 15 pass; C25 lists 523 test files from the ignored
dependency tree:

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

Full log: `before-jest.log`.

## Correct state

After the fix, `walk()` skips dependency and build/output directories at any depth, and all
16 tests pass:

```
    ✓ C22 Angular unit specs are .spec.ts beside their source (8 ms)
    ✓ C23 frontend integration tests live in tests/integration/frontend
    ✓ C25 src contains no test or spec files outside the Angular app (4 ms)
    ✓ C26 the root API exports shared plus the plugin context types only (1 ms)
    ✓ C27 package version is 0.5.0
    ✓ C28 @example imports from the package root name exported symbols only (28 ms)
    ✓ C29 docs describe shared and frontend without the old paths (2 ms)
    ✓ C30 e2e scripts do not cite src/client (2 ms)

Test Suites: 1 passed, 1 total
Tests:       16 passed, 16 total
Snapshots:   0 total
Time:        0.866 s
```

Full log: `after-jest.log`.
