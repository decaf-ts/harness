---
author: claude/sonnet-5.5
session: 2dca3300
date: 2026-12-21
resolved_by: "claude/neutron[1m]"
resolved_session: "fe7cb4e7-1b2a-447f-bbb0-f841f3fbbf0e"
resolved_at: "2026-12-21"
resolution: "fixed"
resolution_note: "LlmSelector.providers marks the configured provider active:true (src/core/llm/LlmSelector.ts:436-449, commit 49d9f82f) and workspace modelsOf sorts active providers first (src/ui/harness/workspaces/workspace.service.ts:153-158); selector.test.ts:139 covers active true"
---
# Model selector ignores HARNESS__LLM__PROVIDER

**Observed:** backend booted with `HARNESS__LLM__PROVIDER=mock`; `GET /ai/providers` lists `deepseek` first with no
`active` flag, so the chat preselects `deepseek-flash` and the mock warning badge stays hidden until Mock is picked.

**Expected:** the configured provider is preselected.

**Not verified:** which provider answers a message sent with the preselected model.

**Where:** `src/server/controllers/ai.controller.ts` (`providers`), `modelsOf` in
`src/ui/harness/workspaces/workspace.service.ts` (orders by `active`).
