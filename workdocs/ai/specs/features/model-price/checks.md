# Price of a registered model - checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm run build`; `npm --prefix plugins/providers run build`; `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit`; `npx eslint src/backend/core/cost src/backend/plugins/builtin plugins/providers/src tests/unit/core/cost tests/integration/server/model-price.test.ts`
Run node: `npx vitest run tests/unit/core/cost/price-layers.test.ts plugins/providers/tests/unit/price-catalog.test.ts plugins/providers/tests/unit/model-price.test.ts tests/integration/server/model-price.test.ts tests/unit/plugins/ai-bundles.test.ts --reporter=verbose`
Run screen: `npm run test:frontend -- "../../../plugins/providers/src/ui/components/models/models.component.spec.ts"`
Plan: `workdocs/ai/specs/features/model-price/plan.md`

16 checks in 2 slices · 3 one-way doors · 0 open

## Checks

### S1 - a typed price prices calls

**C1** - A price saved through `POST /providers` prices a call at 2 and 8 per 1M, also after a restart, and clearing it by `PUT` falls back to the built-in 0.27; half a price is `400` and stores nothing; `0`/`0` is known and costs 0 (AC 1-5, 9)
Proof: run node | ✓ the price of a registered model in the built server prices a call with the saved price, keeps it across a restart and falls back when cleared

**C2** - `priceFor` answers typed, else built-in, else catalog, else nothing, and 1M input and 500k output at 2/8 cost 6 (AC 1, 3, 9)
Proof: run node | ✓ CostService price layers answers typed, else built-in, else catalog, else nothing

**C3** - A fast or priority call takes no typed or catalog standard rate (AC 7)
Proof: run node | ✓ CostService price layers never gives a fast call a typed or catalog standard rate

**C4** - Half a price, a negative or non-numeric one and a currency that is not 3 letters are refused with 400 and nothing is stored (AC 5)
Proof: run node | ✓ prices of the registered models refuses half a price, a bad rate and a bad currency, and stores nothing

**C5** - No typed price while the provider or the plugin is off (AC 8)
Proof: run node | ✓ prices of the registered models answers no price while the provider or the plugin is off

**C6** - A saved provider takes the catalog price, then the typed one, `0` included, and the catalog one again when cleared (AC 3, 4)
Proof: run node | ✓ prices of the registered models prices from the catalog, then the typed price, and back when it is cleared

**C7** - The window keeps a typed price, `0` included, and refuses one price alone on the empty field (AC 10)
Proof: run screen | ✓ keeps a typed price, 0 included, and refuses one price alone

### S2 - the catalog prices a known provider

**C8** - A provider is matched by address, never by an id; `http`, loopback and unknown addresses stay unknown (AC 11, 12)
Proof: run node | ✓ PriceCatalog matches a provider by its address, not by any id

**C9** - No reasoning rate is mapped and an unnamed cache rate is the input rate (AC 6, 15)
Proof: run node | ✓ PriceCatalog maps no reasoning rate, and prices an unnamed cache rate as input

**C10** - All-zero, bad or absent cost, and a disagreement at one address, stay unknown (AC 13, 14)
Proof: run node | ✓ PriceCatalog leaves unknown an all-zero row, a bad rate, no cost, and a disagreement at one address

**C11** - A failed, unreadable, empty or over 32 MiB download keeps the last good copy, or unknown with none (AC 16, 17)
Proof: run node | ✓ PriceCatalog keeps the last good copy when a download fails, and has none before one

**C12** - One background download, only for an address it could know, none when turned off (AC 17-19)
Proof: run node | ✓ PriceCatalog asks once, only for an address it could know, and not when turned off

**C13** - A limited device is refused `POST /providers` and `PUT /providers/:id` (403): neither is in the list of its routes (Surface)
Proof: run node | ✓ prices of the registered models is not saved by a limited device

**C14** - A price typed before the `ai` bundle starts wins, and the built-in one is still there when it is cleared (AC 9)
Proof: run node | ✓ keeps the built-in price behind a price typed before the bundle started

**C15** - A call reporting cache read or cache write tokens under a typed or catalog price that names no cache rate is priced at the input rate (AC 6)
Proof: run node | ✓ prices of the registered models prices cache tokens at the input rate when the typed or catalog price names no cache rate

**C16** - The catalog download repeats every 24 hours, and after 1 hour when it fails (AC 17)
Proof: run node | ✓ PriceCatalog refreshes after 24 hours, and after 1 hour when a download fails

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `POST /providers` statuses (3) | 201 C1 · 400 C4 · 403 C13 | - |
| `PUT /providers/:id` statuses (3) | 200 C1 · 400 C1 · 403 C13 | - |
| door 1, stored fields (3) | input C1 · output C1 · currency C6 | - |
| door 2, price layers (3) | typed C2 · built-in C2 · catalog C2 | - |
| door 3, source and switch (2) | address C12 · env C12 | - |
| source controls: model window (3) | input C7 · output C7 · currency C7 | - |

## Swept

- validation: C4, C7
- failure modes: C11
- idempotency: existing - `setModelPrices` replaces the whole set, so registering again changes nothing
- authorization: existing - the providers routes are not in the limited-device list
- concurrency: existing - writes of one provider are serialised by `ProvidersService.serial`; a catalog arriving reapplies the registered rows
- data lifecycle: C1
- dependency failure: C11
- state transitions: C5, C6
- observability: n/a - a failed download writes one info log line; nothing requires more

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none - the Verifier is run by the caller
- **Boundary:** C1-C14 closed by the commit of this file
- **Abandoned:** none
- **Walked:** opened `/settings/providers` of the built server with a scratch home, opened the pencil of a model, saw the three price fields with the stored values, emptied the output price and saved (refusal on that field), saved 0.15/0.6 (stored), opened a 0/0 model (shows 0)
