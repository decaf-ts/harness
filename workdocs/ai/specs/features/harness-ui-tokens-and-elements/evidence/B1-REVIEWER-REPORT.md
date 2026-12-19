# B1 reviewer report — harness UI batch B1 (shell + small folders)

Reviewer task: batch B1 only, per
`workdocs/ai/specs/features/harness-ui-tokens-and-elements/REVIEWER-PROMPT.md` as narrowed by the
reviewer task page (`working/harness-ui-b1-reviewer.md`). S1 (`73ef8b0`) was not re-reviewed;
batches B0, B2–B18 and B11 are not delivered and are not reported missing.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head under review: `c87aefe` (`DECAF-895 refactor(ui-harness): batch B1 shell and small folders, native elements and standards`)
  against `73ef8b0` (S1)
- Task page names head `b334547`: that commit object exists in the repository and
  `git diff --stat b334547 c87aefe` is empty (identical tree, same parent `73ef8b0`; only the
  commit subject was amended). The review below applies to both.
- Working tree: no tracked edits; untracked files are the S1 reviewer evidence plus this report.
- Owner's `AGENTS.md` edit: not present/touched in this worktree; `git diff 73ef8b0..HEAD -- AGENTS.md`
  is empty.
- S1 files (`src/ui/harness/styles/**`, `src/frontend/angular.json`,
  `tests/unit/frontend/harness-ui/tokens-css.test.ts`) show zero diff against `73ef8b0`.

## Gates at head

| Gate | Command | Result at head |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | exit 0 |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | exit 1, exactly 3 `ERROR` lines, all the 3 accepted baseline TS errors (main.component.html:22 TS2322, root-shell.component.ts:139 TS2344, dsw-settings-drawer.component.html:46 TS2322); 0 NG8002/template diagnostics. No bundle emitted — accepted environment limit |
| Run ui | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | 2 failed, 42 passed, 44 total. Both failures are `tokens-css.test.ts` `[C1]`/`[C10]` `ENOENT .../dist/client2/browser/styles.css`; `b1-standards.test.ts` 5/5 passed |
| Scoped eslint | `./node_modules/.bin/eslint <B1 files> tests/unit/frontend/harness-ui/b1-standards.test.ts` | exit 1: only the pre-existing base error `harness-workspace-files-tab.component.ts:65` (`@angular-eslint/component-class-suffix` not found) + html file ignored warning; no new errors from B1 |
| Standards greps | GNU `grep -rnP` equivalents of STANDARDS §7 (B1 file list, excluding B2 subfolders under `src/ui/harness/workspaces/`) | zero BEM `__`/`--`, zero `is-`/`has-`, zero `ct-/pe-/dsw-/dsl-/dcfh-`, zero inline `styles:`/`template:`, zero `style=`, zero `[style.`, zero non-`ngx-decaf-*` selectors, every B1 folder has `theme.ts`, zero target native tags `<button|input|textarea|select|label|option|table|img|fieldset|legend>` |
| Scope diff | `git diff --name-only 73ef8b0..HEAD` | exactly the 10 B1 units' files + `tests/unit/frontend/harness-ui/b1-standards.test.ts` + `REPORT.md` + `evidence/B1-IMPLEMENTER-REPORT.md`; nothing else changed |
| Precondition at `11ac144` | `git show 11ac144:src/ui/harness/styles/tokens.css` greps; `git ls-tree` | `--dcfh-` 0, `--dcf-harness-` 0, 491 distinct `--dcf-*` names, `variables.css` tracked, four dsw folders present at 24 files |
| Accessibility scanner | `python3 .../accessibility-audit/scripts/a11y_scanner.py <B1 folder|page.html> --format text` per unit | 10 files, 29 issues (22 serious: landmark-no-main 9, landmark-no-skip-link 10, heading-missing-h1 3; 7 moderate landmark-no-nav). Same triage as REPORT.md B1 row (component/route fragments); 0 `aria-live-missing`; scanner does not inspect ARIA forwarded by Angular component hosts (see F1) |
| Contrast checker | `python3 .../contrast_checker.py <fg> <bg>` for the 7 pairs in REPORT.md B1 row | all AA Normal Text PASS (`#111827/#ffffff`, `#9ca3af/#030712`, `#6b7280/#ffffff`, `#15803d/#f0fdf4`, `#b91c1c/#fef2f2`, `#15803d/#ffffff`, `#b91c1c/#ffffff`) |

Accessibility skills rerun: global `accessibility-audit` scripts (above); booster
`fixing-accessibility` manual pass over every changed template (found the host-ARIA violations in
F1 below; icon-only controls have `ariaLabel`, dialogs have labelled roles, status/alert regions
carry `aria-live`); booster `baseline-ui` (no motion changes; `h-dvh` kept in harness-shell; no new
gradient/glow; no real violation found beyond the F1 semantics). Visual verification:
`not visually verified` (accepted environment limit: the development build emits no bundle).

## B1 scope and structure verification

- Folder map matches `evidence/STANDARDS.md` §6 and `evidence/ELEMENTS.md` §4 B1: `harness-decisions`,
  `harness-rewind-confirm`, `session-activities`, `command-palette`, `harness-breadcrumb`,
  `harness-rail`, `harness-shell`, `harness/workspaces` (the `harness-workspace-session` page only;
  its sibling subfolders belong to other batches), `harness-file-preview`,
  `harness-workspace-files-tab`.
- Native swaps present: `ngx-decaf-button` in decisions/rewind/session-activities/breadcrumb/rail/
  shell/workspace-files-tab/workspace-session page; `ngx-decaf-input` + `ngx-decaf-label` in
  command-palette; `ngx-decaf-image` in file-preview. Zero target native elements remain in the B1
  files.
- The workspace-session page is split into `harness-workspace-session.page.html`,
  `harness-workspace-session.page.scss` (`:host` geometry only), folder `theme.ts`, has `@Dynamic()`,
  keeps selector `ngx-decaf-harness-workspace-session`, inputs/outputs, i18n keys and
  `data-testid`s (13 base inline testids moved to html + 1 new = 14).
- Per-file `data-testid` counts in B1 templates vs base `11ac144`/`73ef8b0`: decisions 9→9,
  rewind 7→10, session-activities 6→6, command-palette 9→9, breadcrumb 7→7, rail 6→6, shell 10→10,
  file-preview 0→7 (new testids for former class hooks), workspace-files-tab 16→16, session page
  13 inline → 14 html. No decrease.
- `b1-standards.test.ts` passes 5/5 and asserts structure/greps/data-testid floor/page split. Note:
  its data-testid assertion aggregates per folder (`b1-standards.test.ts:126-140`) while C15/AC 21
  are per file; the manual per-file check above still passes, so this is a proof-strength note only.

## Flagged decisions

1. **Bar widths quantized to 5% steps (`barStep`)** — sound workaround for the zero-`[style.*]`
   grep; `barStep` clamps 0–20 and `theme.barWidth` has 21 complete widths (`w-[0%]`…`w-full`),
   visual difference ≤2.5%. Accepted (visual not verified by environment).
2. **`aria-current` / `role="tab"` / `aria-selected` on `ngx-decaf-button` hosts** — NOT accepted as
   is: blocking finding F1.
3. **Command-palette combobox ARIA and keydown on the `ngx-decaf-input` host** — NOT accepted as
   is: blocking finding F1; the fixed `searchInputId` is blocking finding F2; docs are F3.
4. **B1-only test file (`b1-standards.test.ts`) leaving the rest of `checks.md` proof files for
   their slices** — accepted, same precedent as the S1-only run.

## Blocking findings

### F1 — ARIA state/role attributes sit on non-focusable library hosts, not on the focusable inner controls

**Command run at head:**

```
$ grep -n "ngx-decaf-button\|\[attr.role\]\|aria-selected\|aria-current" \
    src/ui/harness/workspaces/harness-workspace-session.page.html \
    src/ui/harness/shell/harness-rail/harness-rail.component.html
src/ui/harness/workspaces/harness-workspace-session.page.html:87:                <ngx-decaf-button
src/ui/harness/workspaces/harness-workspace-session.page.html:91:                  [attr.aria-current]="session.sessionId === activeSessionId() ? 'true' : null"
src/ui/harness/workspaces/harness-workspace-session.page.html:99:                </ngx-decaf-button>
src/ui/harness/workspaces/harness-workspace-session.page.html:231:            <ngx-decaf-button
src/ui/harness/workspaces/harness-workspace-session.page.html:235:              [attr.role]="'tab'"
src/ui/harness/workspaces/harness-workspace-session.page.html:236:              [attr.aria-selected]="tab() === item.id"
src/ui/harness/workspaces/harness-workspace-session.page.html:241:            </ngx-decaf-button>
src/ui/harness/shell/harness-rail/harness-rail.component.html:16:        <ngx-decaf-button
src/ui/harness/shell/harness-rail/harness-rail.component.html:23:          [attr.aria-current]="item.active ? 'page' : null"
src/ui/harness/shell/harness-rail/harness-rail.component.html:44:        </ngx-decaf-button>

$ grep -n "ngx-decaf-input\|role=\"combobox\"\|aria-autocomplete\|aria-expanded\|aria-controls\|aria-activedescendant\|aria-label\|(keydown)" \
    src/ui/harness/command-palette/harness-command-palette.component.html
src/ui/harness/command-palette/harness-command-palette.component.html:12:    [attr.aria-label]="label()"
src/ui/harness/command-palette/harness-command-palette.component.html:21:      <ngx-decaf-input
src/ui/harness/command-palette/harness-command-palette.component.html:30:        role="combobox"
src/ui/harness/command-palette/harness-command-palette.component.html:31:        aria-autocomplete="list"
src/ui/harness/command-palette/harness-command-palette.component.html:32:        aria-expanded="true"
src/ui/harness/command-palette/harness-command-palette.component.html:33:        [attr.aria-controls]="listId()"
src/ui/harness/command-palette/harness-command-palette.component.html:34:        [attr.aria-activedescendant]="activeDescendant()"
src/ui/harness/command-palette/harness-command-palette.component.html:35:        [attr.aria-label]="placeholder()"
src/ui/harness/command-palette/harness-command-palette.component.html:39:        (keydown)="onInputKeydown($event)"
```

**Library inner-control templates (read-only reference):**

```
$ grep -n "aria-label\|aria-describedby\|aria-expanded\|aria-controls\|aria-haspopup\|aria-pressed\|aria-selected\|aria-current\|role=" \
    /home/demerson/development/pdm/decaf/for-angular/src/lib/components/button/button.component.html
12:      [attr.aria-label]="
15:      [attr.aria-describedby]="ariaDescribedBy() ?? null"
16:      [attr.aria-expanded]="
19:      [attr.aria-controls]="ariaControls() ?? null"
20:      [attr.aria-haspopup]="
51:      [attr.aria-label]="
54:      [attr.aria-describedby]="ariaDescribedBy() ?? null"
55:      [attr.aria-expanded]="
58:      [attr.aria-controls]="ariaControls() ?? null"
59:      [attr.aria-haspopup]="
62:      [attr.aria-pressed]="ariaPressed() ?? null"

$ grep -n "role=\|aria-autocomplete\|aria-expanded\|aria-controls\|aria-activedescendant\|aria-label\|aria-invalid\|aria-describedby\|keydown\|\[id\]" \
    /home/demerson/development/pdm/decaf/for-angular/src/lib/components/form-elements/input-field/input-field.component.html
51:      [id]="inputId()"
71:      [attr.aria-invalid]="error() ? true : null"
72:      [attr.aria-describedby]="describedBy()"
85:        [attr.aria-label]="'component.input_field.clear' | translate"
```

`DcfButtonComponent` renders `<div><button>…</button></div>`; the focusable `<button>` receives
only the attributes listed above — **no `role`, `aria-selected` or `aria-current`**. The
`ngx-decaf-input` inner `<input>` receives no `role`, `aria-autocomplete`, `aria-expanded`,
`aria-controls`, `aria-activedescendant` or `aria-label`; the component focuses that inner input
(`harness-command-palette.component.ts:144`).

**Base behaviour (regression proof):**

```
$ git show 73ef8b0:src/ui/harness/workspaces/harness-workspace-session.page.ts | grep -n 'role="tab"\|\[attr.aria-selected\]\|\[attr.aria-current\]'
138:                      [attr.aria-current]="session.sessionId === activeSessionId() ? 'true' : null"
274:                  role="tab"
277:                  [attr.aria-selected]="tab() === item.id"
$ git show 73ef8b0:src/ui/harness/shell/harness-rail/harness-rail.component.html | grep -n 'aria-current'
21:          [attr.aria-current]="item.active ? 'page' : null"
$ git show 73ef8b0:src/ui/harness/command-palette/harness-command-palette.component.html | grep -n 'role="combobox"\|aria-autocomplete\|aria-expanded\|aria-controls\|aria-activedescendant\|aria-label\|keydown'
21:        role="combobox"
24:        aria-autocomplete="list"
25:        aria-expanded="true"
26:        [attr.aria-controls]="listId()"
27:        [attr.aria-activedescendant]="activeDescendant()"
28:        [attr.aria-label]="placeholder()"
32:        (keydown)="onInputKeydown($event)"
```

At base the attributes were on the native focusable `<button>` / `<input>`; at head they moved to
the non-focusable host wrappers. The specs were adapted to the host
(`harness-rail.component.spec.ts` `buttonHosts(...aria-current...)`,
`harness-command-palette.component.spec.ts` `searchInputHost(...aria-controls...)`), so they no
longer assert the focusable control.

**Required output:** `evidence/STANDARDS.md:376-377` R9: “native semantics first, complete role
pattern if a role is used”; `fixing-accessibility` semantics rule (“if a role is used, required
aria attributes must be present”; “prefer native elements over role-based hacks”) and
`checks.md` C44 (“zero unresolved real Critical/Serious WCAG 2.2 AA violations”). With focus on the
inner button/input, screen readers announce a plain button/textbox without the tab selected state,
current-page state or combobox/listbox expanded/active-descendant state; the combobox role sits on
a busy wrapper around the focused textbox. Same root cause in all three host placements (rail
`aria-current`, workspace-session session rows `aria-current` and tab `role`/`aria-selected`,
command-palette combobox attributes).

**Fix direction:** forward these attributes to the inner native controls (a small harness
directive/effect that writes them onto the inner `button`/`input` after render, or explicit
for-angular button/input inputs plus the kit-gap ticket), derive ids from `uid`, and restore the
spec assertions on the inner controls. Keep the native `<button>`/`<input>` swap AC intact.

### F2 — Command palette hard-codes the search/label id, breaking the uid-derived id contract

**Command run at head:**

```
$ grep -n "searchInputId" src/ui/harness/command-palette/harness-command-palette.component.ts \
    src/ui/harness/command-palette/harness-command-palette.component.html
src/ui/harness/command-palette/harness-command-palette.component.ts:80:  protected readonly searchInputId = 'command-palette-search';
src/ui/harness/command-palette/harness-command-palette.component.html:17:        [for]="searchInputId"
src/ui/harness/command-palette/harness-command-palette.component.html:23:        [for]="searchInputId"
```

**Required output:** `src/ui/harness/command-palette/README.md:96-97`: “**Ids derive from `uid`**:
`listId` and `optionId(i)` follow the `IDecafComponent` `uid` input; two instances never share
aria ids, and changing `uid` re-derives them.” The spec mounts two instances
(`harness-command-palette.component.spec.ts:339-348`) and asserts `listId` differs. Two open
instances now both render `id="command-palette-search"` on their inner `<input>` and both
`<label for="command-palette-search">` resolve to the first input in DOM order; changing `uid`
does not re-derive the input/label id. Derive the search id from `uid` (e.g. computed
`${uid()}-search`) and bind both `[for]`s to it; assert distinct input ids in the two-instance spec.

### F3 — Documentation still describes the pre-change behaviour or is broken

**Commands and output at head:**

```
$ sed -n '74,79p' src/ui/harness/command-palette/README.md
ARIA wiring stays: `role="dialog"` + `aria-modal="true"` + `aria-label` on the dialog;
`role="combobox"`, `aria-autocomplete="list"`, `aria-expanded="true"`, `aria-controls`,
`aria-activedescendant` on the input; `role="listbox"` with the uid-derived id on the list;
`role="option"`, `tabindex="-1"`, `aria-selected`, `aria-disabled` on every option; the
`aria-hidden` backdrop; the `kbd` shortcut hint.

$ sed -n '93,97p' src/ui/harness/command-palette/README.md
- **Search input**: rendered through `ngx-decaf-input`; `data-testid="command-palette-input"`
  sits on the library host and the inner input is focused/selected on open and carries the
  combobox key handling.
- **Ids derive from `uid`**: `listId` and `optionId(i)` follow the `IDecafComponent` `uid`
  input; two instances never share aria ids, and changing `uid` re-derives them.

$ sed -n '24,27p' src/ui/harness/workspaces/harness-workspace-files-tab/theme.ts
 * @property {string} entry - One directory or file entry button (34 px minimum, left aligned).
 * @property {string} entryDirectory - Directory entry, repeating `entry` and adding the medium
 * weight and `` hook.
 * @property {string} state - Status message (0.82 rem, muted).

$ sed -n '114,121p' src/ui/harness/chat/harness-rewind-confirm/harness-rewind-confirm.component.ts
  readonly elementClass = computed(() => `dcf-harness-rewind-confirm ${this.className()}`.trim());
  /** Dialog classes: theme slot merged with the root and caller classes. */
  readonly dialogClasses = computed(() => `${this.theme.dialog} ${this.elementClass()}`);
  /** Cancel action classes: hook slot plus the shared focus indicator. */
  readonly cancelClasses = computed(() => `${this.theme.cancel} ${this.theme.focus}`);
  /** Confirm action classes: hook slot plus the shared focus indicator. */
  readonly confirmClasses = computed(() => `${this.theme.confirm} ${this.theme.focus}`);
```

**Required output:** `REVIEWER-PROMPT.md` Common rule 1 (“A changed signature or behaviour whose
doc comment still describes the old one is a finding”) and Reviewer focus (“a changed signature
or behaviour whose doc comment still describes the old one is a finding”); `STANDARDS.md` R8
requires touched README/component docs updated. The command-palette README still claims the
combobox attributes and key handling are on the input (they are bound on the `ngx-decaf-input`
host; keydown bubbles from the inner input, line 39) and that ids are uid-derived (F2). The
workspace-files-tab theme JSDoc left an empty `` hook ` `` from the removed
`dcf-harness-workspace-files__entry--directory` hook. The rewind-confirm action comments still say
“hook slot” while `theme.cancel`/`theme.confirm` are now `''`. Update these docs with the F1/F2
fixes.

### F4 — Weakened breadcrumb spec assertion

**Command run at head:**

```
$ git diff 73ef8b0..HEAD -- src/ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.spec.ts
-  it('emits navigate for a button item and prevents its default action', () => {
+  it('emits navigate for a button item through the library button', () => {
...
-    const button = root(fixture).querySelectorAll('[data-testid="breadcrumb-link"]')[1];
-    const event = click(fixture, button);
+    const host = root(fixture).querySelectorAll('[data-testid="breadcrumb-link"]')[1];
+    const button = host.querySelector('button') as HTMLButtonElement;
+    click(fixture, button);
 
     expect(emitted).toEqual([ITEMS[1]]);
-    expect(event.defaultPrevented).toBe(true);
```

**Required output:** `evidence/STANDARDS.md:371` R8: “never weaken a test claim.” The component
still calls `event.preventDefault()` on the `clickEvent` event
(`harness-breadcrumb.component.ts:102-104`), so the assertion can be kept by capturing the return
of `click(fixture, button)` and asserting `defaultPrevented === true`.

## Notes (non-blocking)

- **Theme formatting drift:** all nine modified `theme.ts` files have unrelated spacing/formatting
  churn (`root:'...'`, `from'…'`, `Readonly<Record<'pass'|'fail', string>>`, inconsistent
  indentation — e.g. `harness-decisions/theme.ts:9,27,95`). It compiles and passes the greps; ask
  the implementer to restore original spacing while fixing F3's JSDoc.
- **Cross-batch breakage (implementer-listed, confirmed):**
  `src/ui/harness/workspaces/harness-workspaces-page/harness-workspaces-page.component.spec.ts:262`
  still queries removed `.harness-file-preview__pre` (B2 must switch to
  `[data-testid="harness-file-preview-pre"]`); `tests/e2e/phase2-screens-set2.e2e.ts:3379,3417,3447,3466,3545`
  still query removed `.harness-workspace-session__*` selectors (e2e follow-up).
  Other e2e selectors encountered (`.harness-shell*`, `.harness-rail__*`,
  `.harness-breadcrumb__*`, `.harness-workspace-files__*`) already did not match the base
  `dcf-harness-*` class names and are pre-existing, not B1 breakage.
- **Command-palette README translation sentence** (“no `translate` pipe is used”, line 83): the
  component template itself uses none, but `ngx-decaf-label`/`ngx-decaf-input` now run the passed
  `label`/`placeholder` through their internal TranslatePipe; clarify the sentence in F3.
- **Spec coverage for F1:** update `harness-rail.component.spec.ts` and
  `harness-command-palette.component.spec.ts` assertions from hosts to inner controls, and add a
  `role`/`aria-selected`/`aria-current` check on the inner button/input; the workspace-session
  spec currently does not assert tab/role ARIA at all.
- **Build/visual limit:** the 3 accepted baseline TS errors keep `dist/client2/browser/styles.css`
  absent, so `[C1]`/`[C10]` compiled-CSS assertions and screenshots remain unverified; accepted
  per the task's Environment section.
- **for-angular checkout:** `git -C /home/demerson/development/pdm/decaf/for-angular status --porcelain`
  shows pre-existing modifications (`src/assets/core.css` and skill docs) unrelated to this B1
  commit; no B1 file references or writes the library checkout.

## Completion summary

- Files created/changed by this review: only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B1-REVIEWER-REPORT.md`.
- Documented symbols checked: `HarnessDecisionsComponent`/`harnessDecisionsTheme`,
  `HarnessRewindConfirmComponent`/`harnessRewindConfirmTheme`,
  `HarnessSessionActivitiesComponent`/`harnessSessionActivitiesTheme`,
  `HarnessCommandPaletteComponent` (`onQuery`, `searchInputId`)/`harnessCommandPaletteTheme`,
  `HarnessBreadcrumbComponent`/`harnessBreadcrumbTheme`, `HarnessRailComponent`/`harnessRailTheme`,
  `HarnessShellComponent`/`harnessShellTheme`,
  `HarnessFilePreviewComponent`/`harnessFilePreviewTheme`,
  `HarnessWorkspaceFilesTab`/`harnessWorkspaceFilesTabTheme`,
  `HarnessWorkspaceSessionPage` (`theme`, `barStep`, `tokenWidth`)/`harnessWorkspaceSessionTheme`,
  and the nine updated READMEs. Stale/broken docs listed in F3 (command-palette README lines
  75-77/93-97, workspace-files-tab theme.ts lines 25-26, rewind-confirm component.ts lines 117/119).
- Token report: implementer B1 `## Tokens` line present at `REPORT.md:235`; reviewer B1 token
  counts: not available (delegate harness exposes no token usage).
- Accessibility skill rerun results: global `a11y_scanner.py` (10 files, 29 issues: 22 serious /
  7 moderate, all fragment landmark/heading false positives as triaged) + `contrast_checker.py`
  (7 pairs AA PASS); `fixing-accessibility` manual pass found the F1 host-ARIA violations; `baseline-ui`
  pass found no additional real violations. Angular-binding false positives from the scan are the
  component/route fragments (`<main>`/skip-link/h1/nav on templates embedded in the shell), each
  with file:line in the gate table.

VERDICT: CHANGES REQUESTED
STATUS: DONE
