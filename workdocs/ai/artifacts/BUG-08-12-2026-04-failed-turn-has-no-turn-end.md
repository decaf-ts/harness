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
