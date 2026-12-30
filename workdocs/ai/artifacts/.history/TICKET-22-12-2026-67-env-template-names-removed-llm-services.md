---
author: claude/claude-opus-5-6
date: 2026-12-22
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# `.env.template` still describes the removed LLM services

`.env.template` names `DeepSeekLlmService`, `OpenAiCompatibleLlmService` and `OpenAiLlmService`, and the default
model `deepseek-flash`. A test required those names until the providers registration work, which removed the
classes. The implementer was not allowed to open `.env*` files, so the file was not changed or read.

## What to do

- Describe `HARNESS__LLM__PROVIDER`, `BASE_URL`, `MODEL` and `API_KEY` as in the table of `README.md`: any id,
  base URL and model required, key sent only to that address, no vendor key variable.
- Mention that providers are normally added in Settings, AI providers.

Check: `grep -nE "DeepSeekLlm|OpenAi(Compatible)?Llm|deepseek-flash" .env.template` prints nothing.

The generated knowledge files `workdocs/ai/project/ARCHITECTURE.md` (line 46) and `INTEGRATIONS.md` (lines 11 to 13
and 48) name the same classes: refresh them with the codebase analysis.
