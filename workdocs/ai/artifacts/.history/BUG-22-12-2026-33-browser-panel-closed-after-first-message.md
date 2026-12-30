---
author: claude/sonnet-5.6
session: fd54e0a9-979d-495f-a7c6-e815045f2690
date: 2026-12-22
---

# Browser panel says "The browser was closed" after the first message of a session

Found while verifying the browser lane of the parity work (live run, mock LLM, 2026-12-22).

Reproduce: open a new conversation in a workspace, open the Browser panel, load a page, send any plain
message (no picked elements). The panel shows the banner "Browser viewer unavailable" and the notice
"The browser was closed." as soon as the session exists.

Start at: the panel restarts its feed when the `sessionId` input goes from undefined to the new id
(`plugins/browser/src/ui/browser-panel.component.ts`, `restartFeed`), and the server answers the new
view with the session-gone close (`plugins/browser/src/backend/screencast/registry.ts`). Not diagnosed further.

Reviewer run, 2026-12-22: older than the browser lane of the parity work (the same banner shows with
the panel files from before that lane, and the lane did not edit the backend). Also, a conversation opened with
the "+" button shows the banner before any message, and closing and reopening the panel does not help.

## Resolution (2026-12-22)

A conversation that was not saved yet has an id the server does not know. The view took it for a
deleted session. It now opens the browser of that id.

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
