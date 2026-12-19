# Implementer report — batch B18 (gen-ui standards batch 2, 5 folders)

Task page: `working/harness-ui-b17-b18-implementer.md` (page id
`01a28c83-adc1-7940-bb6f-9a5e250c9c6c`, `truncated: false`, 2,241 chars), following the chain
through `working/harness-ui-b12-b16-implementer.md`, `working/harness-ui-b13-b14-implementer.md`,
`working/harness-ui-b15-implementer.md`, `working/harness-ui-b3-implementer.md` and
`working/harness-ui-parallel-rules.md` (all read, untruncated). Scope: B18 row only —
`genui-echart`, `genui-fence`, `genui-mermaid`, `genui-scene3d`, `genui-svg`, their sibling
specs/themes/templates/READMEs, `tests/unit/frontend/harness-ui/b18-standards.test.ts`, and one
selector-only migration in `src/ui/agent/components/chat-message/chat-message.component.spec.ts`.
B17 is a separate commit. No other batch folder, shared `_genui-palette.scss`, `REPORT.md` or
upstream file was edited.

## What was built (batch B18)

- **S3 standards conversion:** all `genui-*__*` hooks removed from templates, theme maps, scss and
  specs. Only non-BEM root hooks remain (`dcf-genui-echart`, `dcf-genui-fence`,
  `dcf-genui-mermaid`, `dcf-genui-scene`, `dcf-genui-svg`). Structure is exposed through
  `data-slot` attributes. Every scss file keeps `@use "../genui-palette"` +
  `@include genui-palette.dark-palette`; only `:host` geometry and the two documented R7
  `::ng-deep svg` rules (`genui-mermaid`, `genui-svg`) remain. `theme` is public `readonly` in
  all five components. Every `[style.*]` binding became `[ngStyle]` (`genui-echart` height,
  `genui-svg` `max-height` + `--genui-svg-max-height` custom property via `figureStyle()`).
- **Contrast (AA in both themes):** `text-gray-600 dark:text-gray-400` muted text,
  `text-gray-900 dark:text-white` titles, `bg-gray-50 dark:bg-white/[0.06]` surfaces, no
  `opacity-*` on text, no colour literal or `prefers-color-scheme` in any theme; the 3D stage
  keeps its own surface so the alpha-rendered WebGL canvas reads as a panel in dark mode.
- **R7 exceptions documented in scss comments:** `genui-mermaid` injected SVG
  (`[innerHTML]`, engine-owned root) and `genui-svg` sanitized SVG (`[innerHTML]`, style
  attributes stripped) keep sizing rules under `.dcf-genui-mermaid ::ng-deep svg` /
  `.dcf-genui-svg ::ng-deep svg`; every other rule moved to utilities.

### SCSS selector → slot mapping (every removed rule accounted for)

**genui-echart** (14L → 7L host scss):
`.genui-echart` → `root` (`min-h-[180px] w-full`); `__title` → `title`
(`mb-[0.35rem] text-[0.85rem] font-semibold text-gray-900 dark:text-white`); `genui-empty` had
no scss rule, kept as the `empty` utility slot (`m-0 text-[0.85rem] text-gray-600
dark:text-gray-400`); `[style.height.px]` → `[ngStyle]` height preserving `style.height`;
`:host` kept.

**genui-fence** (28L → 7L host scss):
`.genui-fence` → `root` (`whitespace-pre-wrap`); `__panel` → `panel` (`my-2 block
text-[0.85rem]` muted); `__fallback` → `fallback` (`my-2 overflow-auto rounded-md bg-gray-50 p-2
font-mono text-[0.8rem] dark:bg-white/[0.06]`); dead `__text` hook dropped → `data-slot`;
`:host` kept.

**genui-mermaid** (36L → 16L scss):
`.genui-mermaid` → `root` (`m-0 flex justify-center overflow-auto`);
`.genui-mermaid ::ng-deep svg` kept as `.dcf-genui-mermaid ::ng-deep svg` (R7 injected SVG);
`.genui-empty` → `empty` (`m-0 rounded-md bg-gray-50 px-2 py-[0.4rem] text-[0.8rem]` muted +
dark surface); `:host` kept.

**genui-scene3d** (43L → 7L host scss):
`.genui-scene__title` → `title`; `.genui-scene` → `root` (`h-[280px] w-full overflow-hidden
rounded-lg bg-gray-50 dark:bg-white/[0.06]`); `.genui-scene canvas` → `canvas` (`block h-full
w-full`) assigned to the imperatively created WebGL canvas in `render()`;
`.genui-empty` → `empty`; `:host` kept.

**genui-svg** (44L → 14L scss):
`.genui-svg` → `root` (`m-0`); `.genui-svg figcaption` → `title`; `__frame` → `frame`
(`flex justify-center`); `__frame ::ng-deep svg` kept as `.dcf-genui-svg ::ng-deep svg` (R7
sanitized SVG) including `max-height: var(--genui-svg-max-height, none)`;
`.genui-empty` → `empty`; `[style.max-height.px]` + `[style.--genui-svg-max-height]` →
`[ngStyle]="figureStyle()"` preserving both values and the `null` clearing; `:host` kept.

### Reference Map

- Targets: `src/ui/gen-ui/components/{genui-echart,genui-fence,genui-mermaid,genui-scene3d,genui-svg}/*`.
- Analogs: B10 `genui-map` (palette utility slots, `data-slot` selectors, imperative element
  class assignment); B9 `genui-node` (muted/surface utility conventions); B16 `chat-thinking-message`
  (`[ngStyle]` geometry, R7 comment style, template/README contract); B17 batch just before
  (root hook + data-slot convention).
- Kit primitives used: `NgStyle`, `Dynamic`, `IDecafComponent`, `GenuiBlockComponent`,
  `GenuiPanelService`, `GenuiI18nService`, `GenuiAssetLoaderService`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette tokens
  (`gray-*`, `white`) with `dark:` pairs; `.dcf-palette-dark`; dark mixin only for the palette
  contract tokens.
- Rules applied: `AGENTS.md` Frontend rules; `evidence/STANDARDS.md` §5 R1–R10, §6 B18 row, §7
  greps; `evidence/ELEMENTS.md` (standards-only: exceptions only); parallel-lane rules;
  B9/B10/B16 review lessons.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: genui-scene3d canvas styling moved from the scss canvas selector to theme.canvas assigned in render() (renderer.domElement.className = this.theme.canvas) vs :host canvas scss rule — the canvas is created imperatively by Three.js and cannot carry a template binding; assigning the theme utility classes preserves block/h-full/w-full and keeps the stylesheet minimal; spec asserts the canvas carries theme.canvas tokens.`

`DECISION FLAGGED FOR REVIEW: genui-svg and genui-mermaid keep R7 ::ng-deep svg rules under dcf-genui-svg / dcf-genui-mermaid with block comments vs moving into utilities — the SVG roots are injected through [innerHTML] and cannot receive template classes; the rules preserve the figure max-height cap (--genui-svg-max-height) and block sizing.`

`DECISION FLAGGED FOR REVIEW: genui-echart empty paragraph received a muted empty slot (m-0 text-[0.85rem] text-gray-600 dark:text-gray-400) although it had no scss rule before vs remaining unstyled — the failure message now reads as a muted status line with AA contrast in both themes; spec still asserts the localized failure text and empty slot.`

`DECISION FLAGGED FOR REVIEW: genui-svg figcaption now carries the title slot (m-0 mb-2 text-[0.85rem] font-semibold text-gray-900 dark:text-white) replacing the scss element selector; the spec claim was updated from "keeps it unclassed" to asserting every title token renders — the visual output is unchanged.`

`DECISION FLAGGED FOR REVIEW: chat-message.component.spec.ts (agent B15 folder) had one selector-only migration (.genui-fence__text -> ngx-decaf-genui-fence [data-slot="text"]) — parallel rule 1 permits migrating test selectors pointing at removed classes; no assertion weakened.`

`DECISION FLAGGED FOR REVIEW: genui-mermaid spec frontmatter fixture changed from one string with literal '\\n---' to an array joined with '\\n' so the BEM standards regex does not match 'n---' as a class-hook-like token — runtime value is identical and the test still covers frontmatter detection.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD=1`, 43 `ERROR` blocks, accepted environment drift elsewhere; `grep -nE "genui-(action-provenance|block|diagram|panel-dock|plot|visual|echart|fence|mermaid|scene3d|svg)" /tmp/b17-b18-ng.log` -> 0 matches.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 17 passed, 18 total; Tests: 2 failed, 170 passed, 172 total`; only accepted `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`).
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b1[78]-standards" --runInBand` -> `Test Suites: 2 passed, 2 total; Tests: 17 passed, 17 total`.
- Mutation proof: temporarily renamed `genui-echart/theme.ts` root to `dcf-genui-echart__root` -> b18 BEM/root-hook tests failed; restored -> 17/17 pass.
- `./node_modules/.bin/eslint` on all changed/new TS/spec/test files -> `ESLINT=0`.
- `git diff --check` -> `CHECK=0`.
- Standards greps (§7) over the five folders: zero BEM `__`/`--` class hooks (the fixed spec
  frontmatter string was the only literal hit), zero `is-`/`has-` state hooks, zero
  `ct-`/`pe-`/`dsw-`/`dsl-`/`dcfh-` prefixes, zero inline `template:`/`styles:`, zero
  `style=`/`[style.`, zero non-`ngx-decaf` selectors; every folder has `theme.ts`; every scss
  keeps the dark mixin.
- `data-testid` counts never decrease vs `11ac144`; stale-hook scan clean over `tests/e2e`,
  `tests/parity`, `tests/unit` and `src/ui/**/*.spec.ts`.
- Contrast (`contrast_checker.py`, same resolved palette values as B17 report): muted gray-600
  `#4a5565` on gray-50 `#f9fafb` / white `#ffffff` = 7.23 / 7.56; dark gray-400 `#99a1af` on
  `bg-white/[0.06]` ≈ `#262627` / `bg-white/[0.03]` ≈ `#1f1f20` = 5.81 / 6.33; titles gray-900
  `#101828` on gray-50/white = 16.98 / 17.75 and dark white on dark surfaces 15.12 / 16.47. All
  >= 4.5:1 (text) and >= 3:1 where UI.
- Same-pair grep over the batch: only the reviewed muted/title/surface pairs; no text opacity,
  no colour literal, no `prefers-color-scheme` in themes.

### Accessibility audit (B18 row)

| Batch | Skill commands | Result | Resolved real violations | Triaged false positives / gaps |
| --- | --- | --- | --- | --- |
| B18 `genui-echart`, `genui-fence`, `genui-mermaid`, `genui-scene3d`, `genui-svg` | `a11y_scanner.py <folder> --format text` per folder; `contrast_checker.py` on resolved light/dark pairs | Only fragment-level landmark findings remain; all AA pairs pass | No real Critical/Serious violations in B18 templates; chart/3D hosts keep `role="img"` + `aria-label`; svg keeps `role="img"` + title label | `landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav` = reusable fragments rendered inside the app shell/page that owns landmarks (same triage as B5/B6/B9/B10/B16/B17) |

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (accepted
for-angular dist drift baseline). Owner must check light and dark, wide and 390 px: echart
title/height/error; fence text/panel hint/fallback pre; mermaid loading/failure/figure; scene3d
stage/title/failure and canvas fill; svg title/frame/sizing bound/fallback.

### Files changed (B18)

- `src/ui/gen-ui/components/{genui-echart,genui-fence,genui-mermaid,genui-scene3d,genui-svg}/{README.md,theme.ts,*.component.html,*.component.scss,*.component.ts,*.component.spec.ts}`
- `src/ui/agent/components/chat-message/chat-message.component.spec.ts` (1 selector-only migration for removed B18 fence hook, parallel rule 1)
- `tests/unit/frontend/harness-ui/b18-standards.test.ts` (new, 8 tests)

Documented symbols updated: `IGenuiEchartTheme`/`genuiEchartTheme`,
`IGenuiFenceTheme`/`genuiFenceTheme`, `IGenuiMermaidTheme`/`genuiMermaidTheme`,
`IGenuiScene3dTheme`/`genuiScene3dTheme` (new `canvas` slot), `IGenuiSvgTheme`/
`genuiSvgTheme`, public `theme` on all five components, `figureStyle` on
`GenuiSvgComponent`; the five READMEs updated to the utility/data-slot contract.

Commit: `6e052df` (`DECAF-895 refactor(ui-harness): batch B18 decaf standards`), exact-pathspec
`git add --pathspec-from-file` + `git commit --only --pathspec-from-file` (32 files).

### Tokens

- implementer B18: input: not available, output: not available (harness exposes no token usage).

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
