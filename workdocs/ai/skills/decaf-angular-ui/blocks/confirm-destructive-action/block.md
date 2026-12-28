---
block: confirm-destructive-action
intent: A delete or destructive action guarded by a confirmation dialog.
triggers: [confirmar exclusão, confirmação de exclusão, apagar com confirmação, destructive confirmation, confirm delete, delete dialog]
uses: [ngx-decaf-button, ngx-decaf-modal-confirm]
editable: [the record passed as data, deleteRecord, translate keys]
leaveAlone: [the confirm role check]
---

# confirm-destructive-action

A danger button that opens the library confirmation dialog with `presentModalConfirm` and deletes only when the
dialog is dismissed with the `confirm` role.

The dialog is `ngx-decaf-modal-confirm`, which has no overlay of its own: it must be opened through
`presentModalConfirm` (or shown by `ngx-decaf-modal`). Written directly in a template it renders inline and its
buttons close nothing.

- `data.item` is interpolated in the message: pass a display name, not the record object.
- For high-impact deletes add `requireConfirmCode: true` to the first argument.
- In a page model, put the same two statements in the `handleClick` of an `NgxEventHandler` and pass
  `this.injector`. See the `decaf-angular-pages` modal template.

Copy `template.html` and `confirmDelete()` from `block.component.ts`.
