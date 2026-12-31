---
author: claude/sonnet-5.6
date: 2026-12-31
---

# A folder can be given to two projects as their main folder

## Found while

Planning spec `account-login` (Default project). Found by reading code, not by running it.

## Symptom and evidence

`ProjectService.create` (`src/backend/core/project/ProjectService.ts`) refuses a folder of another project only for the `workspaceIds` list; a main `workspaceId` sent alone is not checked. `assignWorkspace` and `update` do not check the holder at all. With two holders `projectOf` answers `undefined`, so work in that folder belongs to no project.

## Suggested fix

One holder check used by `create`, `update`, `assignWorkspace` and `addWorkspace`.

**The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
