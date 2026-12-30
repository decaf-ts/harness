---
generated_at: 2026-12-25T02:06:51Z
author: claude-code/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
---

# BUG: the workflow run and agentic run streams send no token

- Status: closed. Found while planning the single live channel. Read in the code, not reproduced.

`src/ui/harness/api/harness-api.service.ts:1231` and `src/ui/harness/studio/harness-agentic-sse.ts:79` open their stream without the
credential, so they should answer 401 when the server has a configured token, while the rest of the screen works.

Suggested fix: send the credential as the other streams do, or let the single live channel take them
(decision AD-094). Test with a configured token.

## Resolution (2026-12-26)

Closed by the runs going through the updates entry (connections, step 4). The canvas and the agentic run page no longer
open a stream of their own: they observe the `WorkflowRun` / `AgenticRun` items through `HARNESS_PAGE_UPDATES` (bound to the
core `HARNESS_UPDATES`), and that entry sends the bearer token on both SSE and WebSocket, as it does for every other item.
The reads (`GET /workflows/runs/:id/events?after=`, `GET /agents/runs/:id`, `GET /sessions/:id/events`) go through the typed
`HarnessUiApi` / client that already carries the credential. `streamWorkflowRun`, `agenticRunStreamUrl` and
`harness-agentic-sse.ts` are deleted; the `/stream` routes that stay for programs outside keep the stream auth guard of the
server. `tests/integration/frontend/run-updates.test.ts` proves both runs with a configured token over SSE and WebSocket.
