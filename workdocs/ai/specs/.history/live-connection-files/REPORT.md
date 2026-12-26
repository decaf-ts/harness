# Report: one entry for updates, proven with the Files plugin

**Base commit:** 624c2104dd65fafd96fd80fd7d8f6a3d7cd70b63

## Playbook

feature. Route: spec, because the change touches more than 10 product files and removes a route.

## Throughput

- Blocking first steps: `src/shared/updates.ts`, then the server entry (S1, S2).
- Independent workstreams: none worth a second implementer; the client needs the server to be tested.
- Shared mutable state: the subscriptions of the pages, owned by `UpdateSourceService` alone.
- Smallest safe decomposition: one implementer, slices S1 to S5 in order, one commit each.

## Decision

P2, one entry at the boundary on decaf's observers (`evidence/PROPOSALS.md`).

- P1 rejected: the caller would still choose the type.
- P3 rejected: outside what the owner asked, and other streams need order and replay.

Decaf is the right base. Its own code carries SSE whole; only the WebSocket side is new.

## Answers

- **Event that is not a stored record:** yes, end to end, with `adapter.refresh()` in the server and `observe()` in the browser. Run, both types.
- **Asking by item:** the observer names its item, so the topic is `WorkspaceFolder.*.<id>`; other folders and workspaces did not arrive. Run.
- **Access:** same token, Host and Origin rules; workspace and folder are checked before a topic is accepted. The token goes in a header (SSE) or in the first message (WebSocket). Run with a stand-in token check; Host and Origin only read in the code, C6 tests them.
- **Stored records:** the entry publishes through an adapter of its own that stores nothing, and refuses any name without a source. Run.
- **Coming back:** the server says each item once when it starts, so opening, drop and restart are one case. Run, both types.
- **Folders that change while open:** the page sends its new list on the same connection; the watch count followed it and ended at 0. Run.
- **Stored type:** read with the general settings when the page loads; a change takes effect when the page is loaded again. Read in the code.
- **Where things live:** table in the plan; 9 new product files, one responsibility each, inside the import rules.
- **What decaf cannot do:** it has no WebSocket (one dispatcher of ours), and its SSE needs `Access-Control-Allow-Credentials` when page and server have different origins, as in development. Run in Chromium: refused without it, works with it.
- **Old WebSocket:** only `LiveDoor` is reused. Dead for Files and removed: its two stream classes. The rest waits for the other consumers.

Not run: the real harness server with this design. The probe used decaf, Nest, `ws` and the real `FileWatchService`, with a stand-in workspace registry (`evidence/PROBE.md`).

## Files

This run created only this folder: `plan.md`, `checks.md`, `REPORT.md`, `IMPLEMENTER-PROMPT.md`, `REVIEWER-PROMPT.md`,
`evidence/PROBE.md`, `evidence/PROPOSALS.md`. No product code, no commit, nothing changed or deleted elsewhere.

The work will create 9 product files and 5 test files, and delete 3 files: the two stream classes and the test of the removed route.
The files it changes are listed in `IMPLEMENTER-PROMPT.md`.

## Decisions for the owner

1. DECISION FLAGGED FOR REVIEW: a new type takes effect when the page is loaded again vs at once — less code and no half-moved state; the field says it.
2. DECISION FLAGGED FOR REVIEW: send `Access-Control-Allow-Credentials` to the origins already allowed vs leaving SSE broken in development — decaf always asks for it.
3. DECISION FLAGGED FOR REVIEW: remove `GET /workspaces/:id/files/changes` vs keeping both — the Files tab is its only user on the screen today.
4. DECISION FLAGGED FOR REVIEW: use `@decaf-ts/for-http` without declaring it vs declaring it now — it is installed through `for-nest`; declaring changes the lock file. Recommended with the next install.
5. DECISION FLAGGED FOR REVIEW: a shown folder is listed once more when its watch starts vs a "ready" signal the screen would handle — one small request in exchange for no reconnection code in any screen.
6. DECISION FLAGGED FOR REVIEW: the limit becomes 1024 watched folders for a workspace vs 64 panels — folders are now shared by all pages.

The plan waits for the owner's approval: `**Approved**` is empty on purpose.

## Baseline gates

At the base commit:

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0 |
| `npx eslint src/shared src/backend/server src/backend/core/live plugins/core/src plugins/files/src` | exit 0 |
| Vitest, 11 files: file watch, general and model settings, required fields, four structure tests, `files-workspace-changes`, `live-door`, `live-phase2` | 249 passed |
| `npm run test:frontend -- '../../../plugins/files/src/ui/**/*.spec.ts'` | 19 files, 116 passed |
| `validate_plan.py` | 0 errors |
| `validate_checks.py` | 1 error: the missing approval, as expected |

Not run: `npm run build`, `npm run build:plugins`, the full lint and the full suite. The integration tests used the build already on disk.

## Complexity

6 - the path is proven and small, but it crosses server, two plugins and the browser, with token, Origin and the life of file watches at stake.

## Regression test

required: `tests/integration/server/updates.test.ts` (to write), which guards that a page receives the folders it asked for and no other, after a
server restart too, for both types (C1, C2, C5, C19); and the present `live-phase2` and `live-door` tests, which guard the connections that must not change (C27).

## Tokens

- planner: not available
- implementer: not available

## Implementation

Commits (branch `refactoring`, not pushed): `085001c5` server entry, `ef493d28` setting, `14a8cb30` client classes,
`7ff8f453` Files tab and removals. Two other commits landed between them from other work (`1b340730`, `69184207`).

### What was built

As the plan's path 1 to 8. A screen injects `HARNESS_UPDATES` and calls `observe(name, id, changed)`; the Files tab does
nothing else about connections. The server has one source registry, one rule for who follows what, and two ways in
(`/updates` by server-sent events and by WebSocket). The type is `GeneralSettings.connection`; a plugin overrides it with
`override readonly connection = CONNECTION_TYPE.WEBSOCKET;`.

### Data shape

- Stored: `GeneralSettings.connection`, `"sse"` or `"websocket"`, default `"sse"`; a row without it reads `sse`.
- Topic: `WorkspaceFolder.*.<encodeURIComponent of ["workspaceId","dir"], with . and * escaped>` plus decaf's last `.*`.
- Out: SSE `[name, "update", id, "{}"]` (the fourth element is decaf's serialization of its own context, empty);
  WebSocket `[name, "update", id]`.

### Deviations and flagged decisions

- DECISION FLAGGED FOR REVIEW: `CONNECTION_TYPE` is defined in `harness-plugin-sdk/src/shared/utils.ts` and re-exported by
  `src/shared/updates.ts` vs defined in `src/shared/updates.ts` — the settings model of the core plugin needs the values at
  run time and a plugin build does not resolve `@decaf-ts/harness/shared`. Still one definition. File outside the list.
- DECISION FLAGGED FOR REVIEW: the choice of type (`connectionType`) is in `src/shared/updates.ts` vs in
  `ConnectionAdapter.ts` — the service would import the adapter at start and pull `axios` into the first load.
- DECISION FLAGGED FOR REVIEW: decaf's `GET /updates/:model` is taken off vs left — it writes the raw arguments of an
  event and nothing asks for it.
- DECISION FLAGGED FOR REVIEW: the WebSocket side has its own `WebSocketServer` with a 1 MiB message limit vs the
  64 KiB of `LiveDoor` — 256 topics of long paths do not fit in 64 KiB.
- DECISION FLAGGED FOR REVIEW: `UpdateSubscriptions` keeps the accepted topics whole vs decaf's registry, which drops a
  topic over 512 characters without a word.
- DECISION FLAGGED FOR REVIEW: `tests/unit/structure/persistent-connections.test.ts` now allows a second client file that
  opens a WebSocket and a second server folder that takes an upgrade vs keeping its one-channel rule — the rule belonged to
  the design that is no longer followed (AD-094). File outside the list.
- DECISION FLAGGED FOR REVIEW: the tab enters its reduced mode on a tree `404` followed by a core list answer for any
  folder vs only for the root — the plan says it of the tree route, and a folder that does not exist fails both.
- DECISION FLAGGED FOR REVIEW: the files backend declares the shape of its source by itself vs importing `UpdateSource` —
  same build limit as the first item.
- DECISION FLAGGED FOR REVIEW: `Access-Control-Allow-Credentials` is the literal shape of door 3, so the `cors` library also
  sends it to an origin that is not listed vs a per-request option — without `Access-Control-Allow-Origin` the browser
  refuses anyway (C09 checks that header).
- Other files outside the list: `plugins/files/src/shared/errors.ts` and the Files tab `README.md` (documentation of what
  changed), `tests/integration/plugins/model-settings/restart-driver.mjs` (C22).
- The six decisions of the planner stand as the orchestrator accepted them.

### Difficulties

- `FileWatchService.openChanges` needs a decaf context: `FolderUpdateSource` receives the one of the bundle.
- A first plugin build that failed wrote `.js` files beside `src/shared/*.ts`; they were removed, none is committed.
- decaf does not export `HttpDispatcher`: the adapter takes it from the parent's `Dispatch()`.

### Scenario

(a) to (d) and the General field, in both languages: `evidence/after-walk.md`. All gave what the table of the plan says.
The final look is the owner's.

### For the owner

A server and a dev server that were already running from this checkout were not touched. The running server still has the
old code in memory: restart it before validating, or the Files tab of the rebuilt page does not update by itself.

### Documented symbols

`CONNECTION_TYPE`, `ConnectionType`, `CONNECTION_TYPES`, `connectionType`, `UPDATES_PATH`, `UPDATE_EVENT`,
`UPDATES_LIMITS`, `UPDATES_CODE`, `UpdateSource`, `UpdateSourceRegistry`, `UpdateItem`, `encodeUpdateId`, `decodeUpdateId`,
`updateTopic`, `parseUpdateTopic`, `UPDATES_ALIAS`, `UpdateSourceService`, `UpdateSubscriptions`, `UpdatesController`,
`updatesModule`, `WebSocketUpdates`, `DoorEntry`, `LiveDoor`, `ConnectionAdapter`, `ConnectionOptions`, `ObservedItem`,
`WebSocketDispatcher`, `DcfHarnessConnectionService`, `HarnessUpdates`, `HARNESS_UPDATES`, `HarnessPlugin.connection`,
`HarnessPreferencesService.loaded`, `GeneralSettings.connection`, `WORKSPACE_FOLDER_UPDATES`, `workspaceFolderId`,
`parseWorkspaceFolderId`, `FolderUpdateSource`.

### Changed files

New: `src/shared/updates.ts`, `src/backend/core/updates/UpdateSourceService.ts`, `src/backend/server/updates/`
(`UpdateSubscriptions.ts`, `UpdatesController.ts`, `WebSocketUpdates.ts`), `plugins/core/src/ui/connection/`
(`ConnectionAdapter.ts`, `WebSocketDispatcher.ts`, `connection.service.ts`),
`plugins/files/src/backend/updates/FolderUpdateSource.ts`; tests `updates.test.ts` (integration and `tests/unit/shared`),
`update-source-service.test.ts`, `connection.test.ts`.
Removed: `FilesChangesStream.ts`, `changes.stream.ts`, `files-workspace-changes.test.ts`, the `files/changes` route,
`watch()` of the files transport, the reconnection of the tab.
Changed: see `git show --stat` of the four commits.

## Proofs

`proofs.md` has each proof of `checks.md` as run. Full suite: the implementer's run had 3 files failing (REVIEW.md, finding 2, fixed below); not run again.

## Fix round 1

| Finding | Cause | Change | Proof |
| --- | --- | --- | --- |
| 1. SSE page misses what changed after a drop the server did not see | the new stream took over the claim, so `follow` found every item already followed and said none | `UpdateSubscriptions.claimConnection` notes the takeover and `UpdateSourceService.follow(page, topics, true)` says the followed items again; watches stay | `updates.test.ts` C19 drop case, both types, with a proxy that cuts the page side only, then ends the old link: one watch, later change still told. SSE red before |
| 2. three exposure suites did not load | their mocks lacked what the updates module takes from `for-nest`, and `Inject` from `@nestjs/common` | mocks completed, no assertion changed. The exposure list names generated model routes only; the updates controller is not a model | 3 files, 6 tests passed |
| 3. refused WebSocket retried every second | wait reset on `open`, token judged after it | reset on the first message received | C05 wait case, red before (5 attempts in 4.5 s, now at most 3) |
| 4. errors dropped silently | `catch(() => undefined)` | `Logging.for(...).error` | tsc and eslint; no test |
| 5. failed watch never tried again | its key stayed in the list of the page | two lines in `open`: forgotten by its pages, so their next list opens it | unit case in `update-source-service.test.ts`, red before |
| 6. documents | - | `checks.md` no longer names the missing test file; root `AGENTS.md` module map names the updates entry; `proofs.md` written | - |

The test token now reads `fake-test-token-not-a-secret`; the old value stays in the history of `14a8cb30`.

Commits: `9a0b9a64`, `7661a36c`, `d8d59918`, `34cc2a72`. Gates: both typechecks and eslint on the changed files exit 0. Full suite not run.
Findings 1 and 5 are server code: restart it with `npm start`, which rebuilds what is older than its source (with `--no-build`, run `npm run build` first).
Findings 3 and 4 are client code: the dev server rebuilds it, reload the page.
Documented symbols: `UpdateSourceService.follow`, `UpdateSubscriptions`, `WebSocketDispatcher`.

Tokens of this round: not available.

Deviations and decisions of this round:

- Tests and fix went in one commit, not the failing test first in its own commit (the red run is in `proofs.md`). `9a0b9a64` also holds the
  refused-token test, which passes only from `7661a36c` on.
- Skills: `harness-plugin` before editing; `typescript`, `vitest` and `skt-code-documenter` only after the commits, to check the diff.
  `harness-ui-components` not loaded: no component, screen or panel changed.
- DECISION FLAGGED FOR REVIEW: the exposure suites' list stays as it is vs naming the updates controller — the list names generated model routes.
- DECISION FLAGGED FOR REVIEW: the old test token was replaced vs left — it did not read as fake.
- `plugins/core/package.json` does not declare `@decaf-ts/logging`, now imported by `connection.service.ts`; the root does. Declare it with
  `@decaf-ts/for-http` at the next install.

STATUS: IMPLEMENTED
