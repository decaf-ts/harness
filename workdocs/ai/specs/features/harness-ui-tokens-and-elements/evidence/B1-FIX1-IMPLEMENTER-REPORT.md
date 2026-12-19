# B1 fix round 1 implementer report

Task page: `working/harness-ui-b1-fix1.md` (`page_id` `01a28b6f-e128-7503-9596-a3e9a3648a41`).
Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`.
Commit: `0aed1486267547d61a756515d2b5eb2c99b25669` on top of `c87aefe` (same tree as the named `b334547` base).

## Findings

### F1 — ARIA state/role attributes on inner focusable controls

Added `HarnessInnerAriaDirective` (`src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts`): a
standalone directive attached to the library host that writes the supplied attributes onto the inner
`button`/`input` after render, removing attributes whose value is `null`/`undefined`. Applied to:

- `harness-rail`: inner button receives `aria-current="page"` on the active item.
- `harness-workspace-session.page.html`: session rows' inner button receives `aria-current`; the four
  inspector tabs' inner buttons receive `role="tab"` and `aria-selected`.
- `harness-command-palette.component.html`: the inner search `<input>` receives `role="combobox"`,
  `aria-autocomplete="list"`, `aria-expanded="true"`, `aria-controls`, `aria-activedescendant` and
  `aria-label` through the computed `searchInputAria` value.

Spec assertions were restored to the inner controls (`harness-rail.component.spec.ts`,
`harness-command-palette.component.spec.ts`) and added for the workspace-session inner buttons
(`harness-workspace-session.page.spec.ts`).

Proof command run at head:

```
$ grep -n "ngx-decaf-button\|\[attr.role\]\|aria-selected\|aria-current\|harnessInnerAria" \
    src/ui/harness/workspaces/harness-workspace-session.page.html \
    src/ui/harness/shell/harness-rail/harness-rail.component.html
src/ui/harness/workspaces/harness-workspace-session.page.html:87:                <ngx-decaf-button
src/ui/harness/workspaces/harness-workspace-session.page.html:91:                  [harnessInnerAria]="{ 'aria-current': session.sessionId === activeSessionId() ? 'true' : null }"
src/ui/harness/workspaces/harness-workspace-session.page.html:99:                </ngx-decaf-button>
src/ui/harness/workspaces/harness-workspace-session.page.html:231:            <ngx-decaf-button
src/ui/harness/workspaces/harness-workspace-session.page.html:235:              [harnessInnerAria]="{ role: 'tab', 'aria-selected': tab() === item.id }"
src/ui/harness/workspaces/harness-workspace-session.page.html:240:            </ngx-decaf-button>
src/ui/harness/shell/harness-rail/harness-rail.component.html:16:        <ngx-decaf-button
src/ui/harness/shell/harness-rail/harness-rail.component.html:23:          [harnessInnerAria]="{ 'aria-current': item.active ? 'page' : null }"
src/ui/harness/shell/harness-rail/harness-rail.component.html:44:        </ngx-decaf-button>

$ grep -n "ngx-decaf-input\|role=\"combobox\"\|aria-autocomplete\|aria-expanded\|aria-controls\|aria-activedescendant\|aria-label\|(keydown)\|harnessInnerAria" \
    src/ui/harness/command-palette/harness-command-palette.component.html
12:    [attr.aria-label]="label()"
21:      <ngx-decaf-input
30:        [harnessInnerAria]="searchInputAria()"
34:        (keydown)="onInputKeydown($event)"
42:      [attr.aria-label]="label()"
```

### F2 — command palette search/label id hard-coded

`searchInputId` is now `computed(() => `${this.uid()}-search`)`; both the `ngx-decaf-label` and
`ngx-decaf-input` bind `[for]="searchInputId()"`. The component spec opens two instances and asserts
distinct inner input ids, matching label `for` attributes, that `aria-controls` sits on the inner
input, and that changing `uid` re-derives the id.

Proof command run at head:

```
$ grep -n "searchInputId" src/ui/harness/command-palette/harness-command-palette.component.ts \
    src/ui/harness/command-palette/harness-command-palette.component.html
src/ui/harness/command-palette/harness-command-palette.component.ts:82:  protected readonly searchInputId = computed(() => `${this.uid()}-search`);
src/ui/harness/command-palette/harness-command-palette.component.html:17:        [for]="searchInputId()"
src/ui/harness/command-palette/harness-command-palette.component.html:23:        [for]="searchInputId()"
```

### F3 — stale/broken docs

- `command-palette/README.md`: ARIA wiring now states the combobox attributes sit on the inner search
  `<input>` via `harnessInnerAria`; search-input gotcha says keydown bubbles to the host handler;
  ids gotcha lists `searchInputId`, `listId` and `optionId(i)` as uid-derived; translation note
  clarifies the library label/input internal `TranslatePipe`.
- `harness-workspace-files-tab/theme.ts`: removed the empty `` hook `` fragment from the
  `entryDirectory` JSDoc.
- `harness-rewind-confirm.component.ts`: action comments now say "theme slot" instead of "hook slot".
- `harness-rail/README.md` and component JSDoc: state the active inner button carries `aria-current`.
- The nine modified `theme.ts` files had their unrelated spacing/formatting churn restored to the
  base style (verified: no whitespace-only diff lines remain against `73ef8b0`).

Proof commands and output at head:

```
$ sed -n '74,80p;93,101p' src/ui/harness/command-palette/README.md
...
ARIA wiring stays: `role="dialog"` + `aria-modal="true"` + `aria-label` on the dialog;
`role="combobox"`, `aria-autocomplete="list"`, `aria-expanded="true"`, `aria-controls`,
`aria-activedescendant` and `aria-label` on the inner search `<input>`; `role="listbox"` with
the uid-derived id on the list; `role="option"`, `tabindex="-1"`, `aria-selected`,
`aria-disabled` on every option; the `aria-hidden` backdrop; the `kbd` shortcut hint.
...
- **Search input**: rendered through `ngx-decaf-input`; `data-testid="command-palette-input"`
  sits on the library host, while the inner `<input>` receives the combobox ARIA attributes
  through `harnessInnerAria`, is focused/selected on open and bubbles keydown events to the
  host handler.
- **Ids derive from `uid`**: `searchInputId` (`<uid>-search`, shared by the label and input),
  `listId` (`<uid>-list`) and `optionId(i)` (`<uid>-option-<i>`) follow the `IDecafComponent`
  `uid` input; two instances never share ids, and changing `uid` re-derives all of them.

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

### F4 — weakened breadcrumb spec assertion

Restored the `defaultPrevented` assertion on the click event for the library button branch, keeping
the inner-button query.

Proof command run at head:

```
$ git diff c87aefe..HEAD -- src/ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.spec.ts
...
-  it('emits navigate for a button item through the library button', () => {
+  it('emits navigate for a button item and prevents its default action', () => {
     const fixture = mount({ items: ITEMS });
     const emitted: HarnessBreadcrumbItem[] = [];
     fixture.componentInstance.navigate.subscribe((item) => emitted.push(item));
 
     const host = root(fixture).querySelectorAll('[data-testid="breadcrumb-link"]')[1];
     const button = host.querySelector('button') as HTMLButtonElement;
-    click(fixture, button);
+    const event = click(fixture, button);
 
     expect(emitted).toEqual([ITEMS[1]]);
+    expect(event.defaultPrevented).toBe(true);
   });
```

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> exit 0.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand --verbose`
  -> 2 failed, 42 passed, 44 total; only the accepted `tokens-css.test.ts` `[C1]`/`[C10]` failures
  (`ENOENT .../dist/client2/browser/styles.css`); `b1-standards.test.ts` 5/5 passed.
- `(cd src/frontend && ../../node_modules/.bin/ng build --configuration development)` -> exit 1 with
  exactly the 3 accepted baseline TS errors (no new error from the fix).
- Scoped eslint on the changed TS/spec files -> exit 0 (HTML files ignored by the existing config;
  removed the pre-existing unused `root` local in `harness-workspace-session.page.spec.ts`).

## Files changed

- `src/ui/harness/shell/harness-rail/harness-inner-aria.directive.ts` (new)
- `src/ui/harness/shell/harness-rail/{README.md,harness-rail.component.html,harness-rail.component.spec.ts,harness-rail.component.ts}`
- `src/ui/harness/command-palette/{README.md,harness-command-palette.component.html,harness-command-palette.component.spec.ts,harness-command-palette.component.ts}`
- `src/ui/harness/workspaces/{harness-workspace-session.page.html,harness-workspace-session.page.spec.ts,harness-workspace-session.page.ts}`
- `src/ui/harness/workspaces/harness-workspace-files-tab/theme.ts`
- `src/ui/harness/chat/harness-rewind-confirm/harness-rewind-confirm.component.ts`
- `src/ui/harness/shell/harness-breadcrumb/harness-breadcrumb.component.spec.ts`
- `src/ui/harness/chat/harness-decisions/theme.ts`
- `src/ui/harness/chat/harness-rewind-confirm/theme.ts`
- `src/ui/harness/chat/session-activities/theme.ts`
- `src/ui/harness/command-palette/theme.ts`
- `src/ui/harness/shell/harness-breadcrumb/theme.ts`
- `src/ui/harness/shell/harness-rail/theme.ts`
- `src/ui/harness/shell/harness-shell/theme.ts`
- `src/ui/harness/workspaces/harness-file-preview/theme.ts`

Documented symbols updated: `HarnessCommandPaletteComponent` (`searchInputId`, `searchInputAria`,
class/module JSDoc), `HarnessRailComponent` JSDoc, `harnessRewindConfirmTheme` action comments,
`harnessWorkspaceFilesTabTheme` JSDoc, `harnessInnerAria` directive, and the command-palette and
harness-rail READMEs.

## Flagged decisions

`DECISION FLAGGED FOR REVIEW: a single shared harnessInnerAria directive placed under the B1 harness-rail folder (imported by rail, workspace-session page and command palette) vs editing the read-only for-angular button/input components or adding a new shared folder outside B1 — the directive keeps the library untouched, stays inside B1's folders and is the smallest change that puts state on the focusable inner control.`

## Tokens

- input: not available; output: not available (harness exposes no token usage).

STATUS: DONE
