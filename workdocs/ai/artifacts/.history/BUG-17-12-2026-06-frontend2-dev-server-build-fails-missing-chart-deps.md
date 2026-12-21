---
author: claude/sonnet-5.5
date: 2026-12-17
---

# BUG: frontend `ng serve` build fails once the app imports `@decaf-ts/for-angular/harness-ui`

## Symptom

With `<app-root-shell>` wired in `app.component`, the dev server (`npm run start2`) shows the
overlay `Could not resolve "echarts"`, then `apexcharts` and `@cortex-js/compute-engine`, all
imported by `decaf-ts-for-angular-charts.mjs` (pulled in through `harness-ui`). Same root cause as
BUG-17-12-2026-04, but it blocks the browser, not only vitest.

## Workaround used for verification (removed afterwards)

Symlinked the three packages from `for-angular/node_modules` into the harness `node_modules`,
restarted `ng serve` (the esbuild resolution cache needs a restart).

## Fix options

Add `echarts`, `apexcharts` and `@cortex-js/compute-engine` to the harness dependencies, or
alias/stub them in the Angular builder and `vitest.config.ts`.
