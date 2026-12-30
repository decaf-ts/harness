---
author: claude/opus-5.6
session: subagent
date: 2026-12-23
---

# A leftover file lock blocks every later server

## Found while

Checking that the saved custom commands survive the move to `plugins/commands`, 2026-12-23: a server was started twice on
one temporary home with the `fs` adapter.

## Symptom and evidence

A server process that ends in the middle of a write leaves `<persistence root>/fs/locks/harness_session_events.lock`. The next
server on the same data starts and answers reads, but the first request that appends a session event never answers
(waited 45 s, twice). It happens with the build from before the move too, so the plugin is not the cause.

`FilesystemLock.takeLock` (`node_modules/@decaf-ts/core/lib/esm/fs/locks/FilesystemLock.js`) creates the file with `O_EXCL` and, on
`EEXIST`, waits and tries again with no limit. The file is empty: it names no owner, so nobody can tell it is stale.

Reproduce: start a server with `PERSISTENCE__ADAPTER=fs` on an empty root, send a message and end the process with
`process.exit()` while the turn runs, so the lock stays. Start it again and post `/goal x` to `/sessions/:id/commands`.
Creating an empty `harness_session_events.lock` by hand should give the same (not tried).

## Suggested fix

In the library: write the process id in the lock and take over one whose process is gone, or give the wait a limit
that ends in an error. Here, until then: remove the locks at boot in `HarnessFilesystemAdapter`, once it is certain that no other
server uses the same root.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change
that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer
approves.

## Resolution

Fixed in `3c95719f` (`DECAF-895 fix(persistence): reclaim leftover fs locks from dead servers and fail stuck waits`).
Harness fs adapters now install `HarnessPersistenceLock` (`src/backend/core/persistence/persistenceLock.ts`) and
`HarnessFilesystemAdapter` registers each live server (pid, `/proc` start time, host) beside the table locks
(`serverPresence.ts`). A leftover lock is removed only when no other live server of the data root exists and no
other-host or unverifiable record is present; in doubt it stays with a warning. A wait past the fixed 5 s limit
(`PERSISTENCE_LOCK_WAIT_MS`) fails with `PersistenceLockTimeoutError` (503, `BaseError`) to the client. A waiting
server also reclaims the lock when the holder dies while it runs. Tested with real processes: SIGKILL mid-write and
a new server answering a message, two live servers, a stuck one, and two starting together; `two-writers` and
`one-scheduler` still pass. The library `@decaf-ts/core` should still write the owner in the lock so its
`FilesystemLock` can recover without the harness registry.

## Second round, 2026-12-24

The review refused the fix above: it could remove the lock of a live server. The server records and the sweep at boot are
gone. The lock file now carries its owner and is removed only when that owner is proven dead. An empty lock, which is what
the previous version leaves, is never removed: the write fails after 5 s and the error names the file. Report:
`workdocs/ai/reports/REPORT-BUG-23-12-2026-09-round-2.md`.
