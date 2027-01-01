# Price of a registered model

**Approved**: 2026-12-31 - user: "Então já pega esse ticket aí, usa spec lin, escreve uma spec para ser implementado. Se não for colidir com nada, implementa logo em master isso aí."

Ticket: `workdocs/ai/artifacts/TICKET-31-12-2026-03-model-price-per-million-tokens-is-unknow.md`.

## Problem

A model registered in the providers plugin has no price. The only price source is the fixed table
`BUILTIN_MODEL_PRICING` (`src/backend/core/ai/pricing.ts:126`), so a model behind a router has no
cost per call, no estimate and no spend total. A provider saved at run time does not reach
`CostService` at all: the contribution built in `ProvidersService.register`
(`plugins/providers/src/backend/services/ProvidersService.ts:1602-1614`) carries no `pricing`, and
`src/backend/plugins/builtin/ai.bundle.ts:44-69` reads `llm.providers()` only once, at boot.

After this ships, a person types the price of a model, or the harness finds it in the public
models.dev catalog for a provider whose address it knows, and calls are priced from then on.

## Skills

- `spec-lean` - this spec
- `harness-plugin` - the providers plugin changes
- `harness-settings` - new fields of the model stored in the providers settings model
- `harness-ui-components`, `harness-ui` - the model window and its README
- `rules/frontend.md` - UI change in an existing codebase

## Evidence

- Address matching: the catalog of 2026-12-31 has 330 providers; 25 name no `api` (openai, anthropic, google, groq, mistral, xai among them) and 10 hosts are shared by two entries. Those without `api` use `OFFICIAL_ADDRESSES` in `plugins/providers/src/backend/services/price-catalog.ts`, taken from the default `baseURL` of each AI SDK package; shared addresses must agree (criterion 13); no address, no price.
- Run-time prices did not reach core: `ProvidersService.register` (`ProvidersService.ts:1617`, contribution at `:1644`) sends no pricing, and `ai.bundle.ts:70` reads the providers once. They now go by `applyPrices` (`ProvidersService.ts:1664`).
- Reasoning is inside the output tokens: `LlmService.ts:1010-1041` keeps `completion_tokens` as output and reads `reasoning_tokens` from its details; `sdk-client.ts:193-203` does the same from the SDK totals; `pricing.ts:75` would add a reasoning rate on top.
- Size: the egress helper (`EgressFetchOptions` of `@decaf-ts/integrations/web`) has no cap, `boundedText` (`connection-test.ts:576`) stopped at 1 MiB (`:43`) and now takes a maximum; the file is 7,576,767 bytes.
- Zero and missing: 519 rows have input and output 0 and are unknown; a missing cache rate would cost 0, so it takes the input rate, as `CostReportService.nextCall` does.
- Budget and estimate readers of `priceFor`: `BudgetGate.ts:378,385`, `CostReportService.ts:622`.

## Shape

Reuses `LlmTokenPrice`, `computeCost`, the model window and the plugin's egress helpers; the rules
(precedence, matching, validation) run in `CostService` and in the providers back end, where the
Node tests reach them.

1. model window -> `ProvidersController` (exists) - carries `inputPerMillion`, `outputPerMillion`, `currency` of a model
2. `ProvidersService` (exists) - validates, persists them in `CustomProvider.models` (door 1), and on register hands the typed prices to `CostService` (door 2)
3. `PriceCatalog` (new, providers plugin) - downloads models.dev in the background, matches a provider by its registered address, hands catalog prices to `CostService` (door 3)
4. `CostService.priceFor` (exists) - answers typed, else built-in, else catalog, else nothing
5. out: `record`, `BudgetGate`, `CostReportService.nextCall` (exist) read `priceFor`

```mermaid
flowchart LR
    W[model window] --> H[ProvidersController]
    H --> S[ProvidersService]
    S --> C[CostService]
    M[PriceCatalog] --> C
    C --> R[record, BudgetGate, CostReportService]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | a model with no built-in price can now have one; `priceKnown` becomes true for it |
| stored data | three optional fields inside each model record; nothing to migrate, stored cost rows keep their price |
| readers | calls that had no price now count toward project, provider and agent money limits, so a budget can block or ask where it did not; `CostReportService.nextCall` can now estimate; workflow caps stop reporting `capUnknown`; board cost estimates appear; `BudgetGate` can now pick a reserve model that had no price |

```mermaid
erDiagram
    CustomProvider ||--o{ CustomProviderModel : "holds in its row"
```

New: `inputPerMillion`, `outputPerMillion`, `currency` on `CustomProviderModel`.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `POST /providers` | model records with `inputPerMillion`, `outputPerMillion`, `currency` | provider view with them | `201`, `400`, `403` | the person at this computer or a full device; a limited device gets `403` |
| `PUT /providers/:id` | same | same | `200`, `400`, `403` | same |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. stored fields of a model | `inputPerMillion?: number`, `outputPerMillion?: number`, `currency?: string` (ISO 4217, `USD` when a price is typed with none) | a price table of its own: a second place to keep in step with the model list |
| 2. price layers in core | `CostService.setModelPrices(source: "typed" \| "catalog", provider, prices?)` replaces the whole set of that provider and source; `priceFor` reads typed, built-in, catalog | writing into the one `registerPrice` map: clearing a typed price would lose the built-in one |
| 3. catalog source and switch | `https://models.dev/api.json` fetched by the providers plugin; `HARNESS__PROVIDERS__PRICE_CATALOG=false` turns it off | `@earendil-works/pi-ai`: a new dependency whose table is only as new as its release |

- Nothing else in this change is hard to reverse

## Criteria

### S1: a typed price prices calls (P1)

**Acceptance Criteria**

1. WHEN a provider is saved through `POST /providers` with a model `inputPerMillion: 2`, `outputPerMillion: 8` THEN `priceFor(provider, model)` SHALL answer 2 and 8 USD and a recorded call of 1,000,000 input and 500,000 output tokens SHALL cost 6 with `priceKnown: true`
2. WHEN the server restarts THEN the typed price SHALL still be answered
3. WHEN both price fields are cleared by `PUT` THEN `priceFor` SHALL fall back to the built-in price, else the catalog price, else nothing (`priceKnown: false`)
4. WHEN both prices are typed as `0` THEN the price SHALL be known and the call SHALL cost 0
5. IF only one of the two prices is sent, or one is negative or not a number, or the currency is not three letters THEN the server SHALL reject the save with `400` and store nothing
6. WHEN a call reports cache read or cache write tokens and the typed or catalog price names no rate for them THEN they SHALL be priced at the input rate
7. WHEN the call was served on the fast tier THEN no typed or catalog standard rate SHALL price it
8. WHILE the providers plugin or the provider is off THEN no typed price of it SHALL be answered
9. WHEN a price is typed for a model that has a built-in price THEN the typed one SHALL win, whatever the order in which the `ai` bundle and the plugin start
10. WHEN a person opens the window of a model THEN it SHALL show the fields "Input price per 1M tokens", "Output price per 1M tokens" and "Currency", and saving with one price only SHALL show the refusal on the empty field

### S2: the catalog prices a known provider (P1)

**Acceptance Criteria**

11. WHEN the registered address of a provider is the one of a catalog provider (its `api`, or the plugin's list of official hosts for those without one), compared by host and path without a trailing `/v1` or `/v1beta` THEN a model of that exact id SHALL take the catalog `input`, `output`, `cache_read` and `cache_write` in USD
12. IF the address is not one of the catalog, is not `https`, or the model id is not listed there THEN the price SHALL stay unknown, whatever the provider id is
13. IF several catalog providers share the address THEN a model SHALL be priced only when every one that lists it gives the same rates
14. IF the catalog row has input and output both `0`, or a rate that is not a finite number of 0 or more THEN the price SHALL be unknown
15. The catalog `reasoning` rate SHALL NOT be used: the recorded output tokens already include the reasoning tokens
16. IF the download fails THEN the last good copy SHALL stay in memory, and with none the price SHALL be unknown, with no error to the person
17. The download SHALL run in the background, through the egress policy, refuse a body above 32 MiB, and repeat every 24 hours (1 hour after a failure)
18. IF no registered provider has an `https` address with a host name THEN no request SHALL be made
19. WHERE `HARNESS__PROVIDERS__PRICE_CATALOG` is `false`, `0` or `off` THEN no request SHALL be made

## Out of scope

| Excluded | Why |
| --- | --- |
| long-context and tiered rates (`tiers`, `context_over_200k`) | `LlmTokenPrice` holds one rate per kind; long calls are under-estimated |
| fields for typed cache or reasoning rates | the ticket asks for input, output and currency |
| prices for the CLIs and for the environment provider with no stored row | they have no registered model or address in the plugin |
| Azure, Bedrock, Vertex and Cohere addresses | their address is per account, or not one the plugin's protocols use |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| registration stays in the providers plugin, fields optional, empty is unknown, typed wins | as stated | owner | y |
| source is models.dev | as stated | owner ordered the build on the recommendation | y |
| one price typed | refused | a missing rate would count as 0 or the typed one be ignored | n |
| cache rate missing | input rate | 0 would under-count and still say the price is known | n |
| `cache_write` mapped | yes | the catalog has it; without it cache writes cost nothing | n |
| switch of the download | environment variable, no screen switch | the request carries no user data and failure is harmless; an offline operator needs a way | n |
| catalog copy | memory only | a cache has no model; after an offline restart the price is unknown | n |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Sources

- ticket TICKET-31-12-2026-03 - binding - the fields and their meaning
- `workdocs/ai/analisys/ANALYSIS-31-12-2026-dsh-model-catalog-library.md` - non-binding - user: "Então já pega esse ticket aí" - why not pi-ai
