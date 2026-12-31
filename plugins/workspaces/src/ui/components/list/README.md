# list

`DcfHarnessWorkspacesListComponent` (`ngx-decaf-harness-workspaces-sessions-list`): what is left of the sessions list of
the side menu of the Workspace, after its sections became components. It puts them together in one workspace and
in all of them.

## API

- `workspaceId` (`input<string | null>`) — scoped when set, all workspaces grouped when `null`, and nothing read while it is
  empty (the page does not know its workspace yet).
- `workspaceOptions` (`input<IHarnessWorkspaceOption[]>`) — choices of the scoped folder selector.
- `activeSessionId` (`input<string | null>`) — highlighted conversation. One that the rows read leave out is read by its id and
  drawn after them, unless it is archived.
- `showOrchestration` (`input<boolean>`, default `false`) — draws the "Orquestração" pill.
- `headerActions` (`input<boolean>`, default `true`) — draws the search, refresh and new-session actions of the
  scoped header.
- `searchResultLimit` (`input<number>`, default `50`) — rows asked to the search of the server, which looks in the titles
  of the whole workspace and never in the archived ones.
- `className`, `uid`, `locale`, `refreshing`, `enableDarkMode` — the `IDecafComponent` surface.
- Outputs: `sessionSelected`, `newSession`, `workspaceSelected`, `orchestrationClick`, `refreshDone`,
  `sessionArchived`, `sessionUnarchived` (never from the menu: only the archived settings restore), `sessionDeleted` (one for each conversation removed for good, by the
  delete or by a 404 on delete).
- Methods used by its host: `refresh()`, `focusSearch()`, `handleToggleSearch()`, `handleArchiveSession(row)`,
  `dismissArchiveDialog()`; of its store, `sessionOf(id)`: a row as the list or the search read it.
- Signals exposed: `workspaces`, `sessions`, `loading`, `error`, `groups`, `allRows`, `agents`, `agentsError`,
  `agentsApprovalPrompt`, `agentItems`, `archivedSessionIds`,
  `archiveDialog`, `archiveBusy`, `archiveError`, `renameDialog`, `renameBusy`, `renameError`, `deleteDialog`,
  `deleteBusy`, `deleteError`, `canDeleteConversations`.

## How it reads

The first 10 conversations of the workspace, the pinned, orchestration and agent main ones apart, and never an archived one:
`GET /sessions/page`. Orchestrations, pinned and the main conversations of agents and rooms (`agents`) come apart with page 1 only and with no search, never in `rows` nor in `total`; a
search gives them in `rows`. A new row with `room` put by a notice goes to `agents` too (`SessionPages.put`). Rooms are
in `group.agentRows`, after the agent main conversations (pinned rooms stay in `pinnedRows`, never in `unpinnedRows`; a
fork of a room is ordinary). The agents of the workspace are read with `GET /agent-conversations` and followed through
the `AgentConversations` updates item of the workspace; a failure keeps the rows and shows `agentsError` with Retry. With more than
10, "Show more" reads the next ones and from there the scroll asks, 60 at a time. That lasts while the page is open and is not
stored. A conversation created, renamed, archived or deleted, here or in another tab, changes the rows at once, and 300 ms later
what is on screen is read again in one request: without it the next page skips or repeats a row.

## Composition

- The state and the actions live in `DcfHarnessWorkspacesListStore`
  (`plugins/workspaces/src/ui/services/session-list.store.ts`), one instance for this list (`providers`). The
  component gives it the signals of its inputs and its outputs through `connect` and keeps what needs the host
  element: the palette class, the search focus, the click blocked while the stop-and-archive dialog is busy,
  the reader of the row after a row (`setRowNeighbor`) and one focus helper (`restoreRowFocus`) that gives the
  focus after a row moves or leaves (pin, unpin, archive and delete): its row when still shown, else
  the row after it, else the section toggle, and only when the focus was lost (on `body` or on an element that
  left the page), never out of an open window or a field.
- `ngx-decaf-harness-workspaces-folder`: the folder selector, or the folder name with one choice, and the group
  fold button of all-workspaces mode.
- `ngx-decaf-harness-workspaces-filter`: the search toggle and the search box (`part="box"`). The search toggle emits `toggleSearch`; this component answers with
  `handleToggleSearch()`, which leaves the tree first, opens the box and asks for the focus on that gesture (the box
  never takes the focus when it is created again after an error).
- `ngx-decaf-harness-workspaces-pinned`: the Fixadas section of one workspace.
- `ngx-decaf-harness-workspaces-pinned` (bound again): the Agents section of one workspace, between the pinned and
  the orchestrations, from `group.agentRows`, folded by `store.foldedAgents()`, drawn only when there is an agent
  row, an answer or an error (`testId="sessions-list-agents"`, `agents` on). It holds the talk menu
  (`sessions-list-agents-add`, `sessions-list-agents-menu`; its first row `new-room` calls `store.newRoom()`, then
  the agents with a divider after it), the approval question, the failure alert and the
  five-row cut; each row's title is the agent name (or the room title, `harness.sessionsList.room.untitled` when it is
  the default) and its mark says what the agent does. The store also exposes `updateRoom(row, patch)` (a failure
  shows a toast) and the room rows and actions of `conversation-menu` (`roomAgents`, `roomAgentsError`, `takeOut`,
  `chooseLead`).
- `ngx-decaf-harness-workspaces-pinned` (bound again): the Orchestrations section of one workspace, between the
  agents and the ordinary ones, from `group.orchestrationRows`, folded by `store.foldedOrchestrations()`, absent
  when there is none (`testId="sessions-list-orchestrations"`, `hideEmpty` on).
- `ngx-decaf-harness-workspaces-conversations`: the Sessões section of one workspace (the ordinary
  `group.unpinnedRows`), or the rows of one group.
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
  switch buttons, and the search results panel.
- In the scoped mode the header button `sessions-list-view-toggle` changes the Sessions section for the view a
  plugin registered (`workspace.sidebar.view`, the file tree). In that tree mode the scoped branch draws only
  `ngx-decaf-harness-workspaces-view`: no workspace header, no filter, no Pinned and no Sessions while the tree
  is really drawn; its `closeEvent` switches back to Sessions, focusing the toggle button. With the
  files plugin off the Sessions mode shows. The choice stays in `dcf-harness-sidebar-view.v1`.

The pure helpers of the list stay in `harness-session-list.model.ts` (groups, ordering, fork nesting);
the reading by page in `services/session-pages.ts`; the live marks of the tab's notices in `helpers/workspace-session-notices.ts`; the rows of the
row menu in `helpers/conversation-menu.ts`.

Spec: `list.component.spec.ts` and `harness-session-list.model.spec.ts` (`npm run test:frontend`).
