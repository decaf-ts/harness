---
author: claude/claude-opus-5-6
session: 495706334736
date: 2026-12-21
---

# The current DeepSeek models have no price, so their cost is always 0

## Context

Found on 2026-12-21 while resolving BUG-21-12-2026-29. The cause is in API code, which that task
could not change.

## Symptom

`tests/integration/core/workflow/workflow-rest-journey.test.ts:167`:
`costByBlock.llm.totalCost` is 0, expected greater than 0.

Reproduce: build the plugins and `lib/`, then
`NODE_OPTIONS=--experimental-vm-modules npx jest tests/integration/core/workflow/workflow-rest-journey.test.ts`

## Cause

- `src/core/ai/pricing.ts:107` (`BUILTIN_MODEL_PRICING`) has DeepSeek prices only for
  `deepseek-chat` and `deepseek-reasoner`.
- Since `24a6db6b` the DeepSeek list (`src/shared/llm/models.ts:36`) is `deepseek-flash`, the default
  model, and `deepseek-v4-pro`. Neither has a price.
- `src/plugins/builtin/ai.bundle.ts:35` registers prices only for listed models, so the old names,
  which the test uses, lost theirs too.

Proof on the built server, `CostService.priceFor`:

```
openai   gpt-5            {"inputPerMillion":1.25,"outputPerMillion":10,"currency":"USD"}
deepseek deepseek-chat    undefined
deepseek deepseek-flash   undefined
deepseek deepseek-v4-pro  undefined
```

## Where to start

Add the official prices of `deepseek-flash` and `deepseek-v4-pro` to `BUILTIN_MODEL_PRICING`, and
register the built-in prices also for models the provider does not list, so older sessions and
workflows keep their cost.

The failing suite uses `deepseek-chat`. Pricing only the two new models does not turn it green: it also
needs the second step.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.

## Resolution (2026-12-22)

`deepseek-flash` and `deepseek-v4-pro` have prices (off-peak rates, so peak hours show half of the real cost), and the built-in prices are registered also for models no provider lists. Tests: `tests/unit/core/ai/pricing.test.ts` and `tests/integration/core/workflow/workflow-rest-journey.test.ts`.
