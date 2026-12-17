---
author: claude/opus-5.5
session: session_01RD8YPpNW8ZWBfZZwSGWFpA
date: 2026-12-17
---

# BUG: frontend specs fail with NG0203 on every `TestBed.createComponent`

## Symptom

In `src/frontend`, `npx ng test --watch=false --include='**/root-shell/**/*.spec.ts'` builds, and
then every test that calls `TestBed.createComponent` fails with:

```
NG0203: The `EnvironmentInjector` token injection failed. `inject()` function must be called from an injection context ...
```

This includes components with no `inject()` of their own (for example
`src/components/root-shell/top/top.component.ts`). 32 of 32 tests failed this way. The suite
that imports `RootShellComponent` fails earlier on `echarts` (BUG-17-12-2026-04).

## Cause (probable, not confirmed)

The test environment is not set up as the `@angular/build:unit-test` builder expects. The run
prints:

```
The 'buildTarget' is configured to use '@angular-builders/custom-esbuild:application', which is not supported.
The 'unit-test' builder is designed to work with '@angular/build:application' or '@angular/build:ng-packagr'.
```

A second copy of `@angular/core` (frontend `node_modules` plus the root `node_modules`) is
another possible cause. This was not checked.

## Fix options

- Point the `test` target at an `@angular/build:application` build target.
- Or check for and remove a duplicate `@angular/core` resolution in the vitest config.

## Verify

`npx ng test --watch=false --include='**/root-shell/top/top.component.spec.ts'` passes.
