---
author: claude/sonnet-5.6
session: 77ffd7db-7a3d-4ea5-a79a-179e57ecc6d4
date: 2026-12-31
resolved_by: "claude/sonnet-5.6"
resolved_at: "2026-12-31"
resolution: "fixed"
resolution_note: "models.dev plus typed prices, commit f2b999854"
---

# TICKET-31-12-2026-03: the price per million tokens is unknown for registered models

Asked by the owner on 2026-12-31, while reviewing the Prompt Studio specs.

## What is missing

- The only price source is the fixed table `BUILTIN_MODEL_PRICING` (`src/backend/core/ai/pricing.ts:126`).
- `plugins/builtin/ai.bundle.ts` applies it by provider id and model (`src/backend/plugins/builtin/ai.bundle.ts:55`, `:97`).
- A model registered in the providers plugin has no price field (no `pricing` or `PerMillion` in
  `ProvidersService.ts` or the plugin's shared models).
- So a model behind a router has no price: no cost per call, no estimate, no spend total.

`CostService.registerProvider` already registers `entry.pricing` when a descriptor declares it
(`src/backend/core/cost/CostService.ts:217`).

## Done looks like

- The model registration has three **optional** fields: input price per 1M tokens, output price per 1M tokens and currency.
- A field left empty means **unknown**, never 0 (owner, 2026-12-31). The call records `priceKnown: false`.
- `CostService.priceFor` answers the typed price for that provider and model.
- A price typed by the person wins over any automatic source.

## Default source (decided 2026-12-31)

`https://models.dev/api.json` (MIT, plain JSON, no new dependency), matched by the provider address.
`@earendil-works/pi-ai` was not adopted (`workdocs/ai/analisys/ANALYSIS-31-12-2026-dsh-model-catalog-library.md`).

## Resolution

Built in commit f2b999854, spec `workdocs/ai/specs/features/model-price/`.

## Related

`workdocs/ai/specs/features/prompt-studio-foundation/plan.md` shows the price in the model bar and
`prompt-studio-evaluators/plan.md` has a `cost` check; both depend on this.
