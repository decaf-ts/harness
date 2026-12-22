---
author: claude/opus-5.6
session: 495706334736
date: 2026-12-22
---

# BUG: the server does not show an event that another process wrote until its next append

- Severity: low (nothing is lost)
- Found by: the reviewer of the schedule fixes, with two real processes

## What happens

Two long-lived processes on one data root. If the second one started before the server, it owns the scheduler lease and
delivers the server's schedule. The event is on disk, but the server's history shows nothing until its own next append or a
restart.

## Starting point

`src/core/session/SessionLogService.ts` (cached sequence and history) and the lease in `src/core/schedule/`. Options: the
server always takes the lease from another kind of process, or it reads the log again when a session is opened.
