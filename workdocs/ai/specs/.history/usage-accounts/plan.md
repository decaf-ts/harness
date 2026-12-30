# Usage history and the balance of the providers

**Approved**: 2026-12-23 - user: "Eu aprovo as duas specs e você já pode entrar no modo de orquestração"

## Problem

Nobody can see how much is left at an AI provider, and what was spent is lost on every restart. The harness keeps up to
10,000 calls in memory (`src/backend/core/cost/CostService.ts`), and no part of it asks a provider for its balance. The
cost it shows is also wrong for a provider that reports cached tokens: `updateUsage`
(`src/backend/core/llm/LlmService.ts`) counts them inside the prompt and again apart.

When this ships, the API answers how much is left in each registered provider, by balance or by 5-hour and weekly quota,
and the tokens and cost of each day after any number of restarts. All of it is in one plugin, `usage`, which replaces `cost` and
has the folders every plugin of the harness has; the two screens that exist move into it, rewritten to the component rules of the repository with the same data, and open in a tab of the providers settings and at `/usage`.

## Skills

- `harness-plugin` (`workdocs/ai/skills`): folders of the usage plugin, models, registration, persistence rules.
- `harness-settings` (`workdocs/ai/skills`): the tab in the providers section; it has no form, so no settings model.
- `decaf-angular-pages` and `decaf-angular-route-access` (`workdocs/ai/skills`): the route `/usage` and its guard.
- `harness-ui-components` (`workdocs/ai/skills`): folder, names, library parts and wiring of the `ui` that moves; binding for S0.
- `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling` and `decaf-code-smells` (`workdocs/ai/skills`): structure and style of the components.
- `accessibility-audit` (global): the two screens after the move.
- `decaf-angular-testing` (`workdocs/ai/skills`): the specs that move with it.
- `typescript` (global): the contract shared by two plugins.
- `security-check` (global): the request that carries the key.
- `skt-code-documenter` (global): JSDoc of the new services.

## Shape

It reuses the credential resolution and the egress policy of `connection-test.ts`, `CostRow`, `ModelService` and the event
the loop already appends. The parsers and the failure-safe cache come from the owner's DSH
(`tools/usage/host/accounts/adapters/`, `providers/subscriptions/providers/pool-usage.ts`).

1. `GET /usage/accounts` -> `UsageAccountsController` (new, `plugins/usage/src/backend`)
2. `UsageAccountsService` (new) - joins the accounts and picks a reader by host
3. `ProvidersService.queryAccount` (new, providers plugin) - checks the path, adds the key, keeps the cache (door 1)
4. provider - one request to the address the user registered
5. reader (new) - turns the body into balance or windows; `UsageAccountsService` adds the alert
6. `CostService.record` (exists) - saves the `CostRow` (door 3), read by `GET /ai/cost/days`

```mermaid
sequenceDiagram
    participant C as client
    participant A as UsageAccountsController
    participant U as UsageAccountsService
    participant P as ProvidersService
    participant V as provider
    participant R as reader
    C->>A: 1. GET /usage/accounts
    A->>U: 2. list accounts
    U->>P: 3. queryAccount(id, path)
    P->>V: 4. GET with the key
    V-->>P: body
    P-->>U: body, never the key
    U->>R: 5. read the body
    R-->>C: balance or windows
    participant K as CostService.record
    C->>K: 6. every finished call is saved
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | existing term: `inputTokens` of an `openai-completions` answer meant "the whole prompt", now means "what was neither read from nor written to the cache"; `usageTokens`, `pressureFromUsage` and `computeCost` add the parts today and become right |
| domain | new term: `UsageAccount` - one registered provider with its balance or quota, lives in the usage plugin |
| plugins | `plugins/cost` becomes `plugins/usage`: `src/shared`, `src/backend` and `src/ui`; it enters `DEFAULT_ENABLED_PLUGINS` (door 4) |
| screens | `src/ui/harness/usage` moves to `plugins/usage/src/ui/components/`, with the names of `harness-ui-components`; nobody else uses the old ones |
| providers screen | the section gets tabs: "Por chave", as it is today, and the ones other plugins put in the slot of door 7; the providers plugin names none of them |
| names that stay | service `harness-cost`, table `harness_cost_rows` and routes `/ai/cost`: they are of the core, and the budget and the workflow use them |
| budget | its code is not touched, but the cost it reads becomes lower for providers that report cached tokens, because they were counted twice: `CostService.rows()` and `totals()` keep answering what is in memory |
| stored data | `harness_cost_rows` starts to be written; nothing exists there, so nothing is migrated |

```mermaid
erDiagram
    SessionEvent ||--o| CostRow : "same id"
    CustomProvider ||--o{ CostRow : "provider id, no constraint"
```

New: rows of `CostRow`. One-way constraint: the id of a row that comes from a session is the id of its event (door 3).

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /usage/accounts` | `refresh=1` optional | `{ accounts: UsageAccount[] }` | `200`, `401` | same guard as `/providers` |
| `GET /usage/accounts/:id` | `refresh=1` optional | `UsageAccount` | `200`, `401`, `404` | same guard as `/providers` |
| `GET /ai/cost` | `from`, `to` (new, optional), `sessionId` | `CostRow[]` | `200`, `400`, `401` | same guard as today |
| `GET /ai/cost/days` | `from`, `to` (`YYYY-MM-DD`), `provider` optional | `{ days: CostDay[] }` | `200`, `400`, `401` | same guard as `/ai/cost` |

```ts
interface UsageAccount { id: string; label: string; kind: "key" | "cli"; status: AccountStatus; reason?: string; plan?: string;
  balance?: { remaining: number; total?: number; used?: number; granted?: number; toppedUp?: number; currency: string };
  windows?: { kind: string; usedPercent: number; remainingPercent: number; resetsAt: string | null }[];
  alert: "normal" | "warning" | "critical"; fetchedAt?: number; stale: boolean }
interface CostDay { day: string; calls: number; callsWithoutPrice: number; inputTokens: number; outputTokens: number;
  cacheReadTokens: number; cacheWriteTokens: number; cost: Record<string, number> }
```

`kind: "cli"` is only reserved here: the spec `claude-cli-provider` fills it.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. How another plugin asks a provider | `accounts(): Promise<ProviderAccount[]>` and `queryAccount(id: string, query: { path: string; auth?: "bearer" \| "raw"; refresh?: boolean }): Promise<AccountAnswer>` in `ProvidersService` | handing the key to the cost plugin: every reader would become a place that can leak it |
| 2. Statuses of an account | `"ok" \| "unsupported" \| "unauthorized" \| "rate-limited" \| "timeout" \| "blocked" \| "unreadable" \| "unavailable"` | passing the message of the provider: it can carry data of the account |
| 3. Id of a saved call | `CostRow.id = SessionEvent.id` for a call of a session; a random id otherwise | a random id always, as today: replaying the log would count twice |
| 4. The usage plugin is on by default | `"@decaf-ts/harness-usage"` in `DEFAULT_ENABLED_PLUGINS` | leaving it off: owner, "ligado por padrao" |
| 7. Place of a tab in the providers settings | slot `settings.providers.tab`, declared by the providers plugin with `registerPanelSlots`; the usage plugin asks for it with `@panel` | the providers plugin importing the usage one: neither could be off alone |
| 6. Name of the plugin | package `@decaf-ts/harness-usage`, id `usage`, folder `plugins/usage` | keeping `cost`: owner, 2026-12-23, "sera o novo nome" |
| 5. Day of a call | the local day of the server | UTC: the total of "today" would change at 21:00 for the owner |

- Nothing else in this change is hard to reverse

## Criteria

### S0: The plugin is `usage` (P1, built first)

The package moves, and its two screens get the place where they open.

**Acceptance Criteria**

30. The plugin SHALL be the package `@decaf-ts/harness-usage`, with id `usage`, in `plugins/usage`, and no code, test, script or guide in use SHALL name the old package or folder
31. The plugin SHALL have `src/shared`, `src/backend` and `src/ui`, with the entries `.`, `./shared`, `./backend` and `./ui`, and only `index.ts` at the root of `src`
32. The two screens, their theme, their texts and their specs SHALL be in `plugins/usage/src/ui`, and `src/ui/harness/usage` SHALL not exist
33. The two screens SHALL show the same numbers, charts, tables and exports as before, for the same rows
42. Every component SHALL follow the skill `harness-ui-components`: folder `components/<name>/` with its six files, class `DcfHarnessUsage<Name>Component`, selector `ngx-decaf-harness-usage-<name>`, its own `theme.ts`, and no `harness`, `usage` or `page` in a file name
43. Titles, cards, buttons, progress, empty, loading and error SHALL be library components, with the colours of the harness tokens; a native element SHALL stay only where the library has no part for it, and the README of the component SHALL say which
46. The two charts SHALL be the Apex ones of the library: spend by day in `ngx-decaf-apex-line-chart`, and spend by day and project, stacked, in `ngx-decaf-apex-bar-chart`; no `svg` SHALL be drawn by hand
44. WHEN a screen has no data for a part (budget, limits of the provider, guardrails) THEN that part SHALL not be drawn; the row of views that open nothing SHALL be gone
34. IF the configuration still names `@decaf-ts/harness-cost` THEN the server SHALL start, with the usage plugin on
35. The page and the two widgets of the plugin SHALL keep their ids in `GET /plugins/ui-contributions`
36. WHEN the user opens the tab "Uso" of Settings, Provedores, or the address `/usage`, THEN the same content SHALL be drawn in both: the attribution screen and, under it, the summary screen with the saved calls of the last 92 days
37. WHILE the calls are being read, the summary screen SHALL say so; IF the reading fails THEN both SHALL show the error, with the means they already have
38. WHILE the usage plugin is off, the tab SHALL not be there, `/usage` SHALL lead to the home page, and nothing SHALL be read
40. The tab "Por chave" SHALL be the first and the one open, with the providers as they are today, and what was typed in it SHALL still be there after a visit to another tab
41. WHEN `/usage` is opened by its address or reloaded THEN it SHALL draw a page with only the usage: its title and the content, with no menu, tab or part of the settings
45. WHEN the content is in the tab THEN it SHALL be inside the settings page, with its menu and tabs, and SHALL not repeat the title; each page SHALL have one `h1`
39. WHEN `GET /ai/cost` is called with `from` and `to` THEN the system SHALL answer the saved calls of those days; without them, the answer SHALL stay as today

### S1: The history survives a restart (P1)

Each call is saved once, with the right tokens, and read by day.

**Acceptance Criteria**

1. WHEN an `openai-completions` answer reports `prompt_tokens: 1000` and `prompt_cache_hit_tokens: 800` THEN the system SHALL record `inputTokens` 200 and `cacheReadTokens` 800
   - with `prompt_cache_miss_tokens: 200` as well → `cacheWriteTokens` stays absent; without cache fields → `inputTokens` 1000
2. WHEN a session appends an `assistant/message` with usage THEN the system SHALL save one `CostRow` with the id of that event
   - the same event delivered twice → one row
3. WHEN the server restarts THEN `GET /ai/cost/days` SHALL answer the same totals as before
4. WHEN `GET /ai/cost/days?from=2026-12-01&to=2026-12-31` is called THEN each day with calls SHALL have its tokens of the four kinds, its number of calls, one cost per currency and the number of calls without a known price
5. IF `from` or `to` is not a real date, or `from` is after `to`, THEN the system SHALL answer `400`
6. IF saving a row fails THEN the turn SHALL end normally and the failure SHALL be in `errorsSeen()`
7. The system SHALL NOT expose a generated route for `CostRow`
8. The answers of `GET /ai/budget` SHALL stay the same after a restart as they are today: only what is in memory counts
9. WHILE the usage plugin is off, `GET /ai/cost/days` SHALL keep answering

### S2: Asking a provider without handing the key (P1)

**Acceptance Criteria**

10. WHEN `queryAccount` is called THEN the request SHALL be a `GET` to the origin of the registered address, with the key as `Authorization: Bearer <key>`, or as the bare key when `auth` is `raw`
11. IF the path does not start with `/`, or the final URL has another origin, THEN the system SHALL refuse it before reading the key
    - `//other.host/x` → refused; `/\other.host` → refused; `https://other.host` → refused
12. IF the provider answers a redirect THEN the system SHALL not follow it and the status SHALL be `unavailable`
13. IF the answer takes more than 15 s or has more than 1 MiB THEN the status SHALL be `timeout` or `unreadable`
14. The system SHALL never put in an answer, error or log line the key or a request header
15. IF the provider changed address or key while the request was starting THEN the system SHALL refuse the request
16. WHEN two callers ask for the same account at the same time THEN one request SHALL be sent
17. WHEN an answer is less than 5 minutes old THEN it SHALL be reused, unless `refresh` is asked
18. IF a request fails after a good answer THEN the last good answer SHALL be given with `stale: true` and its own `fetchedAt`
19. IF the provider answers `429` with `retry-after: 120` THEN no request SHALL be sent to it for 120 s, `refresh` included

### S3: Balance and quota in the API (P1)

**Acceptance Criteria**

20. WHEN `GET /usage/accounts` is called THEN it SHALL list every enabled `CustomProvider`, also one without a reader, with status `unsupported` and no request sent
21. WHEN a provider at `api.z.ai` answers its plan THEN the account SHALL have the 5-hour and weekly windows, with used and remaining percentage, reset and plan
22. WHEN a provider at `api.deepseek.com` answers THEN the account SHALL have total, granted and topped-up balance and the currency
23. WHEN a provider at `openrouter.ai` answers THEN the account SHALL have total, used and remaining credit in USD
24. IF a number the reader needs is missing THEN the status SHALL be `unreadable`, never a balance of 0
25. IF the provider answers `401` or `403` THEN the status SHALL be `unauthorized`; `429` → `rate-limited`
26. The alert SHALL be `critical` at 5% left or less, `warning` at 20% or less and `normal` above; for a balance, 5 and 20 CNY, and 1 and 5 in any other currency
27. WHILE the providers plugin is off, `GET /usage/accounts` SHALL answer `{ "accounts": [] }`
28. WHEN the harness starts with no plugin option THEN `GET /usage/accounts` SHALL answer `200`

### S4: The other providers by key (P2)

**Acceptance Criteria**

29. WHERE the address is of Moonshot, Kimi coding, OpenCode Go, Ollama Cloud or OrcaRouter, the account SHALL have the balance or the windows that its DSH reader gives for the same body

## Out of scope

| Excluded | Why |
| --- | --- |
| New screens, and the balance and quota on a screen | owner, 2026-12-23: "não precisa criar nada novo para UI"; the present ones move, in the right pattern |
| A section of its own in Settings, and an entry in the menu | owner, 2026-12-23: a tab in Provedores and the route `/usage` |
| Budget | owner: it is a feature of the harness, not of this work |
| Claude and any other CLI | spec `claude-cli-provider` |
| Sign in with a subscription | owner: not ported |
| MiniMax | its quota is on another host than its API, which criterion 11 refuses |
| New API, Sub2API and the general reader | they have no fixed host, so the reader would be a guess with the key in it |
| CSV and JSON export | the existing cost screen exports in the browser |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Days before this ships | not rebuilt from the session log | their tokens carry the double count | n |
| Provider set by environment | not listed | it has no row; the key is not in the store | n |
| Unknown price | shown as calls without price, cost not added | a zero would look like a free call | n |

**Open questions:**

1. Does a normal OpenRouter key read `/api/v1/credits`, or only a management key? Settled by the first real call of the owner. (open)

## Differences from the source

None - no screen is drawn

## Sources

- `guide.md`, in this folder - where each piece goes, what to copy and the traps; it adds no obligation
- `workdocs/ai/analisys/ANALYSIS-23-12-2026-usage-accounts-from-dsh.md` - sections 2, 4, 5.1, 5.3 and 5.5
- owner's DSH, `tools/usage/host/accounts/adapters/` - the body each provider answers
- ticket "Cached tokens of an openai-completions answer are counted twice", on the branch `feat/provider-api-formats`
