---
author: claude/claude-sonnet-5-6
session: 495706334736
date: 2026-12-21
---

# The agent settings drawer spec raises an unhandled error and fails the full frontend run

## Context

Found while reviewing BUG-22-12-2026-11. It matters once `src/ui/**/*.spec.ts` runs by default.

## Symptom

`npx ng test harness-client --watch=false` on `b21ced4` with that task's `evidence/landing.patch`
reports `Vitest caught 1 unhandled error` and exits 1, with every test of the drawer spec passing:

`[InternalError][500] No model registered under DrawerSettingsModel`, originating in
`src/ui/agent/components/agent-settings-drawer/agent-settings-drawer.component.spec.ts`.

Reproduced twice.

## Likely cause (not confirmed)

Confirmed: the spec passes the model as the literal string `'DrawerSettingsModel'` (line 160),
while the decorated test class is registered under its runtime constructor name
`DrawerSettingsModel2` (the Angular test build suffixes the local class name). The renderer
resolves strings with `Model.get(name)`, which returns `undefined` for the literal and raises
`[InternalError][500] No model registered under DrawerSettingsModel` as an unhandled rejection
from its async effect. Each test passes, but the run exits 1.

Fixed in `992efec` by passing the runtime registered name (`DrawerSettingsModel.name`); the spec
now runs 10 passed with 0 errors (`workdocs/ai/tasks/BUG-22-12-2026-26-agent-settings-drawer-spec-fails-the-run/evidence/`).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
