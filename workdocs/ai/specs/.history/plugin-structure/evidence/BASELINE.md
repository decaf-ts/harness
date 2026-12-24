# Baseline at 88a5f661, measured by the planner

Run from the root of the worktree, one at a time. Exact commands: the `Build` and `Run` lines of `../checks.md`.

| Gate | Result | Time |
| --- | --- | --- |
| `struct` (plugin structure, settings layouts) | exit 0, 111 tests | 2 s |
| `tests/unit/structure/` whole | exit 1, 284 of 285: `usage plugin structure > C48` (known, not of this work) | 3 s |
| `memory` | exit 0, 60 tests | 1 s |
| `creator` (unit and integration) | exit 0, 131 passed, 8 skipped | 7 s |
| `browsertree` | exit 0, 12 tests | 1 s |
| `skills` | exit 0, 11 tests | 22 s |
| `git` | exit 0, 67 tests | 24 s |
| `core` | **exit 1, 91 of 91 pass**: 3 unhandled `No Component registered under span`, all from `settings/section/section.component.spec.ts` (3 runs out of 3) | 21 s |
| `browser` | exit 0, 89 tests | 23 s |
| `files` | exit 0, 108 tests | 24 s |
| `commands` | exit 0, 11 tests | 22 s |
| `chat` | exit 0, 655 tests | 24 s |
| `providers` | exit 0, 68 tests | 24 s |
| `outside` (usage, settings registry, main page) | exit 0, 125 tests | 37 s |
| root `tsc`, frontend `tsc` for the application and for the specs | exit 0 | 3, 5, 7 s |
| `tsc` of `plugins/memory` and `plugins/creator` | exit 0 | 1 s each |
| `eslint` of the 11 plugins and `tests/unit/structure` | exit 0 | 1 to 2 s each |
| `tests/unit/plugins/creator-scaffold.test.ts` | 3 failures (known): names of table, class and route already in use | - |

`creator-scaffold` failed a fourth test once, "is installed by the creator under a data folder outside the repository and works there"
(10.5 s), beside another suite; alone it passed. A test that depends on time, not on this work.

The full suite was not run.

## Trial of the creator slice

Done in the working tree and taken back, to know what the decorator costs:

- With the two models in `src/backend/models/` under `@expose("never")`, `tsc` passes, and four suites do not load:
  `tests/unit/creator-bundle`, `tests/unit/creator-console-bundle`, `tests/integration/creator-unlock`,
  `tests/integration/creator-console-pipeline`. All with `TypeError: (0 , common_1.createParamDecorator) is not a function`: they simulate
  part of `@nestjs/common`, and the real `@decaf-ts/for-nest` needs the whole of it.
- With `jest.mock("@decaf-ts/for-nest", () => ({ expose: () => () => undefined }));` in the two unit suites, the unit run is back at 81
  passed and 6 skipped. The two integration suites were not tried with it; they fail for the same reason.
  `tests/unit/creator-console-exposure.test.ts` already does the same.

## Validators of the spec

- `validate_plan.py`: 0 errors, 4 warnings (names of the nodes of the drawing; one question still open).
- `validate_checks.py`: 1 error, the missing words of the owner in the Approved line. Expected until the owner approves; it is the only one: on a
  copy outside the repository with that line filled, 0 errors. `--execute` was not used, as it stops at the same line; its `Build` commands were run by hand and pass.
