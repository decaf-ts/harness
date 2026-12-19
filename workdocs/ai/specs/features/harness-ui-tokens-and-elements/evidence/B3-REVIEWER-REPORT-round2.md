# B3 reviewer report — round 2 (incremental)

Reviewer task: `working/harness-ui-b3-reviewer-round2.md` (page id
`01a28bb4-9b7d-7c02-8a48-43f0b2c83e64`, read with `memory_read_page`, `truncated: false`,
1577 chars). Scope is the incremental diff `dc498ff..578546b` (F1 and round-1 fix classes);
S1, B1, B2 and the rest of B3 were not re-reviewed.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Round-1 base: `dc498ff76e8d699aa4dddb81d9769f41a6bbd8d2`
- Head under review: `578546b549f7dda032da1ef72c078887777679c2` (`DECAF-895 fix(ui-harness): batch B3 review round 1`)
- Incremental diff: 5 files, 117 insertions(+), 4 deletions(-)
- Working tree (tracked): `git diff --name-only` prints only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`; its only hunk is
  2 added lines inside `## Tokens` (implementer B2 fix round 1 / B2 round 2 and implementer B3 /
  reviewer B3 round 1 / implementer B3 fix round 1), allowed by the task page. Untracked files
  are the pre-existing evidence/report artifacts plus this report. No code or spec file was
  edited by this review.

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | exit 1, exactly the 3 accepted baseline `ERROR` blocks (`ERROR_COUNT=3`): `src/app/components/main/main.component.html:22` TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344, `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322; 0 new errors, no bundle emitted (accepted environment) |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` | `Test Suites: 1 failed, 3 passed, 4 total`; `Tests: 2 failed, 54 passed, 56 total` (1.082 s); only failures are the accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b3-standards.test.ts` passed |
| Scoped eslint (incremental) | `git diff --name-only dc498ff..578546b -- '*.ts' \| xargs ./node_modules/.bin/eslint` | exit 0 |
| Scoped spec typecheck | `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.spec.json --noEmit)` filtered to B3 folders and `harness-scoped-panel-contrast.spec.ts` | no errors in touched files |
| Accessibility scanner | `python3 .../accessibility-audit/scripts/a11y_scanner.py <folder> --format json` over the 7 scanned B3 folders | `files_scanned=9 total_issues=29 serious=21 moderate=8`, rules `{'heading-missing-h1': 3, 'landmark-no-main': 9, 'landmark-no-nav': 8, 'landmark-no-skip-link': 9}` — identical to round 1; `harness-provider-manager` folder alone: 1 file, 4 issues (3 serious: `heading-missing-h1` line 8, `landmark-no-main` line 1, `landmark-no-skip-link` line 1; 1 moderate: `landmark-no-nav` line 1), all the same fragment-level checks triaged in round 1 |
| Contrast checker | `python3 .../contrast_checker.py <fg> <bg>` on the 6 B3 pairs | AA Normal Text PASS all 6 (same ratios as round 1: 17.74, 4.83, 7.93, 7.76, 4.79, 5.91); no colour/style change in the incremental diff |
| Screenshots / visual | `evidence/screens/` absent | `not visually verified` (accepted environment) |

## Round-1 finding F1 re-run at head

### F1 — stale JSDoc on changed `selectProject`/`selectWorkspace` signatures

Round-1 proof command re-run at this head:

```
$ sed -n '359,375p' src/ui/harness/integrations/harness-integrations.page.ts
  /**
   * @description Select the project whose bindings are shown.
   * @param {string} value - the selected project id (empty clears the selection).
   * @returns {void}
   */
  selectProject(value: string): void {
    this.selectedProjectId.set(value || null);
  }

  /**
   * @description Select the workspace whose bindings are shown.
   * @param {string} value - the selected workspace id (empty clears the selection).
   * @returns {void}
   */
  selectWorkspace(value: string): void {
    this.selectedWorkspaceId.set(value || null);
  }
```

Incremental diff at head:

```
$ git diff dc498ff..578546b -- src/ui/harness/integrations/harness-integrations.page.ts
diff --git a/src/ui/harness/integrations/harness-integrations.page.ts b/src/ui/harness/integrations/harness-integrations.page.ts
index d863a6a..bc672db 100644
--- a/src/ui/harness/integrations/harness-integrations.page.ts
+++ b/src/ui/harness/integrations/harness-integrations.page.ts
@@ -358,7 +358,7 @@ export class HarnessIntegrationsPage {
 
   /**
    * @description Select the project whose bindings are shown.
-   * @param {Event} event - the change event from the project selector.
+   * @param {string} value - the selected project id (empty clears the selection).
    * @returns {void}
    */
   selectProject(value: string): void {
@@ -367,7 +367,7 @@ export class HarnessIntegrationsPage {
 
   /**
    * @description Select the workspace whose bindings are shown.
-   * @param {Event} event - the change event from the workspace selector.
+   * @param {string} value - the selected workspace id (empty clears the selection).
    * @returns {void}
    */
   selectWorkspace(value: string): void {
```

Result: F1 fixed. Both `@param` lines describe the current `value: string` parameter and the
empty-clears behaviour.

## Sibling doc check in B3 folders

Every method signature added/changed in the B3 batch diff `f2fd986..dc498ff` across the 8 B3
folders was compared with its doc comment at head:

- **Documented, accurate:** `HarnessIntegrationsPage.selectProject`, `selectWorkspace`
  (fixed), `ruleId`, `valueOf`; `HarnessProviderManagerComponent.fieldErrorId`, `describedBy`,
  `valueOf`; `HarnessProvidersPage.valueOf`, `settingsGroupId`, `settingValue`,
  `setSettingValue`.
- **Undocumented before and after (no stale doc):** `HarnessIntegrationsPage.onSearch`,
  `onSiteUrl`, `onAccount`, `onProjectKeys`, `onJql`; `HarnessProvidersPage.onCatalogProviderFilter`,
  `onCatalogTagFilter`, `onSelectChange`, `onFallbackInput`, `onCapInput` (no JSDoc at base
  `f2fd986`, none at head; nothing describes the old signature).
- **Remaining `Event` JSDoc in B3 folders** — both still describe their actual `event: Event`
  form-submit signature:

```
$ grep -rn "@param {Event}\|change event" src/ui/harness/chat/harness-plan-table src/ui/harness/integrations src/ui/harness/providers src/ui/harness/recovery/harness-recoverable-group src/ui/harness/recovery/harness-recovery-card src/ui/harness/runners src/ui/harness/usage --include='*.ts' --include='*.html' --include='*.md'
src/ui/harness/providers/harness-providers.page.ts:606:   * @param {Event} event - the form submit event.
src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.ts:566:   * @param {Event} event - the form submit event.
```

No sibling with a stale "old signature" doc comment remains in B3's folders.

## Fix-introduced problem-class check

- **ARIA on non-focusable hosts:** none added. The only template change is the library input
  `[ariaDescribedBy]` on `ngx-decaf-select` at
  `harness-provider-manager.component.html:221`:

```
$ git diff dc498ff..578546b -- '*.html'
+          [ariaDescribedBy]="showErrors() && errors().defaultModel ? fieldErrorId('defaultModel') : undefined"
```

  The library defines it as an input and forwards it to the inner combobox, not the host:

```
$ grep -n "ariaDescribedBy\|resolvedAriaDescribedBy\|aria-describedby" .../for-angular/src/lib/components/form-elements/select/select.component.html .../select.component.ts
select.component.html:22:      [attr.aria-describedby]="resolvedAriaDescribedBy()"
select.component.html:238:            [attr.aria-describedby]="resolvedAriaDescribedBy()"
select.component.html:326:            [attr.aria-describedby]="resolvedAriaDescribedBy()"
select.component.ts:97:  ariaDescribedBy = input<string | undefined>(undefined);
select.component.ts:105:  readonly resolvedAriaDescribedBy = computed(() => {
select.component.ts:107:    const callerIds = (this.ariaDescribedBy() ?? '').trim().split(/\s+/).filter(Boolean);
```

- **Shared ids:** no fixed id added. The new binding and the error paragraph use the same
  uid-derived id (`fieldErrorId('defaultModel')` = `${uid()}-field-error-defaultModel`,
  `harness-provider-manager.component.ts:704-706`), gated by the same
  `showErrors() && errors().defaultModel` condition on both the `@if` paragraph
  (`harness-provider-manager.component.html:225-233`) and the `ariaDescribedBy` binding
  (`:221`), so the referenced id exists exactly while the attribute is emitted. The spec
  assertion `keeps the generated ids unique and every association resolvable`
  (`harness-provider-manager.component.spec.ts:815-828`) is unchanged and still holds.
- **Weakened assertions:** no spec or e2e file was changed in `dc498ff..578546b`
  (`git diff --name-only dc498ff..578546b -- '*.spec.ts' 'tests/**'` empty). Jest results are
  unchanged from round 1 (54 passed, 2 accepted failures).
- **Stale docs:** fixed (F1); `harness-provider-manager/README.md:127` now reads "do not swap
  them for raw/native controls."; `REPORT.md` accessibility-audit B3 severity split now matches
  the scanner (21 serious / 8 moderate: 9 `landmark-no-main` + 9 `landmark-no-skip-link` + 3
  `heading-missing-h1`; 8 `landmark-no-nav`), and the new `### Native leftovers` subsection
  lists exactly the 6 `<table>` lines in the 5 files found in round 1.
- **WCAG 2.2 AA:** the error text remains a single `role="alert" aria-live="assertive"` region
  and is now additionally referenced from the select's inner combobox by `aria-describedby`
  while rendered (library `resolvedAriaDescribedBy` keeps caller ids for a standalone select;
  see `select.component.ts:97-116`). No colour/CSS/theme change in the incremental diff (the
  only hex-like matches in `git diff` are the `REPORT.md` audit-row text), contrast AA passes
  for all 6 pairs, and the scanner returns the same 29 fragment-level findings
  (21 serious / 8 moderate) as round 1. No new real WCAG 2.2 A/AA violation.

## Notes (non-blocking)

- **Pre-existing JSDoc type wording on `describedBy`:** at
  `harness-provider-manager.component.ts:710` the JSDoc says
  `@param {keyof HarnessProviderValidationErrors} key - the field key.` while the signature is
  `describedBy(key: string): string`. This predates the incremental diff (`dc498ff`), was
  reviewed and accepted in round 1, and the parameter description itself is accurate; the type
  annotation could be aligned to `{string}` in a later cleanup. Not blocking.
- **Visual verification** remains `not visually verified` per the accepted environment (no
  screenshots directory; development build emits no bundle; dev server 4210 untouched).
- **`## Tokens` status:** the section holds the B3 lines (implementer B3, reviewer B3 round 1,
  implementer B3 fix round 1) via the allowed uncommitted `REPORT.md` edit; implementer B3 fix
  report has its own `## Tokens` line ("not available"). Reviewer token counts: `not available`
  (delegate harness exposes no token usage).

## Completion summary

- Files created/changed by this review: only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B3-REVIEWER-REPORT-round2.md`.
- Documented symbols checked: `HarnessIntegrationsPage.selectProject`, `selectWorkspace`
  (F1, fixed), `ruleId`, `valueOf`, and undocumented unchanged-status handlers `onSearch`,
  `onSiteUrl`, `onAccount`, `onProjectKeys`, `onJql`; `HarnessProviderManagerComponent.fieldErrorId`,
  `describedBy`, `valueOf`; `HarnessProvidersPage.valueOf`, `settingsGroupId`, `settingValue`,
  `setSettingValue`, and undocumented handlers `onCatalogProviderFilter`, `onCatalogTagFilter`,
  `onSelectChange`, `onFallbackInput`, `onCapInput`; `harness-provider-manager/README.md`
  gotcha line; `REPORT.md` accessibility-audit B3 row and `### Native leftovers`.
- Accessibility skill rerun results: global `accessibility-audit` scanner over the 7 B3 folders
  = 9 files, 29 findings (21 serious / 8 moderate), fragment-level landmark/heading false
  positives as triaged in round 1; provider-manager folder = 4 findings (3 serious / 1
  moderate), unchanged; `contrast_checker.py` AA Normal Text PASS 6/6; boosters
  `fixing-accessibility` and `baseline-ui` static pass over the incremental template change
  finds no new violation (no motion/colour/layout change); visual verification
  `not visually verified`.
- Token report: not available.
- Gates match the accepted environment baseline (3 baseline TS errors in `ng build`, 2 accepted
  `tokens-css.test.ts` failures in Jest); F1 fixed with proof at head; no sibling stale doc in
  B3 folders; no new defect of the round-1 classes; no blocking finding.

VERDICT: APPROVED
STATUS: DONE
