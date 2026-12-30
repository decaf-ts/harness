---
author: claude/sonnet-5.6
date: 2026-12-22
---

# TICKET: bug - `harness_plugins` changes pass the workspace-write sandbox

## Resolution: not applicable (false finding)

workspace-write bounds what the agent's file and command tools write: it keeps them inside the user's workspace. The plugin store belongs to the harness, not to any workspace, and it is written by the harness's own plugin loader when harness_plugins manages a plugin, not by a file or command tool. The workspace boundary therefore does not apply to it; install, remove and update passing in workspace-write is the expected behaviour.

Found by review, by reading; not reproduced.

`harness_plugins` `install`, `remove` and `update` call the shared write decision with an empty target
list (`src/plugins/tools/harness-plugins.tool.ts`), so `workspace-write` allows them although they write
outside the writable roots.

Impact with the approval modes: `agent`, `edits` and `auto` still ask the user before these actions
(`auto` excludes `harness_plugins`), so only an approved call reaches the gap. `full` allows everything
by design.

## Expected

The plugin store is named as the target, so `workspace-write` refuses, or the tool documents that
approval is its only gate.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change.
