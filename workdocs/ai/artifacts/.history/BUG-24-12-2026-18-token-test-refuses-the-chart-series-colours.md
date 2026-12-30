---
author: claude/claude-code
date: 2026-12-24
---
# The token test refuses the chart series colours of Gen UI

**Symptom.** `npx vitest run tests/unit/frontend/harness-ui/tokens-css.test.ts` fails in `[C32] no class string reads an undeclared harness token` with `plugins/gen-ui/src/ui/helpers/chart-view.ts: --dcf-harness-color-`.

**Cause.** `chart-view.ts:58` builds the token names with a template (`var(--dcf-harness-color-${name})`), and the test reads the part before `${` as a token that `tokens.css` does not declare. The line came with the eighth-colour change of the Gen UI charts (`03a47dc8` is the last commit of the file).

**Fix.** Write the three `var(--dcf-harness-color-...)` in full in `MORE_SERIES`. The test then also checks that each token exists.

## Resolution (2026-12-24)

Fixed in `9d3104b0`: `MORE_SERIES` in `plugins/gen-ui/src/ui/helpers/chart-view.ts` lists the three `var(--dcf-harness-color-...)` tokens in full. `tokens-css.test.ts` 36/36 and `chart/colors.spec.ts` 39/39 pass; both tokens are declared in the light and dark palettes of `tokens.css`.
