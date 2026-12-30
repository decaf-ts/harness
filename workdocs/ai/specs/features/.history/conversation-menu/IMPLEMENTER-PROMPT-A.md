# Implementer A: the server of the menu of a conversation (S1 to S3)

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `plan.md` has its `**Approved**` line, step 6 of `connections` is approved, and part 1 of `src-ui-move` too. Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`. Part 2 of `src-ui-move` may run beside you: it does not touch `src/backend`, `src/shared` nor `plugins/workspaces/src/{shared,backend}`, and you touch nothing in `src/ui`, `src/frontend` nor `plugins/*/src/ui`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md`; in this folder `plan.md`, `checks.md`, `REPORT.md`; the ticket `workdocs/ai/artifacts/TICKET-26-12-2026-03-the-menu-of-a-conversation-offers-every-act.md`; `src/backend/core/AGENTS.md`, `src/backend/server/AGENTS.md`, `plugins/workspaces/AGENTS.md`.
The code may have moved since 2026-12-26: search again (CodeGraph, or `graphify query`, before `grep`) and trust the code.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`)

1. `harness-plugin`, with `references/persistence.md` and `references/updates.md`
2. `harness-settings`, with `references/model.md` and `references/saving.md`
3. global, when your harness has them: `security-check`, `typescript`, `vitest`, and `spec-lean` (its `references/build.md`)

## Steps of the playbook (feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. Follow `## Regression test`: when `required`, the test comes with the slice, before the code.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run the live scenario on the surface; save `after-*` evidence. Run the affected gates (flow, "Gates"; and every `checks.md` proof on the spec route).
4. Report in `REPORT.md`: what was built, the data shape, deviations, flagged decisions, the scenario's result, `## Tokens`.

The surface here is the real server over HTTP, booted on a temporary folder, as the tests of `tests/integration/server` do. Each test is seen failing once, for its reason. Your report goes to `workdocs/ai/reports/` (see End), not to `REPORT.md`.

## Slice 1 - pins and unread (C1 to C3)

- `WorkspaceRegistryState.unreadSessionIds`, optional, and the same in `RegistrySnapshot`, `loadSnapshot` and `persistSnapshot` (`src/backend/core/workspace/WorkspaceRegistry.ts`): a row without it is `[]`. `markUnread` and `markRead` copy `pinSession` and `unpinSession`: the same queue, `assertSessionKnown`, the refusal of an archived one, the frame `{ type: "unread", unreadSessionIds }`. Archive, one and all, filters it as it does the pins. `baseline()` gives it.
- `POST /workspaces/sessions/:sessionId/unread` and `/read` in `workspace.controller.ts`, beside pin.
- The notice `{ type: "session-marks", sessionId }` in `src/shared/notices.ts`: `noticeOf` (`src/backend/server/events/notices.ts`) reads the frames `pinned` and `unread`. A frame has the whole list, so it gains the id that changed. No content in a notice.
- `src/shared/remote/device-routes.ts`: the two routes, beside pin.

`DECAF-895 feat(workspace): keep a conversation as unread and tell the pages`

## Slice 2 - rename and fork (C5, C6)

- `PATCH /sessions/:id` in `sessions.controller.ts` -> `SessionsApiService.rename` -> `SessionTitleService.rename`. Import the service where it runs: known only as a type, it is never registered. It appends `session/title`, and `SessionLogService` already copies the title to the row and tells the pages; prove it, and that nothing that names a conversation by itself runs over a title with `source.kind` `user`. A conversation not saved yet is `404`: the page has no row for it.
- `SessionsApiService.forkSession`: with no `messageId` the boundary is the `seq` of the last `turn/end`; none is `409` `SessionForkError`. A `messageId` that is not a text or is empty stays `400`. The title of the fork stays as today.
- `device-routes.ts`: rename. Fork is there.

`DECAF-895 feat(sessions): rename a conversation and fork it at its end`

## Slice 3 - the setting (C7, first half)

`deleteConversations` in `WorkspaceSettings` (`@required() @prop()`, a switch as the ones of `SidePanelSettings`, label and help by key), its default `false` and its reader (a boolean, else `400` with the name of the field) in `plugins/workspaces/src/shared/settings.ts`. An older row has no field: `workspaceSettingsValues` gives the default. `WorkspaceSettingsService.conversationsDeletable()` answers it. When a type check of the screen wants the new field in a fixture, add it there, that line only, and flag it.
The core reads it as `src/backend/server/auth/approval-access.ts` reads the PIN (`pinStore`): by the service key, with an interface of its own, `false` when there is none or it throws.

`DECAF-895 feat(workspaces): add the setting that lets a conversation be deleted`

## Slice 4 - delete (C7 to C17)

`src/backend/core/session/SessionDeletionService.ts` (`@service("harness-session-deletion")`), the one place that decides. In this order, one conversation at a time (a second call for the same one waits for the first and gets its answer):

1. The setting; then the conversation. Its row is gone but the registry still names it: go on from step 7. Neither: `404`.
2. **What runs.** `WorkspaceRegistry.archiveSession(id, { stopActivity })` does both halves already: the `409` with the activity, or archive and stop. Delete goes through it, so a failure later leaves an archived conversation, and what refuses a step under an archived one holds. An archived one that still runs something (a stop that failed) is asked too.
3. Wait for the turn to end, at most 10 s: `isTurnRunning`, and the append queue. Late is not a failure: step 6 closes the door.
4. The delegated conversations: the origins of `DELEGATED_SESSION_ORIGINS`, by `parentSessionId`, from the leaves up, each by these same steps with no question. A circle of parents ends.
5. `workspace/session-deleted`, `{ sessionId }`, parallel, awaited. Each owner removes what it keeps, beside its listener of `workspace/session-archived` when it has one. An owner that fails is logged with the id and its name, and the delete goes on; what it left is found by the next delete only if the row is still there, so an owner of the core that fails (attachments, interactions, schedules) stops the delete before step 6.
   Owners, found by the models with a `sessionId`: `interaction/models.ts` (two), `deliverables/models.ts` (rows, not files), `schedule/models.ts` (schedules that target it, deliveries), attachments, `SessionSecretService.forget`, the goal and turn tracking caches, `SessionQueryService` (its search documents); in plugins: files (`SessionQuotes`), browser (tabs), terminal (`TerminalInteraction`), providers (`CliSession`: the link, never the file of the CLI), session-auto-resume (markers), inbox (items). Audit, cost, tasks and memory stay. A plugin that is off hears nothing: when it starts, its rows of conversations that are gone do no harm; say in the report which do this.
6. `SessionLogService.deleteSession(id)`: inside the append queue of the conversation; from its first line the id is closed: `append`, `runInAppendQueue`, `createSession` and `ensureSession` with it throw `SessionNotFoundError`. **`ensureSession` creates a row that is missing: without this a late event of the stopped turn brings the conversation back.** Events first, by the adapter's own `delete` and the prefix `<id>:` (read also what another process wrote, `loadForeignEvents`); the row last; then `knownSessions`, `lastSeq`, `eventCache`, `queues`, `turnControllers` and `sessionData.invalidate`.
   Measure 5,000 events on a temporary folder: over 5 s, delete in groups that let the loop breathe, and write the numbers.
7. The folder `.harness/sessions/<name>` with the name `ToolRegistry.sessionWorkingDirectory` gives (one function for the two, not a copy), under the root of its workspace: `lstat` of each part, as `SandboxPolicy.sessionFolder` does; a link anywhere, or a name of dots, touches nothing. Then `forgetSession` of the registry, in one write: workspaces, pins, archived, unread. Then `SESSION_CHANGE_CHANNEL` with `deleted`, and one log line: id, number of events, attachments and delegated ones. Never the title.

- **Attachments.** `Attachment` has an owner and no conversation; the bytes are shared by content. An id leaves when the user messages of no other conversation cite it: read them once, before step 6, for all the ids of this one (`collectAttachmentIds` of `SessionExportService` finds ids in a payload: use it, do not write another). `AttachmentService.delete` checks the owner of the request and already keeps bytes that another record has: a server-side way that does not depend on who asks, for this service only. `removeSessionView` for the copies.
- **Notice** `{ type: "session-deleted", sessionId }`, from `SessionChange.type` `"deleted"`. An archive goes on sending `session-removed`. `SessionSource` and `SessionTasks`: a page that follows a deleted conversation is told to stop, as for one it may not see.
- **Route** `DELETE /sessions/:id`, `stopActivity=true` in the query. Not in `device-routes.ts`: the list refuses what it does not name; prove the `403`. If the way to mark a route of this computer changed since, follow the one of `DELETE /workspaces/:id`.
- `tests/unit/structure/session-owners.test.ts`: reads every `@table` model with a field that names a conversation, and wants it in one of two lists, "removed by" and "stays because". A new model has to choose. The same file holds C17: no other caller of the `delete` of events.
- Two lines of code say the harness deletes no conversation: `FileQuotesService` and the class comment of `SessionLogService`. Root `AGENTS.md`, "Conventions": the text of door 5.

`DECAF-895 feat(sessions): delete a conversation for good`, in two or three commits when it helps the reading, the route last.

## Before the end

C1 to C3, C5 to C17, `Build`, the unit tests of each folder and plugin you touched, and `tests/integration/server` files that boot sessions, attachments, schedules and the workspace. Then `src/backend/core/AGENTS.md` (sessions, invariants), `src/backend/server/AGENTS.md`, `plugins/workspaces/{AGENTS.md,README.md}`, the `AGENTS.md` of each owner plugin, `README.md` (routes), `workdocs/5-HowToUse.md`, `workdocs/ai/specs/STATE.md` (doors 1 to 5, next free numbers), `PARITY.md`.

## Working rules

- The owner refuses excess: no option, class, route or file that the plan does not name.
- Others work in the same tree. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. A file with a change that is not yours: leave it out, or commit only your part, and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start (`ps`), and wait. Between commits run only what you touched.
- Never loosen a rule of a structure test nor add to its table of pending work. After a change in a plugin run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- Before a run that boots the server, build what you changed: `npm --prefix plugins/<folder> run build`, and `npm run build` when `lib` is older than `src/backend` or `src/shared`. Nothing that a build makes is committed.
- Update the documentation comments of what you touch, and give each new public symbol its own.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, deleting a folder by force from the shell (use `git rm`), `amend`; opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; reading or deleting the data of the running application (`.harness/` of the repository): every test has its own temporary folder.
- The repository is public: no private name, token or path outside it in a committed file. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-conversation-menu-a.md`: base commit and commits; what was built and the shape of the data; the list of owners, with what each removes and what stays; the measure of the 5,000 events; the output line of each check and of `Build`; what differs from the plan; what a person has to know (restart the server); documented symbols; flagged decisions; tokens or `not available`.
A gate you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

- src/backend/core/workspace/WorkspaceRegistry.ts
- src/backend/core/workspace/models.ts
- src/backend/core/workspace/types.ts
- src/backend/core/session/SessionDeletionService.ts
- src/backend/core/session/SessionLogService.ts
- src/backend/core/session/SessionQueryService.ts
- src/backend/core/session/working-directory.ts
- src/backend/core/attachment/AttachmentService.ts
- src/backend/core/interaction/InteractionService.ts
- src/backend/core/interaction/PermissionPresetService.ts
- src/backend/core/deliverables/DeliverableService.ts
- src/backend/core/schedule/archiveAdmission.ts
- src/backend/core/goal/GoalService.ts
- src/backend/core/events/EventBus.ts
- src/backend/core/tools/ToolRegistry.ts
- src/backend/plugins/builtin/base.bundle.ts
- src/backend/server/bootstrap.ts
- src/backend/server/module.ts
- src/backend/server/controllers/sessions.controller.ts
- src/backend/server/controllers/workspace.controller.ts
- src/backend/server/services/SessionsApiService.ts
- src/backend/server/services/SessionExportService.ts
- src/backend/server/events/notices.ts
- src/backend/server/updates/SessionSource.ts
- src/shared/notices.ts
- src/shared/remote/device-routes.ts
- plugins/workspaces/src/shared/models/WorkspaceSettings.ts
- plugins/workspaces/src/shared/settings.ts
- plugins/workspaces/src/backend/services/WorkspaceSettingsService.ts
- plugins/files/src/backend/services/FileQuotesService.ts
- plugins/files/src/backend/bundle.ts
- plugins/browser/src/backend/bundle.ts
- plugins/terminal/src/backend/bundle.ts
- plugins/providers/src/cli/backend/services/CliConversations.ts
- plugins/session-auto-resume/src/bundle.ts
- plugins/inbox/src/services/InboxProjectionService.ts
- tests/integration/server/conversation-marks.test.ts
- tests/integration/server/conversation-delete.test.ts
- tests/unit/core/workspace/*.test.ts
- tests/unit/core/session/*.test.ts
- tests/unit/plugins/workspaces/workspace-settings.test.ts
- tests/unit/structure/session-owners.test.ts
- tests/unit/structure/remote-policy.test.ts
- AGENTS.md
- README.md
- PARITY.md
- src/backend/core/AGENTS.md
- src/backend/server/AGENTS.md
- plugins/{browser,files,terminal,providers,workspaces}/AGENTS.md
- plugins/workspaces/README.md
- workdocs/5-HowToUse.md
- workdocs/ai/specs/STATE.md
