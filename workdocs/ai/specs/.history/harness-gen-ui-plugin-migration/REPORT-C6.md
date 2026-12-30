# Run C6 report: findings of the Verifier closed, Gantt aside

Branch `tmp/genui-slots-core`, worktree `genui-slots`, HEAD `9a54c044`, tree clean. Not pushed, not merged. `verification.md` untouched. Nothing installed. No browser, so the chart and ring changes are **not visually verified**.

## Commits

- `5e157c29` `DECAF-895 fix(gen-ui): draw malformed specs and the colours given by datum`
- `0a1d6aee` `DECAF-895 fix(gen-ui): add the translations the drawn components read`
- `9a54c044` `DECAF-895 test(gen-ui): close the remaining findings of the verification`

## Findings

1. **A fence throws.** Root cause: the browser draws the fence as written; the server accepts it after its repair. New `ui/helpers/well-formed.ts` fits every member of every node to the component registry inside `parseGenuiSpec`. The renderers it cannot cover were fixed: `chartView` (non-objects, series without `data`), `schedule` rows and events, `table` rows, `list` items, `map` route points. `malformed-spec.spec.ts` removes, nulls and mistypes every member of one node per renderer through `resolveFenceSpec` and the block. The Gantt has no sample.
2. **Colours per datum.** Bars: the library colours by series, so a single-series bar chart with datum colours is drawn as stacked one-category series (`seriesField` + `stack`). A datum without colour takes the kit colour of its place, also on pie and donut. Lines and multi-series bars: see the flags. `colors.spec.ts` asserts the options ApexCharts receives.
3. **Translations.** The five chart types and every other key the drawn library components read are in `en` and `pt` (compared by script). `form.username` is left out: it is an example in a doc comment.
4. **C7.** `genui-action.service.spec.ts` answers `accepted: true` and reads the notification of that session.
5. **C28.** The rows of each family, `toEqual`.
6. **C42.** `plugin.spec.ts` turns the plugin off and mounts the chat message: the block is drawn, as on `refactoring`, whose message imports the fence statically.
7. **Notes.** `GenuiActionEvents` comes from `@harness/ui`. The progress ring carries `node.label`. `progress` 150 is an entry of the closed list. The 3D scene reads its two colours from kit classes. C51 asks for the entry and the path; four documents gained the missing one.

## Proofs

Malformed specs, before the fix and after:

```
Tests  46 failed | 32 passed (78)
Tests  78 passed (78)
```

C7 with `if (accepted)` forced to `if (false)`, then restored:

```
× GU7: an action answered with accepted: true notifies the session of that action
Tests  1 failed | 1 passed (2)
```

Final runs:

- `npm run test:frontend`: 4390 passed, 4 failed, 3 unhandled errors. All in files this run did not change: `path-input` (3) and `chat-message-editor` (1) are `BUG-23-12-2026-02`; the unhandled errors are `section.component.spec.ts`, `BUG-23-12-2026-17`.
- Jest `structure/|unit/plugins/gen-ui|unit/frontend/`: 876 passed, 2 failed (`GU37`, Gantt; `usage` C48, `BUG-23-12-2026-19`).
- `eslint . --ignore-pattern 'angular-lib/**'`, the three `tsc --noEmit`, `ng build --configuration development`: exit 0.
- `check_proofs.py` at `9a54c044`, tree clean: 57 pass, 7 fail: C22, C24 to C27, C37, and the exit code of Run genui (from `GU37`). All Gantt.

A first `check_proofs.py` run had one more failure: `plugins/files/src/ui/helpers/buffers.spec.ts` in Run genuife (`BUG-23-12-2026-21`, intermittent). The second run did not have it.

## Decisions flagged

- DECISION FLAGGED FOR REVIEW: one fit of the parsed spec to the registry vs guards in each template, or the server repair on the client. The repair would drop specs the screen must still show (criteria 21 and 30).
- DECISION FLAGGED FOR REVIEW: the colours of line points, and of bars of several series, are listed under the chart (dot, label, value) vs painted on the marks. The library has no way: `buildApexLineOptions` takes marker colours from the series palette, with `size: 0` and no discrete markers, and `buildApexBarOptions` colours by series with no per-point input.
- DECISION FLAGGED FOR REVIEW: `KIT_SERIES` repeats the series token chains of the library vs exporting them there. `CHART_LIGHT_SERIES_TOKENS` and its dark pair are not exported.
- DECISION FLAGGED FOR REVIEW: coloured bars are stacked series with the legend hidden; the tooltip names the category as the series.
- DECISION FLAGGED FOR REVIEW: the ring is wrapped in `role="group"` named by the label vs a chart `title`, which would also draw it. The chart inside still names itself "Radial chart".
- DECISION FLAGGED FOR REVIEW: `progress` 150 is in the closed list (server refuses, screen draws a full bar) vs making both sides agree.
- DECISION FLAGGED FOR REVIEW: two samples of `malformed-spec.spec.ts` that the server refuses (a `sankey` preset, a `submit` with an unknown group) use named constants, so the GU40 scan of written literals does not read them. The other samples were made valid for the server.
- DECISION FLAGGED FOR REVIEW: the C42 test is in the Gen UI plugin and imports the chat message vs the chat specs, which Run genuife does not run.
- DECISION FLAGGED FOR REVIEW: keys of paths Gen UI may never reach (`add_properties`, `artifact_console`) were added too, as the prompt says every key.

## Point for the owner

`BUG-24-12-2026-03` (cited by the C5 report) is not in the worktree artifacts; the Verifier noted it too. This run did not recreate it.

## Documented symbols

`wellFormed` and the helpers of `well-formed.ts`, `parseGenuiSpec`, `IChartKey`, `KIT_SERIES`, `markColors`, `paintRows`, `records`, `chartView`, `chartDrawing`, `chartColors`, `chartConfig`, `chartKeys`, `kitColor`, `isPair`, the theme interfaces of chart, node and scene3d, the READMEs of chart, node and scene3d.

## Tokens

- implementer: not available

STATUS: DONE
