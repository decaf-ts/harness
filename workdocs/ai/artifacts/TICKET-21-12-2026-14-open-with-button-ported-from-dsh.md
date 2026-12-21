---
author: claude-code/sonnet-5.5
session: 8cd09092-e091-4a95-b2a6-1a56ed8906b5
date: 2026-12-21
---

# TICKET: "Open with" plugin for workspaces, with a default editor setting

## Found while

Owner request on 2026-12-21.

## What is missing

A harness plugin, enabled by default, that opens a workspace in a local application.

## Behaviour

- A split button at the top right of the workspace screen.
  - The main part opens the workspace folder in the default editor; with none chosen or installed,
    in the system file manager.
  - The arrow opens a menu: file manager, terminal, the editors installed on the machine, and
    "Copy path". Each item shows the application name and an icon.
- The workspace settings gain "Default editor": a single selection listing the editors installed
  on the machine.
- The server detects the applications and launches them (Linux, macOS, Windows).
- A failed launch tells the user which application failed and why.
- The launch request carries a workspace id and an application id only, never a path or a command,
  and is refused when it is not from the local machine.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
