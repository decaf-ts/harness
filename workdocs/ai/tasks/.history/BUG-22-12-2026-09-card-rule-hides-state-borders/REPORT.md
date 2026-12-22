# BUG-22-12-2026-09-card-rule-hides-state-borders

**Base commit:** 78a1b5b21cd7a213d1a76089d389ccbc578b04e0

The branch has commits of other tasks; this task is `39ad055997f539cb785107347479c63dd2e89944` and `819a224b25d79b87d2d16186f468968421246ab4`.

## Playbook: small-fix

## Decision

Fix in the two shared neutral border rules of `src/frontend/src/global.scss` (white bordered cards, and
elements with a gray border class). They are unlayered, so they beat every border utility. For the state
tones they now use `revert-layer`, which gives the colour back to the utility the theme chose, dark variant
included. The gray rule is part of the fix because it hides the coloured side of the palette items the same way.

## Files to change

src/frontend/src/global.scss
tests/unit/frontend/harness-ui/toned-border-css.test.ts

## Baseline gates

`invalid-field-css`, `checkbox-switch-css` and `tokens-css` tests: 45 passed of 45 before this task.

## Complexity

3/10: one stylesheet, no API; the rules reach every card and bordered element.

## Regression test

required: `toned-border-css.test.ts` guards the tone rules after the neutral ones in the compiled
stylesheet. The style is shared and no test guarded it. It checks declarations, not rendering.

## Resolution

- `39ad055997f539cb785107347479c63dd2e89944`: the test, 5 failed of 5.
- `819a224b25d79b87d2d16186f468968421246ab4`: the fix. After: 50 passed of 50 with the three suites above. ESLint clean on the test. The root
  `tsconfig.json` excludes `tests/`, so the test was typechecked alone with `tsc --ignoreConfig --strict`: no error.
- Other elements that regain their colour by the same rules, not opened on screen: workflow canvas nodes,
  the active project card, and any other element with a state tone class.
- Warning and danger are close in hue. That comes from the theme tokens, which this task does not change.
- The gray rule also blocks `hover:border-*` utilities; not changed here.
- Documented symbols: none (SCSS and test helper comments only).

DECISION FLAGGED FOR REVIEW: the coloured side of workflow items is restored too vs only full card borders —
the neighbouring rule hid it in the same way.

## Tokens

- planner: not available
