# Jest to Vitest: what is left

Owner's order (2026-12-24): convert everything, move the coverage to Vitest, and generate it in the pattern Jest already uses, so that the CI does not break.

## Order

| Run | What | Depends on |
|:--|:--|:--|
| T3 | `tests/unit/structure`, `tests/unit/frontend` | running |
| B0 | Baseline of the coverage on Jest, in the main checkout, before T2 is merged there | P1 finished |
| T4 | `tests/integration` (324), `tests/parity` (2), `tests/unit/plugins/gen-ui` | T3, and P1, C16, T2 merged |
| T5 | Tests inside `plugins/*` and `harness-plugin-sdk` (87 files, one Jest configuration per package), and the package the creator plugin scaffolds (`plugins/creator/src/backend/console/scaffold.ts:184`, `:227`, `:730` write a Jest script and configuration) | T4 |
| T6 | Coverage, CI, and Jest out of the repository | T5, B0 |

## What the CI reads (checked on 2026-12-24)

- `decaf-ts/reusable-actions` runs `npm run build:prod` and `npm run coverage`. The exit code of `coverage` enforces the thresholds.
- `release-on-tag.yaml` and `publish-on-release.yaml` cache and publish `workdocs/reports/coverage`, `workdocs/reports/html`, `workdocs/reports/junit` and `workdocs/reports/data`. The README links to `workdocs/reports/html/test-report.html`.
- `docker-publish.yml` runs `npm run test:all`.
- `jest-coverage.yaml` ends with `artiomtr/jest-coverage-report-action@v2` with no `test-script` and no `coverage-file`: on a pull request it runs `npx jest --ci --json --coverage --testLocationInResults --outputFile="report.json"` by itself, on the head and again on the base branch. **Without Jest in this repository that step fails.** The shared workflow has no input to change it, and it belongs to another repository.

## Coverage on Vitest: what stays the same

- Command `npm run coverage`; it fails below the thresholds: branches 60, functions 81, lines 79, statements 77.
- Same files measured (`collectCoverageFrom` of `jest.config.cjs`, exclusions included).
- `workdocs/reports/coverage` with the reporters Jest writes by default: `clover.xml`, `coverage-final.json`, `lcov.info` and `lcov-report/`, and the text table.
- `workdocs/reports/junit/junit-report.xml`, `workdocs/reports/html/test-report.html`, `workdocs/reports/data`.
- Provider `istanbul`, the one Jest uses here, so that the numbers compare with the baseline B0. A difference is explained file by file; a threshold is not lowered.

## The pull request report

Vitest's `json` reporter writes the format of Jest with `coverageMap` since version 3, and the action accepts it through `coverage-file`. The way that stays inside this repository: `.github/workflows/jest-coverage.yaml` stops calling the shared workflow and holds the same job (same trigger, permissions and `tests` status), with the report step reading the `report.json` that `npm run coverage` wrote. The file name stays. The comparison with the base branch must also stop depending on `npx jest`; T6 reads the source of the action for that and shows what happens on the first pull request, when the base still has Jest.

## B0: the coverage on Jest before the switch (commit `5824aa4b`, measured 2026-12-24)

| Files | branches | functions | lines | statements |
|:--|--:|--:|--:|--:|
| All, as configured | 51.3 | 33.1 | 40.7 | 40.1 |
| Without `src/ui` | 70.1 | 83.3 | 84.5 | 82.5 |
| Only `src/ui` | 2.9 | 1.2 | 4.4 | 4.7 |
| Threshold | 60 | 81 | 79 | 77 |

**`npm run coverage` is already red on Jest**, for two reasons: the known failing tests, and the thresholds. The second is new: the Angular components moved to `src/ui` on 2026-12-18, their specs run in `npm run test:frontend`, and nobody added the folder to the exclusions that already leave `src/frontend` out for that same reason.

For T6: measure and report both sets. Do NOT change the set of files nor a threshold: keep `src/ui` in, as today, and leave the exclusion as one ready line for the owner's decision, with its result. A total below its threshold for this reason is expected; a total below the B0 value is not.
