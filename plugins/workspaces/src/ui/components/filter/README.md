# filter

`DcfHarnessWorkspacesFilterComponent` (`ngx-decaf-harness-workspaces-filter`): the filtering controls of the side
menu of the Workspace, in two parts chosen by `part`.

## API

- `part` (`input<"actions" | "box">`, default `"actions"`) — `actions` draws the view options button (`adjustments-horizontal`)
  with its `ngx-decaf-harness-menu` of archived-row visibility choices (hide, show, only archived) and, when
  `showSearch` is set, the search toggle; `box` draws the search box with its label, input and clear button.
- `showSearch` (`input<boolean>`, default `true`) — whether the search toggle is part of the actions.

## Behaviour

- The view options and their state come from `DcfHarnessWorkspacesListStore` (`viewMenuItems`, `viewMenuOpen`,
  `handleToggleViewMenu`, `handleSelectArchivedFilter`). The search toggle expands or collapses the box
  (`searchExpanded`, `closeSearch`); the box filters by title (`handleSearchInputValue`) and clears or collapses on
  Escape (`handleSearchKeydown`).
- The box focuses its input when it opens; the clear button clears and refocuses it.
- The host element is `display: contents`, so the controls sit in the header and the list as they did.

Spec: `filter.component.spec.ts`.
