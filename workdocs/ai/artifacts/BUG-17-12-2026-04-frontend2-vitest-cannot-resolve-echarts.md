---
author: claude/opus-5.5
session: session_01RD8YPpNW8ZWBfZZwSGWFpA
date: 2026-12-17
---

# BUG: frontend vitest cannot resolve `echarts`

## Symptom

In `src/frontend`, `ng test --include src/components/root-shell/root-shell.component.spec.ts`
fails before any test runs:

```
Could not resolve "echarts" imported by "@decaf-ts/for-angular"
```

No frontend Angular spec can run.

## Cause (probable)

`@decaf-ts/for-angular` imports `echarts`, but `echarts` is not installed in the frontend
dependency tree, and `src/frontend/src/vitest.config.ts` has no alias or stub for it.

## Fix options

- Add `echarts` to `src/frontend/package.json`.
- Or alias/stub `echarts` in `src/frontend/src/vitest.config.ts`.

## Verify

Run the root-shell spec again. It must execute and pass.
