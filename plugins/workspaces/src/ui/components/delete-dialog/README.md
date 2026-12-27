# delete-dialog

`DcfHarnessWorkspacesDeleteDialogComponent` (`ngx-decaf-harness-workspaces-delete-dialog`): the question shown
before a conversation is deleted for good.

## Behaviour

- Closed while `deleteDialog` of `DcfHarnessWorkspacesListStore` is `null`; the row only opens it while
  `HarnessPreferencesService.workspace().deleteConversations` is on.
- Open, it names the conversation, says that it cannot be undone, that its files and attachments go with it,
  that what was typed in it while open moves to a new conversation, that forks stay, and that Archive and
  Export exist. The work that will be stopped is listed with the same lines as the archive question (`sessionActivityLines`).
- Cancel has the first focus; while the request runs both buttons are disabled and the window stays open.
- Confirm calls `confirmDeleteDialog()`: the first press sends no `stopActivity`; a `409` keeps the window
  open with what runs, moves the focus to Cancel, changes the label to `delete.confirm.actionStop` and makes
  the next press a new act; the second click of a double click (`detail > 1`) is ignored. Any other refusal
  stays inside the window with its message and gives the focus back inside the window if the browser dropped
  it while the controls were disabled.
- The focus after the row moves or leaves belongs to the list helper (`rowFocus` of the store); the store
  remembers the row after it when the question opens.
- The host element is `display: contents`; the modal is drawn by `ngx-decaf-harness-modal`.

Spec: `delete-dialog.component.spec.ts`.
