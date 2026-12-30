# Run C3 report: slices S5 and S6

Branch `tmp/genui-slots-core`, worktree `genui-slots`. Not pushed, not merged. S6 is done. S5 is blocked on a dependency install.

## Commits

- `da981384` `feat(gen-ui): convert a gantt node to the library Gantt rows and scale` (S5, pure part)
- `ab094d95` `refactor(gen-ui): draw echart nodes with the Apex charts` (S6)
- `45ee8fcc` `fix(gen-ui): show the chart error state for chart and progress ring nodes` (C33)

## Blocker (S5)

`ngx-decaf-gantt` needs `@worktile/gantt` ^21, `date-fns` ^4, `@date-fns/tz` ^1 and `html2canvas` ^1.4. None is installed, in the worktree or in the main checkout, so `@decaf-ts/for-angular/gantt` cannot compile or be tested. Installing needs the owner's word (plan, Assumptions). Nothing was added to any manifest or lock. The current Gantt stays where it is (`src/ui/gen-ui/components/genui-gantt`), unchanged.

Next run, after the install: build `components/gantt` on `ganttRows` (`ui/helpers/gantt-rows.ts`), with `autoHeight`, `showHelp=false`, `showToolbar=false`, `readonly`, and pass an own `keyboardHelp`.

## What changed (S6)

- `genui-echart` is now `plugins/gen-ui/src/ui/components/chart` (`git mv`). The pure `chartView` (`ui/helpers/chart-view.ts`) picks an Apex family, a table, a notice or the empty state.
- `scatter`, `funnel`, `heatmap`, `treemap` use their Apex component. `sankey`, `graph`, `wordCloud` show a table. A node with only a raw `option` shows a notice.
- Prompt, `SKILL.md` and validator offer 7 presets; flows and relations go to `diagram`/`mermaid`. The guard still keeps all 14 presets and `option` for saved conversations.
- ECharts left `src/` and `plugins/`: engine entry of the asset loader, `build-assets.mjs`, vitest alias, preset builders. Root `devDependencies` keeps the one `echarts` line; lock untouched.
- Text of C32 corrected in `checks.md`.

## Commands and results

- `tsc --noEmit` with `tsconfig.json`, `tsconfig.app.json`, `tsconfig.browser-app.json`: exit 0 (after the last commit's change, `browser-app` only, plus `ng build`).
- `eslint . --ignore-pattern 'angular-lib/**'`: `1 problem (0 errors, 1 warning)`, the baseline warning.
- `npm --prefix plugins/core run build`, `npm --prefix plugins/gen-ui run build`: exit 0.
- Jest `structure/|unit/plugins/gen-ui|unit/frontend/gen-ui|unit/frontend/harness-ui/b18|unit/plugins/workflow|unit/server/boot`: `1 failed, 4 skipped, 621 passed` (the failure is `usage` C48, `BUG-23-12-2026-19`).
- `test:frontend` of gen-ui, workspaces, files and `src/ui/gen-ui` specs: `60 passed (60)`, `817 passed (817)`.
- Whole `npm run test:frontend` (at `ab094d95`): `2 failed | 336 passed (338)`, `4 failed | 4287 passed`, 3 errors, the same as run C2 (3 `harness-path-input`, 1 `chat-message-editor`).
- After `45ee8fcc`: plugin specs `144 passed (144)`; Jest `structure/|unit/frontend/gen-ui|b18` `1 failed, 382 passed` (same C48).
- `ng build --configuration development`: exit 0, `Initial total | 14.49 MB` (14.46 MB in run C2); `apexcharts` in a lazy chunk.

## Checks

Closed: C28, C29, C30, C31, C32, C33. Not closed: C22 to C27. C23 has its pure conversion and `GU23:` tests (31/32, 182/183 days, clock times, progress 0/60/100/150/absent), but no component uses it yet. A `GU43:` test also passes; C43 belongs to S8 and was not marked.

## Regression test

Not needed: no bug fixed. New tests are the proofs of the criteria.

## Decisions flagged

- DECISION FLAGGED FOR REVIEW: S5 component not built, only its pure conversion (unused until the next run) vs installing the 4 peers - install is outside this run.
- DECISION FLAGGED FOR REVIEW: the current Gantt stays in `src/ui` vs moving it as it is (plan fallback) - moving it unchanged would break the plugin structure rules and be rewritten next run.
- DECISION FLAGGED FOR REVIEW: `echarts` alias removed from `src/frontend/src/vitest.config.ts` and `"echarts"` removed from `CHART_PACKAGES` of `frontend-tooling-config.test.ts` vs keeping both - the decision on C32 forbids the name in `src/`; a structure assertion changed.
- DECISION FLAGGED FOR REVIEW: tests of removed behaviour deleted or reduced vs kept - `src/ui/gen-ui/schema.spec.ts` (compared with the library preset builders), the two `sanitizeEChartOption` blocks (library function), the echart asserts of `b18-standards` (5 components to 4) and of `genui-palette.spec`, `echarts.js` in `engine-assets-build`.
- DECISION FLAGGED FOR REVIEW: the new chart component is not added to the `b18` folder list vs adding it - that list refuses a native `<table>`, which the values table uses, as the `table` node does.
- DECISION FLAGGED FOR REVIEW: a node with no preset draws a bar chart; `data`/`series` win over `option`.
- DECISION FLAGGED FOR REVIEW: `gauge` is a half radial (`semi`), `pie` is not a donut; one-mark families (`pie`, `gauge`, `funnel`, `treemap`) with only `series` read the first one.
- DECISION FLAGGED FOR REVIEW: the validator refuses the 7 other presets and a raw `option` vs accepting them silently - they are no longer offered to the model.
- DECISION FLAGGED FOR REVIEW: a drawn chart shows its title through Apex; only table, notice and error show a caption.
- DECISION FLAGGED FOR REVIEW: `GU32` searches for the package specifier and engine files (`'echarts'`, `echarts.js`, a YAML/JSON key), not the word "ECharts" in prose.
- DECISION FLAGGED FOR REVIEW: `gantt-rows.ts` imports `safeScheduleColor` from `src/ui/gen-ui` by relative path until S8; a `tone` with no `color` maps to no colour (to decide with the component).

## What the library lacks

- `ngx-decaf-apex-*-chart`: no error state of its own (only `chartErrorEvent`); bar takes one colour per series.
- `@decaf-ts/for-angular/charts` imports `echarts` statically (`TICKET-24-12-2026-04`); `echarts` stays an optional peer there.
- Gantt: the default read-only help says "E opens the details".

## Difficulties

- One `git add` failed on a passing `index.lock`; it was gone on the check, and the retry worked. Nothing was removed.
- Nothing was looked at in a browser (the plan forbids it). The `spec-lean` Verifier was not dispatched.

## Documented symbols

`ChartFamily`, `ChartColumn`, `IChartNode`, `IChartDatum`, `ChartView`, `chartView`, `GanttScale`, `IGanttTaskRow`, `ganttScale`, `ganttRows`, `DcfHarnessGenUiChartComponent`, `IDcfHarnessGenUiChartTheme`, `dcfHarnessGenUiChartTheme`, `DcfHarnessGenUiNodeComponent.chartFailed`, `OFFERED_ECHART_PRESETS`, `ECHART_PRESETS` (client), `GenuiEChart`, `GenuiAssetLoaderService`; READMEs of `chart` and `node`.

## Tokens

- implementer: not available

STATUS: BLOCKED - S5 needs `@worktile/gantt`, `date-fns`, `@date-fns/tz` and `html2canvas` installed; S6 is done
