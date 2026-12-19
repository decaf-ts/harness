# B5 reviewer report

Reviewer task: `working/harness-ui-b5-reviewer.md` (page id
`01a28bd1-8fa9-77b1-88fe-7050ba58d4d7`, read with `memory_read_page`, `truncated: false`,
988 chars), which substitutes B3 -> B5 in `working/harness-ui-b3-reviewer.md` (page id
`01a28bac-c566-77d0-b5f8-b6e0e89bc6ff`, `truncated: false`, 2708 chars). Scope is batch B5
only: commit `bf52dc5` (diff `b94322c..bf52dc5`); S1 and B1-B4 were not re-reviewed.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Base under review: `b94322ca00dd627b8ea6ec8a0e24c195f7210ec2` (`DECAF-895 refactor(ui-harness): batch B4 native elements and standards`)
- Head under review: `bf52dc59644140c21a77366f02fb83ac19f6b37c` (`DECAF-895 refactor(ui-harness): batch B5 native elements and standards`)
- Diff: 21 files, 2937 insertions(+), 2363 deletions(-)
- Working tree: no tracked modifications (`git status --porcelain` lists only pre-existing
  untracked evidence/report artifacts plus this report). No code or spec file was edited by
  this review.

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | exit 1 with exactly the 3 accepted baseline `ERROR` blocks (`grep -c ERROR` = 3): `src/app/components/main/main.component.html:22` TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344, `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322; 0 new errors, no bundle emitted (accepted environment) |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | `Test Suites: 1 failed, 5 passed, 6 total`; `Tests: 2 failed, 66 passed, 68 total` (1.348 s); only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b5-standards.test.ts` 6/6 passed; `b1`-`b4-standards.test.ts` passed |
| Scoped eslint | `git diff --name-only b94322c..bf52dc5 -- '*.ts' \| xargs ./node_modules/.bin/eslint` | exit 0 |
| Scoped spec typecheck | `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.spec.json --noEmit)` filtered to evals files and `phase2-screens-set2.e2e.ts` | 0 errors in touched files (pre-existing errors elsewhere) |
| Standards greps (§7) | BEM `__`/`--`, `is-`/`has-`, `ct-/pe-/dsw-/dsl-/dcfh-`, inline `styles:`/`template:`, `style=`, `[style.`, non-`ngx-decaf-*` selector, missing `theme.ts`, hex/rgb/oklch literals, `prefers-color-scheme`, `@theme` over `src/ui/harness/evals` | zero matches in every grep |
| Native-element grep | `<button\|input\|textarea\|select\|label\|option\|table\|img\|fieldset\|legend\b` over `src/ui/harness/evals` `.html` | only the 6 documented `<table [class]="theme.table">` lines: `harness-evals.page.html:162,194`, `harness-eval-results.page.html:88,213`, `harness-eval-run.page.html:219`, `harness-prompt-eval.page.html:154` |
| `data-testid` counts | per-file count vs base `11ac144` (non-spec `.ts`/`.html`) | base 68 = head 68 (results 16, run 12, evals 22, prompt 18); none removed |
| Removed-class test grep | every removed class token (`ev-*`, `rs-*`, `er-*`, `pe-*`) grepped over `tests/` and `src/` outside `src/ui/harness/evals` | zero class/test hits (only pre-existing e2e expect-message strings `er-body outline`, `pe-right outline`, `pe-reg__d`) |
| Scope diff | `git diff --name-only b94322c..bf52dc5` | exactly 18 files under `src/ui/harness/evals` (4 pages `.ts/.html/.scss/.spec.ts` + `theme.ts`), `tests/e2e/phase2-screens-set2.e2e.ts`, `tests/unit/frontend/harness-ui/b5-standards.test.ts`, `REPORT.md`, `evidence/B5-IMPLEMENTER-REPORT.md`; zero diff in `AGENTS.md`, `src/frontend`, `src/ui/harness/styles`, `src/ui/primitives`, `plugins`, other harness/agent/gen-ui/slots folders |
| Accessibility scanner (B5) | `python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/a11y_scanner.py src/ui/harness/evals --format json` | 4 files, 11 findings: **8 serious / 3 moderate** — `landmark-no-main` 4, `landmark-no-skip-link` 4, `landmark-no-nav` 3; all line-1 fragment-level landmark checks, zero aria-live/label/table/heading findings |
| Accessibility scanner (global) | `python3 .../a11y_scanner.py src/ui --format json` | 118 files, 441 issues (`9 critical / 322 serious / 110 moderate`), = B4-head 430 + the 11 B5 fragment findings; no B5 file in the critical set |
| Contrast checker (reported pairs) | `python3 .../contrast_checker.py` on the B5 report pairs (`#ffffff/#5b2ecc`, `#7b1010/#ffffff`, `#ef766a/#111827`, ...) | all PASS at those hexes, **but those hexes are the for-angular/Tailwind fallbacks, not the mapped harness tokens** (see F1-F3 below and the report note) |
| Contrast checker (resolved pairs) | `python3 .../contrast_checker.py` on the resolved harness palette combinations used by B5 | **FAIL**: `#ffffff/#dddedf` 1.35:1 (F1), `#6a7282/#f3f4f6` 4.39:1 (F2), `#6a7282/#e6e6e6` 3.88:1 (F3); all AA Normal Text |
| Screenshots / visual | `evidence/screens/` absent; development build emits no bundle | `not visually verified` (accepted environment) |

## Blocking findings

### F1 — dark-mode primary buttons and active chip fail AA contrast (white on light primary)

The B5 theme converts the base primary buttons/chip from the flipping alias tokens
(`--dcf-alias-text-inverse` / `--dcf-alias-brand-primary`) to `bg-primary-500 ... text-white
dark:bg-primary-500 dark:text-white`. In the harness token layer the resolved primary flips
between palettes: `--dcf-harness-color-primary` is `oklch(0.24 0 0)` (~`#1f1f1f`) light and
`oklch(0.9 0.002 250)` (~`#dddedf`) dark, and `--color-primary-500` (compiled
`.bg-primary-500`) reads `var(--dcf-color-primary, #5b2ecc)`, where `--dcf-color-primary` is
mapped to `--dcf-harness-color-primary`. In dark mode the primary button/chip is therefore
white text on a near-white fill: **1.35:1** (AA requires 4.5:1). The base used
`--dcf-alias-brand-primary` + `--dcf-alias-text-inverse`, which resolve to light text on dark
primary (16.45:1) in light and dark text on light primary (13.15:1) in dark; the change
newly breaks the dark palette.

Command at head:

```
$ grep -n -- "--dcf-harness-color-primary:" src/ui/harness/styles/tokens.css
380:  --dcf-harness-color-primary: oklch(0.24 0 0);
1104:  --dcf-harness-color-primary: oklch(0.9 0.002 250);
$ grep -n -- "--dcf-color-primary: var(--dcf-harness-color-primary)" src/ui/harness/styles/variables.css
323:  --dcf-color-primary: var(--dcf-harness-color-primary);
583:  --dcf-color-primary: var(--dcf-harness-color-primary);
$ sed -n '16,17p;763p' src/ui/harness/evals/theme.ts
const EVAL_BUTTON_PRIMARY =
  "inline-flex min-h-7 cursor-pointer items-center justify-center rounded-[7px] border border-transparent bg-primary-500 px-[11px] font-[inherit] text-xs font-[650] text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-transparent dark:bg-primary-500 dark:text-white dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400";
    "inline-flex h-6 cursor-pointer items-center rounded-full border border-transparent bg-primary-500 px-[9px] font-[inherit] text-[11px] text-white focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-transparent dark:bg-primary-500 dark:text-white dark:focus-visible:outline-primary-400",
$ grep -n "theme.buttonPrimary\|theme.chipActive" src/ui/harness/evals/*.html
src/ui/harness/evals/harness-eval-results.page.html:27:      [className]="theme.buttonPrimary"
src/ui/harness/evals/harness-eval-run.page.html:109:        [className]="theme.buttonPrimary"
src/ui/harness/evals/harness-evals.page.html:94:          [className]="theme.buttonPrimary"
src/ui/harness/evals/harness-prompt-eval.page.html:21:      [className]="theme.buttonPrimary"
src/ui/harness/evals/harness-prompt-eval.page.html:87:                [className]="selectedModels().includes(id) ? theme.chipActive : theme.chip"
```

Resolved colours (oklch -> sRGB) and contrast proof:

```
# oklch(0.9 0.002 250) -> #dddedf (dark-mode --dcf-harness-color-primary / bg-primary-500)
$ python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py "#ffffff" "#dddedf"
Contrast   : 1.35:1
  [FAIL] AA Normal Text        (requires 4.5:1)
  [FAIL] AAA Normal Text       (requires 7.0:1)
# oklch(0.24 0 0) -> #1f1f1f (light mode) passes: #ffffff/#1f1f1f PASS AA Normal Text
```

Required output: every `buttonPrimary`/`chipActive` (or any `bg-primary-500` + text) pairing
must reach >= 4.5:1 in both `:root` and `.dcf-palette-dark`; use a flipping foreground (for
example the harness `text-on-accent` alias / an explicit dark text class) instead of
hard-coded `text-white`, and re-state the contrast proof against the resolved harness tokens
(not `#5b2ecc`).

### F2 — fail-tone pills lose the error colour; neutral/fail pills fail AA in light mode

`theme.pill` (`EVAL_PILL`, `theme.ts:25-26`) carries `text-gray-500 dark:text-gray-400` and
the templates concatenate the tone slot (`text-error-700 dark:text-error-400` for fail) onto
it. In the compiled Tailwind output `.text-error-700` (line 4520) is emitted **before**
`.text-gray-500` (line 4550), and `.dark\:text-error-400` (7722) before
`.dark\:text-gray-400` (7743); both selectors have the same specificity in `@layer utilities`,
so `text-gray-500` / `dark:text-gray-400` win: every fail-toned pill renders neutral gray
instead of red (pass/warn tones win because `.text-success-700` 4697, `.text-warning-700`
4739, `.dark\:text-success-400` 7836 and `.dark\:text-warning-400` 7872 are emitted after the
gray rules). In addition `text-gray-500` on `bg-gray-100` is **4.39:1** in light mode (below
AA 4.5:1 for the 10.5px text), so neutral pills (and the fail pills that fall back to gray)
also fail contrast. Base `.ev-pill`/`.er-pill`/`.rs-pill`/`.pe-pill` used
`--dcf-alias-text-secondary` on `--dcf-alias-surface-layer-2` (oklch 0.48 on white, ~6.5:1),
and base fail pills used `state-danger-strong`; the change newly breaks both the state colour
and the contrast.

Command at head (Tailwind compiled from the app entry with the repo's `@tailwindcss/postcss`,
output written to the job tmp dir; no repo file touched):

```
$ node -e 'const fs=require("fs"),path=require("path"),postcss=require("postcss"),tw=require("@tailwindcss/postcss");const f=path.resolve("src/frontend/src/tailwind.css");postcss([tw()]).process(fs.readFileSync(f,"utf8"),{from:f}).then(r=>{fs.writeFileSync("/home/demerson/.claude/jobs/44109265/tmp/tailwind-b5.css",r.css);console.log(r.css.length);});'
286904
$ grep -n '^  \.text-error-700 {\|^  \.text-gray-500 {\|^  \.text-success-700 {\|^  \.text-warning-700 {\|^  \.dark\\:text-error-400\|^  \.dark\\:text-gray-400\|^  \.dark\\:text-success-400\|^  \.dark\\:text-warning-400' /home/demerson/.claude/jobs/44109265/tmp/tailwind-b5.css
4520:  .text-error-700 {
4550:  .text-gray-500 {
4697:  .text-success-700 {
4739:  .text-warning-700 {
7722:  .dark\:text-error-400:where(.dcf-palette-dark, .dcf-palette-dark *) {
7743:  .dark\:text-gray-400:where(.dcf-palette-dark, .dcf-palette-dark *) {
7836:  .dark\:text-success-400:where(.dcf-palette-dark, .dcf-palette-dark *) {
7872:  .dark\:text-warning-400:where(.dcf-palette-dark, .dcf-palette-dark *) {
$ sed -n '25,26p' src/ui/harness/evals/theme.ts
const EVAL_PILL =
  "inline-flex h-[18px] items-center rounded-md bg-gray-100 px-2 text-[10.5px] font-[650] text-gray-500 dark:bg-white/[0.08] dark:text-gray-400";
$ grep -n "theme.pill + ' ' +" src/ui/harness/evals/*.html
harness-eval-results.page.html:9,126; harness-eval-run.page.html:10,16,147;
harness-evals.page.html:75,235; harness-prompt-eval.page.html:226,257,292
# plus the multiline pass-rate pill expression at harness-prompt-eval.page.html:189-197
# resolved palette: --color-gray-500 oklch(55.1% 0.027 264.364) -> #6a7282,
#                    --color-gray-100 oklch(96.7% 0.003 264.542) -> #f3f4f6
$ python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py "#6a7282" "#f3f4f6"
Contrast   : 4.39:1
  [FAIL] AA Normal Text        (requires 4.5:1)
```

Required output: no two conflicting colour utilities may be concatenated for a state (use
distinct theme slots or `data-state`/tone classes that replace the neutral text colour, not
append after it), the fail tone must render its error colour in both palettes, and every pill
text/background pair must reach >= 4.5:1 (e.g. a darker neutral text or lighter pill surface).
The e2e SAA-4225/4242 `pillFail` and prompt `pill[data-state="fail"]` contrast assertions
(`>= 4.5`) depend on this and would fail in light mode at head.

### F3 — active/hover row muted text fails AA in light mode (`gray-500` on `bg-primary-50`)

`itemActive` (evals suite item, `theme.ts:176`), `caseActive` (run case row, `theme.ts:524`)
and the case hover (`hover:bg-primary-50`, `theme.ts:386`) use `bg-primary-50`; the muted
child text (`itemMeta` `theme.ts:181`, `caseId`/`caseScore` `theme.ts:529,531`) is
`text-gray-500` (`#6a7282`). In light mode `primary-50` resolves to
`color-mix(in oklch, oklch(0.24 0 0) 10%, white)` = `oklch(0.924 0 0)` = `#e6e6e6`, giving
**3.88:1** (AA Normal Text requires 4.5:1; text is 10.5px). Base `.ev-item__meta` /
`.er-case__id` / `.er-case__score` used `--dcf-alias-text-secondary` (oklch 0.48 on the
brand-soft tint, ~6.3:1), so this is newly introduced by the palette conversion.

Command at head:

```
$ sed -n '176p;181p;524p;529,531p' src/ui/harness/evals/theme.ts
    "... border-primary-500 bg-primary-50 ... dark:bg-primary-500/[0.12] ...",
  itemMeta: "flex flex-wrap gap-1.5 text-[10.5px] text-gray-500 dark:text-gray-400",
    "... bg-primary-50 ... dark:bg-primary-500/[0.12] ...",
  caseId: "font-mono text-[10.5px] text-gray-500 dark:text-gray-400",
  caseScore: "font-mono text-[10.5px] text-gray-500 dark:text-gray-400",
# primary-50 light = color-mix(in oklch, oklch(0.24 0 0) 10%, white) -> #e6e6e6
$ python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py "#6a7282" "#e6e6e6"
Contrast   : 3.88:1
  [FAIL] AA Normal Text        (requires 4.5:1)
```

Required output: muted text on the active/hover row surface must reach >= 4.5:1 in light and
dark (e.g. `text-gray-600`/`text-gray-900` on the active tint or a lighter active surface),
and the resolved pair must be re-measured.

### F4 — variant-card border colour lost in light mode and left accent lost in dark mode

`PROMPT_VARIANT` (`theme.ts:587-588`) carries a bare `border` (width/style only) and only a
`dark:border-gray-700`; `variant`/`variantAlt` (`theme.ts:753-754`) add only
`border-l-primary-500`/`border-l-primary-400` and `bg-white`. In the compiled CSS `.border`
(2651) sets only `border-width`/`style`; preflight `border: 0 solid` leaves border-color at
`currentColor`, so the light border renders in the inherited text colour instead of the base
`var(--dcf-alias-border-default)` (light gray). In dark mode `.dark\:border-gray-700` (6948)
is emitted after `.border-l-primary-500` (3066) with the same specificity, so it overrides the
left-border colour and both variant cards lose their accent border; `border-l-primary-400`
has no dark counterpart. Base `.pe-var` used `border: 1px solid var(--dcf-alias-border-default)`
and `.pe-var.is-b` a distinct left accent.

Command at head:

```
$ sed -n '587,588p;753,754p' src/ui/harness/evals/theme.ts
const PROMPT_VARIANT =
  "mb-2 rounded-[9px] border border-l-[3px] px-2.5 py-[9px] dark:border-gray-700 dark:bg-white/[0.03]";
  variant: `${PROMPT_VARIANT} border-l-primary-500 bg-white`,
  variantAlt: `${PROMPT_VARIANT} border-l-primary-400 bg-white`,
$ grep -n '^  \.border {\|^  \.border-l-primary-500 {\|^  \.dark\\:border-gray-700' /home/demerson/.claude/jobs/44109265/tmp/tailwind-b5.css
2651:  .border {
3066:  .border-l-primary-500 {
6948:  .dark\:border-gray-700:where(.dcf-palette-dark, .dcf-palette-dark *) {
$ sed -n '2651,2654p;3066,3068p;6948,6950p' /home/demerson/.claude/jobs/44109265/tmp/tailwind-b5.css
  .border { border-style: var(--tw-border-style); border-width: 1px; }
  .border-l-primary-500 { border-left-color: var(--dcf-color-primary, #5b2ecc); }
  .dark\:border-gray-700:where(.dcf-palette-dark, .dcf-palette-dark *) { border-color: var(--color-gray-700); }
```

Required output: `PROMPT_VARIANT` (or the variant/variantAlt slots) must include a light
border colour utility with its dark pair (`border-gray-200 dark:border-gray-700`) and an
explicit dark pair for the left accent (`dark:border-l-primary-500`/`-400`), so the card
border and accent match the base behaviour in both palettes (STANDARDS R3: every colour
utility has its `dark:` counterpart; reviewer extra: no visible behaviour lost).

### F5 — `IHarnessEvalsTheme` TSDoc lacks the `tableCell` property (and mislabels `tableHeadCell`)

The new public theme interface documents `table` and `tableHeadCell` but has no `@property`
entry for `tableCell` (line 150) even though the object exports it and the template uses it
(`theme.tableCell` in `harness-evals.page.html`); the `tableHeadCell` line says "Table body
cell." while the slot itself is unused by the template. This is a changed/added public API doc
gap under defect class (h)/(f).

Command at head:

```
$ sed -n '97,101p;149,151p' src/ui/harness/evals/theme.ts
 * @property {string} cardPanel - Card body padding for panel tabs.
 * @property {string} table - Data table typography.
 * @property {string} tableHeadCell - Table body cell.
 * @property {string} rowHeader - Definition row header cell.
 * @property {string} gridHead - Grid table header cell.
  readonly table: string;
  readonly tableCell: string;
  readonly tableHeadCell: string;
$ sed -n '208,209p' src/ui/harness/evals/theme.ts
  tableCell: EVAL_TABLE_CELL,
  tableHeadCell: EVAL_TABLE_CELL,
```

Required output: add `@property {string} tableCell - Table body cell.` to
`IHarnessEvalsTheme` TSDoc (and align/remove the unused `tableHeadCell` slot or give it the
header cell value/doc, matching the template's `gridHead` usage).

## Notes (non-blocking)

- **Contrast-pair evidence uses fallback colours.** The B5 implementer report and the
  `REPORT.md` `## Accessibility audit` B5 row quote `#ffffff/#5b2ecc 7.76`, `#7b1010/#ffffff
  10.92`, `#ef766a/#111827 6.31`, `#6b7280/#ffffff 4.83`, `#9ca3af/#030712 7.93`,
  `#006a5a/#ffffff 6.54`, `#78d3bf/#111827 10.03`, `#8f5a0d/#ffffff 5.78`,
  `#ffc178/#111827 11.11`. Those are the for-angular/Tailwind fallback/legacy values, not the
  mapped harness tokens (`--dcf-harness-color-primary: oklch(0.24 0 0)` light /
  `oklch(0.9 0.002 250)` dark; `--dcf-harness-color-danger: #9d0006` / `#fb4934`;
  `--dcf-harness-color-success: #16a34a` / `#4ade80`; `--dcf-harness-color-warning: #c2412d`
  / `#f06445`; gray v4 oklch values). Re-measure the pairs from the resolved tokens (F1-F3
  are the misses). The row's "0 unresolved real Critical/Serious" claim does not hold at head.
- **Search field sizing differs from base.** `EVAL_INPUT` (`theme.ts:19-20`) sets
  `min-h-[34px] px-2.5`, but the library `ngx-decaf-input` adds `h-11` (`44px`) and `px-4`
  (`16px`); in the compiled CSS `h-11`/`px-4` win (`.h-11` 1236, `.min-h-[34px]` 1485;
  `.px-2.5` 3694, `.px-4` 3706), so the base 30px/10px search field renders 44px/16px tall.
  Same `className` override pattern as the approved B4 `INPUT`; visual change must be checked
  by the owner in the running app (and matches the report's `not visually verified`).
- **Definition table cell alignment.** Base `.ev-table th, .ev-table td` had
  `vertical-align: top`; head `EVAL_TABLE_CELL` (`theme.ts:31-32`) has no `align-top` while
  `rowHeader` does (`theme.ts:210-211`): definition `<td>` cells now default to middle
  alignment; minor visual difference.
- **Dead theme slots.** `IHarnessEvalsTheme.tableHeadCell` is never referenced by the evals
  template (it uses `gridHead`); `IHarnessEvalRunTheme.caseIcon`, `tag`, and
  `IHarnessPromptEvalTheme.out` are also unreferenced (the composite slots re-use their
  values). Tidy in a later cleanup.
- **Old class names remain in e2e expect messages only.** `tests/e2e/phase2-screens-set2.e2e.ts`
  still prints `er-body outline`, `pe-right outline`, `pe-reg__d` in assertion messages; the
  selectors themselves are migrated. Harmless.
- **Pre-existing accessibility gaps carried over by the touched templates.** The
  `harness-eval-results.page.html:233-237` failing-cases `<tr (click)>` is mouse-only (no
  `tabindex`/keyboard handler) and the `harness-evals.page.html:220-226` clickable run `<tr
  tabindex="0">` has no visible focus style; both existed at base and were not introduced by
  the element swap (the `theme.runRow` slot has no focus ring). Record as follow-up if the
  owner wants them fixed.
- **Native tables.** Six `<table>` stayed native due to the flagged decision; all have
  `<caption class="sr-only">` and `th scope`, matching the B3 table exception. `b5-standards.test.ts`
  passes 6/6 and asserts what it claims (the id test checks absence of fixed `dcf-`/`eval-`
  ids; actual uid derivation is verified in templates `searchId`/`variantFieldId` and the
  prompt spec).
- **Visual verification** remains `not visually verified` per the accepted environment (no
  screenshots directory; build emits no bundle; dev server 4210 untouched).
- **`## Tokens`:** task page says the orchestrator fills `REPORT.md` `## Tokens`; no finding
  raised. `B5-IMPLEMENTER-REPORT.md` `### Tokens` line is present ("not available").
  Reviewer token counts: `not available` (delegate harness exposes no token usage).

## Requirements verification

### Scope and batch map

- `evidence/STANDARDS.md` §6 B5 row: `harness/evals` only. All 18 changed source files are
  inside that folder; the remaining changed files are the migrated
  `tests/e2e/phase2-screens-set2.e2e.ts`, the new `b5-standards.test.ts`, `REPORT.md` and
  `evidence/B5-IMPLEMENTER-REPORT.md`. The `REPORT.md` hunk contains the orchestrator's
  `## Tokens` B3/B4 edits (allowed by the task page).
- `evidence/ELEMENTS.md` batch B5 lists the four evals pages; all four are converted. Native
  leftovers are the 6 documented `<table [class]="theme.table">` lines; no other target
  native element remains (the 15 buttons became `ngx-decaf-button`, the search input became
  `ngx-decaf-input`, the variant textarea became `ngx-decaf-text-area`, labels are
  `ngx-decaf-label`).
- Theme/component contract: every B5 page has `@Dynamic()`, `ngx-decaf-*` selector,
  `templateUrl` + `styleUrl`, sibling `.html`/`.scss`; `theme.ts` present with the four
  distinct interfaces/objects. `.scss` files are `:host` geometry only. Only the four
  documented non-BEM root hooks remain (`dcf-harness-evals-page`,
  `dcf-harness-eval-results-page`, `dcf-harness-eval-run-page`,
  `dcf-harness-prompt-eval-page`). No inline styles/templates, no BEM/state/legacy hooks,
  no hex/rgb/oklch literals, no `prefers-color-scheme`, no `@theme`, no `style=`/`[style.*]`.
  `[ngStyle]` carries runtime bar geometry per the flagged decision (B4 precedent).
- Inline CSS conversion: base rules were mapped to theme utilities faithfully for layout,
  typography, spacing, radii, responsive `max-[820px]`/`max-[900px]` rules and the majority
  of palette/dark pairs; the losses are F2 (fail tone), F4 (variant border/dark accent), plus
  the input-sizing/table-cell notes above.

### Defect classes from B1-B4 and the B5 extra classes (h + inline-CSS behaviour)

- **(a) ARIA on non-focusable library hosts:** zero raw `aria-*`/`role`/`[attr.aria-*]` on
  any `ngx-decaf-*` host in the B5 templates. Button state uses library inputs
  (`[ariaPressed]`, `[disabled]`) and `HarnessInnerAriaDirective` for the tab
  `role`/`aria-selected` and active case `aria-current`; the inner controls carry them
  (specs assert inner button `role="tab"`, `aria-selected`, `aria-current`).
- **(b) Accessible names/labels:** evals search has a linked sr-only `ngx-decaf-label`
  (`searchId` -> `[for]` -> library input `id`); each prompt variant textarea has a linked
  sr-only `ngx-decaf-label` (`variantFieldId`) with projected translated text; every button
  and model chip has visible text; glyphs/dots are `aria-hidden`. No select remains in B5.
- **(c) Ids:** no fixed ids in templates; `searchId` and `variantFieldId` derive from
  module-counter `uid`s per page instance. `b5-standards.test.ts` id test passes.
- **(d) Single `aria-live`/role:** every `role="status"`/`role="alert"` element carries
  exactly one explicit `aria-live` (`polite`/`assertive`); the standards test passes.
- **(e) Specs/e2e:** the four sibling specs were migrated in-commit to inner
  `button`/`input`/`textarea` queries and `data-state`/`aria-selected`/`aria-current`/
  `aria-pressed`/`data-slot="trend-column"` assertions; titles, fixtures and claims are
  preserved (the tab/case tests await `whenStable` for the `afterRenderEffect` ARIA bridge).
  `tests/e2e/phase2-screens-set2.e2e.ts` migrates the SAA-4218/4225/4242/4255 class
  selectors to `data-slot`/`data-state`/inner-button selectors; the claims and thresholds
  are unchanged. The contrast assertions are consequently still meaningful and would catch
  F1-F3 (the light-mode fail-pill and dark-mode primary assertions fail against the resolved
  palette).
- **(f)/(h) Docs/JSDoc:** all changed/added public members and methods documented against
  their current signatures — `HarnessEvalsPage` (`searchId`, `gateClass`,
  `valueOf`, `onSearch(value: unknown)`, class/theme JSDoc), `HarnessEvalResultsPage`
  (`gateTone`, `passTone`, `passState`, `deltaTone`, `barTone`, `statusTone`, `statusState`,
  class/theme JSDoc), `HarnessEvalRunPage` (class/theme JSDoc), `HarnessPromptEvalPage`
  (`variantFieldId`, `valueOf`, `onVariantInput(id, value: unknown)`, class/theme JSDoc);
  inputs/outputs unchanged; no README exists in the evals folder. **F5** is the one defect:
  `IHarnessEvalsTheme` lacks the `tableCell` `@property` doc (and documents an unused
  `tableHeadCell` slot as body cell). No stale old-behaviour JSDoc found in the page classes or
  the other three theme interfaces.
- **(g) WCAG 2.2 AA static pass (`fixing-accessibility` / `baseline-ui`):** heading hierarchy
  is `h1` page title -> `h2` cards/list -> `h3` run-panel heads; all six native tables have
  sr-only captions and `th scope`; no `tabindex` > 0 (`tabindex="0"` only on the two focusable
  scroll regions with `role="region"` + label and the clickable recent-run row); no
  `h-screen`, gradients, glow, new motion or reduced-motion-sensitive additions; focus rings
  are present on buttons/tabs/chips/fields/scroll regions; targets >= 24px (`min-h-7`/`h-6`);
  single explicit live attributes. **Real violations found: F1 (dark primary/active chip
  1.35:1), F2 (fail tone lost + light neutral/fail pills 4.39:1), F3 (light active/hover rows
  3.88:1).** Scanner findings are the 11 fragment landmark checks only, triaged below.

### Skills rerun at head

- Global `accessibility-audit`: `a11y_scanner.py src/ui/harness/evals --format json` -> 4
  files, 11 findings (8 serious / 3 moderate: 4 `landmark-no-main`, 4
  `landmark-no-skip-link`, 3 `landmark-no-nav`), all fragment-level route-view checks (no
  layout `<main>`/skip-link/nav at component fragment level); `a11y_scanner.py src/ui
  --format json` global baseline 118 files / 441 issues (9/322/110); `contrast_checker.py`
  run on both the reported pairs and the actual resolved harness pairs — the resolved pairs
  expose F1-F3.
- Boosters `fixing-accessibility` and `baseline-ui`: static pass over every changed B5
  template, `theme.ts` and SCSS — F1-F4 were found; no motion/gradient/`h-screen` issue.
- Component specs cannot execute in this environment (accepted baseline
  `BUG-17-12-2026-05`); compile gate is the scoped `tsc -p tsconfig.spec.json --noEmit`
  filtered (0 touched errors) and the Jest `Run ui` group.

## Completion summary

- Files created/changed by this review: only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B5-REVIEWER-REPORT.md`.
- Documented symbols checked: `HarnessEvalsPage` (`theme`, `searchId`, `gateClass`,
  `valueOf`, `onSearch`, class JSDoc); `HarnessEvalResultsPage` (`theme`, `gateTone`,
  `passTone`, `passState`, `deltaTone`, `barTone`, `statusTone`, `statusState`, class JSDoc);
  `HarnessEvalRunPage` (`theme`, class JSDoc); `HarnessPromptEvalPage` (`theme`,
  `variantFieldId`, `valueOf`, `onVariantInput`, class JSDoc); `IHarnessEvalsTheme`/
  `harnessEvalsTheme` (F5 missing `tableCell` doc), `IHarnessEvalResultsTheme`/
  `harnessEvalResultsTheme`, `IHarnessEvalRunTheme`/`harnessEvalRunTheme`,
  `IHarnessPromptEvalTheme`/`harnessPromptEvalTheme`; no evals README exists.
- Accessibility skill rerun results: `a11y_scanner.py src/ui/harness/evals` = 4 files, 11
  findings (8 serious / 3 moderate, fragment landmarks); global `src/ui` = 441 issues
  (9/322/110, = 430 B4 baseline + 11 B5 fragment findings); `contrast_checker.py` on the
  resolved harness pairs fails F1 (1.35:1), F2 (4.39:1) and F3 (3.88:1); boosters
  `fixing-accessibility`/`baseline-ui` static pass found F1-F4; visual verification
  `not visually verified`.
- Token report: implementer B5 line present (`not available`); reviewer token counts:
  `not available` (delegate harness exposes no token usage).
- Gates match the accepted environment baseline (3 baseline TS errors in `ng build`, 2
  accepted `tokens-css.test.ts` failures in Jest); standards greps, native grep, testid
  parity, removed-class grep and scope diff clean; five blocking findings with proofs at head
  (F1 dark primary contrast, F2 fail tone/neutral pill contrast, F3 active-row contrast, F4
  variant border colour/dark accent, F5 theme TSDoc).

VERDICT: CHANGES REQUESTED
STATUS: DONE
