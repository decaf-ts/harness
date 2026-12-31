# @decaf-ts/harness-board-gitlab

GitLab intake for the decaf harness board. The plugin adds a GitLab board source
and registers the server-side provider that pulls GitLab issues into board tasks.

## What it does

With the board enabled, this plugin contributes the **GitLab** source to
Settings > Board sources (`/settings/board-sources`, `ngx-decaf-harness-board-sources`)
and the Sync menu of the board bar. The person connects GitLab there: project
path (`group/sub/name`), optional own server address (inside the person's
network too with the network switch), key, reading rules, status mapping and
the log; the key is stored in the secret vault. A reading lists issue rows
through `@decaf-ts/integrations/devops/gitlab` and normalizes each issue into a
board task. Disabling the plugin removes only the GitLab source; the local
board, Jira and GitHub are untouched.

## What it contributes

- **Board source** `gitlab` — a catalog entry (`order: 40`) and the Settings >
  Board sources page of the source.
- **Server provider** `GitlabBoardSourceProvider` — registered with the core
  board-source registry and disposed with the plugin.

## Configuration

The source is configured in Settings > Board sources > GitLab, saved through
`PUT /board/sources/gitlab/settings` (`BoardSyncService`). A project- or
workspace-scoped reading uses that saved binding; an unscoped reading without a
binding falls back to the `devops.gitlab` environment slice.

| Setting | Meaning |
|:--|:--|
| `projectPath` | Project path (`group/sub/name`, 1 to 200 characters), sent as `projectId` percent-encoded once. |
| `baseUrl` | Optional API base. Empty uses `https://gitlab.com/api/v4`; an address with no `/api/` at its end gains `/api/v4`. Must be `https` and, without `network`, must not target loopback, private, link-local or metadata hosts. |
| `network` | The person said the server is inside their own network; loops and private addresses pass, metadata and link-local never do. Default `false`. |
| `state` | `open` (default `opened`) or `all`. |
| `labels` | Labels an issue must carry (0 to 10 names of 1 to 100 characters, no comma), joined by commas in the request; only issues that have all of them are read. Default `[]`. |
| `direction` | `both`, `pull` or `push`. |
| `everyMinutes` | Reading interval in minutes; 0 reads only when asked. |
| `createTasks` | Whether a new issue becomes a card. |
| `statusMap` | External status to board column and optional agent action (`none`, `run`, `stop`, `archive`). |
| `writeStatus` | Whether a move of the card closes or opens the issue (only with direction `both` or `push`). |
| `statusBack` | Board column id to the state written on a move: `open` or `closed`; an empty one writes nothing. |
| `writeEvidence` | Whether the result of a run is written to the issue as a comment (only with direction `both` or `push`). |
| `writeChange` | Whether that comment carries the change and the last lines of the checks; only read with `writeEvidence`. |
| `timeout` | Request timeout. |

The token is the key saved in Settings > Board sources, kept in the secret vault
as `GITLAB_BOARD_<8>` (first eight hex of the sha256 of the binding id). The
vault is read first, and the environment is used when no vault or no such name
exists. Only provider-namespaced names are accepted: `GITLAB_*` or
`HARNESS_GITLAB_*`. The secret is never returned or logged, and the settings
page never shows it again after saving. The `PRIVATE-TOKEN` header is built by
`GitlabService`. Test connection (`POST /board/sources/gitlab/test`) answers
whether the saved connection works.

`BoardGitlabService` (in this plugin) adds `issuesPage({ page, state, since,
labels })` to `GitlabService`: `/projects/<project>/issues` ordered by
`updated_at` desc, `scope=all`, 100 per page, `updated_after` for `since`,
`labels` joined by commas, and `last: true` when the raw answer had fewer than
100 rows; `issue(iid)`: `GET /projects/<project>/issues/<iid>`; `setState(iid,
"close" | "reopen")`: `PUT /projects/<project>/issues/<iid>` with `{ state_event
}`. Intake reads up to 10 pages and stops at the last one. `externalId` is
`<path>#<iid>` from `references.full`; `externalStatus` is `open` for `opened`
and `closed` otherwise; `labels` come as they are and the milestone title is
added as `sprint: <title>`; `comments` is `user_notes_count`; `updatedAt` is
`updated_at`; `externalUrl` is `web_url`. `check` reads the project
(`getProject`); `knows` recognizes an `https` address of the binding host with
`/<path>/-/issues/<n>` or `/<path>/-/work_items/<n>`; `pick` reads the issue
with `issue(iid)` (another address answers "Not a GitLab issue address", a
missing issue "Not found in GitLab").

## Writing back to the issue

With the direction `both` or `push`, the binding enabled and `writeStatus` on, a
move of a card whose source is GitLab is written through the provider
`writeStatus`: the column is mapped through `statusBack` to `open` or `closed`
(trimmed, no difference of case). Another name answers `done: false` with
"GitLab has only open and closed"; the project of the card's `externalId` must
be the one of the binding, else "The issue is of another project". The issue
state is read first: when it is already there nothing is sent; else `setState`
sends `close` or `reopen`. A `403` or `404` answers `done: false` with "The key
may not change issues of this project" and the row is `failed`.
`externalStatus` afterwards is `open` or `closed`, so a reading that brings
that state writes nothing.

With `writeEvidence` on, the result is written as a comment through
`commentOnIssue`, with the same text and masking rules as GitHub; with
`writeChange` on, the two `<details>` blocks follow. One comment is stored for
each run and status, and network failures are tried again after 1, 5 and 15
minutes.

## Readings, intervals and the log

Each enabled binding of `GitLab` with `everyMinutes > 0` is read by the server
at that interval while the board plugin is on; one `SchedulerLease` per armed
binding keeps a single server reading a shared data root. `POST
/board/intake/gitlab?projectId=…` reads it at once and `POST
/board/intake/links` brings the tickets named by 1 to 20 addresses that this
source knows. A reading writes a masked row per card and refusal to the log
kept 30 days; `GET /board/sources/gitlab/log?projectId=…&page=1&limit=50`
answers one page of it.

## Enable and disable

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest. It is not in `DEFAULT_ENABLED_PLUGINS`: the switch of the settings
page turns it on. Build it, then allowlist it at boot:

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-board-gitlab node bin/harness.cjs web
```

Each checkout needs `npm install` after the merge so the workspace link of the
new package exists.

## Prerequisites

- The `@decaf-ts/harness-board` plugin enabled so the board and its source
  registry exist.
- A GitLab token in the secret vault or the environment, under an accepted
  prefix, referenced by the integration binding for a scoped pull.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **GitLab is not listed in the page** — the list lists every known source,
  also with its plugin off; turning the switch on enables the plugin.
- **A pull fails** — no key or connection was saved, the base URL is rejected by
  the address guard (turn the network switch on for a server inside your
  network), or the key is outside the permitted namespace; the log and the sync
  alert say why.
