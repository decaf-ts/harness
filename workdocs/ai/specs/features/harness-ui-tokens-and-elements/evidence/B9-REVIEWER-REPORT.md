# B9 reviewer report

Reviewer task: `working/harness-ui-b9-reviewer.md` (workspace `default`, project
`decaf-ts-harness`, page id `01a28c3c-bd65-7e72-ac8a-57eeee71721b`, `truncated: false`,
1,292 chars), read with `memory_read_page`; the page substitutes B6 -> B9 in
`working/harness-ui-b6-reviewer.md` (page id `01a28bf1-b2cb-78f0-bb40-03e475614cce`,
`truncated: false`, 1,492 chars), which substitutes B3 -> B6 in
`working/harness-ui-b3-reviewer.md` (page id `01a28bac-c566-77d0-b5f8-b6e0e89bc6ff`,
`truncated: false`, 2,708 chars), with the parallel-lane rules from
`working/harness-ui-parallel-rules.md` (page id `01a28c01-beab-7620-ac14-54e13bb337fb`,
`truncated: false`, 3,813 chars).

Scope is batch B9 only: commit `507e3c5` (`DECAF-895 refactor(ui-harness): batch B9 native
elements and standards`); the diff `63c742e..507e3c5` contains B7's commit `63c742e` between the
base and B9, so only the 10 files of `507e3c5` were judged. S1 and B1-B6 were not re-reviewed.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head under review: `507e3c5e7c7873e99691a4f403cdf9fcdba6d866`
- B9 commit files: 10 (`genui-node` component/theme/html/scss/spec/README; two cross-component
  spec selector migrations; `tests/unit/frontend/harness-ui/b9-standards.test.ts`;
  `evidence/B9-IMPLEMENTER-REPORT.md`), 2,042 insertions(+), 1,503 deletions(-).
- Parallel lane: commit `4c2d052` (`DECAF-895 fix(ui-harness): batch B6 review round 2`, 5 files
  outside B9) landed on the same branch during this review. `git diff --name-status
  507e3c5..4c2d052 -- src/ui/gen-ui/components/genui-node ...` is empty: B9 files were not
  touched by it. Reviewer doc-only commit `6903ace` is on top of `4c2d052`.

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` | `BUILD_EXIT=1`, 74 `ERROR` blocks, **none naming `genui-node`**; all errors are the environment drift recorded by the implementer (rebuilt for-angular dist symlink: `IDecafComponent.theme` public vs protected, `valueOf` signature, other components). Beyond the 3-error accepted baseline; no B9 file appears. See Notes. |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | `Test Suites: 1 failed, 8 passed, 9 total`; `Tests: 2 failed, 89 passed, 91 total`; only accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b9-standards.test.ts` 7/7 passed; `b1`-`b7` standards tests passed |
| Scoped eslint | `./node_modules/.bin/eslint` on the 6 changed/new B9 TS/spec/test files | `ESLINT_EXIT=0` |
| Whitespace | `git diff --check 63c742e..507e3c5` | `CHECK_EXIT=0` |
| Standards greps (§7) | Python parity of the §7 regexes over non-spec `genui-node` `.html`/`.ts`/`.scss` | `standards grep hits: NONE` (zero BEM `__`/`--`, zero `is-`/`has-`, zero `ct-/pe-/dsw-/dsl-/dcfh-`, zero `style=`, `[style.*]`, inline `styles:`/`template:`, zero non-`ngx-decaf-*` selectors, zero hex/rgb/oklch literals in `theme.ts`/HTML) |
| Native-element acceptance | `rg -n '<(button\|input\|textarea\|select\|label\|option\|table\|img\|fieldset\|legend)\b' src/ui/gen-ui/components/genui-node -g '*.html'` | only `genui-node.component.html:264 <table [class]="theme.table" data-testid="genui-table">` — the documented table exception, with `<caption>` and `scope="col"` |
| `data-testid` counts | base `11ac144` vs head (non-spec `.ts`/`.html`) | 0 -> 42 (never decreases; `b9-standards.test.ts` passes) |
| Removed class hooks | `b9-standards.test.ts` stale-selector test + `rg` of the old `genui-*` class selectors over `src`, `tests`, `plugins` excluding the B9 folder and `tests/fixtures/**` | zero references to B9's removed `.genui-node`/`.genui-text`/… hooks; the only same-name classes left are other gen-ui components' own `.genui-empty`/`.genui-legend` |
| Palette mixin | `git diff --name-only 63c742e..507e3c5 -- src/ui/gen-ui/components/_genui-palette.scss` | empty — shared mixin untouched; `genui-node.component.scss` keeps `@include genui-palette.dark-palette` and `:host` only (11 lines) |
| Scope diff | `git show --name-status --format= 507e3c5` | exactly the 10 B9 files above; `REPORT.md`, tokens/variables, `angular.json`, other folders untouched; two cross-component spec selector migrations are the documented exception |
| Accessibility scanner | `python3 .../accessibility-audit/scripts/a11y_scanner.py src/ui/gen-ui/components/genui-node --format json` | 1 file, 4 findings: 1 critical `media-no-captions` (`:867`), 3 serious fragment/page (`landmark-no-main`, `landmark-no-skip-link` `:1`, `heading-missing-h1` `:73`); triaged below |
| Contrast checker | `python3 .../contrast_checker.py <fg> <bg> --json` on resolved pairs | F3/F4 below FAIL; representative pairs recomputed PASS (details below); implementer's stated hexes were approximate/v3-style (`#6b7280`, `#9ca3af`, `#86b0f9`, `#5c0002`) |
| Independent contrast calculation | Python OKLCH/`color-mix(in oklch|oklab)` + sRGB alpha compositing over `tokens.css`, `variables.css`, and `theme.ts` | matches `contrast_checker.py` on every checked pair; resolved gray values match the earlier report triage (`#6a7282`, `#4a5565`, `#99a1af`, etc.) |
| Screenshots / visual | `evidence/screens/` absent; build emits no bundle | `not visually verified` (accepted environment) |
| Component specs | Angular `*.spec.ts` beside components | not executable in this acceptance environment (same as B4-B6); reviewed statically |

## Blocking findings

### F1 — S3 conversion dropped the `.genui-steps li` layout rule (steps render broken)

The old stylesheet laid out every step row as a flex row with a gap and top alignment. That rule
was not moved into `theme.ts` or the template; the `<li>` now has no class at all, and the step
dot is an inline `<span>` with `h-[0.7rem] w-[0.7rem]` (width/height do not apply to non-replaced
inline boxes outside flex/grid):

```
$ git show 63c742e:src/ui/gen-ui/components/genui-node/genui-node.component.scss | nl -ba | sed -n '637,641p'
   637	.genui-steps li {
   638	  display: flex;
   639	  gap: 0.5rem;
   640	  align-items: flex-start;
   641	}
$ rg -n "stepsItem|genui-steps li" src/ui/gen-ui/components/genui-node/theme.ts src/ui/gen-ui/components/genui-node/genui-node.component.html || true
(no output)
$ nl -ba src/ui/gen-ui/components/genui-node/genui-node.component.html | sed -n '365,376p'
   365	        @case ("steps") {
   366	          <ol [class]="theme.steps" data-testid="genui-steps">
   367	            @for (step of n().steps; track $index) {
   368	              <li [attr.data-state]="stepState($index, n().current)">
   369	                <span [class]="stepDotClass(stepState($index, n().current))" aria-hidden="true"></span>
   370	                <div>
   371	                  <span [class]="theme.stepsTitle" data-testid="genui-steps-title">{{ step.title }}</span>
   372	                  @if (step.desc) { <p [class]="theme.stepsDesc">{{ step.desc }}</p> }
   373	                </div>
   374	              </li>
   375	            }
   376	          </ol>
$ nl -ba src/ui/gen-ui/components/genui-node/theme.ts | sed -n '566,572p'
   566	  steps: 'm-0 flex list-none flex-col gap-[0.4rem] p-0',
   567	  stepsDot: 'mt-[0.3rem] h-[0.7rem] w-[0.7rem] rounded-full bg-gray-300 dark:bg-gray-600',
   ...
```

**Required output:** add a `stepsItem` slot to `IGenuiNodeTheme`/`genuiNodeTheme` (e.g.
`'flex items-start gap-2'`, preserving the old `display:flex; gap:0.5rem; align-items:flex-start`)
and bind `[class]="theme.stepsItem"` on the `<li>` at `genui-node.component.html:368`; add a
spec/test assertion covering the slot.

### F2 — Single-date node no longer renders the authored `n().value` fallback

`GenuiDatePicker.value` is part of the schema (`types.ts:344`, `value?: string` at `:354`). The old
template used it for the single-date default; the converted template removed the fallback and only
reads stored field state:

```
$ git show 63c742e:src/ui/gen-ui/components/genui-node/genui-node.component.html | nl -ba | sed -n '615,616p'
   615	              <input type="date" [attr.aria-label]="n().label ?? 'date'" [value]="fieldValue(n().id) || (n().value ?? '')" [min]="n().min ?? ''" [max]="n().max ?? ''"
   616	                (change)="onText($event, n().id)" />
$ nl -ba src/ui/gen-ui/components/genui-node/genui-node.component.html | sed -n '774,784p'
   774	              <ngx-decaf-input
   775	                type="date"
   776	                [for]="fieldId('date')"
   777	                [name]="dateKey(node(), '')"
   778	                [value]="fieldValue(dateKey(node(), ''))"
   ...
$ nl -ba src/ui/gen-ui/types.ts | sed -n '339,354p'
   344	 * @property {string} [value] ISO date or `start/end` range value.
   350	export interface GenuiDatePicker {
   351	  type: "date-picker";
   352	  label?: string;
   353	  mode?: "single" | "range";
   354	  value?: string;
```

A `{ type: "date-picker", value: "2026-12-18" }` node now renders empty instead of the authored
default.

**Required output:** restore the fallback on the single-date input:
`[value]="fieldValue(dateKey(node(), '')) || (n().value ?? '')"` (keeping `dateKey` for the field
key), and add a spec assertion for the default value. (The range branch also ignores `n().value`;
that predates B9 and is noted, not newly introduced.)

### F3 — Light-theme hero subtitle fails WCAG 2.2 AA contrast

`theme.hero` paints `from-primary-500/10 to-transparent` over the light page (`oklch(0.985 0 0)`
= `#fafafa`) or white card; light `primary-500` resolves to `#1f1f1f`, so the gradient start is
`#e4e4e4` on the page and `#e9e9e9` on a white card. `heroSubtitle` is `text-gray-500` (`#6a7282`):

```
$ nl -ba src/ui/gen-ui/components/genui-node/theme.ts | sed -n '473,480p'
   473	  hero:
   474	    'flex flex-col gap-[0.2rem] rounded-[14px] border border-primary-500/35 bg-linear-to-br from-primary-500/10 to-transparent p-4 dark:border-primary-400/35 dark:from-primary-400/10',
   ...
   479	  heroSubtitle: 'm-0 text-gray-500 dark:text-gray-400',
$ python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py '#6a7282' '#e4e4e4' --json
"ratio": 3.8, "level": "AA Normal Text", "required": 4.5, "pass": false
$ python3 .../contrast_checker.py '#6a7282' '#e9e9e9' --json
"ratio": 3.98, "level": "AA Normal Text", "required": 4.5, "pass": false
```

The old `.genui-hero__subtitle` used `var(--dcf-g-muted, var(--decaf-muted-color, inherit))`; in
light both custom properties are undeclared, so it inherited the body text colour (high contrast).
B9 replaced it with an explicit muted colour that fails on the tinted hero.

**Required output:** use a foreground that reaches >=4.5:1 on the light hero tint in both surface
contexts, e.g. `text-gray-600` (`#4a5565` on `#e4e4e4` = 5.94 PASS; on `#e9e9e9` = 6.23 PASS)
with `dark:text-gray-400`, or remove the tint behind the subtitle; record the resolved pair in the
theme JSDoc/report.

### F4 — Dark-theme blocks cell subtext fails WCAG 2.2 AA contrast on `accent` cells

`blocksCellSub` is `text-[0.6rem] opacity-70` with inherited text colour. On the dark `accent`
background (`bg-primary-400/35`; dark `primary-400` resolves to `#eeeff0`, composited 35% over
the dark card `#212223` gives `#69696a`, over the page `#181819` gives `#636364`), the inherited
near-white text at 70% opacity composites to `#cacbcc` on `#69696a`:

```
$ nl -ba src/ui/gen-ui/components/genui-node/theme.ts | sed -n '522,534p'
   522	  blocksCell:
   523	    'flex min-h-[1.6rem] flex-1 flex-col items-center justify-center rounded px-1 py-[0.1rem] text-[0.72rem]',
   524	  blocksCellBg: {
   ...
   529	    accent: 'bg-primary-500/35 dark:bg-primary-400/35',
   ...
   534	  blocksCellSub: 'text-[0.6rem] opacity-70',
$ python3 .../contrast_checker.py '#cacbcc' '#69696a' --json
"ratio": 3.38, "level": "AA Normal Text", "required": 4.5, "pass": false
```

Over the page surface it is `#c8c9ca` on `#636364` (~3.62:1), also failing. The light accent pair
is `#414141` on `#b1b1b1` (~4.72:1 PASS); dark fails only on the `accent` cell tone. The old SCSS
also had `opacity: 0.7`, but the B9 conversion rewrote this pair into `theme.ts` and kept the
failure in its "every contrast pair" claim.

**Required output:** keep the subtext >=4.5:1 on dark `accent` (e.g. drop `opacity-70` so the
inherited full-contrast text gives `#ffffff` on `#69696a` = 5.01 PASS, or set an explicit
high-contrast subtext colour) and recheck every `blocksCellBg` tone in both themes.

## Documentation-only findings fixed by the reviewer

The README's "Helpers, grouped by concern" list omitted 30 public helpers/methods added or renamed
by B9 (`fieldId`, `textClass`, `rowClass`, `cardClass`, `progressClass`, `statValueClass`,
`arrowShaftClass`, `iconClass`, `blockCellClass`, `tableWrapClass`, `stepDotClass`,
`quizOptionClass`, `quizResultToneClass`, `choiceItemClass`, `buttonClass`, `nodeButtonClass`,
`segmentedOptionClass`, `segmentedActive`, `selectOptions`, `selectValue`, `selectPlaceholder`,
`radioOptions`, `radioValue`, `radioName`, `dateKey`, `dateLabel`, `sliderValue`, `compareClass`,
`onSwitch`, `onRadio`). Fixed by the reviewer in README only:

- Commit `6903ace` (`DECAF-895 docs(ui-harness): batch B9 review doc fixes`), 1 file,
  `src/ui/gen-ui/components/genui-node/README.md`, 17 insertions / 10 deletions — grouped the new
  helpers into the existing list. Verified every public method in the component now appears in
  the README (`missing from README: []`). No behaviour or markup changed.

## Notes (non-blocking)

- **Build environment drift:** `ng build` at head emits 74 errors beyond the 3-error accepted
  baseline (rebuilt `node_modules/@decaf-ts/for-angular` dist symlink: `IDecafComponent.theme`
  protected/public, `valueOf` signature, other components); `grep -n genui-node ng-build.log`
  returns no line. `tsc -p tsconfig.json --noEmit` is 0. Not a B9 code defect; no symlink/install
  action taken.
- **Accessibility scanner triage:** `media-no-captions` at `genui-node.component.html:867` is the
  `<video>` node; `GenuiVideo` (`types.ts:588-596`) has `src/alt/poster/loop/muted/aspectRatio`
  and no caption/track source, and the base template at `63c742e` had the same `<video>` with no
  `<track>`; treat as a schema gap (owner may file a ticket). `landmark-no-main`,
  `landmark-no-skip-link`, `heading-missing-h1` (`:1`, `:73`) are fragment/page-level checks on a
  reusable node renderer rendered inside the app shell; same triage as B5/B6. No other
  scanner-visible issue remains.
- **Representative contrast pairs recomputed PASS:** light accent `#ffffff/#2563eb` 5.17, light
  danger `#ffffff/#7e0004` 11.16, light success `#ffffff/#075925` 8.48, dark accent
  `#030712/#91c1fd` 10.78, dark danger `#030712/#fb4934` 5.85, dark success `#030712/#4ade80`
  11.55, dark link `#91c1fd` on `#181819` 9.49, light danger text `#560002/#ffffff` 15.06, dark
  danger text `#ff8975/#181819` 7.67. The implementer's report used approximate/v3-style hexes
  (`#6b7280`, `#9ca3af`, `#86b0f9`, `#5c0002`) and slightly wrong ratios (e.g. light danger is
  11.16 not 14.42; dark accent is 10.78 not ~9.20); the representative conclusions still pass,
  but the report should quote resolved values.
- **Target size:** `buttonSizes.small` is `px-2 py-[0.2rem] text-xs`; at Tailwind 4 line-height
  this is ~22.4 px tall, below the 24x24 CSS px floor unless the spacing exception applies. No
  bundle/layout could be rendered here; verify in the app and use `.dcf-touch-target` /
  `.dcf-touch-target-hit` where the visual size stays smaller.
- **Steps state colour/announcement:** step dots are `aria-hidden` and state is currently encoded
  only by dot colour (`data-state` on the `<li>`); consider an accessible state hint. The dots
  also use `dark:bg-success-400`/`dark:bg-secondary-light-400` where the old rules used the 500
  accents; verify the dark palette intent when fixing F1.
- **Disabled quiz/choice states:** `OPTION_BASE`/`QUIZ_OPTION_BASE` apply `disabled:opacity-60`;
  after quiz grading the correct/wrong state buttons are disabled (exempt under WCAG 1.4.3), but
  the faded state colours are only ~4.37:1 in light; consider a solid state rather than fading
  the feedback.
- **Date-picker range `n().value`** is still not consumed by the range branch (same at base); not
  introduced by B9, recorded for a follow-up.
- **Images/media gaps** flagged by the implementer remain library/schema limits: `ngx-decaf-image`
  has no `loading` input (the old `loading="lazy"` was dropped), and the video node cannot carry
  a caption track without a schema field.
- **No visual verification:** `evidence/screens/` is absent and the development build emits no
  bundle; owner must verify light/dark, wide/390 px visually, including the steps row after F1
  and the hero/blocks contrast fixes.

## Documented symbols check

Changed/added public signatures checked for accurate JSDoc/TSDoc with parameters/returns:
`GenuiNodeComponent` class JSDoc and public `theme` property; `LooseNode`; `fieldId`, `textClass`,
`rowClass`, `cardClass`, `progressClass`, `statValueClass`, `arrowShaftClass`, `iconClass`,
`blockCellClass`, `tableWrapClass`, `stepDotClass`, `quizOptionClass`, `quizResultToneClass`,
`choiceItemClass`, `buttonClass`, `nodeButtonClass`, `segmentedOptionClass`, `segmentedActive`,
`selectOptions`, `selectValue`, `selectPlaceholder`, `radioOptions`, `radioValue`, `radioName`,
`dateKey`, `dateLabel`, `sliderValue`, `compareClass`, `onText`, `onNumber`, `onSelect`,
`onToggle`, `onSwitch`, `onRadio`, `tableCellClass`; `IGenuiNodeTheme`/`genuiNodeTheme` and its
keyed type aliases. Source JSDoc is current; the stale README helper list was fixed by the
reviewer in `6903ace`. The `theme.ts` module summary's blanket claim that muted text pairs are
AA-safe should be rechecked when F3/F4 are fixed.

## Verdict

- **Blocking findings:** F1 (missing steps item layout), F2 (single-date `n().value` fallback
  lost), F3 (light hero subtitle contrast 3.80/3.98), F4 (dark blocks accent subtext contrast
  3.38/3.62).
- **Documentation-only fixed by reviewer:** README helper list, commit `6903ace`.
- **Notes:** environment build drift (no B9 file), scanner triage (video captions schema gap;
  fragment landmarks/headings), target size, steps colour state, disabled quiz opacity, range
  `n().value` follow-up, screenshots/visual not verified.
- **Accessibility skill rerun:** `a11y_scanner.py genui-node --format json` -> 4 findings triaged
  above; `contrast_checker.py` + independent calculation -> F3/F4 FAIL on resolved pairs, all
  other representative pairs PASS.
- **Tokens:** implementer B9 report has `### Tokens` (`input/output: not available`); reviewer
  token counts: `not available` (harness exposes no token usage). `REPORT.md` untouched per
  parallel-lane rule 2.

VERDICT: CHANGES REQUESTED
STATUS: DONE
