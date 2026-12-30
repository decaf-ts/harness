---
author: claude/sonnet-5.6
session: subagent
date: 2026-12-23
---

# Routes that outlive a disable are not mounted on a second boot in one process

## Found while

Testing `GET`/`PUT /git/settings` after a disable (DECAF-895, Git plugin), 2026-12-23.

## Symptom and evidence

Boot the harness from `lib/esm`, close it and boot it again in the same process: the controllers a plugin mounts in
`registerAlways` (`{ always: true }`) answer 404 from the second boot on, while the loader reports
`alwaysRegistered: true` and no error. `GET /terminal/settings` does the same as `GET /git/settings`, so it is not of
one plugin. One boot per process, as the CLI does, is fine.

In `tests/integration/server` a test of such a route passes only in the first server its file boots
(`git-settings-off.test.ts` is alone for this reason, and `browser-plugin-restart.test.ts` reads the
browser settings from the service after its second boot).

## Suggested fix

Start at `PluginHttpRegistry.mountController` and at what `for-nest` keeps between two applications of one process.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change
that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer
approves.
