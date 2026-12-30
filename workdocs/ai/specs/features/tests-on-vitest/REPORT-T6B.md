# REPORT T6B — coverage on Vitest, Jest removed, comparison with B0

- Branch: `tmp/tests-vitest` (worktree `/home/demerson/development/pdm/harness/.claude/worktrees/tests-vitest`)
- Starting commit: `7c2875af`
- Commits:
  - `c7329b55` `DECAF-895 test(tests): install the Vitest Istanbul coverage and UI reporters`
  - `d8a91723` `DECAF-895 test(tests): move coverage to Vitest and remove Jest`
  - `36b78737` `DECAF-895 docs(tests): document the Vitest coverage and runner setup`
  - `b43b9fd9` `DECAF-895 docs(tests): update the plugin SDK test docs`
- Final head: `b43b9fd9`, tracked tree clean (`git status --short` empty). Item 4 (workflow) and item 6 (support folder) were done before this run in commits `040bb7b1`, `79877ea2`, `7c2875af`; this report covers them in items 4 and 6 without redoing them.
- Result: `npm run coverage` runs the whole Vitest suite with Istanbul, writes the same report layout as Jest plus `workdocs/reports/data/report.json` with `coverageMap`, and enforces the same thresholds (60/81/79/77). Jest configs, resolver, setup files, scripts and dependency are removed. Coverage totals moved slightly below B0: lines 40.68% -> 38.42% (-2.26 pts), statements 40.09% -> 37.65% (-2.44 pts); the causes are measured and listed below. Thresholds stay red because `src/ui` stays in the measured set, as ordered in `PLAN-REMAINING.md`.

## Item 1 — coverage on Vitest

Command: `npm run coverage`

```json
"coverage": "rimraf ./workdocs/reports/data/*.json && NODE_OPTIONS=\"--preserve-symlinks --max-old-space-size=12288\" vitest run --config vitest.coverage.config.ts --maxWorkers=8"
```

`vitest.coverage.config.ts` extends `vitest.config.ts`:

- provider `istanbul`, `enabled: true`; `reportOnFailure: true` so the reports are written with failing tests and failing thresholds;
- `reportsDirectory: "./workdocs/reports/coverage"`, coverage reporters `["text", "clover", "json", "lcov"]` -> `text` table in the log, `clover.xml`, `coverage-final.json`, `lcov.info` and `lcov-report/`;
- test reporters `default`, `junit` -> `workdocs/reports/junit/junit-report.xml`, `html` (`@vitest/ui/reporter`) -> `workdocs/reports/html/test-report.html` (writes files only; no browser opens), `json` -> `workdocs/reports/data/report.json` (with `coverageMap`);
- measured set mapped from `collectCoverageFrom` of the old `jest.config.cjs`: include `src/**/*.{js,jsx,ts,tsx}`; exclude `src/backend/cli/bin/**`, `**/.angular/**`, `src/**/*.stories.{js,jsx,ts,tsx}`, `src/frontend/**`, `src/backend/acp/**`, `src/backend/sdk/**`, `src/backend/cli/**`, `src/index.ts`, `src/backend/plugins/index.ts`, `src/backend/server/index.ts`. `src/ui` stays included. Include/exclude are made absolute from the config directory (`fileURLToPath(new URL(".", import.meta.url))`) because Vitest's picomatch `contains` matching let relative `src/**` also match `plugins/*/src/**` in the first full run (that run measured 1,268 files: 752 root `src` + 508 plugin + 8 SDK; the absolute patterns keep the measured set to root `src`).
- thresholds unchanged: `{ branches: 60, functions: 81, lines: 79, statements: 77 }`; a miss sets `process.exitCode = 1` and logs `ERROR: Coverage for ... does not meet global threshold (...)`.

Outputs written by the final run (verified on disk):

- `workdocs/reports/coverage/clover.xml` (3.5 MB), `coverage-final.json` (11.8 MB), `lcov.info` (1.8 MB), `lcov-report/` (`index.html` and assets);
- `workdocs/reports/junit/junit-report.xml` (10.7 MB);
- `workdocs/reports/html/test-report.html` (1.2 KB) + `html.meta.json.gz`, assets, `workdocs/reports/html/coverage/`;
- `workdocs/reports/data/report.json` (14.1 MB, 752-file `coverageMap`).

`report.json` is written when tests fail: the final coverage run had 6 failing tests and wrote it before threshold checking; thresholds failed and `npm run coverage` exited 1 (`EXIT=1`). It is also written when only thresholds fail (the JSON reporter writes on `onTestRunEnd`, thresholds run afterwards).

## Item 2 — the two packages

Installed only in this worktree at the exact installed Vitest version, exact versions in root `devDependencies` (commit `c7329b55`; the owner approved the install after auto mode denied the first attempt):

```text
@vitest/coverage-istanbul  4.1.12
@vitest/ui                 4.1.12
```

- `package.json`: +2 lines. `package-lock.json`: +93 lines, 0 deletions; added entries are `@vitest/coverage-istanbul`, `@vitest/ui` and their new transitive packages `@polka/url`, `magicast`, `sirv`, `totalist`; no existing version changed (`git diff --numstat` showed `93 0`).
- `node_modules/@decaf-ts/for-angular` was a symlink to `../../angular-lib`. `npm install --package-lock-only` preserved it; `npm run build:prod` later replaced it with a copied directory (`build-scripts` patchFiles), and after the build the copy was moved aside and the symlink was restored: `node_modules/@decaf-ts/for-angular -> ../../angular-lib` (verified with `ls -la`). The build's patchFiles succeeded for every package (`Command - Scripts built successfully.`). No `patches/` directory or `patch-package` script exists in this worktree.
- Istanbul instruments the sources with legacy decorators and emitted metadata; no `v8` fallback was needed. The coverage run includes decorated controllers/models and `.ts` sources with `@Component`, `@Controller`, `@Get`, `@module` decorators and reports them.

## Item 3 — comparison with B0

Baseline B0: `baseline-b0-coverage-summary.json` / `baseline-b0-coverage-jest.json` (commit `5824aa4b`, measured on Jest in the `genui-slots` worktree). Final Vitest run: `npm run coverage` at `b43b9fd9`, `workdocs/reports/coverage/coverage-final.json`.

### Totals

| Set | Tool | Files | branches | functions | lines | statements |
|:--|:--|--:|--:|--:|--:|--:|
| All, as configured (threshold 60/81/79/77) | Jest B0 | 784 | 51.26 (16093/31392) | 33.09 (4622/13969) | 40.68 (26310/64675) | 40.09 (28344/70695) |
| All, as configured | Vitest | 752 | 50.50 (15745/31179) | 33.36 (4601/13791) | 38.42 (23319/60700) | 37.65 (24954/66285) |
| Without `src/ui` | Jest B0 | 366 | 70.12 (15842/22592) | 83.32 (4521/5426) | 84.53 (24754/29286) | 82.50 (26538/32167) |
| Without `src/ui` | Vitest | 348 | 69.82 (15453/22134) | 83.69 (4470/5341) | 83.53 (22436/26859) | 81.32 (24006/29520) |
| Only `src/ui` | Jest B0 | 418 | 2.85 (251/8800) | 1.18 (101/8543) | 4.40 (1556/35389) | 4.69 (1806/38528) |
| Only `src/ui` | Vitest | 404 | 3.23 (292/9045) | 1.55 (131/8450) | 2.61 (883/33841) | 2.58 (948/36765) |
| Threshold | — | — | 60 | 81 | 79 | 77 |

- Totals that moved more than 1 point: **lines -2.26** (40.68 -> 38.42) and **statements -2.44** (40.09 -> 37.65). Branches moved -0.76 and functions +0.27 (under 1 point; still shown and explained below).
- All four thresholds are below on both tools. On Jest B0 the command was already red (PLAN-REMAINING §B0: failing tests and `src/ui` in the set). On Vitest the same threshold failure remains (4 `ERROR: Coverage ... does not meet global threshold` lines) and the exit code is 1. The set of files and the thresholds were not changed.

### Why the totals moved (measured, not estimated)

Line-level decomposition from the two coverage maps (`statementMap` lines) on shared files:

| Group | Files | B0 lines covered/total | Vitest lines covered/total | B0 statements covered/total | Vitest statements covered/total |
|:--|--:|--:|--:|--:|--:|
| Removed files (in B0, absent under ESM) | 41 | 312/505 | 0/0 | 392/585 | 0/0 |
| Added files since B0 (visible in map) | 9 | 0/0 | 32/113 | 0/0 | 35/128 |
| Moved > 10 points (table below) | 84 | 1351/2629 | 920/2224 | 1478/2946 | 956/2453 |
| Changed source since B0, below 10 points | 5 | 2/785 | 1/1136 | 2/835 | 1/1223 |
| Other shared files (< 10 points) | 654 | 24645/60756 | 22366/57227 | 26472/66329 | 23962/62481 |
| **Total** | **784/752** | **26310/64675** | **23319/60700** | **28344/70695** | **24954/66285** |

The group sums reproduce the final totals exactly.

1. **Instrumenter difference (main cause).** B0 ran `ts-jest` (TypeScript -> CommonJS) and Istanbul counted the CommonJS `require`/getter lines, class/function declaration lines and TypeScript decorator helper branches as covered statements/lines. Vitest runs Oxc (ESM) and Istanbul ignores `import`/`export` declarations and the provider replaces `_ts_decorate` helper calls with `/* istanbul ignore next */`; the branch map loses the decorator helper branches and shifts lines around decorator/metadata expressions. On unchanged shared files this replaces 5,831 B0-only lines (4,303 covered) with 1,803 new-only lines (1,552 covered): net 4,028 lines no longer measured, 2,751 of them covered. Because those removed lines were 73.8% covered (above the 40.68% global), removing them lowers both lines and statements by about 2 points. Measured on the moved files: decorated files (`@...` in source) account for 49 of the 84 moved files; 35 have no decorators and still lose the CJS import/declaration lines (e.g. `backend/core/plan/errors.ts`: B0 lines 1 and 16 covered for the import/class declaration, new only lines 34-35, both uncovered -> 0/2).
2. **41 files that only the old run measured.** All are pure re-export/type-only modules (`index.ts`, `public.ts`, `public-api.ts`, `semver.d.ts`) whose ESM form has no executable statements (`statementMap` empty) and which Istanbul drops; under CommonJS B0 they produced 4-20 statements each (e.g. `backend/core/agentic/index.ts` B0 0/4, `backend/core/llm/public.ts` B0 17/17, `shared/index.ts` B0 12/12). Removing them lowers lines 40.68 -> 40.51 (-0.17) and statements 40.09 -> 39.87 (-0.22), and removes 22/231 functions (raising functions slightly).
3. **Added files since B0 (27 current files vs B0):** 9 appear in the map (the 8 `src/ui/stories/pages/sessions/*.ts` story chapter files and `src/ui/stories/pages/workspace-mock-server.spec.ts`) and contribute 32/113 lines, 35/128 statements at 28.32%/27.34%, lowering lines/statements slightly; the other 18 are type-only/re-export files with no executable statements and do not appear.
4. **Source changes after B0.** 42 `src` files changed; the coverage-visible ones are `src/ui/stories/pages/session-fixture.ts` (+558 lines; 17/17 -> 92/111 lines, 6 -> 31 functions, 0 -> 54 branches), `workspace-mock-server.ts` (365 -> 565 lines, all 0), `mock-app.spec.ts` (85 -> 238 lines), `mock-app.ts` (28 -> 23), `sessions/index.ts` (2/2 -> 1/1), `harness-memory-skills.component.spec.ts` (305 -> 309). They add 445 lines and 445 statements of mostly uncovered code (the 5 non-moved changed files add 351 lines/388 statements with 0/1 covered; `session-fixture.ts` is in the moved table), lowering overall lines/statements a little more.
5. **Branches (-0.76, under 1 point):** decorated files lose the extra decorator helper `cond-expr`/`binary-expr` branch pairs from B0 (e.g. `backend/server/controllers/branding.controller.ts` branches 23 -> 7; covered 16 -> 3), and some files have execution path differences (below); 41 removed files had no branches; functions rise +0.27 because the removed barrel files were poorly covered (22/231 = 9.5%) and vanish from the denominator.

### Files that moved more than 10 points (84)

Cause codes used in the table:

- **instrumenter / decorators**: B0-only lines are imports/declarations/decorator helper lines counted covered by ts-jest CJS, absent or ignored in Oxc ESM Istanbul; B0-only branches are decorator helper branches. No test assertion changed.
- **instrumenter + execution (fsStore)**: `backend/core/persistence/fsStore.ts` (0 decorators) also loses executed lines: B0 covered 24/25 lines, 9/10 branches; now 12/19 lines, 4/10 branches. Its branch map is identical in both maps, only hits differ: `if@60` (EEXIST catch) and `if@86` (loadRecords loop) hit 13/13/96 times in B0 and 0/0/0 now. The `two-writers` test (`tests/integration/core/session/two-writers.test.ts`, via `otherProcess()`/`vi.resetModules()`) passes under both, but under Vitest its module reset shares the externalized `@decaf-ts/core` adapter cache and the claim/load branches are not reached; baseline-only lines 1,2,3,27,50,77 are imports/function declarations.
- **instrumenter + cwd without `dist/` (host/config)**: `backend/server/host/config.ts` is unchanged since B0; `isDirectory` lines 32-33 hit 102 times in B0 and 0 now, branch `if@51` hit `[102,6]` in B0 and `[0,312]` now. The bootstrap resolves `cwd/dist`; the B0 checkout had `dist/`, the final coverage run ran in this worktree before `npm run build:prod` created `dist/` (only this worktree path differs; source is the same).
- **source changed since B0 (session-fixture)**: `src/ui/stories/pages/session-fixture.ts` grew from 27 lines to 585 changed lines; B0 old fixture 17/17 lines, now 92/111 lines, 25/31 functions, 34/54 branches; plus the instrumenter mapping differences.

| File | Points moved (>10) | Cause |
|:--|:--|:--|
| `backend/core/agentic/errors.ts` | lines -15.2pt; statements -15.2pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/attachment/errors.ts` | lines -20.0pt; statements -20.0pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/devops/redact.ts` | lines -18.8pt; statements -17.9pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/eval/errors.ts` | lines -38.1pt; statements -38.1pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/hierarchy/errors.ts` | lines -12.5pt; statements -12.5pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/interaction/errors.ts` | lines -19.9pt; statements -19.9pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/persistence/fsStore.ts` | lines -32.8pt; statements -33.8pt; branches -50.0pt | instrumenter + execution: EEXIST path and loadRecords loop branches not hit (branch hits 9->4) |
| `backend/core/plan/errors.ts` | lines -50.0pt; statements -50.0pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/tools/builtin/fs.tool.ts` | functions +25.0pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/tools/builtin/glob.shared.ts` | lines -13.9pt; statements -12.1pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/tools/builtin/team.run.tool.ts` | lines -10.5pt; statements -10.5pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/tools/escalation.ts` | lines -13.3pt; statements -11.7pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/core/tools/shell.service.ts` | functions +20.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/core/workflow/models.ts` | branches -14.6pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/agents.controller.ts` | branches -25.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/ai.controller.ts` | lines -10.1pt; statements -13.9pt; branches -15.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/attachments.controller.ts` | branches -23.5pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/board.controller.ts` | branches -19.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/branding.controller.ts` | branches -26.7pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/budget.controller.ts` | lines -13.6pt; statements -19.2pt; branches -25.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/commands.controller.ts` | lines -16.7pt; statements -21.4pt; branches -29.8pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/cost.controller.ts` | lines -11.4pt; statements -15.0pt; branches -37.5pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/events.controller.ts` | statements -11.1pt; branches -27.1pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/hierarchies.controller.ts` | branches -12.5pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/jobs.controller.ts` | lines -11.6pt; statements -14.8pt; branches -42.9pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/plugins.controller.ts` | branches -13.2pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/projects.controller.ts` | branches -22.9pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/runners.controller.ts` | lines -13.1pt; statements -18.1pt; branches -25.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/scoping.controller.ts` | branches -25.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/sessions.controller.ts` | branches -12.6pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/skills.controller.ts` | branches -10.6pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/tasks.controller.ts` | branches -23.8pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/workflows.controller.ts` | branches -19.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/controllers/workspace.controller.ts` | branches -10.7pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/host/HostController.ts` | branches -10.2pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/host/HostShellController.ts` | branches -10.7pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/host/config.ts` | statements -12.1pt; functions -16.7pt | instrumenter + cwd has no dist/ in worktree (lines 32-33 hit 102->0) |
| `backend/server/host/errors.ts` | lines -10.7pt; statements -10.7pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `backend/server/models/BrandingAsset.ts` | branches -25.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/models/Settings.ts` | branches -12.5pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/models/SkillRecord.ts` | branches -25.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `backend/server/module.ts` | lines -10.8pt; statements -10.4pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/ai/cost-client.ts` | lines -14.8pt; statements -12.9pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/chat/session-activities/harness-session-activities.component.ts` | statements -10.8pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/chat/session-activities/session-activities-model.ts` | lines -10.4pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/evals/harness-eval-run.page.ts` | lines -11.3pt; statements -14.5pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/graph/run-graph-mini/run-graph-mini.component.ts` | lines -11.4pt; statements -13.4pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/memory/harness-memory.types.ts` | lines -10.1pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/modal/harness-modal-section/harness-modal-section.component.ts` | lines -14.4pt; statements -21.7pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/modal/harness-modal/modal-layer-stack.ts` | lines -24.4pt; statements -21.4pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/modal/harness-modal/modal-resize.ts` | lines -18.2pt; statements -18.2pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/path-input/harness-path-input/path-input-path.ts` | lines -20.0pt; statements -17.4pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/recovery/harness-recoverable-group/harness-recoverable-group.component.ts` | lines -12.2pt; statements -18.6pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/recovery/harness-recovery.types.ts` | lines -10.8pt; statements -10.5pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/right-panel/harness-right-panel-stub/harness-right-panel-stub.component.ts` | lines -13.3pt; statements -19.0pt; functions +100.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/right-panel/harness-right-panel/lazy-component.ts` | lines -17.5pt; statements -16.0pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/right-panel/harness-right-panel/plugin-activity.ts` | lines -12.5pt; statements -10.5pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/right-panel/harness-right-panel/right-panel.registry.ts` | lines -15.0pt; statements -13.7pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/right-panel/harness-right-panel/split-tree.ts` | lines -16.5pt; statements -13.4pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/right-panel/leave-workspace.guard.ts` | lines -30.0pt; statements -33.3pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.ts` | statements -14.0pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/shell/harness-destinations.ts` | lines -12.4pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/shell/harness-rail/harness-inner-aria.directive.ts` | statements -11.3pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/shell/harness-rail/harness-rail.component.ts` | lines -10.5pt; statements -16.3pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/shell/harness-shell/harness-shell.component.ts` | statements -10.2pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/studio/harness-agent-test-bench/harness-agent-test-bench.component.ts` | lines -11.5pt; statements -14.7pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/theme/harness-theme-mode/harness-theme-mode.component.ts` | lines -23.9pt; statements -28.2pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/theme/theme-mode.service.ts` | statements -13.2pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/workflow/block-mix.ts` | lines -16.8pt; statements -12.9pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/workflow/harness-block-palette/harness-block-palette.component.ts` | lines -12.2pt; statements -18.6pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/workspaces/bottom/bottom.component.ts` | lines -18.0pt; statements -18.6pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/workspaces/bottom/bottom.registry.ts` | lines -12.5pt; statements -12.7pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/workspaces/composer-mic.registry.ts` | lines -12.5pt; statements -12.7pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/workspaces/genui-action-events.ts` | statements -17.1pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/workspaces/harness-file-preview/preview-content.ts` | lines -11.3pt; statements -10.8pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/workspaces/harness-workspace-approval-selector/harness-workspace-approval-selector.component.ts` | lines -16.3pt; statements -18.6pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/workspaces/harness-workspace-inspector/harness-workspace-inspector.component.ts` | statements -10.1pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.ts` | lines -15.6pt; statements -20.1pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/workspaces/harness-workspace-topbar-host/harness-workspace-topbar-host.component.ts` | lines -30.1pt; statements -31.7pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/workspaces/harness-workspace-topbar-host/workspace-topbar.registry.ts` | lines -14.1pt; statements -11.3pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/workspaces/harness-workspace-topbar/harness-workspace-topbar.component.ts` | lines -11.0pt; statements -12.9pt | instrumenter: decorators/import/declaration lines from ts-jest CJS absent/ignored under Oxc ESM |
| `ui/harness/workspaces/workspace-branch.registry.ts` | lines -17.1pt; statements -16.7pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/harness/workspaces/workspace-new-session.registry.ts` | lines -20.8pt; statements -19.0pt | instrumenter: ts-jest CJS import/declaration lines absent under Oxc ESM |
| `ui/stories/pages/session-fixture.ts` | lines -17.1pt; statements -16.1pt; functions -19.4pt | source changed since B0 (+558 lines; old fixture 17/17 covered) + instrumenter |

### Coverage of the six known failures

- Jest B0 (`baseline-b0-coverage-jest.json`): `success: false`, **5 failed suites / 7 failed tests** out of 867 suites / 5540 tests; known failures then were `tests/integration/server/creator-scaffold.test.ts` (1), `tests/integration/server/p9m-catalogue-live.test.ts` (1), `tests/unit/plugins/creator-scaffold.test.ts` (3), `tests/unit/plugins/gen-ui/chart-presets.test.ts` (1), `tests/unit/structure/plugin-structure.test.ts` (1); plus thresholds below -> `npm run coverage` was already red on Jest; `chart-presets` and `plugin-structure` were fixed later in the migration.
- Vitest final: **4 failed files / 6 failed tests** out of 869 files / 5547 tests: `tests/integration/server/creator-scaffold.test.ts` (1, `BUG-23-12-2026-20` service-key text), `tests/integration/server/live-route-coverage.test.ts` (1, `/host/shell` 503 rows), `tests/integration/server/p9m-catalogue-live.test.ts` (1, chat contribution), `tests/unit/plugins/creator-scaffold.test.ts` (3, same service-key text). Same six failures as T5. They make the test exit 1; thresholds independently set exit code 1 (`EXIT=1` from `npm run coverage`).

## Item 4 — CI workflow (done and reviewed)

`.github/workflows/jest-coverage.yaml` (commits `79877ea2` -> `7c2875af`) reproduces the `decaf-ts/reusable-actions` master `jest-coverage.yaml` (`e21e3a2f`, 2026-12-14; old version read from the stale local checkout at `8896e8b` in T6A) with this repository's triggers and the report step:

- `node-setup@master` (checked in `actions/node-setup/action.yml` at master: checkout@v7, setup-node@v7 with npm cache, `npm ci`);
- report action `artiomtr/jest-coverage-report-action@v2` with `coverage-file: workdocs/reports/data/report.json`, `base-coverage-file: workdocs/reports/data/report.json`, `skip-step: all`, `threshold: 0`; never checks out the base branch and never runs a test command there (first PR with a Jest base included).
- The report path/format did not need a change. Final `workdocs/reports/data/report.json` checked against `typings/JsonReport.ts`: present `numFailedTestSuites`, `numFailedTests`, `numPassedTestSuites`, `numPassedTests`, `numPendingTestSuites`, `numPendingTests`, `numTodoTests`, `numTotalTestSuites`, `numTotalTests`, `snapshot` (all fields), `startTime`, `success`, `testResults` (869 entries with `assertionResults`, `name`, `status`, ...), `coverageMap` (752 files, direct `statementMap`/`branchMap`/`fnMap` form, which `getFileCoverageMap`/`parseSummary` accept via `'statementMap' in fileCoverage`). Missing fields: `numRuntimeErrorTestSuites`, `wasInterrupted`, `openHandles` — Vitest's JSON reporter does not emit them; the action reads `numRuntimeErrorTestSuites` only inside the error branch of `createReport.ts` (`formatErrors` returns empty when there are no action errors and no threshold results, threshold is 0, and the report is read from a file), so the normal path is unaffected; the end-to-end GitHub run stays unproven until CI runs.
- YAML parse (Node `yaml`): `YAML OK [ 'name', 'on', 'concurrency', 'jobs' ] [ 'build-test' ] 7 workdocs/reports/data/report.json workdocs/reports/data/report.json`. `actionlint` is still not installed.
- `npm run docs` was run (local script, no publish): exit 1 on pre-existing JSDoc parse errors in `plugins/usage/src/ui/helpers/export.ts` (`Invalid type expression "readonly HarnessCostRow[]"`) — file untouched by this task. It generated partial `docs/` (ignored) and rewrote `README.md` and `src/frontend/src/environments/environment.ts`; both were restored with `git checkout --`. Generated docs links to `workdocs/reports/coverage/lcov-report/index.html` and `workdocs/reports/html/test-report.html` resolve to files that exist (`workdocs/reports/junit/junit-report.xml`, `data/report.json` also exist).

## Item 5 — Jest removed

Removed (all tracked, `git ls-files | grep -i jest` has only the kept workflow now):

- root: `jest.config.cjs`, `jest.decaf-resolver.cjs`, `tests/jest.home-parent.cjs`, `tests/jest.home-teardown.cjs`, `tests/jest.sequencer.cjs`, `tests/jest.temp-roots.cjs`, `workdocs/reports/jest.coverage.config.cjs`;
- packages: `harness-plugin-sdk` and `plugins/{creator,files,gen-ui,memory,modlens,terminal,workflow}` each lose `jest.config.cjs` and `workdocs/reports/jest.coverage.config.cjs`.

Manifests/scripts/configs:

- root `package.json`: removed `test:unit:jest`, `test:all:jest`, `test:unit:vitest`, `test:all:vitest`; `test:unit` = `vitest run tests/unit --maxWorkers=16`; `test:integration` = `NODE_OPTIONS="--preserve-symlinks --max-old-space-size=12288" vitest run tests/integration --maxWorkers=16` (verified with `vitest list tests/integration --filesOnly`: 339 files, including the 15 plugin integration suites); `test:all` = same `NODE_OPTIONS` + `vitest run --maxWorkers=16`; `test:cli` = `vitest run tests/unit/cli tests/integration/cli`; `test:dist` and `parity:*` names kept; removed `jest-environment-jsdom` from devDependencies.
- `package-lock.json`: `npm install --package-lock-only --ignore-scripts --no-audit --no-fund` removed 465 lock lines (only `jest-environment-jsdom`, `@jest/environment-jsdom-abstract`, `@types/jsdom` and jest-environment's nested packages; `node_modules` symlink preserved). `jest` itself stays in `node_modules` and the lock as a dependency of `@decaf-ts/for-testing` (`npm ls jest` shows it under `@decaf-ts/for-testing`); that is not ours.
- 9 package manifests (`harness-plugin-sdk`, `plugins/{creator,files,gen-ui,memory,modlens,office,terminal,workflow}`): `coverage` now runs the package tests with `vitest.package-coverage.config.ts` via `HARNESS_COVERAGE_PACKAGE=<pkg>`; per-package reports keep the old paths under the package's `workdocs/reports`. Tested `npm --prefix plugins/creator run coverage` -> exit 0, `Statements 80.04% (1753/2190), Branches 67.32% (1166/1732), Functions 81.91% (308/376), Lines 82.77% (1663/2009)`. `plugins/office` (previously pointing at a missing Jest config) uses the same config.
- `tsconfig.json` and `harness-plugin-sdk/tsconfig.json`: `types` no longer include `jest` (`["node"]`).
- `.gitignore` (root + 11 packages): removed `!/workdocs/reports/jest.coverage.config.cjs`; `.npmignore` (root + 11 packages): `jest.config.ts` -> `vitest.config.ts`; `.snyk`: `jest.config.ts` -> `vitest.config.ts`; `.vscode/launch.json`, `tasks.json`, `settings.json`: run/debug/tasks now invoke Vitest (`node_modules/vitest/vitest.mjs run`, `npm run test:unit`, `npm run test:integration`), Jest extension settings removed.
- Guards updated without weakening: `tests/unit/test-runner-partition.test.ts` now asserts every Node test file is selected by Vitest, every selected file imports `vitest`, and no tracked text file, script or manifest names Jest outside the documented exceptions (the exception list and reasons are in the test itself and in the "Remaining Jest lines" section below). `tests/unit/frontend/gen-ui/genui-plugin-shape.test.ts` scans `vitest.config.ts`, `vitest.coverage.config.ts`, `vitest.package-coverage.config.ts` instead of `jest.config.cjs`; `tests/unit/structure/slots-entry.test.ts` and `tests/unit/structure/src-boundaries.structure.test.ts` scan the Vitest configs (+ root tsconfigs) with the same assertions; `tests/unit/parity/baseline-inventory.test.ts` points its test-support capability at the Vitest configs and asserts the scripts do not contain `jest` (test title kept unchanged).
- Comments naming Jest updated to the current runner in `vitest.config.ts`, `tests/support/vitest.setup.ts`, `bench/parity-session.mjs`, `tests/unit/cli/{exit-codes,run-cli}.test.ts`, `tests/unit/core/cost/cost-history.test.ts`, `tests/unit/core/eval/bounded-regex.test.ts`, `tests/unit/core/tools/skill-registry.test.ts`, `tests/unit/frontend/harness-ui/at-file-utils.test.ts`, `plugins/providers/tests/unit/layout-styles.test.ts`, `plugins/voice/tests/unit/support.ts`, `tests/integration/server/fixtures/plugins/harness-wp3-gateway-fixture/entry.mjs`; removed `delete workerEnv.JEST_WORKER_ID` from `tests/integration/core/workflow/resume-cas-atomic.test.ts` (only `VITEST_*` remains).

### Search for `jest` over tracked files — every remaining line explained

Command: `git grep -n -i -w jest -- . ':!workdocs/ai' ':!plugins/creator/tools/.vendor' ':!upstream'` (word-boundary; the base64 payload of `workdocs/assets/decaf-logo.svg` has the letters only as substring, not a word). Remaining files and lines:

- `.github/workflows/jest-coverage.yaml:68` — `uses: artiomtr/jest-coverage-report-action@v2`; workflow file name and action name kept by the task (badges/links point to it).
- Badge lines, only the workflow URL `jest-coverage.yaml`: `README.md:12`, `workdocs/2-Badges.md:6`, `harness-plugin-sdk/README.md:11`, `harness-plugin-sdk/workdocs/2-Badges.md:5`, `plugins/{creator,files,gen-ui,memory,modlens,providers,terminal,workflow}/README.md:11`, `plugins/{creator,files,gen-ui,memory,modlens,terminal,workflow}/workdocs/2-Badges.md:5`. File name kept, links resolve.
- `package-lock.json` (375 word matches): `jest`, `@jest/*`, `@types/jest`, `ts-jest`, `jest-junit`, `jest-html-reporters`, `jest-environment-jsdom` entries; `jest` stays as transitive dependency of `@decaf-ts/for-testing`; `jest-environment-jsdom` was removed from root devDependencies and lock (its residual folder in `node_modules` is untracked/ignored).
- `.idea/runConfigurations/{All Tests.xml,All_Tests.xml,Bundling_Tests.run.xml,Integration_Tests.run.xml,Unit Tests.run.xml}` (5 files, 2 lines each: `jest-package`, `jest-options`): JetBrains Jest run configurations, not run by tests or CI; kept as exceptions for the owner to replace/remove.
- `src/` (task forbids changing `src`): `src/frontend/src/app/services/harness-recovery.contract.ts:7` (comment "Node-based Jest suites"), `src/ui/agent/UNUSED.md:15,202` (historical removal note), `src/ui/harness/testing/harness-ui-testing.ts:207,215` (comment "jest preset"), `src/ui/harness/workspaces/workspace-session-model.ts:91` (command-word regex includes `jest` as a literal alongside `vitest`).
- `plugins/open-with/src/backend/discovery.ts:9` — comment "so Jest fixtures drive discovery"; plugin source, task says do not change plugin code.
- `UPSTREAM_REFS.md:208` — historical heading `### 2026-12-08 — SAA-3220 (Jest baseline hygiene)`; upstream reference log.
- `tests/unit/parity/baseline-inventory.test.ts:477,505,506` — test title kept ("has the jest harness...") and assertions `expect(scripts["test:unit"]).not.toContain("jest")` / `test:all` rejecting Jest.
- `tests/unit/structure/src-boundaries.structure.test.ts:166` — test title kept ("root tsconfig and jest config do not cite src/client"); the loop now scans `tsconfig.json`, `tsconfig.vitest.json` and the three Vitest config files.
- `tests/unit/test-runner-partition.test.ts` (15 lines): the guard itself names Jest to forbid it and holds the exception list/reasons.
- Excluded from the guard's scan, with reasons in the test: `workdocs/ai/**` (agent history, never edited), `upstream/**` (vendored reference snapshot), `plugins/creator/tools/.vendor/**` (vendored encrypted with-ai package).

## Item 6 — `tests/support` folder (done in T6A)

Commits `040bb7b1` and `79877ea2` (see `REPORT-T6A.md`): `tests/vitest.setup.ts` and `tests/vitest.global-setup.ts` moved to `tests/support/` (references updated in `vitest.config.ts` and `tsconfig.vitest.json`); `tests/workspace-target.ts` deleted after a search proved no importer (the only match is the unrelated literal `"workspace-target"` in `reloaded-context-update.test.ts:16`; `TEST_TARGET` stayed); Jest setup files stayed until Jest left and are now deleted in item 5; no test file changed folder. Helpers imported across areas are listed in `REPORT-T6A.md` with counts and left in place.

## Item 7 — tracked documents outside `workdocs/ai`

Updated (all English, no test command left on Jest):

- `README.md:152`, `workdocs/5-HowToUse.md:75`: `coverage` row now says `vitest.coverage.config.ts` (Istanbul, thresholds 60/81/79/77; reports under `workdocs/reports`).
- `AGENTS.md:427`: plugin packages keep no package configuration of their own (Vitest root configuration).
- `workdocs/tutorials/Contributing.md` and the 8 plugin/SDK copies: `jest-environment-jsdom` -> `jsdom` as the declared dev dependency.
- `workdocs/tutorials/For Developers.md` and the 8 plugin/SDK copies: `test:unit`/`test:integration`/`test:all` describe Vitest; `coverage` describes `vitest.coverage.config.ts` (Istanbul + HTML/JUnit/JSON reports); "Preconfigured Jest-based testing" -> Vitest; base config `jest.config.ts` -> `vitest.config.ts`; `workdocs/reports/jest.coverage.config.ts` -> `vitest.coverage.config.ts`; workflow list `jest-test`/`jest-coverage` renamed to test/coverage descriptions; tree entries `vitest.config.ts`, Vitest HTML report, `vitest.coverage.config.ts`; VS Code recommendation `Jest` -> `Vitest`; "Jest works seamlessly" -> Vitest; WebStorm "Jest integration" -> "Vitest integration".
- `workdocs/confluence/Continuous Integration-Deployment/GitHub.md` and the 8 plugin/SDK copies: `workdocs/reports/jest-reports.config.ts` -> `vitest.coverage.config.ts`.
- Plugin README badges are unchanged because they point at the workflow file name `.github/workflows/jest-coverage.yaml`, which stays.

`workdocs/ai` — changed nothing. Path, line, new text for the live files (historical `.history/` entries and old task/spec reports are archival records and were not listed for rewrite; `workdocs/ai/project/.codebase-scan.txt` is a generated snapshot: lines 98,99,138,566 list `jest.config.cjs`, `jest.decaf-resolver.cjs`, `.github/workflows/jest-coverage.yaml` and `13 jest.config.cjs`; regenerate the snapshot):

| Path:line | New text |
|:--|:--|
| `workdocs/ai/project/TESTING.md:8` | `- Primary framework: Vitest (vitest.config.ts; vitest.coverage.config.ts for coverage)` |
| `workdocs/ai/project/TESTING.md:9` | `- Assertion/mocking: Vitest built-ins; parity UI via Playwright` |
| `workdocs/ai/project/TESTING.md:39` | `- Isolation: per-file Vitest process (forks pool, isolate: true)` |
| `workdocs/ai/project/TESTING.md:43` | `- Thresholds: global branches 60 / functions 81 / lines 79 / statements 77 (vitest.coverage.config.ts:31-36)` |
| `workdocs/ai/project/TESTING.md:44` | `- Reports: workdocs/reports/coverage + html + junit + data/report.json (Vitest coverage/HTML/JUnit/JSON reporters)` |
| `workdocs/ai/project/TESTING.md:49` | `- vitest.config.ts; vitest.coverage.config.ts; vitest.package-coverage.config.ts; package.json test scripts` |
| `workdocs/ai/project/TESTING.md:50` | `- tests/ tree; .github/workflows/jest-coverage.yaml (file name kept; job runs Vitest coverage)` |
| `workdocs/ai/project/STACK.md:44` | `| Vitest (vitest.config.ts; vitest.coverage.config.ts for coverage) | unit + integration tests | package.json scripts.test:*; vitest.config.ts |` |
| `workdocs/ai/project/STACK.md:49` | `| GitHub Actions | CI: jest-coverage (Vitest coverage), CodeQL, Snyk, Trivy, docker-publish, parity-gates | .github/workflows/ |` |
| `workdocs/ai/project/CONVENTIONS.md:40` | `- Coverage expectation: global thresholds branches 60 / functions 81 / lines 79 / statements 77 (vitest.coverage.config.ts:31-36)` |
| `workdocs/ai/project/CONVENTIONS.md:46` | `- vitest.coverage.config.ts; vitest.package-coverage.config.ts` |
| `workdocs/ai/project/INTEGRATIONS.md:17` | `| GitHub Actions | CI | jest-coverage (Vitest coverage), CodeQL, Snyk, Trivy, parity, docker | GitHub auth | low | .github/workflows/ |` |
| `workdocs/ai/skills/harness-plugin/SKILL.md:167` | remove `jest.config.cjs` from the plugin folder listing (`tsconfig.json  eslint.config.js`) |
| `workdocs/ai/skills/harness-plugin/references/decorators.md:71` | `npx vitest run tests/unit/structure/plugin-structure.test.ts` |
| `workdocs/ai/artifacts/BUG-23-12-2026-19-usage-plugin-structure-spec-fails-on-cla.md:16` | `npx vitest run tests/unit/structure` |
| `workdocs/ai/artifacts/BUG-23-12-2026-08-git-and-settings-plugins-do-not-register.md:23` | reproduce from source with Vitest (`npx vitest run`), removing the "under jest" wording |
| `workdocs/ai/artifacts/HANDOFF-23-12-2026-03-providers-validate-the-screen-and-contin.md:25` | `- Tests and builds under a memory watchdog, at most 4 Vitest workers. Commit subject ...` |
| `workdocs/ai/artifacts/HANDOFF-23-12-2026-03-providers-validate-the-screen-and-contin.md:65` | `- BUG-23-12-2026-08: under Vitest with RAM persistence ...` |
| `workdocs/ai/specs/features/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin/checks.md:4` | `Run unit: npm --prefix plugins/terminal run build && npx vitest run tests/unit/structure tests/unit/plugins/plugin-ui-exports.test.ts` |
| `workdocs/ai/specs/features/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin/checks.md:6` | `Run server: npm --prefix plugins/terminal run build && npx vitest run tests/integration/terminal/terminal-pty-contract.test.ts tests/integration/server/terminal-plugin-v2.test.ts tests/integration/server/terminal-plugin-boot.test.ts tests/integration/server/plugin-ui-module.test.ts` |
| `workdocs/ai/specs/features/chat-regression-tests/checks.md:5,6` | replace the two `Run ...: NODE_OPTIONS=... npx jest ...` lines with `npx vitest run ...` equivalents (same test files; `-t "C7"` stays) and `Run jest` -> `Run vitest` |
| `workdocs/ai/specs/features/chat-regression-tests/checks.md:12,42,57,65,90,107-110,113,114,119,136,139,142` | `Proof: run vitest | ...` and "Vitest prints plain text" wording |
| `workdocs/ai/specs/features/chat-regression-tests/REPORT.md:10,26,32,42,43` | runner references `Jest`/`jest.config.cjs`/`npx jest` -> Vitest/`vitest.config.ts`/`npx vitest run` |
| `workdocs/ai/specs/features/chat-regression-tests/plan.md:38,44,45,61,62,71` | Vitest runner in place of Jest (`jest.config.cjs` -> `vitest.config.ts`; `npx jest <files>` -> `npx vitest run <files>`) |

## Decisions flagged for review

- `DECISION FLAGGED FOR REVIEW: absolute include/exclude patterns in vitest.coverage.config.ts vs relative src/**` — relative `src/**` matched `plugins/*/src/**` under Vitest's picomatch `contains` option (first full run measured 1,268 files); absolute patterns keep the exact root `src` set.
- `DECISION FLAGGED FOR REVIEW: reportOnFailure: true in the coverage configs` — Jest wrote coverage reports with failing tests; Vitest skips reports on failure unless set, and the CI report/JSON must exist with the six known failures.
- `DECISION FLAGGED FOR REVIEW: --maxWorkers=8 for npm run coverage vs 16 in test scripts` — with 16 the first full coverage run hit two 30 s test timeouts (`providers-controller.test.ts`, `provider-credential-onboarding.test.ts`) under instrumentation; both pass alone and the full run with 8 passed 5514 tests with only the 6 known failures. No timeout was raised.
- `DECISION FLAGGED FOR REVIEW: vitest.package-coverage.config.ts driven by HARNESS_COVERAGE_PACKAGE vs 9 package-local configs` — keeps the per-package coverage scripts working after deleting the Jest configs with one shared config; per-package output paths stay under each package's `workdocs/reports`. `plugins/office` (pre-existing broken coverage script) now uses it too.
- `DECISION FLAGGED FOR REVIEW: choose git-ls-files scan with an explicit exception list in test-runner-partition.test.ts vs walking the tree` — covers every tracked file/script/manifest, ignores ignored build output and `workdocs/ai`/upstream/vendor; each exception has its reason in the test.
- `DECISION FLAGGED FOR REVIEW: keep .idea JetBrains Jest run configurations as documented exceptions vs guessing a Vitest XML schema` — not used by tests/CI; VS Code launch/tasks/settings were converted to Vitest; `.idea` five files remain for the owner to regenerate/remove.
- `DECISION FLAGGED FOR REVIEW: test titles with Jest kept in baseline-inventory/src-boundaries vs renaming tests` — task says every test keeps its name; titles stay and the guard lists the files; assertions now target the Vitest configs/Vitest absence.
- `DECISION FLAGGED FOR REVIEW: npm run docs exits 1` — pre-existing JSDoc parse errors in `plugins/usage/src/ui/helpers/export.ts` (plugin code not changed by task); `docs` only generated local files (ignored); the tracked files it rewrote were restored.
- Five intentional guard assertion updates (baseline-inventory, genui shape, slots-entry, src-boundaries, test-runner-partition) keep or strengthen the rule; no behavior test assertion changed.

## Gates (final commit `b43b9fd9`; tracked tree clean)

- `npm run coverage` — **exit 1** (6 known test failures and thresholds below; reports written)
```text
Test Files  4 failed | 853 passed | 12 skipped (869)
     Tests  6 failed | 5514 passed | 2 expected fail | 25 skipped (5547)
  Duration  225.02s (transform 34.21s, setup 10.86s, import 366.07s, tests 1163.43s, environment 345ms)
Statements   : 37.64% ( 24954/66285 )
Branches     : 50.49% ( 15745/31179 )
Functions    : 33.36% ( 4601/13791 )
Lines        : 38.41% ( 23319/60700 )
ERROR: Coverage for lines (38.41%) does not meet global threshold (79%)
ERROR: Coverage for functions (33.36%) does not meet global threshold (81%)
ERROR: Coverage for statements (37.64%) does not meet global threshold (77%)
ERROR: Coverage for branches (50.49%) does not meet global threshold (60%)
EXIT=1
```
  Failed files: `tests/integration/server/creator-scaffold.test.ts`, `tests/integration/server/live-route-coverage.test.ts`, `tests/integration/server/p9m-catalogue-live.test.ts`, `tests/unit/plugins/creator-scaffold.test.ts` (×3 tests).

- `npm run test:all` — **exit 1** (same 6 known failures)
```text
Test Files  4 failed | 853 passed | 12 skipped (869)
     Tests  6 failed | 5514 passed | 2 expected fail | 25 skipped (5547)
  Duration  127.93s (transform 29.47s, setup 12.56s, import 430.04s, tests 1491.18s, environment 428ms)
```

- `npm run test:cli` — **exit 0**
```text
Test Files  21 passed (21)
     Tests  143 passed (143)
  Duration  6.66s
```

- `npm run parity:contract` — **exit 0**
```text
Test Files  1 passed (1)
     Tests  7 passed (7)
  Duration  8.33s
```

- `npm run test:frontend -- 'src/app/**/*.spec.ts'` — **exit 0**
```text
Test Files 23 passed (23)
     Tests 199 passed (199)
  Duration 19.30s
```

- `npm run build:prod` — **exit 0** (`Command - Scripts built successfully.` for the last workspace; symlink restored afterward; no publish).
- `./node_modules/.bin/eslint . --ignore-pattern 'angular-lib/**'` — **exit 0** (no output).
- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` — **exit 0** (no output).
- `node` `yaml.parse` of `.github/workflows/jest-coverage.yaml` — OK, 7 steps, `coverage-file`/`base-coverage-file` = `workdocs/reports/data/report.json`; `actionlint` not installed.
- `npm --prefix plugins/creator run coverage` — exit 0; `Statements 80.04% (1753/2190), Branches 67.32% (1166/1732), Functions 81.91% (308/376), Lines 82.77% (1663/2009)`.
- `git grep -n -i -w jest` on tracked files (outside workdocs/ai/vendor/upstream): 375 lines in `package-lock.json` (transitive for-testing), 1 workflow line, 19 badge lines, 5 `.idea` files (10 lines), 4 `src` files (6 lines), 1 plugin source comment, `UPSTREAM_REFS.md`, 3 lines in two test titles/assertions, 15 lines in the partition guard itself; every one is listed and explained in item 5.

## Tokens

- planner: not available
- implementer: not available

## Documented symbols

No product source (`src/**` or plugin source) changed. Documentation/comments updated: `vitest.config.ts`, `vitest.coverage.config.ts`, `vitest.package-coverage.config.ts`, `tests/support/vitest.setup.ts`, `tests/unit/test-runner-partition.test.ts`, `tests/unit/parity/baseline-inventory.test.ts`, `tests/unit/structure/{slots-entry,src-boundaries.structure}.test.ts`, `tests/unit/frontend/gen-ui/genui-plugin-shape.test.ts`, test comments listed in item 5, and tracked docs listed in item 7 (README, AGENTS, workdocs tutorials/contributing/for-developers/confluence copies, plugin docs).

STATUS: DONE
