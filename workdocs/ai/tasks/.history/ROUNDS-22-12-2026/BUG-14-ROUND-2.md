# BUG-22-12-2026-14 — fix round 2

Finding from `workdocs/ai/tasks/REVIEW-14-27-R1.md` (BUG-14): `handleMenuEscape` consumed Escape
unconditionally while bound on the always-rendered overflow wrapper, so after the menu closed a
second Escape on the trigger never reached the enclosing `DcfHarnessModalComponent` (same when the
menu was never opened). Required: consume only while `menuOpen()`.

## Changes

- `143197df` + `5c19e31e` (tests): `chat-message-actions.component.spec.ts` gains two specs that
  mount the real `DcfHarnessModalComponent`:
  - `lets a second Escape close the enclosing modal after the menu closes` (open menu, Escape
    closes only the menu, second Escape on the trigger closes the modal);
  - `lets Escape close the enclosing modal when the menu was never opened`.
  They assert `closeEvent` count and the rendered dialog rather than `event.defaultPrevented`,
  because the modal calls `preventDefault()` on the Escape it handles. Against the pre-fix
  component both fail with `expected +0 to be 1`.
- `0e8a9417` (fix): `handleMenuEscape(event: Event)` returns immediately when
  `!this.menuOpen()`; only an open menu's Escape gets `preventDefault()` +
  `stopPropagation()` + `closeMenu()`. `handleMenuEscape` JSDoc and the message-actions README
  updated to state the closed-menu hand-off.
- `96ef756d` (docs): `REPORT.md` updated with the fix-round sections.
- Live run: scratch copy under `/tmp/claude-1000/s/495706334736/scratchpad/bug14r2-*` (own ports
  4661/4662, own `HARNESS__HOME`, mock LLM, `node_modules` symlinked; servers stopped, copy
  removed with `node_modules/.bin/rimraf`), real Chrome, real modal + message actions:
  `neverOpened` modal closed by Escape (`modalClosed: 1`), `firstEscape` closed only the menu
  (`menuOpen: false`, `modalClosed: 0`, document saw no event), `secondEscape` closed the modal
  (`modalClosed: 1`, `dialogPresent: false`).

## Proofs

Pre-fix component (scratch copy of the tree):

```
× lets a second Escape close the enclosing modal after the menu closes
  → expected +0 to be 1 // Object.is equality
× lets Escape close the enclosing modal when the menu was never opened
  → expected +0 to be 1 // Object.is equality
Tests  2 failed | 36 passed (38)
```

At `0e8a9417` (scratch copy):

```
Test Files  1 passed (1)
     Tests  38 passed (38)
```

ESLint on changed files: `ESLint: No issues found`.

## Decisions flagged

- The two new tests live inside the existing `contributed message actions` describe beside the
  round-1 modal spec and repeat its small Modal popover/`getClientRects` fixture setup; no shared
  helper was extracted to keep the diff on the spec minimal and reversible.

## Files changed

- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.ts`
- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.spec.ts`
- `src/ui/agent/components/chat-message-actions/README.md`
- `workdocs/ai/tasks/BUG-22-12-2026-14-palette-and-message-menu-keyboard-focus-gaps/REPORT.md`

Documented symbols updated: `DcfChatMessageActionsComponent.handleMenuEscape()` JSDoc and the
message-actions README contract. Tokens: not available.

STATUS: DONE
