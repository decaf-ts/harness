## Implementer report — batch B3 (providers, runners, usage, integrations, plan table and recovery, 8 folders)

Scope of this run: batch B3 only — `harness/chat/harness-plan-table`, `harness/integrations`,
`harness/providers`, `harness/providers/harness-provider-manager`,
`harness/recovery/harness-recoverable-group`, `harness/recovery/harness-recovery-card`,
`harness/runners` and `harness/usage`, plus the selector/control migrations in the affected
e2e files and `harness-scoped-panel-contrast.spec.ts` and the new `b3-standards.test.ts`.
S1, B1 and B2 were not redone; `tokens.css`, `variables.css` and `angular.json` were not
touched.

### What was built (batch B3)

- **Page splits (S3 R2):** the five inline pages (`harness-integrations.page`,
  `harness-providers.page`, `harness-runners.page`, `harness-usage.page`,
  `harness-cost-attribution.page`) moved their inline `template:`/`styles:` into sibling
  `.html` + `.scss` (`:host` geometry only) and a folder `theme.ts`, and gained `@Dynamic()`;
  all kept their selectors, inputs/outputs, i18n keys and `data-testid` hooks. The usage
  folder uses one shared `theme.ts` with distinct slot names per page.
- **Native-element swaps (S2):**
  - buttons -> `ngx-decaf-button` (`[unstyled]`, `[className]`, `[ariaLabel]`/`[ariaPressed]`,
    `[disabled]`, `(clickEvent)`), data-testids on the library host, inner focusable
    `<button>` exposed to specs/e2e.
  - inputs -> `ngx-decaf-input`; textareas -> `ngx-decaf-text-area`; password fields ->
    `ngx-decaf-password-field` (`[showToggle]="false"` for secret settings); selects ->
    `ngx-decaf-select` with `[options]`/`[value]`/`(changeEvent)` and a real accessible name
    (`[placeholder]`/`[label]`); checkboxes -> `ngx-decaf-checkbox` (triggers use `[switcher]`
    with `HarnessInnerAriaDirective` for switch name/state); labels -> `ngx-decaf-label`;
    spend/budget/limit/breakdown bars -> `ngx-decaf-progress` with state palettes.
  - the native `<table>` remains in the five rich data tables (documented exceptions below);
    fieldset/legend groups became `role="group"` + `aria-labelledby` (the library fieldset is
    model-driven and exposes no content projection).
- **S3 standards conversion (same eight folders):** every `dcf-harness-*__*`/`--*`, `ct-`/
  `pe-`/`rcg-`/`hpm-`/`harness-ai-*`/`integrations__*`/`harness-providers__*` class hook,
  `is-*`/`is-on`/`is-warn`/`is-fail`/`is-active` state class and inline `[style.*]` binding
  was removed; state now rides on theme maps keyed by `data-state`/`data-*`, `aria-pressed`,
  `aria-current` or `data-slot`. Only the stable non-BEM root hook remains per folder
  (`dcf-harness-plan-table`, `dcf-harness-integrations-page`, `dcf-harness-providers-page`,
  `dcf-harness-provider-manager`, `dcf-harness-recoverable-group`,
  `dcf-harness-recovery-card`, `dcf-harness-runners-page`, `dcf-harness-usage-page`,
  `dcf-harness-cost-page`). Inline `styles:` maps (`cost-attribution` chart styles, meter
  fills, stacked columns) moved to Tailwind utilities and SVG attributes/classes; colors use
  palette utilities with `dark:` pairs.
- **Ids/ARIA:** authored ids replaced by `uid`-derived ids (`searchId`, `siteUrlId`, ...;
  provider settings `fieldId`/`hint`/`error` ids; sync-rule ids; catalog filter/routing ids);
  `HarnessInnerAriaDirective` mirrors the readonly flag of the edit-mode provider id and the
  switch `aria-label`/`aria-checked` onto inner controls; every `role=status`/`alert` region
  carries exactly one explicit `aria-live`; page titles are `h1` and section headings `h2`.
- **Specs/e2e:** all eight sibling specs migrated to `data-slot`/`data-testid`/role queries,
  inner library controls and combobox option selection; e2e files migrated for removed
  classes and library controls (listed under Deviations); `harness-scoped-panel-contrast.spec`
  now reads the `bindingsSubtitle` theme slot instead of the removed
  `.integrations__bindings-subtitle` rule.
- **Tests:** `tests/unit/frontend/harness-ui/b3-standards.test.ts` (6 tests: theme.ts presence,
  `@Dynamic()`/selector/`templateUrl`/`styleUrl` + files exist, zero BEM/state/legacy hooks/
  inline styles/unexpected native elements with the five table exceptions, data-testid count
  never below `11ac144` per folder, uid-derived ids, select names + single `aria-live`).

### Reference Map

- Targets: the eight B3 folders above; analog library usages: `src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.html:23`
  (`ngx-decaf-select` + `ngx-decaf-input` + `harnessInnerAria`),
  `src/ui/harness/projects/harness-scoped-integrations/harness-scoped-integrations.component.html:96`
  (`ngx-decaf-checkbox`), `src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts:40`
  (inner-control ARIA bridge), `src/ui/harness/usage/harness-cost-attribution.page.html:214`
  (`ngx-decaf-progress`), `src/ui/harness/chat/harness-plan-table/harness-plan-table.component.html:8`
  (native table exception).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-label`, `ngx-decaf-input`,
  `ngx-decaf-text-area`, `ngx-decaf-password-field`, `ngx-decaf-checkbox` (incl. `switcher`),
  `ngx-decaf-select`, `ngx-decaf-progress`, `DcfTranslatePipe`, `@Dynamic()`, plus the existing
  scoped credentials/integrations panels and provider manager.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities (`gray-*`, `primary-*`, `success-*`, `warning-*`, `error-*`, `white`) with `dark:`
  pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` R1–R10, `evidence/ELEMENTS.md` §2 rules, AGENTS.md
  Frontend rules (library first, `dcf-` prefix, `styleUrl` only, no `style` attributes, no BEM).
- Gaps recorded (no library edits made): `ngx-decaf-input` `[readonly]` renders static text
  instead of an input (used `HarnessInnerAriaDirective` to set the native `readonly` attr on
  the edit-mode id field); `ngx-decaf-select` renders a div combobox without native
  `name`/`options` (dynamic settings selects track values in a signal map and `saveSettings`
  reads that map while FormData covers native inputs/checkbox); `ngx-decaf-checkbox` has no
  aria-label input (used `HarnessInnerAriaDirective`); `ngx-decaf-table` is model/i18n driven
  and `ngx-decaf-fieldset` is model driven without content projection.

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: five native <table> elements kept native vs converting to ngx-decaf-table — the plan table (per-step state pills), integration status/field mapping tables (fixed i18n columns), provider model catalog (7-column model metadata), usage ledger (11 columns) and cost attribution table (8 columns, grouped rows) do not fit the model-driven DcfListComponent column/i18n shape without data-shape work; ELEMENTS.md rule says flag when the data shape does not fit; all keep <caption class="sr-only">, th scope and existing testids.`

`DECISION FLAGGED FOR REVIEW: fieldset/legend groups replaced by role="group" + aria-labelledby vs ngx-decaf-fieldset — the library fieldset component extends DcfFormDirective and is model-driven with no content projection, so it cannot wrap the plain reactive-form fields; semantic role=group keeps the grouping accessible without a native fieldset element.`

`DECISION FLAGGED FOR REVIEW: provider settings select values tracked in a signal map (settingValue/setSettingValue) and read by saveSettings vs relying on native FormData for the select — ngx-decaf-select is a div combobox with no native named control; text/number/secret/boolean fields still submit through FormData.`

`DECISION FLAGGED FOR REVIEW: cost-attribution stacked chart rendered as SVG <rect> elements with theme color classes and offset percentages computed in stackedDays vs flex divs with [style.height.%]/[style.background] — removes every [style.*] binding while keeping the per-day columns, testids and legend colors in light/dark.`

`DECISION FLAGGED FOR REVIEW: provider-manager edit-mode id keeps the library input and gets native readonly through HarnessInnerAriaDirective vs using the library [readonly] input — the library readonly branch renders static text instead of an input and would break the form contract and specs/e2e; this keeps the input present and read-only.`

`DECISION FLAGGED FOR REVIEW: e2e files and src/ui/harness/projects/harness-scoped-panel-contrast.spec.ts updated outside B3 unit folders — required because removed class hooks/controls are asserted there: tests/e2e/phase2-screens-set2.e2e.ts (providers filters -> combobox options, runners readiness .harness-ai-* -> [data-slot], usage .ct-* -> [data-slot]/testid, runners button clicks -> inner button), tests/e2e/saa-4390-recovery-card.e2e.ts (.rcg-*/li.rc-row/.rc-row__error -> testid/data-slot, action clicks -> inner button), tests/e2e/saa-4439-providers.e2e.ts (inputs/textarea/credentials -> inner controls, default-model select -> combobox options, .hpm__*/.harness-providers__table -> data-slot/testid), tests/e2e/saa-4622-first-open-flow.e2e.ts (manager title/field errors -> data-slot, provider form inputs/select/save -> inner controls/combobox), tests/e2e/workspace-bindings.e2e.ts (.integrations__topbar/.integrations__pill/.integrations__chip -> data-slot, scope button inner button), and harness-scoped-panel-contrast.spec.ts (reads integrations/theme.ts bindingsSubtitle slot instead of the removed .integrations__bindings-subtitle rule).`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0 (2.795 s).
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline TS errors (8.538 s): `src/app/components/main/main.component.html:22`
  TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344,
  `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322;
  no new error from B3.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand`
  -> 1 failed suite / 3 passed, 2 failed / 54 passed / 56 total (1.089 s): the only failures are
  `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`, expected
  baseline); `b3-standards.test.ts` 6/6 passed and `b2-standards.test.ts` passed.
- `./node_modules/.bin/eslint <changed TS/spec/e2e files>` -> exit 0, 0 problems.
- `./node_modules/.bin/tsc -p src/frontend/tsconfig.spec.json --noEmit` filtered to the B3
  specs and the contrast spec -> 0 errors in touched files (baseline shell spec errors remain).
- Standards greps (BEM/state/legacy prefixes/inline styles/templates/sidebar style bindings)
  over the eight folders -> 0 matches; b3-standards.test.ts proves the same.

### Accessibility audit

See the B3 row appended to `## Accessibility audit` in `REPORT.md`: global skill
`accessibility-audit` scanner per B3 folder (`a11y_scanner.py <folder> --format text`) plus
`contrast_checker.py` on the changed palette pairs, and booster reviews
(`fixing-accessibility`, `baseline-ui`; no motion changes). Zero unresolved real
Critical/Serious findings: 10 `aria-live-missing` findings in provider-manager resolved by
placing one explicit `aria-live` on the same element as `role=alert`/`role=status`; page
titles promoted to `h1` (providers, runners, usage) and section headings to `h2` (providers
cards/catalog/routing, runners flow/test, usage widgets); remaining findings triaged as
fragment landmark checks (`landmark-no-main`, `landmark-no-skip-link`, `landmark-no-nav`) and
fragment `heading-missing-h1` in plan-table/recovery-card/provider-manager embedded in the
app shell/providers page.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (3
accepted baseline TS errors). Owner must check in the running app, light and dark, wide and
390 px: `/providers` (budget chip, provider cards, spend meters, settings disclosures,
catalog filters/table, routing form with checkbox triggers and provider manager), `/runners`
(routing flow, cards, register/assign controls, readiness panel), `/usage` (usage table and
cost attribution tiles, SVG spend chart, breakdown bars, stacked chart, drilldown, budget and
provider limit bars, export buttons), `/integrations` (provider sidebar search/list, bindings
scope selects, connection/sync cards, switches, mapping tables, recent sync), plus the
Recoverable group + recovery card in the Sessions/chat shell and the plan table in chat.

### Files changed

- `src/ui/harness/chat/harness-plan-table/{README.md,harness-plan-table.component.html,theme.ts}`
- `src/ui/harness/integrations/{harness-integrations.page.ts,harness-integrations.page.html,harness-integrations.page.scss,theme.ts,harness-integrations.page.spec.ts}`
- `src/ui/harness/providers/{harness-providers.page.ts,harness-providers.page.html,harness-providers.page.scss,theme.ts,harness-providers.page.spec.ts,harness-provider-manager/harness-provider-manager.component.ts,harness-provider-manager/harness-provider-manager.component.html,harness-provider-manager/theme.ts,harness-provider-manager/harness-provider-manager.component.spec.ts,harness-provider-manager/README.md}`
- `src/ui/harness/recovery/harness-recoverable-group/{README.md,harness-recoverable-group.component.html,harness-recoverable-group.component.ts,theme.ts,harness-recoverable-group.component.spec.ts}`
- `src/ui/harness/recovery/harness-recovery-card/{README.md,harness-recovery-card.component.html,harness-recovery-card.component.ts,theme.ts,harness-recovery-card.component.spec.ts}`
- `src/ui/harness/runners/{harness-runners.page.ts,harness-runners.page.html,harness-runners.page.scss,theme.ts,harness-runners.page.spec.ts}`
- `src/ui/harness/usage/{harness-usage.page.ts,harness-usage.page.html,harness-usage.page.scss,harness-cost-attribution.page.ts,harness-cost-attribution.page.html,harness-cost-attribution.page.scss,theme.ts,harness-usage.page.spec.ts}`
- `src/ui/harness/projects/harness-scoped-panel-contrast.spec.ts` (selector/theme-slot migration)
- `tests/unit/frontend/harness-ui/b3-standards.test.ts` (new)
- `tests/e2e/{phase2-screens-set2,saa-4390-recovery-card,saa-4439-providers,saa-4622-first-open-flow,workspace-bindings}.e2e.ts` (selector/control migration)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B3-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `HarnessPlanTableComponent` theme docs, `HarnessIntegrationsPage`
(uid ids `searchId`/field ids/project-workspace select ids, `projectOptions`,
`workspaceOptions`, `searchTerm`, `selectProject(value)`, `selectWorkspace(value)`,
`onSearch`, `valueOf`, `ruleId`, JSDoc), `HarnessProvidersPage` (theme, uid-derived control
ids, `valueOf`, `settingsGroupId`, `settingOptions`, `settingValue`, `setSettingValue`,
`spendPalette`, `modelSelectOptions`, `catalogProviderOptions`, `catalogTagSelectOptions`,
`onCatalogProviderFilter(value)`, `onCatalogTagFilter(value)`, `onSelectChange(target, value)`,
`onFallbackInput`, `onCapInput`, `saveSettings`, JSDoc), `HarnessProviderManagerComponent`
(`describedBy`, `fieldErrorId`, `valueOf`, `defaultModelOptions`, `modelOptions`, JSDoc),
`HarnessRecoverableGroupComponent` (button/accessibility JSDoc), `HarnessRecoveryCardComponent`
(button/accessibility JSDoc), `HarnessRunnersPage` (theme, JSDoc), `HarnessUsagePage` (theme,
JSDoc), `HarnessCostAttributionPage` (theme, `budgetPalette`, `limitPalette`, `STACK_COLORS`
class palette, `StackSegment.offsetPct`, `stackedDays`, JSDoc), and every B3 `theme.ts`
interface/const doc and updated README contract tables/gotchas.

### Tokens

- implementer B3: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
