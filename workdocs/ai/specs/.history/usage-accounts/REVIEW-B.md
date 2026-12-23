# Review of track B: the history survives a restart (story S1)

Reviewer of the orchestrated delivery. Commits reviewed: `c4a5463a`, `0bc38b70`, `d702d6e3`, `9f29b3bc`, `a576a9cd` (`git show` of each, no `base..HEAD` diff). Read in full: `plan.md`, `checks.md`, `guide.md`, `IMPLEMENTER-PROMPT-B.md`, `REPORT-B.md`, root `AGENTS.md`, `src/backend/core/AGENTS.md`. Skills loaded: `code-reviewer` (+ `rules/universal.md`, `languages/typescript.md`), `typescript`, `harness-plugin` (+ `references/persistence.md`). No code was changed by this review; no `DOC FIXED` lines: every new public symbol of the diff carries a current doc comment (`LlmUsage`, `updateUsage`, `CostRow`, `CostServiceDependencies.alias`, `CostService.initialize/record/saved/days/errorsSeen/clear/dispose`, `CostDay`, `localDay`, `dayRange`, `foldDays`, `CostController.rows/days`, `resolveHarnessControllerExposure`).

## Sensitive data

None found in the five commits. The only credential-shaped literals are test fixtures the test invents itself: `TOKEN = "history-token"` (`tests/integration/server/usage-accounts.history.test.ts:11`, set by the test on its own throwaway server) and `apiKey: "key"` (line 41, aimed at the in-process fake provider on `127.0.0.1`). No real credential, token, connection string, PII or infrastructure detail. `workdocs/ai/project/secret-allowlist.md` does not exist; nothing needed it.

## Checks (run again, real output)

Run core — `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/cost/cost-history.test.ts tests/unit/core/llm/usage-tokens.test.ts --verbose`:

```
Test Suites: 2 passed, 2 total
Tests:       11 passed, 11 total
```

Run server — build of server + providers + usage under `flock`, then `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/usage-accounts.history.test.ts --verbose`:

```
Test Suites: 1 passed, 1 total
Tests:       7 passed, 7 total
```

Both runs match `REPORT-B.md` exactly. Extra gate re-run: `npx tsc -p tsconfig.json --noEmit` — exit 0, clean.

Whether each check would fail if its claim were false (test opened, claim traced to an assertion):

- **C1** — `usage-tokens.test.ts` asserts the exact mapping (hit → 200/800; miss adds nothing; no cache fields → 1000). Under the old `updateUsage` the first assertions read 1000: the implementer's red run (`4 failed, 1 passed` at `c4a5463a`) and the diff show it fails if the claim is false. Holds.
- **C2** — `cost-history.test.ts` (ram and fs) appends one event with usage, expects exactly one row with `id: event.id`, `createdAt: event.ts`; a wrong id or a second row fails `toHaveLength`/`toMatchObject`; redelivery after re-init still one row. Holds.
- **C3** — the integration test deep-equals the whole days body of the first life against the second (`[after.status, after.body]` equals `[200, before.days]`); any drift fails. Holds.
- **C4** — asserts the exact day object: four token kinds, `calls`, one entry per currency (`USD`/`CNY` separate) and `callsWithoutPrice: 1`; a wrong sum or a mixed currency fails `toEqual`. Holds.
- **C5** — five wrong ranges (`2026-02-30`, `abc`, inverted, half-given, empty) must each answer 400; missing validation fails the status assertion. Holds (core level too: `days("2026-02-30", ...)` rejects with code 400).
- **C6** — `Repository.forModel(...).create` mocked to reject; the turn still ends `done`, `errorsSeen()` carries "the disk is full", `stored()` is empty; a propagated failure or a swallowed-without-record error fails any of the three assertions. Holds.
- **C7** — `GET`/`POST /harness-cost-rows` (list, one by id, create) all 404 with "Cannot GET/POST"; a generated route fails. Holds.
- **C8** — `spent > 0` in the first life and exactly `0` after the restart; filling the budget from saved rows fails. Holds.
- **C9** — with `PLUGINS__DISABLED__0`, the days answer 200 with the same body and the plugin flag flips `enabled: true → false`; a hard dependency on the usage plugin fails. Holds.
- **C10** — a child process with `TZ=America/Sao_Paulo` puts 2026-12-11T02:30Z in local day 2026-12-10, inside the single-day range, with `end` at 03:00Z; `UTC` gives the other day; a UTC-based day fails. Holds.
- **C43** — saved calls equal the first-life rows (also with `sessionId`), an empty past range and the memory-only `/ai/cost` answer `[]`, wrong ranges 400, and without the token both routes answer 401. Holds.

## Cases nobody named (run proof, `tsx` over the sources, scratch outside the repo)

```
U1 details+miss: {"inputTokens":200,"outputTokens":0,"cacheReadTokens":800}
U2 write-only: {"inputTokens":1000,"outputTokens":0,"cacheWriteTokens":100}
U3 zeros: {"inputTokens":0,"outputTokens":0,"cacheReadTokens":0}
UT no-total frame usage: {"inputTokens":200,"outputTokens":50,"cacheReadTokens":800}
UT usageTotal now: 250 (before the change: 1050 )
UT usageTokens (the right sum): 1050
UT with-total usageTotal: 1850 usageTokens: 1050
U4 non-leap 2023-02-29: undefined
U4 leap 2024-02-29: {"start":1709175600000,"end":1709262000000} spans ms: 86400000
U5 foldDays: [{"day":"2026-12-10","calls":3,"callsWithoutPrice":1,...,"cost":{"USD":0.001,"CNY":0.5}}]
```

- U1 (`prompt_tokens_details.cached_tokens` together with `prompt_cache_miss_tokens`): the miss stays not-a-write across both hit names. Correct.
- U2 (a frame with `cache_creation_input_tokens` but no hit/cached name): the write stays inside `inputTokens` — a conservative overcount (pressure reads higher, never looser); no known raw wire of the four formats sends that combination (the SDK client sends the parts already apart). Note only.
- U3 (`prompt_tokens: 0` with a zero hit): falsy numbers survive, no `NaN`, input 0. Correct.
- U4 (leap days, not the named `2026-02-30`): `2023-02-29` is refused (`undefined` → 400), `2024-02-29` is a real single-day range spanning exactly 24 h. Correct.
- U5 (one day, two currencies and a no-price call): currencies never mix (`cost` keeps `USD` and `CNY` apart) and the call without price is counted, not added. Correct.

## `usageTotal` in `AgenticRunService.ts` (the case without an owner)

`usageTotal` (line 142) falls back to `inputTokens + outputTokens` when the provider sends no `total_tokens`. `updateUsage` now keeps the cached tokens out of `inputTokens`, so for such a frame the agentic-run budget counts less: run proof above shows `usageTotal` 250 for a `prompt_tokens: 1000 / prompt_cache_hit_tokens: 800 / completion_tokens: 50` frame without `total_tokens`, against 1050 before the change. The budget check `remaining = budget.maxTokens - usage.totalTokens` (`AgenticRunService.ts:348`) then leaves more room: **yes, the token limit of an agentic run becomes looser** — only for a provider that sends no `total_tokens`; a frame that sends it keeps its `usageTotal` (1850 in the proof). Smallest fix: make the fallback `usageTokens(usage)` of `src/shared/session/projections.ts:145` (input + output + cache read + write) — one line plus the import in `AgenticRunService.ts`, which is outside track B's file list; it is already recorded under `## For other tracks` of `REPORT-B.md`. Correctly left to the owner or another track.

## Decisions flagged for review (judged against the plan)

1. **Subtract only hit/cached names, not `cache_read_input_tokens`** — sound. Verified `usageFrame` (`plugins/providers/src/backend/llm/sdk-client.ts:147`): the AI SDK client sends `prompt_tokens` already without the cache parts, so the guide's rule would subtract them twice for three of the four formats. The plan's AC 1 names only the `openai-completions` raw names.
2. **Mock sends the cached tokens inside `prompt_tokens`** — sound. The mock imitates the wire; only `chat-completions-service.test.ts` changed (input 12 → 9, cache write dropped); no scripted cache write round-trips the mock wire (it never did — the old mock sent no cache fields either), noted, not refusing.
3. **`expose("never")(CostRow)` in `cost.controller.ts`** — sound. Core must not import `for-nest`, so the decorator cannot sit on the model; `CostRow: false` in `resolveHarnessControllerExposure` covers the server list, and C7 proves all generated routes 404.
4. **`GET /ai/cost` with only one of `from`/`to` answers 400** — the plan is silent (AC 39 speaks only of "without them"); 400 is consistent with `saved()`'s own validation and with `/ai/cost/days`; the alternative (an open range) would answer an unbounded read from a half-typed query. Accept the flagged choice.
5. **A repeated event is ignored in memory too** — sound; otherwise the budget would count the same call twice. The numbers differ from before only when an event is delivered twice, which the plan calls one call (door 3). Keeping the event time (`createdAt: event.ts`) keeps a replay in its own day. Sound.
6. All commits stayed inside the file list of `IMPLEMENTER-PROMPT-B.md` (`module.ts` is covered by its "only if the model must be registered there" clause), and `REPORT-B.md` was committed with the last slice as the prompt orders.

## Quality Gate Scoring (supporting evidence)

- `pr_analyzer.py` over `d3e6cf10..a576a9cd`: complexity 7/10 ("Very Complex"). Limitation: the range necessarily contains the 3 other tracks' commits too (8 commits, 41 files); only the track-B files were judged. Its one **critical** finding (`hardcoded_secrets` in `usage-accounts.history.test.ts`) was verified as a false positive by hand: the matched lines are the self-invented fixture token (line 11) and the fixture `apiKey: "key"` (line 41) against the in-process fake provider — no real credential, so not a refusal.
- `code_quality_checker.py`: `cost.controller.ts` 91; `usage-accounts.history.test.ts` 53 (length of a table-driven test file); `LlmService.ts` 10 (pre-existing ~1560-line file; the change adds ~35 lines) — structural heuristics only, notes, no refusal. The `cost/` and `tests/unit/core/cost` directory runs scored no issues.
- Manual TypeScript pass (`rules/universal.md` + `languages/typescript.md`): no floating promise (the save is tracked in `saving` and awaited by `flush`), failures captured through `captureError`, `ConflictError` narrowed, no `console.*` in production code, no `any` beyond the typed `Record<string, any>` frame access that pre-exists, persistence only through `Repository`/`ModelService` (`harness-plugin` persistence rules), `@pk()` semantics untouched, and the budget path (`rows()`/`totals()`) untouched as the plan orders.

## Notes (not refusing)

- **N1** — `CostService.ingest` dedup checks the memory list only (`records.some`); a redelivered event whose row already left the 10 000-row memory window would enter memory again (budget counts it twice) while the save itself stays deduped by `ConflictError`. Trigger needs > 10 000 rows plus a replay; the plan's AC 2 covers the delivered-twice case, which is proven. One extra `saved` lookup would close it if it ever matters.
- **N2** — U2 above: a write-only frame keeps the cache write inside `inputTokens` (conservative overcount); unreachable on the known raw wires today.
- **N3** — `days()` filters the provider after fetching the whole range; bounded by the requested range, no unbounded query.
- **N4** — the scripts' `--base/--head` cannot select a commit subset; the PR-level numbers include the other tracks. Process note, not a code defect.

## Refusing findings

None.

## Tokens

not available

APPROVED

STATUS: DONE
