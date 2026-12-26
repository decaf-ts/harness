---
author: claude-code/glm-5.3-flash
session: usage-and-claude-cli-closing
date: 2026-12-23
priority: normal
resolved_by: "claude/neutron"
resolved_session: "3b945dee-72d6-4a26-89a3-9311f08e526f"
resolved_at: "2026-12-25"
resolution: "fixed"
resolution_note: "CliQuota.read returns stale and CliModels.fetch refuses when the CLI is off, starting no process; CliService.update restores the saved default when turned on (eee53746, 59b3ca62)."
---

# CLI switch off/on: routes start processes and the saved default waits for a boot

Found on 2026-12-23 during the closing pass of the `claude-cli-provider` spec, from REVIEW-F notes 1
and 2. Not started: the closing pass only files it.

## What is missing

Two behaviours of `CliService` around the on/off switch of a CLI (`plugins/providers/src/cli`):

1. `GET /cli/:id/usage` and `POST /cli/:id/models` on a CLI whose switch is **off** start
   processes: `ready()` (`src/cli/backend/services/CliService.ts` about line 405) checks only
   installation and login, never `row.on`, so a quota or models request while off runs
   `--version`/`auth status` and, with no fresh cache, a `get_usage`/`supportedModels` process of
   its own. Criterion 6 of the spec says "WHILE the CLI is off, no `claude` process SHALL exist";
   the flagged decision of REPORT-E and `plugins/providers/AGENTS.md` sanction only the version and
   login asks while off. The owner must choose: gate the two routes when `row.on` is false, or
   extend the off-state exception.
2. A saved default that names a CLI is restored only at `attach` (boot). Turning the CLI on
   mid-session (`update on:true` -> `offer`) never re-reads it
   (`src/cli/backend/services/CliModels.ts`, `restoreDefault` called only from `attach`), so the
   user's default stays unapplied until the next restart.

Also unproven and parked here: the Windows paths written by track E (`taskkill`, `.cmd` quoting,
the PowerShell sign-in command) cannot be run by anything in this repository (REVIEW-E note 4);
prove them on a Windows machine.

## What stands in its place

The screen shows the quota of an off CLI (the server answers `stale`), and the user waits for a
restart to get the saved default back.

## Where to start

`CliService.ready()` for the `row.on` check; `CliModels.restoreDefault` for a second call site on
`offer`. Both fixes need the owner's word on criterion 6 first.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
