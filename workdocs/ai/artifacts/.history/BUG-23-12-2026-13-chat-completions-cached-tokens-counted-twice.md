---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "cb063c12-582b-4d62-ae5f-020f42692857"
resolved_at: "2026-12-24"
resolution: "fixed"
---

# Cached tokens of an openai-completions answer are counted twice

Found on 2026-12-23 while adding the other API formats. Not fixed: the `openai-completions` client was out
of that task.

## What happens

`updateUsage` (`src/backend/core/llm/LlmService.ts`) fills `inputTokens` from `prompt_tokens`, which
includes the cached tokens, and also fills `cacheReadTokens` from `prompt_cache_hit_tokens` or
`cache_read_input_tokens`, and `cacheWriteTokens` from `prompt_cache_miss_tokens` or
`cache_creation_input_tokens`. `usageTokens` and `pressureFromUsage` (`src/shared/session/projections.ts`)
add the three, so a provider that reports cache hits shows more context pressure and more tokens than it
used. With DeepSeek's hit and miss fields the whole prompt is counted twice.

## Expected

The three buckets do not overlap: `inputTokens` is what was neither read from nor written to the cache.
The AI SDK formats already fill them this way (`plugins/providers/src/backend/llm/sdk-client.ts`,
`usageFrame`).
