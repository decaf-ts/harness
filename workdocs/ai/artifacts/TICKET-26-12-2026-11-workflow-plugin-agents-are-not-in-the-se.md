---
author: claude-code/neutron-1m
session: 577617fa-1547-48c4-9c9b-52ed64177384
date: 2026-12-26
status: open
---

# Ticket: workflow plugin agents are not in the session task list

- **Date**: 2026-12-26
- **Found while**: fixing the review notes of session-info slices S1 to S3 (`workdocs/ai/reports/REVIEW-session-info-server.md`, note N5)

## What is missing

Agents of the workflow plugin (`pstack_subagent`) are run by `WorkflowSubagentService`, not `SubagentService`, so `GET /sessions/:id/tasks` neither lists them nor stops them. The plan names only `SubagentService` for S2, so this is outside that slice.

## Current state

- `SessionInfoService.tasks` and `stopTask` (`src/backend/core/info/SessionInfoService.ts`) read `SubagentService.activeDescendantTasks`, `SubagentService.onChange` and `collectDescendants` only.
- `SessionTaskSource` listens to `SubagentService.onChange` only.
- `WorkflowSubagentService` keeps its own runs and has no part in `SessionInfoParts`, so the box shows no workflow agents and its "ended" count does not include them.

## What is blocked

The session info box cannot show or stop a workflow agent running in the background; the owner should know the list is limited to `SubagentService` children. To resolve it, give `SessionInfoService` a source for workflow agents (or a shared task-source registry both services feed) and cover its start/stop/end in the `SessionTasks` update.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
