# Implementation guide: usage history and provider balance

Written on 2026-12-23 at `e7e010fa`. The plan and the checks bind; this file only saves the reading. Line numbers drift: search
the name. `DSH` is `/home/demerson/development/saaskit/harness/dsh/src` (the owner's code: read, copy from it, never change it).

## Before the first line

1. The plan has the owner's approval on its `**Approved**` line. Without it, stop.
2. `feat/provider-api-formats` is merged (`5dbb4ba7`): `keyOfRow` is in `plugins/providers/src/backend/services/ProvidersService.ts:1793`.
3. `.specs` links to `workdocs/ai/specs`, so the scripts of `spec-lean` run from the root of the repository.
4. Read: `plugins/dummy` (the shape of a plugin), `plugins/providers/AGENTS.md`, `src/backend/core/AGENTS.md`.

## S0: the plugin is `usage`

Move first, in its own commit, so that the diff shows a move. Use `git mv`.

| From | To |
| --- | --- |
| `plugins/cost/` | `plugins/usage/` (package, `decaf.plugin.id`, README) |
| `src/contracts.ts` of the plugin | `src/shared/contracts.ts` |
| the bundle in its `src/index.ts` | `src/backend/bundle.ts`; `index.ts` only re-exports |
| `src/ui/harness/usage/harness-usage.page.*` | `src/ui/components/summary/summary.component.*` |
| `src/ui/harness/usage/harness-cost-attribution.page.*` | `src/ui/components/attribution/attribution.component.*` |
| `src/ui/harness/usage/theme.ts` | one `theme.ts` in each of the two folders, split by screen |
| the texts `harness.ai.usage.*` of `src/frontend/src/assets/i18n/` | `src/ui/i18n/en.json` and `pt.json`, same keys |

- The files take short names; `HarnessUsagePage`, `HarnessCostAttributionPage`, their selectors and inputs do not change. Improve
  nothing on the way: the owner asked for the move only.
- `src/ui/plugin.ts` has `UsagePlugin extends HarnessPlugin` with `id`, `texts` and `layout`, and a `@panel` with title and order, as
  `plugins/providers/src/ui/plugin.ts`; `src/ui/shell.ts` exports it. No `settings`: there is no form and no model. The wiring table is in
  `harness-ui-components`. Then
  `npm run plugin-list`, and add the package to the list in `tests/unit/structure/plugin-list.test.ts`.
- `src/ui/harness/ai/types.ts` and `cost-client.ts` stay: the board and the projects use them. The two screens import them from
  `@harness/ui`. Take the exports of the screens out of `src/ui/harness/public-api.ts:126-131`.
- `src/ui` never imports a plugin: `src/ui/harness/ai/i18n.spec.ts` uses `HarnessUsagePage`, so that part goes to a spec of the plugin.
- Other files that name them: `tests/unit/frontend/harness-ui/b3-standards.test.ts` (paths), `src/ui/harness/shell/harness-destinations.ts:86`
  (`plugins: ['harness-cost']`), `plugins/extensions-marketplace/src/catalog.ts:220`, `tests/unit/plugins/ai-bundles.test.ts`,
  `build:plugins` and the dependency in `package.json`, `package-lock.json` (by `npm install`), `README.md`, `workdocs/5-HowToUse.md`,
  `workdocs/user-guide/`. Find all with `git grep -nE "@decaf-ts/harness-cost|plugins/cost"`.
- **Do not replace the text `harness-cost` blindly**: `@service("harness-cost")` has the same name, stays, and is read in `src/backend`
  by the budget, the workflow and the studio.
- The section: `src/ui/layout/UsageLayoutModel.ts` extends `HarnessLayoutModel`, with `static readonly ownCard = true` and only `main`, which
  is one host component, `src/ui/components/screens/`. The host is the only new code of UI: the two screens take their rows by input and
  nobody gives them any in the present application. It reads the rows once, with the client of `src/ui/harness/ai/cost-client.ts`, and draws
  the two screens one under the other, passing `rows`, `error` and, to the summary, `loading`. `budget`, `providerLimits` and `guardrails`
  stay empty. No title, tab, button or card of its own.
- A service of the section is `providedIn: "root"` (skill `harness-settings`, section 2). The text for when the plugin is off is
  `settings.off.about.usage`, in `en` and `pt`.
- Take the `page` contribution out of the bundle, and `/usage` out of `src/ui/harness/shell/harness-destinations.ts` and of the tests that
  expect it. The application has no such route (`src/frontend/src/app/AppRoutes.ts`), and it does not get one.
- `GET /ai/cost` with `from` and `to` reads the saved rows, so it needs S1. Until then the section shows what is in memory.

## S1: history

| What | Where | What to do |
| --- | --- | --- |
| Double count | `src/backend/core/llm/LlmService.ts:882` `updateUsage` | see below |
| Id of a row | `src/backend/core/cost/CostService.ts` `ingest` | `ingest` passes no `id` today: pass `id: event.id` |
| Saving | same file, `record` | it is synchronous and must stay so: `BudgetService` and the workflow use its answer. Save after `push`, without waiting, and send a failure to `captureError`. Keep the pending saves, and wait for them when the service is disposed and before reading the days, or criterion 3 fails at random |
| Persistence | `src/backend/core/interaction/PermissionPresetService.ts:663` `buildPersistence` | the pattern of a core service that saves through `ModelService` on `fs` and `ram` |
| Hide the model | `plugins/files/src/backend/models/SessionQuotes.ts:19` | `@expose("never")` on `CostRow` |
| Route | `src/backend/server/controllers/cost.controller.ts` | add `@Get("cost/days")`; it stays in core, so it answers with the plugin off |
| Budget | `src/backend/server/services/BudgetService.ts:129` | reads `rows()` and `totals()`: do not fill the memory from the saved rows at start |

`updateUsage` today:

```ts
state.usage.inputTokens = toNumber(usage.prompt_tokens) ?? state.usage.inputTokens;
state.usage.cacheWriteTokens = toNumber(usage.prompt_cache_miss_tokens) ?? toNumber(usage.cache_creation_input_tokens) ?? ...
```

`prompt_tokens` is the whole prompt, and hit plus miss add up to it, so the miss is not a cache write. New rule: read = hit (or
`cache_read_input_tokens`, or `prompt_tokens_details.cached_tokens`), write = `cache_creation_input_tokens` only, input = prompt
minus read minus write, never under 0. `updateUsage` runs once per frame: compute from the frame, never from the saved state, or
a second frame subtracts twice. The other protocols have their own usage; Anthropic already sends the parts apart, so
do not subtract there.

Traps:

- The same event can arrive twice (replay). A create that fails because the id exists is not an error.
- `HARNESS__AI__COST=false` does not mount the service: the new route answers an empty list, as the others do.
- `priceKnown: false` rows have cost 0: count them in `callsWithoutPrice`, do not add them.
- Never add USD to CNY. `CostTotals` has one currency; the days have a `Record`.

## S2: `queryAccount`

Base: `requestListing`, `plugins/providers/src/backend/services/connection-test.ts:431` (address, egress policy, key, time limit, no redirect). Extract what
is common; do not write a second request with a key.

```ts
const { response } = await egressFetch(url, { method: "GET", headers, signal: controller.signal },
  { ...policy, maxRedirects: 0, ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}) });
```

Order, which is the security of this story: compose the URL, compare the origin, egress policy, read the key with `keyOfRow`,
request. Compare `new URL(path, origin).origin`, after refusing `//` and `/\`: checking only the text lets `/\host` pass.

- `requestListing` reads the body with `response.json()`, with no limit. Here read the stream and stop at 1 MiB.
- `retry-after` can be seconds or a date.
- Cache: copy `refresh` and `cooldownFor` of `DSH/providers/subscriptions/providers/pool-usage.ts`. It keeps one request in
  flight, the last good answer through many failures, and never lets `force` pass a waiting time. Leave out its routing part
  (`quotaFor`, `score`, urgency).
- Drop the cache of a provider when its address or key changes.
- After `dispose()` (plugin off) `accounts()` answers `[]`.

## S3 and S4: readers

In `plugins/usage/src/shared/`, the types of the plan. In `plugins/usage/src/backend/`: `index.ts`, `UsageAccountsService.ts`,
`UsageAccountsController.ts` and `readers/`. Load the backend with a dynamic import, as `plugins/providers/src/index.ts`
does. The service of the other plugin comes from `Service.get("harness-providers")`, typed by a local interface with the two
methods; no import between the packages. When it does not exist, answer `[]`.

A reader is `{ hosts, path, auth?, read(body): { balance? , windows?, plan? } | undefined }`; `undefined` means `unreadable`.

| Host | Path | Key | DSH file (`tools/usage/host/accounts/adapters/`) |
| --- | --- | --- | --- |
| `api.z.ai`, `open.bigmodel.cn` | `/api/monitor/usage/quota/limit` | raw | `zai.ts`, `parseTokenPlan` |
| `api.deepseek.com` | `/user/balance` | bearer | `deepseek.ts` |
| `openrouter.ai` | `/api/v1/credits` | bearer | `openrouter.ts` |
| `api.moonshot.cn`, `api.moonshot.ai` | `/v1/users/me/balance` | bearer | `moonshot.ts` |
| `api.kimi.com` | `/coding/v1/usages` | bearer | `kimi.ts` |
| `opencode.ai` | `/zen/go/v1/usage` | bearer | `opencode-go.ts` |
| `ollama.com` | `/api/usage` | bearer | `ollama.ts` |
| `api.orcarouter.ai` | `/v1/balance` | bearer | `orcarouter.ts` |

Traps of the DSH code, to correct in the copy:

- `deepseek`, `openrouter`, `moonshot` and `orcarouter` give `remaining: 0` when the number is missing: here it is `unreadable`.
- `deepseek` sends numbers as text, and may send CNY and USD together: it takes CNY first. Keep that.
- `zai`: `unit` 3 is `5h`, 6 is `week`; `{ success: false }` is `unreadable`. The windows of the other readers have free names.
- After a failure the DSH gives alert `warning`. Here a failure is a status, and the alert follows the last good numbers.
- Compare the host exactly, never with `endsWith`: `api.z.ai.other.host` must have no reader.

Alert limits: `computeAccountAlert` rule of `DSH/tools/usage/host/accounts/service.ts:306-326`. Its test
(`host/__tests__/accounts.test.ts:19-57`) is the start of C27.

Wiring: `"@decaf-ts/harness-usage"` in `DEFAULT_ENABLED_PLUGINS` (`src/backend/core/config.ts:286`) and in the texts that list the
defaults (same file, `AGENTS.md`); capability `controllers` in `plugins/usage/package.json`; `PARITY.md`.

## Tests

- Server: `tests/integration/server/providers-driver-support.ts` has `fakeProvider`, `startServer` and `cleanEnvironment`; the
  example is `providers-registration.test.ts`. The fake answers other paths than the ones here: extend it. The readers choose by
  host, and the fake is at `127.0.0.1`: test each reader with a stored body in `plugins/usage/tests/unit`.
- Restart on the same folder: `tests/integration/server/budget-persistence.test.ts`.
- Providers: `plugins/providers/tests/unit/support.ts` and `providers-credential-security.test.ts`.
- Bodies in tests are written by hand from the readers, never copied from a real account.

## Order

S0, then S1, S2, S3, S4. Each story is one commit or more, with its tests, under `DECAF-895`. S0 and S1 are useful alone.
