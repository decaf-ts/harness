# Run C7: findings of verification round 2, the Gantt aside

Commit `194b8275` on `tmp/genui-slots-core` (not pushed). S5 (Gantt) not touched, nothing installed, `verification.md` not edited.

## Changes

1. **Flat table `details`.** `walkGenuiNodes` and `collectHiddenKeys` read members through `entriesOf` (new, `shared/genui/walk-spec.ts`): a member that is no list is walked as empty, an entry that is no object is skipped, positions are kept. `wellFormed` fits each `details` entry to a list or `null` on its own row. That also fixes two things it did before: a `null` entry was removed (later details moved up one row) and nodes inside a detail were never fitted. The server repair already did this fit.
2. **Repeated labels.** `distinctLabels` (new, `ui/helpers/chart-view.ts`): a repeated label gets trailing ordinary spaces, so each datum has its own category. Used for `echart` bar, line, area, radar, heatmap (series names too) and `chart` bars and lines. Pie, donut, ring, funnel and treemap already drew one mark per row. Scatter is left as it is.
3. **`scene3d` colour.** The computed colour is painted on a one-pixel canvas (as the library charts do) and Three gets an sRGB number. Also applied to `background`. No canvas: the string as given.
4. **`progress` outside 0..100.** `partialRepairGenuiSpec` holds it at the limit instead of dropping the node; the validator error stays in `processed.errors`. The screen clamps too (bar and ring). The entry left the C40 closed list.
5. **Ring and bar without a label** are named `block.progress` (`Progress` / `Progresso`).

## Tests

- `malformed-spec.spec.ts`: `computed` plus a computed reference beside every sample; `table` sample has `details`; flat-details case; row alignment case.
- `colors.spec.ts`: what ApexCharts receives for `A:1, A:2, B:3` (bars, lines, radar, coloured bars, two series with one name, donut, pie).
- `scene3d.component.spec.ts`: computed `oklch()`, the engine gets a number.
- `node.component.spec.ts`: limits on bar and ring; translated name in `en` and `pt`.
- `client-server-acceptance.test.ts`: 150 and -5 accepted on both sides; a non-number is still dropped.

## Results

- jest `structure/|unit/plugins/gen-ui|unit/frontend/`: `Tests: 2 failed, 879 passed, 881 total`
  - `GU37: the core UI folder and its alias are gone and nothing imports them` (Gantt, expected)
  - `usage plugin structure › C48 uses the library and the tokens` (not from this run, filed as `BUG-23-12-2026-19`, excluded by the `Run genui` command)
- `test:frontend` gen-ui, files, workspaces: `Test Files 50 passed (50)`, `Tests 727 passed (727)`
- `tsc --noEmit` on `tsconfig.json`, `tsconfig.app.json`, `tsconfig.browser-app.json`, `tsconfig.spec.json`: exit 0
- `eslint . --ignore-pattern 'angular-lib/**' --ignore-pattern '**/lib/**'`: exit 0. Without the second pattern it exits 1 on the generated, untracked `plugins/*/lib` files.
- `npm --prefix plugins/gen-ui run build`: built
- `check_proofs.py` at `194b8275`, clean tree: `57 pass, 7 fail`: C22, C24 to C27 (no test ran), C37, `Run genui` (only `GU37`: `Tests: 1 failed, 562 passed, 563 total`). All Gantt.

Before the fix (verification round 2, not re-measured): `TypeError: nodes.forEach is not a function`; bars `A:1, A:2, B:3` reached ApexCharts as data `[2,3]`.

## Flagged decisions

- `DECISION FLAGGED FOR REVIEW: repeated labels get trailing spaces` vs one category with side-by-side series. The library groups categories by `String(value)` and takes no axis formatter. Trailing spaces are collapsed in rendered text, so none shows, but the raw strings handed to ApexCharts and to the chart's data table do carry them. A clean fix needs a library change.
- `DECISION FLAGGED FOR REVIEW: a fence whose only fault is progress out of range no longer sends the fence-repair message` vs sending it for a block that now renders. That message says `status=render_failed`. `validate_decaf_ui` and `processed.errors` still name the value.
- `DECISION FLAGGED FOR REVIEW: entriesOf was not applied to submission-registry.ts` vs guarding it too. Its `items`, `options` and `groups` are lists by repair and by `wellFormed`; the fuzz with `computed` passes.

## Not done

- No browser: the `oklch` conversion and the look of repeated labels are not visually verified.
- `PARITY.md` not changed (no ported module or mapping changed).
- Plugin structure skill test: inside the jest run above, no new failure.

## Documented symbols

`entriesOf`, `walkGenuiNodes` (body comment), `distinctLabels`, `chartView`, `partialRepairGenuiSpec`, `PROGRESS_VALUE_ERROR`, `chartRows`, `progressValue`, `engineColor`, `kitColor`, `DcfHarnessGenUiScene3dComponent`.

## Tokens

implementer: not available

STATUS: DONE
