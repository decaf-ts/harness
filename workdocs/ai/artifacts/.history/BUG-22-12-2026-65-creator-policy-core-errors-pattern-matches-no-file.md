---
author: claude-code/claude-sonnet-5-6
session: 307bf505-b673-4657-93b4-86598a0fe139
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# Creator policy protects `core/errors.ts`, a file that does not exist

Found while moving the back-end folders into `src/backend` (TICKET-22-12-2026-61). The defect existed
before that move.

## Symptom and evidence

- `plugins/creator/src/backend/console/policy.ts:45` protects `src/backend/core/errors.ts`
  (`src/core/errors.ts` before the move). No such file exists.
- The real file is `src/shared/errors.ts`, which no entry of `PROTECTED_PATH_PATTERNS` matches.
- `src/backend/server`, `src/backend/sdk`, `src/backend/acp` and `src/backend/cli` have no folder
  pattern, neither now nor before the move.
- Reach: the policy checks paths relative to the plugin package, so no direct write to a host file
  was seen. This was not tested end to end.

## Suggested fix

Point the pattern at `src/shared/errors.ts`, decide whether the four folders without a pattern need
one, and add a test that fails when a protected pattern matches no file of the repository.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that
completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer
approves.
