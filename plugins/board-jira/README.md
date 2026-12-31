# @decaf-ts/harness-board-jira

Jira intake for the decaf harness board. The plugin adds a Jira board source and
registers the server-side provider that pulls Jira issues into board tasks.

## What it does

With the board enabled, this plugin contributes the **Jira** source to
Settings > Board sources (`/settings/board-sources`, `ngx-decaf-harness-board-sources`)
and the Sync menu of the board bar. The person connects Jira there: site address,
account e-mail, network switch, key, reading rules (project keys, JQL, direction, interval,
create tasks), status mapping, field mapping and the log; the key is stored in the secret
vault. A reading searches Jira through `@decaf-ts/integrations/io/jira` and
normalizes each issue into a board task (external id, title, description, status,
priority, assignee). Jira description fields are flattened from Atlassian Document
Format to plain text. Disabling the plugin removes only the Jira source; the local
board and the GitHub source are untouched.

## What it contributes

- **Board source** `jira` — a catalog entry and the Settings > Board sources page of the source.
- **Server provider** `JiraBoardSourceProvider` — registered with the core
  board-source registry and disposed with the plugin.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

The source is configured in Settings > Board sources > Jira, saved through
`PUT /board/sources/jira/settings` (`BoardSyncService`). The same settings are
used by the project- and workspace-scoped readings; an unscoped reading without a
binding falls back to the `io.jira` environment slice.

| Setting | Meaning |
|:--|:--|
| `baseUrl` / `siteUrl` | Jira site. Must be `https` and must not target loopback, private, link-local, or cloud-metadata hosts; `network: true` allows loopback and private addresses (never link-local or metadata hosts). |
| `username` | Jira account for the token. |
| `network` | The person said the server is inside their own network; private and loopback addresses pass the guard. Default `false`. |
| `jql` | Explicit JQL query. |
| `projectKey` / `projectKeys` | Project keys used to derive a `project = … order by updated DESC` clause. Keys are validated and escaped. |
| `direction` | `both`, `pull` or `push`. |
| `everyMinutes` | Reading interval in minutes; 0 reads only when asked. |
| `createTasks` | Whether a new ticket becomes a card. |
| `statusMap` | External status to board column and optional agent action (`none`, `run`, `stop`, `archive`). |
| `fieldMap` | Paths of `title`, `description`, `priority` (`fields.summary` or `summary`), and field ids of `labels` and `sprint`. `sprint` enters as `sprint: <name>`. |
| `fieldMap.timeout` | Request timeout. |
| `writeStatus` | Whether a move of the card writes its column back to the ticket (only with direction `both` or `push`). |
| `statusBack` | Board column id to the Jira status name written on a move; an empty name writes nothing. |
| `writeEvidence` | Whether the result of a run is written to the ticket as a comment (only with direction `both` or `push`). |
| `writeChange` | Whether that comment carries the change and the last lines of the checks; only read with `writeEvidence`. |

The token is the key saved in Settings > Board sources, kept in the secret vault as
`JIRA_BOARD_<8>` (`scope.credential.binding.secretRef`). The vault is read first
(`exists(name)` then `retrieve(name)`), and the environment is used when no vault
or no such name exists. Only provider-namespaced names are accepted: `JIRA_*`,
`ATLASSIAN_*`, or `HARNESS_JIRA_*`. The secret is never returned or logged, and the
settings page never shows it again after saving. Test connection (`POST
/board/sources/jira/test`) answers whether the saved connection works.

Each issue carries `externalStatus` (`fields.status.name`), `labels` (or the
field named by `fieldMap.labels`), `updatedAt`, and `externalUrl`
(`<baseUrl>/browse/<KEY>`). Intake reads pages of 100 by `nextPageToken`, up to
10 pages, and stops when a page has no token or its last ticket was updated
before `since` less 5 minutes. `check` runs one search with `maxResults: 1`;
`knows` recognizes `https://<binding host>/browse/<KEY-1>`; `pick` refuses
addresses of another host with "Not a Jira issue address" and searches
`key in (...)` for the addresses given.

## Writing back to the ticket

With the direction `both` or `push` and the binding enabled, a move of a card whose
source is Jira is written through the provider `writeStatus`: the card is read again
after the flow settles, its column is mapped through `statusBack`, and Jira is asked
for its transitions. A transition whose target name matches the name (trimmed, no
case) is sent; when the ticket is already there nothing is sent; when Jira offers no
such step the log row is `failed` with `Jira has no step to "<to>" from "<now>"`.
The card's `externalStatus` is updated before the row becomes `written`, and a reading
that finds the ticket in that status writes nothing. When the card moves again before
the call, only the last pending status is sent; the older row is `skipped` with "The
card moved again".

With `writeEvidence` on, a result is written as a comment when the card begins to wait
for the person in `in_review` (after the checks and the reviewer work) or reaches
`done`: `<title>: ready for review` (or `done`), then whichever lines have data —
`Checks: <name> passed|failed`, `Files changed: <n>`, `Cost: <amount> <currency>` —
and the first 1,500 characters of the last report. That text is masked and at most
4,000 characters. With `writeChange` on as well, the comment also carries the
change (patch masked by `scrubSensitivePatterns`, cut at 20,000 characters at the
end of a line with `... cut: the whole change is in the branch <branch>`, a
`.env*`, `.pem`, `.key` or `.p12` file (old or new path, quoted or not) left out
by its name with `(left out)`) and the last 20 lines of the last row of each
check. The provider renders them in the Jira wiki
markup: `Change (<n> files)` and the patch in a `{code:diff}` block, the checks
in a `{code}` block, no `<details>`, and the whole body cut at 30,000 characters
(Jira's limit is 32,767). `writeChange` is read only with `writeEvidence`; one
comment is stored for each run and status, so a repeated trigger
writes nothing. Network failures are tried again after 1, 5 and 15 minutes; then the
row is `failed` with the reason. Pending writes left by a stopped server are taken on
the next start, oldest first. A status is safe to repeat; a comment cut between the
sending to Jira and the storing of the row may be repeated once on the next start.
With the direction `pull`, or with the source, board plugin or binding off, nothing is
written.

## Readings, intervals and the log

Each enabled binding of `Jira` with `everyMinutes > 0` in its source settings
is read by the server at that interval while the board plugin is on; one
`SchedulerLease` per armed binding keeps a single server reading a shared data
root. `POST /board/intake/jira?projectId=…` reads it at once and
`POST /board/intake/links` brings the tickets named by 1 to 20 addresses that
this source knows. A reading writes a masked row per card and refusal to the log
kept 30 days; `GET /board/sources/jira/log?projectId=…&page=1&limit=50`
answers one page of it. A new ticket or one whose status changed can start a
workflow with a ticket trigger; the first reading of a binding starts nothing,
and a ticket brought by address is treated as new. The key is read from the vault
or the environment at each reading, so a replaced key is used by the next one.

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

- **Jira is not listed on the board** — this plugin is not enabled, or the board
  plugin itself is disabled; a source whose plugin is off says so in its settings.
- **A pull fails** — no key or connection was saved, the base URL is rejected by
  the SSRF policy, or the key is outside the permitted namespace; the log and the
  sync alert say why.
- **No issues returned** — check the JQL/project keys and the token account's
  visibility.
