---
author: claude/claude-opus-5-6
session: b428aa16-6a14-42ea-acb3-7f8855c569de
date: 2026-12-22
---

# Start Session on the home page ignores the worktree isolation of the git plugin

## Context

Found on 2026-12-22 while moving the registration of the git screens into the git plugin (`DECAF-895`), in the browser check of `autoIsolate`.

## Symptom

With `autoIsolate` on, "Start Session" of a workspace card opens the conversation in the workspace itself: no worktree is
created and `GET /workspaces/:id/git/config` is never asked. "+" (new session) in the workspace page isolates as expected.

## Cause

`src/ui/harness/workspaces/harness-workspaces-list/harness-workspaces-list.component.ts:408` (`handleStartSession`) only
navigates to `/workspace?workspaceId=...`. The new-session target is asked in one place,
`src/ui/harness/workspaces/workspace.service.ts:918` (`newSession()`), which this path never calls. Nothing in the git
plugin is involved, and the move of its registration did not change it.

## Where to start

Decide with the owner whether "Start Session" should isolate (the setting says "every new session"). If so, the workspace
page has to call `newSession()` when it is opened to start one.

## Resolution

Resolved on 2026-12-24 by the new-conversation-screen change. New-session isolation no longer runs from
`newSession()` (the `+` path alone): every entry (`+`, the workspace page, "Start Session" on the home
page) starts the same fresh conversation state and the first message goes through
`WorkspaceService.prepareFirstMessage` -> the registered `NewSessionIsolationProvider` (`plugins/git`
host), when the worktree checkbox of that conversation is checked. The checkbox follows the git
plugin's `autoIsolate` default and is shown only while the git plugin is active; with the server path
home "Start Session" reaches `/workspace?workspaceId=...` with no session, the same fresh state and
the same first-message decision, so it isolates like the `+` action.

Verification: `npm run test:frontend -- '**/{plugins/git/src/ui/helpers/auto-isolation,plugins/git/src/ui/components/worktree-toggle/worktree-toggle.component,plugins/workspaces/src/ui/plugin,src/ui/harness/workspaces/workspace.service,plugins/workspaces/src/ui/components/chat/chat.component,plugins/chat/src/ui/components/chat/chat.component,src/ui/stories/pages/mock-app}.spec.ts'`
(see `REPORT-new-conversation-screen.md` for the final run and counts); the story page spec covers
worktree on (the session is created in the new worktree), worktree off (stays in the current
workspace), failure (reason shown, draft kept, no send) and git off (only the workspace selector).

## Closing

Moved to `workdocs/ai/artifacts/.history/` with this resolution.
