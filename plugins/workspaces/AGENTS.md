# AGENTS.md - workspaces

`@decaf-ts/harness-workspaces`: the Workspace page slots, its chat and the workspace settings (v2 plugin, id `workspaces`, always on: `LOCKED_PLUGINS`).

## Boundaries

- `src/shared/models/WorkspaceSettings.ts` is the only settings model: the stored row (`harness_workspace_settings`) and
  the form of the Workspace group. A new option is a field of it, its default (`DEFAULT_WORKSPACE_SETTINGS`) and its
  reader in `src/shared/settings.ts`. `deleteConversations` (off by default) gates deleting a conversation for good;
  `WorkspaceSettingsService.conversationsDeletable()` answers it for the core, and an older row without the field reads as off.
  The list reads it from `HarnessPreferencesService.workspace().deleteConversations`, so the Delete row follows a save
  with no reload.
- `autoArchive` (off) and `archiveRetention` (14 days) are the rule of the auto-archive: `autoArchivePolicy()` gives it to
  `SessionAutoArchiveService` of the core, which reads it at each check. The plugin only keeps and draws the choice.
- `src/backend/`: `WorkspaceSettingsService` (`harness-workspace-settings`) validates, merges and stores the row and
  copies the old `workspace` group of `harness-settings` once; a failed read of it throws and stores nothing.
  `WorkspaceSettingsController` serves `/workspace-settings`. The bundle closes the generated routes.
- The approval PIN is off by default. The same service keeps it: its hash is in the secret vault (`harness-secret-store`),
  five wrong ones pause the checks, and the server approval check reads it. `/workspace-settings/pin` never answers the hash.
- `src/ui/slots.ts`: the slots of the Workspace page (top bar action, right panel tabs and their titles, the other view of the side
  menu (`components/list/view.registry.ts`, drawn by `components/view/`), branch seat, composer
  microphone, bottom part, the read-only conversation window (`workspace.conversation`) and the two places of the session
  info box) are this plugin's; `WorkspacesPlugin` (`src/ui/plugin.ts`) registers them. The light entry is
  `@decaf-ts/harness-workspaces/ui/shell`, which imports no component.
- `src/ui/components/onboarding/` is the first-workspace step of the onboarding window (`workspaces.onboarding`, slot
  `onboarding.step`, order 30, `props.skippable: true`, hooks `complete`/`status`/`leave`/`closed` in `src/ui/panels.ts`,
  loaded lazily with the component). Its rules live in `src/ui/services/onboarding.service.ts`
  (`DcfHarnessWorkspacesOnboardingService`, held by `OnboardingStepScope` of the workspaces plugin injector and
  disposed when the plugin is turned off): it drops the typed values and the created workspace when the opening ends or
  the window is closed, ignores answers of an earlier opening, and asks the window to focus the folder field with an
  error; the name takes the last part of a Windows or POSIX path. The name follows the folder until typed; the folder
  field is the core `ngx-decaf-harness-folder-field` (library folder tree over the host directory routes, which lists the
  nearest existing folder when a chosen path does not exist, and the computer folder chooser when available), the folder
  is required, Next creates the workspace and refreshes the page
  list, a refused folder keeps the values and says why under the field, and Skip on the last step (or Finish/"Concluir")
  stores `done` and opens the workspace; Skip on this middle step shows the next page without creating anything. The
  service extends `OnboardingStepState` exported by `@decaf-ts/harness-core/ui/shell`
  (`plugins/core/src/ui/onboarding/step-state.ts`). The general-settings step (`work folder`, global folder row,
  approval mode) is the core plugin's `core.onboarding-settings` (order 25).
- `src/ui/components/info/`: `ngx-decaf-harness-workspaces-info`, the icon of the `actions` region and its floating box;
  `info.registry.ts` keeps what it draws and imports no component. `info-entries/` draws one place of it,
  `environment/`, `connectors/`, `tasks/` and `conversation/` are its own groups (`src/ui/panels.ts`), and the shared group is
  `ngx-decaf-harness-info-group` of `plugins/core`. `src/ui/transport/` reads the session info routes.
- `src/ui/components/chat/`: `ngx-decaf-harness-workspaces-chat` places the chat of `plugins/chat` and binds it to the
  workspace (see its README). `components/approval-pin/` holds the PIN rows.
- The side menu of the Workspace is this plugin's UI too: `components/actions/` (Home, Search, Refresh, New session and
  the overflow; light entry `@decaf-ts/harness-workspaces/ui/menu`), `components/sidebar/` (the host of the page left
  part: registers the three actions, gives the page to the list), `components/folder/`, `components/filter/`,
  `components/pinned/` (the Pinned section and, through its optional inputs, the folded Orchestrations
  section between Pinned and Sessions; absent with none), `components/conversations/`, `components/row/` (the
  orchestration mark and, while the board plugin is on, the link to `/orchestration/<workspaceId>?sessionId=`),
  `components/archive-dialog/`,
  `components/rename-dialog/`, `components/delete-dialog/` and `components/list/` (puts the sections together in one
  workspace or in all). One store for each list, `services/session-list.store.ts`
  (`DcfHarnessWorkspacesListStore`), holds the baseline load (`GET /workspaces/baseline` with pins and unread marks,
  `GET /sessions/page`: 10 of the workspace, then "Show more" and the scroll, never an archived one; the pinned and
  the orchestration ones apart, and the orchestrations never in `rows` or `total`), notices (reads joined by conversation, one marks read for a burst of `session-marks`,
  `session-deleted` removes the row for good, `session-removed` stays an archive), archive and restore, pin/unpin and
  unread/read with an optimistic change (a refusal undoes only the conversation of that request, with a toast),
  rename and delete questions (`deleteConversations` only, the archive activity lines shared through
  `sessionActivityLines`; after a `409` delete focuses Cancel, says it stops the work and ignores the second click
  of a double click; a `404` takes the row away and emits `sessionDeleted`), fork through the page (one in flight;
  an answer after the person moved on is dropped) and export through `HARNESS_WORKSPACE_API.exportSession`, the
  Open in applications (`OpenInAppClient`, asked on menu opening while the plugin is active and again after a
  failed call; no workspace says why) and one focus helper of the list used after pin, unpin, archive, unarchive
  and delete (`rowFocus`), the search of the server, folds and groups; the list provides it. The rows of the conversation
  menu live only in `helpers/conversation-menu.ts`; the shared section classes in `helpers/session-list-theme.ts`; the
  notices of the list in `helpers/workspace-session-notices.ts`; the pure derivation of groups, ordering and fork nesting
  in `components/list/harness-session-list.model.ts`. `WorkspaceService.sessions` has only the conversations the page opened, never all of them: to know
  whether the server has another one ask `shownByServer`. It has one way for a conversation
  that is gone, `forgetDeletedSession` (removed from `sessions`; queue, fast mode, right panel tabs and topbar tab
  forgotten; open screen returns to a new conversation). Only the word of the server calls it: the `session-deleted`
  notice and the list's `sessionDeleted` answer, always obeyed, and a `404` when the connection comes back for the open
  conversation, only when the server has shown that id to this page (a list, a good read or a stored event). Any other
  conversation keeps its draft, queue, attachments, tab and address: never add a list of exceptions here. What was typed,
  queued and attached in the open conversation that is deleted or archived goes to the new one that takes its place;
  deleting the open conversation also marks it gone for the chat, so a file still uploading for it sends nothing and
  gives its text back after what was typed later; a sent message keeps its stored draft marked pending until the
  server stores it, so a refusal survives a reload while an accepted one drops it; a
  `session-title` notice re-reads the conversation and updates `sessions` and `openTabs` at once, keeping the same
  arrays when nothing changed;
  the list's focus helper gives the focus after a row moves or leaves only when it was lost (`body` or a removed
  element), never out of an open window or a field; and it marks an opened conversation as read (a refusal is
  silent). `src/frontend` mounts the sidebar from `@decaf-ts/harness-workspaces/ui`.
- Settings > Checks: section `checks` of the plugin (`src/ui/plugin.ts`, group `agents`, order 55, icon `ti-checklist`),
  layout `src/ui/layout/ChecksLayoutModel.ts` (title, Suggest and Add buttons, workspace select and count) with
  `src/ui/handlers/checks-section.handler.ts` (`bindSettingsFilter`, `ChecksSectionHandler.list` static). The list is
  `plugins/workspaces/src/ui/components/checks/` (`DcfHarnessWorkspacesChecksComponent`, read its README): every stored
  check with its last result and run time, the setup row, the `.harness/checks.json` row (write, approve, changed
  meanwhile), the suggest/edit windows through modals, Run all, Stop, the log preview and the approval question on a
  `401`. With file rules the rows are read-only and Suggest and Add are off; the board drawer keeps the approval of a
  file a task changed. The same component is the Checks tab of the right panel (`workspaces.checks`, slot
  `sidebar.right.pane.tab`, `src/ui/panels.ts`, `place` `"panel"` by default with only the `workspaceId` host input):
  the checks card with only Run and See the log, the hint of a file that waits or is wrong, the link to
  `/settings/checks?workspace=<ownerWorkspaceId>`, and the runs of before through `SessionPages<CheckRunView>` (10,
  "Show more", then the scroll; reloaded at each `changed`; task titles once through `HarnessUiApi.tasks({ workspaceId })`
  while plugin `board` is on). It reads the workspace checks routes of `HarnessUiApi` (`plugins/core/src/ui/api`) and
  follows the item `WorkspaceChecks` of the updates entry.
- Settings > Archived conversations: `services/archived.store.ts` extends the store of the side menu and changes only what is read
  (the first read is in `connect()`); `services/session-pages.ts` is the one way a list of conversations is read by page here: 10,
  "Show more", then the scroll (`[harnessInView]` of the core). `deleteConversations` is drawn there and not in the
  Workspace group: `WORKSPACE_GROUP_FIELDS` and `ARCHIVED_SETTINGS_FIELDS` say which screen draws and saves each field.
- `src/ui/helpers/settings-section.ts` (`WORKSPACE_SECTION`): the group under the general settings. The plugin class has
  no settings section of its own. Its load asks the editors of this computer with `OpenInAppClient`
  (`@decaf-ts/harness-open-in-app/ui/shell`, optional peer); a failed or absent plugin gives an empty list.

## What stays outside

- The workspace registry (`src/backend/core/workspace`) and the files API (`src/backend/server`, `plugins/files`).
- The rest of the Workspace page is this plugin's UI too: `services/` (`WorkspaceService`, `leave-workspace.guard.ts`,
  the branch and worktree registries, `session-list.store.ts`), `helpers/` (the page state of the conversation, draft,
  fast mode and queue, the activity and session models, the model choice, the transcript, the conversation menu, the
  section classes, the notices and `settings-section.ts`), `components/` (`bottom/`, `harness-new-workspace-dialog/`,
  `harness-workspace-approval-selector/`, `harness-workspace-topbar/`, `harness-workspace-topbar-host/`,
  `harness-workspaces-list/` with its card) and `undrawn/` (`harness-workspaces-page/` and
  `harness-workspace-session/`, drawn by no route, slot or template; `undrawn/package.json` says `sideEffects: false`).
  The light entry `@decaf-ts/harness-workspaces/ui/shell` exports the plugin class, the services and the helpers and
  imports no component; `@decaf-ts/harness-workspaces/ui` exports the components.
- The plugins drawn in the page (files, git, terminal) ask it only through `HARNESS_WORKSPACE_PAGE`
  (`plugins/core/src/ui/workspace/workspace-page.ts`, exported by `@decaf-ts/harness-core/ui/common`); the application
  binds the token to `WorkspaceService` in `app.config.ts`. The page itself, `WorkspaceService` and the hosts and
  registries live in this plugin.
- `src/frontend` mounts the chat on the page and the group in the settings (`plugin-settings.registry.ts`).

## Tests

`tests/unit/plugins/workspaces` and the specs in `src/ui` with
`npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts'`.


## Split view

The Workspace page draws one or two panes with `DcfHarnessWorkspacesPanesComponent`; each pane has its own `DcfHarnessConversationService`, and `DcfHarnessPanesService` owns the rest:

- **Address** (`split`, `splitWorkspace`): `goTo` of a pane and what opens or closes one end in one writer, which gives back its failure. `workspaceChanged` writes no address.
- **Rest**: the pane with the focus always has its objects. The other has them while the page is on screen and has room for two; otherwise it is only its address, follows nothing and asks nothing. The component only tells whether there is room.
- **What is not sent** is kept before a pane rests, closes, or is drawn again on the page of another workspace (`suspend`). The chat of a pane is not made again when the other opens or closes.
- **A conversation or a workspace that is gone** goes once to the panes (`forgetSession`, `forgetWorkspace`), never to each conversation. With two, its pane closes, also at rest, and what was not sent goes to the new conversation of that workspace, with a notice.
- **On screen** is decided by the workspace of the first pane (`firstWorkspaceId`), the one of the path, for both chats and for `leaveWorkspaceGuard`.

`HARNESS_WORKSPACE_PAGE` answers for the focused pane outside a chat and for the pane's own conversation inside a chat.
