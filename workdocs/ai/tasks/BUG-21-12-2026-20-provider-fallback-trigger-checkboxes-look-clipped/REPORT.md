# BUG-21-12-2026-20-provider-fallback-trigger-checkboxes-look-clipped

**Base commit:** ad0b911ef81664aff44d59d0dd4da813ac7904ab

## Playbook: small-fix

Not `tiny-fix`: the rule is a shared style.

## Decision

Fix in `src/frontend/src/global.scss`, next to the rule that turns library checkboxes into switches:
it owns the wrong size and every checkbox without `switcher` passes through it. One obvious shape, no proposals.

Root cause: that rule sets the input to 44x24, but the library wraps the input in a 20px flex slot
(`boxWrap: relative w-5 h-5 flex`), so the input shrinks to 20px and the checked knob, moved 20px,
is painted outside it. The library behaves as designed for a 20px box; no library ticket is needed.

## Files to change

src/frontend/src/global.scss

## Baseline gates

`npx jest tests/unit/frontend/harness-ui/tokens-css.test.ts` (the only test that reads this file) was
not measured before the change. Typecheck and lint do not cover SCSS.

## Complexity

2/10: one CSS rule, no API; the regression risk is the other checkbox consumers.

## Regression test

not needed: no cheap local test path. The defect is flex geometry, jsdom has no layout, and a text
assertion on the SCSS would only repeat the rule. `evidence/REPRO.md` is the check.

## Resolution

- Commit 1400061d6b280540f64cc4f00bbee804867c6568: the wrapper takes the track size (`flex: none`, 2.75rem x 1.5rem).
- Before: input 20x24, wrapper 20x20. After: input 44x24, wrapper 44x24 (`evidence/*-measurements.json`).
- Gate after the fix: `tokens-css.test.ts` 39 passed, 39 total. The dev build compiled the change.
- Other consumers of the same rule: the row and label classes of the Workspaces session row and the
  knowledge base entry were injected into the running page at 390px; both rendered a 44x24 switch
  inside the row. Those real screens, and the other consumers, were not opened.
- Quality floor: light, dark and 390px verified by screenshot; target height 24px measured; keyboard
  and screen reader not checked (markup unchanged).
- Documented symbols: none (SCSS comment only).
- Found outside the scope: `BUG-22-12-2026-04-checkbox-indeterminate-state-is-invisibl.md`.

DECISION FLAGGED FOR REVIEW: keep checkboxes painted as switches and repair their size vs return to
20px boxes as the bug text describes — the switch look is an explicit existing rule in `global.scss`.

DECISION FLAGGED FOR REVIEW: no regression test vs a browser geometry test — the style is shared,
which normally asks for one, but no cheap path exists.

## Tokens

- planner: not available
