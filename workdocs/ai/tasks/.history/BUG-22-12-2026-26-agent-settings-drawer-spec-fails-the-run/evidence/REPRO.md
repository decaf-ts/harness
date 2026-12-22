# REPRO — BUG-22-12-2026-26

## Steps

Run the drawer spec with the frontend runner on a tree that compiles (base `b9358be~1`,
scratch copy with the spec includes restricted to the drawer spec):

```bash
npm run test:frontend -- '../../ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.spec.ts'
```

The spec is part of the default `npm run test:frontend` target (`src/frontend/angular.json`,
globs changed in `85f705c`).

## Correct state

The spec passes with 10 tests and no unhandled error, exit code 0.

## Broken state

Every test passes but Vitest reports `Vitest caught 1 unhandled error during the test run` and
exits 1:

```
Error: [InternalError][500] No model registered under DrawerSettingsModel
  at NgxRenderingEngine.buildModelInstance ...
The error originated in "../ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.spec.ts"
Test Files 1 passed (1)
     Tests 10 passed (10)
    Errors 1 error
```

## Runs

Deterministic command: the module is re-evaluated per run, no state carries between runs.

- Before: `evidence/before-drawer-spec.txt` (base spec, unhandled `No model registered under DrawerSettingsModel`, 10 passed, 1 error).
- After: `evidence/after-drawer-spec.txt` (fixed spec, 10 passed, 0 errors).

## Cross-check

In the Angular test build the spec model class is registered under its runtime constructor name
`DrawerSettingsModel2` (the build suffixes the local class name), not the literal
`DrawerSettingsModel` the spec passed as the string model. Probe output:

```
{"clsName":"DrawerSettingsModel2","instCtor":"DrawerSettingsModel2","get":"undefined",
 "keys":["...","ShellModel","GraphRunModel","GraphWorkflowModel","GraphNodeModel","DrawerSettingsModel2"]}
```

`Model.get('DrawerSettingsModel')` returns `undefined`, so the renderer's string resolution throws.
After the fix the spec passes `DrawerSettingsModel.name` (the registered name) and the renderer
resolves the class without an unhandled rejection.

## Attempts

1. Reproduced on the live tree at the start of the task; then the working tree was polluted by
   other agents' in-progress files move, so the before/after runs were made on a scratch copy of
   `b9358be~1` with includes restricted to the drawer spec.
2. First fix attempt in scratch (`DrawerSettingsModel.name` as the string model): passed, 0 errors.
