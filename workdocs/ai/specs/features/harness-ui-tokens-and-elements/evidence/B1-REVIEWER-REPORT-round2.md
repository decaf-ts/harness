# B1 reviewer report — round 2 (incremental)

Incremental review of `c87aefe..0aed148` for the four round-1 blocking findings
(`evidence/B1-REVIEWER-REPORT.md`: F1 inner-control ARIA, F2 hard-coded search id, F3 stale
docs, F4 weakened breadcrumb spec). Round-1 report:
`workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B1-REVIEWER-REPORT.md`;
implementer report: `evidence/B1-FIX1-IMPLEMENTER-REPORT.md`.

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Head under review: `0aed148` (`DECAF-895 fix(ui-harness): batch B1 review round 1, ARIA on inner controls and uid ids`),
  incremental diff `c87aefe..0aed148` on top of B1 `c87aefe`
- Tree equivalence check: `git diff --stat b334547 c87aefe` -> empty (the tree is identical to
  the round-1 amended base; `0aed148` is the only new commit)
- Working tree: `git diff --name-only` -> only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/REPORT.md`; its only diff is the
  orchestrator's allowed `## Tokens` lines (three lines added: implementer B1, reviewer B1 round 1,
  implementer B1 fix round 1). Untracked files are the pre-existing evidence reports
  (`B1-FIX1-IMPLEMENTER-REPORT.md`, `B1-REVIEWER-REPORT.md`, `S1-REVIEWER-REPORT*.md`,
  `review-head-2026-12-18.txt`) plus this report.

## F1 — ARIA attributes now on the inner focusable controls

### Round-1 proof command (re-run at `0aed148`)

Command:

```
$ grep -n "ngx-decaf-button\|\[attr.role\]\|aria-selected\|aria-current" \
    src/ui/harness/workspaces/harness-workspace-session.page.html \
    src/ui/harness/shell/harness-rail/harness-rail.component.html
```

Output:

```
src/ui/harness/workspaces/harness-workspace-session.page.html:87:                <ngx-decaf-button
src/ui/harness/workspaces/harness-workspace-session.page.html:91:                  [harnessInnerAria]="{ 'aria-current': session.sessionId === activeSessionId() ? 'true' : null }"
src/ui/harness/workspaces/harness-workspace-session.page.html:99:                </ngx-decaf-button>
src/ui/harness/workspaces/harness-workspace-session.page.html:231:            <ngx-decaf-button
src/ui/harness/workspaces/harness-workspace-session.page.html:235:              [harnessInnerAria]="{ role: 'tab', 'aria-selected': tab() === item.id }"
src/ui/harness/workspaces/harness-workspace-session.page.html:240:            </ngx-decaf-button>
src/ui/harness/shell/harness-rail/harness-rail.component.html:16:        <ngx-decaf-button
src/ui/harness/shell/harness-rail/harness-rail.component.html:23:          [harnessInnerAria]="{ 'aria-current': item.active ? 'page' : null }"
src/ui/harness/shell/harness-rail/harness-rail.component.html:44:        </ngx-decaf-button>
exit=0
```

### Round-1 second proof command (re-run at `0aed148`)

Command:

```
$ grep -n "ngx-decaf-input\|role=\"combobox\"\|aria-autocomplete\|aria-expanded\|aria-controls\|aria-activedescendant\|aria-label\|(keydown)" \
    src/ui/harness/command-palette/harness-command-palette.component.html
```

Output:

```
12:    [attr.aria-label]="label()"
21:      <ngx-decaf-input
34:        (keydown)="onInputKeydown($event)"
42:      [attr.aria-label]="label()"
exit=0
```

At head no combobox ARIA attribute remains on the `ngx-decaf-input` host template; the only
`aria-label` bindings left are the dialog (`:12`) and listbox (`:42`). The combobox attributes are
now built in the component and applied through the new directive:

```
$ grep -n "harnessInnerAria\|searchInputAria" \
    src/ui/harness/command-palette/harness-command-palette.component.html \
    src/ui/harness/command-palette/harness-command-palette.component.ts \
    src/ui/harness/shell/harness-rail/harness-rail.component.html \
    src/ui/harness/workspaces/harness-workspace-session.page.html
src/ui/harness/command-palette/harness-command-palette.component.html:30:        [harnessInnerAria]="searchInputAria()"
src/ui/harness/command-palette/harness-command-palette.component.ts:120:  protected readonly searchInputAria = computed<HarnessInnerAriaAttributes>(() => ({
src/ui/harness/shell/harness-rail/harness-rail.component.html:23:          [harnessInnerAria]="{ 'aria-current': item.active ? 'page' : null }"
src/ui/harness/workspaces/harness-workspace-session.page.html:91:                  [harnessInnerAria]="{ 'aria-current': session.sessionId === activeSessionId() ? 'true' : null }"
src/ui/harness/workspaces/harness-workspace-session.page.html:235:              [harnessInnerAria]="{ role: 'tab', 'aria-selected': tab() === item.id }"
```

`searchInputAria` (`harness-command-palette.component.ts:120-127`) supplies `role: 'combobox'`,
`aria-autocomplete: 'list'`, `aria-expanded: 'true'`, `aria-controls: this.listId()`,
`aria-activedescendant: this.activeDescendant()` and `aria-label: this.placeholder()`.

### Directive source review (`harness-inner-aria.directive.ts`)

`src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts:47-60`:

```ts
afterRenderEffect(() => {
  const attributes = this.attributes();
  const control = this.host.nativeElement.querySelector<HTMLElement>('button, input, a');
  if (!control) {
    return;
  }
  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined) {
      control.removeAttribute(name);
    } else {
      control.setAttribute(name, String(value));
    }
  }
});
```

- **Inner focusable control:** the directive resolves the first native `button`, `input` or `a`
  inside the library host after render. For `ngx-decaf-button` the library renders
  `div > button` (`button.component.html:50-58`); for `ngx-decaf-input` the library renders
  `<input>` first and the optional clear `<button>` later (`input-field.component.html:50-60,76-89`),
  so document-order query returns the `<input>`. It does not write onto the non-focusable host.
- **Re-render/updates:** `afterRenderEffect` tracks the `attributes` input signal; when the bound
  value changes it re-runs and overwrites changed values. The specs assert this on updates:
  `aria-activedescendant` follows ArrowDown/ArrowUp (`harness-command-palette.component.spec.ts:165,172,178,182`)
  and tab `aria-selected` flips after clicking another tab
  (`harness-workspace-session.page.spec.ts:280-281`).
- **Null removal:** `null`/`undefined` calls `removeAttribute`; specs assert the inactive rail
  buttons have no `aria-current` (`harness-rail.component.spec.ts:123-124`) and the inner search
  input has no `aria-activedescendant` in the empty state
  (`harness-command-palette.component.spec.ts:307`).
- **No leak:** the directive has no listeners, subscriptions, timers or module-level state; the
  `afterRenderEffect` is tied to the directive injector and disposed with the host view, and the
  attributes live only on the host's inner control DOM. `fixture.destroy()` is not needed to
  detach anything global. Non-blocking edge limits: it iterates only keys present in the current
  object (dropping a key instead of setting it to `null` would leave the old attribute), and if a
  library host swapped its inner native element without an `attributes` signal change the effect
  would need another run; no B1 call site uses either pattern (all pass fixed key sets with
  `null` for removal).
- **Real evidence scope:** the three consumer specs assert the attributes on the inner controls:
  `harness-rail.component.spec.ts:119,123-124` queries the rendered `<button>` through
  `buttons(fixture)` (`[data-testid="harness-rail-button"] button`);
  `harness-command-palette.component.spec.ts:165-182,307,343-352,360-366` queries
  `searchInput(fixture)` (`searchInputHost(...).querySelector('input')`) and asserts inner
  combobox attributes plus `searchInputHost(fixture).getAttribute('role') === null`;
  `harness-workspace-session.page.spec.ts:261-282` queries `querySelector('button')` inside the
  session row and tab hosts and asserts `aria-current`, `role="tab"` and `aria-selected`.
  These Angular component specs are not part of the repository's wired Jest run
  (`testRegex`/`tsconfig.spec.json` cover `tests/**` and `src/frontend/src/**`, not `src/ui/**`);
  `ng test` aborts in the accepted baseline app-graph TS error
  (`../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46`), so this
  round verifies the directive source and the specs' source assertions rather than executing the
  `src/ui` specs. This is pre-existing environment/test wiring, not introduced by `0aed148`.

**F1 resolved.**

## F2 — command palette search/label id derived from `uid`

Round-1 proof command (re-run at `0aed148`):

```
$ grep -n "searchInputId" src/ui/harness/command-palette/harness-command-palette.component.ts \
    src/ui/harness/command-palette/harness-command-palette.component.html
src/ui/harness/command-palette/harness-command-palette.component.ts:82:  protected readonly searchInputId = computed(() => `${this.uid()}-search`);
src/ui/harness/command-palette/harness-command-palette.component.html:17:        [for]="searchInputId()"
src/ui/harness/command-palette/harness-command-palette.component.html:23:        [for]="searchInputId()"
```

`HarnessCommandPaletteComponent` exposes `uid = input('dcf-harness-command-palette-' + random)`
(`harness-command-palette.component.ts:103`); `searchInputId` re-derives from it, and both the
`ngx-decaf-label` and `ngx-decaf-input` `[for]` bindings consume the computed signal. The spec
asserts distinct inner input ids across two mounted instances, matching `label[for]` elements,
and re-derivation after `setInput('uid', 'custom-palette')`
(`harness-command-palette.component.spec.ts:343-352`).

**F2 resolved.**

## F3 — docs and comments updated

Round-1 proof commands (re-run at `0aed148`):

```
$ sed -n '74,79p' src/ui/harness/command-palette/README.md

ARIA wiring stays: `role="dialog"` + `aria-modal="true"` + `aria-label` on the dialog;
`role="combobox"`, `aria-autocomplete="list"`, `aria-expanded="true"`, `aria-controls`,
`aria-activedescendant` and `aria-label` on the inner search `<input>`; `role="listbox"` with
the uid-derived id on the list; `role="option"`, `tabindex="-1"`, `aria-selected`,
`aria-disabled` on every option; the `aria-hidden` backdrop; the `kbd` shortcut hint.

$ sed -n '93,97p' src/ui/harness/command-palette/README.md
  of `option` plus the brand pair), not a state class. No BEM hook exists.
- **Search input**: rendered through `ngx-decaf-input`; `data-testid="command-palette-input"`
  sits on the library host, while the inner `<input>` receives the combobox ARIA attributes
  through `harnessInnerAria`, is focused/selected on open and bubbles keydown events to the
  host handler.

$ sed -n '24,27p' src/ui/harness/workspaces/harness-workspace-files-tab/theme.ts
 * @property {string} entry - One directory or file entry button (34 px minimum, left aligned).
 * @property {string} entryDirectory - Directory entry, repeating `entry` and adding the medium
 * weight.
 * @property {string} state - Status message (0.82 rem, muted).

$ sed -n '114,121p' src/ui/harness/chat/harness-rewind-confirm/harness-rewind-confirm.component.ts
  readonly elementClass = computed(() => `dcf-harness-rewind-confirm ${this.className()}`.trim());
  /** Dialog classes: theme slot merged with the root and caller classes. */
  readonly dialogClasses = computed(() => `${this.theme.dialog} ${this.elementClass()}`);
  /** Cancel action classes: theme slot plus the shared focus indicator. */
  readonly cancelClasses = computed(() => `${this.theme.cancel} ${this.theme.focus}`);
  /** Confirm action classes: theme slot plus the shared focus indicator. */
  readonly confirmClasses = computed(() => `${this.theme.confirm} ${this.theme.focus}`);
```

Also verified: `harness-rail/README.md` now documents `aria-current` on the inner native button
(`README.md:41-42,60-61`), the component JSDoc was updated (`harness-rail.component.ts:36-40`),
the command-palette gotcha lists `searchInputId` as uid-derived (`README.md:98-99`), and the
translation note now explains the library components' internal `TranslatePipe`
(`README.md:82-87`). The nine modified theme files' formatting churn was restored:
`git diff -w --stat c87aefe..0aed148 -- 'src/ui/harness/**/theme.ts'` shows only
`harness-workspace-files-tab/theme.ts` (the intended JSDoc line), so the remaining theme diffs in
the fix commit are whitespace-only.

**F3 resolved.**

## F4 — breadcrumb `defaultPrevented` assertion restored

Round-1 proof command (re-run at `0aed148`):

```
$ git diff 73ef8b0..HEAD -- src/ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.spec.ts
diff --git a/src/ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.spec.ts b/src/ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.spec.ts
index 733f512..80df625 100644
--- a/src/ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.spec.ts
+++ b/src/ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.spec.ts
@@ -104,15 +104,16 @@ describe('HarnessBreadcrumbComponent', () => {
     expect(current[1].textContent?.trim()).toBe('End');
   });
 
-  it('renders href items as links and href-less items as buttons', () => {
+  it('renders href items as links and href-less items as library buttons', () => {
     const fixture = mount({ items: ITEMS });
     const links = root(fixture).querySelectorAll('[data-testid="breadcrumb-link"]');
+    const button = links[1].querySelector('button');
 
     expect(links).toHaveLength(2);
     expect(links[0].tagName).toBe('A');
     expect(links[0].getAttribute('href')).toBe('/home');
-    expect(links[1].tagName).toBe('BUTTON');
-    expect(links[1].getAttribute('type')).toBe('button');
+    expect(links[1].tagName).toBe('NGX-DECAF-BUTTON');
+    expect(button?.getAttribute('type')).toBe('button');
   });
 
   it('renders a separator between items but not after the last', () => {
@@ -138,7 +139,8 @@ describe('HarnessBreadcrumbComponent', () => {
     const emitted: HarnessBreadcrumbItem[] = [];
     fixture.componentInstance.navigate.subscribe((item) => emitted.push(item));
 
-    const button = root(fixture).querySelectorAll('[data-testid="breadcrumb-link"]')[1];
+    const host = root(fixture).querySelectorAll('[data-testid="breadcrumb-link"]')[1];
+    const button = host.querySelector('button') as HTMLButtonElement;
     const event = click(fixture, button);
 
     expect(emitted).toEqual([ITEMS[1]]);
```

The `expect(event.defaultPrevented).toBe(true)` line is back at the same base position (it does
not appear in the diff above because it matches base again):

```
$ grep -n "defaultPrevented" src/ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.spec.ts
134:    expect(event.defaultPrevented).toBe(true);
147:    expect(event.defaultPrevented).toBe(true);
```

**F4 resolved.**

## Standards review — new directive and incremental diff

- **Folder-disjoint batch map:** `STANDARDS.md:410` assigns `harness/shell/harness-rail`,
  `harness/command-palette` and `harness/workspaces` to the same batch B1. The new file
  `src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts` lives inside the
  `harness-rail` B1 unit; its only consumers are `harness-rail` (`harness-rail.component.ts`),
  `command-palette` (`harness-command-palette.component.ts`) and `harness/workspaces`
  (`harness-workspace-session.page.ts`), all edited in the same B1 commit. No batch unit is
  split, duplicated, or edited across batches; R1 holds. The directive is a shared helper owned
  by one B1 folder; if a later batch needs it, moving it to a shared harness utility folder is
  the clean follow-up, but not needed for this batch.
- **`@Dynamic()`/theme rules:** R2 requires `theme.ts`, `@Dynamic()` and `ngx-decaf-*` element
  selectors for component/page classes. `HarnessInnerAriaDirective` is a standalone attribute
  directive, not a component or page; it has no template/styleUrl and therefore needs no
  theme.ts or `@Dynamic()`. Its folder already carries the component's `theme.ts`. The selector
  `[harnessInnerAria]` is an attribute-directive selector, exempt from the component/page
  selector grep (`STANDARDS.md:457-458`, and the existing attribute-directive precedent
  `dsw-composer-slot.directive.ts:18-23`); the class name follows harness directive naming
  (`Harness*Directive`, `.directive.ts`). It is not exported in `harness/public-api.ts`; internal
  consumers import it relatively, which is appropriate for a non-public helper.
- **Class hooks/styles:** new directive and all incremental files introduce no BEM `__`/`--`,
  state or legacy-prefix class hooks, no `style=`/`[style.*]`/inline `styles:`/`template:`, and
  no theme/colour changes. `b1-standards.test.ts` passes 5/5 on the batch including the new
  file.
- **Diff hygiene:** the remaining `theme.ts` changes in `c87aefe..0aed148` are whitespace
  restoration plus the intended JSDoc edit; all other changed files map to F1-F4 or the
  documented translation-note follow-up, with no unrelated behavior change.

## Gates at `0aed148`

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | exit 0 |
| Jest `Run ui` | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose` | 2 failed, 42 passed, 44 total; only `tokens-css.test.ts` `[C1]`/`[C10]` fail with `ENOENT .../dist/client2/browser/styles.css`; `b1-standards.test.ts` 5/5 passed |
| Angular build | `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` | exit 1, exactly 3 `ERROR` lines, all accepted baseline: `src/app/components/main/main.component.html:22` TS2322, `src/app/components/shell/root-shell.component.ts:139` TS2344, `../ui/agent/components/dsw-settings-drawer/dsw-settings-drawer.component.html:46` TS2322; 0 new errors; `dist/client2/browser/styles.css` absent (accepted environment) |
| Scoped ESLint | `./node_modules/.bin/eslint <changed TS/spec files>` | exit 0 on the incremental TS/spec/directive files |
| Working tree | `git status --porcelain` / `git diff --name-only` | tracked diff only `workdocs/.../REPORT.md` (`## Tokens` three added lines); untracked evidence artifacts pre-existing |
| Base/amend equivalence | `git diff --stat b334547 c87aefe` | empty |

Accessibility: the incremental diff adds no visual/CSS/colour change and no new native elements;
it moves existing ARIA state to the focusable inner controls, which is the F1 fix. Round-1
scanner/contrast results remain unchanged; visual verification remains `not visually verified`
under the accepted environment limit.

## Notes (non-blocking)

- `HarnessInnerAriaDirective` does not reconcile attributes for keys dropped from the bound
  object or for an inner-control element replacement without an attributes-signal change; no B1
  call site hits either case. If the directive is reused more broadly, it should track the
  resolved control or clear keys from the previous map.
- New object literals passed to `[harnessInnerAria]` in the rail/session templates change
  identity each change-detection pass, so the `afterRenderEffect` re-runs and rewrites the same
  attributes on every pass. Harmless for these tiny lists; memoizing the map or returning a
  `computed` would reduce the work if the lists grow.
- `src/ui/**` Angular component specs are not wired into this repository's Jest/`ng test`
  configuration at base and the unit-test builder stops at the accepted baseline app-graph TS
  error; the specs were source-verified in this round (see F1). No code change was made to the
  test wiring.

## Completion summary

- Files created/changed by this review: only
  `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B1-REVIEWER-REPORT-round2.md`.
- Documented symbols checked: `HarnessInnerAriaDirective` (`attributes`,
  `HarnessInnerAriaAttributes`), `HarnessCommandPaletteComponent` (`searchInputId`,
  `searchInputAria`, class/module JSDoc), `HarnessRailComponent` JSDoc/README,
  `HarnessWorkspaceSessionPage` template/spec, `harnessRewindConfirmTheme` action comments,
  `harnessWorkspaceFilesTabTheme` JSDoc, `command-palette/README.md`,
  `harness-rail/README.md`.
- Token report: reviewer B1 round 2 counts: not available (delegate harness exposes no token
  usage). Implementer B1 fix round 1 token line is present in `REPORT.md` `## Tokens`.

VERDICT: APPROVED
STATUS: DONE
