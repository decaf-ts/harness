# BUG-22-12-2026-14-palette-and-message-menu-keyboard-focus-gaps

**Base commit:** `a3ee372` (task commits: `edc500d` tests, `e7c0184` fix, plus the report/evidence commit)

## Playbook: bug-fix

## Root cause

Two independent keyboard-focus gaps in mounted components (the current client does not mount the
palette and passes no contributed action to the message menu yet):

1. `HarnessCommandPaletteComponent.close()` only set `open` false and emitted `dismissed`; the
   component never recorded the element focused when it opened, so Escape or selecting a command
   left `document.activeElement` on `BODY`.
2. `DcfChatMessageActionsComponent` bound `(keydown.escape)` on the menu element
   (`chat-message-actions.component.html`), while opening the overflow menu does not move focus
   into it: Escape pressed with focus still on the "more" trigger never reached the binding.

H1 (artifact's hypothesis) confirmed for both at runtime (`before-measurements.json`):
`activeIsOpener: false, activeTag: "BODY"` and `menuOpen: true, menuRendered: true` with focus on
the trigger. No competing hypothesis remained after reading the two templates/components.

## Decision

1. Palette: record `document.activeElement` (when outside the palette host) on the open
   transition in the existing effect, and restore it on close from the effect, so every close
   path (Escape, selection, backdrop, Cmd/Ctrl+K toggle, external model change) restores focus.
   Implementing it in the effect rather than only in `close()` matches `harness-projects-page`
   behaviour and covers model-driven closes.
2. Message menu: move `(keydown.escape)` from the menu element to the overflow wrapper div that
   contains both trigger and menu (`[ngClass]="t.overflow"`). One listener covers focus on the
   trigger and inside the menu and calls `closeMenu()`, which already restores trigger focus;
   keeping the trigger focused avoids depending on the menu's focus model, which the incoming
   commands-parity palette/composer work will replace.

## Files to change

- `src/ui/harness/command-palette/harness-command-palette.component.ts`
- `src/ui/harness/command-palette/harness-command-palette.component.spec.ts`
- `src/ui/harness/command-palette/README.md`
- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.html`
- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.spec.ts`
- `src/ui/agent/components/chat-message-actions/README.md`
- `workdocs/ai/tasks/BUG-22-12-2026-14-palette-and-message-menu-keyboard-focus-gaps/`
  (`REPORT.md`, `REVIEWER-PROMPT.md`, `evidence/`)

## Regression test

required:
- `harness-command-palette.component.spec.ts`: `restores focus to the opener after closing with
  Escape` and `restores focus to the opener after choosing a command` focus a document button,
  open the palette, close via Escape / ArrowDown+Enter and assert `document.activeElement` is the
  opener.
- `chat-message-actions.component.spec.ts`: `closes the overflow menu on Escape from its trigger
  button` opens the menu, focuses the trigger, dispatches Escape and asserts `menuOpen()` false,
  menu gone and focus back on the trigger.

All fail at `edc500d` and pass at `e7c0184`.

## Complexity

3/10: two small component changes (constructor effect tracking + one template event binding) and
two existing specs/READMEs; no public API or contract change; the current client mounts neither
component, so runtime regression risk is limited to the probe-mounted host surfaces.

## Resolution

### Commits

- `edc500d` `DECAF-895 test(ui): reproduce the palette focus loss and the message menu Escape gap`
- `e7c0184` `DECAF-895 fix(ui): restore palette focus and close the message menu on Escape`
- Report, `REVIEWER-PROMPT.md` and `evidence/` in the closing docs commit.

### What changed at which layer and why

- Palette: added `lastTrigger` / `wasOpen` fields and updated the constructor effect: on first
  open it remembers `document.activeElement` when it is an `HTMLElement` outside the host; on
  close it restores focus to that trigger and clears it. Updated `close()` JSDoc and README
  behaviour contract.
- Message actions: moved the `(keydown.escape)="closeMenu()"` binding to the
  `[data-testid="chat-message-actions-overflow"]` wrapper (removed from the menu div) so it
  catches Escape from the trigger or any menu item; `closeMenu()` already restores trigger focus.
  Updated README behaviour contract.

### Proofs (verbatim)

Failing specs at `edc500d` (scratch copy of tree):

```
× restores focus to the opener after closing with Escape 15ms
   → expected <body><button></button>
× restores focus to the opener after choosing a command 10ms
   → expected <body><button></button>
 Test Files 1 failed (1) / Tests 2 failed | 15 passed (17)

× closes the overflow menu on Escape from its trigger button 15ms
AssertionError: expected true to be false // Object.is equality
 Test Files 1 failed (1) / Tests 1 failed | 33 passed (34)
```

At the fix head (`e7c0184`):

```
 Test Files 2 passed (2)
      Tests 51 passed (51)
```

Live proof (`evidence/before-measurements.json` vs `evidence/after-measurements.json`,
recipe in `evidence/REPRO.md`):

```
before palette-wide-light afterEsc:  {"activeIsOpener":false,"activeTag":"BODY","open":false}
after  palette-wide-light afterEsc:  {"activeIsOpener":true,"activeTag":"BUTTON","open":false}
after  palette-wide-light afterSelect: {"activeIsOpener":true,"activeTag":"BUTTON","open":false}
before messages-wide-light afterEsc: {"menuOpen":true,"menuRendered":true,"activeIsTrigger":true}
after  messages-wide-light afterEsc: {"menuOpen":false,"menuRendered":false,"activeIsTrigger":true}
```

The same before/after values repeat at `wide-dark`, `narrow390-light` and `narrow390-dark`.

### Evidence

`evidence/`: `before-bug14-{palette,message-menu}-*` and `after-bug14-{palette,message-menu}-*`
at 1440/390 px, light and dark; `before-measurements.json`, `after-measurements.json`;
`probe.cjs`; `REPRO.md`.

### Deviations and difficulties

- Neither component is mounted by the current client (bug context), so the live proof mounts them
  through a scratch-copy probe hook in `main.ts` (same technique as BUG-22-12-2026-13).
- The palette's `afterSelect` measurement already reported `activeIsOpener: true` before the fix
  in this probe (the browser moved focus back to the opener when the dialog node was removed in
  that path); the Escape path reproduced the reported `BODY` loss and the unit spec proves both
  close paths deterministically.
- The shared checkout's Angular test build was transiently broken by concurrent agents editing
  `plugins/files/**`; the spec runs were done in the isolated scratch copy of the tree.
- Documented symbols: `HarnessCommandPaletteComponent.close()` JSDoc updated (focus restore);
  README contracts updated for `HarnessCommandPaletteComponent` and
  `DcfChatMessageActionsComponent`. No other JSDoc changed.

DECISION FLAGGED FOR REVIEW: handling Escape once on the overflow wrapper div (`(keydown.escape)`
on `[data-testid="chat-message-actions-overflow"]`) vs moving focus into the first menu item on
open — the wrapper keeps the current trigger-focus contract, is a one-attribute change and stays
out of the way of the incoming commands-parity menu work; focusing the first item would change
the menu focus model and also require restoring focus on open-click flows.

## Fix round 1 (review `REVIEW-UI-QUEUE.md`)

- `9c76dfd1` tests: palette keeps focus moved by a chosen command; message menu Escape is
  consumed and keeps an enclosing modal open.
- `00053629` fix: palette restores `lastTrigger` only when nothing external took focus
  (`active === trigger || active === BODY || host contains active`); `handleMenuEscape(Event)`
  calls `preventDefault`/`stopPropagation` and `closeMenu`. Proofs: 3 failed at `9c76dfd1`, 54
  passed at `00053629`; live palette select kept `#panel-field`, Escape restored `#opener`, modal
  stayed open with no document event.

## Fix round 2 (review `REVIEW-14-27-R1.md`)

Finding: `handleMenuEscape` consumed Escape unconditionally, so after the menu closed a second
Escape on the trigger never reached the enclosing `DcfHarnessModalComponent` (same when the
menu was never opened).

- `143197df` failing specs, refined in `5c19e31e`: `lets a second Escape close the enclosing
  modal after the menu closes` and `lets Escape close the enclosing modal when the menu was
  never opened`, both mounting the real `DcfHarnessModalComponent`. With the pre-fix component
  they fail with `expected +0 to be 1` (`closeEvent` count stays 0).
- `0e8a9417` fix: `handleMenuEscape` returns immediately when `!this.menuOpen()`, consuming
  Escape only while the menu is open; `handleMenuEscape` JSDoc and message-actions README
  updated.
- Proofs: `Tests 2 failed | 36 passed (38)` on the pre-fix component (scratch copy);
  `Test Files 1 passed (1) / Tests 38 passed (38)` at the fix (scratch copy). Live on a scratch
  copy under `/tmp/claude-1000/s/495706334736/scratchpad` (ports 4661/4662, own
  `HARNESS__HOME`, mock LLM, `node_modules` symlinked; stopped and deleted with rimraf):

```
neverOpened: {"modalClosed":1,"dialogPresent":false,"docSaw":[{"key":"Escape","defaultPrevented":true}]}
firstEscape: {"menuOpen":false,"menuRendered":false,"modalClosed":0,"dialogPresent":true,"docSaw":[]}
secondEscape: {"modalClosed":1,"dialogPresent":false,"docSaw":[{"key":"Escape","defaultPrevented":false}]}
```

  The test assertions check `closed()` and the rendered dialog rather than `event.defaultPrevented`,
  because the modal itself calls `preventDefault()` when it handles the Escape that closes it.

## Tokens

- planner: not available
- implementer: not available

STATUS: DONE
