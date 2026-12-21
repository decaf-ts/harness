---
resolved_by: "claude/neutron[1m]"
resolved_session: "fe7cb4e7-1b2a-447f-bbb0-f841f3fbbf0e"
resolved_at: "2026-12-21"
resolution: "obsolete"
resolution_note: "chat page and its floating Workflow/Session panel buttons were deleted in c252eed2; the workspace UI has no floating chat buttons (grep sessionPanel.toggle returns no source match)"
---

# BUG: floating chat buttons cover the first user message

## Symptom
On the chat page, the "Workflow" and "Session panel" floating buttons overlap the
first user message bubble (timestamp and text are partly hidden).

## Reproduce
`npm start`, open http://127.0.0.1:4210, create a session, send one message.

## Status
Pre-existing layout, seen while smoke-testing. Not investigated, not fixed.
