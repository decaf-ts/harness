# Report of track B: the history survives a restart (story S1)

**State:** closed C1 to C10 and C43. Half done: nothing. Next step: none in this track; the texts under "For other tracks" are open.

## Baseline

Before any change, at `d3e6cf10`: `tests/unit/core/cost`, `tests/unit/core/llm`, `budget-service`, `ai-bundles`, the three
`tests/integration/core/ai-*` and `workflow-cost`.

```
Test Suites: 20 passed, 20 total
Tests:       164 passed, 164 total
```

## What changed

| Commit | Content |
| --- | --- |
| `c4a5463a` | the failing test of the double count (4 of 5 cases red) |
| `0bc38b70` | `updateUsage` takes the cached tokens out of the prompt |
| `d702d6e3` | `CostService` saves each call; `saved()` and `days()`; `src/backend/core/cost/days.ts` |
| `9f29b3bc` | `GET /ai/cost/days`, `GET /ai/cost?from&to`, `CostRow` with no generated route |

- **Tokens.** Read is `prompt_cache_hit_tokens` or `prompt_tokens_details.cached_tokens`; write is only `cache_creation_input_tokens`;
  input is the rest, never under 0, computed from the frame.
- **Saving.** `record` stays synchronous and saves without waiting; a failure goes to `errorsSeen()`; an id that is already saved is not a
  failure. The disposer of `initialize` waits for the saves in course, and so do the readings of days.
- **Id and time.** The row of a session call has the id and the time of its event. A repeated event is one row, in memory too.
- **Days.** Local day of the server; one amount for each currency; a call without price is counted, not added. The rows are put in one
  order before the sum, so the same rows always give the same number.
- **Budget.** Its code is not touched; `rows()` and `totals()` answer only the memory.

## Proofs

Run core (`tests/unit/core/cost/cost-history.test.ts tests/unit/core/llm/usage-tokens.test.ts`):

```
✓ C1 separates the cached tokens from the prompt (3 ms)
✓ C1 subtracts once when every frame repeats the usage
✓ C1 reads the cache of prompt_tokens_details, and what was written to it
✓ C1 keeps the parts of an answer that already sends them apart (1 ms)
✓ C1 never gives a negative input
✓ C2 saves one row for each event (ram) (25 ms)
✓ C2 saves one row for each event (fs) (17 ms)
✓ C4 adds a day by currency and counts the calls without price (21 ms)
✓ answers no saved call while the tracking is off (4 ms)
✓ C6 a failed save does not break the turn (25 ms)
✓ C10 the day is the one of the server (87 ms)
Tests:       11 passed, 11 total
```

Run server (`tests/integration/server/usage-accounts.history.test.ts`, on the built server and the built usage plugin):

```
✓ C3 the days are the same after a restart (20 ms)
✓ C43 answers the saved calls of a period (19 ms)
✓ C5 refuses a range that is not real (11 ms)
✓ C7 the cost rows have no generated route (13 ms)
✓ C8 the budget still counts only what is in memory (4 ms)
✓ C43 refuses a caller without the token (5 ms)
✓ C9 the days answer with the plugin off (100 ms)
Tests:       7 passed, 7 total
```

C1 before the fix: `Tests: 4 failed, 1 passed, 5 total`. C9 used the plugin of track A (`plugins/usage`, `0a39d486` and its open changes):
the test proves that it is on in the first life and off in the last.

Other gates: `tsc -p tsconfig.json --noEmit` clean; `eslint` on `src/backend` and the tests clean; `plugins/providers` `formats.test.ts`
58 passed; `generated-routes`, `budget-http` and `import-boundaries` 18 passed; `tests/unit/core`, `tests/unit/server`,
`tests/integration/core` and `ai-bundles`: 242 suites and 1512 tests passed, 7 skipped, none failed.

## Decisions

- `DECISION FLAGGED FOR REVIEW: the cache is subtracted only when the frame has prompt_cache_hit_tokens or prompt_tokens_details.cached_tokens vs the rule of the guide, which also subtracts cache_read_input_tokens` - the AI SDK client of the providers plugin (`usageFrame` in `sdk-client.ts`) sends its frames through the same function with the parts already apart and those names; the rule of the guide would subtract twice for the three other formats.
- `DECISION FLAGGED FOR REVIEW: MockLlmClient puts the cached tokens inside prompt_tokens vs changing the numbers of two present tests` - a scripted usage now has the parts apart, and the mock imitates the wire. It is one line of `LlmService.ts` outside `updateUsage`. Only `chat-completions-service.test.ts` had its expected tokens changed (input 12 to 9, no cache write).
- `DECISION FLAGGED FOR REVIEW: expose("never")(CostRow) is in cost.controller.ts, and CostRow is in HARNESS_SERVER_MODELS with its exposure off vs the decorator on the model` - core must not import `for-nest`.
- `DECISION FLAGGED FOR REVIEW: GET /ai/cost with only one of from and to answers 400 vs an open range` - the plan does not say.
- `DECISION FLAGGED FOR REVIEW: a repeated event is ignored in memory too vs only in the saved rows` - otherwise the budget would count it twice. The numbers of the budget differ from before only when an event is delivered twice.
- The time of the row of an event is the time of the event, not of its reading, so that a replay stays in its day.

## Documented symbols

`LlmUsage`, `updateUsage`, `CostRow`, `CostServiceDependencies`, `CostService` (`initialize`, `record`, `saved`, `days`, `errorsSeen`, `clear`,
`dispose`), `CostDay`, `localDay`, `dayRange`, `foldDays`, `CostController` (`rows`, `days`), `resolveHarnessControllerExposure`.
Only the first part of the `skt-code-documenter` skill was read, and none of its prompts: the comments follow the neighbouring files.

## For other tracks

- **README.md and workdocs/5-HowToUse.md**, section Cost, after the three `curl` lines:

  ```bash
  curl 'http://127.0.0.1:PORT/ai/cost?from=2026-12-01&to=2026-12-31'       # saved calls of those days
  curl 'http://127.0.0.1:PORT/ai/cost/days?from=2026-12-01&to=2026-12-31'  # tokens and cost of each day
  ```

  and: "Every call is saved in `harness_cost_rows` and survives a restart. Without `from` and `to`, `/ai/cost`, `/ai/cost/totals` and the
  budget answer only what was called since the server started. A day is a local day of the server."
- **PARITY.md**, table of additions: "| Each model call is saved (`harness_cost_rows`, id of the session event) and read by local day at
  `GET /ai/cost/days`; the cached tokens of an `openai-completions` answer are no longer counted in the input | The history survives a restart,
  and the cost is right |".
- **src/backend/core/AGENTS.md**, module map: "| `cost/CostService.ts` | Decaf service `harness-cost`. Prices each model call, keeps the last
  10,000 in memory for the budget and saves every one; `saved` and `days` read them by local day. |".
- **`src/backend/core/agentic/AgenticRunService.ts`, `usageTotal`** (no track has it): when a provider sends no `total_tokens`, it adds only
  input and output. Those two no longer hold the cached tokens, so the token limit of an agentic run counts less for such a provider.
  `usageTokens` of `src/shared/session/projections.ts` is the right sum.

## Tokens

not available
