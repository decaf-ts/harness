---
author: claude-code/implementer
session: not available
date: 2026-12-26
status: open
---

# Ticket: the chat never shows the sign of a dragged file

- **Date**: 2026-12-26
- **Found while**: slice 2 of the split view. Older than it.

## What is missing

`plugins/chat/src/ui/components/chat/chat.component.html` puts `ngx-decaf-harness-chat-attachment-input` inside
`<div class="hidden" aria-hidden="true">`, so its `drop-overlay` is in the DOM and never seen.

## Care before showing it

The overlay is `fixed inset-0` and belongs to one chat. With two chats on the page (split view, slice 5) it would
cover both, and every drop would count as inside that chat: keep it inside the chat, or let pointer events pass.
