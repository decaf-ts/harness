# filter

`DcfHarnessWorkspacesFilterComponent` (`ngx-decaf-harness-workspaces-filter`): the filtering controls of the side
menu of the Workspace, in two parts chosen by `part`.

## API

- `part` (`input<"actions" | "box">`, default `"actions"`) — `actions` draws the search toggle when
  `showSearch` is set; `box` draws the search box with its label, input and clear button.
- `showSearch` (`input<boolean>`, default `true`) — whether the search toggle is part of the actions.
- `toggleSearch` (output) — asked when the search toggle is used; the host (`ngx-decaf-harness-workspaces-sessions-list`)
  opens or collapses the box through the store and focuses it when it opened.

## Behaviour

- The box searches the titles in the server (`handleSearchInputValue` of `DcfHarnessWorkspacesListStore`) and clears or
  collapses on Escape (`handleSearchKeydown`). No option shows archived conversations: they are in the settings only.
- The box never takes the focus when it is created: the focus follows the gesture (the search toggle through the host,
  or the clear button, which clears and refocuses the input).
- The host element is `display: contents`, so the controls sit in the header and the list as they did.

Spec: `filter.component.spec.ts`.
