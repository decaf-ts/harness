---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
status: open
resolved_by: "claude-code/orchestrated"
resolved_at: "2026-12-27"
resolution: "fixed"
resolution_note: "src/ui holds only the frozen agent/ screen, stories and testing; the aliases @harness/ui and @harness/files are gone."
---

# Ticket: move what is left of `src/ui` to the plugins

Requested by the owner on 2026-12-26, as the last round of the present work: what still lives in `src/ui` and belongs to a plugin goes to that plugin, and nothing may regress.

## What is missing

A plugin owns its UI (`workdocs/ai/project/instructions.md`). About 50,000 lines are still in `src/ui/harness`; the largest part is the Workspace, some 16,000 lines, while
`plugins/workspaces` holds only its settings and the binding of the chat.

## Wanted, in this order

1. **The side menu of the Workspace.** Today Home, Search, Refresh and New session are one component of the application (`src/frontend/src/app/components/shell-menu-actions`), and
   the folder selector, the filter, Pinned and Sessions are one component of about 2,000 lines
   (`src/ui/harness/workspaces/harness-workspace-sessions-list`). Each section becomes a component of `plugins/workspaces`.
2. **The rest of the Workspace**: page, top bar, bottom region, inspector, file preview, dialogs, services and registries of `src/ui/harness/workspaces`.
3. **The other folders**, each to its plugin: projects, workflow and graph, studio, evals, memory, board, runners, integrations, recovery, attachments, `src/ui/files`.
   What many plugins use (api, modal, path input, shell parts, theme, settings helpers, testing) goes to `plugins/core` or stays with the application: decided by who uses it.

After `TICKET-26-12-2026-01` (side panel and Open with), because the present right panel uses the service of the Workspace.

## Rules of the move

- Moves and splits only: same look, texts, shortcuts, test ids and behaviour. One commit for each part, each leaving the application working and the specs green with no expectation loosened.
- No import cycle, no plugin importing another one that is not the core, lazy screens stay lazy (compare the first load before and after).
- `src/ui/agent` is frozen and drawn by nobody: say what it would take to delete it, do not move it.
- The rules, the module map of `AGENTS.md` and the skills follow in the same change; the aliases `@harness/ui` and `@harness/files` go when nothing uses them.

## Done when

`src/ui` has no component that belongs to a plugin, and the structure tests say so.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
