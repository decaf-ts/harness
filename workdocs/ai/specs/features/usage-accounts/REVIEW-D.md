# Review D: balance and quota in the API (stories S3 and S4)

Reviewed at `2103cb2b` (later commits exist on the branch; none touches the files of this delivery: `git status --porcelain` on the track D paths is empty, and the commits after it change only the CLI track). Scope: `ac190a1c`, `79d9a12a`, `3c7aa1c3`, `2103cb2b` only — the full `git show` of each. Skills loaded: `code-reviewer` (+ `rules/universal.md`, `languages/typescript.md`), `security-check`, `typescript`, and the repository `harness-plugin` skill.

## Sensitive data

None. The whole diff was scanned first: the only literals near a secret are the fake fixtures of the integration test (`const TOKEN = "accounts-token"`, `apiKey: "key"` at `tests/integration/server/usage-accounts.accounts.test.ts:12,29`) — values of a local test server the same file configures, not credentials. No key, token, provider text, connection string or PII anywhere in the four commits.

## Checks re-proved (command and real output)

- **C21** — `flock .../build.lock npx jest tests/integration/server/usage-accounts --verbose` → `✓ C21 lists a provider without a reader (4 ms)`. The test counts `fake.seen` before and after a `refresh=1` call: a request to the unknown host would grow it; a listed off-provider would break the one-entry `toEqual`.
- **C22** — `cd plugins/usage && npx jest tests/unit --verbose` → `✓ C22 reads the plan of Z.ai (3 ms)`. Whole-object `toEqual` for both hosts plus the asked `[id, path, auth, refresh]`; a wrong window, plan or key form fails it.
- **C23** → `✓ C23 reads the balance of DeepSeek (1 ms)`. Body has USD and CNY rows; picking USD first gives `remaining 1.00`, the assertion needs `30.5` — the CNY-first rule is really tested.
- **C24** → `✓ C24 reads the credit of OpenRouter` — `toEqual({ total: 10, used: 4, remaining: 6, currency: "USD" })`.
- **C25** → `✓ C25 a missing number is never zero (4 ms)`. Every reader gets a body without its needed number, and also `null`, `"text"` and `{}`: any balance or windows would fail the `toEqual([at, "unreadable", undefined, undefined])`.
- **C27** → `✓ C27 raises the alert at its limits (1 ms)` — 5/5.1/20/20.1 percent and 1/1.1/5/5.1 USD-EUR, 5/5.1/20/20.1 CNY. Matches the DSH rule (`computeAccountAlert`, `service.ts:306-326`: ≤5 critical, ≤20 warning; CNY 5/20, other 1/5).
- **C28** → `✓ C28 answers no account without the providers plugin (8 ms)` — `{ accounts: [] }` and 404 for one.
- **C29** → `✓ C29 the usage plugin is on by default (6 ms)` — server started with no plugin option.
- **C30** → `✓ C30 answers one account or 404 (9 ms)` — 200 for a listed provider, 404 for an off one and an unknown id.
- **C31** → `✓ C31 refuses a caller without the token (22 ms)` — 401 on all three routes, 200 with the token.
- **C32** → `✓ C32 reads the five other providers (1 ms)` — hand-written bodies for Moonshot (both hosts), Kimi, OpenCode Go, Ollama, OrcaRouter, with the asked paths asserted.
- **`usageTotal`** — green now: `✓ counts the cached tokens when the provider sends no total (25 ms)`. Red without the fix is proved by reading, no tree change: at `79d9a12a~1` the fallback is `(usage.inputTokens ?? 0) + (usage.outputTokens ?? 0)` = 10+5 = 15 against the test's 135, which matches the red output REPORT-D prints (`Expected: 135 / Received: 15`). `usageTokens` (`src/shared/session/projections.ts:145`) adds the four kinds; 10+5+100+20 = 135.

Suite results this run: usage unit `7 passed, 7 total`; agentic `1 passed`; server `Test Suites: 3 passed, 3 total / Tests: 14 passed, 14 total` (under the lock).

## Readers against the DSH adapters, field by field

Same body gives the same numbers for all eight (`zai.ts`, `deepseek.ts`, `openrouter.ts`, `moonshot.ts`, `kimi.ts`, `opencode-go.ts`, `ollama.ts`, `orcarouter.ts` of `tools/usage/host/accounts/adapters/`, read only):

- **zai**: same gate `success === true`, same `unit` 3→`5h` / 6→`week` / else `unit-N` / undefined→`window`, same clamp-and-round (`percent()` ≡ the DSH usedPercent rounding; the remaining side is equivalent because usedPercent is already clamped), same `nextResetTime` → ISO-or-null, same plan from `data.level`. `{success:false}` → DSH empty windows surfaced as failure, here `unreadable` (flagged, criterion 24).
- **deepseek**: same CNY-first pick, same string→number, same granted/toppedUp/currency with CNY default. Missing `total_balance`: DSH 0, here `unreadable` (flagged).
- **openrouter**: same `total_credits - total_usage`, USD. Missing: DSH 0, here `unreadable` (flagged).
- **moonshot**: same `available_balance` / `voucher_balance`→granted / `cash_balance`→toppedUp / currency-CNY default. Missing: DSH 0, here `unreadable` (flagged).
- **kimi**: same `limit ?? total` order, `remaining`, guard `total > 0`, same percent maths, same `type ?? window ?? quota`. Default plan `Kimi Coding Plan` kept (flagged, criterion 29).
- **opencode-go**: same `quota ?? data.quota ?? json`, same per-entry `total ?? limit` / `used`, same kind = the object key. Default plan kept.
- **ollama**: same `limits[]`, `total ?? limit` / `used`, `type ?? quota`, `resets_at`. Default plan kept.
- **orcarouter**: same `paid_balance` + `free_credit` + `promo_credits`, same unit→currency trim/upper with USD default; the per-credit `Math.max(0, x)` is the total-equivalent of the DSH `amount > 0` filter. Missing `paid_balance`: DSH 0 + credits, here `unreadable` (flagged, criterion 24).

Traps looked for and not found: percentage used vs remaining is never swapped (kimi computes remaining first and derives used, opencode/ollama the reverse — each matches its own DSH order); reset values go through `new Date()` → ISO (zai numbers as ms, the rest strings) — no seconds/ms confusion; currency fields are never treated as unit-multiplied cents; a missing number never becomes 0 in this port (the deliberate deviation above).

## Cases nobody named (probes, run against the built readers)

- **P1** — zai `percentage: 100` → `{kind:"5h", usedPercent:100, remainingPercent:0}` with plan → alert `critical`; string `percentage:"40"` → 40/60, like the DSH `toNum`. No crash, no swap.
- **P2** — OpenRouter `total_usage 12 > total_credits 10` → `{remaining:-2, used:12, total:10, USD}`, alert `critical`. Same number the DSH gives (it also does not clamp); no invention of 0.
- **P3** — host `api.z.ai:8443` → no reader (whole-host compare) → `unsupported`, no request. A resembling host with a port gets nothing.
- **P4** — Kimi `remaining 150 > limit 100` → `remainingPercent 100, usedPercent 0` — same clamp the DSH applies; no negative percent.

## Key and provider text

No key path exists: the usage plugin never receives it (`queryAccount` answers `{status, body, fetchedAt, stale}`; readers extract numbers only; `UsageAccount` carries status/plan/kind/balance/windows/alert/fetchedAt/stale). `reason` is declared and never filled, so no provider message passes (door 2). Logs print a count and a status, nothing else. `plan` and window `kind` are provider-written text that reaches the client as data — the plan's own shape; a screen must not render them as markup (already recorded in REPORT-D's security note). Nothing found.

## Flagged decisions of REPORT-D, judged against the plan

1. `reason` declared never filled — holds: door 2 forbids provider messages; the status enum is the vocabulary.
2. Text numbers with empty/null missing, one rule for all — holds: AC 24 and the guide's own trap (DeepSeek sends text).
3. OrcaRouter without `paid_balance` → `unreadable` even with free credit — holds: it is a number the reader needs (AC 24); the DSH 0 is the behaviour the plan rejects.
4. Default plan names for Kimi/OpenCode Go/Ollama — holds: AC 29 asks for what the DSH reader gives for the same body, and the DSH parse returns those defaults.
5. No window and no balance at all → `unreadable` — holds: AC 24, and it is what catches `{success:false}`.
6. Optional peers in `package.json` without install — holds: `harness-plugin` §3 says backend-only packages are optional peers; no lockfile touch, no install run.

## Notes (not refusing)

- Quality-gate scripts: score 75/100, verdict BLOCK — driven only by a `hardcoded_secrets` critical in `tests/integration/server/usage-accounts.accounts.test.ts`, which is a false positive: the flagged literals are `TOKEN = "accounts-token"` and `apiKey: "key"`, fake fixtures of the same test's local server. Manual sensitive-data scan is clean (above), so the BLOCK does not stand. Structural score of `AgenticRunService.ts` (19/F) measures the whole pre-existing 1524-line file, not the 7 lines changed.
- The `cli-provider.models.test.ts` risk the PR analyzer lists comes from commit `d5947356`, another track's delivery, inside the widened script range; not this review's scope.
- Commit-format warnings from the analyzer: this repository's convention is `DECAF-895 <type>(<scope>)` (`workdocs/ai/project/instructions.md`); the analyzer does not know it.
- The REPORT-D deviation on `graphify update` is moot: there is no `graphify-out/` at the repository root, so the rule never applied.
- Improvement over the DSH worth keeping in mind: kimi/opencode-go/ollama in the DSH call `.toISOString()` on a truthy invalid date (RangeError); this port's `moment()` returns `null` instead.
- `kind: "cli"` placeholder: the comment at `UsageAccountsService.accounts` and the note that `account()` must gain the CLI lookup are in place, no CLI code shipped — as the prompt asked.

## Documentation

No stale or missing doc comment found in the change (`usageTotal`, `accountAlert`, the service and controller methods, the reader helpers, the README accounts section and `plugins/usage/AGENTS.md` all match the shipped behaviour). Nothing to fix: no `DOC FIXED` entries.

## Verdict

No refusing finding: every check re-proved green on the real surface, the reader numbers match the DSH for the same body except the plan's own deviation, and no key or provider text reaches an answer, error or log.

APPROVED

## Tokens

Reviewer: not available.

STATUS: DONE
