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

## Closing

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
