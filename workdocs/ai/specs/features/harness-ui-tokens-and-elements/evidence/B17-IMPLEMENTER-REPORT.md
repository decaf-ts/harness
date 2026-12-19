# Implementer report — batch B17 (gen-ui standards batch 1, 6 folders)

Task page: `working/harness-ui-b17-b18-implementer.md` (page id
`01a28c83-adc1-7940-bb6f-9a5e250c9c6c`, `truncated: false`, 2,241 chars), which points at
`working/harness-ui-b12-b16-implementer.md`, `working/harness-ui-b13-b14-implementer.md`,
`working/harness-ui-b15-implementer.md`, `working/harness-ui-b3-implementer.md` and
`working/harness-ui-parallel-rules.md` (all read, untruncated). Scope: B17 row only —
`genui-action-provenance`, `genui-block`, `genui-diagram`, `genui-panel-dock`, `genui-plot`,
`genui-visual`, their sibling specs/themes/templates/READMEs,
`tests/unit/frontend/harness-ui/b17-standards.test.ts`, and selector-only test migrations in
`src/ui/gen-ui/components/genui-node/genui-visual-wiring.spec.ts`. B18 is a separate commit.
No other batch folder, shared `_genui-palette.scss`, `REPORT.md` or upstream file was edited.

## What was built (batch B17)

- **S3 standards conversion:** all `genui-*__*` hooks removed from templates, theme maps, scss and
  specs. Only non-BEM root hooks remain (`dcf-genui-action-provenance`, `dcf-genui-block`,
  `dcf-genui-diagram`, `dcf-genui-panel`, `dcf-genui-plot`, `dcf-genui-visual`). Structure and
  state are exposed through `data-slot` and existing `data-status`/`data-variant`/`data-kind`/
  `data-type` attributes. Every scss file keeps `@use "../genui-palette"` +
  `@include genui-palette.dark-palette`; only `:host` geometry (plus the R7 chart-4 custom
  property in `genui-plot`) remains. `theme` is public `readonly` in all six components (same
  approved decision as B10/B16). Every `[style.*]` binding became `[ngStyle]`
  (`genui-block` gap, `genui-plot` series fill/stroke/background, `genui-visual` iframe height).
- **Readability/a11y:** `genui-action-provenance` gained explicit `aria-live="polite"` on the
  same line as `role="status"` (scanner-required); decorative close icon in `genui-panel-dock`
  is `aria-hidden="true"`.
- **Contrast (AA in both themes):** all text uses `text-gray-600 dark:text-gray-400` on surfaces
  or `text-gray-900 dark:text-white` for titles; diagram node fills stay light pastel tints in
  both palettes with dark ink (`fill-gray-900 dark:fill-gray-800`), focal flips to
  `fill-white dark:fill-gray-950`; strokes use `stroke-*-700`/`800` light or `dark:stroke-*-800`/
  `-400` over light fills (all >= 3:1); no `opacity-*` on text; no hex/rgb/oklch literal in any
  theme.

### SCSS selector → slot mapping (every removed rule accounted for)

**genui-action-provenance** (58L → 7L host scss):
`.genui-provenance` → `root` (`dcf-genui-action-provenance` + flex/padding/surface/muted);
`__name` → `name` (`font-semibold`); `__summary` → `summary` (`min-w-0 basis-full truncate` +
muted); `__details` → `details` (`basis-full`); `__json` → `json` (`m-0 mt-1 max-h-40
overflow-auto rounded-md bg-white p-2 text-xs dark:bg-white/[0.03]`). Dead hooks without a CSS
rule (`__dot`, `__label`, `__status`, `__empty`) dropped and replaced by `data-slot`; `:host`
kept.

**genui-block** (70L → 8L host scss):
`.genui-block` → `root`; `__header` → `header` (accent rail
`border-s-secondary-light-500/45 dark:border-s-secondary-light-400/45`); `__title` → `title`;
`__items` → `items`; `__panel-hint` → `panelHint`; `:host` text colour moved to `root`; dead
`__badge` hook dropped → `data-slot`; `[style.gap.px]` → `[ngStyle]` preserving the 24px/16px
gap spec.

**genui-diagram** (120L → 9L host scss):
`.genui-diagram` → `root`; `__title` → `title`; `.genui-empty` → `empty`; `.diagram svg` →
`canvas`; zone rect/text rules → `zone`/`zoneLabel`; four `[data-kind]` edge rules →
`edgeKinds.solid|dashed|accent|link` selected by `edgeClass(kind)`; edge label →
`edgeLabel`; node label/sub/tag + `[data-type="focal"]` + dark overrides →
`label`/`labelFocal`/`sub`/`subFocal`/`tag`/`tagFocal` selected by `box.type`; `TYPE_STYLE`
token chains → `types.<category>` palette fill/stroke utility pairs with `dark:` pairs and an
unknown-category `backend` fallback (`styleFor` returns `GenuiDiagramPaint` utilities; added
`paintClass`/`edgeClass`); dark input-stroke override folded into the `input` stroke pair.
`:host` kept.

**genui-panel-dock** (44L → 7L host scss):
`.genui-panel` → `root` (`rounded-[14px]` preserved); `__header` → `header`; `__title` →
`title`; `__body` → `body`; `__empty` → `empty`; dead `__badge`/`__close` hooks → `data-slot`;
`:host` kept.

**genui-plot** (72L → 14L scss):
`.genui-plot` → `root`; `.genui-plot svg` → `chart` (`h-[220px] w-full overflow-visible`);
figcaption rule → `title`; `.genui-empty` → `empty`; `.genui-legend` → `legend`; legend `li` →
`legendItem`; `__swatch` → `swatch`; the dark `--genui-plot-chart-4` custom-property override
stays in scss under `:host-context(.dcf-palette-dark)` before `:host` (R7 custom-property
exception). Series colour chains unchanged; style bindings moved to `[ngStyle]`.

**genui-visual** (29L → 7L host scss):
`.genui-visual` → `root`; `__title` → `title`; `__frame` → `frame` (`min-h-[120px] w-full
border-0 bg-transparent [color-scheme:light_dark]`); `figure > ngx-decaf-alert` spacing →
`error: "mt-2"` applied on the error alert host; dead `__error`/`__invalid` hooks dropped and
replaced with `data-slot="error"` / `data-slot="invalid"` on the library alerts (alert palette,
role and icon stay in `ngx-decaf-alert`); iframe height moved to `[ngStyle]`; `:host` kept.

### Reference Map

- Targets: `src/ui/gen-ui/components/{genui-action-provenance,genui-block,genui-diagram,genui-panel-dock,genui-plot,genui-visual}/*`.
- Analogs: B10 `genui-map/theme.ts` + template (palette utility slots, `data-slot` pattern,
  `fill-*`/`stroke-*` for SVG, `dcf-genui-map` root hook); B16 `chat-tool`/`chat-telemetry`
  (data-slot + `HarnessInnerAriaDirective` precedent, explicit `aria-live` on status/alert);
  B9 `genui-node/theme.ts` (palette utility conventions, constant dark ink on pastel fills).
- Kit primitives used: `ngx-decaf-badge`, `ngx-decaf-button`, `ngx-decaf-icon`, `ngx-decaf-alert`,
  `NgStyle`, `Dynamic`, `DcfAlertComponent`, `IDecafComponent`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette tokens
  (`gray-*`, `white`, `secondary-light-*`, `primary-*`, `success-*`, `warning-*`, `error-*`,
  `tertiary-shade`) with `dark:` pairs; `.dcf-palette-dark`; dark mixin only for the palette
  contract tokens.
- Rules applied: `AGENTS.md` Frontend rules; `evidence/STANDARDS.md` §5 R1–R10, §6 B17 row, §7
  greps; `evidence/ELEMENTS.md` (standards-only: exceptions only); parallel-lane rules; B9/B10/
  B16 review lessons.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: genui-diagram styleFor(type) now returns palette utility classes (fill/stroke strings) instead of --dcf-color-* token expressions, plus new paintClass(type)/edgeClass(kind) helpers vs keeping token expressions in SVG attributes — R3 requires visual rules as palette utilities from tokens with dark: pairs; node fills stay light pastels in both palettes with dark ink, focal flips ink to fill-white dark:fill-gray-950; scss reduced to :host; spec updated to assert palette utility classes and dark pairs.`

`DECISION FLAGGED FOR REVIEW: genui-action-provenance/block/panel-dock/visual dead BEM hooks with no CSS rule (provenance dot/label/status/empty, block badge, panel badge/close, visual error/invalid) dropped instead of renamed, with data-slot attributes as the stable hooks — R3 drops dead hooks; specs and the genui-visual-wiring spec were migrated without weakening assertions.`

`DECISION FLAGGED FOR REVIEW: genui-visual invalid/error alert className bindings removed; the error alert host carries the mt-2 spacing slot via [class] and both alerts carry data-slot="error"/"invalid" vs passing the old hook strings as className — R3 removes BEM hooks; alert palette/role remain owned by ngx-decaf-alert.`

`DECISION FLAGGED FOR REVIEW: genui-plot retains :host-context(.dcf-palette-dark) { --genui-plot-chart-4: color-mix(...) } in scss vs moving to a utility — the conditional custom-property value is an R7 exception and keeps the documented dark lift for the fourth default series ink; spec still pins its order after the dark mixin and before :host.`

`DECISION FLAGGED FOR REVIEW: genui-plot scss no longer carries direct .genui-plot/.genui-empty rules (moved to theme.ts utilities/ngStyle); stylesheet assertions were updated to assert no .genui- selector remains and the chart height lives in theme.chart — the test claim (no literals, dark override order, AA utilities) is preserved.`

`DECISION FLAGGED FOR REVIEW: genui-visual frame keeps bg-transparent without a dark: pair — transparent is a behavior-preserving reset (not a palette colour) so iframe backgrounds remain transparent in both themes; every palette colour utility has a dark counterpart (enforced by the b17 test).`

`DECISION FLAGGED FOR REVIEW: genui-visual-wiring.spec.ts (genui-node, B9 folder) had 7 selector-only migrations from removed .genui-visual__*/.genui-panel__title hooks to ngx-decaf-genui-visual/[data-slot] selectors — parallel rule 1 permits migrating test selectors pointing at removed classes; no assertion was weakened.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD=1`, 43 `ERROR` blocks, all accepted environment drift (DcfDsw*/Harness*/Model<false>/IDecafComponent theme drift elsewhere); `grep -nE "genui-(action-provenance|block|diagram|panel-dock|plot|visual|echart|fence|mermaid|scene3d|svg)" /tmp/b17-b18-ng.log` -> 0 matches.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 17 passed, 18 total; Tests: 2 failed, 170 passed, 172 total`; only failures are the accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`).
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b1[78]-standards" --runInBand` -> `Test Suites: 2 passed, 2 total; Tests: 17 passed, 17 total` (B17 suite 9/9; B18 suite 8/8).
- Mutation proof (temporarily changed `genui-block/theme.ts` panelHint to drop `dark:text-gray-400`): b17 dark-pair test failed; restored -> 17/17 pass. (B18 mutation proof in B18 report.)
- `./node_modules/.bin/eslint` on all changed/new TS/spec/test files -> `ESLINT=0`.
- `git diff --check` -> `CHECK=0`.
- Standards greps (§7) over the six folders: zero BEM `__`/`--` class hooks, zero `is-`/`has-` state
  hooks, zero `ct-`/`pe-`/`dsw-`/`dsl-`/`dcfh-` prefixes, zero inline `template:`/`styles:`, zero
  `style=`/`[style.`, zero non-`ngx-decaf` selectors; every folder has `theme.ts`; every scss
  keeps the dark mixin. (`genui-mermaid` literal `n---` in a spec string was fixed as part of B18.)
- `data-testid` counts never decrease vs `11ac144`; specs read the corrected
  `src/ui/gen-ui/...` stylesheet paths; stale-hook scan clean over `tests/e2e`, `tests/parity`,
  `tests/unit` and `src/ui/**/*.spec.ts`.
- Contrast (`contrast_checker.py` on resolved palette values; light page `#f9fafb`/white
  `#ffffff`/gray-100 `#f3f4f6`; dark page `#181819`/card `#212223`, `bg-white/[0.06]` ≈ `#262627`
  and `bg-white/[0.03]` ≈ `#1f1f20`): gray-600 `#4a5565` on white/gray-50/gray-100 = 7.56 / 7.23
  / 6.87; gray-900 `#101828` on white/gray-50/gray-100 = 17.75 / 16.98 / 16.13; dark gray-400
  `#99a1af` on dark page/card/06/03 = 6.82 / 6.13 / 5.81 / 6.33; dark gray-300 `#d1d5dc` =
  12.05 / 10.82 / 10.27 / 11.19; dark white = 17.74 / 15.94 / 15.12 / 16.47; white on
  secondary-light-500 light `#2563eb` = 5.17; gray-950 `#030712` on dark secondary-light-400
  `#91c1fd` = 10.79; diagram inks on pastel fills (light `#101828` on secondary-light-100
  `#d2e2ff` / success-100 `#d7edda` / warning-100 `#f7dad4` / primary-100 `#cdcdcd` / error-100
  `#f1d2cd` = 13.57 / 14.38 / 13.47 / 11.16 / 12.54; dark `#1e2939` on the `-50` dark fills =
  13.48 / 13.91 / 13.22 / 14.30 / 13.13; sub/tag `#364153` light = 7.88 / 8.35 / 7.82 / 6.48 /
  7.28; dark `#1e2939` = 12.47 / 13.20 / 11.98 / 13.82 / 11.73); UI strokes: gray-500 on gray-50
  4.63, dark gray-400 on dark-06 5.81, warning-700 on gray-50 10.91, dark warning-400 on dark-06
  7.01, tertiary-shade on gray-50 5.13, dark secondary-light-400 on dark-06 8.10; node strokes
  3.95 / 6.48 (secondary), 6.90 / 9.92 (success), 8.65 / 12.49 (warning), 10.63 / 12.81 (error),
  10.37 / 8.78 (primary), gray-500 on gray-100 4.39, dark gray-600 on gray-50 7.23. All >= 4.5:1
  (text) or >= 3:1 (UI).
- Same-pair grep over the batch: `text-gray-600 dark:text-gray-400`, `text-gray-900
  dark:text-white`, `bg-gray-50 dark:bg-white/[0.06]`, `bg-white dark:bg-white/[0.03]`,
  `border-gray-200 dark:border-gray-700` only; no `opacity-*` on text, no colour literal or
  `prefers-color-scheme` in any theme.

### Accessibility audit (B17 row)

| Batch | Skill commands | Result | Resolved real violations | Triaged false positives / gaps |
| --- | --- | --- | --- | --- |
| B17 `genui-action-provenance`, `genui-block`, `genui-diagram`, `genui-panel-dock`, `genui-plot`, `genui-visual` | `a11y_scanner.py <folder> --format text` per folder; `contrast_checker.py` on resolved light/dark pairs | Only fragment-level landmark/heading findings remain; all AA pairs pass | `genui-action-provenance` `aria-live-missing` on `role="status"` fixed (explicit `aria-live="polite"` on the same line); decorative close icon `aria-hidden="true"`; iframe/alert roles kept | `landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`, `heading-missing-h1` (block/panel h3) = reusable fragments rendered inside the app shell/page that owns landmarks and h1 (same triage as B5/B6/B9/B10/B16); plots/diagrams use `role="img"` + `aria-label` |

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (accepted
for-angular dist drift baseline). Owner must check light and dark, wide and 390 px:
action-provenance line, badge, details JSON and truncation; block header rail/title/items/gap;
diagram categories, edge kinds/labels, focal ink, zones and empty state; panel dock header,
close button, body scroll and empty state; plot chart size, legend/swatch and empty state;
visual title/iframe/error/invalid alerts.

### Files changed (B17)

- `src/ui/gen-ui/components/{genui-action-provenance,genui-block,genui-diagram,genui-panel-dock,genui-plot,genui-visual}/{README.md,theme.ts,*.component.html,*.component.scss,*.component.ts,*.component.spec.ts}`
- `src/ui/gen-ui/components/genui-node/genui-visual-wiring.spec.ts` (7 selector-only migrations for removed B17 hooks, parallel rule 1)
- `tests/unit/frontend/harness-ui/b17-standards.test.ts` (new, 9 tests)

Documented symbols updated: `IGenuiActionProvenanceTheme`/`genuiActionProvenanceTheme`,
`IGenuiBlockTheme`/`genuiBlockTheme`, `IGenuiDiagramTheme`/`genuiDiagramTheme`/
`GenuiDiagramPaint`/`styleFor`/`paintClass`/`edgeClass`, `IGenuiPanelDockTheme`/
`genuiPanelDockTheme`, `IGenuiPlotTheme`/`genuiPlotTheme`, `IGenuiVisualTheme`/
`genuiVisualTheme`, public `theme` on all six components, `frameStyle` on
`GenuiVisualComponent`; the six READMEs updated to the utility/data-slot contract.

Commit: `1758a27` (`DECAF-895 refactor(ui-harness): batch B17 decaf standards`), exact-pathspec
`git add --pathspec-from-file` + `git commit --only --pathspec-from-file` (38 files).

### Tokens

- implementer B17: input: not available, output: not available (harness exposes no token usage).

### Final commit verification (quoted before STATUS)

```
$ git log --oneline -3
6e052df DECAF-895 refactor(ui-harness): batch B18 decaf standards
1758a27 DECAF-895 refactor(ui-harness): batch B17 decaf standards
9b7fe39 DECAF-895 fix(ui-harness): batch B14 review round 1

$ git status --short -- <B17/B18 folders, b17/b18 tests, migrated specs>
(empty)
```

STATUS: DONE
