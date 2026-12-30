---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
status: open
resolved_by: "claude-code/orchestrated"
resolved_at: "2026-12-27"
resolution: "fixed"
resolution_note: "Files, Git and Terminal read the page through HARNESS_WORKSPACE_PAGE (AD-134)."
---

# Ticket: Files, Git and Terminal read the page of the side panel, not the Workspace

Found while planning step B of the side panel (`workdocs/ai/specs/features/side-panel/`).

The panel becomes a plugin that any page can use: the page registers itself and gives the session, the workspace and the folder. The tabs of the files, git and terminal plugins still ask `WorkspaceService` for them, so in a second page they would show the folder of the Workspace.

## Wanted

These tabs read the page registered in the side panel. Needed before a second page uses the panel; nothing changes while the Workspace is the only one.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
