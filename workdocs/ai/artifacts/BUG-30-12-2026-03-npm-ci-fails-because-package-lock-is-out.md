---
author: zcode/claude-sonnet-5-6
session: not available
date: 2026-12-30
---

# BUG: `npm ci` fails because `package-lock.json` is out of sync

## Found while

Planning the spec `git-panel-redesign` at commit `b76c9429a`. The dispatch page reported that
`npm ci` fails at this base (`@decaf-ts/harness-remote`, `@types/node`). `npm ci` was not run again
(installs are forbidden in that task); the facts below come from reading the files.

## Symptom and evidence

- `plugins/remote/package.json:2` declares the workspace `@decaf-ts/harness-remote`, and the root
  `package.json` includes `plugins/*`.
- `package-lock.json` has no `plugins/remote` entry and no `node_modules/@decaf-ts/harness-remote`
  entry (count of both: 0).
- Workspaces ask `@types/node` `^24.0.0` (for example `plugins/git/package.json`), while the lock
  resolves `node_modules/@types/node` to `26.6.12`.

## Suggested fix

Refresh the lockfile in a change of its own (`npm install --package-lock-only`), check the diff,
then confirm `npm ci` on a clean checkout. Mind the locally built `@decaf-ts` packages listed in
`AGENTS.md`, "Decaf packages with a pending release".

The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
