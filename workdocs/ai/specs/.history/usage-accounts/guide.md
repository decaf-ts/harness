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

Two commits: the pure move with `git mv`, then the rewrite to the pattern. The owner asked for the pattern now, to have no round of
repair later ("fazer tudo direito"); new functions are not part of it.

| Today | After | Selector |
| --- | --- | --- |
| `HarnessUsagePage` | `DcfHarnessUsageSummaryComponent` | `ngx-decaf-harness-usage-summary` |
| `HarnessCostAttributionPage` | `DcfHarnessUsageAttributionComponent` | `ngx-decaf-harness-usage-attribution` |
| - | `DcfHarnessUsageScreensComponent`, the host | `ngx-decaf-harness-usage-screens` |

No alias of the old names: `export { HarnessUsagePage as HarnessUsageComponent }` goes too. The bundle names the component of the page:
change it, and the tests that read it.

What is out of the pattern today, to correct in the rewrite (read `harness-ui-components` and `decaf-code-smells` first):

| Found | Correct to |
| --- | --- |
| `h1` in both screens with the same text | no title in the two; `UsagePageModel` draws it in `top` with `ngx-decaf-card-title`, and the tab draws none |
| `article`, `section` and `header` styled as cards, `h2` as titles | `ngx-decaf-card`, `ngx-decaf-card-title` |
| `p` with `role="alert"`, loading and empty as text | `ngx-decaf-alert`, `ngx-decaf-loading` or spinner, `ngx-decaf-empty-state` |
| buttons with `[unstyled]="true"` and their own classes | `ngx-decaf-button` with its own look |
| `theme.ts` with 57 pairs of `gray-*` and `dark:` and free sizes (`text-[12.5px]`, `px-[18px]`, `p-[13px]`) | `var(--dcf-harness-*)` tokens and the Tailwind scale, one theme for each component |
| classes joined in the template (`theme.tile + ' p-[13px] px-[15px]'`) | a slot of the theme |
| `:host { height: 100%; overflow: auto }` of the attribution | gone: it would make a scroll inside the settings |
| row of views made of `span`, with `tabindex` and no action | gone (criterion 44) |
| guardrails drawn with default values when only the budget is given | drawn only with their own data (criterion 44) |
| two charts in `svg`, with points and bars computed by hand | the Apex charts of the library, below |
| totals, chart and export computed in a component of 862 lines | pure functions in `src/ui/helpers/`, tested alone |

The two `table` stay native if `ngx-decaf-table` cannot take plain rows (it is fed by a repository): check it, and write the reason in the
README.  Keep every
`data-testid`: the present specs find the parts by it. The mark, the texts and the numbers do not change.

- `src/ui/plugin.ts` has `UsagePlugin extends HarnessPlugin` with `id`, `texts` and one panel; `src/ui/shell.ts` exports it. No `settings`
  and no `layout`: it has no section of its own. The wiring table is in `harness-ui-components`. Then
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
- The charts (owner, 2026-12-23: "bota apex") come from `@decaf-ts/for-angular/charts`; `apexcharts` is already a dependency of the harness:

```html
<ngx-decaf-apex-line-chart [data]="days()" [config]="{ xField: 'label', yField: 'cost' }" />
<ngx-decaf-apex-bar-chart [data]="byProject()" [config]="{ xField: 'label', yField: 'cost', seriesField: 'project', stack: true, legend: true }" />
```

  Read `src/charts/components/apex/apex-chart/README.md` of the library first. The rows are the ones `dailySeries`, `stackedDays` and
  `stackedProjects` give today; the scaling to a 640 by 200 box and the paths go away. Traps: the colours come from the tokens of the
  library; the budget line has no option of its own, so with a budget it is a second series by `seriesField`; rows of two currencies never
  go in one chart; add `assets/theme/overrides/apexcharts.scss` of the library to the styles in `src/frontend/angular.json`, which does not
  have it; the entry `charts` also loads `echarts`, so it stays behind the dynamic `import()` of the tab and of the route; in jsdom, stub
  `HTMLCanvasElement.prototype.getContext`.
- The host: `src/ui/components/screens/`, the only new component of the plugin. The two screens take their rows by input and nobody gives
  them any in the present application. It reads the rows once, with the client of `src/ui/harness/ai/cost-client.ts`, and draws the two
  one under the other, passing `rows`, `error` and, to the summary, `loading`. `budget`, `providerLimits` and `guardrails` stay empty.
  No title, button or card of its own. The tab and the page draw this same component; only the page adds the title.
- The tab: `plugins/providers/src/ui/slots.ts` declares `settings.providers.tab`, registered in `start()` of `ProvidersPlugin`, as
  `plugins/workspaces/src/ui/slots.ts` does; the usage plugin asks for it in `src/ui/panels.ts` with `@panel` and a dynamic `import()`.
  The entry is given with `injector: null` while its plugin is off: then draw no tab.
- The tabs: a new layout model in `plugins/providers/src/ui/layout/`, given by `ProvidersPlugin.layout`, whose `main` is a component over
  `DcfHarnessSettingsTabsComponent` (`plugins/core/src/ui/components/settings/tabs`, read its README). The first tab draws
  `ProvidersLayoutModel` in a renderer, with no change in it. Every panel stays mounted there, so the usage one is created only at its first
  visit, or opening Provedores would read the costs. With only one tab, draw no tab list. The spec `claude-cli-provider` adds "CLIs" here.
- The page: route `usage` in `src/frontend/src/app/AppRoutes.ts` with `pages/usage/UsagePageModel.ts`, copied from the shape of
  `pages/workspace/WorkspacePageModel.ts`, which mounts the host with `@uislot`. `tests/unit/structure/plugin-list.test.ts` stops the
  application from naming a plugin: add one exception there for this import, as `WORKSPACES_CONTRACT` is, and no wider.
- The guard of the page uses `isPluginActive("usage")` (`src/ui/harness/right-panel/harness-right-panel/plugin-activity.ts:41`). It answers
  `true` while the list of plugins is not known, so on a reload a plugin that is off would open the page: wait for the first list
  (`src/frontend/src/app/plugins/plugin-activity.provider.ts`). `workspace-entry.guard.ts` is an example of a guard. Turned off with the page
  open, the page leaves too.
- The page draws only the usage: `page: { fullscreen: true, card: "blank" }` as the others, `top` title and `main` host. The tab is drawn by
  the settings page, which has the menu and its own title. Nothing of one is imported by the other.
- The API of the plugin is under `/usage/accounts` and the page is `/usage`: check that a reload of the page in the built server gives the
  application, and that `/usage/accounts` still gives JSON.
- `GET /ai/cost` with `from` and `to` reads the saved rows, so it needs S1. Until then the screens show what is in memory.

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
