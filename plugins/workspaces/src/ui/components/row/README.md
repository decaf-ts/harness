# row

`DcfHarnessWorkspacesRowComponent` (`ngx-decaf-harness-workspaces-row`): one conversation of the side menu of the
Workspace, and the same conversation as a search result.

## API

- `sessionRow` (`input.required<IHarnessSessionRow>`) — the conversation row drawn: status (`running`, `waiting`),
  the agent mark when `agent` is set (`player-pause` with `data-testid="sessions-list-paused-icon"` and the hidden text
  `harness.sessionsList.agents.paused` when `agent.paused` is set, before the other states; `works`: spinner; `waits`:
  warning dot; `rests`: nothing visible; a hidden text `harness.sessionsList.agents.works`/`waits`/`rests`, and
  `waiting` wins over the three; the title carries `agent.on` as tooltip), the unread mark (a dot in the place of the state while nothing runs, with a hidden text; the title in weight,
  which a running unread row keeps), fork mark and orchestration mark (`sitemap`, `harness.sessionsList.session.orchestration`)
  and depth (indentation and `aria-level`), `room` mark before the title (`users`, `data-testid="sessions-list-room-icon"`,
  hidden text `harness.sessionsList.room.mark`), title (`New session` when blank; a room titled `ROOM_DEFAULT_TITLE`
  shows `harness.sessionsList.room.untitled`), relative time and the `sessionSelected`/`rowMenuSessionId` marks.
- An orchestration row also gets, before its menu and while the board plugin is on, a link
  (`sessions-list-open-orchestration-<sessionId>`) that opens `/orchestration/<workspaceId>?sessionId=<sessionId>`
  through `store.openOrchestration(row)` without selecting the conversation.
- `searchResult` (`input<boolean>`, default `false`) — draws the search-result shape: heading with status and
  fork mark, title and workspace name.

## Behaviour

- Clicking the row calls `handleSelectSession` of `DcfHarnessWorkspacesListStore`. The menu button toggles the row menu and asks the store for the applications of this computer
  when a menu opens for the first time; its rows come from `conversation-menu` through `conversationMenu` of the
  store (Open in with New window, Split view and the installed applications; Split view at the first level with the
  key S, also inside Open in there without the key; Pin/Unpin, Mark as unread/read, Rename, Fork,
  Export, Archive and, while the workspace setting `deleteConversations` is on, Delete). Every row carries its key.
  A row with `room` adds, before Rename, `room-agents` (each agent with an `x` action that takes it out; clicking the
  row does the same; disabled with nobody or when the agents cannot be read, title `harness.sessionsList.agents.error`)
  and `room-lead` (each agent with `checked` on the lead, else the first; choosing one makes it lead). The `x`
  action of a child emits `actionEvent`, bound to `store.handleMenuItem` like `selectEvent`.
- The host element is `display: contents`, so the row is laid out exactly as it was inside the list.

Spec: `row.component.spec.ts`.
