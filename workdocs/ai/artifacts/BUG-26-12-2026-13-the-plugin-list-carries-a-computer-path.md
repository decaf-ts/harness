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

- `src/backend/plugins/PluginLoaderService.ts`, `sanitizeStatusError`: only runs `sanitizeDiagnostic` (secrets, control characters, length), never the path replacement that `pluginRefusalReason` applies to a refusal.
- `entry.error = sanitizeStatusError(...)` in `activateInternalWithHandle` and in the discovery/scan failures keeps the raw module path, spaces included.
- The refusal path was fixed (`pluginRefusalReason`); the status error was not.

## Suggested fix

Run status errors through `pluginRefusalReason` (or apply the same quoted, unquoted, `file:` and Windows path replacement inside `sanitizeStatusError`), keeping the first line and the length limit. Add a test for a plugin whose module path contains a space: `GET /plugins` must report `<path>` and no part of the folder. Check that the error of a failed activation stays readable after that.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
