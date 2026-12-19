# B2 reviewer report — harness UI batch B2 (projects + workspaces pages, 7 folders)

Reviewer task: batch B2 only, per
`workdocs/ai/specs/features/harness-ui-tokens-and-elements/REVIEWER-PROMPT.md` as narrowed by the
reviewer task page (`working/harness-ui-b2-reviewer.md`, page id
`01a28b89-f2ba-70d0-a21f-a44e9af398bf`, not truncated). S1 (`73ef8b0`) and B1 (`c87aefe`,
`0aed148`) were not re-reviewed; batches B3–B18 are not delivered and are not reported missing.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head under review: `ca38e2f2092c30fbb95072e0e18b76da6ecfadaf` (`DECAF-895 refactor(ui-harness): batch B2 native elements and standards`), diff `0aed148..ca38e2f` (39 files)
- Working tree: no tracked edits; untracked files are the pre-existing evidence/report artifacts plus this report
- Owner `AGENTS.md` edit: not present/touched; zero diff in `AGENTS.md`, `src/frontend/angular.json`, `src/frontend/src/global.scss`, `tailwind.css`, `theme/variables.scss`, `src/ui/harness/styles`, `src/ui/primitives` against `0aed148`

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | exit 0 |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | exit 1, exactly 3 `ERROR` lines, all accepted baseline: `src/app/components/main/main.component.html:22` TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344, `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322; 0 new errors from B2; no bundle emitted (accepted environment) |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | 2 failed, 47 passed, 49 total: only `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b2-standards.test.ts` 5/5 passed |
| Scoped eslint | `./node_modules/.bin/eslint <B2 changed TS/spec files>` | exit 1: only the pre-existing config error `harness-project-settings.component.ts:93` (`@angular-eslint/component-class-suffix` not configured); no new errors |
| Standards greps | GNU `grep -rnP` equivalents of STANDARDS §7 over the seven B2 folders: BEM `__`/`--`, `is-`/`has-`, `ct-/pe-/dsw-/dsl-/dcfh-`, `styles:`/`template:` (non-spec), `style=`, `[style.`, non-`ngx-decaf-*` selectors | zero matches; every folder has `theme.ts`; every component has `@Dynamic()` and `ngx-decaf-*` selector |
| Native-element acceptance | `grep -rn '<(button\|input\|textarea\|select\|label\|option\|table\|img\|fieldset\|legend)\b' <seven B2 folders> -g '*.html'` | only 2 documented leftovers: `harness-scoped-integrations.component.html:62` `<option [value]="provider"></option>` inside the `<datalist>` and `harness-projects-page.component.html:286` native activity `<table>`; matches REPORT.md flagged decisions |
| data-testid floor | per-folder counts vs base `11ac144` | project-settings 16→19, projects-page 48→48, scoped-credentials 20→20, scoped-integrations 19→19, workspace-picker 5→5, workspace-sessions-list 44→44, workspaces-page 56→56; no decrease |
| Scope diff | `git diff --name-only 0aed148..ca38e2f` | exactly the 7 B2 folders' files + `tests/unit/frontend/harness-ui/b2-standards.test.ts` + `tests/e2e/phase2-screens-set2.e2e.ts` + `REPORT.md` + `evidence/B2-IMPLEMENTER-REPORT.md`; nothing else changed (owner/B1/S1 paths zero diff) |
| Accessibility scanner | `python3 .../accessibility-audit/scripts/a11y_scanner.py <folder> --format text` per B2 folder | 7 files scanned; 23 issues = 17 serious (`landmark-no-main` 7, `landmark-no-skip-link` 7, `heading-missing-h1` 3) + 6 moderate (`landmark-no-nav` 6); all are fragment-level landmarks/heading checks on component fragments embedded in the shell (same triage as REPORT.md B2 row); 0 `aria-live-missing` / `table-no-caption` left. Scanner does not resolve Angular host bindings (see F1/F3) |
| Contrast checker | `python3 .../contrast_checker.py <fg> <bg>` on the 6 B2 pairs (`#111827/#ffffff`, `#6b7280/#ffffff`, `#9ca3af/#030712`, `#ffffff/#5b2ecc`, `#15803d/#f0fdf4`, `#b91c1c/#fef2f2`) | AA Normal Text PASS all 6 |
| Theme colour diff | palette-token extraction over B2 theme/template files base vs head | no colour value changed; only removed BEM/legacy hooks (one unused outline utility removed in scoped-integrations template) |
| Screenshots / visual | `evidence/screens/` absent | `not visually verified` (accepted environment: development build emits no bundle) |

Accessibility skills rerun (global `accessibility-audit` scripts above; booster
`fixing-accessibility` manual pass over every changed template; booster `baseline-ui` review):
the scanner/contrast baseline is clean of real Critical/Serious fragment-level issues, but the
manual `fixing-accessibility` pass found the select label association/name defect (F1) and the
duplicate/redundant live-region ARIA (F3); `baseline-ui` found no new spacing/motion/gradient
issue (no motion changed, existing geometry preserved).

## Scope and structure verification

- Folder map matches `evidence/STANDARDS.md` §6 B2 and `evidence/ELEMENTS.md` §4 B2: the seven
  folders above. `harness-project-settings`/`harness-projects-page`/`harness-scoped-credentials`/
  `harness-scoped-integrations`/`harness-workspace-picker` under `harness/projects`, and
  `harness-workspace-sessions-list`/`harness-workspaces-page` under `harness/workspaces`.
- Every B2 component class has `@Dynamic()`, an `ngx-decaf-*` selector, `templateUrl`,
  `styleUrl`; all component scss files keep only `:host` geometry (`harness-project-settings`,
  `harness-scoped-credentials`, `harness-scoped-integrations`, `harness-workspace-picker`,
  `harness-workspace-sessions-list`: `:host { display: block; }`; projects-page and
  workspaces-page add only `:host` height/overflow rules).
- All seven theme files keep only the non-BEM root hooks (`dcf-harness-project-settings`,
  `dcf-harness-projects-page`, `dcf-harness-credentials`, `dcf-harness-int-bindings`,
  `dcf-harness-workspace-picker`, `dcf-harness-sessions-list`, `dcf-harness-workspaces`); zero
  BEM/legacy hooks remain in templates, themes, scss, specs or docs.
- All seven sibling specs changed in the same commit; test counts unchanged (22/23/22/21/14/25/31),
  queries migrated to role/data-testid/inner-control helpers, option-click interactions for
  `ngx-decaf-select`/`ngx-decaf-checkbox`; no test removed or weakened in the reviewed diffs.
- Cross-batch migrations done: `harness-workspaces-page.component.spec.ts` `.harness-file-preview__pre`
  → `[data-testid="harness-file-preview-pre"]` (target exists in
  `harness-file-preview.component.html:57,123`); `tests/e2e/phase2-screens-set2.e2e.ts` removed
  `.harness-workspace-session__*` selectors — but see F4 for incomplete e2e coherence.
- READMEs updated for all seven folders; `REPORT.md` `## Accessibility audit` has the B2 row;
  flagged decisions (native activity table, datalist `<option>`, uid-derived ids, ungrouped key,
  library controls + `HarnessInnerAriaDirective`) are recorded and were followed, not silently
  reversed.

## Flagged decisions

All five flagged decisions in `evidence/B2-IMPLEMENTER-REPORT.md` are sound: the activity table
and datalist exceptions are documented native exceptions per `ELEMENTS.md` §2; uid-derived ids
match the B1 F2 lesson; the ungrouped key rename clears the BEM grep; the library-control +
`HarnessInnerAriaDirective` pattern is consistent with the B1 fix (no library fork).

## Blocking findings

### F1 — Select controls lose their visible label association and 4 expose the generic name "Select"

**Command run at head:**

```
$ sed -n '22,35p;147,160p' src/ui/harness/projects/harness-project-settings/harness-project-settings.component.html
$ sed -n '536,550p' src/ui/harness/projects/harness-projects-page/harness-projects-page.component.html
$ sed -n '66,81p' src/ui/harness/projects/harness-scoped-integrations/harness-scoped-integrations.component.html
```

Output: each of these four `ngx-decaf-select` blocks has an external
`<ngx-decaf-label [for]="...">` and a `ngx-decaf-select` **without** `[label]` or
`[placeholder]`:

```
harness-project-settings.component.html:26  <ngx-decaf-select [for]="projectSelectId()" ... data-testid="settings-project-select">
harness-project-settings.component.html:152 <ngx-decaf-select [for]="visibilitySelectId()" ... data-testid="settings-visibility-select">
harness-projects-page.component.html:541   <ngx-decaf-select [for]="visibilitySelectId()" ... data-testid="project-form-visibility">
harness-scoped-integrations.component.html:71 <ngx-decaf-select [for]="credentialSelectId()" ... data-testid="integration-binding-credential">
```

**Library source (read-only reference):**

```
$ sed -n '8,24p' /home/demerson/development/pdm/decaf/for-angular/src/lib/components/form-elements/select/select.component.html
    <div
      #comboboxEl
      [id]="inputId()"
      role="combobox"
      ...
      [attr.aria-labelledby]="label() ? inputId() + '-label' : null"
      [attr.aria-label]="
        label() ? null : (placeholder() || 'common.select' | translate)
      "
...
$ cat /home/demerson/development/pdm/decaf/for-angular/src/lib/components/form-elements/label/label.component.html
<label [attr.for]="for() || null" ...>
$ sed -n '1,6p' /home/demerson/development/pdm/decaf/for-angular/src/lib/i18n/data/en.json
{ "common": { "select": "Select", ...
```

`ngx-decaf-select` renders a `<div role="combobox">`, not a labelable native control; a
`<label for>` pointing at that div does not name it, and with no `[label]` and no `[placeholder]`
the combobox's `aria-label` falls back to `common.select` ("Select"/"Selecionar").
Playwright probe of the head markup shape:

```
$ node -e '<chromium probe: <label for="uid-visibility">Visibility</label><div id="uid-visibility" role="combobox" ... aria-label="Select">private</div>>'
getByRole combobox name=Visibility: 0
getByRole combobox name=Select: 1
```

Base was a native `<select>` with a working `<label for>` (and base workspace picker also had
`aria-label="harness.projects.field.workspace"`), so the visible label named the control at base;
head gives screen-reader users "Select" for Project / Visibility / Visibility / Credential
(WCAG 2.2 2.5.3 Label in Name — accessible name does not contain the visible label; 1.3.1 /
3.3.2 / 4.1.2 — label not programmatically associated). The other two selects (workspace picker,
new-workspace project) pass a `[placeholder]` equal to the label key and therefore expose the
matching name, but their `<label for>` is still ineffective for the same div-combobox reason.

**Required output:** `evidence/STANDARDS.md:373-381` R9 (“labels for every
input/select/textarea”; accessible name; WCAG 2.2 AA) and `checks.md` C44 (“static WCAG checks
over changed templates confirm ... labels for form controls”). Fix direction: bind the library's
`[label]` input on these selects (the library renders an internal label with the matching id and
uses `aria-labelledby`; verified in `select.component.spec.ts:492-501`), or at minimum supply
`[placeholder]` and an `aria-labelledby`/label association; remove the ineffective external
`<label for>` duplicate and keep the uid-derived ids. Update the README claims that a parent
`<label for>` works and the `workspace-picker` `controlId` comment (F2).

### F2 — Stale/incorrect docs after the B2 behaviour changes

**Commands run at head:**

```
$ grep -n "so a parent" src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.ts
89:  /** Id applied to the inner select combobox so a parent `<label for>` works. */

$ grep -n "dcf-.*ids\|verification contract" src/ui/harness/projects/harness-projects-page/harness-projects-page.component.ts
76: * `dcf-` ids) are the verification contract.

$ grep -n 'aria-live="polite"' src/ui/harness/projects/harness-scoped-credentials/README.md src/ui/harness/projects/harness-scoped-integrations/README.md
src/ui/harness/projects/harness-scoped-credentials/README.md:114:| `credential-remove-confirm-<key>` | Inline confirmation (`role="alert"`, `aria-live="polite"`). |
src/ui/harness/projects/harness-scoped-integrations/README.md:127:| `integration-binding-remove-confirm-<provider>` | Inline confirmation (`role="alert"`, `aria-live="polite"`). |
```

`harness-workspace-picker.component.ts:89` documents the old native-`<select>` behaviour: the
`controlId` id is applied to a `div role="combobox"` and a parent `<label for>` does not work
(F1). `harness-projects-page.component.ts:75-76` still names the `dcf-` ids as the verification
contract although B2 replaced every authored `dcf-` id with uid-derived ids (the README body was
updated; this class JSDoc and the README heading `data-testid and dcf- id contract` were not).
The credential/integration README rows describe only `aria-live="polite"` while the head
templates now also carry `aria-live="assertive"` (and duplicate it, F3). Also the workspace-picker
README usage snippet still shows the old fixed `controlId="settings-workspace"` instead of a
uid-derived consumer id.

**Required output:** Common rule 1 (“A changed signature or behaviour whose doc comment still
describes the old one is a finding”) and `evidence/STANDARDS.md` R10 (“touched README.md/component
docs updated”). Update the JSDoc/README wording to the actual head contract (uid-derived ids,
`ngx-decaf-select` label/placeholder accessible-name contract, single live-region attribute).

### F3 — Duplicate `aria-live` attributes in 5 B2 templates

**Commands run at head:**

```
$ grep -n "aria-live" <B2 templates> | grep -E "assertive|polite"
harness-project-settings.component.html:166: role="alert" aria-live="assertive"
harness-project-settings.component.html:167: aria-live="polite"
harness-projects-page.component.html:555: role="alert" aria-live="assertive"
harness-projects-page.component.html:556: aria-live="polite"
harness-scoped-credentials.component.html:193: role="alert" aria-live="assertive"
harness-scoped-credentials.component.html:194: aria-live="polite"
harness-scoped-integrations.component.html:194: role="alert" aria-live="assertive"
harness-scoped-integrations.component.html:195: aria-live="polite"
harness-workspace-picker.component.html:42: role="status" aria-live="polite"
harness-workspace-picker.component.html:43: aria-live="polite"

$ node -e '<@angular/compiler parseTemplate duplicate-attribute scan>'
src/.../harness-project-settings.component.html [{"line":164,"name":"div","dup":["aria-live"]}]
src/.../harness-projects-page.component.html [{"line":553,"name":"div","dup":["aria-live"]}]
src/.../harness-scoped-credentials.component.html [{"line":191,"name":"div","dup":["aria-live"]}]
src/.../harness-scoped-integrations.component.html [{"line":192,"name":"div","dup":["aria-live"]}]
src/.../harness-workspace-picker.component.html [{"line":39,"name":"p","dup":["aria-live"]}]
```

Base had a single `aria-live="polite"` on the four confirm cards and no `aria-live` on the
picker status; B2 added the first `aria-live="assertive"` (or a second `"polite"`) and left the
existing one in place. Duplicate attributes are invalid HTML and leave ambiguous live-region
politeness (`role="alert"` + both `assertive` and `polite`), and the README rows still say polite
(F2). This is also the booster `fixing-accessibility` rule against redundant ARIA.

**Required output:** one `aria-live` per live region (use `assertive` for the error/confirm
`role="alert"` regions or drop the explicit attribute and let `role="alert"` imply it; keep
`polite` for status regions), remove the duplicate lines, and align the READMEs.

### F4 — E2E selectors/assertions are not coherent with the B2/B1 host-to-inner-control templates

**Commands/probe at head:**

```
$ grep -n "project-form-name\|project-form-key\|project-form-description\|project-form-branch\|project-form-visibility\|new-workspace-path\|new-workspace-title\|new-workspace-project\|new-workspace-submit" tests/e2e/saa-4622-first-open-flow.e2e.ts
903: await page.locator('[data-testid="project-form-name"]').fill(PROJECT_NAME);
...
912: await page.locator('[data-testid="project-form-visibility"]').selectOption("private");
947-949: new-workspace-path/title .fill(...); new-workspace-project .locator('option[value=...]')/.selectOption(...)
```

At head those testids are on `ngx-decaf-input` / `ngx-decaf-select` hosts
(`harness-projects-page.component.html:465-549`, `harness-workspaces-page.component.html:52-105`),
and the library renders inner `<input>`/`<textarea>`/`<div role="combobox">` with
`<div role="option">` (no native `<option value>`). Playwright probe against the head DOM shape:

```
$ node -e '<Playwright probe: <ngx-decaf-input data-testid="project-form-name"><div><input id="uid-name"></div></ngx-decaf-input> ...>'
fill host fails: locator.fill: Error: Element is not an <input>, <textarea>, <select> or [contenteditable] and does not have a role allowing [aria-readonly]
host aria-current: null
inner button aria-current: true
host aria-selected: null
inner button aria-selected: true
```

`tests/e2e/saa-4622-first-open-flow.e2e.ts:903-954` therefore breaks on `.fill()`/
`.selectOption()`/`option[value]`. In `tests/e2e/phase2-screens-set2.e2e.ts` (the file B2
migrated) the attribute assertions still target the library host instead of the inner control:
`workspace-session-sess-1` `aria-current` (`:3384-3385`), `workspace-session-tab-files`
`aria-selected` (`:3398-3401`), `workspace-session-tab-${tab}` `aria-selected` (`:3463-3468`),
and `tabToFocus` (`:3293-3320`, `:3536-3541`) reads `data-testid` off `document.activeElement`
which is the inner `<button>` (the host carries the testid; B1 moved `aria-current`/
`aria-selected` to the inner button via `HarnessInnerAriaDirective`). The probe confirms host
`aria-current`/`aria-selected` are `null` while the inner button carries them. Also
`tests/e2e/settings-plugins-ui.e2e.ts:1029-1034` still targets `#settings-workspace` (base native
select id; head combobox id is `<uid>-workspace`) and treats the picker search testid as a native
disabled input (head testid is on the `ngx-decaf-input` host).

**Required output:** B2 task page requires “specs and e2e selectors coherent with the templates
without weakened assertions”. Migrate these e2e interactions to the inner controls (`.fill`
inner `input`/`textarea`, click the combobox and click `[role="option"]`, or assert on
`.locator('button')`/inner input for `aria-current`/`aria-selected` and update `tabToFocus`), or
move the `data-testid` to the inner control through the directive; keep the same assertions.
Note: `settings-plugins-ui.e2e.ts`, `workspace-bindings.e2e.ts`, `p9v-ui-live-*.e2e.ts`,
`phase2-p6-*.e2e.ts` and `workspace-sidebar-journey.e2e.ts` also carry pre-existing stale
`.harness-*__*` class selectors that were not present at base (out-of-scope debt; see Notes).

### F5 — Missing implementer B2 entry in `REPORT.md` `## Tokens`

**Command run at head:**

```
$ sed -n '230,240p' workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md
## Tokens
- planner: not available
- implementer S1 ...
- reviewer S1 ...
- implementer B1 ...
- reviewer B1 round 1 ...
- implementer B1 fix round 1 ...
```

There is no implementer B2 line in the `## Tokens` list; the only B2 token line is
`### Tokens` inside the appended implementer report (`REPORT.md:774`, “input: not available,
output: not available”). Common rule 2 requires the implementer's `## Tokens` line in
`## Tokens` (non-estimated); add `- implementer B2: input: not available, output: not available
(harness exposes no token usage)` after the reviewer B2/implementer B2 run line.

## Notes (non-blocking)

- `harness-workspace-picker.component.html:41-43` and the four confirm cards use duplicate
  `aria-live` (F3); the scanner does not detect duplicate attributes.
- `harness-workspace-picker` README usage snippet line 24 still uses the old
  `controlId="settings-workspace"` example; it works if a consumer passes it, but consumers now
  pass uid-derived ids; update for consistency.
- Pre-existing e2e debt (present at base 11ac144; no B2 fix requested here): stale
  `.harness-projects__*`, `.harness-workspaces__*`, `.harness-workspace-picker__*`,
  `.harness-project-settings__fact` class selectors in `settings-plugins-ui.e2e.ts`,
  `workspace-bindings.e2e.ts`, `p9v-ui-live-*.e2e.ts`, `phase2-p6-*.e2e.ts`,
  `workspace-sidebar-journey.e2e.ts`, `saa-4622-first-open-flow.e2e.ts` (later lines).
  Recommend a follow-up ticket for the decaf e2e selector sweep; B2's F4 is limited to the
  selectors/interactions its host migration broke.
- The native activity table and datalist `<option>` flagged decisions remain accepted per
  `ELEMENTS.md` §2 (both are documented exceptions; the datalist is bound to the inner input
  through `[harnessInnerAria]="{ list: providerListId() }"`).
- `HarnessInnerAriaDirective` is now consumed from B2 folders; it still lives under
  `harness/shell/harness-rail` (B1 ownership). No functional issue; consider moving it to a
  shared harness utility folder in a later batch (B1 round-2 note).
- The post-build `dist/client2/browser/styles.css` absent / `tokens-css.test.ts` `[C1]`/`[C10]`
  failures are the accepted environment baseline; visual verification remains `not visually
  verified` (no screenshots; accepted by owner in the task page).

## Completion summary

- Files created/changed by this review: only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B2-REVIEWER-REPORT.md`.
- Documented symbols checked: `HarnessProjectSettings` (uid id computeds 147-157, `projectOptions`,
  `visibilityOptions`, `focusDescription`, class JSDoc 47-72); `HarnessProjectsPage`
  (`searchInputId`→`workspaceControlId` 196-210, `cardNameId`, `onSearchValue` 235-241,
  `focusName`, class JSDoc 62-79 — stale `dcf-` ids line 76, F2); `HarnessScopedCredentialsComponent`
  (`keyInputId`→`descriptionInputId` 142-148, `patchDraft(field, value)`, class JSDoc);
  `HarnessScopedIntegrationsComponent` (`providerListId` 165, `credentialSelectOptions` 182-188,
  `patchDraft(field, value)`, `patchEnabledValue` 365, class JSDoc); `HarnessWorkspacePickerComponent`
  (`controlId` doc 89 — stale label-for claim F2, `searchInputId`, `selectOptions`,
  `onSearchValue`, `onSelectValue`); `HarnessWorkspacesPage` (`dialogTitleId`→`folderNameInputId`
  256-264, `projectOptions` 267, `sessionCheckId` 280, class JSDoc); `HarnessWorkspaceSessionsList`
  (`searchInputId` 210, `handleSearchInputValue`, `focusSearchInput`, `UNGROUPED_KEY`, class JSDoc).
  Theme interfaces/consts and all seven README contract tables/gotchas checked; B2 `README.md`
  rows for credential/integration confirmations need the F2/F3 wording fix.
- Accessibility skill rerun results: global `accessibility-audit` scanner (`a11y_scanner.py` per
  B2 folder) → 17 serious/6 moderate, all fragment-level `landmark-*`/`heading-missing-h1`
  false positives on component fragments embedded in the shell (triaged); `contrast_checker.py`
  on 6 B2 pairs → AA Normal Text PASS all; booster `fixing-accessibility` manual pass → F1
  label association / 2.5.3 and F3 duplicate/redundant `aria-live`; booster `baseline-ui` → no
  new spacing/motion/gradient issue, no new visual change outside palette-preserving hook
  removal. Visual verification: `not visually verified`.
- Token report: `## Tokens` line for implementer B2 missing (F5); reviewer B2 token counts: not
  available (delegate harness exposes no token usage).
- Documented-symbol focus: F1/F2/F3/F5 must be fixed before approval; F4 e2e selectors must be
  brought back in line with the host/inner-control templates.

VERDICT: CHANGES REQUESTED
STATUS: DONE
