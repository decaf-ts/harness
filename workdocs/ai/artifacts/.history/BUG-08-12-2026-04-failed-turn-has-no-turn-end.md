---
resolved_by: "claude/neutron[1m]"
resolved_session: "fe7cb4e7-1b2a-447f-bbb0-f841f3fbbf0e"
resolved_at: "2026-12-21"
resolution: "fixed"
resolution_note: "AgentLoopService catch appends/emits turn/end status=failed (src/core/agent/AgentLoopService.ts:946-973, commit 3080ef53); transcript renders data-error row (src/ui/harness/workspaces/harness-session-transcript.ts:61-66); test tests/unit/core/agent/turn-activity.test.ts:47 passes"
---

# BUG: a failed agent turn leaves no durable record

## Symptom
Reopening a session shows the user message of a failed turn with no answer and no error.
The client re-reads the history for up to 5 minutes because the turn looks unfinished.

## Cause
The `catch` block of the turn loop in `src/core/agent/AgentLoopService.ts` sets the in-memory
agent status and rethrows without appending `turn/end` (found by reading the code, not
reproduced).

## Pending
Append `turn/end` with an error status, and show it in the transcript.
