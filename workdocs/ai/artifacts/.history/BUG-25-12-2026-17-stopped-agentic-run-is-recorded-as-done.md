---
author: claude/claude-code
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: an agentic run whose conversation is stopped is recorded as done

- Found during: FIX 6, Stop (`REPORT-FIX-6-stop.md`). Status: open, read in the code, not reproduced.

## Symptom

Stop on the root conversation of an agentic run ends its turn and nothing else runs, but the run says `done`. A delegated
sub-agent that is stopped alone is also told to its parent as `done`.

## Cause

`AgenticRunService` (`src/backend/core/agentic/AgenticRunService.ts`, `execute` and `delegate`) decides `cancelled` or `done` from
its own `state.controller`. A stop by the session (`SessionLogService.cancelRunningTurns`) aborts the turn, not that controller, and
`runAgent` drops `turn.cancelled`.

## Proposal

In `runAgent`, use `turn.cancelled`: abort `state.controller` when the root turn was stopped, and report a stopped child as `cancelled`.
