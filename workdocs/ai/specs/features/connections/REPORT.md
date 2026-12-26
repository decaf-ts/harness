# Report: every live connection of the browser goes through the one entry

**Base commit:** 21b2fd2c16d9026e97f1f8748493e799f0aa30e3

## Playbook

feature. Route: spec, because the steps together touch far more than 10 product files and remove routes.

## Throughput

- Blocking first steps: step 0 (constructor, own connection, skills), then step 1.
- Independent workstreams: none; the steps share the entry, and the owner tests each one before the next.
- Shared mutable state: the adapters of the page, owned by `DcfHarnessConnectionService`; the items, owned by `UpdateSourceService`.
- Smallest safe decomposition: one implementer for each step, one commit for each slice.

## Decision

The entry gains one thing for steps 2 to 5: `changed(data?)`, which gives back a promise. One obvious shape, so no proposals: decaf already carries a fourth element, the services already have the state after a drop,
and the request refuses a class for each stream. Replay inside the entry was not taken: the log, the runs and the terminal already answer "from here on" by their routes or by attaching again.

## Decisions for the owner

1. DECISION FLAGGED FOR REVIEW: terminal and live image always by WebSocket vs following the setting - only WebSocket tells the source that the reader is behind, and it does not use the six. Its cost: `package.json` allows Node 22, where the server
   does not take a WebSocket (it needs 24.9); the terminal works there today and would stop. Recommended: yes, and raise the minimum Node in the same step. Needed before step 5.
2. DECISION FLAGGED FOR REVIEW: step 1 also makes a hidden page let go of its SSE connection vs only moving Git - the election between tabs that the Git plugin has leaves with it, and without this rule each hidden tab would hold a connection.
3. DECISION FLAGGED FOR REVIEW: keys and clicks stay on HTTP vs a `send` in the entry - they arrive in order today; the gain is one trip for a burst of keys on a slow network. If wanted: one message `{ send: [topic, data] }`, `receive(id, data)` in the source and one route for SSE.
4. DECISION FLAGGED FOR REVIEW: no binary frames vs binary for the image - 0.5 ms for each frame of 130 kB as text; binary saves a third of the bytes.
5. DECISION FLAGGED FOR REVIEW: data in an update lands in step 2 vs step 3 - a notice says which conversation runs; without it each notice would read the whole list.
6. DECISION FLAGGED FOR REVIEW: `approvals/stream`, `interactions/stream`, `jobs/stream` and `workspaces/stream` stay vs being removed - nobody in the browser reads them, but the server offers them to programs outside.
7. DECISION FLAGGED FOR REVIEW: Files writes no constructor vs writing one with the defaults - it has nothing special, and the rule is that such a plugin writes none.
8. DECISION FLAGGED FOR REVIEW: the text of a step in progress is given to a page that comes back (step 3) vs as today, only when the message ends - "after a drop the present state".

## Found outside the list of the request

- The drawing engine of the gen-ui plugin asks its install job every second while it runs, and has a class of the old WebSocket. Step 2.
- The browser plugin has a second stream, for the download of the browser. Step 5, with its plugin.
- `WorkspaceService.followGenuiAction` opens a stream of the conversation for the answer to a click in a drawn screen. Step 3.
- `HarnessApiClient.startApprovalStream` has no caller. Removed in step 3.
- `persistent-connections.test.ts` lets any new class that extends `DcfHarnessLiveStream` open a stream, and its comments tell people to write one. Closed in step 0.

## Where other work meets this

- `plugins/side-panel` and the right panel: steps 0 and 1 touch neither. Step 5 changes the terminal and browser panels: after the switch to the new plugin.
- `workdocs/ai/specs/features/shell-wrap`: it also edits `instructions.md`, `PARITY.md` and skills. Read each file again before editing, and commit only your paths.
- `src/frontend/src/app/app.config.ts` is edited by that work and by steps 2 and 4 here.

## Baseline gates

| Gate, at the base commit | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npx eslint src/shared src/backend/server src/backend/core plugins/core/src plugins/files/src plugins/git/src` | exit 0 |
| Vitest: `tests/unit/structure`, `connection`, `updates`, `update-source-service`, `tests/unit/plugins/git` | 45 files, 500 passed |
| Vitest: `updates`, `git-branches`, `live-door`, `live-phase2` (builds on disk) | 4 files, 75 passed, 1 skipped |
| `npm run test:frontend` on `plugins/core/src/ui/plugin` and `plugins/git/src/ui` | 15 files, 95 passed |
| `validate_plan.py` | 0 errors |
| `validate_checks.py` | 1 error: the missing approval, as expected |

Not run: the builds, the full lint, the full suite.

## Complexity

8 - the conversation and the terminal are the heart of the product, and each moves to another carrier. By step:

| Step | Score | Why |
| --- | --- | --- |
| 0 | 3 | one constructor and one key; most of it is documents and the skill |
| 1 | 5 | a small source; the rule of the hidden page touches every item already in the entry |
| 2 | 6 | the piece with data and order lands; notices feed the lists of the whole application |
| 3 | 8 | text while it is written, queued messages, return after a drop, three readers |
| 4 | 5 | three sources over routes that already read "after" |
| 5 | 7 | waiting for a slow reader without losing output or killing a shell |
| last | 4 | deletion, with the rules of Host and Origin moved first |

## Regression test

required: `tests/integration/server/updates.test.ts` (existing), which guards that each page receives what it asked for, after a drop and a restart, for both types; in step 1 also its new C33 (hidden page) and C17 of `git-branches.test.ts`, moved to the entry.

## Files

This run created only this folder: `plan.md`, `checks.md`, `REPORT.md`, `evidence/PROBE.md`, `IMPLEMENTER-PROMPT-0.md`, `IMPLEMENTER-PROMPT-1.md`, `REVIEWER-PROMPT.md`. No product code, no commit.

## Step 0: implementation

### What was built

- `super({ connection: { type, own } })`: `HarnessPlugin` takes it in its constructor; `connection` is `{ own: false, ...given }`. `HarnessPlugin.connection?: ConnectionType` left.
- `connectionKey(type, plugin, own)` in `src/shared/updates.ts`; `DcfHarnessConnectionService.for(connection, plugin)` keeps one adapter for each key. The server did not change.
- `persistent-connections.test.ts`: closed list of the 11 old live classes, and no `connection` property in a `plugin.ts`.
- New skill reference `harness-plugin/references/updates.md`; the other documents say the same or point there; AD-101 in `STATE.md`.

Data shape, in memory only: `{ type?: ConnectionType; own?: boolean }`; adapters keyed `sse` or `sse:<plugin>`.

Commits: `feat(core)` (constructor), `test(structure)` (guard), `docs(skills)` (documents).

### Changed files

`src/shared/updates.ts`; `plugins/core/src/ui/{plugin/{plugin.ts,plugin.spec.ts,provide.ts},connection/{connection.service.ts,ConnectionAdapter.ts,WebSocketDispatcher.ts},shell.ts}`; `plugins/core/AGENTS.md`;
`plugins/dummy/{AGENTS.md,src/ui/plugin.ts}`; `plugins/creator/skills/creator/harness-ui-contrib/SKILL.md`; `tests/unit/plugins/core/connection.test.ts`; `tests/unit/structure/persistent-connections.test.ts`;
`tests/integration/server/updates.test.ts`; `workdocs/ai/skills/harness-plugin/{SKILL.md,references/updates.md}`; `workdocs/ai/skills/harness-ui-components/references/transport.md`; `workdocs/ai/project/instructions.md`;
`workdocs/ai/specs/STATE.md`; this file; `workdocs/plugin-development.md`; `src/backend/{plugins,core}/AGENTS.md`; `AGENTS.md`; `PARITY.md`.

### Documented symbols

`HarnessPluginConnection`, `HarnessPluginOptions`, `HarnessPlugin.connection` and its constructor, `connectionKey`, `DcfHarnessConnectionService.for`, `HARNESS_UPDATES`, `provideHarnessPlugins`.

### Proofs

C1, C2, C5, C6 (`Run zero`):

```
✓ |main| tests/unit/structure/persistent-connections.test.ts > one live channel > no other client file opens an event stream, and a listed one still does
✓ |main| tests/unit/structure/persistent-connections.test.ts > one live channel > the old live classes only get fewer
✓ |main| tests/unit/structure/persistent-connections.test.ts > one live channel > writes its connection only in the constructor
✓ |main| tests/unit/structure/persistent-connections.test.ts > one live channel > each stream has its class on both sides
✓ |main| tests/unit/plugins/core/connection.test.ts > connection of the page > C01 two plugins that share and one with its own make 2 connections; with no item, none
✓ |main| tests/unit/plugins/core/connection.test.ts > connection of the page > C02 the given type is used whatever is stored; without it the stored one, also with its own
```

With the creator tests added, at the final head:

```
Test Files  47 passed (47)
Tests  515 passed | 6 skipped (521)
```

C3 (`test:frontend` on `plugin.spec.ts`):

```
✓  harness-client  ../../plugins/core/src/ui/plugin/plugin.spec.ts > HarnessPlugin > needs only its id
✓  harness-client  ../../plugins/core/src/ui/plugin/plugin.spec.ts > HarnessPlugin > keeps the connection its constructor gives
Tests  7 passed (7)
```

C4 (`Run entry`, the real server and adapter):

```
✓ |main| tests/integration/server/updates.test.ts > sse > C32 a connection of its own receives the same item, and closing it leaves the other open
✓ |main| tests/integration/server/updates.test.ts > websocket > C32 a connection of its own receives the same item, and closing it leaves the other open
Tests  28 passed | 1 skipped (29)
```

C7: the command of `checks.md` exits 0. `Build`: both `tsc` and the `eslint` line exit 0.

Before the change, C01/C02: `Tests  2 failed | 2 passed (4)`.

The new rules, each broken once by hand and undone (`persistent-connections.test.ts`):

| Break | Failed |
| --- | --- |
| a nameless client class of `DcfHarnessLiveStream` | the old live classes only get fewer (`expected 12 to be 11`) |
| a new named server class of `LiveStream` | the old live classes only get fewer; each stream has its class on both sides |
| `new WebSocket` and `new EventSource` | the three tests of client openers |
| `readSseStream(...)` | no other client file opens an event stream |
| `fetch` of an event stream | no other client file opens an event stream |
| a `connection` property in the files `plugin.ts` | writes its connection only in the constructor |

### What the owner must try (plan, "Owner validation", step 0)

Network tab, filter `updates`: open Files and `touch` a file in the folder shown (the file appears, one `updates?cid=`). Then add the constructor of door 1 to `plugins/files/src/ui/plugin.ts`, wait for the
rebuild, load again: the same, with an `updates` of status 101. Undo it after. No browser was used here.

### Flagged decisions

- DECISION FLAGGED FOR REVIEW: the guard counts class declarations by AST, on the server and the client vs the number of client files - it also catches a second class in one file, a nameless one and an aliased import.
- DECISION FLAGGED FOR REVIEW: the skills say an update only says "changed" vs teaching `changed(data)` now - the piece lands in step 2; until then a heavy flow has no way through the entry, so step 2 must update `updates.md` and the creator skill.
- DECISION FLAGGED FOR REVIEW: the `menu.css` sentence of "Workspace sidebar" in `instructions.md`, edited by another session, stayed out of my commit vs committing the whole file - it belongs with that session's work and is still in the working tree.

### Difficulties

Other sessions were committing and testing in parallel. A wait that greps the command line for a test runner matches its own shell, so two sessions can wait on each other; one wait of mine was stopped for that.

## Step 0: fix round after `REVIEW.md`

- F1: `updates.md` and the creator skill say one thing about `type` (only with `own`, as `WEBSOCKET`), name the log of a build in one row, and tell the harm of today apart from the one of data in an update.
- Note 1: the structure test refuses any file that names `ConnectionAdapter` outside `plugins/core/src/ui/connection`. Broken once by hand with a temporary file in the files plugin: that test failed (1 failed, 16 passed).
- Note 2: one line at each of the six places that offer `enableSse`. Note 3: the skills name Node 22.22 for a WebSocket.
- `tests/unit/structure` with the creator tests: 46 files, 512 passed, 6 skipped.

Read as a newcomer, `updates.md` only:

| Case | Answer |
| --- | --- |
| a badge with a count | a state: no constructor; on `changed`, read the count by its route |
| the log of a build that runs for minutes | what a program keeps producing: `super({ connection: { type: CONNECTION_TYPE.WEBSOCKET, own: true } })`; on `changed`, read the output after the last position |
| video | the same constructor; on `changed`, read the last image; if each frame must be pushed, stop and ask the owner |

- DECISION FLAGGED FOR REVIEW: `type` is given only with `own`, to stay outside the six of the browser vs only when a flow cannot work with the other type - today no flow is in that case, so the second rule would contradict the row of a heavy flow and the example of door 1.

## Tokens

- planner: not available
- implementer: not available

## Step 1: implementation

### What was built

- Hidden SSE page: `ConnectionAdapter.rest(hidden)` lets every observed item leave decaf's adapter (the stream closes) and keeps it
  with its filter; seen again, all are observed again and the server says each item once. By WebSocket `rest` does nothing.
  `DcfHarnessConnectionService` listens to `visibilitychange` on the injected `DOCUMENT`: `rest(true)` once `UPDATES_LIMITS.hiddenMs`
  (250 ms) after the page is hidden, `rest(false)` at once when it is seen, nothing for a hide shorter than the wait; an adapter made
  while hidden starts at rest.
- Git through the entry: `GIT_WORKSPACE_UPDATES = "GitWorkspace"` (item: workspace id); `GitWorkspaceSource` (`check` resolves the
  workspace, `open` is `GitBranchService.watchEvents(id, changed)`), registered in the bundle inside `ctx.effect`.
  `GitBranchService.watchEvents` listener is `() => void`; the poll, its interval and its key are unchanged and its first run still
  tells. `DcfHarnessGitBranchComponent` injects `HARNESS_UPDATES`, observes the new workspace before leaving the old one, keeps the
  immediate `refetch()` and window focus.
- Removed: `shared-events.ts` and its spec, `stream.ts` (`DcfHarnessGitChangesStream`), `GitChangesStream` and `registerLive` from the
  bundle context, `subscribeChanges` from `IGitTransport`/`GitClient` and `seams` from `IGitClientOptions` and the fake transport,
  `GET /workspaces/:workspaceId/git/events`, the `/git/events` case of the stories mock server, `GitChangePayload`.
- Tests: `updates.test.ts` C33 (both types), `connection.test.ts` C03, `git-branches.test.ts` C17 cases (C8 to C11, real
  `ConnectionAdapter`, poll 60 ms, profile `web` through a new `bootGitServer` option), `live-phase2.test.ts` Git parts out and the
  plugin-off case on files extras, `persistent-connections.test.ts` lists shorter, `branch.component.spec.ts` C12.

Data shape, in memory only: item `<name>.*.<workspaceId>.*` with `name = "GitWorkspace"`; nothing stored.

### Changed files and deleted files

Added: `plugins/git/src/backend/updates/GitWorkspaceSource.ts`.
Deleted: `plugins/git/src/backend/live/GitChangesStream.ts`, `plugins/git/src/ui/transport/shared-events.ts`,
`plugins/git/src/ui/transport/shared-events.spec.ts`, `plugins/git/src/ui/transport/stream.ts`.
Changed: `src/shared/updates.ts`; `plugins/core/src/ui/connection/{ConnectionAdapter.ts,connection.service.ts}`;
`plugins/git/src/shared/contracts.ts`, `plugins/git/src/backend/{bundle.ts,http/GitController.ts,services/GitBranchService.ts}`,
`plugins/git/src/ui/{public-api.ts,testing/fake-transport.ts}`, `plugins/git/src/ui/transport/{git.client.ts,git.transport.ts}`,
`plugins/git/src/ui/components/branch/{branch.component.ts,branch.component.spec.ts,README.md}`;
`src/ui/stories/pages/mock-server.ts`; `tests/unit/plugins/core/connection.test.ts`;
`tests/unit/structure/persistent-connections.test.ts`; `tests/integration/server/{updates.test.ts,git-branches.test.ts,git-server-support.ts}`;
`tests/integration/frontend/live-phase2.test.ts`; `plugins/git/AGENTS.md`, `plugins/core/AGENTS.md`, `src/backend/core/AGENTS.md`,
`workdocs/ai/skills/harness-plugin/references/updates.md`, `PARITY.md`, `workdocs/ai/specs/STATE.md` (AD-102, AD-103),
`workdocs/ai/artifacts/BUG-23-12-2026-11-open-tabs-use-every-browser-connection-a.md`.

### Documented symbols

`ConnectionAdapter.rest` and the class summary; `DcfHarnessConnectionService` and its `visibility`/`restAll` (private); `UPDATES_LIMITS.hiddenMs`;
`GIT_WORKSPACE_UPDATES`; `GitWorkspaceSource` with `check` and `open`; `GitBranchService.watchEvents`; `GitStatusResult` unchanged;
branch component head comment and README; `updates.md`, `plugins/git/AGENTS.md`, `plugins/core/AGENTS.md`, `src/backend/core/AGENTS.md`, `PARITY.md`.

### Proofs at the final head

Build (`npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; eslint line of `checks.md`): all exit 0.
C7: exit 0.

C13/C14 (`Run entry`, C33 both types; C4/C15/C19/C04/C05/C03/C06 in the same run; C03 of `connection.test.ts` in `Run zero`):

```
✓ |main| tests/integration/server/updates.test.ts > sse > C33 a hidden page lets go of its SSE stream and comes back; by WebSocket nothing changes
✓ |main| tests/integration/server/updates.test.ts > websocket > C33 a hidden page lets go of its SSE stream and comes back; by WebSocket nothing changes
 Test Files  1 passed (1)
      Tests  30 passed | 1 skipped (31)
```

```
✓ |main| tests/unit/plugins/core/connection.test.ts > connection of the page > C03 hidden and seen: rest(true) once after the wait, rest(false) once; a short hide calls nothing
 Test Files  1 passed (1)
      Tests  5 passed (5)
```

C8-C11/C16 (`Run git`):

```
✓ |main| tests/integration/server/git-branches.test.ts > ... > sse > C17 outside changes reach the page
✓ |main| tests/integration/server/git-branches.test.ts > ... > websocket > C17 outside changes reach the page
✓ |main| tests/integration/server/git-branches.test.ts > ... > C17 two pages share one poll
✓ |main| tests/integration/server/git-branches.test.ts > ... > C17 an unknown workspace is refused
✓ |main| tests/integration/server/git-branches.test.ts > ... > C17 the old stream is gone
✓ |main| tests/integration/frontend/live-phase2.test.ts > ... > lists the six phase 2 streams with descriptions, read from the server catalogue
✓ |main| tests/integration/frontend/live-phase2.test.ts > ... > a plugin turned off ends its streams with 404, and on again reopens on the same socket
 Test Files  3 passed (3)
      Tests  51 passed (51)
```

Run zero (`connection.test.ts` + `tests/unit/structure`): `Test Files  34 passed (34)`, `Tests  426 passed (426)`.

C12 (`test:frontend` on `branch.component.spec.ts`):

```
✓ harness-client  ../../plugins/git/src/ui/components/branch/branch.component.spec.ts > DcfHarnessGitBranchComponent > C12 observes the new workspace before leaving the old one, reads again when told, and stops when destroyed
 Test Files  1 passed (1)
      Tests  13 passed (13)
```

### Flagged decisions

- DECISION FLAGGED FOR REVIEW: `live-phase2.test.ts` also dropped `GIT_PLUGIN` from `enabledPlugins` and the now unused `workspaceId` variable vs keeping the git plugin enabled in a file with no git test left — only the Git parts leave that file; the workspace is still registered for the other cases.
- DECISION FLAGGED FOR REVIEW: `GitWorkspaceSource` receives `GitBranchService` in its constructor vs resolving it from `Service.get` inside — `FolderUpdateSource` takes its watcher the same way and the bundle already holds the service.
- DECISION FLAGGED FOR REVIEW: `DcfHarnessConnectionService` adds one `visibilitychange` listener on the injected `DOCUMENT` for the life of the root injector (no `DestroyRef` removal) vs a cleanup — the root service is the page's lifetime.
- DECISION FLAGGED FOR REVIEW: `DcfHarnessConnectionService.adapter` calls `rest(true)` right after creating an adapter while `document.hidden` vs waiting for the next `visibilitychange` — an adapter made while hidden must start at rest.
- DECISION FLAGGED FOR REVIEW: the `C17` prefix of the git-branches test titles is kept (the proofs of `checks.md` name them so) vs renaming to C8-C11 — the checks are fixed.
