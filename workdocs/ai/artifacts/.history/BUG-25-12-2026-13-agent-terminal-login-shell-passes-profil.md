---
author: claude/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-24"
resolution: "wontfix"
---

# BUG: a key exported in the shell profile of the user reaches the agent terminal

- Found during: round 3 of `BUG-24-12-2026-15-background-jobs-receive-the-environment.md` (review of round 2)
- Severity: medium (only a key the user exports in a profile file; the server's own variables are withheld)
- Status: open, waits for a decision of the owner

## Symptom

`terminal_create` starts the program with an allowlisted environment, but the shell is a login shell. It reads
`/etc/profile` and `~/.bash_profile` (or `~/.profile`, `~/.zprofile`), so every key exported there is set again and the
command of the model sees it. `bash_persistent` and `pty` do not have this: they start bash with `--noprofile --norc`.

Reproduced with a temporary HOME whose `.bash_profile` exports a fake key: the command of `terminal_create` printed its
value, the same command in `bash_persistent` printed nothing.

## Cause

`plugins/terminal/src/backend/pty/shell.ts:236`: the shell gets `["-l"]` outside Windows, for a terminal of the user and
of the agent alike. `src/backend/core/tools/builtin/pty.tool.ts:117` uses `["/bin/bash", "--noprofile", "--norc", "-i"]`.

## Decision needed

Removing `-l` closes it, but a tool installed by the profile (NVM and the like) is then missing from the agent terminal,
because `NVM_DIR` and the changed `PATH` come from there. Options:

1. Keep `-l` and accept that the profile of the user is visible to the agent.
2. Start agent terminals without profile files, as `bash_persistent` does, and lose NVM and similar tools.
3. Start without profile files, with `PATH` taken once from a login shell and nothing else from it.

Only the terminal of the agent changes; the terminal of the user keeps `-l`.

Test: a temporary HOME with a fake key in `.bash_profile` and `.bashrc`; `terminal_create` must not print it. Never use the
real profile of the user.

**The agent that resolves this MUST move this file to
`workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the
orchestrator's closing commit does it, after the reviewer approves.**

## Decision of the owner

2026-12-24: keep `-l`. A login shell that reads the profile is the common behaviour (Claude Code and Codex started from a terminal see the same variables). Nothing changes.
