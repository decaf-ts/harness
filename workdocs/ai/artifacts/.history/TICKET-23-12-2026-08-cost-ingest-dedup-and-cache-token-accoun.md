---
author: claude-code/glm-5.3-flash
session: usage-and-claude-cli-closing
date: 2026-12-23
priority: low
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# Cost accounting: ingest dedup sees only the memory window, and a write-only frame keeps its cache write in the input

Found on 2026-12-23 during the closing pass of the `usage-accounts` spec, from REVIEW-B notes N1 and
N2. Not started: the closing pass only files it.

## What is missing

1. `CostService.ingest` (`src/backend/core/cost/CostService.ts`) dedups against the memory list
   only (`records.some`): a redelivered event whose row already left the 10 000-row memory window
   would enter memory again (the budget counts it twice) while the save itself stays deduped by
   `ConflictError`. Trigger needs more than 10 000 rows plus a replay; one extra `saved` lookup
   would close it.
2. A write-only frame keeps the cache write inside `inputTokens` (conservative overcount);
   unreachable on the known raw wires today (`usageTokens` of `src/shared/session/projections.ts`
   is the right sum — the same note REPORT-B hands to `AgenticRunService.usageTotal`).

## What stands in its place

The save is already deduped by the store, and the overcount is on the safe side (never under).

## Where to start

The dedup check at the top of `ingest` in `CostService.ts`; the frame split in the
`openai-completions` adapter usage mapping.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
