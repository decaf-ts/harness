# @decaf-ts/harness-board-github

GitHub intake for the decaf harness board. The plugin adds a GitHub board source
and registers the server-side provider that pulls GitHub issues into board tasks.

## What it does

With the board enabled, this plugin contributes the **GitHub** source to
Settings > Board sources (`/settings/board-sources`, `ngx-decaf-harness-board-sources`)
and the Sync menu of the board bar. The person connects GitHub there: owner,
repository, optional own server address, network switch, key, reading rules (direction, interval,
create tasks, only labels), status mapping and the log; the key is stored in the secret vault.
A reading lists issue rows through `@decaf-ts/integrations/devops/github` and
normalizes each issue into a board task (external id, title, description, status,
priority, assignee). Disabling the plugin removes only the GitHub source; the
local board and the Jira source are untouched.

## What it contributes

- **Board source** `github` — a catalog entry and the Settings > Board sources page of the source.
- **Server provider** `GithubBoardSourceProvider` — registered with the core
  board-source registry and disposed with the plugin.

The live `GET /plugins/:id/detail` catalogue lists the exact contribution ids
this package registers at runtime; this README covers intent and usage.

## Configuration

The source is configured in Settings > Board sources > GitHub, saved through
`PUT /board/sources/github/settings` (`BoardSyncService`). A project- or
workspace-scoped reading uses that saved binding; an unscoped reading without a
binding falls back to the `devops.github` environment slice.

| Setting | Meaning |
|:--|:--|
| `baseUrl` | GitHub API base. Must be `https` and must not target loopback, private, link-local, or cloud-metadata hosts; `network: true` allows loopback and private addresses (never link-local or metadata hosts). |
| `owner`, `repo` | Repository to read. |
| `state` | `open`, `closed`, or `all` (default in the source settings). |
| `labels` | Labels an issue must carry (0 to 10 names, no comma), joined by commas in the request; only issues with all of them are read. Default `[]`. |
| `network` | The person said the server is inside their own network; private and loopback addresses pass the guard. Default `false`. |
| `limit` | Maximum issues for the legacy single-page path; capped at 100. |
| `direction` | `both`, `pull` or `push`. |
| `everyMinutes` | Reading interval in minutes; 0 reads only when asked. |
| `createTasks` | Whether a new issue becomes a card. |
| `statusMap` | External status to board column and optional agent action (`none`, `run`, `stop`, `archive`). |
| `writeStatus` | Whether a move of the card closes or opens the issue (only with direction `both` or `push`). |
| `statusBack` | Board column id to the state written on a move: `open`, `closed` or `not planned`; an empty one writes nothing. |
| `writeEvidence` | Whether the result of a run is written to the issue as a comment (only with direction `both` or `push`). |
| `writeChange` | Whether that comment carries the change and the last lines of the checks; only read with `writeEvidence`. |
| `timeout` | Request timeout. |

The token is the key saved in Settings > Board sources, kept in the secret vault as
`GITHUB_BOARD_<8>` (`scope.credential.binding.secretRef`). The vault is read first
(`exists(name)` then `retrieve(name)`), and the environment is used when no vault
or no such name exists. Only provider-namespaced names are accepted: `GITHUB_*`,
`GH_*`, or `HARNESS_GITHUB_*`. The secret is never returned or logged, and the
settings page never shows it again after saving. `allowHttpBaseUrl` and
`allowPrivateBaseUrl` widen the URL policy only when explicitly configured.
Test connection (`POST /board/sources/github/test`) answers whether the saved
connection works.

`BoardGithubService` (in this plugin) adds `issuesPage({ page, state, since })`
to `GithubService`: `/repos/<owner>/<repo>/issues` sorted by updated desc, 100
per page, `since` in ISO, pull requests left out, and `last: true` when the raw
answer had fewer than 100 rows, and `issueState(number)` / `setState(number,
state, reason?)`: `GET` and `PATCH /repos/<owner>/<repo>/issues/<number>` with
`{ state, state_reason }`. Intake reads up to 10 pages and stops at the
last one. `externalId` is `<owner>/<repo>#<number>`; `externalStatus` is `open`
or `closed`; `labels` and `updatedAt` come from the issue. `check` reads the
repository (`getRepository`); `knows` recognizes
`https://<host>/<owner>/<repo>/issues/<n>` (the binding's `baseUrl` host,
with `api.github.com` mapped to `github.com`, else `github.com`); `pick` refuses
addresses of another repository or host with "Not a GitHub issue address" and
walks the pages with `state: "all"` until each issue is found, else answers
"Not among the last 1,000 issues".

## Writing back to the issue

With the direction `both` or `push`, the binding enabled and `writeStatus` on, a
move of a card whose source is GitHub is written through the provider
`writeStatus`: the column is mapped through `statusBack` to `open`, `closed` or
`not planned` (trimmed, no difference of case). Another name answers `done:
false` with "GitHub has only open, closed and not planned"; the repository of
the card's `externalId` must be the one of the binding, else "The issue is of
another repository". The issue state is read first: when it is already there
nothing is sent; else `setState` PATCHes the issue (`closed` as `completed`,
`not planned` as `not_planned`, `open` as `reopened`). A `403` or `404` answers
`done: false` with "The key may not change issues of this repository" and the
row is `failed`. `externalStatus` afterwards is `open` or `closed`, so a reading
that brings that state writes nothing.

With `writeEvidence` on, the result is written as a comment when the card begins
to wait for the person in `in_review` (after the checks and the reviewer work) or
reaches `done`: `<title>: ready for review` (or `done`), then whichever lines
have data — `Checks: <name> passed|failed`, `Files changed: <n>`, `Cost: <amount>
<currency>` — and the first 1,500 characters of the last report. That text is
masked and at most 4,000 characters. With `writeChange` on as well, two
`<details>` blocks follow: `Change (<n> files)` with the patch masked by
`scrubSensitivePatterns` and cut at 20,000 characters at the end of a line with
`... cut: the whole change is in the branch <branch>`, a `.env*`, `.pem`, `.key`
or `.p12` file (old or new path, quoted or not) left out by its name with
`(left out)`, and `Checks` with the last 20 lines of the last row of each check; the code fence grows when the content carries
backticks. `writeChange` is read only with `writeEvidence`. One comment is stored
for each run and status, so a repeated trigger writes nothing. Network failures
are tried again after 1, 5 and 15 minutes; then the row is `failed` with the
reason. Pending comments left by a stopped server are taken on the next start,
oldest first; a comment cut between sending it and storing the row may be
repeated once on the next start. With the direction `pull`, or with the source,
board plugin or binding off, nothing is written.

## Readings, intervals and the log

Each enabled binding of `GitHub` with `everyMinutes > 0` in its source settings
is read by the server at that interval while the board plugin is on; one
`SchedulerLease` per armed binding keeps a single server reading a shared data
root. `POST /board/intake/github?projectId=…` reads it at once and
`POST /board/intake/links` brings the tickets named by 1 to 20 addresses that
this source knows. A reading writes a masked row per card and refusal to the log
kept 30 days; `GET /board/sources/github/log?projectId=…&page=1&limit=50`
answers one page of it. A new issue or one whose status changed can start a
workflow with a ticket trigger; the first reading of a binding starts nothing,
and an issue brought by address is treated as new. The key is read from the vault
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
PLUGINS__ENABLED__0=@decaf-ts/harness-board-github node bin/harness.cjs web
```

The default `PLUGINS__MODE=auto` resolves to `source`, so the built package is
read from `plugins/board-github` in place and needs no npm-workspace symlink.
`PLUGINS__MODE=npm` loads npm-installed modules instead. See
[plugin loading modes](../../workdocs/plugin-loading-modes.md) and the
[plugin catalog](../../workdocs/plugin-catalog.md).

## Prerequisites

- The `@decaf-ts/harness-board` plugin enabled so the board and its source
  registry exist.
- A GitHub token in the secret vault or the environment, under an accepted
  prefix, referenced by the integration binding for a scoped pull.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **GitHub is not listed on the board** — this plugin is not enabled, or the board
  plugin itself is disabled; a source whose plugin is off says so in its settings.
- **A pull fails** — no key or connection was saved, the base URL is rejected by
  the SSRF policy, or the key is outside the permitted namespace; the log and the
  sync alert say why.
- **Unscoped pull fails** — check the `devops.github` environment settings.
