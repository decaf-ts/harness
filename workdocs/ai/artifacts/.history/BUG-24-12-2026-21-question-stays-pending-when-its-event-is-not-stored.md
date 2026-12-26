---
author: claude/claude-code
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: a question whose event cannot be stored stays pending with nobody waiting

- Found during: round 3 of the notice stream. Status: open, read in the code, not reproduced.

## Symptom

`InteractionService.create` fails, so the tool that asked gets an error, but the question stays listed
and the session keeps its waiting mark until the server stops. An approval ends by its time limit; a
question has none.

## Cause

`create` (`src/backend/core/interaction/InteractionService.ts`) puts the row in `pending` before
`record`. When `record` throws (the append to the session log fails), nothing ends the row.

## Proposal

End the row in a `catch` around `record`, as `create` already does when the server is stopping.
