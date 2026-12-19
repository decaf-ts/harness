# B5 fix round 1 implementer report

Task page: `working/harness-ui-b5-fix1.md` (`page_id`
`01a28bdb-f4a1-7f32-9781-c22264bfae6f`, `truncated: false`, 1086 chars), which substitutes
B3 -> B5 in `working/harness-ui-b3-fix1.md`.
Base: `bf52dc5` (`DECAF-895 refactor(ui-harness): batch B5 native elements and standards`).
Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`, branch
`spec/harness-ui-tokens-and-elements`. Reviewer report: `evidence/B5-REVIEWER-REPORT.md`
(CHANGES REQUESTED).

## Blocking findings

Resolved colour values below are computed from the resolved harness tokens (not the
`#5b2ecc`/legacy fallbacks): primary light `oklch(0.24 0 0)` = `#1f1f1f`, dark
`oklch(0.9 0.002 250)` = `#dddedf`; primary-50 light `#e6e6e6`; dark pill surface `#232a39`
(8% white over `gray-900` `#101828`, the lightest pill parent); dark primary 12% tint over
`gray-900` `#29303e`; danger light `#9d0006` / dark `#fb4934`; success light `#16a34a` / dark
`#4ade80`; warning light `#c2412d` / dark `#f06445`; Tailwind v4 grays from `variables.css`.

### F1 — dark-mode primary buttons and active chip fail AA contrast

`EVAL_BUTTON_PRIMARY` and `chipActive` keep `text-white` on the light primary fill and carry
the flipping dark foreground `dark:text-gray-950` on the dark primary fill.

Proof (`sed -n '16,17p;771,772p' src/ui/harness/evals/theme.ts`):

```
const EVAL_BUTTON_PRIMARY =
  "inline-flex min-h-7 cursor-pointer items-center justify-center rounded-[7px] border border-transparent bg-primary-500 px-[11px] font-[inherit] text-xs font-[650] text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-transparent dark:bg-primary-500 dark:text-gray-950 dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400";
  chipActive:
    "inline-flex h-6 cursor-pointer items-center rounded-full border border-transparent bg-primary-500 px-[9px] font-[inherit] text-[11px] text-white focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-transparent dark:bg-primary-500 dark:text-gray-950 dark:focus-visible:outline-primary-400",
```

`grep -n "theme.buttonPrimary\|theme.chipActive" src/ui/harness/evals/*.html` -> all four
`theme.buttonPrimary` buttons (`harness-eval-results.page.html:27`, `harness-eval-run.page.html:109`,
`harness-evals.page.html:94`, `harness-prompt-eval.page.html:21`) and the active model chip
(`harness-prompt-eval.page.html:87`).

Contrast proof (`python3 .../accessibility-audit/scripts/contrast_checker.py <fg> <bg>`):

```
$ python3 .../contrast_checker.py "#ffffff" "#1f1f1f"   # light primary-500
Contrast   : 16.48:1   [PASS] AA Normal Text
$ python3 .../contrast_checker.py "#ffffff" "#171717"   # light hover primary-600
Contrast   : 17.93:1   [PASS] AA Normal Text
$ python3 .../contrast_checker.py "#030712" "#dddedf"   # dark text-gray-950 on dark primary-500
Contrast   : 14.95:1   [PASS] AA Normal Text
$ python3 .../contrast_checker.py "#030712" "#e7e8e9"   # dark hover primary-400
Contrast   : 16.41:1   [PASS] AA Normal Text
```

### F2 — fail-tone pills lose the error colour; neutral/fail pills fail AA in light mode

`EVAL_PILL` is now geometry/surface only (no text colour), so a tone class appended to it is
the sole colour utility. `EVAL_PILL_NEUTRAL` (`text-gray-600 dark:text-gray-300`) carries the
neutral pill colour in a dedicated `pillNeutral` theme slot used by the remaining neutral
pills (`harness-eval-run.page.html:132,182`, `harness-prompt-eval.page.html:232,236`); no
template renders a bare colourless `theme.pill` (every other `theme.pill` carries a tone or a
tone helper call). The fail tone now renders `text-error-700 dark:text-error-400` in both
palettes.

Proof (`sed -n '25,28p' src/ui/harness/evals/theme.ts`):

```
const EVAL_PILL =
  "inline-flex h-[18px] items-center rounded-md bg-gray-100 px-2 text-[10.5px] font-[650] dark:bg-white/[0.08]";

const EVAL_PILL_NEUTRAL = `${EVAL_PILL} text-gray-600 dark:text-gray-300`;
```

`grep -n "theme\.pill\b" src/ui/harness/evals/*.html | grep -v "theme.pill +'"` -> empty (no
standalone `theme.pill`; the pill-only spans use `theme.pillNeutral`).

Contrast proof on the pill text/surface pairs (light pill `bg-gray-100` `#f3f4f6`; dark pill
`bg-white/[0.08]` over the lightest parent `bg-gray-900`, `#232a39`):

```
light neutral  #4a5565/#f3f4f6  6.87:1   [PASS] AA Normal Text
dark  neutral  #d1d5dc/#232a39  9.76:1   [PASS] AA Normal Text
light fail     #560002/#f3f4f6 13.66:1   [PASS] AA Normal Text
dark  fail     #ff8975/#232a39  6.22:1   [PASS] AA Normal Text
light pass     #075925/#f3f4f6  7.74:1   [PASS] AA Normal Text
dark  pass     #8ee9a7/#232a39  9.83:1   [PASS] AA Normal Text
light warn     #6b2014/#f3f4f6 10.36:1   [PASS] AA Normal Text
dark  warn     #fa967f/#232a39  6.66:1   [PASS] AA Normal Text
light pillBrand #0c0c0c/#e6e6e6 15.67:1  [PASS] AA Normal Text
dark  pillBrand #e7e8e9/#29303e 10.79:1  [PASS] AA Normal Text
```

### F3 — active/hover row muted text fails AA in light mode (`gray-500` on `bg-primary-50`)

`itemMeta`, `caseId` and `caseScore` now use `text-gray-600 dark:text-gray-300`.

Proof (`sed -n '184p;534p;536p' src/ui/harness/evals/theme.ts`):

```
  itemMeta: "flex flex-wrap gap-1.5 text-[10.5px] text-gray-600 dark:text-gray-300",
  caseId: "font-mono text-[10.5px] text-gray-600 dark:text-gray-300",
  caseScore: "font-mono text-[10.5px] text-gray-600 dark:text-gray-300",
```

Contrast proof (light active `bg-primary-50` `#e6e6e6`; dark active `bg-primary-500/[0.12]`
over `bg-gray-900`, `#29303e`):

```
light  #4a5565/#e6e6e6  6.06:1   [PASS] AA Normal Text
dark   #d1d5dc/#29303e  8.99:1   [PASS] AA Normal Text
```

### F4 — variant-card border colour lost in light mode and left accent lost in dark mode

`PROMPT_VARIANT` gains `border-gray-200` (light pair with `dark:border-gray-700`); `variant`
and `variantAlt` carry explicit `dark:border-l-primary-500` / `dark:border-l-primary-400`
dark pairs so the left accent survives the dark border pair.

Proof (`sed -n '594,595p;762,763p' src/ui/harness/evals/theme.ts`):

```
  "mb-2 rounded-[9px] border border-l-[3px] border-gray-200 px-2.5 py-[9px] dark:border-gray-700 dark:bg-white/[0.03]";

  variant: `${PROMPT_VARIANT} border-l-primary-500 bg-white dark:border-l-primary-500`,
  variantAlt: `${PROMPT_VARIANT} border-l-primary-400 bg-white dark:border-l-primary-400`,
```

Compiled-order proof (Tailwind compiled from `src/frontend/src/tailwind.css` with the repo's
`@tailwindcss/postcss` into the job tmp dir; no repo file touched):

```
2820:  .border-gray-200 {
3060:  .border-l-primary-400 {
3066:  .border-l-primary-500 {
6948:  .dark\:border-gray-700:where(.dcf-palette-dark, .dcf-palette-dark *) {
7113:  .dark\:border-l-primary-400:where(.dcf-palette-dark, .dcf-palette-dark *) {
7119:  .dark\:border-l-primary-500:where(.dcf-palette-dark, .dcf-palette-dark *) {
```

Light border `border-gray-200` is emitted before both `border-l-primary-*` utilities and dark
`dark:border-gray-700` before both `dark:border-l-primary-*` utilities, so the accent border
wins in both palettes while the other three sides keep `gray-200` light / `gray-700` dark.

### F5 — `IHarnessEvalsTheme` TSDoc lacks `tableCell` (and mislabels `tableHeadCell`)

Added `@property {string} tableCell - Table body cell.`, documented `tableHeadCell` as
`Table header cell.` and aligned `harnessEvalsTheme.tableHeadCell` to the header-cell slot
`EVAL_TABLE_HEAD` (matching the other three themes and the baseline header styling).

Proof (`sed -n '99,103p;151,154p;211,213p' src/ui/harness/evals/theme.ts`):

```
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

## Non-blocking notes handled

- **Contrast-pair evidence uses fallback colours:** replaced in `REPORT.md`
  `## Accessibility audit` B5 row with the resolved harness-token pairs and ratios above; the
  `## Tokens` section of `REPORT.md` was not edited.
- **Definition table cell alignment:** `EVAL_TABLE_CELL` now carries `align-top`, restoring
  the base `vertical-align: top` on table cells (`theme.ts:34`).
- **Search field sizing differs from base:** not changed — the library `ngx-decaf-input`
  `h-11`/`px-4` still win over `min-h-[34px]`/`px-2.5`; same pattern as approved B4 `INPUT`,
  and the reviewer note asks the owner to check the visual change in the running app
  (`not visually verified` here).
- **Dead theme slots:** `tableHeadCell` aligned per F5; the other dead slots (`caseIcon`,
  `tag`, `out`) left for the later cleanup the reviewer note defers.
- **Old class names in e2e expect messages only:** harmless, left as recorded.
- **Pre-existing accessibility gaps carried over:** left untouched as pre-existing follow-ups
  (failing-cases `<tr (click)>` mouse-only at `harness-eval-results.page.html:233-237`;
  clickable run `<tr tabindex="0">` has no theme focus style at
  `harness-evals.page.html:220-226`).
- **Native tables, visual verification (`not visually verified`):** unchanged, as recorded.

## Files changed

- `src/ui/harness/evals/theme.ts`
- `src/ui/harness/evals/harness-eval-run.page.html`
- `src/ui/harness/evals/harness-prompt-eval.page.html`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md` (B5 accessibility row)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B5-FIX1-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `IHarnessEvalsTheme` (`tableCell`, `tableHeadCell`, `pill`
descriptions), `IHarnessEvalResultsTheme` (`pill` description), `IHarnessEvalRunTheme` (new
`pillNeutral`, `pill` description), `IHarnessPromptEvalTheme` (new `pillNeutral`, `pill`
description).

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0` (no output).
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline `ERROR`s (`grep -c ERROR` = 3: TS2322
  `main.component.html:22`, TS2344 `root-shell.component.ts:139`, TS2322
  `dsw-settings-drawer.component.html:46`); 0 new errors.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> `Test Suites: 1 failed, 5 passed, 6 total; Tests: 2 failed, 66 passed, 68 total`
  (1.459 s); only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` missing
  `dist/client2/browser/styles.css`; `b5-standards.test.ts` 6/6 passed.
- `./node_modules/.bin/eslint src/ui/harness/evals/theme.ts` -> exit 0 (HTML not linted by the
  repo config).
- `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.spec.json --noEmit)` filtered to
  `src/ui/harness/evals` -> 0 errors.
- `python3 .../a11y_scanner.py src/ui/harness/evals --format json` -> 4 files, 11 findings
  (8 serious / 3 moderate: 4 `landmark-no-main`, 4 `landmark-no-skip-link`, 3
  `landmark-no-nav`), unchanged fragment-level triage.
- `contrast_checker.py` on the 16 resolved pairs above -> AA Normal Text PASS all.

## Tokens

- implementer B5 fix round 1: input: not available, output: not available (harness exposes no
  token usage).

## Flags

None.

Commit: `DECAF-895 fix(ui-harness): batch B5 review round 1` on top of `bf52dc5` (hash in the
commit itself; verified with `git log --oneline -1` and `git status --short` before reporting).

STATUS: DONE
