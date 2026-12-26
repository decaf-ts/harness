---
author: claude-code/claude-opus-5-6
session: 0ec9bf36-c546-4579-8271-b4a19dbaafc2
date: 2026-12-26
status: open
---

# Ticket: create a pull request from the changes of a conversation

Requested by the owner on 2026-12-26 as the last point of the queue, since it is the most complex one.

## Wanted

- A "Create PR" button beside the lines added and removed, in the floating box of the session info (`TICKET-26-12-2026-05`).
- It belongs to the git plugin (`plugins/git`), which deals with the `gh` command line itself: whether it is installed, whether it is signed in, and the call.

## To settle before building

- It sends things outside: it asks for confirmation, and shows what will be pushed and where.
- Cases to treat: `gh` missing or signed out, branch with no remote, commits not pushed, changes not committed, a pull request that already exists for the branch.
- Title and description: written by the user or suggested, as the commit message is today.

Nothing exists in the server today. Depends on `TICKET-26-12-2026-05`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
