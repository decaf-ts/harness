# Usage history and provider balance checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm --prefix plugins/providers run typecheck`; `npm --prefix plugins/usage run typecheck`; `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 | grep 'error TS' | grep -vc TS6059)" = 0`
Run structure: `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/structure/usage-plugin-structure.test.ts --verbose`
Run ui: `npm run test:frontend -- '../../plugins/usage/src/ui/**/*.spec.ts'`
Run core: `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/cost/cost-history.test.ts tests/unit/core/llm/usage-tokens.test.ts --verbose`
Run providers: `cd plugins/providers && NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/query-account.test.ts --verbose`
Run usage: `cd plugins/usage && NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit --verbose`
Run server: `npm run build && npm --prefix plugins/providers run build && npm --prefix plugins/usage run build && NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" npx jest tests/integration/server/usage-accounts.test.ts --verbose`
Plan: `.specs/features/usage-accounts/plan.md`

`.specs` is `workdocs/ai/specs` here (see `guide.md`). None of the named test files exists yet: each `it` starts with its check
id. No proof reaches a real provider: the fake one of `tests/integration/server/providers-driver-support.ts` answers.

43 checks in 5 slices · 6 one-way doors · 1 open, of which 0 block

## Checks

### S0 - The plugin is `usage`

**C33** - The manifest has the name `@decaf-ts/harness-usage` and the id `usage`, and no file outside `workdocs/ai`, `graphify-out` and the evidence has `@decaf-ts/harness-cost` or `plugins/cost`, except the test of C37 (AC 30, door 6)
Proof: run structure | ✓ C33 names only the usage plugin

**C34** - `src` has only `index.ts`, `shared`, `backend` and `ui`, the package exports the four entries, and `ui` imports nothing of `backend` (AC 31)
Proof: run structure | ✓ C34 has the folders of a plugin

**C35** - `src/ui/harness/usage` does not exist, and the two screens, the theme and the texts in `en` and `pt` are in the plugin (AC 32)
Proof: run structure | ✓ C35 owns its two screens

**C36** - The specs of the summary screen pass after the move with only their imports changed (AC 33)
Proof: run ui | ✓ C36 the summary screen draws as before

**C39** - The specs of the attribution screen pass after the move with only their imports changed (AC 33)
Proof: run ui | ✓ C39 the attribution screen draws as before

**C37** - With `PLUGINS__ENABLED__0=@decaf-ts/harness-cost`, the server starts and `GET /plugins` has `usage` active (AC 34)
Proof: run server | ✓ C37 starts with the old name in the configuration

**C38** - `GET /plugins/ui-contributions` has the widgets `usage.by-model` and `usage.by-agent` and no page `usage` (AC 35)
Proof: run server | ✓ C38 keeps its widgets and declares no page

**C40** - The section draws the attribution screen, then the summary one, with the rows of one `GET /ai/cost` of the last 92 days (AC 36)
Proof: run ui | ✓ C40 draws the two screens in the section

**C41** - While reading, the summary has its loading text; after a `500`, both have the error (AC 37)
Proof: run ui | ✓ C41 says that it is reading and that it failed

**C42** - With the plugin off, `/settings/usage` has the switch and the text, and no request to `/ai/cost` is seen (AC 38)
Proof: run ui | ✓ C42 off shows only the switch

**C43** - After a restart, `GET /ai/cost?from&to` has the saved calls and `GET /ai/cost` is empty; a date that is not real answers `400` and no token `401` (AC 39)
Proof: run server | ✓ C43 answers the saved calls of a period

### S1 - The history survives a restart

**C1** - `prompt_tokens: 1000` with `prompt_cache_hit_tokens: 800` gives `inputTokens` 200 and `cacheReadTokens` 800; with `prompt_cache_miss_tokens: 200`, `cacheWriteTokens` is absent; without cache fields, `inputTokens` is 1000 (AC 1)
Proof: run core | ✓ C1 separates the cached tokens from the prompt

**C2** - A session event with usage saves one `CostRow` whose id is the id of the event; delivering it twice leaves one row (AC 2)
Proof: run core | ✓ C2 saves one row for each event

**C3** - After the server is closed and started on the same data folder, `GET /ai/cost/days` answers the same body as before (AC 3)
Proof: run server | ✓ C3 the days are the same after a restart

**C4** - A day has the four kinds of tokens, `calls`, `cost` with one entry for USD and one for CNY, and `callsWithoutPrice` 1 for a call with no price (AC 4)
Proof: run core | ✓ C4 adds a day by currency and counts the calls without price

**C5** - `from=2026-02-30`, `from=abc` and `from` after `to` each answer `400` (AC 5)
Proof: run server | ✓ C5 refuses a range that is not real

**C6** - With a repository that rejects, the turn ends normally and `errorsSeen()` has one entry (AC 6)
Proof: run core | ✓ C6 a failed save does not break the turn

**C7** - No generated route answers for `CostRow` (AC 7)
Proof: run server | ✓ C7 the cost rows have no generated route

**C8** - After a restart with one saved row, `GET /ai/budget` answers `spent: 0` (AC 8)
Proof: run server | ✓ C8 the budget still counts only what is in memory

**C9** - With the usage plugin turned off, `GET /ai/cost/days` answers `200` with the saved days (AC 9)
Proof: run server | ✓ C9 the days answer with the plugin off

**C10** - A call at 23:30 local time is in that local day, with `TZ` at `America/Sao_Paulo` (door 5)
Proof: run core | ✓ C10 the day is the one of the server

### S2 - Asking a provider without handing the key

**C11** - The request is a `GET` to the registered origin with `Authorization: Bearer <key>`; with `auth: "raw"` the header is the bare key (AC 10)
Proof: run providers | ✓ C11 sends the key in the asked form

**C12** - `//other.host/x`, `/\other.host`, `https://other.host` and `x` are refused, and the credential is not resolved (AC 11)
Proof: run providers | ✓ C12 refuses another origin before the key is read

**C13** - A `302` to another path is not followed: one request seen, status `unavailable` (AC 12)
Proof: run providers | ✓ C13 does not follow a redirect

**C14** - No answer in 15 s gives `timeout`; a body of 1 MiB plus 1 byte gives `unreadable` (AC 13)
Proof: run providers | ✓ C14 bounds the time and the size

**C15** - After a `500` that echoes the key and the header, neither is in the answer, the error or a log line (AC 14)
Proof: run providers | ✓ C15 never shows the key or the headers

**C16** - A save that changes the address or the key while the key is being read refuses the request, with no request seen (AC 15)
Proof: run providers | ✓ C16 refuses a provider that changed meanwhile

**C17** - Two calls at the same time make one request and get the same answer (AC 16)
Proof: run providers | ✓ C17 joins two calls for one account

**C18** - An answer 4 min 59 s old is reused; at 5 min, or with `refresh`, a new request is made (AC 17)
Proof: run providers | ✓ C18 reuses an answer for five minutes

**C19** - After a good answer, a `500` gives the good one with `stale: true` and its first `fetchedAt` (AC 18)
Proof: run providers | ✓ C19 keeps the last good answer

**C20** - `429` with `retry-after: 120` blocks requests for 120 s, `refresh` included, and lets one go after that (AC 19)
Proof: run providers | ✓ C20 waits the time the provider asked

### S3 - Balance and quota in the API

**C21** - A provider at an unknown host is listed as `unsupported` with no request seen; a provider that is off is not listed (AC 20)
Proof: run server | ✓ C21 lists a provider without a reader

**C22** - The Z.ai body gives the windows `5h` and `week` with used, remaining and reset, and the plan (AC 21)
Proof: run usage | ✓ C22 reads the plan of Z.ai

**C23** - The DeepSeek body gives total, granted, topped-up and currency (AC 22)
Proof: run usage | ✓ C23 reads the balance of DeepSeek

**C24** - The OpenRouter body with 10 credits and 4 used gives total 10, used 4, remaining 6 and USD (AC 23)
Proof: run usage | ✓ C24 reads the credit of OpenRouter

**C25** - For every reader, the body without the number it needs gives `unreadable` and no `balance` (AC 24)
Proof: run usage | ✓ C25 a missing number is never zero

**C26** - Each answer of the provider gives its status: `200` ok, `401` and `403` unauthorized, `429` rate-limited, a refused address blocked, `500` unavailable (AC 25, door 2)
Proof: run providers | ✓ C26 maps every answer to a status

**C27** - 5% critical, 5.1% warning, 20% warning, 20.1% normal; 1 and 5 USD, 5 and 20 CNY give the same steps (AC 26)
Proof: run usage | ✓ C27 raises the alert at its limits

**C28** - With the providers plugin off, `GET /usage/accounts` answers `{ "accounts": [] }` (AC 27)
Proof: run server | ✓ C28 answers no account without the providers plugin

**C29** - A server started with no plugin option answers `200` on `GET /usage/accounts` (AC 28, door 4)
Proof: run server | ✓ C29 the usage plugin is on by default

**C30** - `GET /usage/accounts/:id` answers `200` for a provider and `404` for an unknown id (Surface)
Proof: run server | ✓ C30 answers one account or 404

**C31** - With a token configured, the three routes without it answer `401` (Surface)
Proof: run server | ✓ C31 refuses a caller without the token

### S4 - The other providers by key

**C32** - Moonshot, Kimi coding, OpenCode Go, Ollama Cloud and OrcaRouter: each stored body gives the numbers of its DSH reader (AC 29)
Proof: run usage | ✓ C32 reads the five other providers

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `GET /usage/accounts` statuses (2) | `200` C29 · `401` C31 | - |
| `GET /usage/accounts/:id` statuses (3) | `200` C30 · `401` C31 · `404` C30 | - |
| `GET /ai/cost` statuses (3) | `200` C43 · `400` C43 · `401` C43 | - |
| `GET /ai/cost/days` statuses (3) | `200` C3 · `400` C5 · `401` C31 | - |
| statuses of an account, door 2 (8) | `ok` C26 · `unsupported` C21 · `unauthorized` C26 · `rate-limited` C26 · `timeout` C14 · `blocked` C26 · `unreadable` C25 · `unavailable` C13 | - |
| one-way doors (6) | door 1 C11 · door 2 C26 · door 3 C2 · door 4 C29 · door 5 C10 · door 6 C33 |
| screens that move (2) | summary C36 · attribution C39 | - |
| parts of the plugin (3) | shared C34 · backend C34 · ui C34 | - |
| cached tokens, AC 1 (3 examples) | hit only C1 · hit and miss C1 · none C1 | - |
| refused paths, AC 11 (4) | `//other.host/x` C12 · `/\other.host` C12 · `https://other.host` C12 · no slash C12 | - |
| readers (8) | Z.ai C22 · DeepSeek C23 · OpenRouter C24 · Moonshot C32 · Kimi C32 · OpenCode Go C32 · Ollama C32 · OrcaRouter C32 | - |
| stored shape (1) | `CostRow` C2 | - |

## Swept

- validation: C5, C12, C14
- failure modes: C6, C19
- idempotency: C2
- authorization: C31
- concurrency: C16, C17
- data lifecycle: C3, C8
- dependency failure: C13, C14, C20, C28
- state transitions: C18, C19
- observability: C6, C15

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** nothing built yet
- **Abandoned:** none
