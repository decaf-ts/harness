# conversations

`DcfHarnessWorkspacesConversationsComponent` (`ngx-decaf-harness-workspaces-conversations`): the conversations of
the side menu of the Workspace.

## API

- `sessionGroup` (`input.required<IHarnessSessionGroup>`) — the group whose conversations are listed.

## Behaviour

- In one workspace (`scoped` of the store): the Sessões section with its header toggle
  (`sessions-list-sessions-toggle`), the empty line (`sessions-list-sessions-empty`) or the rows list
  (`sessions-list-sessions`) and, past five rows, the expand/collapse control (`sessions-list-overflow`).
- In all workspaces: the rows of the group (`sessions-list-group-rows-<key>`), its empty line
  (`sessions-list-group-empty-<key>`) and its 5-row control (`sessions-list-group-overflow-<key>`).
- Each row is drawn by `ngx-decaf-harness-workspaces-row`; folding, the 5-row expansion and the rows come from
  `DcfHarnessWorkspacesListStore`.
- The host element is `display: contents`.

Spec: `conversations.component.spec.ts`.
