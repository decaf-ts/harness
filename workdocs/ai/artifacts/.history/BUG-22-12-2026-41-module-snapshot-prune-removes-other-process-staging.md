---
author: claude/sonnet-5.6
session: e2adbb77
date: 2026-12-22
---

# BUG: two processes sharing the plugin module cache can break a plugin activation

## What happens

The plugin fails to activate with `Failed to prepare versioned module snapshot ... ENOENT ... open
'<installRoot>/module-cache/<plugin>/.staging-<digest>-<uuid>/...'`. The server boots without it.

Seen once in 20 runs of the terminal server group, run in two parallel parts. With the terminal plugin absent,
the approval of `terminal-approval-timeout.test.ts` went to the core approval broker, which waited until the
45 s test limit.

## Cause, read in the code

`PluginLoaderService.pruneModuleSnapshots` (`src/plugins/PluginLoaderService.ts`) removes every folder of the
plugin's cache except the active and the previous snapshot, including the `.staging-*` folder another process
is still filling.

## Expected

Pruning leaves other processes' staging folders alone (old abandoned ones may be removed by age).

## Test

Create a `.staging-x` folder in the cache, run a prune: the folder stays.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.

Resolved: the prune keeps every module cache folder of another live process (staging carries the pid, snapshots carry `.users/<pid>` markers); dead or unnamed owners go after one hour. A target published meanwhile is reused, not removed.
