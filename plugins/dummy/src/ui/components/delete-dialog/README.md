# delete-dialog

`DcfHarnessDummyDeleteDialogComponent` (`ngx-decaf-harness-dummy-delete-dialog`): the question before a delete, in
`ngx-decaf-harness-modal`. It only asks: the list deletes.

| Name | Value |
| --- | --- |
| `open` | two-way; Cancel, Escape, the mask and the close button write `false` |
| `busy` | the delete runs: both buttons are off and nothing closes the window |
| `text` | what is deleted, shown as text |
| `confirmEvent` | the user confirmed; never while `busy` |
| `theme`, `className` | override of `theme.ts`; classes on the frame of the dialog |

Cancel has the first focus and the destructive button is last.

Spec: `delete-dialog.component.spec.ts`.
