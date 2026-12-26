---
author: claude/claude-code
session: subagent
date: 2026-12-24
---

# A turn started in another tab does not show in the open idle conversation

## Found while

Fixing FIX 1F (running-session follow-up) on 2026-12-24: reviewing the "Left out" note of
`workdocs/ai/artifacts/.history/BUG-24-12-2026-10-opened-running-session-never-follows-the-turn.md`
against the session-turn notice added in `aae58bf4`.

## Symptom and evidence

A session was opened in this page while idle (nothing running or waiting). A turn then starts from
another tab, or from auto-resume: the session list marks the row as running through the
`session-turn` notice (`workspace-session-notices.ts`, `applyLiveNotice`), but the open conversation
does not start following it: no stream is opened and the answer/tool rows never appear until the
session is reopened. `WorkspaceService.openSessionInternal` -> `loadTranscript` runs once at open;
`followTurn` is only reached from `loadTranscript`, from `goOnAfterTurn` after a turn this page was
following ends, or from a local send. `WorkspaceService` does not subscribe to
`HARNESS_WORKSPACE_NOTICES`, so the notice that reports `state: "running"` for the active session is
only consumed by the session list (`harness-workspace-sessions-list.component.ts`).

## Suggested fix

In `WorkspaceService`, subscribe to the workspace notices (`workspace-notices.ts`): when a
`session-turn` notice reports `running` for `this.activeSessionId()` while the chat is idle and not
already following, run the same check as after a turn (`goOnAfterTurn(false)` / the
`sessionNow` + `refreshContextReading` + `followTurn` path, guarded by `loadingTranscript` and the
active session id). Cover the auto-resume origin the same way.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.

## Decision of the owner

2026-12-24: no separate fix on the old code. It is done in phase 3 of `workdocs/ai/specs/one-live-channel/plan.md` (criterion 26). This file stays open until then.
