# B17 reviewer report

Reviewer task: `working/harness-ui-b17-b18-reviewer.md` (workspace `default`, project `decaf-ts-harness`, page id `01a28c91-59f6-7b92-b0e3-b5f632ac9e15`, `truncated: false`, 2,151 chars), which points at `working/harness-ui-b12-b16-reviewer.md` -> `working/harness-ui-b13-b14-reviewer.md` -> `working/harness-ui-b15-reviewer.md` -> `working/harness-ui-b8-reviewer.md` -> `working/harness-ui-b7-reviewer.md` -> `working/harness-ui-b6-reviewer.md` -> `working/harness-ui-b3-reviewer.md`, `working/harness-ui-b9-reviewer.md`, `working/harness-ui-b10-reviewer.md`, `working/harness-ui-b17-b18-implementer.md` and `working/harness-ui-parallel-rules.md` (all read with `memory_read_page`, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Judged commit: `1758a27c5cda2718bcc08b830627021979f8c6ee` (`DECAF-895 refactor(ui-harness): batch B17 decaf standards`), 38 files.
- Scope judged: the six B17 folders (`genui-action-provenance`, `genui-block`, `genui-diagram`, `genui-panel-dock`, `genui-plot`, `genui-visual`), the permitted selector-only migration in `genui-node/genui-visual-wiring.spec.ts`, `tests/unit/frontend/harness-ui/b17-standards.test.ts`, `evidence/B17-IMPLEMENTER-REPORT.md` and the B17 row of `evidence/STANDARDS.md` §6.
- `git show --name-only --format= 1758a27` matches the report file list; `genui-visual-wiring.spec.ts` contains only the seven selector-only migrations for removed B17 hooks (no assertion weakened); no `REPORT.md`, shared `_genui-palette.scss` (empty diff across `1758a27^..6e052df`), other batch folder or upstream file changed.
- Other lanes' uncommitted files were left alone; `git status --short -- <B17 paths>` is empty.

## Blocking findings

### B17-F1 — `genui-diagram` dropped `text-anchor: middle` from the edge-label rule (converted scss rule lost, B9/B10 lesson)

The pre-batch stylesheet centred connector labels:

```
$ git show 1758a27^:src/ui/gen-ui/components/genui-diagram/genui-diagram.component.scss | nl -ba | sed -n '69,76p'
    70  .genui-diagram__edge-label {
    71    font-size: 8px;
    72    fill: var(--dcf-color-gray-6);
    73    text-anchor: middle;
    74  }
```

At the batch head the rule is gone and no replacement exists — the edge-label `<text>` has no `text-anchor` attribute and the theme slot carries no such utility/property:

```
$ nl -ba src/ui/gen-ui/components/genui-diagram/genui-diagram.component.html | sed -n '29,33p'
    29          @if (edge.label) {
    30            <text [class]="theme.edgeLabel" data-slot="edge-label" [attr.x]="edge.labelX" [attr.y]="edge.labelY">
    31              {{ edge.label }}
    32            </text>
    33          }

$ grep -n "edgeLabel" src/ui/gen-ui/components/genui-diagram/theme.ts
61:  readonly edgeLabel: string;
97:  edgeLabel: "fill-gray-600 text-[8px] dark:fill-gray-300",

$ grep -n "text-anchor" src/ui/gen-ui/components/genui-diagram/genui-diagram.component.html
50:            text-anchor="middle"
62:              text-anchor="middle"
```

Lines 50 and 62 are only the node label and sub lines; the edge label at line 30 no longer renders centred on `edge.labelX` (SVG default `text-anchor: start`), so every connector label shifts right of its anchor — behaviour differs from the pre-batch version. No spec pins the anchor, so the spec passes without it.

**Required output:** restore centring on the edge-label `<text>` (either `text-anchor="middle"` on the line-30 `<text>` or a theme utility/arbitrary property that emits `text-anchor: middle` in `theme.edgeLabel`), and add an assertion in `genui-diagram.component.spec.ts` that fails when the centring is removed.

## Notes (non-blocking)

- **Dropped-rule audit:** every other deleted scss selector in the six folders maps to a utility/theme slot or a justified dead-hook drop with pre-batch behaviour preserved (`genui-action-provenance` root/name/summary/details/json; `genui-block` root/header rail/title/items/panelHint; `genui-diagram` root/title/empty/canvas/zone/zoneLabel/edge kinds/label/sub/tag/focal inks; `genui-panel-dock` root/header/title/body/empty; `genui-plot` root/chart/title/legend/legendItem/swatch/empty plus the R7 dark chart-4 custom property before `:host`; `genui-visual` root/title/frame/error `mt-2` — the host `ngx-decaf-alert` is `display: block` in the library stylesheet).
- **Radius values verified:** `--dcf-radius-sm` resolves to 6px (`calc(0.625rem * 0.6)`) = `rounded-md`; `--dcf-radius-md` resolves to 8px = `rounded-lg`; `genui-panel-dock` keeps its exact `rounded-[14px]`. The pre-existing `genui-block` README line saying `--dcf-radius-md (12px)` is inaccurate at base (8px) and was not introduced by this batch; left as a note.
- **Contrast (both themes, resolved token values + `contrast_checker.py`/independent calculation):** all changed pairs pass — muted `gray-600` on white/gray-50/gray-100 = 7.56/7.23/6.87; titles `gray-900` = 17.75/16.98; dark `gray-400` on dark page/card/06/03 = 6.82/6.13/5.81/6.33; dark `gray-300` on dark-06 = 10.27; focal label white on `secondary-light-500` = 5.17 and `gray-950` on `secondary-light-400` (#6696f5) = 6.95; diagram inks on pastel fills 11.16–14.38 light and 11.75–13.23 dark; sub/tag 6.48–8.35 light and 11.75–13.23 dark; zone/edge strokes 4.63 light / 5.81 dark, accent edge `warning-700` 10.91 / `warning-400` 5.17, link `tertiary-shade` 5.13 / `secondary-light-400` 5.22; node strokes against fills 3.95–10.63 light and 7.23–16.43 dark (all >= 3:1 UI). No `primary-400`, `opacity-*` on text, hex/rgb/oklch literal or `prefers-color-scheme` in any theme.
- **Host vs inner ARIA / ids:** `genui-panel-dock` keeps `[ariaLabel]` on the library button and marks its decorative icon `aria-hidden="true"`; `genui-action-provenance` has explicit `aria-live="polite"` with `role="status"` on the status root; no fixed ids/`for`; no duplicated `aria-live`.
- **Stale selectors/docs:** independent grep over `src`, `tests` and `plugins` found no remaining removed B17 section selectors in specs/e2e (only unrelated `tests/fixtures/for-angular` reference snapshots). Three stale doc phrases were fixed by the reviewer (see below).
- **Build environment:** `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` exits `1` with 39 `ERROR` blocks at this head (other lanes' uncommitted edits / for-angular dist drift); grep of the log for the six B17 folder paths returns 0 matches. Visual verification: `not visually verified`.
- **Specs under `src/ui` are not in the repo Jest config** (`tsconfig.spec.json` includes only `src/frontend/src`; accepted environment note as B9/B10/B16): component specs were reviewed statically and via source/DOM assertions; `b17-standards.test.ts` runs under Jest and asserts the dark-pair/source contracts.
- **Token report:** `evidence/B17-IMPLEMENTER-REPORT.md` has its `### Tokens` line (`input: not available, output: not available`); `REPORT.md` was not edited. Reviewer tokens: `not available`.

## Fixed by the reviewer (documentation-only)

Commit `c290d667aabedf26b5e97206cf12336766147bf3` — `DECAF-895 docs(ui-harness): batch B17 review doc fixes` (exact-pathspec, 2 files, 3 insertions / 3 deletions):

- `src/ui/gen-ui/components/genui-diagram/README.md` — Spec section now says `styleFor` palette utility classes and minimal host-geometry stylesheet instead of palette expressions/palette-only stylesheet.
- `src/ui/gen-ui/components/genui-action-provenance/README.md` — gotcha now names the parent `<details>` element (`data-slot="details"`) instead of the removed `<details>` hook.

## Gates re-run at this head (plus doc-fix commits)

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC=0` |
| B17/B18 standards | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b1[78]-standards" --runInBand --verbose` | `Test Suites: 2 passed; Tests: 17 passed, 17 total` (B17 suite 9/9, B18 suite 8/8) |
| ESLint | `./node_modules/.bin/eslint <changed/new TS files>` | `ESLINT=0` |
| Angular build | `cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development` | `BUILD_EXIT=1`, 39 `ERROR` blocks; 0 mention any B17/B18 path |
| §7 greps | BEM/state/legacy hooks, inline `styles:`/`template:`, `style=`, `[style.`, selector prefix over the six folders | zero matches in class-hook contexts; every folder has `theme.ts`; dark mixin present in every scss |
| Native leftovers | `NATIVE_RE` over B17 templates | zero unexpected native controls (structural markup only) |
| a11y scanner | `a11y_scanner.py <folder> --format text` per folder | only reusable-fragment landmarks/embedded heading findings (triaged, same as B5–B16) |
| Contrast | resolved token palette + independent calculation / `contrast_checker.py` | all B17 pairs pass in light and dark (B17-F1 is layout, not contrast) |

## Accessibility skill rerun

- `accessibility-audit`: `a11y_scanner.py` per B17 folder — only `landmark-*`/`heading-missing-h1` fragment-level findings (triaged: reusable components inside app shell/page that owns landmarks; plot/diagram/visual/iframe keep `role="img"`/`role="alert"` and accessible names). No non-landmark Critical/Serious finding.
- `fixing-accessibility` / `baseline-ui` static pass: explicit `aria-live` on the provenance status; decorative close icon `aria-hidden`; library button/alert roles and labels forwarded; `[ngStyle]` geometry with no `[style.*]`; no hover-only actions; no gradients/motion changes; reduced-motion untouched.
- False positives triaged: scanner fragment landmarks/headings; `[attr.*]` binding false positives if any.

## Documented symbols check

Changed/added public surface: public `readonly theme` on all six B17 components (approved B10/B16 decision); `IGenuiActionProvenanceTheme`/`genuiActionProvenanceTheme` (dead hooks dropped, utilities), `IGenuiBlockTheme`/`genuiBlockTheme` (dead badge hook dropped), `IGenuiDiagramTheme`/`genuiDiagramTheme` + `GenuiDiagramPaint`/`styleFor` return type changed to utility paint with `paintClass`/`edgeClass` added and documented, `IGenuiPanelDockTheme`/`genuiPanelDockTheme` (dead badge/close hooks dropped), `IGenuiPlotTheme`/`genuiPlotTheme` (`chart`/`title`/`legendItem` added), `IGenuiVisualTheme`/`genuiVisualTheme` (dead invalid hook dropped) plus `GenuiVisualComponent.frameStyle` computed added with doc. JSDoc/TSDoc and READMEs updated; remaining doc staleness fixed by the reviewer (above).

## Token report

`evidence/B17-IMPLEMENTER-REPORT.md` contains its `### Tokens` line (`input: not available, output: not available`); `REPORT.md` was not edited (orchestrator-owned). Reviewer tokens: `not available`.

VERDICT: CHANGES REQUESTED
STATUS: DONE
