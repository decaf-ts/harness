---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# BUG: workspace chat session is created without its workspace

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

## Symptom

The chat creates its own `agent-chat-*` session with `POST /sessions` and no `workspaceId`; the
workspace sessions sidebar shows "No Historic Yet" and a reload empties the chat *(live)*.

## Evidence

- `src/frontend/src/app/transport/harness-agent-chat.transport.ts:54` -
  `await this.api.ensureSession(sessionId, titleOf(request.message))`.
- `src/frontend/src/app/services/harness-api.client.ts:1024-1040` - `ensureSession` calls
  `createSession({ sessionId, ...(title ? { title } : {}) })`; `createSession` (`:858-864`) accepts
  `projectId` and `workspaceId` but they are never passed.
- API side accepts the scope: `src/server/services/SessionsApiService.ts:29` (`projectId` and
  `workspaceId` mutually exclusive, a supplied scope must exist), `:45`, `:163-172`.

## Verdict

Frontend. The API already supports `workspaceId`; the transport does not send it. The reload loss
follows from the session not being listed under the workspace and the chat not reopening it
(the reopen path was not traced; check it while fixing).

## Suggested fix

Pass the active workspace id from the workspace page into the transport (send request or transport
option) and on to `ensureSession`/`createSession`; on reload reopen the workspace's last session.
Proof: send a message, the sidebar lists the session, a reload shows the conversation.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
