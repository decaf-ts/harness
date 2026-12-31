# /home/demerson/development/pdm/harness/workdocs/ai/specs/features/model-price proofs

**HEAD**: beedb86d4
**Tree**: dirty - src/frontend/src/environments/environment.ts, workdocs/ai/analisys/ANALYSIS-31-12-2026-dsh-model-catalog-library.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-ide-feature-comparison.md, workdocs/ai/analisys/ANALYSIS-31-12-2026-prompt-studio.md, workdocs/ai/analisys/assets/promptmetheus/
**Shell**: /bin/sh
**Result**: 19 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run node / ✓ the price of a registered model in the built server prices a call with the saved price, keeps it ` | pass |
| C2 | `run node / ✓ CostService price layers answers typed, else built-in, else catalog, else nothing` | pass |
| C3 | `run node / ✓ CostService price layers never gives a fast call a typed or catalog standard rate` | pass |
| C4 | `run node / ✓ prices of the registered models refuses half a price, a bad rate and a bad currency, and stores n` | pass |
| C5 | `run node / ✓ prices of the registered models answers no price while the provider or the plugin is off` | pass |
| C6 | `run node / ✓ prices of the registered models prices from the catalog, then the typed price, and back when it i` | pass |
| C7 | `run screen / ✓ keeps a typed price, 0 included, and refuses one price alone` | pass |
| C8 | `run node / ✓ PriceCatalog matches a provider by its address, not by any id` | pass |
| C9 | `run node / ✓ PriceCatalog maps no reasoning rate, and prices an unnamed cache rate as input` | pass |
| C10 | `run node / ✓ PriceCatalog leaves unknown an all-zero row, a bad rate, no cost, and a disagreement at one addre` | pass |
| C11 | `run node / ✓ PriceCatalog keeps the last good copy when a download fails, and has none before one` | pass |
| C12 | `run node / ✓ PriceCatalog asks once, only for an address it could know, and not when turned off` | pass |
| C13 | `run node / ✓ prices of the registered models is not saved by a limited device` | pass |
| C14 | `run node / ✓ keeps the built-in price behind a price typed before the bundle started` | pass |
| Build | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm run build` | pass |
| Build | `npm --prefix plugins/providers run build` | pass |
| Build | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | pass |
| Build | `npx eslint src/backend/core/cost src/backend/plugins/builtin plugins/providers/src tests/unit/core/cost tests/` | pass |

## Output

`Run node` - exit 0

```
 ✓ |main| plugins/providers/tests/unit/model-price.test.ts > prices of the registered models > is not saved by a limited device 2ms
stdout | plugins/providers/tests/unit/model-price.test.ts > prices of the registered models > refuses half a price, a bad rate and a bad currency, and stores nothing
INFO ram adapter - Created providers-unit-9b2cd117-eba0-4a5d-8fc2-58635365e5ba persistence adapter (ram) persistence adapter

stdout | plugins/providers/tests/unit/model-price.test.ts > prices of the registered models > refuses half a price, a bad rate and a bad currency, and stores nothing
INFO ProvidersService.attach - Attached providers plugin {"customProviders":0,"enabled":0}

 ✓ |main| plugins/providers/tests/unit/model-price.test.ts > prices of the registered models > answers no price while the provider or the plugin is off 208ms
 ✓ |main| plugins/providers/tests/unit/model-price.test.ts > prices of the registered models > refuses half a price, a bad rate and a bad currency, and stores nothing 8ms
 ✓ |main| tests/integration/server/model-price.test.ts > the price of a registered model in the built server > prices a call with the saved price, keeps it across a restart and falls back when cleared 2763ms

 Test Files  5 passed (5)
      Tests  23 passed (23)
   Start at  19:31:42
   Duration  6.93s (transform 532ms, setup 51ms, import 2.07s, tests 7.38s, environment 0ms)
```

`Run screen` - exit 0

```

  It looks like you're using the disabled attribute with a reactive form directive. If you set disabled to true
  when you set up this control in your component class, the disabled attribute will actually be set in the DOM for
  you. We recommend using this approach to avoid 'changed after checked' errors.

  Example:
  // Specify the `disabled` property at control creation time:
  form = new FormGroup({
    first: new FormControl({value: 'Nancy', disabled: true}, Validators.required),
    last: new FormControl('Drew', Validators.required)
  });

  // Controls can also be enabled/disabled after creation:
  form.get('first')?.enable();
  form.get('last')?.disable();
```
