---
author: claude/opus-5.6
session: not available
date: 2026-12-21
---

# Reload with a collapsed sidebar opens an empty workspace

## Found while

Review of `TICKET-21-12-2026-13` (live scenario on a scratch copy of commit `5836f06`), 2026-12-21. Out of
that task's scope: the call named below is the same at its base commit `80fa333`.

## Symptom

1. Open `/workspace/<workspaceId>?sessionId=<sessionId>` of a session with messages.
2. Collapse the sidebar with the pin button (`data-testid="root-shell-menu-pin"`).
3. Reload the page.

The URL keeps the session id, but the chat shows "What do you want to work on?", no session tab and
"Select model". Count of the reply text on screen: expanded 1, collapsed 1, collapsed and reloaded 0.

The collapsed state is kept, so every later reload or link to a session opens empty too. Making the window
narrow (390 px) and wide again also collapses the sidebar and leads to the same result.

## Cause (from the code, not confirmed by a fix)

The only caller of `WorkspaceService.init()` is
`src/ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.ts:63`. A collapsed
sidebar does not mount that component, so the sessions, the models and the route selection are never loaded.

## Suggested start

Call `init()` (it is idempotent) from the workspace page or chat as well, so that loading does not depend on the
sidebar. Add a regression that opens the route with the sidebar collapsed.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
