# @decaf-ts/harness-board-jira

Jira intake for the decaf harness board. The plugin adds a Jira board source and
registers the server-side provider that pulls Jira issues into board tasks.

## What it does

With the board enabled, this plugin contributes a **Jira** source chip. Pulling
from it searches Jira through `@decaf-ts/integrations/io/jira` and normalizes each
issue into a board task (external id, title, description, status, priority,
assignee). Jira description fields are flattened from Atlassian Document Format
to plain text. Disabling the plugin removes only the Jira intake; the local board
and the GitHub source are untouched.

## What it contributes

- **Board source** `jira` — a catalog entry for the board toolbar.
- **Server provider** `JiraBoardSourceProvider` — registered with the core
  board-source registry and disposed with the plugin.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

An unscoped pull uses the `io.jira` environment slice (the same settings as the
Jira integration). A project- or workspace-scoped pull uses the effective
integration binding instead:

| Scoped field | Meaning |
|:--|:--|
| `baseUrl` / `siteUrl` | Jira site. Must be `https` and must not target loopback, private, link-local, or cloud-metadata hosts. |
| `username` | Jira account for the token. |
| `jql` | Explicit JQL query. |
| `projectKey` / `projectKeys` | Project keys used to derive a `project = … order by updated DESC` clause. Keys are validated and escaped. |
| `fieldMap` | Paths of `title`, `description`, `priority` (`fields.summary` or `summary`), and field ids of `labels` and `sprint`. `sprint` enters as `sprint: <name>`. |
| `timeout` | Request timeout. |

The token comes from `scope.credential.binding.secretRef` (`secretRef:NAME` or
`${credential:NAME}`). The secret vault is read first (`exists(name)` then
`retrieve(name)`), and the environment is used when no vault or no such name
exists. Only provider-namespaced names are accepted: `JIRA_*`, `ATLASSIAN_*`, or
`HARNESS_JIRA_*`. The secret is never returned or logged. The settings routes
(`BoardSyncService`) store the key in the vault as `JIRA_BOARD_<8>`.

Each issue carries `externalStatus` (`fields.status.name`), `labels` (or the
field named by `fieldMap.labels`), `updatedAt`, and `externalUrl`
(`<baseUrl>/browse/<KEY>`). Intake reads pages of 100 by `nextPageToken`, up to
10 pages, and stops when a page has no token or its last ticket was updated
before `since` less 5 minutes. `check` runs one search with `maxResults: 1`;
`knows` recognizes `https://<binding host>/browse/<KEY-1>`; `pick` refuses
addresses of another host with "Not a Jira issue address" and searches
`key in (...)` for the addresses given.

## Readings, intervals and the log

Each enabled binding of `Jira` with `everyMinutes > 0` in its source settings
is read by the server at that interval while the board plugin is on; one
`SchedulerLease` per armed binding keeps a single server reading a shared data
root. `POST /board/intake/jira?projectId=…` reads it at once and
`POST /board/intake/links` brings the tickets named by 1 to 20 addresses that
this source knows. A reading writes a masked row per card and refusal to the log
kept 30 days; `GET /board/sources/jira/log?projectId=…&page=1&limit=50`
answers one page of it. The key is read from the vault or the environment at
each reading, so a replaced key is used by the next one.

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
PLUGINS__ENABLED__0=@decaf-ts/harness-board-jira node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/board-jira` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- The `@decaf-ts/harness-board` plugin enabled so the board and its source
  registry exist.
- A Jira token in the secret vault or the environment, under an accepted
  prefix, referenced by the integration binding for a scoped pull.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **No Jira chip on the board** — this plugin is not enabled, or the board plugin
  itself is disabled.
- **A pull fails** — the integration binding is missing/disabled, the base URL is
  rejected by the SSRF policy, or the secret reference is outside the permitted
  namespace.
- **No issues returned** — check the JQL/project keys and the token account's
  visibility.
