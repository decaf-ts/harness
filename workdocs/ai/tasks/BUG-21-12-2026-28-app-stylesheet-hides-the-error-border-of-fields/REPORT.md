# BUG-21-12-2026-28-app-stylesheet-hides-the-error-border-of-fields

**Base commit:** 209f2ae6f240cf862a25e0e865a7837c826980ef

The branch has commits of other tasks; this task is `9be17fae6f27b97d205c55f2d38d0f531719fe7d`, `81802313c974873f5e6679580edf8196e5ab9475` and `b81b4c34cc85be5944496007f3f6e438dcc01df0`.

## Playbook: small-fix

## Decision

Fix in the shared field rule of `src/frontend/src/global.scss`. The rule is unlayered, so its resting
`border-color` beats the library state utilities. It now paints the state itself with the harness danger
and success tokens. The exclusion the bug suggests was not used: the harness forms also pass
`border-gray-300` in `className`, and both utilities would then compete in the same Tailwind layer.

Two related cases in the same file: a select inside a bordered box has a transparent trigger, so the box
takes the state; a multi-select with a form `className` was painted by the card rule.

## Files to change

src/frontend/src/global.scss
tests/unit/frontend/harness-ui/invalid-field-css.test.ts

## Baseline gates

`checkbox-switch-css.test.ts` and `tokens-css.test.ts`: 42 passed of 42. Typecheck and lint were not run.

## Complexity

3/10: one style rule, no API; every field of the app uses it.

## Regression test

required: `invalid-field-css.test.ts` guards the state border after the resting border and the select box, in
the compiled stylesheet. The style is shared and no test guarded it. It checks declarations, not layout.

## Resolution

- `9be17fae6f27b97d205c55f2d38d0f531719fe7d`: the test, 3 failed of 3.
- `81802313c974873f5e6679580edf8196e5ab9475`: the fix.
- `b81b4c34cc85be5944496007f3f6e438dcc01df0`: correction of a double border that the first fix put on a select inside a bordered box, seen in the
  after screenshot. At this commit: 45 passed of 45 with the two suites above. The `after-*` evidence is of
  this commit. The test does not cover the double border; the screenshots do.
- Quality floor: normal, focused, invalid, success and disabled verified by screenshot in light and dark at
  1100px. 390px not checked (colour only, no layout change). The real app screens were not walked.
- Documented symbols: none (SCSS comments only).
- Found outside the scope: `BUG-22-12-2026-09-card-rule-hides-state-borders.md`.

DECISION FLAGGED FOR REVIEW: the success border is restored too vs only the error border — the same rule hid
both, and its focus part already treated them together.

## Tokens

- planner: not available
