# BUG-22-12-2026-04-checkbox-indeterminate-state-is-invisibl

**Base commit:** bda614bbc4b07bd184054c9551618d6844c0b925

The branch has commits of other tasks; this task is `0afb3721c5ebe01569af10f3420e62aeb868dd4b` and `7ec4dfd71bb7a9b70ce15401e6cf203dca893f10`.

## Playbook: small-fix

## Decision

Fix in the shared rule of `src/frontend/src/global.scss` that paints library checkboxes as switches. It
hides the library minus icon and had no `:indeterminate` style; it also owns the missing label gap. One
obvious shape, no proposals.

## Files to change

src/frontend/src/global.scss
tests/unit/frontend/harness-ui/checkbox-switch-css.test.ts

## Baseline gates

`tokens-css.test.ts` passed 39/39 earlier the same day, before this task. Typecheck and lint were not run.

## Complexity

2/10: one style rule, no API; the regression risk is the other checkbox consumers.

## Regression test

required: `checkbox-switch-css.test.ts` guards the partial state, the forced-colors colours and the label
gap in the compiled stylesheet. The style is shared and no test guarded it. It checks declarations, not layout.

## Resolution

- `0afb3721c5ebe01569af10f3420e62aeb868dd4b`: the test, 3 failed of 3.
- `7ec4dfd71bb7a9b70ce15401e6cf203dca893f10`: partial state as a centred bar, 1rem label gap (the value of the library switch rule), and system
  colours in forced-colors mode. After: 42 passed of 42 with `tokens-css.test.ts`.
- Forced colours were already broken for on and off, so the block covers the three states.
- Quality floor: light, dark, 390px and forced colours verified by screenshot. The state differs by shape,
  not only by colour. Keyboard and screen reader not checked (markup unchanged).
- Documented symbols: none public (SCSS comments, test helper comment).
- Found outside the scope: `BUG-22-12-2026-08-library-switch-is-invisible-in-forced-co.md`, `BUG-22-12-2026-10-integration-form-save-text-is-unreadable.md`.

DECISION FLAGGED FOR REVIEW: the partial state uses the active track with a bar vs the off track with a
centred knob — the bar reads as the usual "mixed" mark and does not depend on the track colour.

## Tokens

- planner: not available
