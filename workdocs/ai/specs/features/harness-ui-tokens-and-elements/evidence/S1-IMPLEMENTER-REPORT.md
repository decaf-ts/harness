# S1 implementer report

## Implementer report — slice S1 (harness token layer)

### Precondition (AC 14)

Run at S1 start in the worktree, before any edit:

```
$ git log --oneline | grep -q '^11ac144' && echo ok-owner-commit
ok-owner-commit
$ git status --porcelain src/ui/harness/styles src/ui/agent/components/dsw-composer-shell \
    src/ui/agent/components/dsw-session-header src/ui/agent/components/dsw-settings-drawer \
    src/ui/agent/components/dsw-sidebar
(empty)
$ git ls-files --error-unmatch src/ui/harness/styles/variables.css
src/ui/harness/styles/variables.css
$ grep -c -- '--dcfh-' src/ui/harness/styles/tokens.css
0
$ grep -c -- '--dcf-harness-' src/ui/harness/styles/tokens.css
0
$ python3 -c "import re; s=open('src/ui/harness/styles/tokens.css').read(); print(len(set(re.findall(r'(--dcf-[a-zA-Z0-9_-]+)\s*:', s))))"
491
```

### What was built

- `src/ui/harness/styles/variables.css` — now the single harness entry: its first
  non-comment statements are the three imports (`@import url("@decaf-ts/for-angular/assets/main.no-core.scss");`,
  `@import url("@decaf-ts/for-angular/assets/theme/overrides/ionic.scss");`,
  `@import "./tokens.css";`); all 141 declarations of the 125 Table A for-angular names
  (in every block they appear) are replaced with `--<for-angular-name>: var(--dcf-harness-<slug>);`
  per Rule N1; the 213 Table C declarations are byte-identical to base `11ac144`. Header and
  the gen-ui / harness-alias block comments updated.
- `src/ui/harness/styles/tokens.css` — regenerated from `evidence/TOKEN-MAP.md` Tables A+B:
  all 491 `--dcf-*` declarations renamed to the 548 distinct `--dcf-harness-*` names
  (107 mapped non-formula names from 114 rows + 11 formula aliases + 431 Table B names,
  `--dcf-harness-font-mono` shared); resolved light values on `:root`, 245 explicit dark
  values on `.dcf-palette-dark` where the value differs; 11 formula tokens keep
  `color-mix`/`var()` over harness names; zero bare `--dcf-*` or `--dcfh-*` declarations;
  no `var(--dcf-*)` chains left; `--ao-window-zoom` kept as the external runtime variable
  with fallback `1`.
- `src/ui/harness/styles/README.md` — documents the single entry, the import layering,
  the `--dcf-harness-*` value catalogue and points at `TOKEN-MAP.md`.
- `src/frontend/angular.json` — `styles` is exactly
  `["src/tailwind.css", "../ui/harness/styles/variables.css", "src/global.scss", "src/theme/variables.scss"]`.
- `tests/unit/frontend/harness-ui/tokens-css.test.ts` — proves `[C1]`–`[C14]`, `[C25]`–`[C30]`
  (39 assertions incl. OKLCH WCAG computation, 14-pair contrast in both themes, Table A/B/C
  joins, git base check, compiled cascade order). The S2/S3/S4 test files
  (`native-elements`, `dsw-rename`, `standards`, `accessibility`) are out of this S1-only run
  and are left for their slices.

### Deviations and difficulties

- Environment repair (no source change): the worktree was missing the gitignored
  `plugins/*/lib` build outputs and its `node_modules/@decaf-ts/for-angular` symlink pointed to
  `decaf/for-angular/dist/lib` (whose nested `@decaf-ts/core@1.1.0` clashed with the harness
  copy `1.1.2`). Copied `plugins/*/lib` from the main checkout and repointed the symlink to
  `/home/demerson/development/pdm/harness/angular-lib` (as stated in the task notes). Nothing
  in the main checkout was modified; both paths are gitignored.
- No screenshots for S1: S1 changes the token layer only, not a screen; visual verification
  of the screens lands with the S2/S3 batches (BEFORE/AFTER per batch). `not visually verified`
  for S1 screens: check any screen in light and dark once S2 starts.
- `checks.md` S1 proof rows are already marked complete by the planner; S2/S3/S4 rows stay open.

### Flagged decisions

`DECISION FLAGGED FOR REVIEW: --dcf-harness-radius-md -> calc(0.625rem * 0.8) and --dcf-harness-radius-sm -> calc(0.625rem * 0.6) (first Table A row wins: the US-name-aligned mapping --dcf-radius-md -> --dcf-harness-radius-md, --dcf-radius-sm -> --dcf-harness-radius-sm) vs the conflicting Table A rows that map for-angular --radius-md -> calc(0.625rem * 0.6) and --radius-sm -> calc(0.625rem * 0.4) to the same harness names — Rule N1 makes --dcf-radius-md and --radius-md share the slug radius-md (same for sm), and the two rows disagree on the value; the name-aligned US value keeps tokens.css as the user-suggestion catalogue renamed under its own role names, and both for-angular names resolve to it through variables.css.`

`DECISION FLAGGED FOR REVIEW: --ao-window-zoom kept as an external runtime reference with fallback 1 inside --dcf-harness-size-titlebar-cluster-left and its derived tokens; the 7 --ao-code-* advisory comments dropped (provenance stays in TOKENS.md) — --ao-window-zoom is set by the desktop shell at runtime, not a design token, and TOKENS.md documents it as external.`

`DECISION FLAGGED FOR REVIEW: S1-only run creates only tests/unit/frontend/harness-ui/tokens-css.test.ts ([C1]-[C14], [C25]-[C30]) and records only the S1 row + checks of AC 44-46 that apply (contrast) vs writing all five test files — the S2/S3/S4 test files assert batches B1-B18 that are explicitly out of scope for this run and would stay red.`

`DECISION FLAGGED FOR REVIEW: --dcf-default-dynamic-font -> var(--dcf-harness-default-dynamic-font) while src/frontend/src/theme/variables.scss still declares Montserrat after the harness entry (previously flagged) — confirmed unchanged in S1; the app font stays Montserrat until that app file is allowed to change.`

Commit (slice S1, branch `spec/harness-ui-tokens-and-elements`): `DECAF-895 refactor(ui-harness): wire the harness token layer`.

### Files changed

- `src/ui/harness/styles/variables.css`
- `src/ui/harness/styles/tokens.css`
- `src/ui/harness/styles/README.md`
- `src/frontend/angular.json`
- `tests/unit/frontend/harness-ui/tokens-css.test.ts` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/S1-IMPLEMENTER-REPORT.md` (new)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/checks.md`

Documented symbols updated: `tokens.css` header comment, `variables.css` header comment and
gen-ui / harness view alias block comments, `README.md` sections.

### Gates

`npx tsc -p tsconfig.json --noEmit` -> exit 0 (3.057 s).

`(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 0,
`Application bundle generation complete. [9.229 seconds] - 2026-12-18T22:22:13.999Z`, warnings
only (two pre-existing NG8107 in `harness-prompt-eval.page.ts`, same as baseline).

`npx eslint tests/unit/frontend/harness-ui` -> exit 0.

`NODE_OPTIONS="--experimental-vm-modules" npx jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` -> exit 0, 39 passed, 0.424 s:

```
    ✓ registers exactly the harness entry in place of the for-angular entries (2 ms)
    ✓ compiles for-angular primaries, then harness tokens, then mapped overrides in order (1 ms)
    ✓ has the for-angular sheets first, then tokens.css, as the first non-comment statements
    ✓ covers all 125 Table A for-angular names with Rule N1 slugs and no literals (16 ms)
    ✓ tokens.css declares only --dcf-harness-* custom properties (19 ms)
    ✓ variables.css mapped Table A declarations reference no host tokens (5 ms)
    ✓ resolves the five named variables to the user-suggestion light values (1 ms)
    ✓ resolves the five named variables to the dark palette values
    ✓ uses no prefers-color-scheme rule in either harness stylesheet
    ✓ text-primary on background passes AA in both themes
    ✓ text-primary on card passes AA in both themes
    ✓ text-primary on popover passes AA in both themes
    ✓ text-primary on sidebar passes AA in both themes
    ✓ text-secondary on background passes AA in both themes
    ✓ text-secondary on card passes AA in both themes
    ✓ text-tertiary on background passes AA in both themes
    ✓ text-tertiary on card passes AA in both themes
    ✓ text-on-accent on primary passes AA in both themes
    ✓ text-on-danger on danger passes AA in both themes
    ✓ state-success-strong on background passes AA in both themes (1 ms)
    ✓ state-warning-strong on background passes AA in both themes
    ✓ state-danger-strong on background passes AA in both themes
    ✓ state-info-strong on background passes AA in both themes
    ✓ maps tertiary text to muted-foreground and disabled text to text-passive values
    ✓ keeps success and in-review colours out of light alias text values
    ✓ contains no @theme block in the harness stylesheets
    ✓ keeps the compiled .bg-primary-500 utility reading var(--dcf-color-primary (1 ms)
    ✓ maps --dcf-default-dynamic-font to the harness token while the app keeps Montserrat
    ✓ has zero changed lines in global.scss, tailwind.css and theme/variables.scss (12 ms)
    ✓ describes the layering, --dcf-harness-* catalogue and TOKEN-MAP.md
    ✓ verifies the owner commit, tracked variables.css and clean owner paths (20 ms)
    ✓ renames tokens.css to 548 distinct --dcf-harness-* names with no legacy declarations (9 ms)
    ✓ finds zero forbidden path references under src/ui and src/frontend/src (17 ms)
    ✓ declares only names referenced by variables.css or listed in Table B, and resolves all references (1 ms)
    ✓ matches the Table A + Table B union, light values on :root, no bare --dcf-* or --dcfh-* (21 ms)
    ✓ gives every referenced harness token a :root value and a dark resolution (8 ms)
    ✓ computes every pair from tokens.css harness values at least 4.5:1
    ✓ leaves Table C declarations identical to base 11ac144 without harness overrides (17 ms)
    ✓ maps every Table A declaration to the Rule N1 slug only (2 ms)
Test Suites: 1 passed, 1 total
Tests:       39 passed, 39 total
Time:        0.424 s
Ran all test suites matching tests/unit/frontend/harness-ui.
```

## Accessibility audit

| Batch | Skills run | Commands and results | Resolved violations | Triaged false positives |
| --- | --- | --- | --- | --- |
| S1 (token layer) | global `accessibility-audit`; boosters `fixing-accessibility`, `baseline-ui` (no HTML/template or motion changes in S1; reviewed for contrast and focus/reduced-motion preservation) | `python3 .../accessibility-audit/scripts/a11y_scanner.py src/ui/harness/styles --format text` -> 2 file entries, 6 issues (all `landmarks` category); `contrast_checker.py` on the 8 converted light/dark pairs (text-primary/secondary on background, on-accent on primary, on-danger on danger, both themes) -> AA Normal Text PASS for all (ratios 18.01/6.26/15.08/7.90 light, 16.25/7.14/13.15/5.15 dark); Jest `[C7]`/`[C29]` compute all 14 WCAG pairs from OKLCH values >= 4.5:1 in both themes | none (0 real Critical/Serious) | `src/ui/harness/styles/tokens.css:1` and `variables.css:1`: `landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav` are document-structure rules; the scanner treats the plain CSS stylesheets as HTML pages — not applicable to CSS token sheets |
