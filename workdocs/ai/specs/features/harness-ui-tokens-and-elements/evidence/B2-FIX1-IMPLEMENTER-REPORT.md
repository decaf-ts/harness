# B2 fix round 1 implementer report

Task page: `working/harness-ui-b2-fix1.md` (`page_id` `01a28b92-186b-7052-ba53-304adc01654e`).
Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`.
Branch: `spec/harness-ui-tokens-and-elements`.
Commit: `f2fd9865b1b4e80bf59ffc870ef0f0f32224f211` (`DECAF-895 fix(ui-harness): batch B2 review round 1, select labels, docs, aria-live and e2e selectors`) on top of `ca38e2f`. Never amended, never pushed. `REPORT.md` (including its `## Tokens` section, F5) was not edited; its pre-existing working-tree modification was not staged.

## Findings

### F1 — select controls lost visible label association / exposed generic name "Select"

Removed the ineffective external `<ngx-decaf-label [for]="...">` before each select and bound the library `[label]` input instead. The library renders the internal label (`<inputId>-label`) and sets `aria-labelledby` on the `div role="combobox"`; the uid-derived `[for]`/`[name]` ids stay unchanged.

- `harness-project-settings.component.html`: project select `[label]="'harness.projects.field.project'"`; visibility select `[label]="'harness.projects.field.visibility'"`.
- `harness-projects-page.component.html`: visibility select `[label]="'harness.projects.field.visibility'"`.
- `harness-scoped-integrations.component.html`: credential select `[label]="'harness.intBindings.field.credential'"`.
- `harness-workspaces-page.component.html`: new-workspace project select `[label]="'harness.workspaces.field.project'"` (keeps its `[placeholder]`).
- `harness-workspace-picker.component.html`: unchanged markup; its select already exposes the matching accessible name from `[placeholder]="'harness.projects.field.workspace' | translate"`. No external `<label for>` targets it.
- `b2-standards.test.ts`: added a guard that every B2 select tag contains `[label]` or `[placeholder]` and that no template element repeats `aria-live`.

Proof command run at head:

```
$ sed -n '22,35p;142,156p' src/ui/harness/projects/harness-project-settings/harness-project-settings.component.html
        <ngx-decaf-select
          [for]="projectSelectId()"
          [name]="projectSelectId()"
          [label]="'harness.projects.field.project'"
          [className]="theme.fieldControl"
          [options]="projectOptions()"
          [value]="selectedId() ?? ''"
          [translatable]="false"
          data-testid="settings-project-select"
          (changeEvent)="selectProject(($event.value ?? '').toString())"
        ></ngx-decaf-select>
      </div>

      @if (selectedProject(); as project) {
      </div>

      <div [class]="theme.field">
        <ngx-decaf-select
          [for]="visibilitySelectId()"
          [name]="'visibility'"
          [formGroup]="form"
          [label]="'harness.projects.field.visibility'"
          [className]="theme.fieldControl"
          [options]="visibilityOptions"
          [translatable]="true"
          data-testid="settings-visibility-select"
        ></ngx-decaf-select>
      </div>

$ sed -n '536,548p' src/ui/harness/projects/harness-projects-page/harness-projects-page.component.html
          <div [class]="theme.field">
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
          </div>

$ sed -n '66,78p' src/ui/harness/projects/harness-scoped-integrations/harness-scoped-integrations.component.html
      <div [class]="theme.field">
        <ngx-decaf-select
          [for]="credentialSelectId()"
          [name]="credentialSelectId()"
          [label]="'harness.intBindings.field.credential'"
          [className]="theme.input"
          data-testid="integration-binding-credential"
          [options]="credentialSelectOptions()"
          [value]="draft().credentialBindingId"
          [translatable]="false"
          (changeEvent)="patchDraft('credentialBindingId', (($event.value ?? '').toString()))"
        ></ngx-decaf-select>
      </div>

$ sed -n '90,103p' src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.html
        <div [class]="theme.field">
          <ngx-decaf-select
            [for]="projectSelectId()"
            [name]="projectSelectId()"
            [label]="'harness.workspaces.field.project'"
            [className]="theme.fieldControl"
            data-testid="new-workspace-project"
            [options]="projectOptions()"
            [value]="newProjectId()"
            [placeholder]="'harness.workspaces.field.project' | translate"
            [translatable]="false"
            (changeEvent)="newProjectId.set(($event.value ?? '').toString())"
          ></ngx-decaf-select>
        </div>

$ grep -rn "ngx-decaf-label" -A 3 src/ui/harness/projects src/ui/harness/workspaces --include=*.component.html | grep -E "SelectId\(\)" || true
(no output)
```

Playwright DOM-shape probe of the fixed combobox contract (`aria-labelledby` target renders the label):

```
combobox click ok; aria-labelledby: uid-vis-label label: Visibility
```

### F2 — stale / incorrect docs

- `harness-workspace-picker.component.ts`: `controlId` JSDoc now describes the combobox id / `-search` / `-invalid` prefix and the `[placeholder]` accessible-name contract (removed the old parent `<label for>` claim).
- `harness-workspace-picker/README.md`: usage snippet switched to a uid-derived `[controlId]="workspaceControlId()"`; i18n table states the combobox is named by `[placeholder]` (external `<label for>` does not name a `div role=combobox`).
- `harness-projects-page.component.ts`: class JSDoc records the uid-derived control ids as the verification contract (no `dcf-` ids).
- `harness-projects-page/README.md`: heading changed to `data-testid and uid-derived id contract`; text states the visibility select binds the library `[label]` and the workspace picker select is named by `[placeholder]`.
- `harness-workspaces-page/README.md`: heading changed to `data-testid and uid-derived id contract`; id contract paragraph notes the project select binds the library `[label]` (internal label/`aria-labelledby`, no external `<label for>`).
- `harness-project-settings/README.md`: id contract notes the project/visibility selects use the library `[label]` internal label + `aria-labelledby`.
- `harness-scoped-integrations/README.md`: testid row notes the credential select binds the library `[label]`; `integration-binding-remove-confirm-<provider>` row now documents `aria-live="assertive"` (single attribute).
- `harness-scoped-credentials/README.md`: `credential-remove-confirm-<key>` row now documents `aria-live="assertive"` (single attribute).

Proof commands and output at head:

```
$ grep -n "so a parent" src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.ts || echo "no match"
no match

$ grep -n "dcf-.*ids" src/ui/harness/projects/harness-projects-page/harness-projects-page.component.ts src/ui/harness/projects/harness-projects-page/README.md src/ui/harness/workspaces/harness-workspaces-page/README.md || echo "no match"
no match

$ grep -n 'aria-live="polite"' src/ui/harness/projects/harness-scoped-credentials/README.md src/ui/harness/projects/harness-scoped-integrations/README.md || echo "no match"
no match

$ grep -n "controlId" src/ui/harness/projects/harness-workspace-picker/README.md
24:  [controlId]="workspaceControlId()"  <!-- uid-derived id of the select combobox and the search/invalid prefix; default 'workspace-picker' -->
35:| `controlId` | `'workspace-picker'` | Input; id of the inner select combobox and the `<controlId>-search` / `<controlId>-invalid` prefixes. |
```

### F3 — duplicate `aria-live` attributes

Removed the second `aria-live` line in all five templates: the four `role="alert"` confirm cards keep `aria-live="assertive"`, and the workspace-picker `role="status"` warning keeps its single `aria-live="polite"`.

Proof command and output at head:

```
$ node -e '<@angular/compiler parseTemplate duplicate-attribute scan over the 7 B2 folders>'
no duplicate attributes

$ grep -rn "aria-live" src/ui/harness/projects/harness-{project-settings,projects-page,scoped-credentials,scoped-integrations,workspace-picker}/*.html | grep -E "assertive|polite"
harness-projects-page.component.html:21  role="alert" aria-live="assertive"
harness-projects-page.component.html:34  role="status" aria-live="polite"
harness-projects-page.component.html:38  role="status" aria-live="polite"
harness-projects-page.component.html:266 role="status" aria-live="polite"
harness-projects-page.component.html:457 role="alert" aria-live="assertive"
harness-projects-page.component.html:552 role="alert" aria-live="assertive"
harness-workspace-picker.component.html:42  role="status" aria-live="polite"
harness-workspace-picker.component.html:48  role="status" aria-live="polite"
harness-project-settings.component.html:12 role="alert" aria-live="assertive"
harness-project-settings.component.html:14 role="status" aria-live="polite"
harness-project-settings.component.html:16 role="status" aria-live="polite"
harness-project-settings.component.html:83 role="status" aria-live="polite"
harness-project-settings.component.html:99 role="alert" aria-live="assertive"
harness-project-settings.component.html:160 role="alert" aria-live="assertive"
harness-scoped-integrations.component.html:29  role="alert" aria-live="assertive"
harness-scoped-integrations.component.html:106 role="alert" aria-live="assertive"
harness-scoped-integrations.component.html:135 role="status" aria-live="polite"
harness-scoped-integrations.component.html:139 role="status" aria-live="polite"
harness-scoped-integrations.component.html:191 role="alert" aria-live="assertive"
harness-scoped-credentials.component.html:29  role="alert" aria-live="assertive"
harness-scoped-credentials.component.html:110 role="alert" aria-live="assertive"
harness-scoped-credentials.component.html:139 role="status" aria-live="polite"
harness-scoped-credentials.component.html:143 role="status" aria-live="polite"
harness-scoped-credentials.component.html:193 role="alert" aria-live="assertive"
```

### F4 — e2e selectors/assertions coherent with host-to-inner-control templates

- `tests/e2e/saa-4622-first-open-flow.e2e.ts`: inputs/textarea fill their inner `input`/`textarea`; visibility select opens the `[role="combobox"]` and clicks the `[role="option"]` matching `/private/i`; save/submit click the inner `button`; the new-workspace project select opens the combobox and clicks the option named `${PROJECT_NAME} (${PROJECT_KEY})` with the same 15 s wait.
- `tests/e2e/phase2-screens-set2.e2e.ts`: session `aria-current` and inspector tab `aria-selected` assertions/click targets now address the inner `button`; `tabToFocus` resolves the nearest `[data-testid]` ancestor of the focused control so the host testid is still matched while the inner button is focused.
- `tests/e2e/settings-plugins-ui.e2e.ts`: the picker select is targeted through `[data-testid="settings-workspace-picker-select"] [role="combobox"]` (no `#settings-workspace`), the search testid through its inner `input`; selection goes through combobox click + `[role="option"]` (`Scratch workspace`); enabled/disabled/value checks map to `tabindex`, `aria-disabled="true"` and the selected option text, keeping the freeze assertion (no `Other workspace` option after the frozen click).

Proof commands and output at head:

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
```

Playwright DOM-shape probe of the new inner-control selectors and `tabToFocus`:

```
fill input: Probe
fill textarea: Desc
combobox click ok; aria-labelledby: uid-vis-label label: Visibility
tab inner aria-selected: true
tabToFocus resolved testid: settings-edit
```

TypeScript syntax check (`ts.transpileModule` with diagnostics) on the three edited e2e files:

```
syntax ok
```

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0.
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1 with exactly the 3 accepted baseline `ERROR` lines (`main.component.html:22` TS2322, `root-shell.component.ts:139` TS2344, `dsw-settings-drawer.component.html:46` TS2322); zero new errors from B2 fix round 1, no bundle emitted (accepted environment).
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` -> 2 failed, 48 passed, 50 total; only accepted `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b2-standards.test.ts` 6/6 passed (including the new select-name / single-`aria-live` test).
- Scoped eslint on changed TS/spec/e2e files -> exit 0.
- Visual verification: `not visually verified` (accepted environment: development build emits no bundle; no dev-server touch).

## Files changed

- `src/ui/harness/projects/harness-project-settings/README.md`
- `src/ui/harness/projects/harness-project-settings/harness-project-settings.component.html`
- `src/ui/harness/projects/harness-projects-page/README.md`
- `src/ui/harness/projects/harness-projects-page/harness-projects-page.component.html`
- `src/ui/harness/projects/harness-projects-page/harness-projects-page.component.ts`
- `src/ui/harness/projects/harness-scoped-credentials/README.md`
- `src/ui/harness/projects/harness-scoped-credentials/harness-scoped-credentials.component.html`
- `src/ui/harness/projects/harness-scoped-integrations/README.md`
- `src/ui/harness/projects/harness-scoped-integrations/harness-scoped-integrations.component.html`
- `src/ui/harness/projects/harness-workspace-picker/README.md`
- `src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.html`
- `src/ui/harness/projects/harness-workspace-picker/harness-workspace-picker.component.ts`
- `src/ui/harness/workspaces/harness-workspaces-page/README.md`
- `src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.html`
- `tests/e2e/phase2-screens-set2.e2e.ts`
- `tests/e2e/saa-4622-first-open-flow.e2e.ts`
- `tests/e2e/settings-plugins-ui.e2e.ts`
- `tests/unit/frontend/harness-ui/b2-standards.test.ts`

Documented symbols updated: `HarnessWorkspacePickerComponent.controlId`, `HarnessProjectsPage` class
JSDoc, and the seven B2 component READMEs (data-testid/id contract, select label contract,
single live-region attribute).

## Flagged decisions

`DECISION FLAGGED FOR REVIEW: left harness-workspace-picker's select named by its [placeholder] (the workspace label key) instead of adding a visible [label] inside the picker vs rendering a second visible "Workspace" label next to the parents' existing workspace caption — the reviewer's fix direction accepts [placeholder] as the matching accessible name for this select, and the picker already passed the accessible-name probe; only its stale controlId doc/comment claimed a parent <label for> worked.`

## Tokens

- input: not available; output: not available (harness exposes no token usage).

STATUS: DONE
