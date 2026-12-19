# B3 reviewer report

Reviewer task: `working/harness-ui-b3-reviewer.md` (page id
`01a28bac-c566-77d0-b5f8-b6e0e89bc6ff`, read with `memory_read_page`, not truncated,
2708 chars). Scope is batch B3 only: commit `dc498ff`, diff `f2fd986..dc498ff`; S1, B1 and B2
were not re-reviewed.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Base under review: `f2fd9865b1b4e80bf59ffc870ef0f0f32224f211` (`DECAF-895 fix(ui-harness): batch B2 review round 1, ...`)
- Head under review: `dc498ff76e8d699aa4dddb81d9769f41a6bbd8d2` (`DECAF-895 refactor(ui-harness): batch B3 native elements and standards`)
- Diff: 50 files, 4865 insertions(+), 4739 deletions(-)
- Working tree: no tracked modifications (`git status --porcelain` lists only pre-existing
  untracked evidence/report artifacts plus this report). No code or spec file was edited by this
  review.

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | exit 1 with exactly the 3 accepted baseline `ERROR` blocks: `src/app/components/main/main.component.html:22` TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344, `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322 (`grep -c ERROR` = 3); 0 new errors, no bundle emitted (accepted environment) |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | 1 failed suite / 3 passed; 2 failed / 54 passed / 56 total (1.888 s); only failures are accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b3-standards.test.ts` 6/6 passed |
| Scoped eslint | `git diff --name-only f2fd986..dc498ff -- '*.ts' \| xargs ./node_modules/.bin/eslint` | exit 0 |
| Scoped spec typecheck | `(cd src/frontend && ../../node_modules/.bin/tsc -p tsconfig.spec.json --noEmit)` filtered to B3 folders and `harness-scoped-panel-contrast.spec.ts` | 0 errors in touched files |
| Standards greps (§7) | BEM `__`/`--`, `is-`/`has-`, `ct-/pe-/dsw-/dsl-/dcfh-`, inline `styles:`/`template:`, `style=`, `[style.`, non-`ngx-decaf-*` selector, missing `theme.ts`, hex/rgb/oklch literals, `prefers-color-scheme` over the 8 B3 folders | zero matches in every grep |
| Native-element grep | `<button\|input\|textarea\|select\|label\|option\|table\|img\|fieldset\|legend\b` over the 8 B3 folders | only the 6 documented `<table [class]="theme.table">` lines: `harness-plan-table.component.html:8`, `harness-usage.page.html:84`, `harness-integrations.page.html:408,447`, `harness-cost-attribution.page.html:415`, `harness-providers.page.html:310` |
| data-testid counts | per-folder count vs base `11ac144` (non-spec `.ts`/`.html`) | plan-table 5→5, integrations 33→33, providers 56→57, recoverable-group 5→5, recovery-card 20→20, runners 18→18, usage 40→40; no static testid removed |
| Removed-class test grep | grep over `tests/` and `src/` for every legacy class token removed in `f2fd986..dc498ff` (`ct-*`, `harness-ai-*`, `harness-providers__*`, `hpm__*`, `integrations__*`, `rcg-*`, `rc-row*`, `dcf-harness-*__*`, `is-on`, `is-mono`) | zero class/test hits (only unrelated backend names `harness-ai-routing`, `harness-ai-cost-*`, `harness-ai-transcript-*`, `harness-ai-fallback-*`, `harness-ai-ws/home`; B5 evals `.pe-chip`/`.er-case` and B2 `.harness-project-settings__fact` are outside B3) |
| Scope diff | `git diff --name-only f2fd986..dc498ff` | exactly 50 files: 41 in the 8 B3 folders, `projects/harness-scoped-panel-contrast.spec.ts`, 5 `tests/e2e` selector-migration files, `tests/unit/frontend/harness-ui/b3-standards.test.ts`, `REPORT.md`, `evidence/B3-IMPLEMENTER-REPORT.md`; zero diff in `AGENTS.md`, `src/frontend`, `src/ui/harness/styles`, `src/ui/primitives`, `plugins`, `src/ui/{agent,gen-ui,slots}`, other harness folders |
| Accessibility scanner | `python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/a11y_scanner.py <folder> --format json` over the 7 scanned folders (9 HTML files) | 29 findings: **21 serious / 8 moderate** — `landmark-no-main` 9, `landmark-no-skip-link` 9, `landmark-no-nav` 8, `heading-missing-h1` 3 (`harness-plan-table.component.html:4`, `harness-recovery-card.component.html:19`, `harness-provider-manager.component.html:8`); zero `aria-live`/label/table findings; all are fragment-level landmark/heading checks on components embedded in the app shell/providers page |
| Contrast checker | `python3 .../contrast_checker.py <fg> <bg>` on the 6 B3 pairs | AA Normal Text PASS all 6: `#111827/#ffffff` 17.74:1, `#6b7280/#ffffff` 4.83:1, `#9ca3af/#030712` 7.93:1, `#ffffff/#5b2ecc` 7.76:1, `#15803d/#f0fdf4` 4.79:1, `#b91c1c/#fef2f2` 5.91:1 |
| Screenshots / visual | `evidence/screens/` absent; development build emits no bundle | `not visually verified` (accepted environment) |

## Blocking findings

### F1 — stale JSDoc on changed `selectProject`/`selectWorkspace` signatures

The commit changed both method signatures from `(event: Event)` to `(value: string)` and left the
`@param` lines describing the old `Event` parameter. The implementer report lists
`selectProject(value)` / `selectWorkspace(value)` as updated JSDoc; the doc lines were not
updated.

Command at head:

```
$ git diff f2fd986..dc498ff -- src/ui/harness/integrations/harness-integrations.page.ts | grep -n -A6 "selectProject"
1014-    * @returns {void}
1015-    */
1016:-  selectProject(event: Event): void {
1017--    const value = (event.target as HTMLSelectElement | null)?.value ?? '';
1018:+  selectProject(value: string): void {
1019-     this.selectedProjectId.set(value || null);
1020-   }
1022-@@ -1231,8 +370,7 @@ export class HarnessIntegrationsPage {
1023-   * @param {Event} event - the change event from the workspace selector.
```

```
$ sed -n '359,375p' src/ui/harness/integrations/harness-integrations.page.ts
  /**
   * @description Select the project whose bindings are shown.
   * @param {Event} event - the change event from the project selector.
   * @returns {void}
   */
  selectProject(value: string): void {
    this.selectedProjectId.set(value || null);
  }

  /**
   * @description Select the workspace whose bindings are shown.
   * @param {Event} event - the change event from the workspace selector.
   * @returns {void}
   */
  selectWorkspace(value: string): void {
    this.selectedWorkspaceId.set(value || null);
  }
```

Required output: the JSDoc `@param` on both methods must describe the current `value: string`
parameter (e.g. `@param {string} value - the selected project/workspace id (empty clears the
selection)`), not `{Event} event` / change event; fix in
`src/ui/harness/integrations/harness-integrations.page.ts:361,370` (per Common rule 1 and the
reviewer focus: "a changed signature or behaviour whose doc comment still describes the old one is
a finding").

## Notes (non-blocking)

- **Accessibility audit row severity split.** `REPORT.md` `## Accessibility audit` B3 row (and
  `B3-IMPLEMENTER-REPORT.md`) states "29 remaining findings (19 serious / 10 moderate)"; the
  scanner at head reports 29 findings as **21 serious / 8 moderate** (9 `landmark-no-main` + 9
  `landmark-no-skip-link` + 3 `heading-missing-h1` serious; 8 `landmark-no-nav` moderate). Total
  and triage are correct; the split should be corrected in the report.
- **Native leftovers location.** The 6 remaining `<table>` lines are recorded in the B3 flagged
  `DECISION` ("five native `<table>` elements kept native...") and in `b3-standards.test.ts`
  `ALLOWED_NATIVE_LINES`, but `REPORT.md` has no B3 `### Native leftovers` subsection with file
  paths (the only `### Native leftovers` is B1's "None"). Same pattern as approved B2; recommend
  adding a B3 subsection listing the 5 files and reasons for C18's literal wording.
- **Provider-manager README awkward tail.** The updated Gotcha now reads "The controls render
  through the library components (`ngx-decaf-input`, ...); ... do not swap them for library
  primitives." — "library primitives" is leftover wording after the swap; reword to "raw/native
  controls" or "lower-level primitives".
- **Pre-existing describedby gap.** In `harness-provider-manager.component.html:212-233` the
  `defaultModel` select has `[error]`/`aria-invalid` but no `[ariaDescribedBy]`; its custom error
  paragraph (`fieldErrorId('defaultModel')`) is announced through `role="alert"`
  `aria-live="assertive"` but is not referenced by `aria-describedby` (the library's
  `resolvedAriaDescribedBy` adds no error id for a standalone select without a caller id). The
  base native select also lacked this association, and the error paragraph has a live alert;
  recorded as a note, not blocking.
- **Select label association.** The external `ngx-decaf-label [for]` on the project/workspace and
  dynamic setting selects points at the library combobox `div` (not a labelable element), but
  every select also carries `[placeholder]`, which the library turns into a translated
  `aria-label` ("Project", "Workspace", field label, "Primary model", etc.); consistent with the
  approved B2 picker pattern.
- **Visual verification** remains `not visually verified` per the accepted environment (no
  screenshots directory; dev server on 4210 untouched).
- **`## Tokens`**: per the task page, the orchestrator fills the `REPORT.md` `## Tokens` section
  from transcript totals; no finding raised. `B3-IMPLEMENTER-REPORT.md` `### Tokens` is present
  ("not available").

## Requirements verification

### Scope and batch map

- `evidence/STANDARDS.md` §6 B3 row lists exactly the 8 folders under review:
  `harness/chat/harness-plan-table`, `harness/integrations`, `harness/providers`,
  `harness/providers/harness-provider-manager`, `harness/recovery/harness-recoverable-group`,
  `harness/recovery/harness-recovery-card`, `harness/runners`, `harness/usage`. The 41 changed
  source files fall inside those folders; all other changed files are the listed test selector
  migrations, the new `b3-standards.test.ts`, and the two report files.
- `evidence/ELEMENTS.md` batch B3 lists the 9 element files; all are covered by the 8 folders.
  Native leftovers are the 6 `<table>` lines above (5 rich data tables; integrations has two
  tables), each with `<caption class="sr-only">` and `th scope`; no other target native element
  remains.
- Theme/component contract: every B3 component/page has `theme.ts`, `@Dynamic()`, an
  `ngx-decaf-*` selector, `templateUrl` + `styleUrl`, and sibling `.html`/`.scss` files exist
  (`HarnessPlanTableComponent`, `HarnessIntegrationsPage`, `HarnessProvidersPage`,
  `HarnessProviderManagerComponent`, `HarnessRecoverableGroupComponent`,
  `HarnessRecoveryCardComponent`, `HarnessRunnersPage`, `HarnessUsagePage`,
  `HarnessCostAttributionPage`). Component `.scss` files are `:host` geometry only (integrations
  `height:100%; min-height:0`, cost attribution `height:100%; overflow:auto`, rest
  `display:block`).
- Styling: all B3 `theme.ts`/template colour utilities carry `dark:` counterparts in the same
  class string; zero hex/rgb/oklch literals, zero `prefers-color-scheme`, zero `@theme` edits,
  zero `style=`/`[style.*]`/inline `styles:`/`template:` in components; only the documented
  non-BEM root hooks (`dcf-harness-plan-table`, `dcf-harness-integrations-page`,
  `dcf-harness-providers-page`, `dcf-harness-provider-manager`,
  `dcf-harness-recoverable-group`, `dcf-harness-recovery-card`, `dcf-harness-runners-page`,
  `dcf-harness-usage-page`, `dcf-harness-cost-page`) remain.

### Defect classes from B1/B2

- **(a) ARIA on hosts:** no bare `aria-*`, `[attr.aria-*]` or `role` attributes are placed on any
  `ngx-decaf-*` tag in B3 templates. Button state uses the library inputs (`[ariaPressed]`,
  `[ariaLabel]`) forwarded to the inner `<button>`; checkbox switcher name/state goes through
  `HarnessInnerAriaDirective` on the inner `<input role="switch">`; the edit-mode provider id
  `readonly` attribute is applied to the inner input through the same directive; input/textarea/
  password/checkbox/select fields use library `[error]`/`[ariaDescribedBy]` inputs that the
  library forwards to its inner control.
- **(b) Accessible names/labels:** every B3 input/textarea/search has a `ngx-decaf-label [for]`
  matching the library `[for]` id; every checkbox either carries `[label]` or an external label
  linked by `for` (dynamic boolean fields and the routing retry/escalate/fallback-on-cap
  triggers); every `ngx-decaf-select` has a translated `[placeholder]` or `[label]` giving a real
  name (none falls back to "Select"); all buttons have visible text; decorative glyphs/dots are
  `aria-hidden`.
- **(c) Ids:** authored `dcf-*` ids are gone; all ids derive from a component/page `uid`
  (counters or `generateRandomValue`/sequence), including field ids, hint/error ids,
  `settingsGroupId`, `providerHeadingId`, `runnerHeadingId`, `defaultModelId`, `ruleId`,
  `triggersLabelId`; no fixed `id="..."` in B3 templates.
- **(d) Single `aria-live`/role:** `b3-standards.test.ts` "names every B3 select and keeps at most
  one aria-live attribute per element" passes; every `role="status"`/`role="alert"` region has
  exactly one explicit `aria-live`.
- **(e) Specs/e2e:** all 7 sibling specs that existed/changed (integrations, providers,
  provider-manager, recoverable-group, recovery-card, runners, usage) were migrated in-commit to
  `data-slot`/`data-testid`/role/inner-control queries; assertions are preserved or strengthened
  (e.g. `aria-pressed`, `checked`, combobox option lists, inner `aria-invalid`, inner disabled
  button). `harness-scoped-panel-contrast.spec.ts` reads the `bindingsSubtitle` theme slot and
  keeps the AA text claim. All 5 touched e2e files migrate host fills/selects/click targets to
  inner `input`/`textarea`/`[role="combobox"]`/`button` and replace removed classes with
  `data-slot`/`data-testid`; remaining host `.click()` calls (`provider-form-save`,
  `provider-form-cancel`, `provider-add-custom`, `runner-native-*`, usage export) are safe
  because `DcfButtonComponent.handleHostClick` delegates host clicks to the inner button. No
  removed class or stale B3 selector remains under `tests/` or `src/`.
- **(f) Docs/JSDoc:** F1 above (blocking). Other checked symbols match head: all B3 `theme.ts`
  interfaces/consts and READMEs describe utility slots and the root hook; `README.md` files
  updated for plan-table, provider-manager, recoverable group and recovery card;
  `HarnessProvidersPage`, `HarnessProviderManagerComponent`, `HarnessRecoverableGroupComponent`,
  `HarnessRecoveryCardComponent`, `HarnessRunnersPage`, `HarnessUsagePage`,
  `HarnessCostAttributionPage` JSDoc/theme docs match behaviour (no old native-button /
  `harness-ai-*` / `ct-*` descriptions remain).
- **(g) WCAG 2.2 AA static pass (`fixing-accessibility` / `baseline-ui` review of changed
  templates):** no `tabindex` > 0 (`tabindex="0"` only on the two scrollable table/chrome
  regions with `role="region"`/`aria-label` or nav label); heading hierarchy `h1` page titles
  (providers/runners/usage/cost), `h2` sections, `h3` cards/sub-sections, `h4` block/form
  titles; tables keep `<caption class="sr-only">`, `th scope="col"` and `scope="row"` for the
  catalog model column; custom interactive classes carry `focus-visible:outline-*` rings and
  inputs use `focus:border-*` + `focus:ring-*` (no `outline-hidden` without a visible focus
  substitute); small custom targets use `h-[26px]`/`min-h-6`/`min-h-8`/`min-h-9` (≥24 px);
  `aria-expanded`/`aria-controls` are library-managed for selects; crash/error/status regions
  use single explicit live attributes. Scanner real findings are the fragment landmark/heading
  checks triaged above; zero unresolved real Critical/Serious violations in changed files.
  Contrast pairs pass AA in both themes (ratios above).

### Skills rerun at head

- Global `accessibility-audit`: `a11y_scanner.py` per B3 folder (`--format json` and `--format
  text`) and `contrast_checker.py` on the six changed pairs — results in the gates table; false
  positives are the 29 fragment-level landmark/heading findings on embedded components (no
  `<main>`/skip-link/nav in a component fragment; `heading-missing-h1` in plan-table,
  recovery-card and provider-manager embedded in chat shell/providers page) and Angular
  `[attr.*]` binding patterns are not reported as missing attributes on these extracted
  templates.
- Booster `fixing-accessibility` and `baseline-ui`: static pass over every changed B3 template
  and `theme.ts` (checklist above); no motion/transition additions; no gradients/glow; no
  `h-screen`; empty states keep one clear action; no new real violation found.
- Component specs cannot be executed in this environment (baseline note
  `BUG-17-12-2026-05`; spec runner rejects the globs — accepted environment); compile gate is
  `tsc -p src/frontend/tsconfig.spec.json --noEmit` filtered (0 touched errors) and the Jest
  `Run ui` group.

## Completion summary

- Files created/changed by this review: only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B3-REVIEWER-REPORT.md`.
- Documented symbols checked: `HarnessIntegrationsPage.selectProject`, `selectWorkspace`,
  `onSearch`, `onSiteUrl`, `onAccount`, `onProjectKeys`, `onJql`, `valueOf`, `ruleId`,
  `selectProject`/`selectWorkspace` JSDoc (F1); `HarnessProvidersPage` class/theme and
  `settingsGroupId`, `settingOptions`, `settingValue`, `setSettingValue`, `spendPalette`,
  `providerHeadingId`, `fieldId`, `descriptionId`, `secretHintId`, `envVarId`, `defaultText`,
  `isDefault`, `saveSettings`, `valueOf`; `HarnessProviderManagerComponent` class/theme and
  `invalid`, `startAdd`, `startEdit`, `cancel`, `submit`, `runTest`, `requestRemove`,
  `confirmRemove`, `cancelRemoval`, `setDefault`, `isDefault`, `fieldId`, `fieldHintId`,
  `fieldErrorId`, `describedBy`, `valueOf`, `modelOptions`, `defaultModelId`, `idErrorKey`;
  `HarnessRecoverableGroupComponent` class/theme; `HarnessRecoveryCardComponent` class/theme and
  `displayTitle`, `statusKey`, `statusFallback`, `onResume`, `onDismiss`, `onResumeAll`,
  `onDismissAll`, `onAcknowledge`; `HarnessPlanTableComponent` theme doc/README;
  `HarnessRunnersPage` class/theme; `HarnessUsagePage` class/theme;
  `HarnessCostAttributionPage` class/theme, `STACK_COLORS`, `StackSegment.offsetPct`,
  `stackedProjects`, `stackedDays`, `guardrailFlag`, `exportUsage`; READMEs of plan-table,
  provider-manager, recoverable-group, recovery-card; and every B3 `theme.ts` slot doc.
- Accessibility skill rerun results: global `accessibility-audit` scanner + contrast checker at
  head as above (29 fragment-level findings triaged, 21 serious / 8 moderate; 6/6 contrast pairs
  AA pass); boosters `fixing-accessibility` and `baseline-ui` static pass clean; visual
  verification `not visually verified`.
- Token report: implementer B3 line present (`not available`); reviewer token counts:
  `not available` (delegate harness exposes no token usage). `REPORT.md` `## Tokens` B3 reviewer
  line is the orchestrator's to fill per the task page.
- Gates match the accepted environment baseline; one blocking finding (F1 stale JSDoc on
  `selectProject`/`selectWorkspace`) with proof at head.

VERDICT: CHANGES REQUESTED
STATUS: DONE
