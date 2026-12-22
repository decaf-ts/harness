# BUG-22-12-2026-26 the agent settings drawer spec fails the full frontend run

**Base commit:** `b9358be~1` (task tree; fix landed as `992efec`)

## Playbook

bug-fix (`skt-teams/references/playbooks/bug-fix.md`). One session did the planner and implementer
steps.

## Why it still reproduces with the default target

The globs changed in `6733f3a` and `85f705c` now include `src/ui/**/*.spec.ts` by default, so the
drawer spec runs in `npm run test:frontend`. Running the spec with the default target still reports
`Vitest caught 1 unhandled error during the test run` and exits 1.

## Hypotheses

- **H1 (the spec passes the literal string `'DrawerSettingsModel'`): confirmed, with the exact
  mechanism.** The decorated `DrawerSettingsModel` class is registered by `@model()` under its
  runtime constructor name; in the Angular test build that name is `DrawerSettingsModel2` (probe
  output in `evidence/REPRO.md`). `Model.get('DrawerSettingsModel')` is therefore `undefined`, and
  the renderer's `buildModelInstance` throws `[InternalError][500] No model registered under
  DrawerSettingsModel` from its async effect as an unhandled rejection.
- **H2 (the drawer component itself resolves the string wrongly): dropped.** The drawer forwards
  the string unchanged to `ngx-decaf-renderer`, which resolves strings through the model registry;
  a registered string model renders without error (after fix, 10 passed, 0 errors).
- **H3 (a missing registration of the test model): dropped.** `@model()` registers the class
  under its runtime name; the registry contains the suffixed name, and the failure is only the
  literal mismatch.

## Decision

Fix the spec, not the component or the renderer: pass the runtime registered name
(`DrawerSettingsModel.name`) as the string model and assert that value is forwarded. The component
contract (string = registered model name) is unchanged; hiding unknown-model errors in the
component would mask invalid input.

## Files

- `src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.spec.ts` — pass
  and assert `DrawerSettingsModel.name` instead of the hardcoded `'DrawerSettingsModel'`.

## Regression test

not needed: the fix is in the spec itself; the failing check is this spec's default-target run
(`before-drawer-spec.txt` → `after-drawer-spec.txt`), no product code changed.

## Complexity

- Score: 1
- Justification: one spec file, one test change; no production code, no API change.

## Resolution

- `992efec` `DECAF-895 test(ui): register the drawer string model by its runtime name` —
  removes the literal mismatch; the spec now passes the class's registered runtime name.

## Proof

Before (`evidence/before-drawer-spec.txt`):

```
Vitest caught 1 unhandled error during the test run.
Error: [InternalError][500] No model registered under DrawerSettingsModel
  at NgxRenderingEngine.buildModelInstance ...
Test Files  1 passed (1)
     Tests  10 passed (10)
    Errors  1 error
```

After (`evidence/after-drawer-spec.txt`):

```
 Test Files  1 passed (1)
      Tests  10 passed (10)
```

No unhandled errors.

## Documented symbols

None: only a spec test body changed; no public symbol or README contract changed.

## Flagged decisions

DECISION FLAGGED FOR REVIEW: use the runtime registered name `DrawerSettingsModel.name` in the
spec vs registering the class under a fixed literal name in the test — the runtime name is what
`Model.get()` resolves in this build, and it also matches how a real string model reaches the
renderer; a fixed name would require extra registration code and could still drift.

## Tokens

- planner and implementer: not available
