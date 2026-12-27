---
author: claude-code/claude-opus-5-6
session: cff14cb0-5cf6-4d7b-a733-7cb1a24e9f34
date: 2026-12-26
status: open
---

# Bug: a team run works in the folder where the server started

- **Date**: 2026-12-26
- **Found while**: checking the spec `workdocs/ai/specs/features/agents-plugin/plan.md`. Read in the code, not reproduced.

## Symptom

A team run started with a `workspaceId` does not work in the folder of that workspace. Its tools use the folder of the server process.

## Evidence

- `src/backend/core/agentic/AgenticRunService.ts`, `start`: `request.workspaceId` goes only into `credentialScope`. The conversation of the run is created with `sessionId`, `title`, `model` and `status`, and no workspace.
- Same file, `delegate`: the conversation of each child is created with no workspace either.
- `src/backend/core/tools/ToolRegistry.ts:73-88`: the workspace root of a conversation that has none is `process.cwd()`.

## Suggested fix

Give the workspace of the request to the conversation of the run, and the one of the parent to each child. Decide what a run with no workspace does: refuse, or use an empty folder of its own. Test with a workspace other than the folder of the server and a tool that writes a file.

This matters before the team run gets a screen (OD-5 of the spec).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
