# Implementer report — batch B11 fix round 1

Task page: `working/harness-ui-b11-fix1.md` (page id
`01a28e22-fda6-78d1-9381-d320c24e9e7a`, `truncated: false`, 1,763 chars), pointing at
`working/harness-ui-b17-fix1.md` -> `working/harness-ui-b15-fix1.md` -> `b10-fix1` -> `b8-fix1` ->
`b7-fix1` -> `b3-fix1` and `working/harness-ui-parallel-rules.md` (all read with `memory_read_page`,
untruncated).
Reviewer report read: `evidence/B11-REVIEWER-REPORT.md` (CHANGES REQUESTED, one blocking finding
B11-F1). Implementer report read: `evidence/B11-IMPLEMENTER-REPORT.md`.

## B11-F1 — settings drawer focus effect read `nativeElement` from a component template ref

`#closeButton` sits on the `ngx-decaf-button` host in
`agent-settings-drawer.component.html:23-34`. Angular resolves a template ref on a component
element to the component instance unless `read: ElementRef` is given, so the old signal produced
`ElementRef`-typed `DcfButtonComponent` with `nativeElement === undefined`; opening the drawer threw
in the effect and focus never moved.

Fix in `src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts:81`:

```ts
readonly closeButton = viewChild('closeButton', { read: ElementRef });
```

Same pattern as `harness-rewind-confirm.component.ts:122`. The existing effect
(`closeButton()?.nativeElement.querySelector<HTMLButtonElement>('button')?.focus()`) now resolves
the inner `button[data-slot="close"]`. No public signature changed; JSDoc on `closeButton` remains
accurate.

### Proof command and output now

```
$ grep -n "closeButton" src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts
80:  /** Template ref to the close button host; focus moves to its inner button on open. */
81:  readonly closeButton = viewChild('closeButton', { read: ElementRef });

$ sed -n '23,34p' src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.html
      <ngx-decaf-button
        type="button"
        #closeButton
        [unstyled]="true"
        [className]="theme.close"
        [harnessInnerAria]="{ 'data-slot': 'close' }"
        [ariaLabel]="closeLabelKey() | translateFallback: closeLabelFallback()"
        [attr.title]="closeLabelKey() | translateFallback: closeLabelFallback()"
        (clickEvent)="closeDrawer()"
      >
        <span aria-hidden="true">×</span>
      </ngx-decaf-button>
```

The Angular spec `agent-settings-drawer.component.spec.ts` ("moves focus to the inner close button
when opened") is under `src/ui` and outside `src/frontend/tsconfig.spec.json`, so it is not runnable
in this environment (accepted note in `B11-REVIEWER-REPORT.md`). Its existing assertion expects
`document.activeElement` to be the inner `button[data-slot="close"]` and would throw without the
fix; the runnable equivalent was added as a source assertion in
`tests/unit/frontend/harness-ui/b11-standards.test.ts` (asserts the `viewChild('closeButton',
{ read: ElementRef })` query, rejects the old generic form, and checks `#closeButton` stays on the
`ngx-decaf-button` host).

### Mutation proof (new assertion fails without the fix)

With the new assertion added and the old `viewChild<ElementRef<HTMLElement>>('closeButton')` line
still in place:

```
NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b11-standards" --runInBand
...
    > 372 |     expect(drawer).toContain("readonly closeButton = viewChild('closeButton', { read: ElementRef })");
          |                    ^
Test Suites: 1 failed, 1 total
Tests:       1 failed, 9 passed, 10 total
```

After the fix:

```
NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b11-standards" --runInBand
    ✓ reads the settings drawer close button host as an ElementRef so the focus effect resolves the inner button
Test Suites: 1 passed, 1 total
Tests:       10 passed, 10 total
```

## Sibling audit — `viewChild`/`ViewChild` on library component hosts in the four B11 folders

```
$ grep -rn "viewChild\|ViewChild" src/ui/agent/components/agent-composer-shell src/ui/agent/components/agent-session-header src/ui/agent/components/agent-settings-drawer src/ui/agent/components/agent-sidebar
src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts:9:  viewChild,
src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts:81:  readonly closeButton = viewChild('closeButton', { read: ElementRef });
```

No other `viewChild`/`ViewChild` exists in the four B11 folders; no sibling to fix.

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC=0`.
- `./node_modules/.bin/eslint src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts tests/unit/frontend/harness-ui/b11-standards.test.ts` -> `ESLINT=0`.
- `git diff --check -- <changed paths>` -> `DIFFCHECK=0`.
- Visual verification: `not visually verified` (accepted environment; TS-only fix, no visual change).

## Files changed

- `src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts`
- `tests/unit/frontend/harness-ui/b11-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B11-FIX1-IMPLEMENTER-REPORT.md` (new)

## Commit

Commit: exact-pathspec method (`git add --pathspec-from-file`, then
`git commit -m "DECAF-895 fix(ui-harness): batch B11 review round 1" --only --pathspec-from-file`),
only the two code/test paths above. Commit hash: `8b60ee7`.

### Post-commit verification

`git log --oneline -3`:

```
8b60ee7 DECAF-895 fix(ui-harness): batch B11 review round 1
d377dee DECAF-895 refactor(ui-harness): batch B11 rename dsw shells to agent, standards and elements
6820ea5 DECAF-895 fix(ui-harness): batch B17 review round 1
```

`git status --short -- src/ui/agent`:

```
(empty output — nothing under src/ui/agent left uncommitted)
```

### Tokens

- implementer B11 fix round 1: input: not available, output: not available (harness exposes no
  token usage).

STATUS: DONE
