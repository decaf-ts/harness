---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
status: open
resolved_by: "claude-code/orchestrated"
resolved_at: "2026-12-27"
resolution: "fixed"
resolution_note: "conversation-menu delivers every row, the keys, permanent delete behind deleteConversations and the append-only exception in AGENTS.md."
---

# Ticket: the menu of a conversation offers every action

Requested by the owner on 2026-12-26. Today the menu of a conversation in the side menu of the Workspace has only Archive.

## Wanted, in this order in the menu

| Action | State on 2026-12-26 |
| --- | --- |
| Open in: new window, then the installed applications in the folder of the workspace | the applications: the Open with backend, as in the Files tab; the window: only the screen |
| Pin, Unpin | routes `POST /workspaces/sessions/:id/pin` and `/unpin` exist (`workspace.controller.ts`) |
| Mark as unread, and the mark in the row | nothing in the server |
| Rename | the core knows a title given by the user (`src/backend/core/session/titles.ts`); no route |
| Fork | `POST /sessions/:id/fork` exists |
| Export | `GET /sessions/:id/export` exists |
| Archive, Unarchive | as today |
| Delete | nothing; see below |

- Drawn by `ngx-decaf-harness-menu`, "Open in" as a box at the right. One key for each action, shown at the end of the row: the component gains it once, for every menu.
- **Delete is for good** and exists only when it is turned on: a new field of the Workspace settings, off by default. Off: no row in the menu, and the server refuses too. On: the row is in the danger
  colour and asks for confirmation with the title of the conversation. It removes the conversation, its events and what belongs to it (session folder, attachments, projections, pins), stops what is running,
  and says what happens to conversations forked from it. The log stays append-only for everything else: write this exception in `AGENTS.md`, "Conventions".
- Left out by the owner: move to a group (there are no groups), continue in the cloud (does not apply). Side by side: its own ticket.

Done with, or right after, the first part of `TICKET-26-12-2026-02`, since the menu lives in the section it moves.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
