# row

`DcfHarnessWorkspacesRowComponent` (`ngx-decaf-harness-workspaces-row`): one conversation of the side menu of the
Workspace, and the same conversation as a search result.

## API

- `sessionRow` (`input.required<IHarnessSessionRow>`) — the conversation row drawn: status (`running`, `waiting`),
  fork mark and depth (indentation and `aria-level`), title (`New session` when blank), relative time, archived
  state and the `sessionSelected`/`rowMenuSessionId` marks.
- `searchResult` (`input<boolean>`, default `false`) — draws the search-result shape: heading with status and
  fork mark, title, workspace name and, when archived, the restore button.

## Behaviour

- Clicking the row calls `handleSelectSession` of `DcfHarnessWorkspacesListStore` (an archived row says it cannot
  be opened instead). The menu button toggles the row menu; its rows come from `conversation-menu` through
  `conversationMenu` of the store (archive, or unarchive when archived).
- The host element is `display: contents`, so the row is laid out exactly as it was inside the list.

Spec: `row.component.spec.ts`.
