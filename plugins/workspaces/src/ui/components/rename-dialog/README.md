# rename-dialog

`DcfHarnessWorkspacesRenameDialogComponent` (`ngx-decaf-harness-workspaces-rename-dialog`): the question that
asks the new title of a conversation.

## Behaviour

- Closed while `renameDialog` of `DcfHarnessWorkspacesListStore` is `null`.
- Open, it draws one library field with the present title; when the question opens the field has the focus
  and the whole title selected.
- Enter or the confirm button calls `confirmRenameDialog(title)`; Escape, Cancel and the modal close button
  call `dismissRenameDialog()` (ignored while the request runs).
- A refusal shows beside the field (`role="alert"`, tied to the field by `aria-describedby`) and gives the
  focus back to the field if the browser dropped it while saving disabled the field; the title is sent as
  typed and the server cleans and cuts it at 120 bytes.
- The host element is `display: contents`; the modal is drawn by `ngx-decaf-harness-modal`.

Spec: `rename-dialog.component.spec.ts`.
