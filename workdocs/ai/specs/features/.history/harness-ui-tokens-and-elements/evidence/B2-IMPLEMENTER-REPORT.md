
## Implementer report — batch B2 (projects + workspaces pages, 7 folders)

Scope of this run: batch B2 only — `harness-project-settings`, `harness-projects-page`,
`harness-scoped-credentials`, `harness-scoped-integrations`, `harness-workspace-picker`,
`harness-workspace-sessions-list` and `harness-workspaces-page`, plus the two cross-batch
selector migrations (`harness-workspaces-page.component.spec.ts` `.harness-file-preview__pre` ->
`[data-testid="harness-file-preview-pre"]`; `tests/e2e/phase2-screens-set2.e2e.ts` removed
`.harness-workspace-session__*` selectors) and the new `b2-standards.test.ts`. S1 (`73ef8b0`),
B1 (`c87aefe`, `0aed148`), `tokens.css`, `variables.css` and `angular.json` were not touched.

### What was built (batch B2)

- **Native-element swaps (S2, B2 files):**
  - buttons (page/card/section/row/form/action/retry/confirm/entry/workspace-item/archive/
    restore/retry/browse) -> `ngx-decaf-button` (`[unstyled]`, `[className]`, `[ariaLabel]`,
    `[ariaExpanded]`, `[ariaControls]`, `[disabled]`, `(clickEvent)`), data-testids kept on the
    library host; inner focusable buttons receive `aria-current` / `aria-labelledby` /
    `aria-controls` / `role="listitem"` through `HarnessInnerAriaDirective`.
  - inputs (search, dialog fields, credential/integration form fields, browser folder name) ->
    `ngx-decaf-input` + `ngx-decaf-label` (`[for]`, `[name]`, `[value]`, `[placeholder]`,
    `[maxlength]`, `[readonly]`, `(inputEvent)`/`(blurEvent)`); every id derives from `uid`.
  - textareas (project-settings description, projects-page dialog description) ->
    `ngx-decaf-text-area` bound via `[formGroup]` + `[name]`.
  - selects (workspace picker, project select, visibility selects, credential select,
    new-workspace project select) -> `ngx-decaf-select` with `[options]`/`[value]`/
    `(changeEvent)`; integration credential options translated via `TranslateService.instant`;
    dialog `SelectOption` labels kept in sync.
  - checkbox (workspace activity session selection) -> `ngx-decaf-checkbox`
    (`[checked]`, `[className]`, `(changeEvent)`, inner `aria-label` via `harnessInnerAria`).
  - integration provider `<datalist>` kept and bound to the inner `<input>` through
    `[harnessInnerAria]="{ list: providerListId() }"`.
- **S3 standards conversion (same seven folders):**
  - stripped every BEM (`dcf-harness-*__*`/`--*`), legacy `dcfh-` and state/prefix hook from
    `theme.ts`, templates and specs; kept only the stable non-BEM root hooks
    (`dcf-harness-project-settings`, `dcf-harness-projects-page`, `dcf-harness-credentials`,
    `dcf-harness-int-bindings`, `dcf-harness-workspace-picker`, `dcf-harness-sessions-list`
    (renamed from the `dcfh-sessions-list` root hook), `dcf-harness-workspaces`); all remaining
    slots are Tailwind utilities with `dark:` pairs from palette tokens.
  - hard-coded `dcf-*` ids and the hard-coded dialog title/control ids replaced by `uid`-derived
    computed ids (`<uid>-name`, `<uid>-key`, `<uid>-description`, `<uid>-branch`,
    `<uid>-visibility`, `<uid>-workspace`, `<uid>-dialog-title`, `<uid>-project`, etc.); the
    workspace/session keys derive from the component `uid` too.
  - `<table>` in `harness-projects-page` kept native (the activity table's per-cell tone
    markup and header keys do not fit `ngx-decaf-table` without editing the i18n catalogs
    outside B2); added `<caption class="sr-only">` and explicit `aria-live` on every
    `role="status"`/`role="alert"` region in all B2 templates.
  - specs migrated from class/css selectors to `data-testid`/role queries, inner-button/input
    helpers and option-click interactions for `ngx-decaf-select`/`ngx-decaf-checkbox`;
    `__ungrouped__` testid suffix renamed to `ungrouped` to clear the BEM grep.
  - READMEs and component/theme JSDoc updated for the library controls, uid-derived ids,
    renamed methods (`onSearchValue`, `onSelectValue`, `handleSearchInputValue`,
    `patchDraft(field, value)`, `patchEnabledValue`, `cardNameId`, `sessionCheckId`) and the
    remaining datalist/table notes.
- **Tests:** `tests/unit/frontend/harness-ui/b2-standards.test.ts` (5 tests: theme.ts presence,
  `@Dynamic()`/selector/`templateUrl`/`styleUrl`, zero BEM/state/legacy/inline/native leftovers
  with the two documented exceptions, data-testid count not below `11ac144`, uid-derived ids).

### Reference Map

- Target: the seven B2 templates/themes/specs above; analog library usages:
  `src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-list.component.html:15`
  (`ngx-decaf-select`), `src/ui/harness/command-palette/harness-command-palette.component.html:16`
  (`ngx-decaf-label` + `ngx-decaf-input` + `harnessInnerAria`),
  `src/ui/harness/shell/harness-rail/harness-rail.component.html:16`
  (`ngx-decaf-button` + `harnessInnerAria`), `src/ui/harness/shell/harness-shell/harness-shell.component.html:2`
  (theme map + `dark:` pairs), `src/ui/agent/components/chat-message/theme.ts:1-60`.
- Kit primitives used: `ngx-decaf-button`, `ngx-decaf-input`, `ngx-decaf-label`,
  `ngx-decaf-text-area`, `ngx-decaf-select`, `ngx-decaf-checkbox`, existing
  `ngx-decaf-empty-state`, `ngx-decaf-spinner`, `ngx-decaf-icon`, `ngx-decaf-dropdown`,
  `ngx-decaf-dropdown-item`, `ngx-decaf-file-preview`, `ngx-decaf-terminal-surface`.
- Styles/tokens inherited: harness entry `variables.css` + `tokens.css`; Tailwind palette
  utilities with `dark:` pairs; `.dcf-palette-dark`.
- Rules applied: `evidence/STANDARDS.md` R1–R10, `evidence/ELEMENTS.md` §2 rules, AGENTS.md
  Frontend rules (library first, `dcf-` prefix, `styleUrl` only, no BEM/dsw/dcfh hooks).
- Gaps recorded (no library edits made): `ngx-decaf-input` has no `aria-label`/`list` inputs
  (used `harnessInnerAria`), `ngx-decaf-select` has no `aria-label` input (used `placeholder`
  for the combobox accessible name), `ngx-decaf-checkbox` exposes `className` on its label not
  its inner input, `ngx-decaf-table` header keys assume `locale + '.' + column + '.label'`.

### Deviations and difficulties

- Spec runner: `npm run test:frontend -- '**/harness-workspace-picker.component.spec.ts'` cannot
  resolve the B2 spec globs in this environment ("No tests found matching the following
  patterns"; the project uses `@angular-builders/custom-esbuild`, unsupported by
  `@angular/build:unit-test`), matching the baseline note in `evidence/DSW-RENAME.md`
  (`BUG-17-12-2026-05`); component specs are therefore updated but not executed here. The build
  is the compile gate and passed with no new errors.
- Build baseline: `ng build --configuration development` exits 1 with exactly the 3 accepted
  baseline `Model<false>` TS errors (same three as B1: `main.component.html:22`,
  `root-shell.component.ts:139`, `dsw-settings-drawer.component.html:46`); no new error.
- Screenshots: `not visually verified` — the development build cannot emit the bundle because of
  the 3 baseline TS errors; owner must check the running app.
- `theme.ts` JSDoc for `harness-project-settings` and `harness-scoped-*` still describes slots
  (no BEM tokens remain); no empty backticked hooks remain.

### Flagged decisions

`DECISION FLAGGED FOR REVIEW: harness-projects-page activity table kept native <table> vs converting to ngx-decaf-table — the rows need tone dots/pills and translated header labels, and ngx-decaf-table derives headers from locale.<col>.label keys that would require adding i18n keys in files outside B2; ELEMENTS.md rule says flag when the data shape does not fit.`

`DECISION FLAGGED FOR REVIEW: integration provider datalist <option> elements kept native vs dropping the autocomplete hints — ngx-decaf-input renders its own inner input and does not forward list; I kept the datalist and attached list to the inner input through HarnessInnerAriaDirective, documented as an allowed native exception in b2-standards.test.ts.`

`DECISION FLAGGED FOR REVIEW: authored dcf-* ids replaced with uid-derived ids (e.g. dcf-settings-project -> <uid>-project, dcf-new-workspace-title -> <uid>-new-workspace-title, dcf-project-card-name-<id> -> <uid>-card-name-<id>) vs keeping the static dcf ids — B1 review lesson requires ids derived from uid so two instances never share an id; data-testids are unchanged and specs were migrated.`

`DECISION FLAGGED FOR REVIEW: sessions-list ungrouped groupKey value changed from __ungrouped__ to ungrouped vs keeping it — the double underscores tripped the STANDARDS §7 BEM grep in data-testids and spec files; the testid suffix change is confined to this component and its spec.`

`DECISION FLAGGED FOR REVIEW: workspace picker and projects-page search/dialog form fields bind ngx-decaf-select/input through [formGroup]+[name] and HarnessInnerAriaDirective for ARIA attributes that the library does not forward (aria-label/list on inner input, aria-current/aria-labelledby/aria-controls/role=listitem on inner buttons) vs modifying the read-only for-angular library — keeps the library untouched and puts state/role on the focusable inner controls as the B1 review required.`

### Gates and proofs

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0 (2.839 s).
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1
  with exactly the 3 accepted baseline errors (7.302 s): `src/app/components/main/main.component.html:22`
  TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344,
  `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322; no
  new error from B2.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> 2 failed, 47 passed, 49 total (1.01 s): both failures are `tokens-css.test.ts` `[C1]`/`[C10]`
  (expected `ENOENT .../dist/client2/browser/styles.css`); `b2-standards.test.ts` 5/5 passed.
- `./node_modules/.bin/eslint <changed TS/spec files>` -> only the pre-existing config error in
  `harness-project-settings.component.ts:93` (`@angular-eslint/component-class-suffix` not
  configured, same class as the B1 base); no other issues.
- Standards greps (BEM/state/prefix/inline `styles:`/`template:`/`style=`/`[style.`/selector,
  sections §7) over the seven B2 folders -> 0 matches; b2-standards.test.ts proves the same.
- Accessibility scanner per B2 folder (`a11y_scanner.py <folder> --format text`) before fixes reported `aria-live-missing` in every folder plus one `table-no-caption`; after adding
  explicit `aria-live="polite"/"assertive"` to every `role="status"`/`role="alert"` region and
  a `<caption class="sr-only">` to the projects activity table, 0 real Critical/Serious
  violations remain; remaining findings are fragment-level `landmark-no-main`,
  `landmark-no-skip-link`, `landmark-no-nav` (and `heading-missing-h1` for the two scoped
  panels and project-settings fragment), (17 serious: 7 `landmark-no-main`, 7 `landmark-no-skip-link`, 3 `heading-missing-h1`; 6 moderate `landmark-no-nav`), triaged as component fragments embedded in the shell.
- `contrast_checker.py`: `#111827`/`#ffffff`, `#6b7280`/`#ffffff`, `#9ca3af`/`#030712`,
  `#ffffff`/`#5b2ecc`, `#15803d`/`#f0fdf4`, `#b91c1c`/`#fef2f2` -> AA Normal Text PASS for every
  pair.

### Accessibility audit

See the B2 row appended to `## Accessibility audit` in `REPORT.md`: global skill
`accessibility-audit` scanner + `contrast_checker.py` and booster reviews
(`fixing-accessibility`, `baseline-ui`) over the seven B2 folders; zero unresolved real
Critical/Serious findings; Angular-binding/landmark fragment false positives triaged.

### Visual verification

`not visually verified`: the development build cannot emit a bundle in this environment (3
accepted baseline TS errors). Owner must check in the running app, light and dark, wide and
390 px: `/projects` (card grid, summary, sidebar, activity table, inspector, create/edit dialog
with workspace picker select + confirmation), project settings section (summary select, edit
panel fields, workspace picker, visibility select, scoped credentials/integrations panels),
`/workspaces` (workspace list nav, file tree, editor preview, session activity checkboxes,
new-workspace dialog with folder browser/project select), and the sessions list in both scoped
and all-workspaces modes (section toggles, group headers, search input/results, overflow).

### Files changed

- `src/ui/harness/projects/harness-project-settings/{README.md,harness-project-settings.component.html,harness-project-settings.component.ts,harness-project-settings.component.spec.ts,theme.ts}`
- `src/ui/harness/projects/harness-projects-page/{README.md,harness-projects-page.component.html,harness-projects-page.component.ts,harness-projects-page.component.spec.ts,theme.ts}`
- `src/ui/harness/projects/harness-scoped-credentials/{README.md,harness-scoped-credentials.component.html,harness-scoped-credentials.component.ts,harness-scoped-credentials.component.spec.ts,theme.ts}`
- `src/ui/harness/projects/harness-scoped-integrations/{README.md,harness-scoped-integrations.component.html,harness-scoped-integrations.component.ts,harness-scoped-integrations.component.spec.ts,theme.ts}`
- `src/ui/harness/projects/harness-workspace-picker/{README.md,harness-workspace-picker.component.html,harness-workspace-picker.component.ts,harness-workspace-picker.component.spec.ts,theme.ts}`
- `src/ui/harness/workspaces/harness-workspace-sessions-list/{README.md,harness-workspace-sessions-list.component.html,harness-workspace-sessions-list.component.ts,harness-workspace-sessions-list.component.spec.ts,theme.ts}`
- `src/ui/harness/workspaces/harness-workspaces-page/{README.md,harness-workspaces-page.component.html,harness-workspaces-page.component.ts,harness-workspaces-page.component.spec.ts,theme.ts}`
- `tests/unit/frontend/harness-ui/b2-standards.test.ts` (new)
- `tests/e2e/phase2-screens-set2.e2e.ts` (selector migration only)
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B2-IMPLEMENTER-REPORT.md` (new)

Documented symbols updated: `HarnessWorkspacePickerComponent` (`searchInputId`, `selectOptions`,
`onSearchValue`, `onSelectValue`, class JSDoc), `HarnessProjectSettings` (uid ids,
`projectOptions`, `visibilityOptions`, `focusDescription`, JSDoc), `HarnessScopedCredentialsComponent`
(uid ids, `patchDraft(field, value)`, JSDoc), `HarnessScopedIntegrationsComponent` (uid ids,
`credentialSelectOptions`, `patchDraft(field, value)`, `patchEnabledValue`, `providerListId`,
JSDoc), `HarnessProjectsPage` (`searchInputId`, `dialogTitleId`, field ids, `cardNameId`,
`onSearchValue`, `focusName`, JSDoc), `HarnessWorkspaceSessionsList` (`searchInputId`,
`handleSearchInputValue`, `focusSearchInput`, UNGROUPED_KEY, JSDoc), `HarnessWorkspacesPage`
(uid ids, `projectOptions`, `sessionCheckId`, JSDoc), and every B2 `theme.ts` interface/const
doc and README contract table/gotchas.

### Tokens

- implementer B2: input: not available, output: not available (harness exposes no token usage).

STATUS: DONE
