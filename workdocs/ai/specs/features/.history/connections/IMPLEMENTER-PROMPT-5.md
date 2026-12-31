# Implementer, step 5: terminal and live image, by a WebSocket of their own

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `REVIEW.md` of this folder has `APPROVED` for step 4. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`. It also needs the switch of the side panel committed.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Live connection", "Architecture before tests"); in this folder `plan.md` (general part, S5, doors 4, 6 and 7, "Step 5", assumptions 1, 2, 3, 6 and 7),
`checks.md` (the checks of this step), `evidence/PROBE.md`, `REVIEW.md`. Build only this step. The code may have moved since 2026-12-26: search again before each deletion, and trust the code.

## Skills, in this order

1. `workdocs/ai/skills/harness-plugin/SKILL.md`, with `references/updates.md` and `references/decorators.md`
2. `workdocs/ai/skills/harness-ui-components/SKILL.md`, with `references/transport.md`
3. `decaf-angular`, `decaf-angular-providers`, `decaf-angular-testing`, in `workdocs/ai/skills/`
4. global `typescript`, `vitest`, and `spec-lean` (its `references/build.md`); `security-check` for slice 3

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this step in `checks.md` and its `Build` line. The live scenario is the real server and the real entry; the browser is the owner's.
4. Write the report.

Never lose output, never kill a shell, never leave a terminal that looks alive and is not.

## Slice 1 - Node, and what the entry still needs

- `engines.node` of the root, `plugins/terminal` and `plugins/browser`: `^22.21.0 || >=24.9.0`, and the same text in their entries of `package-lock.json`, by hand, with no install. Evidence: assumption 6 of the plan. The root says `>=22.0.0` today, the two plugins `>=20.0.0`. npm only warns, so the number alone tells nobody.
- `@decaf-ts/harness-plugin-sdk/backend` gains two small functions, since both plugins need them and `LiveDoor` the first:
  - whether this Node takes a WebSocket: `undefined`, or a reason that names the present version and the range. By the presence of `shouldUpgradeCallback` in `http.createServer()`, never by reading the version;
  - a paced sender over `changed(data)`: `send(event)` answers `false` while more than 256 KiB wait for their promise, and `onDrain(listener)` tells when it may go on. This is the contract that both services already ask of their sink.
- `observe(..., { lost })`: called when the connection of the item falls, and when no first `changed()` came in `UPDATES_LIMITS.helloMs`, which is also how a refused item and an old Node are noticed. `WebSocketDispatcher` knows the fall; by SSE only the second case exists: say it in the comment. Nothing else uses it.
- `LiveDoor.attach` writes the reason in its warning.

Tests: `updates.test.ts` (`lost` once for each fall, and for a refused item); new `tests/unit/server/websocket-support.test.ts` (C48), with a server that has no callback: `live-door.test.ts` "attaches nothing" shows how.

Commit: `DECAF-895 feat(core): say when a Node takes no WebSocket`

## Slice 2 - the terminal

- `TERMINAL_UPDATES = "Terminal"`; the item is the id of the page. New `src/backend/updates/TerminalSource.ts`, registered in place of `registerLive`: `open(client, changed)` calls `TerminalLiveService.connect` with a sink made of the paced sender. The end of the item is the end of the page (no `onPageGone`): the grace begins there, as today with SSE.
- **One owner of a slow page: the entry**, which ends a page that takes nothing for 10 s. The service has a rule of its own (10 s, or 4 MiB waiting) that ends the sink while the item stays open: that would leave a dead terminal. So when the service ends a sink, the source connects again with a new one and says `changed()`; the page attaches again and receives the replay.
- `TerminalPlugin` gets its constructor, `type: WEBSOCKET, own: true`, with a comment that says why.
- `TerminalPtyTransport` is public and keeps its `stream(client, options)`. Only `TerminalPtyClient.stream` changes: it observes the item; `changed()` is `onOpen` and an event `ready`; a piece is `onEvent`, also one that comes before the first `changed()`; `lost` ends the promise with its reason. So `TerminalLiveConnection` keeps its states, its three tries and its `reconnected` untouched.
- The client is made outside Angular: `terminalConnectionFor` receives the entry from who calls it. **It must be the one of the injector of the plugin**; the root one would share the connection in silence. The panel service and the component both run in that injector: prove it with C50.
- `status()` answers `available: false` and the reason when this Node takes no WebSocket. The terminal already asks it when a try fails; it shows the reason with no repair command.

Deleted: `TerminalStream.ts`, `stream.ts`, `TerminalSseWriter`, `GET /terminal/live/:client`, `registerLive` of its context.
Tests: `terminal-live.test.ts` over the real entry in place of the event stream; the claims of `terminal-live-review` and `terminal-page-gone` stay, with the sink there is now; C43 with 20 MB and a reader that waits; C44, C45, C50, C52.

Commit: `DECAF-895 feat(terminal): move the terminals to a connection of their own`

## Slice 3 - the live image and the install of a browser

- `BROWSER_VIEW_UPDATES = "BrowserView"`; the item is the JSON `[viewId, sessionId]`, with `null` for no session, written and read by one pair of functions, as `workspaceFolderId`. `check` refuses a view id over 128 characters. `open` attaches with the paced sender and detaches at the end. A view has one viewer: the item is the same for one page only.
- **Security.** `harnessPort` came from the request of the stream, and is what stops a view from opening the harness. The entry has no request. Take it from the request of each command (`POST /browser/view/:viewId/:command`), before the command is looked at, and keep it in the view. A command with no port is refused as if every address of this computer were the harness.
  The check of redirects uses the same value. Prove C47 on the first command, after a return, and with a redirect.
- `BrowserPlugin` gets its constructor, as the terminal. `createHttpBrowserFeed` keeps its contract (`onOpen`, `onEvent`, `onClose`) and receives the entry from the panel, whose injector is the one of the plugin: `changed()` or the first piece is `onOpen`; the event `close` as today; `lost` is the close `1006`. So the panel keeps its tries.
- `GET /browser/chrome/status` says the reason when this Node takes no WebSocket, and the panel shows it in the place of "lost".
- Install: `BROWSER_INSTALL_UPDATES = "BrowserInstall"`, item `all`; `GET /browser/chrome/install` answers the present state in JSON; the feed keeps its contract, with the rule of the jobs of step 2.
- Frames: the service keeps the newest while the viewer is behind. The paced sender must not make a second queue.

Deleted: `BrowserViewStream.ts`, `BrowserInstallStream.ts`, `sse-sink.ts`, `view.stream.ts`, `install.stream.ts`, `event-stream.ts` with its spec (keep `authorization` where it is used), `GET /browser/view/:viewId/stream`, `registerLive` of its context.
Tests: `views.test.ts`, `browser-plugin-view.test.ts`, `browser-plugin-install.test.ts`, `feed.spec.ts`, `install-flow.spec.ts`, `panel.component.spec.ts` keep their claims; those that need a real Chrome are run only when it is there, and it is said.

Commit: `DECAF-895 feat(browser): move the live image to a connection of its own`

## Slice 4 - documents and lists

- `references/updates.md` and the creator skill: "Node 22.22 or a later 22, or 24.9 or later" becomes 22.21 or a later 22, or 24.9 or later; `lost`; the two plugins as the example of a heavy flow. README and AGENTS of terminal and browser, `plugins/terminal/workdocs/4-Description.md`, `PARITY.md`, root `AGENTS.md`, `README.md` where it says the Node that is needed, `STATE.md` (doors 6 and 7).
- `persistent-connections.test.ts`: `terminal`, `browser.install`, `browser.view` and the files of the two plugins leave. The list of the old classes is empty now, and so is the set of calls to `registerLive`: the two cases that ask for more than zero say zero, and step 6 takes them away.
- `live-phase2.test.ts` has nothing left: its claims are in the tests of the two plugins, and the file is deleted.
- The server of the stories answers what the panel and the terminal ask, by its `HarnessUpdates`.
- `BUG-23-12-2026-11` closes: write how, and move it to `workdocs/ai/artifacts/.history/`.

Commit: `DECAF-895 docs(terminal): describe the connection of the terminals`

## What it meets

After the switch of the side panel: `terminal-panel.service.ts`, `terminal-tabs.ts` and `browser/src/ui/panels.ts` change there. Before the move of `src/ui`. The remote control (`workdocs/ai/specs/features/remote-control`) puts its question in the way in of the server: between two steps, never beside one.

## Rules

- The owner refuses excess: no option, class or file that the plan does not name. No screen or plugin opens a connection or knows an address or a type. No old path beside the new one at the end of the step.
- Others work in the same tree. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. When one of your files has a change
  that is not yours, keep it: commit only your own part if the file lets you, otherwise leave the file out and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start, and wait.
- Before a `Run` that boots the server, build what you changed: `npm --prefix plugins/<folder> run build`, and `npm run build` when `lib` is older than `src/backend` or `src/shared`. The plugin SDK too: `npm --prefix harness-plugin-sdk run build`. Nothing that a build makes is committed.
- Run also the unit tests of each plugin and folder you touched (`tests/unit/plugins/<name>`, `tests/unit/server`, `tests/unit/core`), one run at a time, before the first edit and at the end. A bundle that registers a source needs `harness-update-sources`: a unit test with a small context has to import it (this broke a test of Git in step 1).
- Never loosen a rule of a structure test; its lists only get shorter. After a change in a plugin run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- Update the documentation comments of what you touch, and give each new public symbol its own.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, `rm -rf` (use `git rm` for the files named here); opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; touching `plugins/side-panel`, the shell of the application.
- The repository is public: no private name, token or path outside it in a committed file. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-connections-5.md`: base commit and commits; what was built and the shape of the data; files changed and deleted; the output line of each proof C43 to C53 and of `Build`; what differs from the plan; what the owner must try (rows of this step in "Owner validation" of the plan,
and that the server must be restarted); documented symbols; flagged decisions; tokens or `not available`. A gate that you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- package.json
- package-lock.json
- plugins/terminal/package.json
- plugins/browser/package.json
- harness-plugin-sdk/src/updates.ts
- harness-plugin-sdk/src/backend.ts
- src/backend/server/live/LiveDoor.ts
- src/shared/updates.ts
- plugins/core/src/ui/connection/ConnectionAdapter.ts
- plugins/core/src/ui/connection/WebSocketDispatcher.ts
- plugins/core/src/ui/connection/connection.service.ts
- plugins/terminal/src/shared/contracts.ts
- plugins/terminal/src/shared/live.ts
- plugins/terminal/src/backend/bundle.ts
- plugins/terminal/src/backend/index.ts
- plugins/terminal/src/backend/updates/TerminalSource.ts
- plugins/terminal/src/backend/live/TerminalStream.ts
- plugins/terminal/src/backend/services/TerminalLiveService.ts
- plugins/terminal/src/backend/http/TerminalController.ts
- plugins/terminal/src/ui/plugin.ts
- plugins/terminal/src/ui/public-api.ts
- plugins/terminal/src/ui/panel/terminal-panel.service.ts
- plugins/terminal/src/ui/components/terminal/terminal.component.ts
- plugins/terminal/src/ui/transport/stream.ts
- plugins/terminal/src/ui/transport/terminal-live.connection.ts
- plugins/terminal/src/ui/transport/terminal-pty.client.ts
- plugins/browser/src/shared/constants.ts
- plugins/browser/src/shared/protocol.ts
- plugins/browser/src/shared/view-source.ts
- plugins/browser/src/backend/bundle.ts
- plugins/browser/src/backend/updates/BrowserSources.ts
- plugins/browser/src/backend/live/BrowserViewStream.ts
- plugins/browser/src/backend/live/BrowserInstallStream.ts
- plugins/browser/src/backend/screencast/registry.ts
- plugins/browser/src/backend/screencast/sse-sink.ts
- plugins/browser/src/backend/http/BrowserController.ts
- plugins/browser/src/ui/plugin.ts
- plugins/browser/src/ui/public-api.ts
- plugins/browser/src/ui/components/panel/panel.component.ts
- plugins/browser/src/ui/components/chrome-install/chrome-install.component.ts
- plugins/browser/src/ui/helpers/event-stream.ts
- plugins/browser/src/ui/transport/feed.ts
- plugins/browser/src/ui/transport/install-feed.ts
- plugins/browser/src/ui/transport/view.stream.ts
- plugins/browser/src/ui/transport/install.stream.ts
- src/ui/stories/pages/workspace-mock-server.ts
- plugins/browser/src/ui/helpers/event-stream.spec.ts
- plugins/browser/src/ui/helpers/feed.spec.ts
- plugins/browser/src/ui/helpers/install-flow.spec.ts
- plugins/browser/src/ui/components/panel/panel.component.spec.ts
- plugins/terminal/src/ui/components/terminal/terminal.component.spec.ts
- plugins/terminal/src/ui/panel/terminal-panel.service.spec.ts
- plugins/terminal/src/ui/public-api.spec.ts
- src/ui/stories/pages/workspace-mock-server.spec.ts
- tests/integration/server/updates.test.ts
- tests/unit/server/websocket-support.test.ts
- tests/integration/terminal/terminal-live.test.ts
- tests/unit/plugins/terminal/terminal-live-review.test.ts
- tests/unit/plugins/terminal/terminal-page-gone.test.ts
- tests/unit/plugins/terminal/terminal-bundle-context.test.ts
- tests/unit/structure/terminal-plugin-structure.test.ts
- tests/integration/server/browser-plugin-boot.test.ts
- tests/integration/server/browser-plugin-view.test.ts
- tests/integration/server/browser-plugin-install.test.ts
- tests/integration/server/browser-plugin-real-chrome.test.ts
- tests/integration/server/browser-plugin-real-install.test.ts
- tests/unit/plugins/browser/backend/views.test.ts
- tests/unit/plugins/browser/docs.test.ts
- tests/unit/plugins/browser/structure.test.ts
- tests/integration/frontend/live-phase2.test.ts
- tests/integration/frontend/live-channel.test.ts
- tests/unit/structure/persistent-connections.test.ts
- workdocs/ai/skills/harness-plugin/references/updates.md
- plugins/creator/skills/creator/harness-ui-contrib/SKILL.md
- plugins/terminal/AGENTS.md
- plugins/terminal/README.md
- plugins/terminal/src/ui/README.md
- plugins/terminal/src/ui/components/terminal/README.md
- plugins/terminal/workdocs/4-Description.md
- plugins/browser/AGENTS.md
- plugins/browser/README.md
- plugins/browser/src/ui/components/chrome-install/README.md
- AGENTS.md
- README.md
- PARITY.md
- workdocs/ai/specs/STATE.md
- workdocs/ai/artifacts/BUG-23-12-2026-11-open-tabs-use-every-browser-connection-a.md
