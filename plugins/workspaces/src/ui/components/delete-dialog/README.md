# delete-dialog

`DcfHarnessWorkspacesDeleteDialogComponent` (`ngx-decaf-harness-workspaces-delete-dialog`): the question shown
before a conversation is deleted for good.

## Behaviour

- Closed while `deleteDialog` of `DcfHarnessWorkspacesListStore` is `null`; the row only opens it while
  `HarnessPreferencesService.workspace().deleteConversations` is on.
- Open, it names the conversation, says that it cannot be undone and that its files and attachments go with
  it, that forks stay, and that Archive and Export exist in the menu. The work that will be stopped is
  listed with the same lines as the archive question (`sessionActivityLines`).
- Cancel has the first focus; while the request runs both buttons are disabled and the window stays open.
- Closing gives the focus back to the row's button; when the row is gone after a delete, the focus goes to
  the row after it, else to the section header.
- Confirm calls `confirmDeleteDialog()`: the first press sends no `stopActivity`; a `409` keeps the window
  open with what runs and the message that the next press stops it first; any other refusal stays inside
  the window with its message.
- The host element is `display: contents`; the modal is drawn by `ngx-decaf-harness-modal`.

Spec: `delete-dialog.component.spec.ts`.
