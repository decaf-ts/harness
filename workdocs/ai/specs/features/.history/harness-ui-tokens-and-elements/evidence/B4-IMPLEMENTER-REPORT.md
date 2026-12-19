# Implementer report — batch B4 (studio pages + 3 subcomponents, 4 folders)

Scope of this run: batch B4 only — `harness/studio` (`harness-agent-hierarchy.page`,
`harness-agentic-run.page`), `harness/studio/harness-agent-editor`,
`harness/studio/harness-agent-library`, `harness/studio/harness-agent-test-bench`, their specs
and the selector/control migrations in the affected e2e files, plus the new
`tests/unit/frontend/harness-ui/b4-standards.test.ts`. S1 and B1–B3 were not redone;
`tokens.css`, `variables.css` and `angular.json` were not touched.

### What was built (batch B4)

- **Page splits (S3 R2):** `harness-agent-hierarchy.page` and `harness-agentic-run.page` moved
  their inline `template:`/`styles:` into sibling `.html` + `.scss` (host geometry only) and the
  new shared folder `src/ui/harness/studio/theme.ts` (two themes with distinct slot names,
  `IHarnessHierarchyTheme` / `IHarnessAgenticTheme`), and gained `@Dynamic()`; all selectors,
  inputs/outputs, i18n keys and `data-testid` hooks were preserved. Dead CSS rules with no
  elements (`harness-hierarchy__tree`, `__node*`, `__graph-hint` duplicates) were dropped.
- **Native-element swaps (S2):**
  - hierarchy page: 11 native `input`s, 3 `textarea`s, 4 selects and 22 buttons (incl. icon-only
    reorder buttons and list-item buttons) became `ngx-decaf-button`, `ngx-decaf-input`,
    `ngx-decaf-text-area`, `ngx-decaf-select`, `ngx-decaf-label`; the run action stays a native
    `<a routerLink>` with button classes.
  - agentic page: orchestrator select -> `ngx-decaf-select`, request textarea ->
    `ngx-decaf-text-area`, run/stop/tree-node buttons -> `ngx-decaf-button`.
  - editor: 8 inputs -> `ngx-decaf-input`, 2 textareas -> `ngx-decaf-text-area`, buttons ->
    `ngx-decaf-button`, labels -> `ngx-decaf-label` linked by uid-derived `fieldId`.
  - library: header action -> `ngx-decaf-button`, card rows -> `ngx-decaf-button` with
    `[ariaPressed]`, search -> `ngx-decaf-input` with an `sr-only` `ngx-decaf-label` (uid
    `searchId`) and `data-slot` hooks (`search`, `avatar`, `card-name`, `bench`); the per-card
    publish badge exposes `data-state="published|draft"`.
  - test bench: prompt -> `ngx-decaf-input` with a `sr-only` `ngx-decaf-label` (uid `promptId`),
    run -> `ngx-decaf-button`; error carries one explicit `aria-live="assertive"`.
  - native exceptions retained: semantic `<a routerLink>`, `<form>`, `<svg>`/`<path>`, headings
    and lists; no `<table>`, `<img>`, `<fieldset>` or `<option>` remained in B4.
- **S3 standards conversion (same four folders):** every `dcf-harness-agent-*__*`/`--*`,
  `harness-hierarchy__*` and `harness-agentic__*` BEM hook, `is-*`/`has-*` state class and
  `[style.*]` binding was removed; state now rides on complete theme slots selected by
  `data-state`/`data-status`/`data-role`, `aria-current` (via `HarnessInnerAriaDirective` on the
  inner button), `aria-selected`/`aria-pressed`. Only one stable non-BEM root hook remains per
  folder (`dcf-harness-agent-hierarchy`, `dcf-harness-agentic-run`,
  `dcf-harness-agent-editor`, `dcf-harness-agent-library`, `dcf-harness-agent-test-bench`).
  Every colour utility comes from the Tailwind palette with its `dark:` counterpart; dark mode
  uses `.dcf-palette-dark` only; the old `body[data-ds-dark-theme]` host CSS variables were
  removed.
- **Ids/ARIA:** authored fixed ids (`hierarchy-edit-graph-hint`, `hierarchy-graph-hint`) and
  unlabelled fields were replaced by uid-derived ids (`headingId`, `editGraphHintId`,
  `graphHintId`, `fieldId(...)`, `searchId`, `promptId`); every input/textarea/select has a
  visible or `sr-only` label or a translated `[placeholder]` accessible name; every
  `role=status`/`role=alert` region carries exactly one explicit `aria-live` on the same line.
- **Specs/e2e:** the hierarchy, agentic, test-bench specs now target inner library controls
  (`button`/`input`/`textarea`), `data-slot`/`data-state` selectors and theme slots; the
  hierarchy contrast/scroll specs assert palette theme slots and the host SCSS rule with the same
  AA/scroll claims. E2E files migrated for removed classes/controls: `p9v-ui-live-studio.e2e.ts`
  (inner input/textarea fills, publish `data-state`, combobox hierarchy root),
  `p9v-ui-live-p9a-redesign.e2e.ts` (`data-slot` search/avatar/card-name/bench, inner input),
  `phase2-r1-r3-controls.e2e.ts` (inner input/textarea fills) and
  `studio-hierarchy-builder.e2e.ts` (combobox option selection, inner input/textarea, inner run
  button).
- **Tests:** `tests/unit/frontend/harness-ui/b4-standards.test.ts` (6 tests: theme.ts presence,
  `@Dynamic()`/selector/`templateUrl`/`styleUrl` + files exist, zero BEM/state/legacy hooks/
  inline styles/unexpected native elements, data-testid count never below `11ac144`, uid-derived
  ids, select names + single `aria-live`).

### Reference Map

- Targets: the four B4 folders above (`src/ui/harness/studio/**`).
- Analogs: `src/ui/harness/providers/harness-providers.page.html:32` (`ngx-decaf-button`
  `[unstyled]` + `[className]` + `(clickEvent)`), `:178` (`ngx-decaf-select` `[options]`/
  `[value]`/`(changeEvent)` + `[placeholder]`), `:220` (`ngx-decaf-input` `[value]`/`(inputEvent)`),
  `src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.html:176`
  (`ngx-decaf-text-area`), `src/ui/harness/recovery/harness-recovery-card/harness-recovery-card.component.html:124`
  (dynamic button testids), `src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.html:8,23`
  (input + select), `src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts:29,37,42`
  (`[harnessInnerAria]` inner-control ARIA bridge).
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-text-area`,
  `ngx-decaf-select`, `ngx-decaf-label`, `DcfTranslatePipe`, `Dynamic`, `NgStyle`,
  `HarnessInnerAriaDirective`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities (`gray-*`, `white`, `primary-*`, `success-*`, `warning-*`, `error-*`) with `dark:`
  pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` R1–R10, `evidence/ELEMENTS.md` §2 rules, AGENTS.md
  Frontend rules (library first, `dcf-` prefix, `styleUrl` only, no `style` attributes, no BEM).
- Gaps recorded (no library edits made): `ngx-decaf-input`/`ngx-decaf-text-area` render no
  `aria-label` forwarding; inputs are named by linked `ngx-decaf-label` and selects by
  `[placeholder]`; `NgStyle` is used for runtime graph coordinates (see flagged decision).

### Deviations and flagged decisions

`DECISION FLAGGED FOR REVIEW: runtime graph node/canvas geometry (and agentic tree indentation) uses [ngStyle] object bindings vs [style.*] bindings — node x/y/width/height come from layoutAgentHierarchy* and cannot be expressed as static Tailwind utilities; the change removes every [style.*] binding and style attribute (grep clean) while keeping positioning in Angular's style API; no visual rule lives inline.`

`DECISION FLAGGED FOR REVIEW: hierarchy/agentic template-driven ngModel forms replaced by [value] + (inputEvent)/(changeEvent) with valueOf/numberOf helpers vs keeping FormsModule ngModel — library fields expose value models and events; the add-parent root option label uses TranslateService.instant for the translated root fallback while dynamic agent names stay untranslatable.`

`DECISION FLAGGED FOR REVIEW: hierarchy/agentic/add-child selects use [options] arrays with [translatable]="false" and [placeholder] as accessible name vs external ngx-decaf-label [for] pointing at the combobox — matches approved B2/B3 select pattern; labels remain visible above each control.`

`DECISION FLAGGED FOR REVIEW: component specs (inner-button/input selectors, theme-slot contrast/scroll assertions) and 4 e2e files updated outside B4 units — required because removed class hooks and control internals are asserted there: tests/e2e/p9v-ui-live-studio.e2e.ts, p9v-ui-live-p9a-redesign.e2e.ts, phase2-r1-r3-controls.e2e.ts, studio-hierarchy-builder.e2e.ts; the claim set (disabled rules, value fills, publish state, combobox choice, AA contrast, scrollability) is preserved.`

`DECISION FLAGGED FOR REVIEW: editor/test-bench headings remain h2 (form/panel title inside the library page h1) and the scanner fragment landmark/heading findings are triaged vs promoting component headings to h1 — the components are embedded fragments in the app shell/studio screen; promoting them would create multiple h1s on the composed page.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0 (2.848 s).
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline TS errors (`grep -c ERROR` = 3): `src/app/components/main/main.component.html:22`
  TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344,
  `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322;
  0 new errors from B4.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> 1 failed suite / 4 passed, 2 failed / 60 passed / 62 total (1.273 s); the only failures are
  `tokens-css.test.ts` `[C1]`/`[C10]` (`ENOENT .../dist/client2/browser/styles.css`, expected
  baseline); `b4-standards.test.ts` 6/6 passed, `b3-standards.test.ts` passed.
- `./node_modules/.bin/eslint <changed/new TS, spec and e2e files>` -> exit 0.
- `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.spec.json --noEmit)` filtered to
  studio specs -> 0 errors in touched files.
- Standards greps (BEM/state/legacy prefixes/inline styles/templates/non-ngx-decaf selectors)
  over the four B4 folders -> 0 matches; `b4-standards.test.ts` proves the same.
- Accessibility scanner over `src/ui/harness/studio --format json` -> 5 files, 15 findings
  (12 serious / 3 moderate: 5 `landmark-no-main`, 5 `landmark-no-skip-link`, 2
  `heading-missing-h1`, 3 `landmark-no-nav`), all fragment-level triaged; 12 earlier
  `aria-live-missing` resolved by placing `aria-live` on the same element line as role;
  `contrast_checker.py` -> AA Normal Text PASS for the 6 representative pairs
  (#ffffff/#5b2ecc 7.76, #dc2626/#ffffff 4.83, #f87171/#111827 6.41, #6b7280/#ffffff 4.83,
  #9ca3af/#030712 7.93, #15803d/#f0fdf4 4.79).

### Accessibility audit

See the B4 row appended to `## Accessibility audit` in `REPORT.md`: global skill
`accessibility-audit` scanner (`a11y_scanner.py src/ui/harness/studio --format json`) and
`contrast_checker.py` on the representative palette pairs, plus booster static review
(`fixing-accessibility`, `baseline-ui`; no motion changes). Zero unresolved real
Critical/Serious findings; remaining findings are fragment landmark/heading checks on
components/route views rendered inside the app shell.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (3
accepted baseline TS errors). Owner must check in the running app, light and dark, wide and
390 px: `/studio/agents` (search, agent cards, editor fields, test bench, publish badge),
`/studio/hierarchy` (list, create/edit metadata forms, graph canvas with dotted scroll region,
node detail/editor, resolved graph, confirm panels), and `/studio/team-run` (orchestrator/request
controls, status chip, delegation tree, transcript, run/stop buttons).

### Files changed

- `src/ui/harness/studio/{theme.ts,harness-agent-hierarchy.page.ts,harness-agent-hierarchy.page.html,harness-agent-hierarchy.page.scss,harness-agent-hierarchy.page.spec.ts,harness-agentic-run.page.ts,harness-agentic-run.page.html,harness-agentic-run.page.scss,harness-agentic-run.page.spec.ts}`
- `src/ui/harness/studio/harness-agent-editor/{harness-agent-editor.component.ts,harness-agent-editor.component.html,theme.ts,README.md}`
- `src/ui/harness/studio/harness-agent-library/{harness-agent-library.component.ts,harness-agent-library.component.html,theme.ts,README.md}`
- `src/ui/harness/studio/harness-agent-test-bench/{harness-agent-test-bench.component.ts,harness-agent-test-bench.component.html,harness-agent-test-bench.component.spec.ts,theme.ts,README.md}`
- `tests/unit/frontend/harness-ui/b4-standards.test.ts` (new)
- `tests/e2e/{p9v-ui-live-studio,p9v-ui-live-p9a-redesign,phase2-r1-r3-controls,studio-hierarchy-builder}.e2e.ts` (selector/control migration)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B4-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `HarnessAgentHierarchyPage` (`headingId`, `editGraphHintId`,
`graphHintId`, `agentOptions`, `addParentOptions`, `addableAgentOptions`, `isCurrent`,
`editNodeClass`, `resolvedNodeClass`, `fieldId`, `valueOf`, `numberOf`, class/theme JSDoc),
`HarnessAgenticRunPage` (`agentOptions`, `fieldId`, `valueOf`, class/theme JSDoc),
`HarnessAgentEditor` (`fieldId`, `valueOf`, class JSDoc), `HarnessAgentLibrary` (`searchId`,
`onSearch(value)`, `valueOf`, class JSDoc), `HarnessAgentTestBench` (`promptId`, `valueOf`,
class JSDoc), `IHarnessHierarchyTheme`/`harnessHierarchyTheme`,
`IHarnessAgenticTheme`/`harnessAgenticTheme`, the three subcomponent theme docs and the
editor/library/test-bench README contract tables/gotchas.

### Tokens

- implementer B4: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
