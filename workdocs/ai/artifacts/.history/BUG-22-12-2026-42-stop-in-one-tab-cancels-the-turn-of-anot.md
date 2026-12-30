---
author: claude/claude-sonnet-5-6
session: not available
date: 2026-12-22
---

# Stop in one tab cancels the turn of another tab

## Found while

Fixing `BUG-22-12-2026-23`. Found by reading the code, not reproduced in the browser.

## Symptom

Tabs A and B on one session. A's turn runs, B's message is queued behind it. Stop in B cancels
A's turn, and B's message then runs although B shows its own run as cancelled.

## Cause

`POST /sessions/:id/turns/current/cancel` (`SessionsApiService.cancelTurn`) aborts whatever turn
of the session is running; `HarnessAgentChatTransport.cancel` cannot name its own turn, and a
queued turn cannot be cancelled.

## Starting point

`sendMessage` now returns `messageId`: the cancel route could take it and abort, or drop from the
queue, only the turn of that message.

Resolved: the cancel route takes `messageId` and cancels only that message's turn (aborted if running, dropped if queued); the client transport sends it. Without it the running turn is cancelled, as before.
