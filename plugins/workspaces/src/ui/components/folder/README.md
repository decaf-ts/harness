# folder

`DcfHarnessWorkspacesFolderComponent` (`ngx-decaf-harness-workspaces-folder`): the folder header of the side
menu of the Workspace.

## API

- `sessionGroup` (`input.required<IHarnessSessionGroup>`) — the group whose folder is shown: the scoped workspace in
  one-workspace mode, or one group in all-workspaces mode.

## Behaviour

- In one workspace with more than one choice, it draws the workspace selector button
  (`sessions-list-workspace-trigger`) and its dropdown menu (`sessions-list-workspace-menu`): a search field
  filtering by name or path, the workspace choices with the current one checked, and the "nothing matches"
  line. Opening the menu empties the search and focuses the field; typing filters; Enter and ArrowDown walk
  the choices (Enter picks the first match); Escape or an outside press closes it and returns the focus to
  the trigger. Choosing a workspace emits `workspaceSelected` through the store.
- With one choice only, or none, it draws the folder icon and the workspace name.
- In all-workspaces mode it draws the fold button of the group (`sessions-list-group-toggle-<key>`) with the
  folder icon, the chevron and the name; clicking folds the group through the store.
- The host element is `display: contents`.

Spec: `folder.component.spec.ts`.
