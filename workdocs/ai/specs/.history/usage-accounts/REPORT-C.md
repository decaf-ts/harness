# Track C: asking a provider without handing the key

Closed: C11 to C20 and C26. Code commit `0dcbd02a`, 2026-12-23 06:24 -03. Nothing is half done.

## What changed

| File | Change |
| --- | --- |
| `plugins/providers/src/shared/accounts.ts` (new) | `ProviderAccount`, `AccountQuery`, `AccountAnswer`, `AccountStatus` |
| `plugins/providers/src/shared/index.ts` | exports it; nothing renamed |
| `plugins/providers/src/backend/services/ProvidersService.ts` | `accounts()` and `queryAccount()`; a save that changes the address or the key, a removal and `dispose()` drop the answers of the provider |
| `plugins/providers/src/backend/services/account-answers.ts` (new) | answers in memory: one request in flight, five minutes, last good answer, wait of a `429` |
| `plugins/providers/src/backend/services/connection-test.ts` | `requestAccount`; the request with time limit and no redirect is now `boundedGet`, shared with the model listing |
| `plugins/providers/tests/unit/query-account.test.ts` (new), `support.ts` | the checks, against a local HTTP server through the real transport |

Order in `requestAccount`: compose the URL, compare the origin, egress policy, read the key, check that nothing changed, send.
`keyOfRow` alone did not close C16: a rotated key keeps its reference. The service also checks that the answers object of the
provider is the one it had before it read the row, and a save replaces that object before its first write.

## Baseline, before any change

- `npx jest tests/unit`: 240 passed, 3 failed, 243 in all. The failures seen were timeouts of 5 s, at least part of them in
  `providers-service.test.ts`; two suites failed and the name of the second was not kept.
- `providers-service.test.ts` alone, twice more: 13 timeouts with the default limit, `Tests: 45 passed, 45 total` with
  `--testTimeout=60000`. Its cases with `example.com` addresses took 5 s each, which points to name resolution on this machine.
- Typecheck and lint clean.

## Proofs

`cd plugins/providers && NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/query-account.test.ts --verbose` (run with `--silent` too)

```
✓ C11 sends the key in the asked form (34 ms)
✓ C12 refuses another origin before the key is read (13 ms)
✓ C13 does not follow a redirect (16 ms)
✓ C14 bounds the time and the size (126 ms)
✓ C15 never shows the key or the headers (17 ms)
✓ C16 refuses a provider that changed meanwhile (23 ms)
✓ C17 joins two calls for one account (7 ms)
✓ C18 reuses an answer for five minutes (23 ms)
✓ C19 keeps the last good answer (11 ms)
✓ C20 waits the time the provider asked (20 ms)
✓ C26 maps every answer to a status (36 ms)
✓ lists the providers that are on, and sends nothing without a key or with the plugin off (29 ms)
Tests:       12 passed, 12 total
```

- All of `tests/unit` of the plugin after the change, `--testTimeout=60000`: `Test Suites: 11 passed, 11 total`, `Tests: 255 passed, 255 total`.
- `npm run typecheck` and `npx eslint src tests`: no error.
- With the change check after the key read taken out, C16 fails; the file was restored.
- C14 fires the 15 s timer by hand after asserting it was set for 15 000 ms; the test does not wait 15 real seconds.

## Deviations

- The model listing and the connection test now time out when a body starts and then stops. Before, an aborted body read as an
  empty listing. It comes from sharing `boundedGet`; the present tests pass.
- `npm run build` was not run, so `plugins/providers/lib` does not have the new methods yet. The server proofs build it.
- `graphify update` was not run before the commits: `graphify-out/` is not in the files of this track, and others commit in the
  same folder. Run it once when the tracks are together.

## Decisions

- DECISION FLAGGED FOR REVIEW: after a failure that follows a good answer, `status` names the failure and `body` with `fetchedAt`
  stay the good ones, `stale: true` vs keeping `status: "ok"` - criteria 18 and 25 both hold this way, and the guide says "a failure is a status".
- DECISION FLAGGED FOR REVIEW: refusals are a status (`blocked` for a path or address, `unavailable` for a provider that changed) vs
  an exception - one provider must not break the list of all.
- DECISION FLAGGED FOR REVIEW: an unknown provider, one that is off, or the plugin off throws `ProviderNotFoundError` vs a status -
  the route needs it for the `404`.
- DECISION FLAGGED FOR REVIEW: a provider without a usable key is `unauthorized` and nothing is sent vs asking without a key.
- DECISION FLAGGED FOR REVIEW: a `429` with no valid `retry-after` waits five minutes, `refresh` included vs allowing the refresh -
  it is the rule of the DSH, and avoids a longer block. Any other failure is reused for five minutes, but `refresh` asks again.
- DECISION FLAGGED FOR REVIEW: a `200` body that repeats the key is `unreadable` vs masking the key in it - criterion 14 covers answers.
- DECISION FLAGGED FOR REVIEW: in the connection test and the model listing, a body that starts and then stops is now a timeout vs
  the previous successful but empty listing - both requests share `boundedGet`.
- A key changed outside a save of the provider (an environment variable, the credentials surface) is not noticed until the kept
  answer expires or a refresh is asked.

## On screen

This track has no screen. No browser validation was done, by decision of the owner. Optional look, as the listing request was
refactored: Settings, Provedores, a saved provider: test the connection and list its models; both answer as before.

## For other tracks

**S3 (`UsageAccountsService`)**
- `Service.get("harness-providers")` has `accounts(): Promise<ProviderAccount[]>` with `{ id, label, host }`. `host` is lower case and
  has a port that is not the default one: compare it whole with `===`.
- `queryAccount(id, { path, auth?, refresh? })` gives `{ status, body?, fetchedAt?, stale }`. Read `body` whenever it is there, not
  only with `ok`: after a failure it is the last good one. `body` is parsed JSON.
- `queryAccount` throws only for a provider that is unknown or off (`ProviderNotFoundError`), an empty id
  (`ProviderValidationError`) or a failed read of the store. A provider turned off between the two calls lands here: leave it out of the list.
- A host without a reader is `unsupported`: the usage plugin sets it, this one never does.

**`plugins/providers/AGENTS.md`**, under Rules:

> - Another plugin asks a provider through `accounts()` and `queryAccount()` of `ProvidersService` and never receives the key. The URL,
>   its origin and the egress policy are checked before the key is read. A write that changes the address or the key of a row calls
>   `accountAnswers.forget` before its first write: a rotated key keeps its reference, and `keyOfRow` alone does not see it.

**`PARITY.md`**: the usage tracker of the subscription pool (in-flight join, five minutes, last good answer, wait of `retry-after`) is
`plugins/providers/src/backend/services/account-answers.ts`; its routing part (`quotaFor`, urgency) was left out.

## Documented symbols

`AccountStatus`, `ProviderAccount`, `AccountQuery`, `AccountAnswer`, `AccountAnswers` and its methods, `ProviderAnswers`,
`ACCOUNT_ANSWER_TTL_MS`, `ACCOUNT_TIMEOUT_MS`, `ACCOUNT_MAX_BYTES`, `AccountRequestResult`, `requestAccount`,
`ProvidersService.accounts`, `ProvidersService.queryAccount`, `ProvidersService.dispose`. Prompts read: `doc.md`, `interface.md` and
`function.md` of the TypeScript documentation prompts.

## Tokens

Implementer: not available.
