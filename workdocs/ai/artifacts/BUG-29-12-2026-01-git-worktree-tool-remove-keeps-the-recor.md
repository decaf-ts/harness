---
author: claude/neutron
session: c8548b8e-0db2-4368-b32e-755027779dec
date: 2026-12-29
---

# Bug: `git_worktree` remove keeps the record of a task folder

## What was being done

Spec `teams`, slice 8 (a folder for each code task, and the merge up the tree), commit `ea286e298`. While registering the folder of a code task, `WorkspaceRegistry.list()` stopped returning records that carry `taskId` (criterion 52: a task folder is in no list of the workspaces).

## Symptom and evidence

`plugins/git/src/backend/tools/git-worktree.tool.ts:320-336` (the `remove` action of `GitWorktreeTool`) finds the workspace record of the removed worktree through `registry.list()` and deletes only the match it finds there. Since slice 8, `WorkspaceRegistry.list()` returns only ids in `snapshot.workspaceIds`, and a record created with `taskId` (by `GitTaskDeliveryService.open`) never enters it (`src/backend/core/workspace/WorkspaceRegistry.ts`, `create`). Removing a task folder through the tool therefore deletes the folder and the branch but leaves its `WorkspaceRecord` behind (`registry.get(worktree.workspaceId)` still answers, with `taskId` and the path that no longer exists). The `git_worktree` tool reaches any managed worktree by `worktreePath` (it lists them through `GET /workspaces/:workspaceId/git/worktrees`, not through the registry), so a task folder is reachable by that action today.

Reproduce: open a code task folder (`GitTaskDeliveryService.open`), call the `git_worktree` tool with `{ action: "remove", worktreePath: <folder>, deleteBranch: true }`, then read `WorkspaceRegistry.get(<record id>)`: the record is still there.

## Suggested fix

Resolve the record before removing the worktree (the path still exists then, so `registry.resolveByPath(worktreePath)` finds a task record too), and delete it after `removeWorktree` answers `ok`. Starting point: `case "remove"` of `plugins/git/src/backend/tools/git-worktree.tool.ts:288-339`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
