# @decaf-ts/harness-board-zendesk

Zendesk intake for the decaf harness board. The plugin adds a Zendesk board
source and registers the server-side provider that pulls Zendesk tickets into
board tasks.

## What it does

With the board enabled, this plugin contributes the **Zendesk** source to
Settings > Board sources (`/settings/board-sources`, `ngx-decaf-harness-board-sources`)
and the Sync menu of the board bar. The person connects Zendesk there: site
address, account e-mail, search filter, key, reading rules, status mapping and
the log; the key is stored in the secret vault. A reading lists ticket rows
through the Zendesk REST API and normalizes each ticket into a board task.
Disabling the plugin removes only the Zendesk source; the local board and the
other sources are untouched.

No request was made to the real Zendesk service while building this plugin; the
tests inject a client of their own.

## What it contributes

- **Board source** `zendesk` — a catalog entry (`order: 60`) and the Settings >
  Board sources page of the source.
- **Server provider** `ZendeskBoardSourceProvider` — registered with the core
  board-source registry and disposed with the plugin.

## Configuration

The source is configured in Settings > Board sources > Zendesk, saved through
`PUT /board/sources/zendesk/settings` (`BoardSyncService`).

| Setting | Meaning |
|:--|:--|
| `baseUrl` | Zendesk site (`https://<name>.zendesk.com`), validated by the shared address guard; there is no network switch for Zendesk. |
| `username` | E-mail of the Zendesk account used with the key (`<username>/token:<key>`). |
| `query` | Words of the Zendesk search; 0 to 500 characters; empty is every ticket. |
| `direction` | `both`, `pull` or `push`. |
| `everyMinutes` | Reading interval in minutes; 0 reads only when asked. |
| `createTasks` | Whether a new ticket becomes a card. |
| `statusMap` | External status to board column and optional agent action (`none`, `run`, `stop`, `archive`). |
| `writeStatus` | Whether a move of the card writes the ticket status (only with direction `both` or `push`). |
| `statusBack` | Board column id to `open`, `pending`, `hold` or `solved`; an empty one writes nothing. |
| `writeEvidence` | Whether the result of a run is written to the ticket as a private note (only with direction `both` or `push`). |
| `writeChange` | Whether that note carries the change and the last lines of the checks; only read with `writeEvidence`. |

The key is saved in Settings > Board sources, kept in the secret vault as
`ZENDESK_BOARD_<8>` (first eight hex of the sha256 of the binding id). The
vault is read first, and the environment is used when no vault or no such name
exists. Only provider-namespaced names are accepted: `ZENDESK_*` or
`HARNESS_ZENDESK_*`. The service sends the HTTP Basic header
`Authorization: Basic <base64 of "<username>/token:<key>">`. The secret is
never returned or logged, and the settings page never shows it again after
saving. Test connection (`POST /board/sources/zendesk/test`) reads
`GET /api/v2/users/me.json`; a `401` or a missing user id answers `The key was
refused`.

`BoardZendeskService` (in this plugin) extends `HttpApiService` and owns the
calls: `search` (`GET /api/v2/search.json` with `query`, `sort_by=updated_at`,
`sort_order=desc`, `per_page=100`, `page`), `me` (`GET /api/v2/users/me.json`),
`ticket` (`GET /api/v2/tickets/<id>.json`), `showMany` (`GET
/api/v2/tickets/show_many.json?ids=<up to 100>`) and `updateTicket` (`PUT
/api/v2/tickets/<id>.json` with `{ ticket: patch }`). A `429` becomes the
failure `Zendesk asked to wait`, so the next interval tries again.

`ZendeskBoardSourceProvider` searches `type:ticket <query> updated>=<day>` (the
`since` day in ISO; omitted without `since`), pages 1 to 10, and stops when
`next_page` is null or a ticket older than `since` appears. `externalId` is the
ticket number as text; `title` is `subject`, else `Ticket <id>`; `description`
is the description; `externalStatus` is `status` (`new`, `open`, `pending`,
`hold`, `solved`, `closed`); the guessed `status` maps `solved` and `closed` to
`done`, `pending` and `hold` to `blocked`, else `todo`; `priority` maps
`urgent`/`high`/`normal`/`low`; `labels` are `tags`; `externalUrl` is
`<baseUrl>/agent/tickets/<id>`; there are no `comments`. `knows` recognizes an
`https` address of the binding host with `/agent/tickets/<n>` or `/tickets/<n>`;
`pick` reads up to 100 tickets with `show_many` (another address answers "Not a
Zendesk ticket address", a missing ticket "Not found in Zendesk").

## Writing back to the ticket

With the direction `both` or `push`, the binding enabled and `writeStatus` on, a
move of a card whose source is Zendesk is written through the provider
`writeStatus`: `to` is `open`, `pending`, `hold` or `solved`; another name
answers `done: false` with `Zendesk has no status "<to>" that can be written`.
The ticket is read first: a `closed` one answers `A closed ticket of Zendesk
cannot change`, one already there `done`, else `PUT /api/v2/tickets/<id>.json`
sends `{ ticket: { status } }`.

With `writeEvidence` on, the result is written as a comment with the same route
and `{ ticket: { comment: { body, public: false } } }`. It is a note of the
team and is **never** seen by the customer; the body is plain text with no code
marks. One note is stored for each run and status, and network failures are
tried again after 1, 5 and 15 minutes.

## Readings, intervals and the log

Each enabled binding of `Zendesk` with `everyMinutes > 0` is read by the server
at that interval while the board plugin is on; one `SchedulerLease` per armed
binding keeps a single server reading a shared data root. `POST
/board/intake/zendesk?projectId=…` reads it at once and `POST
/board/intake/links` brings the tickets named by 1 to 20 addresses that this
source knows. A reading writes a masked row per card and refusal to the log
kept 30 days; `GET /board/sources/zendesk/log?projectId=…&page=1&limit=50`
answers one page of it.

## Enable and disable

The package is a `plugins/*` npm-workspace package with a `decaf.plugin` v2
manifest. It is not in `DEFAULT_ENABLED_PLUGINS`: the switch of the settings
page turns it on. Build it, then allowlist it at boot:

```bash
npm run build:plugins
PLUGINS__ENABLED__0=@decaf-ts/harness-board-zendesk node bin/harness.cjs web
```

Each checkout needs `npm install` after the merge so the workspace link of the
new package exists.

## Prerequisites

- The `@decaf-ts/harness-board` plugin enabled so the board and its source
  registry exist.
- A Zendesk API key in the secret vault or the environment, under an accepted
  prefix, referenced by the integration binding.
- The package built before boot, or an equivalent npm-installed copy.

## Troubleshooting

- **Zendesk is not listed in the page** — the list lists every known source,
  also with its plugin off; turning the switch on enables the plugin.
- **A pull fails** — no key or connection was saved, the address is rejected by
  the address guard, or the key is outside the permitted namespace; the log and
  the sync alert say why.
