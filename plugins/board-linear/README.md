# @decaf-ts/harness-board-linear

Linear intake for the decaf harness board. The plugin adds a Linear board source
and registers the server-side provider that pulls Linear issues into board tasks.

## What it does

With the board enabled, this plugin contributes the **Linear** source to
Settings > Board sources (`/settings/board-sources`, `ngx-decaf-harness-board-sources`)
and the Sync menu of the board bar. The person connects Linear there: team keys,
key, reading rules, status mapping and the log; the key is stored in the secret
vault. A reading lists issue rows through the Linear GraphQL API and normalizes
each issue into a board task. Disabling the plugin removes only the Linear
source; the local board and the other sources are untouched.

No request was made to the real Linear service while building this plugin; the
tests inject a client of their own.

## What it contributes

- **Board source** `linear` — a catalog entry (`order: 50`) and the Settings >
  Board sources page of the source.
- **Server provider** `LinearBoardSourceProvider` — registered with the core
  board-source registry and disposed with the plugin.

## Configuration

The source is configured in Settings > Board sources > Linear, saved through
`PUT /board/sources/linear/settings` (`BoardSyncService`). Linear has no
address field: the provider always talks to `https://api.linear.app/graphql`.

| Setting | Meaning |
|:--|:--|
| `teamKeys` | Team keys read (1 to 20 keys of a capital letter and capital letters or digits, at most 10 characters). |
| `direction` | `both`, `pull` or `push`. |
| `everyMinutes` | Reading interval in minutes; 0 reads only when asked. |
| `createTasks` | Whether a new issue becomes a card. |
| `statusMap` | External status to board column and optional agent action (`none`, `run`, `stop`, `archive`). |
| `writeStatus` | Whether a move of the card writes the Linear state (only with direction `both` or `push`). |
| `statusBack` | Board column id to the state name written on a move; an empty one writes nothing. |
| `writeEvidence` | Whether the result of a run is written to the issue as a comment (only with direction `both` or `push`). |
| `writeChange` | Whether that comment carries the change and the last lines of the checks; only read with `writeEvidence`. |

The key is saved in Settings > Board sources, kept in the secret vault as
`LINEAR_BOARD_<8>` (first eight hex of the sha256 of the binding id). The vault
is read first, and the environment is used when no vault or no such name
exists. Only provider-namespaced names are accepted: `LINEAR_*` or
`HARNESS_LINEAR_*`. The personal key is sent as the `Authorization` header of
each request, with no `Bearer`. The secret is never returned or logged, and the
settings page never shows it again after saving. Test connection
(`POST /board/sources/linear/test`) reads the viewer and the configured teams;
a missing team answers `Linear has no team "<key>"`.

`LinearBoardSourceProvider` reads `issues(first: 100, after: $after, orderBy:
updatedAt, filter: { team: { key: { in: $keys } }, updatedAt: { gte: $since } })`
with `id identifier title description url priority updatedAt state { name type }
labels { nodes { name } } cycle { name number }`, up to 10 pages, and leaves the
`since` filter and variable out when there is no `since`. `externalId` is
`identifier`; `externalStatus` is `state.name`; the guessed `status` follows
`state.type` (`completed` → `done`, `canceled` → `cancelled`, `started` →
`in_progress`, else `todo`); `priority` maps 1 to `critical` through 4 to `low`
(0 none); the cycle name (or `Cycle <number>`) becomes the label `sprint:
<value>`; there are no `comments`. `knows` recognizes
`https://linear.app/<any>/issue/<KEY-1>` for a team of the config; `pick` reads
`issue(id: $identifier)` (another address answers "Not a Linear issue address",
a missing issue "Not found in Linear"). A GraphQL answer with `errors` is a
failure with the first message, masked.

## Writing back to the issue

With the direction `both` or `push`, the binding enabled and `writeStatus` on, a
move of a card whose source is Linear is written through the provider
`writeStatus`: the issue state is read first; when it already holds the name
(trimmed, no difference of case) nothing is sent. Otherwise the workflow states
of the team (`workflowStates(filter: { team: { key: { eq: $key } } })`) are read
and the one whose name matches is written with `issueUpdate(id: $identifier,
input: { stateId: $stateId })`. None answers `done: false` with `Linear has no
state "<to>" in the team <key>`.

With `writeEvidence` on, the result is written as a comment through
`commentCreate(input: { issueId: $id, body: $body })` with the internal `id` of
the issue, in Markdown with no `<details>` blocks. One comment is stored for
each run and status, and network failures are tried again after 1, 5 and 15
minutes.

## Readings, intervals and the log

Each enabled binding of `Linear` with `everyMinutes > 0` is read by the server
at that interval while the board plugin is on; one `SchedulerLease` per armed
binding keeps a single server reading a shared data root. `POST
/board/intake/linear?projectId=…` reads it at once and `POST
/board/intake/links` brings the tickets named by 1 to 20 addresses that this
source knows. A reading writes a masked row per card and refusal to the log
kept 30 days; `GET /board/sources/linear/log?projectId=…&page=1&limit=50`
answers one page of it.

## Enable and disable

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest. It is not in `DEFAULT_ENABLED_PLUGINS`: the switch of the settings
page turns it on. Build it, then allowlist it at boot:

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-board-linear node bin/harness.cjs web
```

Each checkout needs `npm install` after the merge so the workspace link of the
new package exists.

## Prerequisites

- The `@decaf-ts/harness-board` plugin enabled so the board and its source
  registry exist.
- A Linear personal key in the secret vault or the environment, under an
  accepted prefix, referenced by the integration binding.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **Linear is not listed in the page** — the list lists every known source,
  also with its plugin off; turning the switch on enables the plugin.
- **A pull fails** — no key or connection was saved, a team key does not exist
  in the workspace, or the key is outside the permitted namespace; the log and
  the sync alert say why.
