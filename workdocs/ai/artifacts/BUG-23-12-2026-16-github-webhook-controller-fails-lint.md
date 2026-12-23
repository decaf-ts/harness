---
author: claude/sonnet-5.6
session: 06a19732-d24c-43c8-a0a0-a80c299df5b8
date: 2026-12-23
---

# The GitHub webhook controller fails lint

Found on 2026-12-23 while linting the files of the webhook plugin (ticket DECAF-895, plugin contract).

`npx eslint plugins/webhook/src/backend/github/GithubWebhookController.ts` reports one
`no-useless-assignment` error. The file is unchanged by that task.

Fix: drop the assignment that is never read; `tests/unit/plugins/webhook` covers the controller.
