---
author: claude/opus-5.6
session: 495706334736
date: 2026-12-21
---

# TICKET: the server should end terminal sessions nobody polls

Found on 2026-12-21 while fixing `BUG-22-12-2026-07`. The client now closes its session when the page is
reloaded, left or closed. Two cases never reach the server, and their shells were not seen to end:

- the page is left while `POST /terminal/pty/sessions` is still pending: the client does not know the id. Live
  check: the session was still running about 45 seconds after the reload;
- the browser is killed, crashes or loses the network: nothing is sent.

## What stands in its place

Nothing found in the plugin: `TerminalPtyService` (`plugins/terminal/src/backend/pty/TerminalPtyService.ts`)
ends a session only on `close` or when the service is disposed.

## Recommendation

The terminal polls `GET /terminal/pty/sessions/:id` every 700 ms while connected, so the server can keep the
time of the last call per session and close the ones that stay silent. Points to decide:

- The limit must be well above one minute, because browsers slow the timers of background tabs. Five minutes is
  a suggestion, as a new `TERMINAL__*` setting where `0` turns it off.
- A computer that sleeps longer than the limit loses its terminal; the panel then shows "Disconnected".
- Apply it only to sessions opened through the HTTP routes, never to those of the agent's `pty` tool.

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes
it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**

Resolved (2026-12-22): the terminal screen now holds a live channel, and the server ends the terminals of a page
that is gone after the reconnect grace (`TERMINAL__LIVE__GRACE_MS`, 30 s); a parked terminal of a session is kept on
purpose. The `pty/sessions` routes, which no screen calls now, still end a session only on `close`.
