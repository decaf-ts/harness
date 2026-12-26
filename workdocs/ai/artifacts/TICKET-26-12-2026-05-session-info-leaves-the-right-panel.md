---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
status: open
---

# Ticket: the session info leaves the right panel and opens from an icon

Requested by the owner on 2026-12-26. "Session info" is information of the conversation, not a tool of the right panel.

## Wanted

- It is no longer an entry of the right panel. An icon at the top right, between the button of the bottom region and the button of the side panel, opens it in a **floating box**.
- The icon is disabled while no conversation is open.
- The box shows real data: no line says that something is unavailable when the server has it.

## Data, state on 2026-12-26

| Item | State |
| --- | --- |
| Workspace, conversation, model, usage | shown today (`src/ui/harness/workspaces/harness-workspace-inspector`) |
| Branch | the panel has a fixed "not exposed" text, but `GET /workspaces/:id/branch` exists and the footer of the chat shows it |
| Account | a fixed text too; `GET /usage/accounts` of the usage plugin has what is left at some providers |
| Changes, lines added and removed | in the contracts of the git plugin |
| Background tasks, with a button to stop | commands: `GET /jobs?sessionId=` and `POST /jobs/:jobId/kill`, read by no screen; subagents: check whether they can be listed |
| Instructions (`AGENTS.md`, `CLAUDE.md`) | read by `src/backend/core/context/instructions.ts`; no route |
| Memory, on or off | the settings route of the memory plugin |
| Connectors (MCP) | `src/backend/core/tools/McpToolBridge.ts`; no route that lists them |

Proposed to the owner, who has not answered this part: first what the server already has, then instructions, memory and connectors. Left out for now: create a pull request, remote control (neither exists).

Meets `TICKET-26-12-2026-01` and the side panel spec (the entry disappears) and `TICKET-26-12-2026-02` (the component goes to the workspaces plugin).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
