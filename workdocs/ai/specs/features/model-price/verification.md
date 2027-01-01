# model-price verification

**Verdict**: PASS (every finding closed; 21 of 21 proofs pass at 9a6c42011. The gate still reports a dirty tree: files of other work left uncommitted in the checkout)
**Proofs**: `proofs.md` at 9a6c42011
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `tests/integration/server/model-price.test.ts` `prices a call with the saved price, keeps it across a restart and falls back when cleared` | yes |
| C2 | `tests/unit/core/cost/price-layers.test.ts` `answers typed, else built-in, else catalog, else nothing` | yes |
| C3 | `tests/unit/core/cost/price-layers.test.ts` `never gives a fast call a typed or catalog standard rate` | yes |
| C4 | `plugins/providers/tests/unit/model-price.test.ts` `refuses half a price, a bad rate and a bad currency, and stores nothing` | yes |
| C5 | `plugins/providers/tests/unit/model-price.test.ts` `answers no price while the provider or the plugin is off` | yes |
| C6 | `plugins/providers/tests/unit/model-price.test.ts` `prices from the catalog, then the typed price, and back when it is cleared` | yes |
| C7 | `plugins/providers/src/ui/components/models/models.component.spec.ts` `keeps a typed price, 0 included, and refuses one price alone` | yes after fix |
| C8 | `plugins/providers/tests/unit/price-catalog.test.ts` `matches a provider by its address, not by any id` | yes |
| C9 | `plugins/providers/tests/unit/price-catalog.test.ts` `maps no reasoning rate, and prices an unnamed cache rate as input` | yes (catalog object; typed path now C15) |
| C10 | `plugins/providers/tests/unit/price-catalog.test.ts` `leaves unknown an all-zero row, a bad rate, no cost, and a disagreement at one address` | yes after fix |
| C11 | `plugins/providers/tests/unit/price-catalog.test.ts` `keeps the last good copy when a download fails, and has none before one` | yes |
| C12 | `plugins/providers/tests/unit/price-catalog.test.ts` `asks once, only for an address it could know, and not when turned off` | yes |
| C13 | `plugins/providers/tests/unit/model-price.test.ts` `is not saved by a limited device` | yes |
| C14 | `tests/unit/plugins/ai-bundles.test.ts` `keeps the built-in price behind a price typed before the bundle started` | yes |
| C15 | `plugins/providers/tests/unit/model-price.test.ts` `prices cache tokens at the input rate when the typed or catalog price names no cache rate` | yes (appended for AC 6) |
| C16 | `plugins/providers/tests/unit/price-catalog.test.ts` `refreshes after 24 hours, and after 1 hour when a download fails` | yes (appended for AC 17) |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| proofs.md was written at beedb86d4 while HEAD is a18a169c5, so the gate refuses it | `proofs.md:3`; a18a169c5 committed the proof file after the run, moving HEAD past it | reran `check_proofs.py model-price` at HEAD (proofs.md regenerated, left uncommitted; committing it moves HEAD past the run again) | 8fa706470 |
| C7's test never asserts the AC 10 labels or the Currency field, and only tests the input-only refusal | the test found the price inputs but checked no label and no currency field; output-only refusal was unproven | assert the three label texts and the currency input; add output-only refusal on the empty input field | a68cac211 |
| AC 6 cache-rate-at-input is not held for the typed layer: C2/C6 compare against `modelPrice(...)` built by the same helper, C9 checks only the catalog object | `price-catalog.ts:73-87`; `price-layers.test.ts:27-38`; `model-price.test.ts:50-64` | added C15: record 1M cache read and 500k cache write under typed 2/8 and catalog 1/4 prices, asserting 3 and 1.5 | 560006b8b |
| AC 17 refresh cadence (24 hours, 1 hour after a failure) had no test | `price-catalog.ts:21-23,218-220` | added C16 spying on `setTimeout` for both delays | 2ec3f54da |
| C10 tested disagreement only as a valid price against an all-zero row; two differing positive rates and a non-numeric rate were unproven | `price-catalog.test.ts:21-22,72-76` | added a `diff` model with 1/2 vs 1/3 and a string-rate row, both asserted unknown | 8fa706470 |

## Notes

- Own examples at HEAD: `https://api.openai.com:443/v1` and `https://api.anthropic.com/v1` match the official hosts; input 0/output 4 is priced; three entries at one address where two agree and one differs stay unknown. All held.
- `tests/unit/structure/ui-skill.test.ts` fails with `generator-outdated` in `../decaf/decaf-ts/for-angular/bin/build-ui-skill.mjs` (TICKET-31-12-2026-04). Not caused by this delivery: none of its commits touch the generator or `workdocs/ai/skills/harness-ui`.
- Visual check: model window seen in light mode at 1280 px and 390 px on the running dev app (no server stopped or restarted); three price fields labelled, layout fits, footer visible.
- At 8fa706470 C7 failed on another session's uncommitted edits to `folder-field.component.html`; after that work was committed, the rerun at 9a6c42011 passed C7. The only gate error left is the dirty tree.
- Owner decisions left untouched and reported only: one price alone refused; missing cache rate priced at input; catalog matched by address only; download switched off only by `HARNESS__PROVIDERS__PRICE_CATALOG`.
