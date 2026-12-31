# @decaf-ts/harness-usage

Usage and cost surface for the decaf harness. The plugin adds the Usage & Cost
page and the widget descriptors that break token usage and spend down by model
and by agent.

## What it does

The page turns the harness usage data into a readable cost view. It contributes
the screen and the widget registry entries; token metering, persistence, and
budget configuration live in harness core, so usage data stays queryable when
the plugin is disabled.

## Accounts

`GET /usage/accounts` lists what is left at every provider and CLI that is on, and `GET /usage/accounts/:id` one of
them (`404` for an unknown id). `?refresh=1` asks the providers again. Both use the same token as `/providers`,
and no answer carries a key: the providers plugin makes the request and keeps each answer for five minutes.

```json
{ "accounts": [{ "id": "zai", "label": "Z.ai", "kind": "key", "status": "ok", "plan": "pro",
  "windows": [{ "kind": "5h", "usedPercent": 40, "remainingPercent": 60, "resetsAt": null }],
  "alert": "normal", "fetchedAt": 1766448000000, "stale": false }] }
```

| Host of the provider | What is read |
| --- | --- |
| `api.z.ai`, `open.bigmodel.cn`, `api.kimi.com`, `opencode.ai`, `ollama.com` | quota windows and plan |
| `api.deepseek.com`, `openrouter.ai`, `api.moonshot.cn`, `api.moonshot.ai`, `api.orcarouter.ai` | balance |

Any other host is `unsupported` and receives no request. `alert` is `critical` with 5% left or less and `warning`
with 20% or less; for a balance, 5 and 20 CNY, or 1 and 5 in another currency. While the providers plugin is off
the list is empty.

A CLI that is on (a program installed on the computer, `/cli` routes of the providers plugin) is in the same
list, with `"kind": "cli"` and the id of its provider (`<cli>-cli`):

```json
{ "id": "claude-cli", "label": "Claude Code", "kind": "cli", "status": "ok", "plan": "max",
  "windows": [{ "kind": "5h", "usedPercent": 40, "remainingPercent": 60, "resetsAt": null },
    { "kind": "week", "model": "Opus", "usedPercent": 10, "remainingPercent": 90, "resetsAt": null }],
  "alert": "normal", "fetchedAt": 1766448000000, "stale": false }
```

Its program gives the quota: no address of a provider is called. A window of one model has `model`. A CLI
that is not installed is `unavailable`, one that is signed out is `unauthorized`.

## Budget alerts

While the plugin is on, its `start()` listens to the notices of the tab (`DcfHarnessNoticesService.onNotice`) for
`type: "budget"` and shows one toast per alert, stopped when the plugin goes off: `getNgxToast().warn(text)` for
`warning` and `getNgxToast().error(text)` for `hard-stop`. The text comes from `harness.ai.usage.alert.warning`,
`harness.ai.usage.alert.reached` or `harness.ai.usage.alert.asks` (when the layer asks with `onCap: "ask"`), with
`{name}` being the project name or `harness.ai.usage.alert.company` ("All projects"). Limits, alerts and
`GET /ai/budgets` live in core, so they stay when the plugin is off; only the toast goes away.

## The page and the limits

The Usage page and the usage section of the settings draw the same screen with the tabs **Overview**, **Conversations**,
**Agents**, **Budgets** and **Statement** (the full map is in `src/ui/components/screens/README.md`). An alert over the tabs
names the worst limit at alert or reached and opens Budgets. Overview reads the calls of the
chosen period (7, 14, 30 or 92 days), the first page of calls, the names of the projects, tasks and agents from core
`GET /ai/cost/names`, the budgets of `GET /ai/budgets` and the accounts of `GET /usage/accounts` together; it shows the
tiles (the savings tile shows the money the cache saved and the share of the prompt that came from it), the charts with
the budget line, the tree by project, task and agent, the budget card with Edit, the provider limits with balances and
the calls table by names. Conversations reads `GET /ai/cost/sessions?from&to&page&limit&projectId` when its tab is opened
the first time and again with the period or project; the title button opens the calls of the conversation
(`GET /ai/cost/page?...&sessionId=`) under the table, the open link goes to its workspace, and a deleted conversation
keeps its line with no link. Agents reads `GET /ai/cost/agents?from&to`: calls, tokens, cost, finished tasks, cost of each
finished task, tries again and what trying again cost, with the monthly limit of each agent as a bar. Budgets shows
every limit of the installation or of a project (monthly cap, day, task, run, ask above, alert, at limit, cheaper model,
provider and agent caps), the projects with a limit at alert first, the changes of `GET /changes` by page, and the
"Change" window (`PUT /ai/budget` with only the changed fields, `null` for an emptied field, currency together with
limit, and caps whole when changed). Statement reads `GET /ai/cost/statement?month=YYYY-MM` for the chosen month (the
present one and the eleven before): one line for each project and currency, named with its billing code, the calls of no
project last, the calls with no known price counted in a note under the table, and a total row for each currency. The
address of `/usage` keeps the open tab and project (`?view=statement` included); in the settings the open tab stays in
memory. When the plugin is off the page leads Home; the limits and `/ai/cost` stay in core. The report endpoints
(`/ai/cost/names`, `/ai/cost/sessions`, `/ai/cost/agents`, `/ai/cost/statement`, `/ai/cost/estimate`, `/ai/cost/page?sessionId=`)
live in core `CostReportService` and `CostService`, and the `attempt` of a task try reaches each saved call through
`AgenticRunService` and the agent loop. The composer footer and the card drawer of a task read `/ai/cost/estimate` for
what the next message or the rest of the task may cost.

### The columns of the files

Export CSV and Export JSON write every call of the chosen period, with the project name, its billing code and the try of
each call. The CSV header, in order: `id`, `createdAt`, `projectId`, `taskId`, `agentId`, `runId`, `sessionId`, `stepId`,
`provider`, `model`, `inputTokens`, `outputTokens`, `cacheReadTokens`, `cacheWriteTokens`, `totalCost`, `currency`,
`projectName`, `billingCode`, `attempt`. `projectName` and `billingCode` come from `GET /ai/cost/names` of that range
(empty when the project has no row); `attempt` is the try of the call, `1` when absent. The JSON file has the same fields
on each row, with `exportedAt` and the totals by currency. While Statement is open the same buttons write the statement of
its month instead, named `harness-statement-<YYYY-MM>.csv` or `.json`: the CSV has `month`, `project`, `billingCode`,
`currency`, `calls`, `inputTokens`, `outputTokens`, `cost`, `callsWithoutPrice`, one line for each line of the statement
and no totals; the JSON is the statement answer. Every CSV cell is neutralized when a spreadsheet would run it (an
apostrophe in front of a value starting with `=`, `+`, `-`, `@`, tab or carriage return) and quoted as RFC 4180 says.

## What it contributes

- **Usage & Cost page** at `/usage` — the tabs Overview, Conversations, Agents, Budgets and Statement: token usage and spend across
  models, projects, tasks and agents, the conversations and their calls, the cost of each agent and each finished task,
  the budget and its guardrails, provider limits, the window that changes every limit and the statement of a month with
  its export.
- **Usage section** of the settings (`/settings/usage`, key `usage`, group `data`) — the same screens as the page,
  in the settings menu.
- **Usage widget** `usage.by-model` — cost and token totals grouped by provider
  model.
- **Usage widget** `usage.by-agent` — cost and token totals grouped by agent or
  persona.
- **Account group** of the session info box (slot `workspace.info.group`) — what is left at the provider of the
  conversation, read from `GET /usage/accounts/:id` with no `refresh`: plan, balance or quotas with their renewal and
  age. Known quota names (`week`, `window`, `quota`) are translated; a long label is cut before the number.
- **View Usage** of the orchestration page (slot `orchestration.view`, panel `usage.orchestration`, order 40) — the
  same screens component as a view: what one orchestration spent, by task, by agent and by model, read from
  `GET /board/usage?sessionId=` (`HarnessUiApi.boardUsage`) with the cost of each finished task; with no orchestration
  open it reads nothing and says `harness.ai.usage.orchestration.empty`.

The client collects these open `usageWidget` contributions through
`byKind.usageWidget` and renders them on the same screen. The live
`GET /plugins/:id/detail` catalogue lists the exact contribution ids this
package registers at runtime; this README covers intent and usage.

## Configuration

The plugin reads no environment variables. Budget and model configuration are
served by the harness settings/usage surfaces in core.

## Enable and disable

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest. Build it, then allowlist it at boot:

```bash
# from harness/
npm run build
npm run build:plugins

# boot every built plugin from compiled source in place
npm run mmpm

# or boot the web server with only this plugin allowlisted
PLUGINS__ENABLED__0=@decaf-ts/harness-usage node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/usage` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. Disabling the plugin
removes the page, its widgets and `/usage/accounts`; metered usage stays in core. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- A server boot with the token-meter/usage surfaces in core.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **The Usage & Cost page is missing** — the plugin is not enabled. Add its
  package name to `PLUGINS__ENABLED__N` and reboot, or enable it from Extensions.
- **Widgets are empty** — no token usage has been recorded yet, or the usage
  service is not wired into the running profile.
