---
author: claude/claude-code
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: Stop leaves the approval of the stopped turn pending

- Found during: round 3 of the notice stream. Status: open, read in the code, not reproduced.
- Related: BUG-24-12-2026-20 (Stop).

## Symptom

A turn that waits for a tool approval is stopped. The approval stays listed and the session keeps its
waiting mark until somebody answers it or it expires (5 minutes).

## Cause

`ToolRegistry.execute` calls the approval handler without the abort signal of the turn, and
`ApprovalBrokerService.request` (`src/backend/core/tools/ApprovalBrokerService.ts`) takes none.

## Proposal

Pass the signal in the request and end the record with `abandon`, as an expiry does.
