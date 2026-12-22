# BUG-22-12-2026-05-tokens-css-guard-needs-a-prebuilt-client

**Base commit:** 8c28836c00592f62853f38d87699f369e059b038

## Playbook: small-fix

## Decision

Fix in the test: compile the global stylesheets from the sources instead of reading `dist/client2`.
Root cause: C1 and C10 read an ignored build output that nothing in the Jest run creates.

DECISION FLAGGED FOR REVIEW: a small compile step in the test vs moving C1 and C10 to a gate after
`ng build`. The step takes about 1 s, needs no build and cannot read stale CSS. It repeats the Angular
steps (esbuild, Sass, Tailwind PostCSS), so a change in how Angular builds styles is not noticed here.

## Files to change

- tests/unit/frontend/harness-ui/tokens-css.test.ts
- tests/unit/frontend/harness-ui/compile-global-styles.mjs

## Baseline gates

`tokens-css.test.ts` in a clean clone: 2 failed, 37 passed. ESLint on both files.

## Complexity

2/10: two test files, no product code.

## Regression test

not needed: the two failing tests are the proof.

## Resolution

- Commit `0db5d1a`. `compile-global-styles.mjs` reads the `styles` list of `angular.json`, compiles each
  entry in order and prints the CSS. The assertions are unchanged. A compile error fails the tests.
- No new dependency: esbuild and Sass resolve from `@angular/build`, PostCSS from `@tailwindcss/postcss`.
- Before and after in a clean clone: `evidence/clean-copy.txt`. The clone used this checkout's `node_modules`.
- Compared once with a real `ng build`: same order of the three C1 declarations and the same selectors.
  The only selector differences are nested rules, which Angular flattens for its browser targets.
- The guards still fail (clean clone, one edit at a time): override replaced by a literal, C1 fails;
  `tokens.css` import removed, C1 fails; `@theme` edit of `--color-primary-500`, C10 fails.
- Documented symbols: `compiledStyles`, file comment of `compile-global-styles.mjs`.

## Tokens

- planner: not available
