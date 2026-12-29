# Implementer, step 3B: the page follows a conversation by the entry

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `REVIEW.md` of this folder has `APPROVED` for step 3. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`. It also needs the switch of the side panel committed: both change `workspace.service.ts` and `app.config.ts`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Live connection", "Architecture before tests"); in this folder `plan.md` (general part, S3B, door 5, "Step 3B"),
`checks.md` (the checks of this step), `evidence/PROBE.md`, `REVIEW.md`. Build only this step. The code may have moved since 2026-12-26: search again before each deletion, and trust the code.

## Skills, in this order

1. `workdocs/ai/skills/harness-plugin/SKILL.md`, with `references/updates.md` and `references/decorators.md`
2. `workdocs/ai/skills/harness-ui-components/SKILL.md`, with `references/transport.md`
3. `decaf-angular`, `decaf-angular-providers`, `decaf-angular-testing`, in `workdocs/ai/skills/`
4. global `typescript`, `vitest`, and `spec-lean` (its `references/build.md`)

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes with the slice, before the code: see it fail once.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this step in `checks.md` and its `Build` line. The live scenario is the real server and the real entry; the browser is the owner's.
4. Write the report.

This is the heart of the product. A slice that does not hold is reported, never covered: the application must answer a message after each commit.

Read before writing: `harness-agent-chat.transport.ts` whole, `session.follower.ts`, `harness-event-mapping.ts`, and in `workspace.service.ts` `followGenuiAction`, `recordLiveFrame`, `followedStreamOpens`, `checkFollowed`, `look`, `turnBeganElsewhere`, `followTurn`. `live-phase3.test.ts` has most of the scenarios.

## Slice 1 - one follower

Rewrite `HarnessSessionFollower` over `HARNESS_UPDATES`; no other class for this. It observes `Session` with `{ hidden: true }`, from a given `seq`, and hands on, in order, each durable event once and each text piece once.

1. At each `changed()` it reads `GET /sessions/:id/history?after=<last seq>`, page after page while `hasMore`. What arrives meanwhile waits.
2. It hands on the events above the last `seq`; then of `partial` only the text it did not show yet of that step, by the length of text and of reasoning already handed on, and remembers `pieces`; then what waited: events above the last `seq`, pieces of the step above `pieces`.
3. A piece of a step that has its message is dropped. A new `step/start` begins the count again.
4. A `changed()` that comes during a read asks for one more read after it. It also comes when another tab joins, so reading again changes nothing on the screen.
5. A read that fails tries again (1 s, doubled up to 10 s): no other `changed()` is going to come. `400`, `401`, `403` and `404` are told to the caller and end it: the entry itself never says that an item was refused.
6. It says when each read ended, so that the caller can ask whether the turn still runs.

`HarnessApiClient` gains the read of one page. `src/ui` may not import the application nor the core plugin: a token `HARNESS_SESSION_FOLLOWER` beside `HARNESS_WORKSPACE_NOTICES`, bound in `app.config.ts`.

Tests: new `tests/integration/frontend/session-follow.test.ts`, for SSE and WebSocket. Bring the cases of `live-phase3.test.ts` ("session follower on") with their claims and the way they cut a connection, now of `/updates`; the cases of the old class (cursor of the open frame, catalogue, subscribers) leave with it in slice 2, and `live-phase3.test.ts` with them.
How each moment is made with no browser:

| Moment | How |
| --- | --- |
| text in pieces, a tool that runs | a provider and a tool of the test that go on when told |
| reload in the middle | a second injector, with nothing of the first, in a given moment |
| two tabs | two injectors with a connection each |
| the server restarts | `close()` and a boot on the same port and the same data; the turn is open in the log |
| hidden page | `visibilityState` and the event on the document of the injector; the server counts its connections |
| the connection comes late | `/updates` answers `503` for a while, with a server in front |

Commit: `DECAF-895 feat(chat): follow a conversation through the updates entry`

## Slice 2 - send, open and drawn action

- `send`: after `ensureSession` it follows from the last `seq` the page has, and posts at once, with no wait for the connection: what is missed is in the log. The frames wait for the id of the message, as today. Its turn begins at the durable `turn/start` whose `inputId` is that id; durable events are folded by `foldSessionEvent`, as `replay` does.
  "The stream closed before the turn completed" does not exist any more: a cut is repaired. After each read but the first it asks the session: when nothing runs or waits twice in a row, the turn is ended with the text of today for an interrupted one.
- `replay`: its log, its turns behind and its calls of other turns stay; only the stream under it changes. `followedStreamOpens` is called at each read. A refusal ends it with its reason, as today.
- `followGenuiAction`: the same follower, by the token; it ends at `turn/end` or when the conversation changes.
- An idle conversation is not followed. `turnBeganElsewhere` starts it, by the notice, and the text so far covers the delay. Prove `BUG-25-12-2026-02` with the case of two tabs, and move its file to `workdocs/ai/artifacts/.history/`.
- The queue: with the page hidden, a turn that ends lets the item go, the queue sends, and the new item opens the connection again.

Deleted: `startEventStream`, `openSessionStream`, `startApprovalStream`, `consumeStream`, `parseSseChunk` and their types in `harness-api.client.ts` when nothing uses them; `src/frontend/src/app/runtime/connection`; `session.stream.ts`; `startEventStream` and its types in `workspace-api.ts`; `SessionStream` of `src/backend/server/live/session.ts` with its line in `bootstrap.ts`.
The routes `/events/stream` and `/sessions/:id/stream` stay, for programs outside, with their tests.

Specs of the page: they run against the server of the stories. It gains one method that gives a `HarnessUpdates` over its own events, and `partial` in the history; the specs and the story of the Workspace give that value. Adjust `harness-agent-chat.transport.spec.ts`, `open-running-session.spec.ts`, the upload one, `workspace.service.spec.ts` and the one of the chat in `plugins/workspaces`:
**the claim of each case stays**. A case whose claim no longer makes sense is named in the report, with the reason; "opens no stream" becomes "observes nothing". `harness-agent-chat-transport.test.ts` runs on the real entry.
`persistent-connections.test.ts`: `session`, `harness-api.client.ts`, `harness-agent-chat.transport.ts` and `workspace.service.ts` leave the lists. When the mark `PERSISTENT-CONNECTION` stays in a file that opens nothing, take it out.

Commit: `DECAF-895 feat(chat): send, open and act on one follower`

## Slice 3 - documents

`plugins/chat/src/ui/components/chat/README.md`, `plugins/workspaces/src/ui/components/chat/README.md`, `src/backend/server/AGENTS.md`, `plugins/core/AGENTS.md`, root `AGENTS.md`, `workdocs/architecture.md`, `workdocs/5-HowToUse.md`, `README.md` where they say how the page follows a turn, `PARITY.md`, `BUG-23-12-2026-11` (what is closed).

Commit: `DECAF-895 docs(chat): describe the follower of a conversation`

## What it meets

Alone: `workspace.service.ts` and `app.config.ts` are of the side panel switch, of `open-in-app` and of the move of `src/ui` too. After the first two, before the move.

## Rules

- The owner refuses excess: no option, class or file that the plan does not name. No screen or plugin opens a connection or knows an address or a type. No old path beside the new one at the end of the step.
- Others work in the same tree. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. When one of your files has a change
  that is not yours, keep it: commit only your own part if the file lets you, otherwise leave the file out and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start, and wait.
- Before a `Run` that boots the server, build what you changed: `npm --prefix plugins/<folder> run build`, and `npm run build` when `lib` is older than `src/backend` or `src/shared`. Nothing that a build makes is committed.
- Run also the unit tests of each plugin and folder you touched (`tests/unit/plugins/<name>`, `tests/unit/server`, `tests/unit/core`), one run at a time, before the first edit and at the end. A bundle that registers a source needs `harness-update-sources`: a unit test with a small context has to import it (this broke a test of Git in step 1).
- Never loosen a rule of a structure test; its lists only get shorter. After a change in a plugin run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- Update the documentation comments of what you touch, and give each new public symbol its own.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, `rm -rf` (use `git rm` for the files named here); opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; touching `plugins/side-panel`.
- The repository is public: no private name, token or path outside it in a committed file. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-connections-3b.md`: base commit and commits; what was built and the shape of the data; files changed and deleted; the output line of each proof C30 to C39 (and C25 to C28 again) and of `Build`; what differs from the plan; what the owner must try (rows of this step in "Owner validation" of the plan,
and that the server must be restarted); documented symbols; flagged decisions; tokens or `not available`. A gate that you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/frontend/src/app/transport/session.follower.ts
- src/frontend/src/app/transport/session.stream.ts
- src/frontend/src/app/transport/harness-agent-chat.transport.ts
- src/frontend/src/app/transport/harness-event-mapping.ts
- src/frontend/src/app/services/harness-api.client.ts
- src/frontend/src/app/runtime/connection/controller.ts
- src/frontend/src/app/runtime/connection/index.ts
- src/frontend/src/app/runtime/connection/recovery.ts
- src/frontend/src/app/runtime/connection/sse-stream.ts
- src/frontend/src/app/runtime/index.ts
- src/frontend/src/app/app.config.ts
- src/ui/harness/workspaces/session-follower.ts
- src/ui/harness/workspaces/workspace-api.ts
- src/ui/harness/workspaces/workspace.service.ts
- src/ui/harness/workspaces/workspace-turn-state.ts
- src/ui/harness/public-api.ts
- src/ui/stories/pages/mock-server.ts
- src/ui/stories/pages/workspace-mock-server.ts
- src/frontend/src/app/pages/workspace/WorkspacePageModel.stories.ts
- src/backend/server/live/session.ts
- src/backend/server/bootstrap.ts
- src/frontend/src/app/transport/harness-agent-chat.transport.spec.ts
- src/frontend/src/app/transport/harness-agent-chat-upload.spec.ts
- src/frontend/src/app/transport/open-running-session.spec.ts
- src/ui/harness/workspaces/workspace.service.spec.ts
- plugins/workspaces/src/ui/components/chat/chat.component.spec.ts
- tests/integration/frontend/session-follow.test.ts
- tests/integration/frontend/live-phase3.test.ts
- tests/integration/frontend/harness-agent-chat-transport.test.ts
- tests/integration/frontend/harness-loopback-server.ts
- tests/unit/structure/persistent-connections.test.ts
- plugins/chat/src/ui/components/chat/README.md
- plugins/workspaces/src/ui/components/chat/README.md
- plugins/core/AGENTS.md
- src/backend/server/AGENTS.md
- AGENTS.md
- PARITY.md
- README.md
- workdocs/architecture.md
- workdocs/5-HowToUse.md
- workdocs/ai/artifacts/BUG-23-12-2026-11-open-tabs-use-every-browser-connection-a.md
- workdocs/ai/artifacts/BUG-25-12-2026-02-a-turn-started-in-another-tab-does-not-s.md
