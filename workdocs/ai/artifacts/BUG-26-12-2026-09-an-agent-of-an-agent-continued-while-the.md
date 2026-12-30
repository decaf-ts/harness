---
author: claude-code/neutron-1m
session: 577617fa-1547-48c4-9c9b-52ed64177384
date: 2026-12-26
status: open
---

# Bug: an agent of an agent continued while the middle agent is idle is not in the task list

- **Date**: 2026-12-26
- **Severity**: low (latent; the product cannot reach it today because the base bundle starts with depth 1)
- **Found while**: fixing the review notes of session-info slices S1 to S3 (`workdocs/ai/reports/REVIEW-session-info-server.md`, note N1)

## Symptom

`SubagentService.activeDescendantTasks` / `activeDescendants` (`src/backend/core/subagent/SubagentService.ts`) walk only the live `active` map links. A grandchild started or continued while its parent agent is idle (not in `active`) has an active entry whose `parentSessionId` is the idle parent session id; the walk never reaches it, so `SessionInfoService.tasks` answers `{ running: [], ended: 1 }` although the grandchild is running.

## Evidence

- `SubagentService.ts`, `descendantIds`: only adds a child whose `parentSessionId` is the requested session or an already-found active child.
- Review probe: an agent of an agent continued while the one in the middle is idle; `isActive = true`, answer `{"running":[],"ended":1}`; AC 6 wants it in `running`.
- Today `src/backend/plugins/builtin/base.bundle.ts` starts `SubagentService` with the default depth 1 and the delegation tool cuts `maxDepth` to it, so the probe needed depth 2 and the product does not reach it yet.

## Suggested fix

Walk the durable parent links (`collectDescendants` in `src/backend/core/tools/builtin/subagent.shared.ts` already has the walk) and match the active entries by child session id instead of walking only `active` links in `descendantIds`. Add a test with `maxDepth` 2, an ended middle agent, and a continued grandchild.

## The same case when it ends

`SubagentService.notifyChange` tells the parent and the active ancestors of a child. When the middle agent ends before the one below it, the conversation at the top is not told of the end of the lower one. Read in the code, not run: the depth is 1 today. Fix both together.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
