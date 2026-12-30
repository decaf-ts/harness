---
author: claude-code/claude-sonnet-5-6
session: 307bf505-b673-4657-93b4-86598a0fe139
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# The front-end import boundary does not run in `npx eslint .`

Found while moving the back-end folders into `src/backend` (TICKET-22-12-2026-61). The gap existed
before that move.

## What is missing

- `src/frontend/eslint.config.mjs` ignores `src/app/**`. A forbidden import in
  `src/frontend/src/app/app.component.ts` gives exit 0 with "File ignored".
- The `src/frontend/src/**` boundary block of the root `eslint.config.js` is applied only by
  `tests/unit/structure/import-boundaries.test.ts`, on synthetic probes, never on the real files.
- `src/ui` has no boundary block at all.

Blocked by its absence: a real front-end file can import a back-end folder and no gate reports it.

## Where to start

Make the lint run apply the root boundary block to `src/frontend/src/app/**`, add a block for
`src/ui`, and fix whatever they then report.

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that
completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer
approves.
