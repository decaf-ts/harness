# B5 reviewer report — round 2 (incremental)

Reviewer task: `working/harness-ui-b5-reviewer-round2.md` (page id
`01a28be1-8320-7571-b4d1-4e0fa23dfdaf`, read with `memory_read_page`,
`truncated: false`, 996 chars), which substitutes B3 -> B5 in
`working/harness-ui-b3-reviewer-round2.md` (page id
`01a28bb4-9b7d-7c02-8a48-43f0b2c83e64`, `truncated: false`, 1577 chars). Scope
is the incremental diff `bf52dc5..fd9b311` (findings F1-F5 and the round-1 fix
defect classes); S1, B1-B4 and the rest of B5 were not re-reviewed.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Round-1 base: `bf52dc59644140c21a77366f02fb83ac19f6b37c` (`DECAF-895 refactor(ui-harness): batch B5 native elements and standards`)
- Head under review: `fd9b31101df97e2f7e9611d0d3da0dc3da0fd81c` (`DECAF-895 fix(ui-harness): batch B5 review round 1`)
- Incremental diff: 5 files, 259 insertions(+), 21 deletions(-):
  `src/ui/harness/evals/harness-eval-run.page.html`,
  `src/ui/harness/evals/harness-prompt-eval.page.html`,
  `src/ui/harness/evals/theme.ts`,
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`,
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B5-FIX1-IMPLEMENTER-REPORT.md`.
- Working tree (tracked): clean (`git status --porcelain | grep -v '^??'` empty;
  `git diff --name-only` empty). Untracked files are the pre-existing
  evidence/report artifacts plus this report. No code or spec file was edited by
  this review.

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | exit 1, exactly the 3 accepted baseline `ERROR` blocks (`ERROR_LINES=3`): `src/app/components/main/main.component.html:22` TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344, `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322; 0 new errors, no bundle emitted (accepted environment) |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | `Test Suites: 1 failed, 5 passed, 6 total`; `Tests: 2 failed, 66 passed, 68 total` (1.434 s); only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b5-standards.test.ts` 6/6 passed |
| Scoped eslint (incremental) | `git diff --name-only bf52dc5..fd9b311 -- '*.ts' \| xargs ./node_modules/.bin/eslint` | exit 0 (`theme.ts` only) |
| Scoped spec typecheck | `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.spec.json --noEmit)` filtered to `harness/evals` | 0 errors in touched files (14 pre-existing error lines elsewhere) |
| Accessibility scanner | `python3 .../accessibility-audit/scripts/a11y_scanner.py src/ui/harness/evals --format json` | `files_scanned=4 total_issues=11`, by severity `{serious: 8, moderate: 3}`, by rule `{landmark-no-main: 4, landmark-no-skip-link: 4, landmark-no-nav: 3}` — identical to round 1, all fragment-level landmark checks |
| Contrast checker | `python3 .../contrast_checker.py <fg> <bg> --json` on the 16 pairs claimed by the fix | all 16 `[PASS] AA Normal Text`, exit 0 each (ratios below) |
| Independent contrast calculation | Python OKLCH/color-mix recomputation of every harness token (`color-mix(in oklch, ...)` interpolation + sRGB alpha compositing) | all resolved hex values and contrast ratios match the fix report exactly |
| Incremental spec/e2e diff | `git diff --name-only bf52dc5..fd9b311 -- '*.spec.ts' 'tests/**'` | empty |
| Screenshots / visual | `evidence/screens/` absent; development build emits no bundle | `not visually verified` (accepted environment) |

## Round-1 findings re-run at head

### F1 — dark-mode primary buttons and active chip fail AA contrast

Round-1 proof commands re-run at this head:

```
$ grep -n -- "--dcf-harness-color-primary:" src/ui/harness/styles/tokens.css
380:  --dcf-harness-color-primary: oklch(0.24 0 0);
1104:  --dcf-harness-color-primary: oklch(0.9 0.002 250);
$ grep -n -- "--dcf-color-primary: var(--dcf-harness-color-primary)" src/ui/harness/styles/variables.css
323:  --dcf-color-primary: var(--dcf-harness-color-primary);
583:  --dcf-color-primary: var(--dcf-harness-color-primary);
$ sed -n '16,17p;763p' src/ui/harness/evals/theme.ts
const EVAL_BUTTON_PRIMARY =
  "inline-flex min-h-7 cursor-pointer items-center justify-center rounded-[7px] border border-transparent bg-primary-500 px-[11px] font-[inherit] text-xs font-[650] text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-transparent dark:bg-primary-500 dark:text-gray-950 dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400";
  variantAlt: `${PROMPT_VARIANT} border-l-primary-400 bg-white dark:border-l-primary-400`,
$ grep -n "theme.buttonPrimary\|theme.chipActive" src/ui/harness/evals/*.html
src/ui/harness/evals/harness-eval-results.page.html:27:      [className]="theme.buttonPrimary"
src/ui/harness/evals/harness-eval-run.page.html:109:        [className]="theme.buttonPrimary"
src/ui/harness/evals/harness-evals.page.html:94:          [className]="theme.buttonPrimary"
src/ui/harness/evals/harness-prompt-eval.page.html:21:      [className]="theme.buttonPrimary"
src/ui/harness/evals/harness-prompt-eval.page.html:87:                [className]="selectedModels().includes(id) ? theme.chipActive : theme.chip"
```

Fix proof at head:

```
$ sed -n '16,17p;771,772p' src/ui/harness/evals/theme.ts
const EVAL_BUTTON_PRIMARY =
  "inline-flex min-h-7 cursor-pointer items-center justify-center rounded-[7px] border border-transparent bg-primary-500 px-[11px] font-[inherit] text-xs font-[650] text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-transparent dark:bg-primary-500 dark:text-gray-950 dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400";
  chipActive:
    "inline-flex h-6 cursor-pointer items-center rounded-full border border-transparent bg-primary-500 px-[9px] font-[inherit] text-[11px] text-white focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-transparent dark:bg-primary-500 dark:text-gray-950 dark:focus-visible:outline-primary-400",
```

Compiled CSS at head confirms the utilities emit (fresh `@tailwindcss/postcss`
compile of `src/frontend/src/tailwind.css`, output in the job tmp dir, no repo
file touched; 287525 bytes):

- `.bg-primary-500 { background-color: var(--dcf-color-primary, #5b2ecc); }`
  (line 3328)
- `.hover\:bg-primary-600:hover` (5800) -> `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 85%, black)`
- `.dark\:hover\:bg-primary-400:where(.dcf-palette-dark, .dcf-palette-dark *):hover`
  (8206) -> `color-mix(in oklch, var(--dcf-color-primary, #5b2ecc) 70%, white)`
- `.dark\:text-gray-950:where(.dcf-palette-dark, .dcf-palette-dark *) { color: var(--color-gray-950); }`
  (7770), emitted after `.text-white` (4766) with equal specificity, so dark
  wins.

Resolved colours and contrast (independent calculation = `contrast_checker.py`
in all four pairs):

| Palette / state | Foreground / background | Ratio | AA Normal Text |
| --- | --- | --- | --- |
| light button | `#ffffff` / `#1f1f1f` (`primary-500` light) | 16.48:1 | PASS |
| light button hover | `#ffffff` / `#171717` (`primary-600` light) | 17.93:1 | PASS |
| dark button / active chip | `#030712` (`gray-950`) / `#dddedf` (`primary-500` dark) | 14.95:1 | PASS |
| dark hover | `#030712` / `#e7e8e9` (`primary-400` dark) | 16.41:1 | PASS |

Result: **F1 fixed**. Both `buttonPrimary` and `chipActive` carry the flipping
`dark:text-gray-950`; both palettes reach AA Normal Text in base and hover.

### F2 — fail-tone pills lose the error colour; neutral/fail pills fail AA in light mode

Round-1 proof command re-run at this head (Tailwind compiled fresh into the job
tmp dir):

```
$ sed -n '25,26p' src/ui/harness/evals/theme.ts
const EVAL_PILL =
  "inline-flex h-[18px] items-center rounded-md bg-gray-100 px-2 text-[10.5px] font-[650] dark:bg-white/[0.08]";
$ grep -n "theme.pill + ' ' +" src/ui/harness/evals/*.html
src/ui/harness/evals/harness-eval-results.page.html:9:      [class]="theme.pill + ' ' + statusTone(run()?.status)"
src/ui/harness/evals/harness-eval-results.page.html:126:                  [class]="theme.pill + ' ' + passTone(row.pass)"
src/ui/harness/evals/harness-eval-run.page.html:10:          [class]="theme.pill + ' ' + theme.gateTone['pass']"
src/ui/harness/evals/harness-eval-run.page.html:16:          [class]="theme.pill + ' ' + theme.gateTone['fail']"
src/ui/harness/evals/harness-eval-run.page.html:147:              [class]="theme.pill + ' ' + (result.passed ? theme.gateTone['pass'] : theme.gateTone['fail'])"
src/ui/harness/evals/harness-evals.page.html:75:          [class]="theme.pill + ' ' + gateClass(latest()?.gate)"
src/ui/harness/evals/harness-evals.page.html:235:                          [class]="theme.pill + ' ' + gateClass(run.gate)"
src/ui/harness/evals/harness-prompt-eval.page.html:226:                        [class]="theme.pill + ' ' + theme.gateTone['pass']"
src/ui/harness/evals/harness-prompt-eval.page.html:257:                  [class]="theme.pill + ' ' + (detail.fixed ? theme.gateTone['pass'] : theme.gateTone['fail'])"
src/ui/harness/evals/harness-prompt-eval.page.html:292:                  [class]="theme.pill + ' ' + theme.gateTone['fail']"
# plus two multiline bindings that append a tone (exact head lines 74 / 190):
#   harness-eval-run.page.html:74     theme.pill + ' ' + (run()?.status === 'passed' ? theme.gateTone['pass'] : run()?.status === 'failed' ? theme.gateTone['fail'] : '')
#   harness-prompt-eval.page.html:190 theme.pill + ' ' + (result.pass >= 0.9 ? theme.gateTone['pass'] : result.pass >= 0.75 ? theme.gateTone['warn'] : theme.gateTone['fail'])
# and the neutral pill sites:
src/ui/harness/evals/harness-eval-run.page.html:132:      <span [class]="theme.pillNeutral">{{ run()?.model || '—' }}</span>
src/ui/harness/evals/harness-eval-run.page.html:182:                  <span [class]="theme.pillNeutral">{{ score.kind }}</span>
src/ui/harness/evals/harness-prompt-eval.page.html:232:                      <span [class]="theme.pillNeutral" data-slot="pill" data-state="control">...
src/ui/harness/evals/harness-prompt-eval.page.html:236:                      <span [class]="theme.pillNeutral" data-slot="pill" data-state="candidate">...
$ grep -n '^  \.text-error-700 {\|^  \.text-gray-500 {\|^  \.text-success-700 {\|^  \.text-warning-700 {\|^  \.dark\\:text-error-400\|^  \.dark\\:text-gray-400\|^  \.dark\\:text-success-400\|^  \.dark\\:text-warning-400\|^  \.dark\\:text-gray-300\|^  \.dark\\:text-gray-950' <compiled>
4532:  .text-error-700 {
4562:  .text-gray-500 {
4709:  .text-success-700 {
4751:  .text-warning-700 {
7737:  .dark\:text-error-400:where(.dcf-palette-dark, .dcf-palette-dark *) {
7755:  .dark\:text-gray-300:where(.dcf-palette-dark, .dcf-palette-dark *) {
7758:  .dark\:text-gray-400:where(.dcf-palette-dark, .dcf-palette-dark *) {
7770:  .dark\:text-gray-950:where(.dcf-palette-dark, .dcf-palette-dark *) {
7851:  .dark\:text-success-400:where(.dcf-palette-dark, .dcf-palette-dark *) {
7887:  .dark\:text-warning-400:where(.dcf-palette-dark, .dcf-palette-dark *) {
```

Fix proof at head:

```
$ sed -n '25,28p' src/ui/harness/evals/theme.ts
const EVAL_PILL =
  "inline-flex h-[18px] items-center rounded-md bg-gray-100 px-2 text-[10.5px] font-[650] dark:bg-white/[0.08]";

const EVAL_PILL_NEUTRAL = `${EVAL_PILL} text-gray-600 dark:text-gray-300`;
```

`EVAL_PILL` carries no text colour now, so the appended tone
(`text-error-700 dark:text-error-400`, etc.) is the only text-colour utility;
the previous emission-order conflict is gone. Neutral pill sites use the
dedicated `pillNeutral` slot (`IHarnessEvalRunTheme` and
`IHarnessPromptEvalTheme` both declare and document it).

Contrast recomputed from the resolved harness tokens (independent OKLCH/color-mix
calculation; `contrast_checker.py` agrees on every hex pair):

| Pill | Light (`bg-gray-100` `#f3f4f6`) | Dark (8% white over `gray-900` `#101828` = `#232a39`, worst-case parent) |
| --- | --- | --- |
| neutral (`gray-600`/`gray-300`) | `#4a5565/#f3f4f6` 6.87:1 PASS | `#d1d5dc/#232a39` 9.76:1 PASS (on card `#1f212b` 10.88:1) |
| fail (`error-700`/`error-400`) | `#560002/#f3f4f6` 13.66:1 PASS | `#ff8975/#232a39` 6.22:1 PASS (on card 6.93:1) |
| pass (`success-700`/`success-400`) | `#075925/#f3f4f6` 7.74:1 PASS | `#8ee9a7/#232a39` 9.83:1 PASS (on card 10.96:1) |
| warn (`warning-700`/`warning-400`) | `#6b2014/#f3f4f6` 10.36:1 PASS | `#fa967f/#232a39` 6.66:1 PASS (on card 7.43:1) |
| brand (`pillBrand`, `primary-700`/`primary-400` on `primary-50`/12% primary) | `#0c0c0c/#e6e6e6` 15.67:1 PASS | `#e7e8e9/#29303e` 10.79:1 PASS (on card `#242731` 12.14:1) |

The old light `#6a7282/#f3f4f6` pair still measures 4.39:1 (FAIL) but is no
longer used by any pill: the remaining `text-gray-500` slots in the evals theme
sit on white / `gray-50` / dark card surfaces, not on `bg-gray-100`.

Result: **F2 fixed**. Fail pills render the error tone in both palettes, no two
conflicting colour utilities are concatenated, and every pill pair reaches AA
Normal Text in both palettes (neutral pills 6.87 light / 9.76 dark).

### F3 — active/hover row muted text fails AA in light mode

Round-1 proof command re-run at this head (the line numbers shifted by the fix;
the command now lands on neighbouring slots):

```
$ sed -n '176p;181p;524p;529,531p' src/ui/harness/evals/theme.ts
  listScroll: "flex-1 overflow-auto pb-3",
  itemGlyph: "text-primary-500 dark:text-primary-400",
  casesTitle: "flex items-center justify-between text-[12.5px] font-bold",
    "flex w-full cursor-pointer items-center gap-[9px] border-0 border-b border-gray-200 bg-primary-50 px-3.5 py-[9px] text-left font-[inherit] text-[11.5px] text-gray-900 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-primary-500 dark:border-gray-700 dark:bg-primary-500/[0.12] dark:text-white dark:hover:bg-primary-500/[0.12] dark:focus-visible:outline-primary-400",
  caseIcon: RUN_CASE_ICON,
  caseIconPass: `${RUN_CASE_ICON} bg-success-50 text-success-700 dark:bg-success-500/[0.12] dark:text-success-400`,
```

Fix proof at head:

```
$ sed -n '184p;534p;536p' src/ui/harness/evals/theme.ts
  itemMeta: "flex flex-wrap gap-1.5 text-[10.5px] text-gray-600 dark:text-gray-300",
  caseId: "font-mono text-[10.5px] text-gray-600 dark:text-gray-300",
  caseScore: "font-mono text-[10.5px] text-gray-600 dark:text-gray-300",
```

Resolved backgrounds: light `primary-50` = `color-mix(in oklch, oklch(0.24 0 0) 10%, white)` =
`#e6e6e6`; dark active/hover tint = 12% of `#dddedf` over `gray-900`
`#101828` = `#29303e` (darker over card surfaces: `#242731` / `#1d212b`).

| Row state | Foreground / background | Ratio | AA Normal Text |
| --- | --- | --- | --- |
| light active/hover row (`gray-600`) | `#4a5565/#e6e6e6` | 6.06:1 | PASS |
| dark active/hover row (`gray-300`) | `#d1d5dc/#29303e` | 8.99:1 | PASS (on card tint `#242731` 10.12:1) |

Result: **F3 fixed**. All muted children of `itemActive`, `caseActive` and the
case hover row now use `text-gray-600 dark:text-gray-300`; both palettes reach
AA Normal Text.

### F4 — variant-card border colour lost in light mode and left accent lost in dark mode

Round-1 proof command re-run at this head (shifted lines) and fix proof:

```
$ sed -n '587,588p;753,754p' src/ui/harness/evals/theme.ts
const PROMPT_BUTTON_GHOST =
  "inline-flex min-h-7 cursor-pointer items-center justify-center self-start rounded-[7px] border border-gray-200 bg-transparent px-[11px] font-[inherit] text-xs text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-transparent dark:text-white dark:hover:bg-white/[0.08] dark:focus-visible:outline-primary-400";
    "min-w-0 flex-1 overflow-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-[-2px] focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400",
  body: "mx-auto flex w-full max-w-[1120px] flex-col gap-3.5 px-[18px] pt-4 pb-7",

$ sed -n '594,595p;762,763p' src/ui/harness/evals/theme.ts
  "mb-2 rounded-[9px] border border-l-[3px] border-gray-200 px-2.5 py-[9px] dark:border-gray-700 dark:bg-white/[0.03]";

  variant: `${PROMPT_VARIANT} border-l-primary-500 bg-white dark:border-l-primary-500`,
  variantAlt: `${PROMPT_VARIANT} border-l-primary-400 bg-white dark:border-l-primary-400`,
```

Compiled-order proof at head (fresh compile in job tmp dir):

```
$ grep -n '^  \.border {\|^  \.border-gray-200 {\|^  \.border-l-primary-400 {\|^  \.border-l-primary-500 {\|^  \.dark\\:border-gray-700\|^  \.dark\\:border-l-primary-400\|^  \.dark\\:border-l-primary-500' <compiled>
2651:  .border {
2820:  .border-gray-200 {
3060:  .border-l-primary-400 {
3066:  .border-l-primary-500 {
6960:  .dark\:border-gray-700:where(.dcf-palette-dark, .dcf-palette-dark *) {
7125:  .dark\:border-l-primary-400:where(.dcf-palette-dark, .dcf-palette-dark *) {
7131:  .dark\:border-l-primary-500:where(.dcf-palette-dark, .dcf-palette-dark *) {
```

Relevant bodies: `.border` is width/style only; `.border-gray-200` sets
`border-color: var(--color-gray-200)`; `.dark\:border-gray-700` sets
`border-color: var(--color-gray-700)`; the `border-l-primary-*` rules set
`border-left-color`(light: `primary-500` solid or `color-mix(in oklch, ... 70%, white)` for `-400`).
The accent rules are emitted after the corresponding `border-color` rules in
both palettes, so the left accent wins while the other three sides keep
`gray-200` light / `gray-700` dark.

Resolved accent colours: light `primary-500` `#1f1f1f` on `bg-white` 16.48:1,
light `primary-400` `#5a5a5a` on `#ffffff` (6.9:1, > 3:1 UI component
threshold); dark `primary-500` `#dddedf` and `primary-400` `#e7e8e9` on the dark
variant card (`bg-white/[0.03]` over `gray-950` `#0b0e19`) far above 3:1. Card
border itself is a decorative surface border matching the base behaviour (not a
required control boundary; the inputs/textareas inside keep their own bordered
fields).

Result: **F4 fixed**. Light border colour restored (`border-gray-200`) and both
dark left accents survive (`dark:border-l-primary-500` /
`dark:border-l-primary-400`).

### F5 — `IHarnessEvalsTheme` TSDoc lacks `tableCell` (and mislabels `tableHeadCell`)

Round-1 proof command re-run at this head (shifted lines) and fix proof:

```
$ sed -n '97,101p;149,151p' src/ui/harness/evals/theme.ts
 * @property {string} cardHead - Card header row.
 * @property {string} cardTitle - Card title.
 * @property {string} cardPanel - Card body padding for panel tabs.
 * @property {string} table - Data table typography.
 * @property {string} tableCell - Table body cell.
  readonly cardHead: string;
  readonly cardTitle: string;
  readonly cardPanel: string;
$ sed -n '208,209p' src/ui/harness/evals/theme.ts
  cardTitle: "m-0 text-[12.5px] font-bold",
  cardPanel: `${EVAL_CARD} shadow-sm p-4`,

$ sed -n '99,103p;151,154p;211,213p' src/ui/harness/evals/theme.ts
 * @property {string} cardPanel - Card body padding for panel tabs.
 * @property {string} table - Data table typography.
 * @property {string} tableCell - Table body cell.
 * @property {string} tableHeadCell - Table header cell.
 * @property {string} rowHeader - Definition row header cell.
  readonly cardPanel: string;
  readonly table: string;
  readonly tableCell: string;
  readonly tableHeadCell: string;
  tableCell: EVAL_TABLE_CELL,
  tableHeadCell: EVAL_TABLE_HEAD,
  rowHeader:
```

Sibling doc check in the B5 folder: a script compared every `@property` name in
each theme interface TSDoc block against the interface members and the theme
object keys at head:

```
IHarnessEvalsTheme:        doc 48, members 48, missing [], extra []
IHarnessEvalResultsTheme:  doc 48, members 48, missing [], extra []
IHarnessEvalRunTheme:      doc 53, members 53, missing [], extra []
IHarnessPromptEvalTheme:   doc 64, members 64, missing [], extra []
harnessEvalsTheme / harnessEvalResultsTheme / harnessEvalRunTheme /
harnessPromptEvalTheme vs their interfaces: missing keys [], extra keys []
```

`pill` descriptions were updated in all four theme interfaces ("... base
without text colour"), `pillNeutral` is documented on both interfaces that
export it (`IHarnessEvalRunTheme` line 425, `IHarnessPromptEvalTheme` line 606),
and `tableHeadCell` is now documented as "Table header cell." and bound to
`EVAL_TABLE_HEAD` (consistent with the other three themes).

Result: **F5 fixed**. No sibling TSDoc gap remains in the B5 folder.

## Fix-introduced problem-class check

- **ARIA on non-focusable hosts:** none added. The only template changes in
  `bf52dc5..fd9b311` are four `<span>` class-binding swaps
  (`theme.pill` -> `theme.pillNeutral`) at
  `harness-eval-run.page.html:132,182` and
  `harness-prompt-eval.page.html:232,236`. No `aria-*`, `role`, `id` or other
  attribute changed (`git diff bf52dc5..fd9b311 -- src/ui/harness/evals/ | grep
  '^[+-].*aria\|^[+-].*id=\|^[+-].*testid\|^[+-].*role='` matches only two
  `variantAlt` style lines).
- **Shared ids:** no id added or changed; `b5-standards.test.ts` id test passes
  (`derives every control id from the component uid instead of fixed ids`).
- **Weakened assertions:** no spec or e2e file changed in the incremental diff
  (`git diff --name-only bf52dc5..fd9b311 -- '*.spec.ts' 'tests/**'` empty).
  `b5-standards.test.ts` 6/6 passes; the SAA-4225 computed-contrast targets
  (`[data-slot="pill"][data-state="fail"]`, `[data-slot="item-meta"]`,
  `[data-slot="case-id"]`, primary buttons/active chip, etc.) now pass on the
  resolved palette (all >= 4.5:1 in light and dark).
- **Stale docs:** theme TSDoc, `REPORT.md` B5 accessibility row and the
  implementer fix report updated. The `REPORT.md` B5 row ratios match the
  recomputation exactly. The two non-blocking inaccuracies in the implementer
  evidence are recorded below; no product doc is stale.
- **WCAG 2.2 AA:** every changed text/surface pair passes AA Normal Text in
  both palettes (16/16 `contrast_checker.py` pairs; independent calculation
  identical); hover states pass (17.93 light, 16.41 dark); unknown-state pills
  inherit `text-gray-900`/`text-white`, which also pass (16.13 light, 14.37
  dark); the accessibility scanner returns the same 11 fragment-level findings
  (8 serious / 3 moderate) as round 1; no new real WCAG 2.2 A/AA violation.

## Notes (non-blocking)

- **Implementer F2 grep filter does not reproduce "empty".** The fix report's
  command `grep -n "theme\.pill\b" src/ui/harness/evals/*.html | grep -v "theme.pill +'"`
  prints all 12 tone-bearing bindings at head (the exclusion pattern lacks the
  space before the quote, and the multiline bindings end on `theme.pill +`).
  Direct inspection confirms the intended state: all 12 `theme.pill` template
  bindings append a tone expression (`gateTone[...]` or a tone helper), and the
  four neutral pill sites use `theme.pillNeutral`; no template concatenates two
  text-colour utilities.
- **Runtime fallback for unknown states is colourless, not muted.** The tone
  helpers return `''` for non-pass/fail/warn states (`statusTone`,
  `gateClass`, and the `run()` status ternary at
  `harness-eval-run.page.html:74`), so those pills render with only
  `EVAL_PILL` and inherit the root `text-gray-900 dark:text-white`. Contrast
  passes (16.13:1 light, 14.37:1 dark), so this is not blocking; if the old
  muted-neutral look matters for pending/queued states, have those paths
  return `pillNeutral` in a later cleanup.
- **Implementer compiled-CSS line numbers differ slightly from the fresh compile**
  (for example `.dark\:border-gray-700` at 6948 in the fix report vs 6960 at
  head). The relative emission order is identical and the proof holds.
- **Pre-existing a11y items carried over:** the failing-cases `<tr (click)>`
  mouse-only row and the clickable run row without a focus style remain as
  recorded in round 1 (not introduced by this fix). Search-field sizing and the
  remaining dead slots (`caseIcon`, `tag`, `out`) remain as recorded.
- **Visual verification** remains `not visually verified` per the accepted
  environment (no screenshots directory; development build emits no bundle;
  dev server 4210 untouched).
- **`## Tokens`:** the B5 fix implementer report has its `## Tokens` line
  ("input: not available, output: not available"); the orchestrator-owned
  `REPORT.md` `## Tokens` was not edited in this diff. Reviewer token counts:
  `not available` (delegate harness exposes no token usage).

## Completion summary

- Files created/changed by this review: only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B5-REVIEWER-REPORT-round2.md`.
- Documented symbols checked: `IHarnessEvalsTheme`/`harnessEvalsTheme`
  (`tableCell`, `tableHeadCell`, `pill`), `IHarnessEvalResultsTheme`/
  `harnessEvalResultsTheme` (`pill`), `IHarnessEvalRunTheme`/
  `harnessEvalRunTheme` (`pill`, `pillNeutral`),
  `IHarnessPromptEvalTheme`/`harnessPromptEvalTheme` (`pill`, `pillNeutral`,
  `pillBrand`), `EVAL_PILL`/`EVAL_PILL_NEUTRAL`, `EVAL_BUTTON_PRIMARY`,
  `PROMPT_VARIANT`/`variant`/`variantAlt`, `itemMeta`, `caseId`, `caseScore`;
  full TSDoc/interface/object parity verified for all four theme modules.
- Accessibility skill rerun results: global `accessibility-audit` scanner over
  `src/ui/harness/evals` = 4 files, 11 findings (8 serious / 3 moderate:
  `landmark-no-main` 4, `landmark-no-skip-link` 4, `landmark-no-nav` 3),
  unchanged fragment-level checks; `contrast_checker.py` 16/16 claimed pairs
  PASS AA Normal Text and independent OKLCH/color-mix calculation matches; the
  three round-1 failing pairs (`#ffffff/#dddedf` 1.35, `#6a7282/#f3f4f6` 4.39,
  `#6a7282/#e6e6e6` 3.88) are no longer used in any changed combination;
  boosters `fixing-accessibility`/`baseline-ui` static pass over the
  incremental template/theme change finds no new violation; visual verification
  `not visually verified`.
- Token report: implementer B5 fix line present (`not available`); reviewer
  token counts `not available`.
- Gates match the accepted environment baseline (3 baseline TS errors in
  `ng build`, 2 accepted `tokens-css.test.ts` failures in Jest); all five
  round-1 findings fixed with proofs at head; no sibling TSDoc gap; no
  fix-introduced defect of the round-1 classes; no blocking finding.

VERDICT: APPROVED
STATUS: DONE
