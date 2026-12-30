# One entry for updates, proven with the Files plugin: checks

Build: `npm run build`; `npm run build:plugins`; `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend/server src/backend/core plugins/core/src plugins/files/src`
Run unit: `npx vitest run tests/unit/shared/updates.test.ts tests/unit/core/updates/update-source-service.test.ts tests/unit/plugins/files/file-watch-service.test.ts tests/unit/plugins/core/general-settings.test.ts tests/unit/plugins/core/connection.test.ts tests/unit/structure --reporter=verbose`
Run server: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/updates.test.ts tests/integration/plugins/model-settings.test.ts tests/integration/server/live-door.test.ts tests/integration/frontend/live-phase2.test.ts --reporter=verbose`
Run screen: `npm run test:frontend -- '../../../plugins/files/src/ui/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/live-connection-files/plan.md`

The integration tests boot the server from `lib` and the built plugins: the two build commands run first. `updates.test.ts` starts
the real server with the files plugin and drives it with the real `ConnectionAdapter`, which has no Angular. Each case of S1 to S3
runs for `sse` and for `websocket` (`describe.each`), and its title begins with the number of the check in two digits
(`C01`, so that it is not found inside `C12`).

27 checks in 5 slices · 5 one-way doors · 1 open, of which 0 block

## Checks

### S1 - the server tells a page what it asked for, and nothing else

**C1** - A file created in a folder asked for sends exactly `["WorkspaceFolder","update",<id>]` within 2 s, by SSE and by WebSocket (AC 1)
Proof: run server | ✓ updates.test.ts sse C01
Proof: run server | ✓ updates.test.ts websocket C01

**C2** - With only `.` of w1 asked, a change in `src` of w1, in `.` of w2 and a saved `Session` send nothing in 1 s (AC 2)
Proof: run server | ✓ updates.test.ts sse C02
Proof: run server | ✓ updates.test.ts websocket C02

**C3** - Of eight topics asked together, only `.` of w1 is accepted; unknown workspace, `../x`, `/etc`, a link that leaves, `Session.*.x`, `WorkspaceFolder.*` and text that is no topic are out (AC 3)
Proof: run server | ✓ updates.test.ts C03

**C4** - 256 topics are taken; 257 answer `400` by SSE and close the WebSocket with `1008` (AC 4)
Proof: run server | ✓ updates.test.ts sse C04
Proof: run server | ✓ updates.test.ts websocket C04

**C5** - No token and a wrong token: `401` on `GET /updates` and on `subscribe`, close `4401` on the WebSocket, 0 watches (AC 5)
Proof: run server | ✓ updates.test.ts sse C05
Proof: run server | ✓ updates.test.ts websocket C05

**C6** - A foreign Host on `GET /updates`, a foreign Origin on `subscribe` and either on the upgrade answer `403` (AC 6)
Proof: run server | ✓ updates.test.ts C06

**C7** - The token appears in no request address and in no log line of a whole session of either type (AC 7)
Proof: run server | ✓ updates.test.ts sse C07
Proof: run server | ✓ updates.test.ts websocket C07

**C8** - A source whose `open` rejects is logged; another item of the same page still arrives and no rejection stays unhandled (AC 8)
Proof: run unit | ✓ update-source-service.test.ts C08

**C9** - A page of an origin listed in `HARNESS__CORS__ORIGINS` gets `Access-Control-Allow-Credentials: true` with its own origin; another origin gets no allow header (door 3)
Proof: run server | ✓ updates.test.ts C09

**C10** - The item survives the topic and back for `src.d`, `a/b c`, `ação`, `.` and a path of 600 characters; the topic has no `.` in its last part (door 1)
Proof: run unit | ✓ updates.test.ts C10

### S2 - a watch lives as long as somebody listens

**C11** - The first message of an item comes after its watch runs: a file created just after that message is always told (AC 9)
Proof: run unit | ✓ update-source-service.test.ts C11

**C12** - Adding `src` and leaving `.` on an open page: `src` is said, `.` is no longer told, watches go 1, 2, 1, and the server saw one connection (AC 10)
Proof: run server | ✓ updates.test.ts sse C12
Proof: run server | ✓ updates.test.ts websocket C12

**C13** - One page by SSE and one by WebSocket on the same folder: 1 watch, both told; one leaves: 1; the last leaves: 0 (AC 11, AC 15)
Proof: run server | ✓ updates.test.ts C13

**C14** - `subscribe` with no stream after it starts 0 watches (AC 12)
Proof: run server | ✓ updates.test.ts C14

**C15** - Turning the files plugin off with a page listening ends its watches (0) and leaves the connection open (AC 13)
Proof: run server | ✓ updates.test.ts C15

**C16** - A source that is still opening when its last page leaves is closed as soon as it opens (AC 11)
Proof: run unit | ✓ update-source-service.test.ts C16

**C17** - A workspace takes 1024 watched folders and refuses the next with `429`; 65 pages on one folder count as one (domain change)
Proof: run unit | ✓ file-watch-service.test.ts C17

### S3 - the page has one entry, whatever carries it

**C18** - Three items of one type open one connection; it closes when the third leaves, and another item opens it again (AC 14)
Proof: run server | ✓ updates.test.ts sse C18
Proof: run server | ✓ updates.test.ts websocket C18

**C19** - The server stops and starts on the same port: a file created meanwhile is told by the first message after the return, and a later one too, within 15 s (AC 16)
Proof: run server | ✓ updates.test.ts sse C19
Proof: run server | ✓ updates.test.ts websocket C19

**C20** - `ConnectionAdapter.ts`, `WebSocketDispatcher.ts` and `src/shared/updates.ts` import nothing of `@angular/*` (AC 17)
Proof: run unit | ✓ connection.test.ts C20

**C21** - The type in use for the three pairs of AC 18, and for a stored value that could not be read (`sse`) (AC 18)
Proof: run unit | ✓ connection.test.ts C21

### S4 - the type is a setting

**C22** - `PUT /general-settings` with `connection: "websocket"` answers it, and `GET` answers it after a restart (AC 19)
Proof: run server | ✓ model-settings.test.ts C22

**C23** - `connection: "carrier-pigeon"` is refused with `400` and a text that starts with `connection`; a stored row without the field reads `sse` (AC 20, door 2)
Proof: run unit | ✓ general-settings.test.ts C23

**C24** - Settings > General shows Connection with its two options and the help text about loading the page again, in English and in Portuguese (AC 21)
Proof: walk - open Settings > General in each language and read the field

### S5 - the Files tab uses it, and only it

**C25** - The tab observes the folders it shows, starts and stops with the tree, observes none when hidden, lists a folder again when told, and keeps its reduced mode on a tree `404`: the watch cases the spec already has, moved from `watch()` to `observe()`, no other added (AC 23, AC 24)
Proof: run screen | ✓ tab.component.spec.ts C25

**C26** - Scripts (a) to (d) of the plan's `## Owner validation` give what their table says (AC 22, AC 18)
Proof: walk - the four rows of the table, by the owner

**C27** - The structure rules of plugins, imports and tagged connections hold; the other streams of `live-phase2` and the entry rules of `live-door` pass unchanged; the old route answers `404` (AC 25, door 4, door 5)
Proof: run unit | ✓ plugin-structure.test.ts
Proof: run unit | ✓ persistent-connections.test.ts
Proof: run unit | ✓ import-boundaries.test.ts
Proof: run server | ✓ live-phase2.test.ts
Proof: run server | ✓ live-door.test.ts
Proof: run server | ✓ updates.test.ts C27

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| connection types (2) | sse C1, C2, C4, C5, C7, C12, C18, C19 · websocket C1, C2, C4, C5, C7, C12, C18, C19 | - |
| refused topics, AC 3 (7) | unknown workspace C3 · `../x` C3 · `/etc` C3 · link C3 · `Session.*.x` C3 · no item C3 · no topic C3 | - |
| must not arrive, AC 2 (3) | other folder C2 · other workspace C2 · stored record C2 | - |
| choice of type, AC 18 (4) | sse + websocket C21 · websocket + none C21 · websocket + sse C21 · unreadable C21 | - |
| `GET /updates` statuses (3) | 200 C1 · 401 C5 · 403 C6 | - |
| `POST /updates/subscribe` statuses (4) | 201 C3 · 400 C4 · 401 C5 · 403 C6 | - |
| `POST /updates/unsubscribe` statuses (3) | 201 C18 · 401 C5 · 403 C6 | - |
| upgrade `/updates` (4) | 101 C1 · 403 C6 · 4401 C5 · 1008 C4 | - |
| `/general-settings` statuses this changes (2) | 200 C22 · 400 C23 | - |
| `GET /workspaces/:id/files/changes` statuses (1) | 404 C27 | - |
| doors (5) | 1 C10 · 2 C23 · 3 C9 · 4 C27 · 5 C27 | - |
| stored entity `GeneralSettings` (1) | C22, C23 | - |
| end of a watch (5) | item left C12 · page left C13 · plugin off C15 · left while opening C16 · server stop C19 | - |
| owner's scripts (4) | a C26 · b C26 · c C26 · d C26 | - |

## Swept

- validation: C3, C4, C10, C23
- failure modes: C8, C16, C19
- idempotency: C18 - the whole list is sent each time, so asking twice changes nothing
- authorization: C2, C3, C5, C6, C7, C9; `401` of `/general-settings` is the existing guard of every REST route
- concurrency: C11, C13, C16
- data lifecycle: C22 - nothing else is stored; items and pages live in memory
- dependency failure: C8, C21
- state transitions: C12, C15, C18, C19
- observability: C7, C8

## Handoff

- **Settled mid-build:** no loose strings (owner, in the implementer task): types, name and event are constants
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** none
- **Walked:** C24 (Settings > General, en and pt), C26 (rows a to d, by the implementer; the owner validates after): `evidence/after-walk.md`
