# archived

`DcfHarnessWorkspacesArchivedComponent` (`ngx-decaf-harness-workspaces-archived`): the Archived conversations section
of the settings (key `archived`, group `data`). It lists the archived conversations of every workspace grouped in one
core settings card for each workspace (title above the card, rows with a line between them), the most recent first:
title, last activity (`time` with `datetime`) and, at the right, Open, Restore and Delete. Repeated buttons carry
`ariaLabel` with the action and the row title.

- Search by title and filter by workspace; the filter offers every workspace that has an archived conversation, not
  only the filtered cards. Cards with more than 50 rows show "Show more" (+50).
- `Delete all` of a card and `Delete all` of everything (in the filter row, shown only while deleting is allowed and
  there is something archived) ask with the library confirmation that says how many and that it cannot be undone.
  The bulk delete runs through `deleteArchivedSessions` of the store: it deletes exactly the ids the question listed,
  checks each id is still archived right before its delete, continues after a conflict and folds each removal through
  `applyDeleted`; a summary says how many were deleted and how many were left.
- Delete is offered only while `WorkspaceSettings.deleteConversations` is on; when off, a line says where to turn it
  on and links to Settings > General.
- Rules, routes and dialogs are those of the side menu: the section provides `DcfHarnessWorkspacesListStore`, calls
  its unarchive and delete actions (`handleUnarchiveSession`, `handleDeleteSession`) and renders the shared
  `ngx-decaf-harness-workspaces-delete-dialog`. No second rule.
- The date is the last update of the conversation: the server stores the archived session ids without an archive
  timestamp.
- Empty state, no-results line, loading and the failure with Retry.

Test ids: `archived-list`, `archived-search`, `archived-workspace-filter`, `archived-group-<id>`,
`archived-delete-group-<id>`, `archived-row`, `archived-open`, `archived-restore`, `archived-delete`,
`archived-delete-everything`, `archived-show-more`, `archived-delete-off`, `archived-empty`, `archived-error`,
`archived-retry`.
Spec: `archived.component.spec.ts`.
