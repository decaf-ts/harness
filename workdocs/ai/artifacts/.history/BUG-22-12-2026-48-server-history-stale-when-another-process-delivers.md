---
author: claude/opus-5.6
session: 495706334736
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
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

## Seen again, 2026-12-24 (file lock work)

Same cause, without a scheduler: two servers on one data root, twenty events of one session appended half by each. All
twenty files are on disk, but `history` of the second server sometimes misses some of them. The fs adapter reads the disk at
boot and then only follows the folder watcher, which can lag behind; `SessionLogService` reads the disk again
(`loadRecords`, `src/backend/core/persistence/fsStore.ts`) only when it appends. It made the test "two live servers write
together" fail now and then; that test (`tests/integration/core/persistence/persistence-lock.test.ts`) now reads the
disk. Commit `3c95719f` holds the version that asked the second server.
