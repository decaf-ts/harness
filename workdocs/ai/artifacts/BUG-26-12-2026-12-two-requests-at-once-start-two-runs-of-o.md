---
author: claude-code/claude-opus-5-6
session: cff14cb0-5cf6-4d7b-a733-7cb1a24e9f34
date: 2026-12-26
status: open
---

# Bug: two requests at once start two runs of one task

- **Date**: 2026-12-26
- **Found while**: checking the spec `workdocs/ai/specs/features/agents-plugin/plan.md`. Read in the code, not reproduced.

## Symptom

When two requests give the same task to the same agent at the same time, two runs may start. The task keeps only the last one, and the other goes on with nobody watching it.

## Evidence

`src/backend/core/task/TaskRoutingService.ts:369-406`, `routeToAgent`: the check `task.agentProfileId === agentProfileId && task.runId` uses the task read before. Then `agentic.start` is awaited, and only after it `tasks.setRoute` stores the `runId`. Nothing holds the task between the check and the write.

## Suggested fix

Run the check, the start and the write one at a time for each task, as `TeamTaskService.enqueue` does for a team, and read the task again inside. Test with two calls of `route` in `Promise.all` and a fake run service: one start, and the second answer is `linked`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
