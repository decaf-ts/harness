---
author: claude-code/implementer
session: not available
date: 2026-12-26
status: open
---

# Bug: the plugin list carries a computer path in the error of a failed plugin

- **Date**: 2026-12-26
- **Found while**: fixing the plugin switch after the review `workdocs/ai/reports/REVIEW-plugin-switch-lock.md` (note N1). Read in the code, not reproduced in this task.

## Symptom

`GET /plugins` reports the `error` of a plugin that failed to activate with a path of the computer in it (for example `Cannot find module '/home/someone/.../bundle.mjs'`), so the screen and every reader of the status see part of the machine.

## Evidence

- `src/backend/plugins/PluginLoaderService.ts`, `sanitizeStatusError`: only runs `sanitizeDiagnostic` (secrets, control characters, length), never removes paths of the computer.
- `entry.error = sanitizeStatusError(...)` in `activateInternalWithHandle` and in the discovery/scan failures keeps the raw module path, spaces included.
- The refusal path of `POST /plugins/:id/enable|disable` no longer sends error text at all (fixed sentence, detail only in the server log); the status error of `GET /plugins` was not changed.

## Suggested fix

Keep the detail of a failed activation out of the status `error` (for example its class and a fixed sentence, the full text in the server log) or sanitize the status error without relying on path patterns. Add a test for a plugin whose module path contains a space: `GET /plugins` must report no part of the folder. Check that the error of a failed activation stays readable after that.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
