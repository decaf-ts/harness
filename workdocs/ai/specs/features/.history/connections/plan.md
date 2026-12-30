# Every live connection of the browser goes through the one entry

**Approved**: 2026-12-26 - user: "Fechado, escreve isso aí" (shape and order), and "Pronto, então já bota na fila também" (start). Since 2026-12-26 the review of a step opens the next one: the owner is away and told the orchestrator to go on alone. What he must try waits in "Owner validation".

## Problem

The browser still has a connection for almost each thing that arrives by itself, and each screen opens, reads and repairs its own. A tab of the Workspace page with
everything on holds six event streams, and a browser gives six connections to a server, for all its tabs together: the seventh request waits for ever
(`BUG-23-12-2026-11`). A turn started in another tab does not show (`BUG-25-12-2026-02`), and two streams forget the password (`BUG-25-12-2026-12`).

When this ships, a screen only says "tell me about this item"; a tab has one shared connection, and the terminal and the live image have one each, outside the limit of
six when they use WebSocket. Whoever writes a plugin decides this from the skill, in one constructor, without asking.

## Shape

It reuses the entry of `workdocs/ai/specs/.history/live-connection-files/`: `HARNESS_UPDATES`, `ConnectionAdapter`, `UpdateSourceService`, `UpdateSubscriptions`, `WebSocketUpdates`, and the
services that already produce each stream. The rules that change an outcome run in the server and in classes without Angular, which Vitest reaches from `tests/`.

1. `super({ connection: { type, own } })` -> `HarnessPlugin` (exists) - holds the values and their defaults; no constructor means "share, type of the setting"
2. `provideHarnessPlugins` (exists) - gives each plugin its `HARNESS_UPDATES`, made from its connection and its id
3. `DcfHarnessConnectionService` (exists) - picks the type, then the shared adapter of that type, or one for this plugin when `own`
4. `ConnectionAdapter` (exists) - one connection, opened by the first item and closed by the last; by SSE it also lets go while the page is hidden
5. `UpdatesController`, `WebSocketUpdates`, `UpdateSubscriptions` (exists) - the same way in for both types; an own connection is one more page to them
6. `UpdateSourceService` (exists) -> a source for each stream (new, one small class each) - checks the item, opens it once, tells the pages that asked
7. out: `changed()` or `changed(data)` in the screen (exists)

```mermaid
flowchart LR
    P[HarnessPlugin] -- 1 --> V[provideHarnessPlugins]
    V -- 2 --> C[DcfHarnessConnectionService]
    C -- "3. shared, by type" --> A[ConnectionAdapter]
    C -- "3. own, by type and plugin" --> B[ConnectionAdapter]
    A -- 4 --> U[UpdatesController, WebSocketUpdates, UpdateSubscriptions]
    B -- 4 --> U
    U -- 5 --> S[UpdateSourceService]
    S -- 6 --> F[source of the stream]
    F -- "7. changed(data)" --> S
```

**What the entry gains, for steps 2 to 5.** Today an update says only "changed". `changed` gains an optional value, and gives back a promise (step 2); an item may ask to stay while the page is hidden (step 3) and to be told when it is lost (step 5). Nothing else:

| Call | Means | Who uses it |
| --- | --- | --- |
| `changed()` | "read the present state": sent by the entry when an item starts, after a drop and after a takeover, and by a source with nothing else to say | files, git, and everybody after a drop |
| `changed(data)` | one piece, in order, not stored and never sent again | notices, extras, conversation, runs, terminal, image |
| `await changed(data)` | resolves when the pages took it, or were dropped; a page that takes nothing for 10 s is dropped | terminal, image: the program waits |

There is no replay, no cursor and no class for each stream in the entry. The rule of a screen with pieces is one: at each `changed()` read the state by its route, keep the pieces that arrive meanwhile, then
drop those the state already has (by their number). What came before the first `changed()` is ignored. Three facts of the code make this rule necessary:

- `open` of a source runs once for all pages. A second page gets only `changed()`, so a state that a service sends when somebody subscribes does not reach it: each stream needs a route to read.
- `changed()` goes to every page of the item. A tab that joins makes the first tab read again: to read twice must change nothing on the screen, and `changed()` alone does not mean that the connection fell.
- A refused item is silence: `observe` has no error. A screen that has to say why asks its own route, which answers `401` or `404`. Keys and clicks stay on the routes they have, and the image stays base64 text (assumptions 2 and 3).

**Streams.** Sizes and rates come from the code and `evidence/PROBE.md`.

| Stream, step | Item | Carries, how much | Order | After a drop | Connection |
| --- | --- | --- | --- | --- | --- |
| folder of a workspace, done | `WorkspaceFolder` `[workspace, dir]` | nothing; when it changes | no | list again | shared |
| Git, 1 | `GitWorkspace` workspace | nothing; at most one each 30 s | no | read again | shared |
| notices, 2 | `Notice` `all` | under 200 B; some for each turn | by `rev` | read once, as today | shared |
| files extras, drawing engine install, 2; browser install, 5 | `FilesExtra`, `GenuiEngine`, `BrowserInstall` `all` | the whole job, under 1 kB; some each second while it installs | last wins | read the job by its route (new for files and browser) | shared; the browser one goes by the connection of its plugin |
| conversation, 3 and 3B; action of a drawn screen, 3B | `Session` session, only while a turn runs | events of the log with `seq`; text pieces of 300 B with their number, tens each second | yes | log after the last `seq`, and the text of the step so far | shared |
| workflow run, 4 | `WorkflowRun` run | events with `seq`, 1 kB; text pieces | yes | `GET /workflows/runs/:id/events?after=` | shared |
| agentic run, 4 | `AgenticRun` run | events of several conversations, 1 kB; `seq` belongs to the conversation, not to the run | yes, in each conversation | the view of the run and the events of each conversation of it | shared |
| recovery, 4 | `Recovery` `all` | nothing; rare | no | read the view | shared |
| terminal, 5 | `Terminal` page id | output of programs, up to MB each second | yes | attach again, which replays | own |
| live image, 5 | `BrowserView` `[view id, session id]` | frames of about 130 kB, up to tens each second | last wins | the view says its state | own |

Nobody in the browser opens `approvals/stream` (its client method has no caller), `interactions/stream`, `jobs/stream` or `workspaces/stream`. The routes are documented for programs outside the
page, so they stay (assumption 4). The Changes tab asks Git every 2 s and the log every 2.5 s: not a connection, not touched.

**Connections of one tab** (Workspace page, Files, Git, terminal and browser panels on, a turn running; setting SSE):

| | Before | after 1 | after 2 | after 3B | after 5 |
| --- | --- | --- | --- | --- | --- |
| event streams of the visible tab | 6 | 5 | 4 | 3 | 1 |
| event streams of the same tab when hidden | 4, and 1 for Git in the whole browser | 3 | 3 | 3 | 1 while the turn runs, then 0 |
| WebSocket (outside the six) | 0 | 0 | 0 | 0 | 2 |

The recovery card opens nothing today: nobody calls `HarnessRecoveryService.ensureStarted`. The screens of a workflow run and of an agentic run have no route in the application of today. They are moved all the same, because the screens
exist and are exported, and would otherwise keep a stream with no token. A hidden tab with no turn and no panel open has 0 from step 1 on, and 1 with the terminal plugin until step 5. Six windows visible at once, each with SSE, still use the six. That is the nature of SSE; the way out is the WebSocket of Settings > General.

**A slow reader.** In a shared connection a page more than 1 MiB behind (about 4 million characters by SSE) is dropped, comes back by itself and reads the present state. In an own
connection the source waits, so nothing is lost and only that page waits. **Limits, token, Origin and Host** do not change: 256 items for a connection, 1 MiB for a message of the page, token in a header or in the first
message, `403` and `401` as today; an own connection passes by the same door. **A plugin turned off**: its source leaves and its items end (server), its injector is destroyed and its screens stop (page), so an own
connection closes with its last item and a shared one stays for the others.

**Changes underneath**

| Front | What changes |
| --- | --- |
| stored data | nothing to migrate; `GeneralSettings.connection` stays |
| domain | "update" meant "changed, read again"; from step 2 it may carry a piece. Only new sources use it |
| readers | Git: the branch chip; later the readers of each stream, in its step |

Data: none - items, pages and pieces live in memory only.

## Surface

| Route | In | Out | Status | Who |
| --- | --- | --- | --- | --- |
| `GET /workspaces/:workspaceId/git/events` (step 1) | - | removed | `404` | nobody |
| `GET /updates`, `POST /updates/subscribe` | item `GitWorkspace` | the same as today | `200`, `201`, `400`, `401`, `403` | whoever may call REST |

| `GET /notices/stream`, `GET /sse/notices/stream` (step 2) | - | removed | `404` | nobody |
| `GET /files/extras/events` (step 2) | - | removed | `404` | nobody |
| `GET /files/extras/job` (step 2) | - | `FilesExtraJob`, the present state of the install | `200`, `401` | whoever may call REST |
| `GET /sessions/:id/history` (step 3) | as today | as today, and `partial?: { stepId, pieces, blocks: [{ type, text }] }` in the last page while a step writes | `200`, `400`, `401`, `404` | as today |
| `GET /terminal/live/:client` (step 5) | - | removed; the `POST` routes below it stay | `404` | nobody |
| `GET /browser/view/:viewId/stream` (step 5) | - | removed; the commands stay | `404` | nobody |
| `GET /browser/chrome/install` (step 5) | - | `IBrowserInstallEvent` in JSON, the present state; it was a stream | `200`, `401` | whoever may call REST |
| `GET /live` (step 6) | - | removed | `404` | nobody |

These stay, for programs outside the page: `events/stream`, `sessions/:id/stream`, `workflows/runs/:id/stream`, `agents/runs/:id/stream`, `session-auto-resume/stream`, and those of assumption 4.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. how a plugin says its connection | `constructor() { super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } }); }`; both optional; no constructor means share | `override readonly connection = ...` - the owner decided; it leaves in the same change |
| 2. a piece in an update (step 2) | server `changed(data?): Promise<void>`; page `observe(name, id, (data?) => void)`; message `[name, "update", id, { data }]`, and `{}` or nothing in the fourth place for `changed()` alone | a class for each stream - refused before; replay in the entry - the log and the services already have it |
| 3. a hidden page lets go of SSE (step 1) | `ConnectionAdapter.rest(hidden)`, called by the service 250 ms after the page is hidden and at once when it is seen | keep the election between tabs of the Git plugin - 230 lines for one stream, and each tab would still hold its own for the others |
| 4. removed route | `GET /workspaces/:workspaceId/git/events` answers `404` | keep both - no old and new path side by side |

| 5. how a conversation goes on (step 3) | each `llm/stream` has `piece: number`, from 1 in each step; `partial` in the last page of `GET /sessions/:id/history` | a route of its own - two reads could show the step twice or not at all; each piece in the log - a write for each |
| 6. options of an item (steps 3 and 5) | `observe(name, id, changed, { hidden?: boolean, lost?: () => void })` | the entry keeping every item of a hidden page - each hidden tab would hold one of the six; no `lost` - the terminal and the image would look alive with the server gone |
| 7. minimum Node (step 5) | `"node": "^22.21.0 \|\| >=24.9.0"` in the root package, and in those of terminal and browser | `>=24.9` - leaves out the 22 line, which works; the server refusing to start on another Node - the rest of it works there |
| 8. the old way in leaves the plugin API (step 6) | `registerLive` of the bundle context and `LiveStream`, `requiredText`, `LiveLink`, `LiveMessage`, `LiveSource` of `@decaf-ts/harness-plugin-sdk/backend` are gone | keep them empty - a plugin would register a stream that nobody hears |

- Nothing else in this change is hard to reverse

## Criteria

### S0: a plugin says in its constructor how it connects (P1)

It ends when the entry obeys the constructor, and the skill lets anybody choose alone. Files has nothing special, so it writes no constructor and keeps sharing.

**Acceptance Criteria**

1. WHERE a plugin writes no constructor the system SHALL share the connection of the stored type
2. WHERE a plugin gives `type` the system SHALL use it whatever is stored; without `type` the stored one holds, also with `own`
3. WHERE a plugin gives `own: true` the system SHALL give it a connection that no other plugin uses, for SSE and for WebSocket, opened by its first item and closed by its last
   - two plugins that share and one with `own`, same type -> 2 connections; `own` with no item observed -> 1
4. The system SHALL have no `connection` property written in a plugin class, and no document that teaches it
5. IF a plugin opens a connection by itself, or adds a class of the old live channel, THEN the structure test SHALL fail and say to use `HARNESS_UPDATES`
   - `new WebSocket`, `new EventSource`, `readSseStream`, a `fetch` of an event stream, a new class that extends `DcfHarnessLiveStream` -> fails
6. The skill `harness-plugin` SHALL have the decision table, the harm of a wrong choice, the constructor, both sides of an update and what never to do; the other documents SHALL say the same or point there

### S1: Git through the entry (P1)

It ends when the branch chip follows a change made outside, and the Git plugin opens nothing.

**Acceptance Criteria**

7. WHEN the branch, the commit or the worktrees of a workspace change outside the application THEN the system SHALL tell the pages that show it, over SSE and over WebSocket, within one interval of the poll (30 s)
8. WHILE two pages show the same workspace the system SHALL run one poll, and none when nobody shows it
9. IF the workspace is unknown THEN the system SHALL refuse the item
10. WHEN the user changes workspace THEN the chip SHALL follow the new one on the same connection
11. WHEN an SSE page is hidden THEN the system SHALL close its connection and stop its watches; WHEN it is seen again THEN it SHALL open it, say each item once, and go on. By WebSocket a hidden page changes nothing
12. The system SHALL answer `404` on `GET /workspaces/:workspaceId/git/events`

### S2: notices, extras and the engine install through the entry (P1)

It ends when a piece travels in an update, and three streams are gone.

**Acceptance Criteria**

13. WHEN a source calls `changed(data)` THEN each page that follows the item SHALL receive that same value, in the order of the calls, by SSE and by WebSocket; WHEN it calls `changed()` THEN the page SHALL receive `undefined`
   - an object, a list, `"123"`, `""`, `0`, `null`, `{}` -> the same value and type on the other side
14. WHEN a second page follows the same item THEN the system SHALL say `changed()` once more to all of them, and no screen SHALL repeat or lose what it shows
15. IF a WebSocket page takes nothing for 10 s THEN the system SHALL drop it, and the promise of `changed(data)` SHALL resolve; WHILE it takes something, however slow, the promise SHALL wait
16. WHEN a conversation, a plugin or a workspace changes THEN `DcfHarnessNoticesService` SHALL tell its listeners as today, with no stream of its own; WHEN the connection comes back THEN it SHALL read once
17. WHILE an extra of Files or a drawing engine installs the system SHALL show its progress on each page that has the card open, also on one opened in the middle
18. The system SHALL answer `404` on `/notices/stream`, `/sse/notices/stream` and `/files/extras/events`

### S3: the server tells a conversation, and what its step wrote so far (P1)

It ends when a page can go on from any moment; no screen uses it yet.

**Acceptance Criteria**

19. WHILE a page follows a conversation the system SHALL send each event of its log once, in order of `seq`, and each text piece with its number, from 1 in each step; nothing of another conversation
20. IF the conversation does not exist THEN the system SHALL refuse the item
21. WHILE a step writes the last page of `GET /sessions/:id/history` SHALL carry the text so far and the number of its last piece; it SHALL not carry it when that page has the message of the step, when the step began after the page, or when nothing runs
   - the provider falls to another one in the middle of the step -> only the text of the present one, and the numbers go on; the turn is cancelled or fails -> nothing
22. WHERE an item asks to stay hidden the system SHALL keep it, alone, on the SSE connection while the page is hidden; the others rest

### S3B: the page follows a conversation by the entry (P1)

The heart of the product. It ends when send, open and drawn action have one follower, and the old readers are gone.

**Acceptance Criteria**

23. WHEN an answer is written THEN the page SHALL show each piece once and in order, and the message at the end SHALL be the one of the log
24. WHEN the page is opened or reloaded in the middle of a step THEN it SHALL show the text so far once, and go on; a tool that runs SHALL show as running, and its result once
25. WHILE two tabs show one conversation both SHALL show the same turn, whichever of them sent the message
26. WHEN the server restarts in the middle of a turn THEN the page SHALL come back by itself, show what the log has, and leave the turn that no longer runs
27. WHILE the page is hidden and a turn runs it SHALL go on receiving it, and a message in the queue SHALL be sent when the turn ends; with no turn a hidden page SHALL hold no connection
28. The message SHALL be sent also when the connection is late or down, and IF the server refuses it THEN the page SHALL say why; Stop, a question and an approval SHALL work across a cut
29. WHEN a drawn screen starts a turn THEN the page SHALL follow it by the same follower

### S4: runs and recovery (P2)

**Acceptance Criteria**

30. WHILE a workflow run or an agentic run is on screen the system SHALL send each event of it once, and after a drop SHALL go on with none missing and none twice
   - an agentic run with a child: event 3 of the child after event 7 of the parent -> shown
31. WHEN the server has a token THEN the three SHALL work with it, with no reader of their own
32. WHEN what can be recovered changes THEN the service of the card SHALL read the view again

### S5: terminal and live image, by their own WebSocket (P1)

**Acceptance Criteria**

33. WHILE a program writes more than the page takes the terminal SHALL make the program wait, and the page SHALL receive every byte in order
   - 20 MB at once, read slowly -> the same 20 MB; the shell is alive after it
34. WHEN the connection falls THEN the terminal SHALL say that it is connecting again, and show what the shell kept when it is back within the grace; WHEN the page is gone for longer THEN it SHALL end, as today
35. WHILE the image arrives faster than the page takes it the browser SHALL wait and send the newest one, and SHALL not send old ones
36. The system SHALL not let a view open the address of the harness itself
37. IF this Node does not take a WebSocket THEN the log at the start, the terminal and the browser panel SHALL each say it, with the version that works; the rest SHALL work
38. The terminal and the browser plugin SHALL each have one WebSocket for each tab, whatever the setting says; every other plugin SHALL share as before
39. WHILE a browser is downloaded the panel SHALL show its progress, also after a drop
40. The system SHALL answer `404` on `GET /terminal/live/:client` and `GET /browser/view/:viewId/stream`

### S6: the old WebSocket goes away (P2)

**Acceptance Criteria**

41. The system SHALL have no file, export, service, option, test or document of the old channel, and SHALL answer `404` on `/live`
42. The rules of the way in SHALL be the same after the move: a foreign `Host` or `Origin` `403`, a server that stops `503`, another path `404`, and an ordinary request that offers an upgrade is served

## Steps 2 to 6

Each step has its prompt, `IMPLEMENTER-PROMPT-<n>.md`; it starts when `REVIEW.md` has `APPROVED` for the step before. Lists of files are of a search made on 2026-12-26 at `096dd069`, and are in the prompts. What they must do is settled here.

**Step 2, notices, extras, engine install.** Door 2 lands here, with the order test of the probe. What lives outside a plugin (notices, conversation, runs, recovery) needs the entry too: `HARNESS_UPDATES` gets a value in the root injector, which shares; `src/ui`, which may
not import the core plugin, takes what it needs by a token that the application binds, as it does for the notices today. Three traps, seen in the code:

- By SSE decaf turns `changed()` alone into `{}` (it writes its own context in the fourth place), makes a text of any object, and reads a text such as `"123"` back as a number. So the value always goes inside `{ data }`, and one place of the page takes it out.
- `DcfHarnessNoticesService` cannot take the entry in a field: the entry needs the preferences, which need `HarnessApiClient`, which needs the notices. It takes it in `start()`.
- The two install services send their present state when somebody subscribes, which is before the first `changed()`. The screen reads the job by its route.

`DcfHarnessNoticesService` keeps its joining and its reads, and gives to the entry its stream, its return after a drop and its rule of the hidden page. It deletes `notices-stream`, `extras.stream`, `engines.stream` and their server classes.

**Step 3, conversation, server and entry.** A source `Session` over `SseBridgeService.frames`: only the durable events and the text pieces, since the other channels repeat the log. Today the text so far is a variable inside a turn, and a piece has no number:
`AgentLoopService` keeps `{ stepId, startSeq, pieces, blocks }` for each conversation that writes and gives it by a method; the history route adds it in the same turn of the event loop in which the log was read. Compared with "changed, read from this sequence on": the pieces are not
in the log, and a read for each costs 2 to 4 ms against 0.2 ms (`evidence/PROBE.md`), so pieces are sent. A queued message is sent by the page when the turn ends, so an item may ask to stay while hidden.

**Step 3B, conversation, page.** `HarnessSessionFollower` exists with its tests, over the old classes, and no screen uses it. It is rewritten over the entry and becomes the one reader of `send`, `replay` and `followGenuiAction`. It observes only while a turn runs, always with `hidden: true`. An
idle conversation is not followed: since `session-live` notices exist, `turnBeganElsewhere` already starts to follow a turn of another tab (`BUG-25-12-2026-02`), and with the text so far nothing of it is lost. It deletes `startEventStream`,
`openSessionStream`, `startApprovalStream`, `runtime/connection`, `session.stream`. It is the riskiest step.

**Step 4, runs and recovery.** Sources `WorkflowRun`, `AgenticRun`, `Recovery`. The entry sends the token, which closes `BUG-25-12-2026-12`. It deletes `streamWorkflowRun`, `harness-agentic-sse`, `HARNESS_LIVE_STREAMS`, `startRecoveryStream` and their streams.

**Step 5, terminal and live image.** Both declare WebSocket and `own`. The item is what the services already know, so grace, park and replay do not change. The source turns the promise of door 2 into their "wait" and "go on"; the entry alone decides that a page is too slow. The
screens keep their own machine of states: `TerminalPtyClient.stream` and `createHttpBrowserFeed` keep their contract and change only what is under them, and `lost` gives them the end they wait for. The port that a view may not open came from the request of the stream; it comes
from the request of each command. Neither counts in the six any more, which closes `BUG-23-12-2026-11`. The list of the agent's terminals arrives by the same connection, so the terminal may still open it with its panel closed. It starts after the switch of the side panel.

**Step 6, the end of the old WebSocket.** First the way in moves: `LiveDoor` without the old channel becomes `src/backend/server/updates/UpdatesDoor.ts`, with the rules of Host, Origin and stop. Then `live.service.ts`, `live-stream.ts`, `src/backend/core/live`,
`src/backend/server/live`, `src/shared/live.ts`, `LiveStream`, `registerLive` and `LIVE_TRANSPORT` go away with their tests and documents.

## Owner validation

Network tab open, filter `updates`; restart the server before step 1.

| Step | Do | See |
| --- | --- | --- |
| 0 | open the Files tab, `touch` a file in the folder shown | the file appears; one `updates?cid=` as before |
| 0 | in `plugins/files/src/ui/plugin.ts` add the constructor of door 1, wait for the rebuild, load again; undo it after | the same, now with an `updates` of status 101 |
| 1 | in a terminal outside, `git switch -c test` in the workspace; wait up to 30 s | the chip changes to `test`; no `git/events` in the list; still one `updates?cid=` |
| 1 | go to another browser tab for a few seconds, then come back | the `updates` line ends, and a new one opens; files and branch are right |
| 1 | with the terminal plugin off (it leaves the six only in step 5), open eight tabs of the Workspace page, then Settings in a ninth | everything loads |
| 2 | two windows side by side; in one, create, rename and archive a conversation, and turn a plugin off and on | the other follows within about a second; no `notices/stream` in the list |
| 2 | Settings > Files, install an extra; open the same page in another tab in the middle | both show the progress and then "installed"; the same for an engine in Settings > GenUI |
| 3 | nothing on the screen; send a message | everything as before |
| 3B | ask for a long answer; press F5 in the middle | the text so far is there once, and goes on; no `events/stream` nor `sessions/.../stream` in the list |
| 3B | the same conversation in two tabs; send from one | both write at the same time; Stop in the second one stops it |
| 3B | ask for something that runs a slow command, reload while it runs | the tool shows as running, then its result, once |
| 3B | with an answer being written, write another message (it waits in the queue) and go to another tab of the browser for a minute | the second message was sent by itself |
| 3B | restart the server in the middle of an answer | the page comes back alone, with what was written and a turn that does not run any more; the next message works |
| 4 | nothing to try: these screens have no place in the application today | - |
| 5 | in a terminal, `seq 1 2000000`; then type | it runs to the end, the last line is `2000000`, and the keys answer |
| 5 | open the browser panel in a page with a video, the terminal beside it, and send a message | image, terminal and answer all move; `updates` appears twice with status 101 |
| 5 | restart the server with a terminal open | it says that it is connecting again, then works |
| 5 | eight tabs of the Workspace page with the terminal plugin on, then Settings in a ninth | everything loads |
| 6 | restart the server and use the application for a while | nothing changes; no `/live` in the list |

## Out of scope

| Excluded | Why |
| --- | --- |
| change of type without loading the page again | decided in the spec before |
| the 2 s and 2.5 s reads of the Changes tab, and the read of the pending approvals | they are not connections |
| stream routes for programs outside the page | see assumption 4 |
| tests written only for the front end | rule of the owner; existing specs are adjusted |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| 1. terminal and image are always WebSocket | yes, declared in their constructor, and the minimum Node is raised with it | only it tells the source that the reader is behind, and it is outside the six. Cost: the server takes a WebSocket only where Node can filter upgrades. The orchestrator took the recommended answer; the owner has not said | n |
| 6. which Node takes a WebSocket | `^22.21.0 \|\| >=24.9.0` | the notes of the releases 22.21.0 and 24.9.0 of Node add `shouldUpgradeCallback`. On this computer 22.22.0, 22.23.2, 24.18.1 and 26.11.1 have it; 22.17.0 and 23.11.0 do not. 22.21.0, 24.9.0 and the 25 line were not run. `package.json` says `>=22.0.0` today | n |
| 7. an older Node after step 5 | the server starts and all works but the terminal and the image, which say why | npm only warns about `engines`, so the number alone tells nobody | n |
| 2. keys and clicks | stay on their HTTP routes | they already arrive in order, one request at a time. On a slow network the socket would save up to one trip for each burst of keys | n |
| 3. binary frames | not added | 130 kB as text costs 0.5 ms; binary saves a third of the bytes on a slow network | n |
| 4. routes with no reader in the page | stay, except the ones of `Surface` | documented for programs outside. `/notices/stream` is in the README too, but as the stream of the browser tab | n |
| 5. step 1 also brings the rule of the hidden page | yes | without the election of the Git plugin each hidden tab would hold a connection, worse than today | n |

**Open questions:** none

## Differences from the source

None - no source draws a screen

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` (with `references/decorators.md`) | the plugin contract changes, and the skill itself is part of step 0 |
| `harness-ui-components`, `harness-settings` | their text on transport and on the plugin class |
| `decaf-angular`, `decaf-angular-providers`, `decaf-angular-testing` | the service of the page, its providers, existing specs |
| `spec-lean` (its `references/build.md`) | one commit for each slice |
| `decaf-code-smells`, `security-check`, `code-reviewer` (reviewer) | excess, the way in, the review |
| `typescript`, `vitest` (global) | subclasses of decaf, the tests |

## Sources

- request of the owner, 2026-12-26 - binding - who shares, the constructor, the order of the steps, skills as part of the work
- `workdocs/ai/project/instructions.md`, "Live connection" and "Architecture before tests" - binding
- `workdocs/ai/specs/STATE.md`, AD-094 to AD-098 - binding - door 1 replaces the last part of AD-095
- `evidence/PROBE.md` - binding - order, sizes and times measured
- `evidence/PLAN-2-6.md` - binding - which Node takes a WebSocket, and how decaf writes a piece
- <https://nodejs.org/en/blog/release/v22.21.0>, <https://nodejs.org/en/blog/release/v24.9.0> - which Node filters upgrades
