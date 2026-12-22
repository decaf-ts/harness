# BUG-22-12-2026-10-integration-form-save-text-is-unreadable

**Base commit:** 819a224b25d79b87d2d16186f468968421246ab4

The branch has commits of other tasks; this task is `1b9bf69c103d93c21ea73296211cc9cea0ae7a1d` and `25b0cfbfd58b3eb2feb2e25bfd338e3dc989136b`.

## Playbook: small-fix

## Decision

The cause is shared, so the fix is in `src/frontend/src/global.scss`, not in the integrations theme. In dark
mode the primary fill is pale and `text-white` stays white. An existing rule corrected only `.dcf-button`;
unstyled buttons and avatars have no such class. The new rule covers every element that has both `text-white`
and the solid primary fill.

## Files to change

src/frontend/src/global.scss
tests/unit/frontend/harness-ui/primary-fill-text-css.test.ts

## Baseline gates

`toned-border-css`, `invalid-field-css`, `checkbox-switch-css` and `tokens-css` tests: 50 passed of 50 before this task.

## Complexity

2/10: one CSS rule, no API; it changes text colour only, on one class pair.

## Regression test

required: `primary-fill-text-css.test.ts` guards the rule in the compiled stylesheet. The style is shared and
no test guarded it. It checks the declaration; the contrast was measured in the browser.

## Resolution

- `1b9bf69c103d93c21ea73296211cc9cea0ae7a1d`: the test, 1 failed of 1.
- `25b0cfbfd58b3eb2feb2e25bfd338e3dc989136b`: the fix. After: 51 passed of 51 with the four suites above. ESLint clean on the test. The root
  `tsconfig.json` excludes `tests/`, so the test was typechecked alone with `tsc --ignoreConfig --strict`: no error.
- Only the integrations and credentials components were mounted. The other pairs were checked by their class
  strings, not on their screens.
- Documented symbols: none (SCSS comment only).
- Found outside the scope: `BUG-22-12-2026-13-field-rule-paints-primary-buttons-as-fie.md`.

DECISION FLAGGED FOR REVIEW: one shared rule vs replacing `text-white` in each theme file — 21 class strings
use the pair, and new ones are covered without a change.

## Tokens

- planner: not available
