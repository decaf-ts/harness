---
author: claude-code/claude-opus-5-6
date: 2026-12-27
status: open
---

# Bug: a refused message is lost when the page is loaded again

- **Date**: 2026-12-27
- **Found while**: fixing what a `404` erased in a new conversation (`workdocs/ai/reports/REVIEW-conversation-menu-B3.md`). Read in the code, not reproduced in a browser.

## Symptom

A message the server refused (the server is down, the network fell) stays on screen with its error. When the person loads the page again, the text is nowhere: not in the composer, not in the queue, not in the log.

## Evidence

`AgentChatService.send` (`plugins/chat/src/ui/services/AgentChatService.ts`) does not wait for the server: it calls `void this.chat.sendMessage(...)` and a refusal only reaches `error`. `WorkspaceService.sendMessage` (`plugins/workspaces/src/ui/services/workspace.service.ts`) takes that return as "sent" and erases the stored draft (`forgetStoredDraft`). From there the text lives only in the messages of the page.

It holds for any message, not only the first one.

## Suggested fix

Keep the stored draft, or a copy of the message, until the server accepts it (`onUserMessageStored` of the transport already says so), and give it back to the composer after a reload when it was never accepted. A message accepted while the page was closed must not come back as a draft: compare with the log of the conversation first.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.
