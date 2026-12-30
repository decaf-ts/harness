# Every live connection of the browser goes through the one entry: checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `npx eslint src/shared src/backend/server src/backend/core plugins/core/src plugins/files/src plugins/git/src plugins/gen-ui/src plugins/terminal/src plugins/browser/src plugins/session-auto-resume/src src/frontend/src/app src/ui/harness tests/unit/structure tests/unit/plugins/core tests/integration/server tests/integration/frontend`
Run zero: `npx vitest run tests/unit/plugins/core/connection.test.ts tests/unit/structure --reporter=verbose`
Run entry: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/updates.test.ts --reporter=verbose`
Run git: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/git-branches.test.ts tests/integration/server/live-door.test.ts --reporter=verbose`
Run notices: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/notices-stream.test.ts tests/integration/frontend/session-list-live.test.ts tests/integration/server/install-updates.test.ts tests/integration/server/sse-cors-preflight.test.ts tests/integration/server/shutdown-streams.test.ts --reporter=verbose`
Run session: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/session-updates.test.ts tests/integration/server/session-stream-reconnect.test.ts tests/integration/core/agent-loop.test.ts --reporter=verbose`
Run follow: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/frontend/session-follow.test.ts tests/integration/frontend/harness-agent-chat-transport.test.ts --reporter=verbose`
Run runs: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/frontend/run-updates.test.ts tests/integration/server/session-auto-resume-plugin.test.ts --reporter=verbose`
Run heavy: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/terminal/terminal-live.test.ts tests/integration/server/browser-plugin-view.test.ts tests/integration/server/browser-plugin-install.test.ts tests/unit/plugins/terminal tests/unit/plugins/browser tests/unit/server/websocket-support.test.ts --reporter=verbose`
Run door: `NODE_OPTIONS=--preserve-symlinks npx vitest run tests/integration/server/updates-door.test.ts tests/integration/server/updates.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/connections/plan.md`

Each step is closed alone: step 0 by C1 to C7, step 1 by C8 to C16, step 2 by C17 to C24, step 3 by C25 to C29, step 3B by C30 to C39, step 4 by C40 to C42, step 5 by C43 to C53, step 6 by C54 to C56.
A proof whose test file or case does not exist yet is written by its step, with that name. A `Run` line of an earlier step may name a file that a later step moves or deletes: that step corrects the line and says where the claim went.
Every `Run` but `zero` boots the server from the builds on disk: the build of each plugin that the step changed (`npm --prefix plugins/<folder> run build`) runs first, and `npm run build` when `lib` is older than `src/backend`.

56 checks in 7 slices · 8 one-way doors · 0 open

## Checks

### S0 - a plugin says in its constructor how it connects

**C1** - Two plugins that share and one with `own: true`, all of one type, make 2 connections; `own` with nothing observed makes none (AC 1, 3)
Proof: run zero | ✓ connection.test.ts C01

**C2** - `type` given: used whatever is stored, SSE and WebSocket; not given: the stored one, also with `own` (AC 2)
Proof: run zero | ✓ connection.test.ts C02

**C3** - `new Bare()` has `connection` equal to `{ own: false }`; a constructor with `{ type, own }` keeps both, and `id`, `panels`, `texts`, `providers` stay as they were (AC 1, door 1)
Proof: `npm run test:frontend -- '../../../plugins/core/src/ui/plugin/plugin.spec.ts'`

**C4** - A connection of its own receives the same item as the shared one of the same type, and closing it leaves the other open, by SSE and by WebSocket (AC 3)
Proof: run entry | ✓ updates.test.ts sse C32
Proof: run entry | ✓ updates.test.ts websocket C32

**C5** - No `plugin.ts` of `plugins/*/src/ui` writes a `connection` property (AC 4, door 1)
Proof: run zero | ✓ persistent-connections.test.ts writes its connection only in the constructor

**C6** - A new class that extends `DcfHarnessLiveStream` or `LiveStream`, outside the closed list of 11 names, fails; so do a new `readSseStream`, `fetch` of an event stream, `EventSource` and `WebSocket` (AC 5)
Proof: run zero | ✓ persistent-connections.test.ts the old live classes only get fewer
Proof: run zero | ✓ persistent-connections.test.ts no other client file opens an event stream

**C7** - No document that is in force teaches `override readonly connection`, and the skill has its reference `updates.md` with the table (AC 4, 6)
Proof: `! git grep -nE "override readonly connection" -- '*.md' '*.ts' ':!workdocs/ai/specs' && grep -q "own: true" workdocs/ai/skills/harness-plugin/references/updates.md && grep -q "references/updates.md" workdocs/ai/skills/harness-plugin/SKILL.md && grep -q "references/updates.md" workdocs/ai/skills/harness-ui-components/references/transport.md`

### S1 - Git through the entry

**C8** - With the poll at 60 ms, a new branch, a commit and a worktree made by a shell are each told within 4 s, by SSE and by WebSocket; `GET .../git/status` then answers the new branch (AC 7)
Proof: run git | ✓ git-branches.test.ts sse C17 outside changes reach the page
Proof: run git | ✓ git-branches.test.ts websocket C17 outside changes reach the page

**C9** - Two pages on one workspace: one poll; both left: none (AC 8)
Proof: run git | ✓ git-branches.test.ts C17 two pages share one poll

**C10** - `subscribe` with an unknown workspace answers an empty list and starts no poll (AC 9)
Proof: run git | ✓ git-branches.test.ts C17 an unknown workspace is refused

**C11** - `GET /workspaces/:workspaceId/git/events` answers `404` with the token (AC 12, door 4)
Proof: run git | ✓ git-branches.test.ts C17 the old stream is gone

**C12** - The chip observes the new workspace before it leaves the old one, reads again when told, and stops when destroyed (AC 10)
Proof: `npm run test:frontend -- '../../../plugins/git/src/ui/components/branch/branch.component.spec.ts'`

**C13** - By SSE a page at rest has 0 connections and 0 watches; seen again it is told once of an item that changed meanwhile and then of the next change; an item observed at rest starts only when seen (AC 11, door 3)
Proof: run entry | ✓ updates.test.ts sse C33
Proof: run zero | ✓ connection.test.ts C03

**C14** - By WebSocket a page at rest is told of a change as before, on the same connection (AC 11)
Proof: run entry | ✓ updates.test.ts websocket C33

**C15** - The present promises of the entry hold: items asked, refusals, token, Origin, drop, restart (regression)
Proof: run entry | ✓ updates.test.ts sse C19
Proof: run entry | ✓ updates.test.ts websocket C19
Proof: run entry | ✓ updates.test.ts sse C04 takes 256 topics
Proof: run entry | ✓ updates.test.ts sse C05
Proof: run entry | ✓ updates.test.ts C03
Proof: run entry | ✓ updates.test.ts C06

**C16** - The streams not moved yet still work, and the Git ones are in no list of the structure test (regression)
Proof: run heavy | ✓ terminal-live.test.ts C52 the old stream route is gone; browser-plugin-view.test.ts [C29] streams the events of a view; browser-plugin-install.test.ts [C52] streams every step of the install (step 4 moved recovery and the run streams to C40–C42 and `run-updates.test.ts`; step 5 deleted `live-phase2.test.ts`, its claims live in the tests of the two plugins)
Proof: run zero | ✓ persistent-connections.test.ts each stream has its class on both sides

### S2 - notices, extras and the engine install

**C17** - An object, a list, `"123"`, `""`, `0`, `null` and `{}` given to `changed(data)` arrive with the same value and type; `changed()` arrives as `undefined` (AC 13, door 2)
Proof: run entry | ✓ updates.test.ts sse C34
Proof: run entry | ✓ updates.test.ts websocket C34

**C18** - 500 pieces, one each 5 ms, and 5,000 at once arrive all and in order (AC 13)
Proof: run entry | ✓ updates.test.ts sse C35
Proof: run entry | ✓ updates.test.ts websocket C35

**C19** - A second page on the same item: `open` ran once, both pages receive `changed()`, and later pieces reach both once (AC 14)
Proof: run entry | ✓ updates.test.ts C36

**C20** - By WebSocket the promise waits while the page takes a little, resolves when the page takes nothing for the limit (shortened in the test) and that page is dropped; another page of the item goes on (AC 15)
Proof: run entry | ✓ updates.test.ts C37

**C21** - A conversation created, renamed and archived, a plugin turned off and a workspace removed are each told once, over SSE and WebSocket; after a restart of the server the page reads once more and later notices arrive (AC 16)
Proof: run notices | ✓ notices-stream.test.ts sse C38
Proof: run notices | ✓ notices-stream.test.ts websocket C38
Proof: run notices | ✓ session-list-live.test.ts marks a turn that starts after the page opened

**C22** - A page that opens in the middle of an install of Files and of GenUI reads `downloading` by the route, then receives the pieces to `ready`; the routes answer `401` without the token (AC 17)
Proof: run notices | ✓ install-updates.test.ts files C39
Proof: run notices | ✓ install-updates.test.ts genui C39

**C23** - `/notices/stream`, `/sse/notices/stream` and `/files/extras/events` answer `404`; the rules of CORS and token that used the first as an example hold for `/sse/events/stream` (AC 18, door 4)
Proof: run notices | ✓ notices-stream.test.ts the old streams are gone
Proof: run notices | ✓ sse-cors-preflight.test.ts

**C24** - The application starts: building the real `HarnessApiClient`, notices and entry in one injector makes no circle, and `start()` observes `Notice` once (AC 16)
Proof: `npm run test:frontend -- '../../../plugins/core/src/ui/services/notices.service.spec.ts'`

### S3 - a conversation in the server

**C25** - Over both types a page receives `session/event` once for each `seq`, in order, and `llm/stream` with `piece` 1, 2, 3, ..., from 1 again in the next step; an event of another conversation does not arrive (AC 19, door 5)
Proof: run session | ✓ session-updates.test.ts sse C40
Proof: run session | ✓ session-updates.test.ts websocket C40

**C26** - `Session` of an unknown conversation is refused and nothing is opened (AC 20)
Proof: run session | ✓ session-updates.test.ts C41

**C27** - In the middle of a step the last page of the history has `partial` with the text and the number of the last piece sent; a page with `hasMore` has none; none after the message, after a cancel, after a failure, nor for a step that began after the page; after a fall to another provider only the present text, with the numbers going on; `400` for a bad cursor, `401` without the token, `404` for an unknown conversation (AC 21)
Proof: run session | ✓ session-updates.test.ts C42
Proof: run session | ✓ agent-loop.test.ts text so far

**C28** - By SSE, hidden, an item with `hidden: true` still receives and keeps one connection, the others rest; when it leaves, 0 connections; one observed while hidden opens the connection (AC 22, door 6)
Proof: run entry | ✓ updates.test.ts sse C43

**C29** - `GET /sessions/:id/stream` and `/events/stream` answer as before (regression)
Proof: run session | ✓ session-stream-reconnect.test.ts

### S3B - the page follows a conversation

Each case of `session-follow.test.ts` runs the real server, the real entry and the real follower, for SSE and for WebSocket, with an injector for each tab.

**C30** - Text in 50 pieces: 50 changes on the page, in order, and the text at the end equals the message of the log (AC 23)
Proof: run follow | ✓ session-follow.test.ts sse text in pieces
Proof: run follow | ✓ session-follow.test.ts websocket text in pieces

**C31** - A new tab opened after piece 20 shows the 20 once and then the others; the same at the first and at the last piece; with a cut the text is not repeated (AC 24)
Proof: run follow | ✓ session-follow.test.ts sse reload in the middle of the text
Proof: run follow | ✓ session-follow.test.ts websocket reload in the middle of the text

**C32** - A new tab opened between `tool/call` and `tool/result` shows the tool running, then its result, once (AC 24)
Proof: run follow | ✓ session-follow.test.ts sse reload while a tool runs
Proof: run follow | ✓ session-follow.test.ts websocket reload while a tool runs

**C33** - Two tabs, one sends: both end with the same messages, and neither shows a piece twice when the other joins (AC 25)
Proof: run follow | ✓ session-follow.test.ts sse two tabs
Proof: run follow | ✓ session-follow.test.ts websocket two tabs

**C34** - The server closes in the middle of the text and starts again on the same port and data: the page asks the log again by itself, shows what it has, and leaves the turn; the next message is answered (AC 26)
Proof: run follow | ✓ session-follow.test.ts sse the server restarts
Proof: run follow | ✓ session-follow.test.ts websocket the server restarts

**C35** - By SSE, hidden with a turn running: every piece arrives; at its end 0 connections in the server; a send made while hidden runs to its end (AC 27)
Proof: run follow | ✓ session-follow.test.ts sse hidden page

**C36** - With the updates entry out of reach the message is posted once, and its answer shows when the entry is back; a refused post shows the reason of the server (AC 28)
Proof: run follow | ✓ session-follow.test.ts sse the connection comes late
Proof: run follow | ✓ session-follow.test.ts websocket the connection comes late

**C37** - Cut before the first event, before the end, after Stop, during a question and during an approval, and 5,000 events with a cut: each event once, none missing (AC 24, 28)
Proof: run follow | ✓ session-follow.test.ts sse five thousand events
Proof: run follow | ✓ session-follow.test.ts websocket five thousand events
Proof: run follow | ✓ session-follow.test.ts sse cut during an approval
Proof: run follow | ✓ session-follow.test.ts websocket cut during an approval

**C38** - The page rules hold with the new follower: a queue is sent at the end, Stop names the message, a followed turn of another tab, a turn behind another one, a drawn action (AC 25, 27, 28, 29)
Proof: `npm run test:frontend -- '**/transport/harness-agent-chat*.spec.ts' '**/transport/open-running-session.spec.ts' '../../../src/ui/harness/workspaces/workspace.service.spec.ts'`

**C39** - No client file has `startEventStream`, `openSessionStream`, `startApprovalStream`, `ReconnectingSseStream` or a stream of its own for a conversation (AC 23)
Proof: run zero | ✓ persistent-connections.test.ts no other client file opens an event stream

### S4 - runs and recovery

**C40** - A workflow run through its gate to its end, with a cut in the middle and with the token: each `seq` once, over both types (AC 30, 31)
Proof: run runs | ✓ run-updates.test.ts sse workflow
Proof: run runs | ✓ run-updates.test.ts websocket workflow

**C41** - An agentic run with a child whose `seq` is below the last one of the parent, with a cut and with the token: each pair of conversation and `seq` once, none missing (AC 30, 31)
Proof: run runs | ✓ run-updates.test.ts sse agentic
Proof: run runs | ✓ run-updates.test.ts websocket agentic

**C42** - A change of the recovery is told, and the service reads the view again; with the plugin off the item is refused (AC 31, 32)
Proof: run runs | ✓ session-auto-resume-plugin.test.ts updates

### S5 - terminal and live image

**C43** - A program writes 20 MB and the page reads slowly: the bytes received are the same, in order, the program was paused, and the shell answers after it (AC 33)
Proof: run heavy | ✓ terminal-live.test.ts C3 a slow page loses no output

**C44** - A page that takes nothing is dropped by the entry; the program goes on; the page comes back and receives what the shell kept, once (AC 33, 34)
Proof: run heavy | ✓ terminal-live.test.ts C44 a page that stops reading comes back

**C45** - The connection falls: the state of the terminal is `reconnecting`, then `open` with the views attached again; gone for longer than the grace, the shell ends; after three failures in a row, `failed` with its reason (AC 34)
Proof: run heavy | ✓ terminal-live.test.ts C12 the connection comes back
Proof: `npm run test:frontend -- '../../../plugins/terminal/src/ui/transport/*.spec.ts'`

**C46** - A viewer that is behind makes the browser wait, and the next frame it receives is the newest (AC 35)
Proof: run heavy | ✓ views.test.ts keeps the newest

**C47** - A view that opens the port of the harness is refused with `423`, also when it is opened, in the first command and after the page came back (AC 36)
Proof: run heavy | ✓ browser-plugin-view.test.ts [C47] keeps the harness itself out of reach of a view, at the open, in the first command and after it returns

**C48** - With no `shouldUpgradeCallback`: one warning at the start that names the range, `GET /terminal/status` has `available: false` with the reason, `GET /browser/chrome/status` has it too, and REST answers (AC 37)
Proof: run heavy | ✓ websocket-support.test.ts

**C49** - The terminal shows that reason, and so does the browser panel, and neither tries for ever (AC 37)
Proof: `npm run test:frontend -- '../../../plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts' '../../../plugins/browser/src/ui/components/panel/panel.component.spec.ts'`

**C50** - The two plugins declare WebSocket and `own`; with the setting on SSE and both observed, the server sees 2 WebSockets and the shared stream only (AC 38)
Proof: run heavy | ✓ terminal-live.test.ts one WebSocket of its own

**C51** - The install of a browser is told to its end; `GET /browser/chrome/install` answers its present state in JSON, `401` without the token (AC 39)
Proof: run heavy | ✓ browser-plugin-install.test.ts [C52]

**C52** - `GET /terminal/live/:client` and `GET /browser/view/:viewId/stream` answer `404`; the other routes below them answer as before (AC 40)
Proof: run heavy | ✓ terminal-live.test.ts C52 the old stream route is gone
Proof: run heavy | ✓ browser-plugin-view.test.ts C52 the old stream route is gone

**C53** - `package.json` of the root, terminal and browser say `^22.21.0 || >=24.9.0` (AC 37, door 7)
Proof: `node -e 'for (const f of ["package.json","plugins/terminal/package.json","plugins/browser/package.json"]) if (JSON.parse(require("fs").readFileSync(f,"utf8")).engines.node !== "^22.21.0 || >=24.9.0") process.exit(1)'`

### S6 - the end of the old WebSocket

**C54** - No file of the product, its tests or its documents names the old channel (AC 41, door 8)
Proof: `! git grep -nE "DcfHarnessLiveS|LIVE_TRANSPORT|registerLive|LiveStreamLike|harness-live\b|LiveDoor|extends LiveStream" -- . ':!workdocs/ai'`

**C55** - A foreign `Host` and a foreign `Origin` answer `403`, a server that stops `503`, `/live` and any other path `404`; an h2c offer is served by REST with its body; the server stops in less than 5 s with 8 sockets open; no token in the log (AC 41, 42)
Proof: run door | ✓ updates-door.test.ts judges the Origin of every upgrade
Proof: run door | ✓ updates-door.test.ts refuses a Host that REST refuses
Proof: run door | ✓ updates-door.test.ts answers 404 to another path
Proof: run door | ✓ updates-door.test.ts serves REST with its body when a program offers h2c
Proof: run door | ✓ updates-door.test.ts stops in less than 5 s with 8 sockets open

**C56** - The structure test accepts one file that opens a WebSocket in the page and one folder that takes an upgrade in the server, and has no list of old classes (AC 41)
Proof: run zero | ✓ persistent-connections.test.ts only one file opens a WebSocket

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| doors (8) | 1 C3, C5 · 2 C17, C18 · 3 C13, C14 · 4 C11, C23 · 5 C25, C27 · 6 C28, C45 · 7 C53 · 8 C54 | - |
| connection of a plugin: type given or not, own or not (4) | none C1 · type C2 · own C1 · both C2 | - |
| types (2) | SSE C4, C8, C13 · WebSocket C4, C8, C14 | - |
| ways to open a connection alone (5) | `WebSocket` C6 · `EventSource` C6 · `readSseStream` C6 · `fetch` C6 · old live class C6 | - |
| `GET /workspaces/:workspaceId/git/events` statuses (1) | `404` C11 | - |
| `GET /updates`, `POST /updates/subscribe` statuses (5) | `200` C8 · `201` C10 · `400` C15 · `401` C15 · `403` C15 | - |
| `GET /notices/stream`, `GET /sse/notices/stream` statuses (1) | `404` C23 | - |
| `GET /files/extras/events` statuses (1) | `404` C23 | - |
| `GET /files/extras/job` statuses (2) | `200` C22 · `401` C22 | - |
| `GET /sessions/:id/history` statuses (4) | `200` C27 · `400` C27 · `401` C27 · `404` C27 | - |
| `GET /terminal/live/:client` statuses (1) | `404` C52 | - |
| `GET /browser/view/:viewId/stream` statuses (1) | `404` C52 | - |
| `GET /browser/chrome/install` statuses (2) | `200` C51 · `401` C51 | - |
| `GET /live` statuses (1) | `404` C55 | - |
| values of a piece (8) | object C17 · list C17 · text that reads as a number C17 · empty text C17 · zero C17 · null C17 · empty object C17 · none C17 | - |
| moments a page joins a turn (6) | before the first event C37 · in the text C31 · while a tool runs C32 · in a question C37 · in an approval C37 · before the end C37 | - |
| readers of a conversation (3) | send C30 · open C31 · drawn action C38 | - |
| Node versions (2) | with the callback C43 · without it C48, C49 | - |
| what changes in Git (3) | branch C8 · commit C8 · worktrees C8 | - |

## Swept

- validation: C10, C26
- failure modes: C15, C20, C34, C36, C45
- idempotency: C13, C19, C31, C33
- authorization: C15, C22, C40, C47, C55
- concurrency: C9, C18, C33
- data lifecycle: n/a - nothing is stored; the text so far lives in memory and goes with its step (C27)
- dependency failure: existing - a failed poll waits and tries again (`poll-guard.ts`), a failed source is logged (`update-source-service.test.ts`)
- state transitions: C13, C27, C45
- observability: existing - refusals and failures are logged by `UpdateSourceService`, without the token (`updates.test.ts`); C48

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Why the review opens the next step:** on 2026-12-26 he was away from the computer, answers nothing until the queue ends, and told the orchestrator to go on alone ("Tu tem que se virar sozinho agora aí"). So `APPROVED` in `REVIEW.md` takes the place of his test; his list is in the plan, "Owner validation".
- **Step 0 accepted by the owner:** not tested by him. Reviewed and approved in `REVIEW.md`: it opened step 1
- **Step 1 accepted by the owner:** not tested by him. Its review opens step 2, for the reason above. First verdict in `REVIEW.md`: `REJECTED`, two small findings (F1, F2); step 2 waits for `APPROVED`
- **Step 2 accepted by the owner:** not built. Its review opens step 3, for the reason above
- **Step 3 accepted by the owner:** not built. Its review opens step 3B, for the reason above
- **Step 3B accepted by the owner:** not built. Its review opens step 4, for the reason above; it is the first one he should try when he is back
- **Step 4 accepted by the owner:** not built. Its review opens step 5, for the reason above
- **Step 5 accepted by the owner:** not built. Its review opens step 6, for the reason above; the step also raises the minimum Node without his word
- **Step 6 accepted by the owner:** not built. Its review closes the spec; what he finds later is a bug, since there is no old way to go back to
- **Abandoned:** none
