---
author: claude-code/deepseek-v4.1-flash-2
session: not available
date: 2026-12-21
---

# TICKET: Forked and rewound child sessions are not listed under their workspace

## Found while

Reviewer run of the group-3 spec (`workdocs/ai/specs/features/group-3-workspace-chat-session-and-actions/`,
C18/C20/C22 live walk and `evidence/after-live-walk.md` observation), worktree branch
`task/genui-2f58d598`, head `a67816a`, base `cf7d325230df8f697295a87bbe5ed4c188410364`, 2026-12-21.
The child is opened through `?sessionId=<child>` and renders/reloads its copied prefix; it is only
absent from the workspace sidebar list.

## What is missing

`SessionLogService.forkSession` creates the child session without inheriting the source's
`workspaceId`/`projectId` scope (`src/core/session/SessionLogService.ts:741`), and neither
`POST /sessions/:id/fork` (`src/server/services/SessionsApiService.ts:576`) nor the rewind plugin
passes the source scope. The workspace's `sessionIds` therefore omits the child, so the sidebar
(`GET /workspaces` -> `sessionIds`) does not list it until it is re-scoped or reopened by URL.

## Evidence

- Reviewer live walk at head: `POST /sessions/agent-chat-1797845082478-1/fork` returned child
  `d314a056-92ae-4251-a88b-cd136354d9c9`; `GET /sessions` returned the child with
  `parentSessionId: "agent-chat-1797845082478-1"`, `origin: "fork"` and no `workspaceId`, while the
  source retained `workspaceId: "workspace-5320fa3e-66c5-4b1c-ab9c-183e1742e0ae"` and stayed listed.
  The sidebar after Fork listed only the source (`Reply with exactly: OK`), not the child. Same
  observation for the rewind child `rewind-986c52bb40e6dc4b868a802bada283c6`.
- Implementer delivery report records the same observation ("forked/rewound child sessions opened
  and rendered their copied prefixes, but they do not appear as sidebar rows under the workspace
  because the core fork child does not inherit `workspaceId`").
- Spec AC 19/21 only require the source to remain listed and the child to open/reopen through
  `?sessionId=<child>`, so this is out of the group-3 scope.

## Suggested start

Add an optional scope inheritance to `SessionLogService.forkSession` (copy `workspaceId`/`projectId`
from the source when the input does not override it) or pass the source's `workspaceId` from
`SessionsApiService.forkSession` and the rewind plugin, register the child in the workspace
registry, and add a server regression asserting `GET /workspaces` `sessionIds` includes the child
while the source remains listed. Confirm the sidebar updates after the existing `loadSessions()`
refresh.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.

## Owner requirements (2026-12-21)

These override anything above that treats rewind like fork.

- Rewind does not create a child session in the list: it stays in the same window.
- A forked session is listed nested directly below the session it was forked from
  (indented under the parent row), not as a separate top-level row.
- The forked row carries one icon so the fork relation is visible at a glance.
- After forking, the view switches to the forked session.
