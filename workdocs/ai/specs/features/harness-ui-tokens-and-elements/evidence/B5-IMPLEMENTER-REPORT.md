# Implementer report — batch B5 (evals pages, 4 pages, 1 folder)

Scope of this run: batch B5 only — `src/ui/harness/evals` (`harness-evals.page`,
`harness-eval-results.page`, `harness-eval-run.page`, `harness-prompt-eval.page`), its four
sibling specs, the selector/control migrations in `tests/e2e/phase2-screens-set2.e2e.ts`, and the
new `tests/unit/frontend/harness-ui/b5-standards.test.ts`. S1 and B1–B4 were not redone;
`tokens.css`, `variables.css` and `angular.json` were not touched.

### What was built (batch B5)

- **Page splits (S3 R2):** the four inline pages moved their `template:`/`styles:` into sibling
  `.html` + `.scss` (`:host` geometry only) and the shared folder `src/ui/harness/evals/theme.ts`
  (four themes with distinct slot names: `IHarnessEvalsTheme`, `IHarnessEvalResultsTheme`,
  `IHarnessEvalRunTheme`, `IHarnessPromptEvalTheme`), and gained `@Dynamic()`; all selectors,
  inputs/outputs, i18n keys and `data-testid` hooks were preserved (base `11ac144` count 68,
  current 68).
- **Native-element swaps (S2):**
  - 15 buttons -> `ngx-decaf-button` (`[unstyled]`, `[className]`, `[ariaPressed]`,
    `[disabled]`, `(clickEvent)`): suite items, tabs, export/promote, run actions, case rows,
    prompt actions, model chips and add-variant. List buttons are wrapped in `role="listitem"`
    containers and card/button states ride on `data-state` plus `className`.
  - evals search -> `ngx-decaf-input` with a linked sr-only `ngx-decaf-label` (`searchId`) and
    `(inputEvent)`.
  - prompt variant editors -> `ngx-decaf-text-area` (`[rows]`, `[for]`, `(inputEvent)`) with a
    linked sr-only `ngx-decaf-label` per variant (`variantFieldId(variant.id)`); the old
    `[attr.aria-label]` on the host would not have reached the inner textarea.
  - six native `<table>` elements (suite definition/recent runs, comparison/failing cases, run
    trace, prompt comparison) stay native with `th scope`, sr-only captions and `data-slot` hooks
    (flagged decision below).
- **S3 standards conversion (same folder):** every `ev-*`/`rs-*`/`er-*`/`pe-*` class hook,
  `__`/`--` BEM hook and `is-*` state class was removed; all 1,306 inline CSS lines moved to
  Tailwind utilities in `theme.ts` with palette colours and `dark:` pairs (`.dcf-palette-dark`
  only). Only the four stable non-BEM root hooks remain (`dcf-harness-evals-page`,
  `dcf-harness-eval-results-page`, `dcf-harness-eval-run-page`,
  `dcf-harness-prompt-eval-page`). Runtime-only bar geometry (`height`/`width` percentages) moved
  to `[ngStyle]` object bindings; every `[style.*]` binding and `style=` attribute is gone.
  State uses theme-map tone slots selected by `data-state`, `aria-selected`/`aria-current`/
  `aria-pressed`, and `data-slot` hooks for e2e contracts.
- **Ids/ARIA:** uid-derived ids (`searchId`, `variantFieldId`) replace nothing fixed in templates;
  `HarnessInnerAriaDirective` puts `role="tab"`/`aria-selected` on tab inner buttons and
  `aria-current` on the active case inner button; every `role=status`/`role=alert` region carries
  exactly one explicit `aria-live`; card titles are `h2`, run panel heads `h3`; all six native
  tables gained sr-only `<caption>` text.
- **Specs/e2e:** the four specs now query inner `button`/`input`/`textarea` controls, assert
  `data-state`/`aria-current`/`aria-pressed`/`aria-selected` and `data-slot="trend-column"`, and
  use the inner library button for clicks; `tests/e2e/phase2-screens-set2.e2e.ts` migrated the
  SAA-4225/4242/4255 class selectors to `data-slot`/`data-state`/inner-button selectors while
  keeping the contrast, scroll-region, active-case and axe claims.
- **Tests:** `tests/unit/frontend/harness-ui/b5-standards.test.ts` (6 tests: theme.ts presence,
  `@Dynamic()`/selector/`templateUrl`/`styleUrl` + files exist, zero BEM/state/legacy hooks/
  inline styles/unexpected native elements with the six documented table lines, data-testid
  count never below `11ac144`, uid-derived ids, select names + single `aria-live`).

### Reference Map

- Targets: `src/ui/harness/evals/{theme.ts,harness-evals.page.*,harness-eval-results.page.*,harness-eval-run.page.*,harness-prompt-eval.page.*}`.
- Analogs: `src/ui/harness/studio/harness-agent-hierarchy.page.html:81` (`ngx-decaf-button`
  `[unstyled]`/`[className]`/`(clickEvent)`), `:90`/`:109` (toolbar primary/secondary buttons),
  `src/ui/harness/studio/harness-agentic-run.page.html:51,55` (`ngx-decaf-label` +
  `ngx-decaf-text-area`), `src/ui/harness/studio/harness-agent-test-bench/harness-agent-test-bench.component.html:31,36`
  (sr-only `ngx-decaf-label` + `ngx-decaf-input`), `src/ui/harness/studio/theme.ts:13`
  (button class slots), `src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts:37`
  (`[harnessInnerAria]` inner-control ARIA bridge).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-text-area`,
  `ngx-decaf-label`, `DcfTranslatePipe`, `Dynamic`, `NgStyle`, `HarnessInnerAriaDirective`.
- Library source read (read-only): `/home/demerson/development/pdm/decaf/for-angular/src/lib/components/button/button.component.ts:44,197,289`
  (`DcfButtonComponent`, `ariaPressed`, host-click delegation), form-field/label/input/textarea
  templates for the `[for]`/`id` and `(inputEvent)` contract.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities (`gray-*`, `white`, `primary-*`, `success-*`, `warning-*`, `error-*`) with `dark:`
  pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` §5 R1–R10, `evidence/ELEMENTS.md` §2 rules, AGENTS.md
  Frontend rules (library first, `dcf-` prefix, `styleUrl` only, no `style` attributes, no BEM).
- Gaps recorded (no library edits made): `ngx-decaf-input`/`ngx-decaf-text-area` do not forward
  `aria-label` from the host, so accessible names come from linked sr-only `ngx-decaf-label`s;
  `ngx-decaf-button` does not forward `role`/`aria-current`/`aria-selected`, handled by
  `HarnessInnerAriaDirective`; `ngx-decaf-table` is model-driven and does not fit the six rich
  eval tables.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: six native <table> elements kept native vs converting to ngx-decaf-table — the suite definition key/value table, recent-runs grid, comparison and failing-case tables, run trace and prompt comparison matrix have rich per-cell state tones/grouped columns that do not fit the model-driven DcfListComponent column/i18n shape without data-shape work; ELEMENTS.md says flag when the data shape does not fit; all keep th scope, sr-only captions and their data-testid hooks.`

`DECISION FLAGGED FOR REVIEW: runtime chart/distribution/progress bar geometry uses [ngStyle] object bindings vs [style.*] bindings — trend height, distribution width and run progress fill come from computed runtime percentages and cannot be numeric static utilities; the change removes every [style.*] binding and style attribute (grep clean) while keeping geometry in Angular's style API.`

`DECISION FLAGGED FOR REVIEW: tests/e2e/phase2-screens-set2.e2e.ts updated outside the B5 folder — required because removed class hooks and library control internals are asserted by the SAA-4225/4242/4255 blocks; selectors now target data-slot/data-state/inner buttons while preserving the AA contrast, scroll-region, active-case and axe claims.`

`DECISION FLAGGED FOR REVIEW: search and variant fields use [value] + (inputEvent) with a valueOf helper and linked sr-only ngx-decaf-label vs native [attr.aria-label]/native input events — library fields expose value-event details and do not forward host aria-label; onChange/onVariantInput signatures widened to unknown and documented.`

`DECISION FLAGGED FOR REVIEW: card titles promoted to h2 and run panel heads to h3, and six sr-only table captions added vs leaving scanner heading-skipped/table-no-caption findings triaged — these were real moderate WCAG structural findings; headings now run h1 -> h2 -> h3 and every native table has an accessible caption.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0.
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline TS errors (`grep -c ERROR` = 3): `src/app/components/main/main.component.html:22`
  TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344,
  `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322;
  0 new errors from B5.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> 1 failed suite / 5 passed, 2 failed / 66 passed / 68 total (1.291 s); the only failures are
  `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`, expected
  baseline); `b5-standards.test.ts` 6/6 passed, `b1`–`b4` standards tests passed.
- `./node_modules/.bin/eslint <changed TS, spec and e2e files>` -> exit 0.
- `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.spec.json --noEmit)` filtered to
  evals specs and `phase2-screens-set2.e2e.ts` -> 0 errors in touched files.
- Standards greps (BEM/state/legacy prefixes/inline styles/templates/style bindings/non-ngx-decaf
  selectors/hex-rgb-oklch/prefers-color-scheme) over `src/ui/harness/evals` -> 0 matches;
  `b5-standards.test.ts` proves the same; data-testid count `11ac144` 68 = current 68.
- Accessibility scanner over `src/ui/harness/evals --format json` -> 4 files, 11 findings
  (8 serious / 3 moderate: 4 `landmark-no-main`, 4 `landmark-no-skip-link`, 3 `landmark-no-nav`),
  all fragment-level triaged; 4 `heading-skipped` and 6 `table-no-caption` findings resolved
  before closing; `contrast_checker.py` -> AA Normal Text PASS for all representative pairs
  (#ffffff/#5b2ecc 7.76, #7b1010/#ffffff 10.92, #ef766a/#111827 6.31, #6b7280/#ffffff 4.83,
  #9ca3af/#030712 7.93, #006a5a/#ffffff 6.54, #78d3bf/#111827 10.03, #8f5a0d/#ffffff 5.78,
  #ffc178/#111827 11.11).

### Accessibility audit

See the B5 row appended to `## Accessibility audit` in `REPORT.md`: global skill
`accessibility-audit` scanner (`a11y_scanner.py src/ui/harness/evals --format json`) and
`contrast_checker.py` on the representative palette pairs, plus booster static review
(`fixing-accessibility`, `baseline-ui`; no motion changes). Zero unresolved real
Critical/Serious findings; remaining findings are fragment landmark checks on route views
rendered inside the app shell.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (3
accepted baseline TS errors). Owner must check in the running app, light and dark, wide and
390 px: `/evals` and `/evals/:suiteId` (suite rail search, suite items, gate pills, tiles,
definition/recent runs tables, tabs), `/evals/runs/:runId` (case rail pass/fail discs, progress
bar, trace panels, grader rows, trace table), `/evals/runs/:runId/results` (tiles, comparison
table, trend/distribution charts, failing cases) and `/evals/prompt` (variants editors, model
chips, comparison matrix, case detail/diff/regressions). Pair the screenshots with the same
routes at base for BEFORE/AFTER comparison.

### Files changed

- `src/ui/harness/evals/theme.ts` (new)
- `src/ui/harness/evals/harness-evals.page.ts`
- `src/ui/harness/evals/harness-evals.page.html` (new)
- `src/ui/harness/evals/harness-evals.page.scss` (new)
- `src/ui/harness/evals/harness-evals.page.spec.ts`
- `src/ui/harness/evals/harness-eval-results.page.ts`
- `src/ui/harness/evals/harness-eval-results.page.html` (new)
- `src/ui/harness/evals/harness-eval-results.page.scss` (new)
- `src/ui/harness/evals/harness-eval-results.page.spec.ts`
- `src/ui/harness/evals/harness-eval-run.page.ts`
- `src/ui/harness/evals/harness-eval-run.page.html` (new)
- `src/ui/harness/evals/harness-eval-run.page.scss` (new)
- `src/ui/harness/evals/harness-eval-run.page.spec.ts`
- `src/ui/harness/evals/harness-prompt-eval.page.ts`
- `src/ui/harness/evals/harness-prompt-eval.page.html` (new)
- `src/ui/harness/evals/harness-prompt-eval.page.scss` (new)
- `src/ui/harness/evals/harness-prompt-eval.page.spec.ts`
- `tests/unit/frontend/harness-ui/b5-standards.test.ts` (new)
- `tests/e2e/phase2-screens-set2.e2e.ts` (selector/control migration)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B5-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `HarnessEvalsPage` (`searchId`, `gateClass`, `valueOf`,
`onSearch(value)`, class/theme JSDoc), `HarnessEvalResultsPage` (`gateTone`, `passTone`,
`passState`, `deltaTone`, `barTone`, `statusTone`, `statusState`, class/theme JSDoc),
`HarnessEvalRunPage` (class/theme JSDoc), `HarnessPromptEvalPage` (`variantFieldId`, `valueOf`,
`onVariantInput(id, value)`, class/theme JSDoc), and the four theme interfaces/consts
(`IHarnessEvalsTheme`/`harnessEvalsTheme`, `IHarnessEvalResultsTheme`/`harnessEvalResultsTheme`,
`IHarnessEvalRunTheme`/`harnessEvalRunTheme`,
`IHarnessPromptEvalTheme`/`harnessPromptEvalTheme`).

Commit: one batch commit `DECAF-895 refactor(ui-harness): batch B5 native elements and standards`.

### Tokens

- implementer B5: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
