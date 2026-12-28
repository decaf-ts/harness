# archived

`DcfHarnessWorkspacesArchivedComponent` (`ngx-decaf-harness-workspaces-archived`): the Archived conversations section
of the settings (key `archived`, group `data`). It lists the archived conversations of every workspace grouped in one
card for each workspace, the most recent first: title, archive date and, at the right, Open, Restore and Delete.

- Search by title and filter by workspace; cards with more than 50 rows show "Show more" (+50).
- `Delete all` of a card and `Delete all` of everything (the heading button, `ArchivedHeadingModel`) ask with the
  library confirmation that says how many and that it cannot be undone.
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
`archived-show-more`, `archived-delete-off`, `archived-empty`, `archived-error`, `archived-retry`.
Spec: `archived.component.spec.ts`.
