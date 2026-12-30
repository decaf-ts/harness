---
author: claude/sonnet-5.6
session: 06a19732-d24c-43c8-a0a0-a80c299df5b8
date: 2026-12-23
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# The GitHub webhook controller fails lint

Found on 2026-12-23 while linting the files of the webhook plugin (ticket DECAF-895, plugin contract).

`npx eslint plugins/webhook/src/backend/github/GithubWebhookController.ts` reports one
`no-useless-assignment` error. The file is unchanged by that task.

Fix: drop the assignment that is never read; `tests/unit/plugins/webhook` covers the controller.
