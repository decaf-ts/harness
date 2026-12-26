---
author: claude/opus-5.6
session: 89de5424
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: the library adapter writes the disk outside the table lock, and keeps the lock on a missing table

- Severity: high for the write outside the lock (a workflow run already resumed can go back to waiting), low for the lock
  that is kept (found by reading)
- Repository: `@decaf-ts/core`, read-only from here

## Found while

Second round of the leftover file locks (`BUG-23-12-2026-09`), 2026-12-24, reading who takes and releases a table lock.

## Symptom and evidence

`node_modules/@decaf-ts/core/lib/esm/ram/RamAdapter.js`, `update` (line 244) and `delete` (line 289): the lock is taken, and
when the table is not in the cache `NotFoundError` is thrown without `lock.release(tableName)`. The branch for a missing
record releases it. Every later writer of that table in the same process then waits in memory, without a limit. With the
filesystem adapter the lock file stays too, owned by a live process, so the other servers fail after 5 s.

Not reproduced: a repository reads the record first and fails there. A direct `adapter.update` or `adapter.delete` on a
table never written reaches it.

## The write outside the lock

`FilesystemAdapter.create`, `update` and `delete` change the file after the lock was released, so the lock does not cover the
write on disk. **Corrected on 2026-12-24:** an earlier text said that `src/backend/core/workflow/resume-cas.ts` is not
affected. It is. Its own compare and write run under the lock, but a plain `update` of the same row, started before, can still
have its disk write pending. That write then lands after the compare and swap and replaces the version that won.

Shown by the review of the third round of `BUG-23-12-2026-09`, in one process with a 150 ms delay injected: the compare and
swap won with version 202 and the late write of a plain update put the row back to waiting.
`src/backend/core/workflow/WorkflowService.ts` does plain updates on that table (lines 1384 and 1421). That a resumed run can
be resumed again and charged twice is an inference from that interleaving, not something reproduced here.

## Suggested fix

In the library: `try`/`finally` around the body of the three methods, and the disk write of the filesystem adapter inside the lock. Until then, here:
every write of a workflow run through `updateIfVersion`, or an adapter of the harness that writes the disk under the lock.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change
that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer
approves.
