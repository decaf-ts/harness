# B2 reviewer report — round 2 (incremental)

Reviewer task: `working/harness-ui-b2-reviewer-round2.md` (page id
`01a28b96-7df7-72b1-8f65-c40595d5e89f`, read with `memory_read_page`, not truncated,
1579 chars). Scope is the incremental diff `ca38e2f..f2fd986` plus F5 only.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Round-1 base: `ca38e2f2092c30fbb95072e0e18b76da6ecfadaf`
- Head under review: `f2fd9865b1b4e80bf59ffc870ef0f0f32224f211` (`DECAF-895 fix(ui-harness): batch B2 review round 1, select labels, docs, aria-live and e2e selectors`)
- Incremental diff: 18 files, 116 insertions(+), 77 deletions(-)
- Working tree (tracked): `git diff --name-only` prints only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`; its only hunk is
  3 added lines inside `## Tokens` (lines 238-240). Untracked files are the pre-existing
  evidence/report artifacts plus this report. No other file was edited by this review.

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | exit 1, exactly the 3 accepted baseline `ERROR` blocks: `src/app/components/main/main.component.html:22` TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344, `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322; 0 new errors from B2, no bundle emitted (accepted environment) |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | 2 failed, 48 passed, 50 total; only accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b2-standards.test.ts` 6/6 passed (including the new select-name / single-`aria-live` test) |
| Scoped eslint (incremental) | `./node_modules/.bin/eslint <6 TS files changed in ca38e2f..f2fd986>` | exit 0 |
| Scoped eslint (full B2 TS/spec, round-1 scope) | `./node_modules/.bin/eslint <B2 TS files changed in 0aed148..f2fd986>` | exit 1, only the pre-existing config error `harness-project-settings.component.ts:93` (`@angular-eslint/component-class-suffix` not configured); unchanged from round 1, no new error |
| E2E syntax | `ts.transpileModule` over the 3 edited e2e files with diagnostics | `syntax ok` |
| Standards greps | GNU grep equivalents of `evidence/STANDARDS.md` §7 over the 7 B2 folders | BEM `__`/`--`: none; state `is-`/`has-`: none; legacy prefix `ct-/pe-/dsw-/dsl-/dcfh-`: none; non-`ngx-decaf-*` selectors: none; `style=`: none; `[style.`: none |
| Native-element acceptance | `grep -rn --include='*.html' -E '<(button\|input\|textarea\|select\|label\|option\|table\|img\|fieldset\|legend)\b' <seven B2 folders>` | only the 2 documented leftovers: `harness-scoped-integrations.component.html:62` `<option [value]="provider"></option>` and `harness-projects-page.component.html:286` `<table [class]="theme.table" data-testid="projects-table">` |
| data-testid floor | per-folder count vs base `11ac144` | project-settings 16→19, projects-page 48→48, scoped-credentials 20→20, scoped-integrations 19→19, workspace-picker 5→5, workspace-sessions-list 44→44, workspaces-page 56→56; no decrease |
| Scope diff | `git diff --name-only ca38e2f..f2fd986` and `git diff --name-only 0aed148..f2fd986` | incremental exactly the 18 expected files (7 B2 folders' HTML/README/TS, 3 e2e files, `b2-standards.test.ts`); full B2 head exactly the 39 B2-scope files; owner/B1/S1 paths (`AGENTS.md`, `src/frontend/angular.json`, app scss/tailwind/theme, `src/ui/harness/styles`, `src/ui/primitives`) zero diff |
| Accessibility scanner | `python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/a11y_scanner.py <folder> --format text` per B2 folder | 7 files scanned; 23 issues = 17 serious (`landmark-no-main` 7, `landmark-no-skip-link` 7, `heading-missing-h1` 3) + 6 moderate (`landmark-no-nav` 6); same fragment-level landmark/heading triage as round 1; 0 `aria-live`/label/table findings |
| Contrast checker | `python3 /home/demerson/development/saaskit/utils/ai/skills/accessibility-audit/scripts/contrast_checker.py <fg> <bg>` on the 6 B2 pairs | AA Normal Text PASS all 6: `#111827/#ffffff` 17.74:1, `#6b7280/#ffffff` 4.83:1, `#9ca3af/#030712` 7.93:1, `#ffffff/#5b2ecc` 7.76:1, `#15803d/#f0fdf4` 4.79:1, `#b91c1c/#fef2f2` 5.91:1 (AAA-normal failures on 3 pairs are irrelevant to the AA gate) |
| Theme/colour diff | `git diff ca38e2f..f2fd986 -- '*.scss' '*/theme.ts' '*.css'`; colour-literal grep over incremental diff | empty; `none` colour literals added/changed |
| Screenshots / visual | `evidence/screens/` absent | `not visually verified` (accepted environment: development build emits no bundle; no dev-server touch) |

## Round-1 findings re-run at head

### F1 — select labels (round-1 proof commands)

```
$ sed -n '22,35p;147,160p' src/ui/harness/projects/harness-project-settings/harness-project-settings.component.html
        <ngx-decaf-select
          [for]="projectSelectId()"
          [name]="projectSelectId()"
          [label]="'harness.projects.field.project'"
          [className]="theme.fieldControl"
          ...
          data-testid="settings-project-select"
        ></ngx-decaf-select>
...
          [name]="'visibility'"
          [formGroup]="form"
          [label]="'harness.projects.field.visibility'"
          [className]="theme.fieldControl"
          ...
          data-testid="settings-visibility-select"
        ></ngx-decaf-select>
...
          role="alert" aria-live="assertive"
```

```
$ sed -n '536,550p' src/ui/harness/projects/harness-projects-page/harness-projects-page.component.html
            <ngx-decaf-select
              [for]="visibilitySelectId()"
              [name]="'visibility'"
              [formGroup]="form"
              [label]="'harness.projects.field.visibility'"
              [className]="theme.fieldControl"
              [options]="visibilityOptions"
              [translatable]="true"
              data-testid="project-form-visibility"
            ></ngx-decaf-select>
```

```
$ sed -n '66,81p' src/ui/harness/projects/harness-scoped-integrations/harness-scoped-integrations.component.html
      <div [class]="theme.field">
        <ngx-decaf-select
          [for]="credentialSelectId()"
          [name]="credentialSelectId()"
          [label]="'harness.intBindings.field.credential'"
          [className]="theme.input"
          data-testid="integration-binding-credential"
          ...
        ></ngx-decaf-select>
      </div>
```

Additional check (all B2 selects now named; no external label targeting a select id):

```
$ grep -rn --include='*.html' "<ngx-decaf-select" src/ui/harness/projects src/ui/harness/workspaces
src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.html:23  (has [placeholder])
src/ui/harness/projects/harness-project-settings/harness-project-settings.component.html:22  ([label])
src/ui/harness/projects/harness-project-settings/harness-project-settings.component.html:145 ([label])
src/ui/harness/projects/harness-projects-page/harness-projects-page.component.html:537        ([label])
src/ui/harness/projects/harness-scoped-integrations/harness-scoped-integrations.component.html:67 ([label])
src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.html:91   ([label] + [placeholder])
src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-list.component.html:15/27 (not B2)

$ grep -rn "ngx-decaf-label" -A 3 src/ui/harness/projects src/ui/harness/workspaces --include='*.component.html' | grep -E "SelectId\(\)" || true
(no output)
```

Library source (unchanged, read-only reference) confirms `label()` switches the combobox to
`aria-labelledby="${inputId}-label"` and suppresses the `common.select` fallback; the label
component renders the translated text inside the host carrying that id:

```
$ sed -n '8,24p' /home/demerson/development/pdm/decaf/for-angular/src/lib/components/form-elements/select/select.component.html
      [id]="inputId()"
      role="combobox"
      ...
      [attr.aria-labelledby]="label() ? inputId() + '-label' : null"
      [attr.aria-label]="label() ? null : (placeholder() || 'common.select' | translate)"
...
$ cat /home/demerson/development/pdm/decaf/for-angular/src/lib/components/form-elements/label/label.component.html
<label [attr.for]="for() || null" [class]="elementClass">...<span>{{ displayLabel() | translate }}</span>...
$ sed -n '1,6p' /home/demerson/development/pdm/decaf/for-angular/src/lib/i18n/data/en.json
{ "common": { "select": "Select", ...
```

DOM-shape probe at head (chromium via Playwright):

```
base-shape combobox name=Visibility: 0
base-shape combobox name=Select: 1
head-shape combobox name=Visibility: 1
head-shape combobox aria-labelledby: uid-visibility-label
head-shape label text: Visibility
```

Result: F1 fixed. The four previously generic-named selects now expose their visible label name;
the picker select keeps its translated `[placeholder]` name, and the workspaces-page select
keeps both `[label]` and `[placeholder]`.

### F2 — stale/incorrect docs (round-1 proof commands)

```
$ grep -n "so a parent" src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.ts || echo "no match"
42: * {@link ControlValueAccessor}, so a parent `ReactiveFormsModule` form can bind
```

The round-1 stale line 89 (`Id applied to the inner select combobox so a parent `<label for>`
works.`) is gone; line 42 is the unrelated CVA sentence. (The fix report's `no match` output
for this command is inexact; the stale label-for claim itself is removed.)

```
$ grep -n "parent.*label for\|label for.*works" src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.ts || echo "no stale label-for claim"
no stale label-for claim

$ grep -n "dcf-.*ids\|verification contract" src/ui/harness/projects/harness-projects-page/harness-projects-page.component.ts
78: * `<uid>-workspace`, `<uid>-card-name-<id>`) are the verification contract.

$ grep -n 'aria-live="polite"' src/ui/harness/projects/harness-scoped-credentials/README.md src/ui/harness/projects/harness-scoped-integrations/README.md || echo "no match"
no match

$ grep -n "controlId" src/ui/harness/projects/harness-workspace-picker/README.md
24:  [controlId]="workspaceControlId()"  <!-- uid-derived id of the select combobox and the search/invalid prefix; default 'workspace-picker' -->
35:| `controlId` | `'workspace-picker'` | Input; id of the inner select combobox and the `<controlId>-search` / `<controlId>-invalid` prefixes. |
81:| `harness.projects.field.workspace` | Accessible name (`aria-label`, via `[placeholder]`) of the select combobox. The combobox is a `div role="combobox"`, so an external `<label for>` does not name it; consumers pass a uid-derived `controlId` and rely on this placeholder name. |
```

Updated docs checked against head behaviour: `HarnessWorkspacePickerComponent.controlId` JSDoc,
`HarnessProjectsPage` class JSDoc, and the seven B2 READMEs (select `[label]` / `[placeholder]`
name contract, uid-derived id contract, single `aria-live="assertive"` on confirm cards).
Result: F2 fixed; docs match the actual contract.

### F3 — duplicate `aria-live` (round-1 proof commands)

```
$ grep -rn --include='*.html' "aria-live" <B2 project/template folders> | grep -E "assertive|polite"
...scoped-credentials.component.html:193: role="alert" aria-live="assertive"
...projects-page.component.html:552:             role="alert" aria-live="assertive"
...scoped-integrations.component.html:191:       role="alert" aria-live="assertive"
...project-settings.component.html:160:          role="alert" aria-live="assertive"
...workspace-picker.component.html:42:           role="status" aria-live="polite"
(all other status/error lines are single `role="status" aria-live="polite"` or
 `role="alert" aria-live="assertive"` lines; no duplicate attribute remains)
```

```
$ node (Angular @angular/compiler parseTemplate duplicate-attribute scan over the 7 B2 folders)
parseTemplate errors: none
no duplicate attributes
```

Result: F3 fixed. Each confirm card keeps one `assertive`; status/warning regions keep one
`polite`; READMEs aligned.

### F4 — e2e selectors coherent with host to inner controls (round-1 proof commands)

```
$ grep -nE "locator\('\[data-testid=\"(project-form-(name|key|description|branch|visibility)|new-workspace-(path|title|project))\"\]'\)\.(fill|selectOption)" tests/e2e/saa-4622-first-open-flow.e2e.ts || echo "no host fill/selectOption left"
no host fill/selectOption left

$ grep -nE "\[data-testid=\"workspace-session-(sess-1|tab-[^\"]+)\"\]'\)\.toHaveAttribute" tests/e2e/phase2-screens-set2.e2e.ts || echo "no host aria assertions left"
no host aria assertions left

$ grep -n "settings-workspace\"\|#settings-workspace" tests/e2e/settings-plugins-ui.e2e.ts || echo "no #settings-workspace left"
no #settings-workspace left

$ grep -n "project-form-name\|project-form-key\|project-form-description\|project-form-branch\|project-form-visibility\|new-workspace-path\|new-workspace-title\|new-workspace-project\|new-workspace-submit" tests/e2e/saa-4622-first-open-flow.e2e.ts
903:    await page.locator('[data-testid="project-form-name"] input').fill(PROJECT_NAME);
904:    await page.locator('[data-testid="project-form-key"] input').fill(PROJECT_KEY);
906:      .locator('[data-testid="project-form-description"] textarea')
909:      .locator('[data-testid="project-form-branch"] input')
912:      '[data-testid="project-form-visibility"]',
951:    await page.locator('[data-testid="new-workspace-path"] input').fill(workspacePath);
952:    await page.locator('[data-testid="new-workspace-title"] input').fill(WORKSPACE_TITLE);
953:    const projectSelect = page.locator('[data-testid="new-workspace-project"]');
961:    await page.locator('[data-testid="new-workspace-submit"] button').click();

$ grep -n "workspace-session-sess-1\|workspace-session-tab-" tests/e2e/phase2-screens-set2.e2e.ts
3387:      page.locator('[data-testid="workspace-session-sess-1"] button'),
3401:    await page.locator('[data-testid="workspace-session-tab-files"] button').click();
3403:      page.locator('[data-testid="workspace-session-tab-files"] button'),
3411:    await page.locator('[data-testid="workspace-session-tab-checks"] button').click();
3417:    await page.locator('[data-testid="workspace-session-tab-usage"] button').click();
3427:    await page.locator('[data-testid="workspace-session-tab-graph"] button').click();
3466:      await page.locator(`[data-testid="workspace-session-tab-${tab}"] button`).click();
3469:          `[data-testid="workspace-session-tab-${tab}"] button`,
3505:      await page.locator('[data-testid="workspace-session-tab-files"] button').click();
3540:        "workspace-session-sess-1",
3541:        "workspace-session-tab-graph",
```

DOM-shape probe at head (chromium via Playwright):

```
inner input fill: Probe
inner textarea fill: Desc
visibility option count: 1
inner session button aria-current: true
picker combobox tabindex: -1
picker combobox aria-disabled: true
picker option host text: Scratch workspace — /scratch
tabToFocus resolved testid: workspace-session-sess-1
```

Assertion review of the incremental e2e diff: the freeze test keeps the same freeze claim on
the non-native combobox (`tabindex="0"` enabled; `aria-disabled="true"` + `tabindex="-1"` +
inner search `toBeDisabled()` frozen; frozen click must not expose the `Other workspace`
option; selected text remains `Scratch workspace`, unique to ws-2 in the fixture; confirm
text `ws-2`, `workspaceCalls` empty, confirm posts `{ workspaceId: "ws-2", reassign: true }`);
the workspace/page forms keep the same persistence assertions including
`createdProject["visibility"] === "private"`; `tabToFocus` maps the focused inner button to
the nearest `[data-testid]` ancestor and only the same four session-surface testids are
requested. Result: F4 fixed; no assertion weakened.

### F5 — implementer B2 entry in `REPORT.md` `## Tokens`

```
$ sed -n '230,240p' workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md
## Tokens

- planner: not available
...
- implementer B1 fix round 1 ... input 855863, output 44815, cache read 7635278
- reviewer B1 round 2 (claudep/fable, model DeepSeek-V4.1-Flash, transcript via `session-usage.py`): input 683854, output 66567, cache read 12682446
- implementer B2 (claudep/opus, model DeepSeek-V4.1-Flash, transcript via `session-usage.py`): input 1636078, output 132368, cache read 61703290; commit-only run input 210930, output 1945
- reviewer B2 round 1 (claudep/fable, model DeepSeek-V4.1-Flash, transcript via `session-usage.py`): input 1014115, output 101330, cache read 32657960
```

```
$ git diff --name-only
workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md
$ git diff --stat
 workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md | 3 +++
$ git diff
@@ -235,6 +235,9 @@ ...
+- reviewer B1 round 2 ...
+- implementer B2 ...
+- reviewer B2 round 1 ...
```

The tracked working-tree diff is only 3 added lines inside `## Tokens` (lines 238-240; the
section ends before `## Implementer report — slice S1`). F5 satisfied: `## Tokens` holds the
B2 lines (implementer B2 and reviewer B2 round 1). The pre-existing uncommitted `REPORT.md`
edit is explicitly allowed by the task page.

## Fix-introduced problem-class check

- **ARIA on non-focusable hosts:** none added. The diff removes duplicate `aria-live` on
  existing role=alert/status regions; the new select naming puts `aria-labelledby` on the
  focusable `div role="combobox"` (`tabindex` 0/-1) inside the library; e2e `aria-current` /
  `aria-selected` assertions now address the inner focusable `button` (the templates still
  apply them via `harnessInnerAria` on `ngx-decaf-button`).
- **Shared ids:** no authored ids changed; every control id remains uid-derived, and the
  library's internal label id is `${inputId()}-label` (unique per instance: `<uid>-project-label`,
  `<uid>-visibility-label`, `<uid>-new-workspace-project-label`), with the external duplicate
  `<label for>` removed. No fixed `dcf-` control ids remain in B2 component code.
- **Weakened assertions:** no test removed; test count 48 passed + 2 accepted failures = 50
  (round 1: 47 + 2 = 49) with one added guard test. E2E interactions rewritten to inner
  controls preserve the same state claims (checked line-by-line in the incremental diff).
- **Stale docs:** updated docs match head; no remaining stale label-for/`dcf-` id/polite-only
  confirmation claims.
- **WCAG 2.2 AA:** select accessible names verified by probe (four selects moved from generic
  "Select" to their visible labels; picker placeholder name unchanged); duplicate live-region
  attributes removed; contrast unchanged and AA-passing; scanner findings are the same
  fragment-level landmark/heading false positives accepted in round 1.

## Notes (non-blocking)

- Visual verification remains `not visually verified` (accepted environment). Source-level
  observation for a future visual pass: `ngx-decaf-select` forwards `[className]` to its
  internal `<ngx-decaf-label>` (`for-angular/src/lib/components/form-elements/select/select.component.html:217,306`),
  and the four newly `[label]`-named project selects pass `theme.fieldControl` / `theme.input`
  as `[className]`, so the internal label receives the control surface classes
  (`min-h-9`, border, background, padding) in addition to its label classes. This is not one
  of the round-1 problem classes, has no runtime visual proof in the accepted environment,
  and is reported for the next visual/browser pass rather than as a blocking finding.
- The new `b2-standards.test.ts` select-name guard regex
  (`harness-(project-settings|projects-page|scoped-integrations|workspace-picker)`) does not
  include `harness-workspaces-page`; its select currently passes because it carries both
  `[label]` and `[placeholder]`. Widening the regex would make the guard match its name.
- Pre-existing e2e stale `.harness-*__*` class-selector debt noted in round 1 remains
  unchanged/out of scope for this incremental review.

## Completion summary

- Files created/changed by this review: only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B2-REVIEWER-REPORT-round2.md`.
- Documented symbols checked: `HarnessWorkspacePickerComponent.controlId` JSDoc;
  `HarnessProjectsPage` class JSDoc; README contracts of `harness-project-settings`,
  `harness-projects-page`, `harness-scoped-credentials`, `harness-scoped-integrations`,
  `harness-workspace-picker`, `harness-workspace-sessions-list`, `harness-workspaces-page`.
- Accessibility skill rerun results: global `accessibility-audit` scanner and
  `contrast_checker.py` as above; no new real Critical/Serious WCAG 2.2 A/AA violation in the
  incremental diff; visual verification `not visually verified`.
- Token report: not available (delegate harness exposes no token usage).
- Round-1 proof commands re-run at head and quoted above; F1-F5 fixed; gates match the
  accepted environment baseline; no blocking finding.

VERDICT: APPROVED
STATUS: DONE
