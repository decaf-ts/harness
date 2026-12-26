---
author: claude-code/claude-opus-5-6
session: acb8d4c5-83a9-4044-a32c-e69deba2070d
date: 2026-12-25
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: attachments of a chat message never reach the model

The user attaches an image or a file in the chat and sends. The screen shows it on the message, the model never gets it,
and nothing says so. After a reload the attachment is gone from the screen too.

## Proof

Built client in headless Chromium, real server built from `3fa8644b`, fake Chat Completions provider that records each request.
Attached `pixel.png` (70 bytes) and `note.txt` (23 bytes) with the attach button, typed "what is in these files?", sent.

- The page sent one request, `POST /sessions/:id/messages`, and no `POST /attachments`:
  `{"content":"what is in these files?",...,"attachments":[{"id":"attachment:1","name":"pixel.png","mime":"image/png","size":70},{"id":"attachment:2","name":"note.txt","mime":"text/plain","size":23}]}`.
  The bytes never left the browser.
- The provider got the text only: no image, no content of the file, not even a file name.
- After a reload the message shows no attachment.

## Cause

- Client: `src/frontend/src/app/transport/chat-message-body.ts` (`attachments.map(({ id, name, mime, size }) => ...)`) sends metadata with an id
  made in the browser. The command transport does it right: `harness-agent-command.transport.ts:59` uploads each file and sends the ids it got.
- Server: `SessionsApiService.sendMessage` uses the list only to accept a message with empty text; the message it stores and runs is `{ id, content }`.
- `AttachmentService.composeUserMessage` (`src/backend/core/attachment/AttachmentService.ts:183`) exists for this and no route of the chat calls it.
- `serializeMessage` (Chat Completions) and `buildPrompt` (the other three formats) keep only text blocks, so an image block would be dropped there too.

## Also affected

A message with an attachment and no text is accepted and runs a turn with an empty message. Retry and a message queued in the page carry the same metadata only.

## Not checked

Drag and drop, paste, `@path` mentions (these go as text), and what each real provider needs for images.

## Starting point

Upload before the send as the command transport does, compose the message with `composeUserMessage`, store the references in `user/message`,
write image and file blocks in the four formats, and draw them from the log after a reload. Until then a refusal is better than silence.
Test: a provider that records the request must get the bytes of the image and the text of the file.
