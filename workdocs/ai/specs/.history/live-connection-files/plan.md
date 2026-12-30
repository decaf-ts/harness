# One entry for updates, proven with the Files plugin

**Approved**: 2026-12-26 - user: "Aí você dá uma lida na spec dele. Se tiver ok, você já despacha."

## Problem

Each screen that shows something changing by itself opens its own connection and knows what carries it. The Files tab builds
the address of an event stream, reads its frames, counts its failures and reconnects, all in the component. Moving it from one
type of connection to another means editing the screen, and nobody can choose the type: it is a constant in the code. The owner
pays: the first attempt at a WebSocket needed twelve stream classes and was refused for its size and its names. The request gives
no measured cost.

When this ships, the Files tab only says "tell me when this folder changes". Whether that travels by server-sent events or by
WebSocket is a value of Settings > General, which a plugin may override for itself, and both can live in one tab.

## Shape

It reuses decaf's own observer path (`HttpAdapter.observe()` and `HttpDispatcher` in the browser; `EventsController`,
`EventsSubscriptionController` and `ObserverSubscriptionRegistry` in the server), the existing `FileWatchService`, the entry rules of
`LiveDoor` and the one `GeneralSettings` model. The rules that change an outcome (which item a page may ask for, who gets what,
when a watch starts and ends) run in the server and in classes without Angular, which Vitest reaches from `tests/`.

Words used here: an **item** is one thing listened to (a folder of a workspace); its **source** is the server class that knows
when it changed; an **update** says only "this item changed", never the data. The screen then reads the item by the route it already has.

1. `observe(FOLDER, id, changed)` of the token `HARNESS_UPDATES` -> `HarnessWorkspaceFilesTabComponent` (exists) - one call for each folder shown; no type, no address
2. `ConnectionService` (new, `plugins/core/src/ui/connection/`) - picks the type: the one declared by the plugin, else the stored one; holds one adapter for each type, created by the first `observe`
3. `ConnectionAdapter` (new, same folder, no Angular) - extends decaf's `AxiosHttpAdapter`; its `Dispatch()` gives decaf's `HttpDispatcher` for `sse` and `WebSocketDispatcher` (new, no Angular) for `websocket`
4. `/updates` (door 1) -> SSE by decaf's `EventsController`, asked by `UpdatesController` (new); WebSocket by `WebSocketUpdates` (new), which `LiveDoor` (exists) lets in
5. `UpdateSubscriptions` (new) - decaf's registry of who asked for what, plus one rule: a connected page starts its items, a gone page ends them
6. `UpdateSourceService` (new, `harness-update-sources`) - refuses what has no source or fails its check, opens each item once for all pages, publishes through an adapter that stores nothing
7. `FolderUpdateSource` (new, files plugin) -> `FileWatchService` (exists) - checks workspace and folder, watches it
8. out: `[name, "update", id]` to the pages that asked for that item; `HarnessWorkspaceFilesTabComponent` (exists) reads `GET /workspaces/:id/files/tree` again

```mermaid
sequenceDiagram
    participant T as HarnessWorkspaceFilesTabComponent
    participant C as ConnectionService
    participant A as ConnectionAdapter
    participant E as EventsController, UpdatesController
    participant W as LiveDoor, WebSocketUpdates
    participant R as UpdateSubscriptions
    participant S as UpdateSourceService
    participant F as FolderUpdateSource, FileWatchService
    T->>C: 1. observe(FOLDER, id, changed)
    C->>A: 2. the adapter of the type
    alt 3-4. sse, HttpDispatcher
        A->>E: GET /updates, POST /updates/subscribe
        E->>R: 5. page and accepted topics
    else 3-4. websocket, WebSocketDispatcher
        A->>W: upgrade /updates, { token, topics }
        W->>R: 5. page and accepted topics
    end
    R->>S: 6. follow(page, topics)
    S->>F: 7. open(id), once for all pages
    F-->>S: folder changed
    S-->>A: 8. [name, "update", id], also once when the item starts
    A-->>T: 8. changed(), then GET /workspaces/:id/files/tree
```

**Why the item is said once when it starts.** The server says each item to a page as soon as its watch is running. That is the
whole recovery: first opening, drop, server restart and a folder added while the tab is open are the same case, for both types.
The screen loses its own reconnection code. The cost is one extra listing of a folder when it starts to be shown, also in
another tab that shows the same folder.

**The setting.** `connection` is a field of `GeneralSettings`. The page already reads that row when it loads; `ConnectionService`
takes the value from there once, so a change takes effect when the page is loaded again (the help text of the field says so). If the
row cannot be read, the default `sse` holds. A plugin overrides it with one line of its class, `override readonly connection = ...`.

**Where each new file lives** (9 of the product; import rules of `eslint.config.js` hold):

| File | Its one responsibility |
| --- | --- |
| `src/shared/updates.ts` | connection types, path, limits, how an item is written in a topic |
| `src/backend/core/updates/UpdateSourceService.ts` | sources, who follows what, publishing |
| `src/backend/server/updates/UpdateSubscriptions.ts` | decaf's registry, telling the service when a page starts and ends |
| `src/backend/server/updates/UpdatesController.ts` | decaf's `subscribe`, after the check |
| `src/backend/server/updates/WebSocketUpdates.ts` | the same over one WebSocket |
| `plugins/core/src/ui/connection/ConnectionAdapter.ts` | decaf adapter: type -> dispatcher |
| `plugins/core/src/ui/connection/WebSocketDispatcher.ts` | decaf dispatcher over a WebSocket: connect, ask, deliver, connect again |
| `plugins/core/src/ui/connection/connection.service.ts` | the choice of the type; the only one with Angular |
| `plugins/files/src/backend/updates/FolderUpdateSource.ts` | the folder of a workspace as a source |

Deleted: `plugins/files/src/backend/live/FilesChangesStream.ts`, `plugins/files/src/ui/transport/changes.stream.ts`, the route
`GET /workspaces/:id/files/changes`, `watch()` of the files transport with its handlers type, and the reconnection code of the tab.

**What of the switched-off WebSocket earns its place:** only `LiveDoor`, because it already judges Host, Origin and server
stop for an upgrade, which passes by no middleware; it gains a list of other paths it lets in. `LiveConnection`, `LiveService`, `LiveStream`,
`DcfHarnessLiveService` and `LIVE_TRANSPORT` are not used by this work. They wait for their other consumers and are deleted with the last one.

**A third type later** is one name in `CONNECTION_TYPES`, one dispatcher and its entry in the server. No screen, plugin or source changes.

**Changes underneath**

| Front | What changes |
| --- | --- |
| stored data | `GeneralSettings` gains `connection`; a row without it reads as `sse`; nothing to migrate |
| domain | the limit `maxStreamsPerWorkspace` of `FileWatchService` counted panels (64); each folder now has one stream shared by all pages, so it becomes 1024 folders for a workspace. Only `openChanges` branches on it |
| server | `Access-Control-Allow-Credentials: true` for the origins already listed in `HARNESS__CORS__ORIGINS` (door 3) |
| readers | the General settings form shows the new field; the Files tab changes how it is told, not what it shows |

```mermaid
erDiagram
    GeneralSettings
```

New: the field `connection` (door 2); no entity, no relation. Items, pages and subscriptions live in memory only.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /updates` | `cid` (random id of the page, no secret), header `x-correlation-id` | event stream of `[name, "update", id, payload]`, heartbeat each 15 s | `200`, `401`, `403` | whoever may call REST: token when configured, Host rule; the rest `401` or `403` |
| `POST /updates/subscribe` | `topics: string[]`, the whole list of the page, at most 256 | `topics`: the accepted ones | `201`, `400`, `401`, `403` | the same, plus the Origin rule |
| `POST /updates/unsubscribe` | header `x-correlation-id` | `unsubscribed` | `201`, `401`, `403` | the same as subscribe |
| `GET /updates` (upgrade) | first message `{ token?, topics }`, later ones `{ topics }` | messages `[name, "update", id]` | `101`, `403`; closes with `4401` (token) or `1008` (bad message) | Host and Origin rules before the upgrade, token in the first message |
| `GET /general-settings`, `PUT /general-settings` | `connection` | `connection` | `200`, `400`, `401` | unchanged |
| `GET /workspaces/:id/files/changes` | - | removed | `404` | nobody |

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. how an item is asked for | topic `<Name>.*.<id>`, `id` = `encodeURIComponent` with `.` written `%2E`; for a folder `Name` is `WorkspaceFolder` and `id` is the JSON `[workspaceId, dir]`; decaf's dispatcher adds a last `.*` | `<Name>.*` (decaf's default) - every page would get the folders of every workspace |
| 2. stored type | `GeneralSettings.connection: "sse" \| "websocket"`, `@required()`, default `"sse"` | an environment variable or a constant - the owner wants it in the database |
| 3. credentials header | `app.enableCors({ origin: corsOrigins, credentials: true })` when the list is not empty | leave it out - decaf's connector always sends `credentials: "include"`, and the browser refuses SSE from the development page to the server (proven, `evidence/PROBE.md`) |
| 4. plugin contract | `HarnessPlugin.connection?: ConnectionType`; server side `Service.get("harness-update-sources").register(source)` with `{ name, check(id), open(id, changed) }` | a new method in the plugin context - four more files for the same effect |
| 5. removed route | `GET /workspaces/:id/files/changes` answers `404` | keep both - two ways to the same thing, and the old one opens a connection for each panel |

- Nothing else in this change is hard to reverse

## Criteria

### S1: the server tells a page what it asked for, and nothing else (P1)

**Acceptance Criteria**

1. WHEN a page asked for a folder and a file is created in it THEN the system SHALL send `["WorkspaceFolder","update",<id>]` to that page within 2 s, over SSE and over WebSocket
2. The system SHALL send a page only the items it asked for
   - asked `.` of w1; a file created in `src` of w1 -> nothing; in `.` of w2 -> nothing; a stored record of another model changed -> nothing
3. IF a topic has no source, or its check refuses it, THEN the system SHALL leave it out of the accepted list and keep the others
   - unknown workspace -> out; `../x` -> out; `/etc` -> out; a link that leaves the workspace -> out; `Session.*.x` -> out; `WorkspaceFolder.*` (no item) -> out; `.` in the same request -> accepted
4. IF a page asks for more than 256 items THEN the system SHALL refuse with `400`, or close the WebSocket with `1008`
5. IF a token is configured and the request has none or another THEN the system SHALL answer `401` over SSE and close with `4401` over WebSocket, and start no watch
6. IF the Host or, for the subscription and the upgrade, the Origin is not allowed THEN the system SHALL answer `403`
7. The system SHALL put the token in no address and no log line, for both types
8. IF opening a source fails THEN the system SHALL log it and keep the server and the other items running

### S2: a watch lives as long as somebody listens (P1)

**Acceptance Criteria**

9. WHEN an item starts for a connected page THEN the system SHALL send it once, after its watch runs
10. WHEN a page changes its list THEN the system SHALL start the added items and end the ones nobody else asks for, on the same connection
11. WHILE two pages ask for the same folder, by the same type or by both, the system SHALL keep one watch, and SHALL end it when the last one leaves
12. IF a page subscribes and never connects THEN the system SHALL start no watch
13. WHEN the plugin that owns a source is turned off THEN the system SHALL end every watch of that source

### S3: the page has one entry, whatever carries it (P1)

**Acceptance Criteria**

14. WHEN items are observed with one type THEN the system SHALL hold one connection of that type for the page, opened by the first item and closed by the last
15. WHILE items are observed with both types the system SHALL hold one connection of each, and each delivers its own
16. WHEN the server restarts THEN the page SHALL connect again by itself, with a wait of 1 s that doubles up to 10 s, and SHALL receive each item once and then its later changes, for both types
17. The connection classes SHALL import nothing of Angular
18. WHERE a plugin declares `connection` the system SHALL use it for that plugin, whatever the stored value; without it the stored value holds
    - stored `sse`, declared `websocket` -> `websocket`; stored `websocket`, none -> `websocket`; stored `websocket`, declared `sse` -> `sse`

### S4: the type is a setting (P1)

**Acceptance Criteria**

19. WHEN the user picks a type in Settings > General THEN the system SHALL store it in `GeneralSettings`, and SHALL answer it after a server restart
20. IF the value is not `sse` or `websocket` THEN the system SHALL refuse with `400` naming `connection`; a row stored before the field existed SHALL read as `sse`
21. WHEN the user opens Settings > General THEN the system SHALL show the field with both options and the text that it applies after the page is loaded again, in English and Portuguese

### S5: the Files tab uses it, and only it (P1)

**Acceptance Criteria**

22. WHEN a file is created, renamed or deleted outside the application in a folder shown by the Files tab THEN the system SHALL show the change without a click
23. WHEN the user opens or closes a folder of the tree THEN the tab SHALL start or stop observing that folder; hidden or closed, it SHALL observe none
24. IF the tree route answers `404` and the core list answers THEN the tab SHALL keep its reduced mode of a plugin that is off, as today
25. The conversation, terminal, git, notices, browser, workflow and files extras SHALL keep their present connections and code

## Owner validation

In the browser, with the Network tab open and filtered by `updates`, the Files tab open on a workspace with a folder expanded. To
create a file, use a terminal outside the application: `touch <folder>/new.txt`. Conversation, terminal and the others keep their own connections: ignore them.

| | Do | See on the screen | See in the Network tab |
| --- | --- | --- | --- |
| (a) SSE stored | Settings > General > Connection: Server-sent events. Load the page again, open Files, create a file | the file appears by itself in about a second | one `updates?cid=...` that stays open, and `updates/subscribe`; no `files/changes` |
| (b) WebSocket stored | the same with WebSocket; load the page again; create a file | the same | one `updates` with status 101 (filter WS), whose Messages list shows the folder; no `updates?cid=` |
| (c) Files declares WebSocket, SSE stored | store Server-sent events; in `plugins/files/src/ui/plugin.ts` add `override readonly connection = CONNECTION_TYPE.WEBSOCKET;`, wait for the rebuild, load again; undo it after | the same | `updates` with status 101, although the setting says SSE |
| (d) server restarted | with (a) and then with (b): stop the server, create a file, start the server, wait up to 10 s; then create another | the first file appears after the return without a click; then the second | the old line ends and a new one opens |

## Out of scope

| Excluded | Why |
| --- | --- |
| conversation, terminal, git, notices, browser, workflow, files extras | owner: they stay exactly as they are |
| deleting the old WebSocket (`src/backend/server/live` and the rest) | other consumers still name it; goes with the last one |
| the change of type without loading the page again | see Assumptions; it would move open items between adapters for a value that rarely changes |
| sending data inside the update | the item is read by its own route; nothing to keep in order or replay |
| Angular specs written for this | owner's rule: no test only for the front end; existing specs that name removed code are adjusted |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| when a new type takes effect | when the page is loaded again | smallest code, no half-moved state; the field says so | n |
| a refused item | dropped and logged; the screen is not told | the tree route already answers `403` or `404` for the same folder and the screen shows that | n |
| `@decaf-ts/for-http` is used without being declared | it is installed as a dependency of `@decaf-ts/for-nest`; no manifest is touched | declaring it changes the lock file, an install the owner did not allow; open question 1 | n |
| Files ships with no declared type | it follows the setting | the request asks for the possibility and tests it in (c) | n |
| one failed `subscribe` right after a return | not tried again until the list changes or the next return | behaviour of decaf 1.2.0; the server answered the stream an instant before | n |

**Open questions:** none blocks; one stays open:

- `open` - declare `@decaf-ts/for-http` in `plugins/core/package.json` (optional peer) and in the root `package.json`. Recommended, with the next install.

## Differences from the source

None - no source draws a screen

## Skills

Read in this order by the implementer and the reviewer.

| Skill | Why |
| --- | --- |
| `harness-plugin` (with `references/decorators.md`) | two plugins change; `HarnessPlugin` gains a member |
| `harness-settings` | new field of the one settings model |
| `harness-ui-components` | the Files tab and where UI code of a plugin lives |
| `decaf-angular` | entry point for code of the library in the client |
| `decaf-angular-testing` | the specs of the tab and of the files client change |
| `typescript` (global) | subclasses of decaf's classes, whose private members cannot be redefined |
| `vitest` (global) | the server and shared tests |
| `security-check` (global, reviewer) | a new entry with token, Origin and a filter by item |
| `code-reviewer` (global, reviewer) | the review of the diff |

## Sources

- request of the owner, 2026-12-26 - binding - the eight points on one entry, the types, the stored default and the override
- `workdocs/ai/project/instructions.md`, "Live connection" and "Architecture before tests" - binding - one connection service, chosen in one place
- `workdocs/ai/specs/STATE.md`, AD-094 - binding - AD-088 to AD-090 are not followed; this plan also replaces AD-061
- `evidence/PROBE.md` - non-binding - user: "a probe in your scratchpad is fine" - what was run to prove the path
