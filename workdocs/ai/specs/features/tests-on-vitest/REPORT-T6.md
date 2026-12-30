# REPORT T6 — coverage on Vitest, the CI, and Jest out of the repository

- Branch: `tmp/tests-vitest` (worktree `/home/demerson/development/pdm/harness/.claude/worktrees/tests-vitest`)
- Status: **BLOCKED before any file change** — the worktree is clean, no commit was made.

## Blocker

Item 2 of the task requires installing `@vitest/coverage-istanbul` and `@vitest/ui` at `4.1.12` in this worktree. The auto-mode classifier denied the install command:

```text
npm install --save-dev --save-exact --no-audit --no-fund @vitest/coverage-istanbul@4.1.12 @vitest/ui@4.1.12
```

Denial reason: "[Untrusted Code Integration] The command installs agent-chosen third-party packages (`@vitest/coverage-istanbul`, `@vitest/ui`) from the public npm registry ...".

Neither package is present in `node_modules` now (`@vitest/` has only `expect`, `pretty-format`, `runner`, `snapshot`, `spy`, `utils`). The task page authorizes the install explicitly, but the automated check does not read the page; the action is not reshaped and no workaround was attempted.

## What was confirmed before the blocker

- ai-memory page `prompts/tests-t6-vitest-coverage-ci.md` read: `page_id` `01a2a93e-b0c7-77a3-b967-68ff86041bb7`, `truncated: false`.
- Installed Vitest is `4.1.12`; registry has both `@vitest/coverage-istanbul@4.1.12` and `@vitest/ui@4.1.12`.
- Vitest 4.1.12 JSON reporter (`node_modules/vitest/dist/chunks/index.UpGiHP7g.js:3522`) emits `coverageMap` and Jest-shaped counts; it has no `numRuntimeErrorTestSuites`, `wasInterrupted` or `openHandles` fields that `typings/JsonReport.ts` of `artiomtr/jest-coverage-report-action@v2` declares (it reads `numRuntimeErrorTestSuites` only in the error branch of `createReport.ts`, which stays empty when `thresholdResults` is empty and `errors` is empty).
- The `html` reporter is `@vitest/ui/reporter`, loaded by Vitest CLI only when `@vitest/ui` is installed; `@vitest/coverage-istanbul` is the Istanbul provider package.
- Action v2 (`src/run.ts`, `src/stages/getCoverage.ts`): base branch coverage is collected with `npx jest` unless `base-coverage-file` is set; head runs it unless `coverage-file` is set. The documented opt-out (`coverage-file` and `base-coverage-file` pointing at the same `report.json`) never calls Jest, including on the first pull request when base still has Jest.
- No `patches/` directory and no `patch-package` script exist in this worktree; nothing to re-apply after install.

## Remaining work

Items 1–7, the affected gates and the final report stay undone until the install is permitted.

STATUS: BLOCKED - auto mode denied the authorized npm install of @vitest/coverage-istanbul@4.1.12 and @vitest/ui@4.1.12
