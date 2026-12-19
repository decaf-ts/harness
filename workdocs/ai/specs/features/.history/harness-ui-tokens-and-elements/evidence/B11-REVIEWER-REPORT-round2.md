# B11 reviewer report — round 2

Reviewer task page: `working/harness-ui-b11-reviewer-round2.md` (workspace `default`, project `decaf-ts-harness`, page id `01a28f47-a6e1-7e10-b778-3407ae4b106e`, `truncated: false`, 1,286 chars), following `working/harness-ui-b17-reviewer-round2.md` -> `working/harness-ui-b15-reviewer-round2.md` -> `working/harness-ui-b10-reviewer-round2.md` -> `working/harness-ui-b8-reviewer-round2.md` -> `working/harness-ui-b9-reviewer-round2.md` -> `working/harness-ui-b6-reviewer-round2.md` -> `working/harness-ui-b3-reviewer-round2.md` and `working/harness-ui-parallel-rules.md` (all read with `memory_read_page`, `truncated: false`).

- Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`
- Branch: `spec/harness-ui-tokens-and-elements`
- Judged commit: `8b60ee72a2cff47a2710ab30b8599cc700a2997a` (`DECAF-895 fix(ui-harness): batch B11 review round 1`), 2 files, +13/-1:
  - `src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts`
  - `tests/unit/frontend/harness-ui/b11-standards.test.ts`
- Scope: the four B11 folders under `src/ui/agent` (`agent-composer-shell`, `agent-session-header`, `agent-settings-drawer`, `agent-sidebar`) plus the B11 standards test.
- Round-1 report: `evidence/B11-REVIEWER-REPORT.md` (one blocking finding B11-F1). Fix report: `evidence/B11-FIX1-IMPLEMENTER-REPORT.md`.

## B11-F1 re-check at current head

```
$ grep -n "closeButton" src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts
81:  readonly closeButton = viewChild('closeButton', { read: ElementRef });
92:      if (this.open() && this.closeButton()) {
93:        this.closeButton()?.nativeElement.querySelector<HTMLButtonElement>('button')?.focus();
```

`#closeButton` remains on the `ngx-decaf-button` host in the template (`agent-settings-drawer.component.html:23-34`). `ElementRef` is imported from `@angular/core`. The query now resolves the host `ElementRef` explicitly, so the focus effect reaches the inner `button[data-slot="close"]`. JSDoc on `closeButton` ("Template ref to the close button host; focus moves to its inner button on open") is accurate. No public signature changed.

### Round-1 proof command at current head

```
$ NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b11-standards" --runInBand
PASS tests/unit/frontend/harness-ui/b11-standards.test.ts
  batch B11 rename and standards
    ✓ renames the four dsw shells to agent folders/files and leaves no dsw path or export (4 ms)
    ✓ renames the i18n keys to agent.<family>.* in both catalogues and component defaults (4 ms)
    ✓ uses @Dynamic(), an ngx-decaf selector, templateUrl and styleUrl in every B11 component (2 ms)
    ✓ has zero BEM, state, legacy-prefix hooks, inline styles, native elements or colour literals in B11 files (9 ms)
    ✓ keeps every base 11ac144 data-testid hook (count never decreases per folder) (77 ms)
    ✓ derives every control id from the component uid instead of fixed or sequence ids (2 ms)
    ✓ keeps the reviewed AA colour, focus and scss-exception decisions on B11 (7 ms)
    ✓ keeps tests and component specs free of removed B11 class hooks and old identifiers (51 ms)
    ✓ reads the settings drawer close button host as an ElementRef so the focus effect resolves the inner button
    ✓ keeps the agent shell selectors referenced by styles and tests on the renamed names

Test Suites: 1 passed, 1 total
Tests:       10 passed, 10 total
```

### Mutation proof (assertion fails without the fix)

Replaced the component file with its pre-fix version (`git show d377dee:...`) while keeping the new spec assertion, then restored it (B11 tree clean afterwards):

```
$ NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/b11-standards" --runInBand
      370 |       "src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.html"
      371 |     );
    > 372 |     expect(drawer).toContain("readonly closeButton = viewChild('closeButton', { read: ElementRef })");
          |                    ^
      373 |     expect(drawer).not.toMatch(/viewChild<ElementRef<HTMLElement>>\(\s*['"]closeButton['"]\s*\)/);
      374 |     expect(template).toMatch(/<ngx-decaf-button[\s\S]*?#closeButton[\s\S]*?<\/ngx-decaf-button>/);
      375 |   });

Test Suites: 1 failed, 1 total
Tests:       1 failed, 9 passed, 10 total
```

The existing Angular spec `agent-settings-drawer.component.spec.ts:213-218` ("moves focus to the inner close button when opened") asserts `document.activeElement` is `button[data-slot="close"]`; it remains non-runnable in this environment (accepted note), and the runnable source assertion covers the regression.

## Sibling audit — `viewChild`/`ViewChild` on library component hosts in the four B11 folders

```
$ grep -rn "viewChild\|ViewChild" src/ui/agent/components/agent-composer-shell src/ui/agent/components/agent-session-header src/ui/agent/components/agent-settings-drawer src/ui/agent/components/agent-sidebar
src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts:9:  viewChild,
src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts:81:  readonly closeButton = viewChild('closeButton', { read: ElementRef });
```

Only the fixed query exists. No other `viewChild`/`ViewChild`, `contentChild`/`ContentChild` or `viewChildren` on a library component host in the four folders. The composer's `contentChildren(AgentComposerSlotDirective, { read: ElementRef<HTMLElement> })` already passes an explicit read token and targets a directive, so it is correct. No sibling to fix.

## New-defect check on the fix

- AA contrast: no theme or colour change (TS query line + source assertion only).
- ARIA / host-vs-inner / ids: unchanged; template untouched; `#closeButton` still on the `ngx-decaf-button` host.
- Selectors / dropped rules / stale docs: no class hooks, scss, theme or docs changed; JSDoc matches behaviour.
- No doc-only leftover; nothing to fix by the reviewer.

## Gates re-run at current head

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `./node_modules/.bin/tsc -p tsconfig.json --noEmit` | `TSC_EXIT=0` |
| Harness-ui Jest | `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` | `Test Suites: 1 failed, 18 passed, 19 total; Tests: 2 failed, 183 passed, 185 total` — only accepted `tokens-css.test.ts` `[C1]`/`[C10]` |
| ESLint | `./node_modules/.bin/eslint src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.ts tests/unit/frontend/harness-ui/b11-standards.test.ts` | `ESLINT_EXIT=0` |
| Whitespace | `git diff --check 8b60ee7~1 8b60ee7` | `DIFFCHECK_EXIT=0` |
| B11 tree cleanliness | `git status --short -- src/ui/agent tests/unit/frontend/harness-ui/b11-standards.test.ts` | empty |

Visual verification: `not visually verified` (TS-only fix, no visual change).

## Fixed by the reviewer (documentation-only)

None.

## Token report

Reviewer tokens: `not available`.

VERDICT: APPROVED
STATUS: DONE
