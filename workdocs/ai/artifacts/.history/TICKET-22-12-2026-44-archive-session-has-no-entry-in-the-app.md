---
author: claude/claude-sonnet-5-6
session: right-panel-implementer
date: 2026-12-22
---

# TICKET: no screen of the running application archives or deletes a session

## Current situation

The only client call of `POST /workspaces/sessions/:id/archive` is `HarnessWorkspacesPage`
(`src/ui/harness/workspaces/harness-workspaces-page`), which no route of `src/frontend` renders.
The right panel closes the tabs of a session archived there, and of the source of a rewind, but the
person cannot archive a session from the application, and no client call deletes one.

## Needed

An archive (and, if wanted, delete) entry on the session rows, calling
`forgetRightPanelSession(sessionId)` after success.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/`.
