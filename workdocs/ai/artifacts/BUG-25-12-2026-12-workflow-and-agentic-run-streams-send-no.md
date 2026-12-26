---
generated_at: 2026-12-25T02:06:51Z
author: claude-code/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
---

# BUG: the workflow run and agentic run streams send no token

- Status: open. Found while planning the single live channel. Read in the code, not reproduced.

`src/ui/harness/api/harness-api.service.ts:1231` and `src/ui/harness/studio/harness-agentic-sse.ts:79` open their stream without the
credential, so they should answer 401 when the server has a configured token, while the rest of the screen works.

Suggested fix: send the credential as the other streams do, or let the single live channel take them
(`workdocs/ai/specs/one-live-channel/plan.md`). Test with a configured token.
