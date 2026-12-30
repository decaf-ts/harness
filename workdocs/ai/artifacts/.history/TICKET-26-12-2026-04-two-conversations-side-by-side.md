---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
status: open
resolved_by: "claude-code/orchestrated"
resolved_at: "2026-12-27"
resolution: "fixed"
resolution_note: "Split view delivered: panes component, DcfHarnessPanesService, Open in > Split view and Alt+click."
---

# Ticket: two conversations side by side

Requested by the owner on 2026-12-26: a split view of the Workspace, the last thing of the present queue. A large feature, and it has to come.

## Wanted

"Open in: split view" in the menu of a conversation (`TICKET-26-12-2026-03`) opens it beside the one on screen, each with its own composer, model, approvals and running answer.

## Why it is large

The page holds one conversation: `WorkspaceService` (`src/ui/harness/workspaces/workspace.service.ts`) keeps one active session, and the top bar, the side panel, the bottom region and the shortcuts follow it.
It needs that state for each pane, one pane with the focus, and the panels following the focus. The side panel already takes its session from the page (`registerRightPanelPage`), which helps.

## Before planning

After `TICKET-26-12-2026-02` (the Workspace in its plugin) and the step of the conversation in `workdocs/ai/specs/features/connections/`, so that two conversations share one connection. The owner is asked
about the behaviour before the plan: how many panes, what each address opens, what happens in a narrow window.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
