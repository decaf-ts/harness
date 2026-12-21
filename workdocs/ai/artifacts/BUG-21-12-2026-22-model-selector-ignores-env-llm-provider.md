---
author: claude/sonnet-5.5
session: 2dca3300
date: 2026-12-21
---
# Model selector ignores HARNESS__LLM__PROVIDER

**Observed:** backend booted with `HARNESS__LLM__PROVIDER=mock`; `GET /ai/providers` lists `deepseek` first with no
`active` flag, so the chat preselects `deepseek-flash` and the mock warning badge stays hidden until Mock is picked.

**Expected:** the configured provider is preselected.

**Not verified:** which provider answers a message sent with the preselected model.

**Where:** `src/server/controllers/ai.controller.ts` (`providers`), `modelsOf` in
`src/ui/harness/workspaces/workspace.service.ts` (orders by `active`).
