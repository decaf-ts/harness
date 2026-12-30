# conversations

`DcfHarnessWorkspacesConversationsComponent` (`ngx-decaf-harness-workspaces-conversations`): the conversations of
the side menu of the Workspace.

## API

- `sessionGroup` (`input.required<IHarnessSessionGroup>`) — the group whose conversations are listed.

## Behaviour

- In one workspace (`scoped` of the store): the Sessões section with its header toggle
  (`sessions-list-sessions-toggle`), the empty line (`sessions-list-sessions-empty`) or the rows list
  (`sessions-list-sessions`) of the rows read: the first 10 and then what follows below.
- In all workspaces: the rows of the group (`sessions-list-group-rows-<key>`), its empty line
  (`sessions-list-group-empty-<key>`) and the same end, with `-<key>` after each id.
- After the rows, while the server has more: "Show more" (`sessions-list-more`); after it was pressed, the end of the list
  (`sessions-list-more-loading`), which asks for the next page when it comes into view; and after a failure the reason with
  Retry (`sessions-list-more-retry`), and nothing is asked by itself.
- Each row is drawn by `ngx-decaf-harness-workspaces-row`; folding and the rows come from `DcfHarnessWorkspacesListStore`.
- The host element is `display: contents`.

Spec: `conversations.component.spec.ts`.
