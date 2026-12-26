---
author: claude-code/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# TICKET: the End key does not resume following the answer

- Found during: review of the chat scroll, round 5 (`ad46295d`, `6f1f74e7`, `1fafac03`, approved)
- Priority: low

While an answer streams, a reader who scrolled up and presses End lands near the end but the chat does not go on following the
text. It failed at 30, 60 and 100 ms per piece with short paragraphs. The content grows during the key's own scroll, so it lands more
than 48 px short of the new end. The jump button and the wheel do resume.

It is not a regression: the former code had the same limit, and the reference decides by the same landing rule with 25 px.

Suggested: treat the End key inside the conversation as the jump button. Component: `plugins/chat/src/ui/components/conversation`.
Test with real keyboard input while text streams.

**The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.**
