---
author: claude/opus-5.6
session: 495706334736
date: 2026-12-21
---

# BUG: reloading or leaving the page leaves the terminal shell running

Found on 2026-12-21 during the live check of `BUG-21-12-2026-24`.

## Symptom

`TerminalComponent` closes its PTY session in `ngOnDestroy`. Angular does not run it when the browser
reloads, navigates to another document or closes the window, so the session and its shell stay on the
server. The terminal always opens a new session when it mounts and never returns to the old one, so each
reload adds one shell. They were still running 20 seconds later; no expiry was looked for beyond that.

Reproduce, with the terminal plugin enabled:

1. Open a workspace and the Terminal card; wait for the prompt.
2. Reload the page, or open another address in the same browser tab.
3. `GET /terminal/pty/sessions?owner=default` still lists the session as `running`.

Four page visits that each opened the terminal and then navigated away left four running sessions
(`pty-2` to `pty-5`), each with its own pid.

## Where to start

`plugins/terminal/src/ui/components/terminal/terminal.component.ts` (`ngOnDestroy`) and
`plugins/terminal/src/ui/transport/terminal-pty.client.ts` (`close`). Options: close on `pagehide` with a
request that survives the page (`fetch` with `keepalive`), or let the server end sessions nobody polls
(the terminal polls every 700 ms), which also covers a browser crash.

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes
it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
