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
  and depth (indentation and `aria-level`), title (`New session` when blank), relative time and the
  `sessionSelected`/`rowMenuSessionId` marks.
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
- The host element is `display: contents`, so the row is laid out exactly as it was inside the list.

Spec: `row.component.spec.ts`.
