# AGENTS.md - usage

`@decaf-ts/harness-usage`: what the AI calls cost and what is left at each provider (v2 plugin, id `usage`,
on by default).

## Boundaries

- `src/shared/` holds the types both sides use (`UsageAccount`, the bundle contracts).
- `src/backend/` holds the bundle, `UsageAccountsService`, its controller and one reader by provider
  (`readers/`). The package entry exports only the bundle: it imports the rest on a server, so that a host
  without one never loads Nest.
- `src/ui/` holds the screens and their host (`components/`); it never imports `../backend`. `screens` draws the tabs
  Overview, Conversations, Agents, Budgets and Statement and the window that changes a limit; `attribution` and `summary`
  only draw. The settings section `usage` (`sections` of `plugin.ts`, layout `layout/SettingsLayoutModel.ts`) draws the same
  screens as the page `/usage`; the layout passes `routed: true` and only the path `/usage` reads and writes the address
  (helpers/`address.ts`), the settings keep the open tab in memory.
- The names of projects, tasks and agents come from core `GET /ai/cost/names` (`CostReportService`); the reports of the
  tabs from `HarnessCostClient` (`transport/cost-client.ts`: `sessions`, `agents`, `statement`, `page` with a `sessionId`);
  budgets and alerts from `HarnessUiApi.budgets`/`updateBudget`/`changes`; provider accounts through
  `UsageAccountTransport` (`transport/account.client.ts`, `USAGE_ACCOUNT_TRANSPORT` root factory) whose `accounts()`
  reads `GET /usage/accounts`.
- `plugin.ts` listens to the budget notices of `DcfHarnessNoticesService` while the plugin is on and shows one toast per
  alert (`warn` for `warning`, `error` for `hard-stop`) with the texts `harness.ai.usage.alert.*`; when the plugin goes off
  with `/usage` open it leaves for Home.
- `src/ui/components/account/` (`ngx-decaf-harness-usage-account`) and its `@panel` in `src/ui/panels.ts` give the
  session info box its Account group (`workspace.info.group`), for the provider of the conversation: plan, balance or
  quotas with their renewal and age, from `GET /usage/accounts/:id` and never with `refresh`. Known quota names
  (`week`, `window`, `quota`) are translated; a long quota or model name is cut before the number.
- The saved calls and `/ai/cost` belong to core and answer with this plugin off.

## Rules

- This plugin never holds a key: it asks through `accounts()` and `queryAccount()` of the service
  `harness-providers`, typed by a local interface, with no import between the packages.
- A CLI that is on is an account too (`kind: "cli"`): the service `harness-cli` of the same plugin gives it, typed by a
  local interface; it lists none while the providers plugin is off.
- A reader is chosen by the whole host, never by how it ends: a resembling host must get no request.
- A number a reader needs and cannot find makes the account `unreadable`, never a balance of zero.
- A new provider: its reader in `readers/`, its entry in `READERS`, its test with a body written by hand
  (never copied from a real account) and its row in the README.
