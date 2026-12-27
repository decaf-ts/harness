# pinned

`DcfHarnessWorkspacesPinnedComponent` (`ngx-decaf-harness-workspaces-pinned`): the Fixadas section of the side
menu of the Workspace, in one-workspace mode.

## API

- `sessionGroup` (`input.required<IHarnessSessionGroup>`) — the scoped workspace group; its `pinnedRows` are listed.

## Behaviour

- Draws the section header (`sessions-list-pinned-toggle`, chevron and title) that folds the section
  (`foldedPinned` / `handleTogglePinned` of the store) and, when open, either the "no pinned" text
  (`sessions-list-pinned-empty`) or the list (`sessions-list-pinned-list`) of pinned rows, each drawn by
  `ngx-decaf-harness-workspaces-row`.
- Hidden while the archived-only filter (`archivedFilter`) is set.
- The host element is `display: contents`.

Spec: `pinned.component.spec.ts`.
