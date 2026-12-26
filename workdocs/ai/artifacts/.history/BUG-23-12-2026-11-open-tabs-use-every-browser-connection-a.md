---
author: claude-code/claude-opus-5-6
session: 06a19732-d24c-43c8-a0a0-a80c299df5b8
date: 2026-12-23
---

# With a few tabs open, the browser has no connection left and workspaces never load

## Symptom

The home page or a workspace stays loading for ever. The server answers the same requests at once from outside the
browser (`GET /workspaces`, 200 in about 3 ms).

## Evidence

- Chrome allows 6 connections per host over HTTP/1.1. `ss -tnpi` showed 6 from Chrome to the API with nothing sent for
  more than 150 s: they were streams, since the server closes an idle connection after 6 s.
- Every tab opens two streams at start, on any page: `/catalog/stream`
  (`src/frontend/src/app/plugins/plugin-activity.provider.ts`) and `/terminal/live/:client`
  (`plugins/terminal/src/ui/panel/terminal-panel.service.ts`). The workspace page opens a second `/catalog/stream`
  (`src/frontend/src/app/transport/harness-agent-command.transport.ts`).
- Seen later the same day: two Chrome processes, each with 5 connections held and one left for every other request.

Not proven: that closing the other tabs makes a stuck page load. Commit `a4b8a8be` (2026-12-22) started both services at
boot. `npm start` opens one more Chrome tab at every run, unless `HARNESS__OPEN_BROWSER=false`.

## Suggested fix

Share `/catalog/stream` and `/terminal/live` between the tabs, with one tab that reads and relays, as the git plugin
does (`plugins/git/src/ui/transport/shared-events.ts`), and use one catalogue stream inside a tab. The terminal stream
belongs to a page, so it can instead open only when the page shows a terminal.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes
it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.

## Update 2026-12-24: investigation and owner decisions

Reproduced in the owner's Chrome: with 7 harness tabs, Settings > General stayed on "Loading..." and the Workspace group
was not drawn at all (a group below the first one is hidden while it loads, with no indicator). 6 connections from
Chrome to the API were in use; `curl` answered at once. With one tab the page loaded.

Still open after 14 s on Settings General: `/catalog/stream`, `/terminal/live/:client` (the two permanent ones), plus
`/plugins`, `/plugins/ui-contributions` and `/settings`, plain requests that never got an answer, most likely queued.

### Owner decisions (binding for the fix)

- Entering a page, it queries. Nothing stays connected asking the API without need.
- One read for everybody: no part of the screen asks again what another one already asked.
- Whatever has to stay connected is marked in the code, so it can all be removed at once (suggested comment tag:
  `PERSISTENT-CONNECTION`).
- The owner expects the responsibility to sit in the plugin code, not in the application shell.

### What opens what

| Connection or request | Where |
| --- | --- |
| Catalog stream, every tab | `src/frontend/src/app/plugins/plugin-activity.provider.ts` (started at `app.config.ts`) |
| Second catalog stream, Workspace page (command menu) | `src/frontend/src/app/transport/harness-agent-command.transport.ts` |
| Terminal stream, every tab | `plugins/terminal/src/ui/plugin.ts` `start()` builds `DcfHarnessTerminalPanelService`, which watches |
| Files extras stream | `plugins/files/src/ui/transport/extras.client.ts` |
| `GET /plugins`, asked by several parts | activity provider, `settings-menu.component.ts`, `main.component.ts`, `plugins/files/src/ui/helpers/settings-section.ts`, two hooks components, webhook client |

The common settings handler (`plugins/core/src/ui/handlers/settings.handler.ts`) and the plugin layout models open no
connection.

### Direction discussed, not yet ordered

A service in `plugins/core` (locked, always on; `HarnessPlugin` already calls the API with address and token) reads the
plugin statuses once per page entered, and the plugins and the application ask it through
`@decaf-ts/harness-core/ui/shell`.

An implementation attempt of 2026-12-24 was discarded by the owner before review; nothing of it was committed.

## Resolution (2026-12-24)

- One short notice stream per browser tab replaces `/catalog/stream` and the second catalogue stream of the
  command menu: `GET /notices/stream` (and `/sse/notices/stream`), `SseBridgeService.noticeStream`,
  `src/backend/server/events/notices.ts` and `src/shared/notices.ts`. It carries only short notices (plugins
  changed, session created/removed/title, turn start/end/failed/cancelled, waiting/resolved), follows the
  server's token/loopback rules, and emits nothing for events a client could not read. `catalog/stream` and
  `SseBridgeService.catalogStream` are removed; `plugin.catalog` stays on the merged `/events/stream`.
- `DcfHarnessNoticesService` (`plugins/core/src/ui/services/notices.service.ts`, exported from
  `@decaf-ts/harness-core/ui/shell`) holds the plugin statuses and settings sections, shares a read in flight,
  publishes the active plugins, updates at once after a toggle, reads on start, page entry, tab return, a
  notice and after a toggle, and keeps the single notice stream open only while the tab is visible: hidden
  closes it after 250 ms, visible opens it and reads once, and a drop reconnects with backoff and reads once.
  Notices are joined over 300 ms.
- Consumers read the shared service: `HarnessApiClient.pluginStatuses`/`setPluginEnabled` delegate to it,
  `settings-menu.component.ts`, `main.component.ts`, `plugins/files` (through the settings API facade),
  the two hooks components and the webhook client. The command menu opens no stream: it reads when the menu
  opens and on a plugin notice. `plugin-activity.provider.ts` is gone; `src/frontend` only wires the service
  and the router.
- The session list (`src/ui/harness/workspaces/harness-workspace-sessions-list`) applies notices live: running
  and waiting marks from turn/waiting notices, created/title from one `GET /sessions/:id` read (no list
  reload), removed drops the row, and a reconnect reads the list once. The list has no `failed` mark; a failed
  turn clears the running/waiting mark like an ended one.
- Every persistent client connection carries `PERSISTENT-CONNECTION` with its reason (notices, session turn,
  approvals, recovery, workflow run, browser views, files extras/changes, git events, terminal), enforced by
  `tests/unit/structure/persistent-connections.test.ts`.
- The terminal stream (`/terminal/live/:client`) is not changed; it stays one stream per page while the
  terminal panel is open (see the report for its cost and the open question).
- Evidence, commands and counts: `workdocs/ai/reports/REPORT-one-notice-stream.md`.

## Remaining (opened again on 2026-12-24, round 2)

The bug is open again because the terminal stream was not moved in this change. `DcfHarnessTerminalPanelService`
starts on plugin `start()` and calls `connection.retry(); connection.watch(scope)` from an effect, so with the
terminal plugin on every page still opens `/terminal/live/:client` for the life of the page, even when the
terminal panel is hidden or the tab is in the background. The two `PERSISTENT-CONNECTION` tags in
`plugins/terminal/src/ui/transport/` were corrected to say so (they falsely said "while the terminal panel is
open"). Moving the terminal stream is tracked apart:

- open the stream only when a terminal view or the terminal panel actually shows, or make terminal output
  pull-based/notices-driven and decide where the per-terminal snapshot replay moves off the stream;
- keep closing the stream when the tab hides, returning to the tab reading once, and when the plugin turns off;
- prove the connection count with the terminal plugin on and real tab switching.

## Update 2026-12-26: updates entry, step 1

- Closed here: the Git branch selector follows its workspace through the updates entry (`GitWorkspace`, one poll per workspace), and
  its old `/git/events` stream, relay and `git.changes` live class are gone; a hidden SSE page lets go of the shared stream 250 ms
  after it is hidden and takes it back when seen.
- Still open: notices in step 2 (files extras in the same step), conversation in step 3, runs and recovery in step 4, and the terminal
  and live image in step 5 (WebSocket, own connection, outside the six).

## Update 2026-12-26: updates entry, step 2

- Closed here: the notices, the files extras install job and the GenUI engine install job travel through the updates entry
  (`Notice`, `FilesExtra`, `GenuiEngine`, item `all`; the screens read the job by `GET /files/extras/job` and `GET /genui/engines/job`),
  and their old `/notices/stream`, `/sse/notices/stream` and `/files/extras/events` streams, the `notices` live stream and the
  extras/engines live classes are gone; a page opens no connection of its own for them.
- Still open: conversation in step 3, runs and recovery in step 4, and the terminal and live image in step 5 (WebSocket, own
  connection, outside the six).

## Update 2026-12-26: updates entry, step 3B

- Closed here: a conversation is followed through the updates entry (`Session` item, `HarnessSessionFollower`, `{ hidden: true }` while a
  turn runs; reads `GET /sessions/:id/history?after=<last seq>` per page and hands each durable event once and each text piece once). The
  page's old session streams and readers are gone (`startEventStream`, `openSessionStream`, `startApprovalStream`, `ReconnectingSseStream`,
  `session.stream.ts`, `runtime/connection`, and the `SessionStream` live class of the server); `events/stream` and `sessions/:id/stream`
  stay for programs outside the page. A Workspace tab with a turn running holds the shared stream and no conversation stream of its own.
- Still open: runs and recovery in step 4, and the terminal and live image in step 5 (WebSocket, own connection, outside the six).

## Update 2026-12-26: updates entry, step 5 (closed)

- Closed: the terminals and the live image of the browser no longer hold event streams of the six. The terminal events of a page are pieces of the `Terminal` updates item (item: page client id; `TerminalSource`, `plugins/terminal/src/backend/updates`), the view events and the install progress are `BrowserView` (`[viewId, sessionId]`) and `BrowserInstall` (`all`) in `plugins/browser/src/backend/updates/BrowserSources.ts`. `TerminalPlugin` and `BrowserPlugin` declare `WEBSOCKET`, `own: true`, so each travels on its own WebSocket connection outside the six; `GET /terminal/live/:client`, `GET /browser/view/:viewId/stream` and the install stream answer `404`. A page with the terminal panel hidden and the browser panel open now holds the shared connection only, and eight Workspace tabs plus Settings load. Evidence: `tests/integration/terminal/terminal-live.test.ts` (C50 one WebSocket of its own, C52 the old stream route is gone), `tests/integration/server/browser-plugin-view.test.ts` (C52), `tests/integration/server/browser-plugin-install.test.ts` (C52); spec `connections` step 5.
