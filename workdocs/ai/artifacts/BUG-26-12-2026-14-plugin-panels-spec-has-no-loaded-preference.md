---
author: claude-code/implementer
session: not available
date: 2026-12-26
status: open
---

# Bug: the plugin panels spec fails on the terminal card

- **Date**: 2026-12-26
- **Found while**: running the reader specs of the split view (slice 2). Not caused by it.

## Symptom

`src/frontend/src/app/plugins/plugin-panels.spec.ts`, `C1 the terminal card mounts the terminal panel`, times out after
15 s, with `TypeError: Cannot read properties of undefined (reading 'then')`.

## Evidence

- `plugins/core/src/ui/connection/connection.service.ts`: the field `stored` calls `this.preferences.loaded.then(...)`.
- The spec provides `HarnessPreferencesService` as a stub with only `workspace`.
- Likely since the terminals moved to a connection of their own (commit `0795b71a`), which makes the terminal panel
  ask for `DcfHarnessConnectionService`. Not bisected.

## Fix

Give the stub of the spec `loaded` and `general`, or provide a fake connection service in that case.
