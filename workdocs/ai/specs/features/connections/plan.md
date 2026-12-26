# Every live connection of the browser goes through the one entry

**Approved**: 2026-12-26 - user: "Fechado, escreve isso aí" (shape and order), and "Pronto, então já bota na fila também" (start). Each step is tested by the owner before the next one starts.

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

**What the entry gains, for steps 2 to 5.** Today an update says only "changed". `changed` gains an optional value, and gives back a promise (step 2); an item may ask to stay while the page is hidden (step 3). Nothing else:

| Call | Means | Who uses it |
| --- | --- | --- |
| `changed()` | "read the present state": sent by the entry when an item starts, after a drop and after a takeover, and by a source with nothing else to say | files, git, and everybody after a drop |
| `changed(data)` | one piece, in order, not stored and never sent again | notices, extras, conversation, runs, terminal, image |
| `await changed(data)` | resolves when the pages took it, or were dropped; a page that takes nothing for 10 s is dropped | terminal, image: the program waits |

There is no replay, no cursor and no class for each stream in the entry. The rule of a screen with pieces is one: ignore pieces until the first `changed()`, read the state by its route, then
drop the pieces that the state already has (by their number). Keys and clicks stay on the routes they have, and the image stays base64 text (assumptions 2 and 3).

**Streams.** Sizes and rates come from the code and `evidence/PROBE.md`.

| Stream, step | Item | Carries, how much | Order | After a drop | Connection |
| --- | --- | --- | --- | --- | --- |
| folder of a workspace, done | `WorkspaceFolder` `[workspace, dir]` | nothing; when it changes | no | list again | shared |
| Git, 1 | `GitWorkspace` workspace | nothing; at most one each 30 s | no | read again | shared |
| notices, 2 | `Notice` `all` | under 200 B; some for each turn | by `rev` | read once, as today | shared |
| files extras, 2; browser and drawing engine installs (found), 2 | `FilesExtra`, `BrowserInstall`, `GenuiEngine` `all` | the whole job, under 1 kB; some each second while it installs | last wins | read the job | shared; the browser one goes with its plugin in 5 |
| conversation, 3; action of a drawn screen (found), 3 | `Session` session | events of the log with `seq`; text pieces of 300 B, tens each second | yes | log after the last `seq`, and the text of the step so far | shared |
| workflow run, agentic run, 4 | `WorkflowRun`, `AgenticRun` run | events with `seq`, 1 kB; text pieces | yes | events after the last `seq` | shared |
| recovery, 4 | `Recovery` `all` | nothing; rare | no | read the view | shared |
| terminal, 5 | `Terminal` page id | output of programs, up to MB each second | yes | attach again, which replays | own |
| live image, 5 | `BrowserView` view id | frames of about 130 kB, up to tens each second | last wins | the view says its state | own |

Nobody in the browser opens `approvals/stream` (its client method has no caller), `interactions/stream`, `jobs/stream` or `workspaces/stream`. The routes are documented for programs outside the
page, so they stay (assumption 4). The Changes tab asks Git every 2 s and the log every 2.5 s: not a connection, not touched.

**Connections of one tab** (Workspace page, Files, Git, terminal and browser panels on, a turn running; setting SSE):

| | Now | after 1 | after 2 | after 3 | after 5 |
| --- | --- | --- | --- | --- | --- |
| event streams of the visible tab | 6 | 5 | 4 | 3 | 1 |
| event streams of the same tab when hidden | 4, and 1 for Git in the whole browser | 3 | 3 | 3 | 1 while the turn runs, then 0 |
| WebSocket (outside the six) | 0 | 0 | 0 | 0 | 2 |

With the recovery plugin on, one more until step 4. A hidden tab with no turn and no panel open has 0 from step 1 on, and 1 with the terminal plugin until step 5. Six windows visible at once, each with SSE, still use the six. That is the nature of SSE; the way out is the WebSocket of Settings > General.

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

Steps 2 to 5 remove the stream route of each part that has no reader outside the page, and name it in their own prompt.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. how a plugin says its connection | `constructor() { super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } }); }`; both optional; no constructor means share | `override readonly connection = ...` - the owner decided; it leaves in the same change |
| 2. a piece in an update (step 2) | server `changed(data?): Promise<void>`; page `observe(name, id, (data?) => void)`; message `[name, "update", id, data]`, the fourth element decaf already has | a class for each stream - refused before; replay in the entry - the log and the services already have it |
| 3. a hidden page lets go of SSE (step 1) | `ConnectionAdapter.rest(hidden)`, called by the service 250 ms after the page is hidden and at once when it is seen | keep the election between tabs of the Git plugin - 230 lines for one stream, and each tab would still hold its own for the others |
| 4. removed route | `GET /workspaces/:workspaceId/git/events` answers `404` | keep both - no old and new path side by side |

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

## Steps 2 to the last

Each has its prompt written after the step before is approved. What they must do is settled here.

**Step 2, notices, extras, installs.** Door 2 lands here, with the order test of the probe. What lives outside a plugin (notices, conversation, runs, recovery) needs the entry too: `HARNESS_UPDATES` gets a value in the root injector, which
shares, and `src/ui`, which may not import the core plugin, takes it by a token of its own that the application binds, as it does for the notices today. `DcfHarnessNoticesService` keeps its joining and its reads, and gives to the entry its stream, its return after a drop and its rule of the
hidden page. Extras and the drawing engine send the whole job. It deletes `notices-stream`, `extras.stream`, `engines.stream` and their server classes, `/notices/stream`, `/files/extras/events`.

**Step 3, conversation.** A source `Session` in the server over the bus. The page follows the open conversation also while it is idle, so a turn of another tab shows (`BUG-25-12-2026-02`). After a drop it reads the log after its last `seq` and, for the step that
runs, the text so far with the number of its last piece, from what `AgentLoopService` already collects; today that text only shows when the message ends. Compared with "changed, read from this sequence on": the pieces are not in the log, and a read for each costs 2 to 4 ms against 0.2 ms
(`evidence/PROBE.md`), so pieces are sent. A queued message is sent by the page when the turn ends, so an item may ask to stay while hidden (`observe(name, id, changed, { hidden: true })`): one such item keeps the shared SSE connection open, and only a running turn asks. It deletes
`startEventStream`, `openSessionStream`, `startApprovalStream`, `ReconnectingSseStream`, `session.stream`, `session.follower`. It is the riskiest step.

**Step 4, runs and recovery.** Sources `WorkflowRun`, `AgenticRun`, `Recovery`. The entry sends the token, which closes `BUG-25-12-2026-12`. It deletes `streamWorkflowRun`, `harness-agentic-sse`, `HARNESS_LIVE_STREAMS`, `startRecoveryStream` and their streams.

**Step 5, terminal and live image.** Both declare WebSocket and `own`. The item is what the services already know: the page id of `TerminalLiveService.connect` and the view id of the browser, so grace, park and replay do not change. The source turns the promise of door 2 into
their "wait" and "go on". Neither counts in the six any more, which closes `BUG-23-12-2026-11`; the list of the agent's terminals arrives
by the same connection, so the terminal may still open it with its panel closed. The side panel becomes a plugin in other work: this step starts after its switch.

**Last.** `live.service.ts`, `live-stream.ts`, `src/backend/core/live`, `src/backend/server/live`, `src/shared/live.ts`, `LiveStream` and `registerLive`, `LIVE_TRANSPORT`, their tests and documents go away. Before that the rules of Host, Origin and stop of `LiveDoor`
move to `src/backend/server/updates`, since `/updates` uses them.

## Owner validation

Network tab open, filter `updates`; restart the server before step 1.

| Step | Do | See |
| --- | --- | --- |
| 0 | open the Files tab, `touch` a file in the folder shown | the file appears; one `updates?cid=` as before |
| 0 | in `plugins/files/src/ui/plugin.ts` add the constructor of door 1, wait for the rebuild, load again; undo it after | the same, now with an `updates` of status 101 |
| 1 | in a terminal outside, `git switch -c test` in the workspace; wait up to 30 s | the chip changes to `test`; no `git/events` in the list; still one `updates?cid=` |
| 1 | go to another browser tab for a few seconds, then come back | the `updates` line ends, and a new one opens; files and branch are right |
| 1 | with the terminal plugin off (it leaves the six only in step 5), open eight tabs of the Workspace page, then Settings in a ninth | everything loads |

## Out of scope

| Excluded | Why |
| --- | --- |
| change of type without loading the page again | decided in the spec before |
| the 2 s and 2.5 s reads of the Changes tab | they are not connections; `Session` of step 3 may serve the second one |
| stream routes for programs outside the page | see assumption 4 |
| tests written only for the front end | rule of the owner; existing specs are adjusted |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| 1. terminal and image are always WebSocket | yes, declared in their constructor | only it tells the source that the reader is behind, and it is outside the six. Cost: the server takes a WebSocket only where Node can filter upgrades (24.9), and `package.json` allows 22; there the terminal works today and would stop. Open question 1 | n |
| 2. keys and clicks | stay on their HTTP routes | they already arrive in order, one request at a time. On a slow network the socket would save up to one trip for each burst of keys | n |
| 3. binary frames | not added | 130 kB as text costs 0.5 ms; binary saves a third of the bytes on a slow network | n |
| 4. routes with no reader in the page | stay | documented for programs outside; removing them is the owner's word | n |
| 5. step 1 also brings the rule of the hidden page | yes | without the election of the Git plugin each hidden tab would hold a connection, worse than today | n |

**Open questions:** none blocks steps 0 and 1; one stays open:

- `open` - (1, before step 5) may the terminal and the live image be WebSocket only, with the minimum Node raised from 22 to 24.9? Recommended: yes, the two together.

## Differences from the source

None - no source draws a screen

## Skills

| Skill | Why |
| --- | --- |
| `harness-plugin` (with `references/decorators.md`) | the plugin contract changes, and the skill itself is part of step 0 |
| `harness-ui-components`, `harness-settings` | their text on transport and on the plugin class |
| `decaf-angular`, `decaf-angular-providers`, `decaf-angular-testing` | the service of the page, its providers, existing specs |
| `decaf-code-smells`, `security-check`, `code-reviewer` (reviewer) | excess, the way in, the review |
| `typescript`, `vitest` (global) | subclasses of decaf, the tests |

## Sources

- request of the owner, 2026-12-26 - binding - who shares, the constructor, the order of the steps, skills as part of the work
- `workdocs/ai/project/instructions.md`, "Live connection" and "Architecture before tests" - binding
- `workdocs/ai/specs/STATE.md`, AD-094 to AD-098 - binding - door 1 replaces the last part of AD-095
- `evidence/PROBE.md` - binding - order, sizes and times measured
