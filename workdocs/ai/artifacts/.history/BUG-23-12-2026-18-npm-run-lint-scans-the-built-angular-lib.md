---
author: claude/sonnet-5.6
session: unknown
date: 2026-12-23
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# npm run lint scans the built angular-lib copy

## Context

Found while checking the wording change of the skill delete dialog (commit `0245d83e`).

## Symptom

`npm run lint` reports 7872 problems (7860 errors). Grouped by folder: `angular-lib/fesm2022` 7633,
`angular-lib/tools` 113, `angular-lib/types` 112, `.dsh-screens/plans` 2. `angular-lib` is build output
ignored by git (`.gitignore:51`), so the lint gate cannot show a real error of the repository.

## Suggested fix

Add `angular-lib` (and `.dsh-screens`) to the `ignores` list of `eslint.config.js` (line 36).

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.
