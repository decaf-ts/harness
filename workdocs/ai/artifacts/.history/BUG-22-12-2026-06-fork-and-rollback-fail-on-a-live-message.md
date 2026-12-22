---
author: claude/opus-5.6
session: not available
date: 2026-12-21
---

# Fork and roll back do nothing on a message received live, until the page is reloaded

## Found while

Live scenario of `TICKET-21-12-2026-13`, on the BEFORE state (before any edit of that task), 2026-12-21:
API from `lib/esm` with the mock provider and `@decaf-ts/harness-rewind`, Angular dev server, Chromium.

## Symptom

1. Open `/workspace/<id>`, send two messages and wait for both replies. Do not reload.
2. Press **Fork** on a reply. No child is created and the view stays on the source. The server answers 400:

   ```
   [SessionForkError][400] Session "agent-chat-1797903245933-1" has no durable message "harness:agent-chat-1797903245933-1:1797903254277:2:assistant" to fork at
   ```

3. **Roll back to here** on a reply of a live conversation also left the session, the tabs and the
   transcript unchanged: the server answers 409, "has no completed turn before message", because the
   user message was named by its client id (confirmed in the task folder, `evidence/before-repro.txt`).

After a page reload both actions work on the same messages.

## Cause (fork)

A reply streamed live has the client id `<runId>:assistant`
(`src/frontend/src/app/transport/harness-event-mapping.ts`, `messageId()`; `runId` comes from
`harness-agent-chat.transport.ts:49`). `HarnessWorkspaceChatComponent.handleFork` sends that id, and
`forkMessageMatches` (`src/server/services/SessionsApiService.ts`) only knows the durable event id and the
durable message id. A reload rebuilds the transcript from the durable history, so the ids match again.

## Suggested start

Give the live message its durable identity when the turn ends: `WorkspaceService` already receives the durable
`session/event` frames (`recordLiveFrame`), so the client id can be mapped to the `assistant/message` event id
before the fork or rewind request. Check the user message id used by the rollback in the same way. Add a
regression that forks and rolls back without a reload.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
