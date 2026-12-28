# list

`DcfHarnessWorkspacesListComponent` (`ngx-decaf-harness-workspaces-sessions-list`): what is left of the sessions list of
the side menu of the Workspace, after its sections became components. It puts them together in one workspace and
in all of them.

## API

- `workspaceId` (`input<string | null>`) — scoped when set, all workspaces grouped when `null`.
- `workspaceOptions` (`input<IHarnessWorkspaceOption[]>`) — choices of the scoped folder selector.
- `activeSessionId` (`input<string | null>`) — highlighted conversation.
- `showOrchestration` (`input<boolean>`, default `false`) — draws the "Orquestração" pill.
- `headerActions` (`input<boolean>`, default `true`) — draws the search, refresh and new-session actions of the
  scoped header.
- `searchResultLimit` (`input<number>`, default `50`) — cap of the local search results.
- `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` — the `IDecafComponent` surface.
- Outputs: `sessionSelected`, `newSession`, `workspaceSelected`, `orchestrationClick`, `refreshDone`,
  `sessionArchived`, `sessionUnarchived`, `sessionDeleted` (one for each conversation removed for good, by the
  delete or by a 404 on delete).
- Methods used by its host: `refresh()`, `focusSearch()`, `handleToggleSearch()`, `handleArchiveSession(row)`,
  `handleUnarchiveSession(row)`, `dismissArchiveDialog()`.
- Signals exposed: `workspaces`, `sessions`, `loading`, `error`, `groups`, `allRows`, `archivedSessionIds`,
  `archiveDialog`, `archiveBusy`, `archiveError`, `renameDialog`, `renameBusy`, `renameError`, `deleteDialog`,
  `deleteBusy`, `deleteError`, `canDeleteConversations`.

## Composition

- The state and the actions live in `DcfHarnessWorkspacesListStore`
  (`plugins/workspaces/src/ui/services/session-list.store.ts`), one instance for this list (`providers`). The
  component gives it the signals of its inputs and its outputs through `connect` and keeps what needs the host
  element: the palette class, the search focus, the click blocked while the stop-and-archive dialog is busy,
  the reader of the row after a row (`setRowNeighbor`) and one focus helper (`restoreRowFocus`) that gives the
  focus after a row moves or leaves (pin, unpin, archive, unarchive and delete): its row when still shown, else
  the row after it, else the section toggle, and only when the focus was lost (on `body` or on an element that
  left the page), never out of an open window or a field.
- `ngx-decaf-harness-workspaces-folder`: the folder selector, or the folder name with one choice, and the group
  fold button of all-workspaces mode.
- `ngx-decaf-harness-workspaces-filter`: the view options button and menu of archived rows, the search toggle and
  the search box (`part="box"`). The search toggle emits `toggleSearch`; this component answers with
  `handleToggleSearch()`, which leaves the tree first, opens the box and asks for the focus on that gesture (the box
  never takes the focus when it is created again after an error).
- `ngx-decaf-harness-workspaces-pinned`: the Fixadas section of one workspace.
- `ngx-decaf-harness-workspaces-conversations`: the Sessões section of one workspace, or the rows of one group.
- `ngx-decaf-harness-workspaces-view`: in one workspace, takes the place of the whole side menu while the view of
  the slot `workspace.sidebar.view` (the file tree) is chosen. The header button that changes it
  (`sessions-list-view-toggle`) exists only in Sessions mode, with a registered view (`view.registry.ts`) of an
  active plugin. The choice is kept in this browser (`dcf-harness-sidebar-view.v1`). The header, the filter and
  Pinned are hidden only while the tree is really drawn (not searching, loaded and not failed); pressing Search
  leaves the tree for the sessions and opens the search box. The button raises `focusRequest` for the tree once: it
  is cleared after the tree received it, so another workspace does not take the focus to its search. A reload of the
  page with the tree stored does not raise it.
- `ngx-decaf-harness-workspaces-row`: one conversation (state, fork mark, title, time, menu) and its search
  result.
- `ngx-decaf-harness-workspaces-archive-dialog`: the stop-and-archive question.
- `ngx-decaf-harness-workspaces-rename-dialog`: the rename question, with the present title selected.
- `ngx-decaf-harness-workspaces-delete-dialog`: the delete-for-good question, offered only while the workspace
  setting `deleteConversations` is on, with what stops in the archive's lines and a `409` flow that sends
  `stopActivity` on the next press.
- The list draws the loading, error and empty states, the orchestration pill, the refresh, new-session and
  switch buttons, the search results panel and the archived-only empty view.
- In the scoped mode the header button `sessions-list-view-toggle` changes the Sessions section for the view a
  plugin registered (`workspace.sidebar.view`, the file tree). In that tree mode the scoped branch draws only
  `ngx-decaf-harness-workspaces-view`: no workspace header, no filter, no Pinned and no Sessions while the tree
  is really drawn; its `closeEvent` switches back to Sessions, focusing the toggle button. With the
  files plugin off the Sessions mode shows. The choice stays in `dcf-harness-sidebar-view.v1`.

The pure helpers of the list stay in `harness-session-list.model.ts` (groups, ordering, fork nesting, 5-row
collapse, search); the live marks of the tab's notices in `helpers/workspace-session-notices.ts`; the rows of the
row menu in `helpers/conversation-menu.ts`.

Spec: `list.component.spec.ts` and `harness-session-list.model.spec.ts` (`npm run test:frontend`).
